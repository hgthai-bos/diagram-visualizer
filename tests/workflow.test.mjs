import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rmdir, unlink } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { withBrowser } from "../lib/browser.mjs";
import { startLocalServer } from "../lib/local-server.mjs";
import { startPreviewServer } from "../lib/preview-server.mjs";
import { getSupportedFills, outputRoot, readJson, root } from "../lib/project.mjs";
import { validateScene } from "../lib/validate.mjs";
import style from "../lib/standard.mjs";

async function status(url, headers) {
  return new Promise((resolve, reject) => {
    request(url, { headers }, (response) => {
      response.resume();
      response.once("end", () => resolve(response.statusCode));
    }).once("error", reject).end();
  });
}

test("local preview rejects non-loopback host headers and paths outside its asset list", async () => {
  const preview = await startLocalServer();
  try {
    assert.equal(await status(preview.origin), 200);
    assert.equal(await status(`${preview.origin}/initial-scene`), 204);
    assert.equal(await status(`${preview.origin}/package.json`), 404);
    assert.equal(await status(preview.origin, { Host: "example.invalid" }), 403);
  } finally {
    await preview.close();
  }
});

test("MCP generation, standalone editing, and managed saves and exports work across workspaces", { timeout: 120000 }, async () => {
  const suffix = randomUUID().slice(0, 8);
  const generatedName = `test-generated-${suffix}`;
  const exportedName = `test-exported-${suffix}`;
  const revisedExportName = `test-revised-${suffix}`;
  const sceneName = "tensor-padding.excalidraw";
  const relativeScene = `${generatedName}/${sceneName}`;
  const spec = await readJson(join(root, "examples/tensor-padding/diagram-spec.json"));
  const workspace = await mkdtemp(join(tmpdir(), "diagram-workspace-"));
  const preview = await startPreviewServer(0);
  const client = new Client({ name: "engineering-visualization-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(root, "scripts", "mcp-server.mjs")],
    cwd: workspace,
    env: {
      EXCALIDRAW_EDITOR_PORT: new URL(preview.origin).port,
      ...(process.env.EXCALIDRAW_BROWSER && { EXCALIDRAW_BROWSER: process.env.EXCALIDRAW_BROWSER }),
    },
    stderr: "inherit",
  });
  async function call(name, args) {
    const reply = await client.callTool({ name, arguments: args });
    assert.ok(!reply.isError, reply.content[0].text);
    return reply.structuredContent;
  }
  let generated;
  let exported;
  let revisedExport;
  let editedPath;
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(({ name }) => name).sort(), [
      "export_diagram", "generate_diagram", "open_preview", "patch_scene", "read_scene", "validate_diagram",
    ]);
    const created = await client.callTool({ name: "generate_diagram", arguments: { spec, outputName: generatedName, mode: "deep" } });
    assert.ok(!created.isError, created.content[0].text);
    generated = created.structuredContent;
    assert.equal(Object.keys(generated.files).length, 5);
    assert.equal(new URL(generated.editorUrl).origin, preview.origin);
    assert.equal((await call("open_preview", { scene: relativeScene })).editorUrl, generated.editorUrl);
    const scenePath = generated.files[sceneName];
    const original = await readJson(scenePath);
    assert.equal(generated.elements, original.elements.length);
    const borders = original.elements.filter(({ id }) => id.startsWith("tensor-tile-border-"));
    assert.equal(borders.length, 6);
    assert.ok(borders.every(({ roundness, strokeStyle }) => roundness && strokeStyle === "dashed"));
    const dimensions = original.elements.filter(({ containerId }) => /^tensor-physical-(rows|columns)$/.test(containerId ?? ""));
    assert.equal(dimensions.length, 2);
    const svg = await readFile(generated.files["tensor-padding.svg"], "utf8");
    assert.match(svg, /data:[^;]+;base64,/);
    const hatchPaths = [...svg.matchAll(/<path\b[^>]*>/g)].map(([path]) => path)
      .filter((path) => (path.match(/\bM-?[\d.]/g) ?? []).length > 20);
    assert.ok(hatchPaths.some((path) => path.includes(`stroke="${style.palette.valid}"`)));
    assert.ok(hatchPaths.filter((path) => path.includes(`stroke="${style.paddingHatch}"`)).length >= 2);
    const [, width, height] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    assert.ok(Math.abs(generated.png.width - Number(width) * 3) <= 3);
    assert.ok(Math.abs(generated.png.height - Number(height) * 3) <= 3);
    assert.ok(generated.previewCommand.includes(scenePath));
    const repeated = await client.callTool({ name: "generate_diagram", arguments: { spec, outputName: generatedName } });
    assert.ok(repeated.isError);
    assert.match(repeated.content[0].text, /Output already exists/);
    assert.deepEqual(await readJson(scenePath), original);
    const checked = await client.callTool({ name: "validate_diagram", arguments: { spec, scene: `${generatedName}/${sceneName}` } });
    assert.ok(!checked.isError, checked.content[0].text);
    assert.equal(checked.structuredContent.tensors[0].totalTiles, 6);
    const outside = await client.callTool({ name: "validate_diagram", arguments: { scene: "../outside.excalidraw" } });
    assert.ok(outside.isError);
    assert.match(outside.content[0].text, /must be inside/);

    const editedName = "tensor-padding-edited.excalidraw";
    editedPath = join(outputRoot, generatedName, editedName);
    await withBrowser(async ({ page, origin }) => {
      await page.goto(origin);
      await page.getByLabel("Excalidraw scene file").setInputFiles(scenePath);
      await page.locator('.document-name[title="tensor-padding"]').waitFor();
      const canvas = page.locator("canvas.excalidraw__canvas.interactive");
      await canvas.click({ position: { x: 25, y: 390 } });
      await page.keyboard.press(process.platform === "darwin" ? "Meta+a" : "Control+a");
      await page.keyboard.press("ArrowRight");
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: "Save a copy" }).click(),
      ]);
      assert.equal(download.suggestedFilename(), editedName);
      await download.saveAs(editedPath);
    });
    const edited = await readJson(editedPath);
    assert.equal(validateScene(edited, await getSupportedFills()).elements, generated.elements);
    const title = (scene) => scene.elements.find(({ id }) => id === "title");
    assert.equal(title(edited).text, title(original).text);
    assert.ok(title(edited).x > title(original).x, "Editor persisted a move to the existing title element.");

    const rerendered = await client.callTool({
      name: "export_diagram",
      arguments: { scene: `${generatedName}/${editedName}`, outputName: exportedName },
    });
    assert.ok(!rerendered.isError, rerendered.content[0].text);
    exported = rerendered.structuredContent;
    assert.equal(Object.keys(exported.files).length, 4);
    assert.deepEqual(await readJson(exported.files[editedName]), edited);
    assert.ok((await readFile(exported.files["tensor-padding-edited.png"])).length > 1000);

    const other = await call("open_preview", { scene: `${generatedName}/${editedName}` });
    assert.equal(new URL(other.editorUrl).origin, preview.origin);
    assert.notEqual(other.editorUrl, generated.editorUrl);
    const endpoint = (url) => url.replace("/edit/", "/preview-scenes/");
    assert.equal((await (await fetch(endpoint(other.editorUrl))).json()).name, editedName);
    assert.equal(await status(endpoint(generated.editorUrl), { Origin: "https://example.invalid" }), 403);
    assert.equal(await status(`${preview.origin}/preview-scenes/${randomUUID()}`), 404);

    await withBrowser(async ({ page }) => {
      await page.goto(generated.editorUrl);
      await page.locator('.document-name[title="tensor-padding"]').waitFor();
      const canvas = page.locator("canvas.excalidraw__canvas.interactive");
      await canvas.click({ position: { x: 25, y: 390 } });
      await page.keyboard.press(process.platform === "darwin" ? "Meta+a" : "Control+a");
      await page.keyboard.press("ArrowRight");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await page.getByText("Saved revision 1", { exact: true }).waitFor();
      for (const format of ["SVG", "PNG"]) {
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          page.getByRole("button", { name: format, exact: true }).click(),
        ]);
        assert.equal(download.suggestedFilename(), `tensor-padding-edited.${format.toLowerCase()}`);
        const contents = await readFile(await download.path());
        if (format === "SVG") assert.match(contents.toString("utf8"), /^<svg/);
        else assert.equal(contents.readUInt32BE(16), generated.png.width);
      }
    }, null, preview);

    const manual = await call("read_scene", { scene: relativeScene, elementIds: ["title"] });
    assert.equal(manual.version, 1);
    assert.equal(manual.elements.length, 1);
    assert.ok(manual.elements[0].x > title(original).x);
    const manualScene = await readJson(manual.currentPath);
    assert.deepEqual(manualScene.elements.map(({ id }) => id), original.elements.map(({ id }) => id));
    const save = (revision, scene, origin = preview.origin) => fetch(endpoint(generated.editorUrl), {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ revision, scene }),
    });
    assert.equal((await save(generated.revision, original)).status, 409);
    assert.equal((await save(manual.revision, manualScene, "https://example.invalid")).status, 403);

    const labelId = "tensor-physical-rows-label";
    const patch = await call("patch_scene", {
      scene: relativeScene,
      revision: manual.revision,
      changes: [{ id: labelId, set: { text: "Rows 64 (physical)", strokeColor: "#395185" } }],
    });
    const revisions = await readdir(patch.historyDirectory);
    assert.deepEqual(revisions.sort(), ["00000001", "00000002"]);
    const revisedScene = await readJson(patch.currentPath);
    const find = (scene) => scene.elements.find(({ id }) => id === labelId);
    assert.equal(find(revisedScene).originalText, "Rows 64 (physical)");
    assert.equal(find(revisedScene).containerId, find(manualScene).containerId);
    assert.equal(find(revisedScene).version, find(manualScene).version + 1);
    assert.notEqual(find(revisedScene).width, find(manualScene).width);
    assert.deepEqual(
      revisedScene.elements.filter(({ id }) => id !== labelId),
      manualScene.elements.filter(({ id }) => id !== labelId),
    );
    assert.deepEqual(await readJson(manual.currentPath), manualScene);
    assert.deepEqual(await readJson(scenePath), original);
    const stalePatch = await client.callTool({
      name: "patch_scene",
      arguments: { scene: relativeScene, revision: manual.revision, changes: [{ id: labelId, set: { opacity: 80 } }] },
    });
    assert.ok(stalePatch.isError);
    assert.match(stalePatch.content[0].text, /newer revision/);
    const reopened = await (await fetch(endpoint(generated.editorUrl))).json();
    assert.deepEqual(reopened.scene, revisedScene);
    assert.equal(reopened.version, 2);

    revisedExport = await call("export_diagram", { scene: relativeScene, outputName: revisedExportName });
    assert.equal(revisedExport.exportedRevision.revision, patch.revision);
    assert.deepEqual(await readJson(revisedExport.files[sceneName]), revisedScene);
    assert.match(await readFile(revisedExport.files["tensor-padding.svg"], "utf8"), /Rows 64/);
    assert.ok(revisedExport.png.width >= generated.png.width);

    const parallelSaves = await Promise.all([65, 75].map((opacity) => {
      const scene = structuredClone(revisedScene);
      title(scene).opacity = opacity;
      return save(patch.revision, scene);
    }));
    assert.deepEqual(parallelSaves.map(({ status: code }) => code).sort(), [200, 409]);
    assert.equal((await call("read_scene", { scene: relativeScene, elementIds: ["title"] })).version, 3);
  } finally {
    await client.close();
    await preview.close();
    await unlink(preview.state);
    await rmdir(workspace);
    if (generated?.historyDirectory) {
      const history = generated.historyDirectory;
      const versions = await readdir(history).catch((error) => { if (error.code === "ENOENT") return []; throw error; });
      for (const version of versions) {
        assert.match(version, /^\d{8}$/);
        const dir = join(history, version);
        await unlink(join(dir, sceneName));
        await rmdir(dir);
      }
      if (versions.length) await rmdir(history);
    }
    if (editedPath) await unlink(editedPath).catch((error) => { if (error.code !== "ENOENT") throw error; });
    for (const result of [generated, exported, revisedExport].filter(Boolean)) {
      for (const file of Object.values(result.files)) await unlink(file);
      await rmdir(result.output);
    }
  }
});
