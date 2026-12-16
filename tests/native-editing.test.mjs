import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, realpath, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { generateDiagram } from "../lib/artifacts.mjs";
import { withBrowser } from "../lib/browser.mjs";
import { startPreviewServer } from "../lib/preview-server.mjs";
import { outputRoot, readJson, root } from "../lib/project.mjs";
import { tokens } from "../lib/standard.mjs";
import { readScene } from "../lib/scenes.mjs";

const modifier = process.platform === "darwin" ? "Meta" : "Control";
const tileId = "tensor-tile-border-0";
const labelId = "tensor-tile-0";
const arrowId = "tensor-physical-columns";
const deletedId = "tensor-tile-5";
const filename = "tensor-padding.excalidraw";

function element(scene, id) {
  const found = scene.elements.find((item) => item.id === id);
  assert.ok(found, `Expected native element ${id}.`);
  return found;
}

async function editorState(page) {
  // Observe the installed SDK's state without dispatching edits through its API.
  return page.locator("canvas.excalidraw__canvas.interactive").evaluate(async (canvas) => {
    await new Promise(requestAnimationFrame);
    const reactFiber = Object.keys(canvas).find((key) => key.startsWith("__reactFiber$"));
    let fiber = canvas[reactFiber];
    while (fiber && !fiber.stateNode?.getSceneElementsIncludingDeleted) fiber = fiber.return;
    const app = fiber.stateNode;
    const { offsetLeft, offsetTop, scrollX, scrollY, zoom, selectedElementIds, viewModeEnabled } = app.state;
    return { offsetLeft, offsetTop, scrollX, scrollY, zoom: zoom.value, selectedElementIds, viewModeEnabled,
      elements: app.getSceneElementsIncludingDeleted() };
  });
}

function point(state, x, y) {
  return [(x + state.scrollX) * state.zoom + state.offsetLeft, (y + state.scrollY) * state.zoom + state.offsetTop];
}

function center(state, id) {
  const { x, y, width, height } = element(state, id);
  return point(state, x + width / 2, y + height / 2);
}

function selection(state, ...ids) {
  assert.deepEqual(Object.keys(state.selectedElementIds).filter((id) => state.selectedElementIds[id]).sort(), ids.sort());
}

async function drag(page, from, to) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 10 });
  await page.mouse.up();
}

async function useTool(page, name) {
  await page.locator("label").filter({ has: page.getByTestId(`toolbar-${name}`) }).click();
}

async function cleanup(path, parent) {
  const location = await realpath(path).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!location) return;
  assert.equal(dirname(location), await realpath(parent));
  await rm(location, { recursive: true });
}

test("native shapes support individual browser edits, saves, reloads, exports, and Codex patches", { timeout: 150000 }, async (t) => {
  const keepEvidence = process.env.EXCALIDRAW_EDITING_EVIDENCE === "1";
  const parent = keepEvidence ? join(outputRoot, "native-element-editing") : outputRoot;
  await mkdir(parent, { recursive: true });
  const work = await mkdtemp(join(await realpath(parent), "native-editor-"));
  const workspace = await mkdtemp(join(tmpdir(), "native-workspace-"));
  const site = await startPreviewServer(0);
  const client = new Client({ name: "native-editor-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(root, "scripts", "mcp-server.mjs")],
    cwd: workspace,
    env: { EXCALIDRAW_EDITOR_PORT: new URL(site.origin).port,
      ...(process.env.EXCALIDRAW_BROWSER && { EXCALIDRAW_BROWSER: process.env.EXCALIDRAW_BROWSER }) },
    stderr: "inherit",
  });
  let history;
  let complete = false;
  t.after(async () => {
    await client.close();
    await site.close();
    await unlink(site.state);
    await cleanup(workspace, tmpdir());
    if (!keepEvidence || !complete) {
      if (history) await cleanup(history, join(outputRoot, ".scene-revisions"));
      await cleanup(work, parent);
    }
  });
  async function call(tool, args) {
    const result = await client.callTool({ name: tool, arguments: args });
    assert.ok(!result.isError, result.content[0].text);
    return result.structuredContent;
  }
  async function screenshot(page, name) {
    if (keepEvidence) await page.screenshot({ path: join(work, name) });
  }

  await client.connect(transport);
  const spec = await readJson(join(root, "examples/tensor-padding/diagram-spec.json"));
  const base = await generateDiagram(spec, join(work, "demo"));
  const absolute = base.files[filename];
  const scene = relative(outputRoot, absolute).split(sep).join("/");
  const original = await readJson(absolute);
  assert.ok(original.elements.every(({ groupIds, locked }) => !groupIds.includes("group-tensor") && !locked));
  const preview = await call("open_preview", { scene });
  history = preview.historyDirectory;

  // A legacy sidecar lets the editor remove just its old generated groups on load.
  const legacyDir = join(work, "legacy");
  await mkdir(legacyDir);
  const legacy = structuredClone(original);
  Object.assign(element(legacy, tileId), { groupIds: ["manual-pair", "group-tensor"], backgroundColor: "transparent", x: 223 });
  element(legacy, labelId).groupIds = ["manual-pair", "group-tensor"];
  const legacyPath = join(legacyDir, filename);
  await writeFile(legacyPath, JSON.stringify(legacy));
  await writeFile(join(legacyDir, "diagram-spec.json"), JSON.stringify(spec));
  const legacyPreview = await call("open_preview", { scene: relative(outputRoot, legacyPath).split(sep).join("/") });
  const migrated = (await (await fetch(legacyPreview.editorUrl.replace("/edit/", "/preview-scenes/"))).json()).scene;
  const migratedTile = element(migrated, tileId);
  assert.deepEqual(migratedTile.groupIds, ["manual-pair"]);
  assert.equal(migratedTile.x, 223);
  assert.equal(migratedTile.backgroundColor, element(original, tileId).backgroundColor);
  assert.deepEqual(await readJson(legacyPath), legacy);
  await cleanup(legacyDir, work);

  let browserEdits;
  await withBrowser(async ({ page }) => {
    await page.goto(preview.editorUrl);
    await page.getByText("Revision 0 (original)", { exact: true }).waitFor();
    await page.waitForFunction(() => parseInt(document.querySelector(".reset-zoom-button")?.textContent, 10) < 100);
    let state = await editorState(page);
    assert.equal(state.viewModeEnabled, false);
    assert.equal(state.elements.length, original.elements.length);
    const before = element(state, tileId);
    const neighborBefore = element(state, "tensor-tile-border-1");
    await page.mouse.click(...center(state, tileId));
    state = await editorState(page);
    selection(state, tileId);
    await screenshot(page, "after-tile-selection.png");

    const start = center(state, tileId);
    await drag(page, start, [start[0] - 60, start[1] + 20]);
    state = await editorState(page);
    selection(state, tileId);
    const moved = element(state, tileId);
    assert.ok(moved.x < before.x - 40 && moved.y > before.y + 10, "Tile 0 moves independently.");
    assert.deepEqual(neighborBefore, element(state, "tensor-tile-border-1"));

    const corner = point(state, moved.x + moved.width, moved.y + moved.height);
    const handle = [corner[0] + 6, corner[1] + 6];
    await drag(page, handle, [handle[0] + 30, handle[1] + 16]);
    state = await editorState(page);
    const resized = element(state, tileId);
    assert.ok(resized.width > moved.width + 12 && resized.height > moved.height + 8, "The rectangle's native resize handle changes its size.");
    selection(state, tileId);
    const computeColor = tokens.colors.compute.toLowerCase();
    await page.getByTestId("color-top-pick-"+computeColor).click();
    await page.getByTestId("color-top-pick-#1971c2").click();
    await page.getByTestId("fill-cross-hatch").click();
    await page.getByTestId("opacity").press("ArrowLeft");
    state = await editorState(page);
    const styled = element(state, tileId);
    assert.equal(styled.backgroundColor, computeColor);
    assert.equal(styled.strokeColor, "#1971c2");
    assert.equal(styled.fillStyle, "cross-hatch");
    assert.ok(styled.opacity < before.opacity);
    await screenshot(page, "after-tile-edit.png");

    await page.mouse.dblclick(...center(state, labelId));
    const textEditor = page.locator("textarea[data-type='wysiwyg']");
    await textEditor.waitFor();
    await page.keyboard.press(`${modifier}+a`);
    await page.keyboard.insertText("tile zero edited");
    await screenshot(page, "after-label-edit.png");
    await page.mouse.click(1150, 400);
    state = await editorState(page);
    assert.equal(element(state, labelId).text, "tile zero edited");

    const arrow = element(state, arrowId);
    await page.mouse.click(...point(state, arrow.x + arrow.width * 0.23, arrow.y));
    selection(await editorState(page), arrowId);
    await page.keyboard.press("ArrowUp");
    state = await editorState(page);
    assert.ok(element(state, arrowId).y < arrow.y);
    assert.deepEqual(element(state, arrowId).boundElements, arrow.boundElements);
    assert.equal(element(state, `${arrowId}-label`).containerId, arrowId);

    await useTool(page, "rectangle");
    await drag(page, [1080, 507], [1210, 576]);
    state = await editorState(page);
    const added = state.elements.find(({ id, type }) => type === "rectangle" && !original.elements.some((item) => item.id === id));
    assert.ok(added?.width > 80, "The native toolbar creates a rectangle.");
    selection(state, added.id);

    await page.keyboard.press(`${modifier}+Shift+l`);
    assert.equal(element(await editorState(page), added.id).locked, true);
    await page.keyboard.press(`${modifier}+Shift+l`);
    state = await editorState(page);
    assert.equal(element(state, added.id).locked, false);

    await page.keyboard.down("Shift");
    try {
      await page.mouse.click(...center(state, tileId));
    } finally {
      await page.keyboard.up("Shift");
    }
    selection(await editorState(page), added.id, tileId);
    await page.keyboard.press(`${modifier}+g`);
    state = await editorState(page);
    assert.equal(element(state, tileId).groupIds.length, 1);
    assert.deepEqual(element(state, tileId).groupIds, element(state, added.id).groupIds);
    await page.keyboard.press(`${modifier}+Shift+g`);
    state = await editorState(page);
    assert.deepEqual(element(state, tileId).groupIds, []);
    assert.deepEqual(element(state, added.id).groupIds, []);

    await useTool(page, "arrow");
    await drag(page, [1025, 540], [1080, 540]);
    state = await editorState(page);
    const addedArrow = state.elements.find(({ id, type }) => type === "arrow" && !original.elements.some((item) => item.id === id));
    assert.equal(addedArrow?.endBinding?.elementId, added.id, "A new connector binds to the native rectangle.");

    await page.mouse.click(...center(state, deletedId));
    selection(await editorState(page), deletedId);
    await page.keyboard.press("Delete");
    assert.equal(element(await editorState(page), deletedId).isDeleted, true);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    assert.equal(element(await editorState(page), deletedId).isDeleted, false);
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    browserEdits = await editorState(page);
    assert.equal(element(browserEdits, deletedId).isDeleted, true);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.getByText("Saved revision 1", { exact: true }).waitFor();
    await screenshot(page, "after-manual-save.png");

    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Reload saved", exact: true }).click();
    await page.getByText("Revision 1", { exact: true }).waitFor();
    const reloaded = await editorState(page);
    for (const id of [tileId, labelId, arrowId, added.id, addedArrow.id, deletedId]) {
      const fields = ({ x, y, width, height, text, backgroundColor, strokeColor, fillStyle, opacity, isDeleted, boundElements, endBinding }) =>
        ({ x, y, width, height, text, backgroundColor, strokeColor, fillStyle, opacity, isDeleted, boundElements: boundElements ?? [], endBinding });
      assert.deepEqual(fields(element(reloaded, id)), fields(element(browserEdits, id)), `Reloaded ${id} retains its edits.`);
    }

    let viewBox;
    for (const format of ["SVG", "PNG"]) {
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: format, exact: true }).click(),
      ]);
      const bytes = await readFile(await download.path());
      if (format === "SVG") {
        const svg = bytes.toString("utf8");
        assert.match(svg, /tile zero edited/);
        assert.doesNotMatch(svg, /<(?:image|foreignObject)\b/);
        viewBox = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
      } else {
        assert.equal(bytes.subarray(1, 4).toString(), "PNG");
        assert.ok(Math.abs(bytes.readUInt32BE(16) - viewBox[0] * 3) <= 3);
        assert.ok(Math.abs(bytes.readUInt32BE(20) - viewBox[1] * 3) <= 3);
      }
      if (keepEvidence) await download.saveAs(join(work, download.suggestedFilename()));
    }
    const library = page.locator("label").filter({ has: page.getByRole("checkbox", { name: "Library", exact: true }) });
    await library.click();
    await page.getByRole("checkbox", { name: "Library", exact: true }).waitFor();
    assert.ok(await page.getByRole("checkbox", { name: "Library", exact: true }).isChecked());
  }, null, site);

  const saved = await call("read_scene", { scene, elementIds: [tileId, labelId, "footer"] });
  assert.equal(saved.version, 1);
  const snapshot = await readScene(absolute);
  assert.deepEqual(snapshot.scene.elements, JSON.parse(JSON.stringify(browserEdits.elements)));
  const patched = await call("patch_scene", {
    scene, revision: saved.revision, changes: [{ id: "footer", set: { strokeColor: "#385688" } }],
  });
  assert.equal(patched.version, 2);
  const latest = await readJson(patched.currentPath);
  assert.equal(element(latest, "footer").strokeColor, "#385688");
  assert.deepEqual(latest.appState, snapshot.scene.appState);
  assert.deepEqual(latest.elements.filter(({ id }) => id !== "footer"), snapshot.scene.elements.filter(({ id }) => id !== "footer"));
  assert.deepEqual(await readJson(saved.currentPath), snapshot.scene);
  assert.deepEqual(await readJson(absolute), original);
  if (keepEvidence) {
    t.diagnostic(JSON.stringify({ work, scene, original: absolute, saved: saved.currentPath, patched: patched.currentPath }));
  }
  complete = true;
});
