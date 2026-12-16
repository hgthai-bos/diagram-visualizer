import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { arch, cpus, platform, totalmem } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { chromium } from "playwright-core";
import { withBrowser } from "../lib/browser.mjs";
import { layoutSemantic } from "../lib/semantic-layout.mjs";
import { layoutDiagram } from "../lib/layout.mjs";
import { startPreviewServer } from "../lib/preview-server.mjs";
import { getSupportedFills, outputRoot, root } from "../lib/project.mjs";
import { parseSpec } from "../lib/spec.mjs";
import { validateExports, validateScene } from "../lib/validate.mjs";

const workloads = process.env.DIAGRAM_BENCHMARK_INPUTS ?
  JSON.parse(await readFile(process.env.DIAGRAM_BENCHMARK_INPUTS, "utf8")) :
  Object.fromEntries(["tensor-padding", "circular-buffer", "tensor-sharding", "int8-quantization", "matmul-dataflow"]
    .map((name) => [name, "examples/" + name + "/diagram-spec.json"]));
const [phase, rawPath, repeat = "3"] = process.argv.slice(2);
if (!["before", "after"].includes(phase) || !rawPath || !/^\d+$/.test(repeat) || Number(repeat) < 1) {
  throw new Error("Usage: node scripts/benchmark-performance.mjs before|after <new-results.jsonl> [repeats]");
}
const log = resolve(rawPath);
const runFile = promisify(execFile);
const record = (data) => appendFile(log, JSON.stringify(data) + "\n");
const elapsed = (start) => Math.round((performance.now() - start) * 10) / 10;
const hash = (data) => createHash("sha256").update(data).digest("hex");
const executablePath = process.env.EXCALIDRAW_BROWSER;
const browserOptions = {
  headless: true, chromiumSandbox: true,
  ...(executablePath ? { executablePath } : { channel: process.platform === "win32" ? "msedge" : "chrome" }),
};

async function peakRss(pid) {
  if (!pid) return null;
  try {
    if (process.platform === "win32") {
      const { stdout } = await runFile("powershell.exe", [
        "-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${Number(pid)} -ErrorAction Stop).PeakWorkingSet64`,
      ], { timeout: 4000, windowsHide: true });
      return Number(stdout.trim()) || null;
    }
    const status = await readFile(`/proc/${pid}/status`, "utf8");
    return Number(status.match(/^VmHWM:\s+(\d+)/m)?.[1]) * 1024 || null;
  } catch {
    return null;
  }
}

async function profileStages(input) {
  const start = performance.now();
  const fills = await getSupportedFills();
  const spec = parseSpec(input);
  let layout = spec.version === 1 ? layoutDiagram(spec, fills) : null;
  const timings = { schemaAndLayoutMs: elapsed(start) };
  const launch = performance.now();
  await withBrowser(async ({ page, origin }) => {
    timings.browserAndContextMs = elapsed(launch);
    let stage = performance.now();
    await page.goto(`${origin}/engine.html`);
    await page.waitForFunction(() => !!window.engineeringVisualization);
    timings.enginePageMs = elapsed(stage);
    stage = performance.now();
    if (!layout) {
      layout = await layoutSemantic(spec, labels => page.evaluate(rows => window.engineeringVisualization.measure(rows),labels),fills);
      timings.schemaAndLayoutMs += elapsed(stage);
      stage = performance.now();
    }
    const scene = await page.evaluate((skeletons) => window.engineeringVisualization.compile(skeletons), layout.elements);
    timings.nativeCompileMs = elapsed(stage);
    stage = performance.now();
    const counts = validateScene(scene, fills, layout);
    timings.nativeValidationMs = elapsed(stage);
    const measured = await page.evaluate(async (nativeScene) => {
      const serialize = XMLSerializer.prototype.serializeToString;
      const toDataUrl = FileReader.prototype.readAsDataURL;
      let svgDone;
      let pngDone;
      const start = performance.now();
      XMLSerializer.prototype.serializeToString = function (...args) {
        const value = serialize.apply(this, args);
        if (args[0]?.nodeName.toLowerCase() === "svg") svgDone ??= performance.now();
        return value;
      };
      FileReader.prototype.readAsDataURL = function (blob) {
        if (blob.type === "image/png") pngDone ??= performance.now();
        return toDataUrl.call(this, blob);
      };
      try {
        const rendered = await window.engineeringVisualization.render(nativeScene);
        return { rendered, total: performance.now() - start,
          svg: svgDone === undefined ? null : svgDone - start,
          png: svgDone === undefined || pngDone === undefined ? null : pngDone - svgDone,
          post: pngDone === undefined ? null : performance.now() - pngDone };
      } finally {
        XMLSerializer.prototype.serializeToString = serialize;
        FileReader.prototype.readAsDataURL = toDataUrl;
      }
    }, scene);
    stage = performance.now();
    const image = validateExports(measured.rendered.svg, Buffer.from(measured.rendered.png, "base64"), measured.rendered);
    Object.assign(timings, {
      browserRenderMs: measured.total, svgMs: measured.svg, pngMs: measured.png, pngPostprocessingMs: measured.post,
      exportValidationMs: elapsed(stage), nativeElements: counts.elements, png: image,
    });
  });
  return timings;
}

async function startClient(site) {
  const client = new Client({ name: "diagram-performance-benchmark", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath, args: [join(root, "scripts", "mcp-server.mjs")], stderr: "inherit",
    env: { EXCALIDRAW_EDITOR_PORT: new URL(site.origin).port, ...(executablePath ? { EXCALIDRAW_BROWSER: executablePath } : {}) },
  });
  const start = performance.now();
  await client.connect(transport);
  return { client, transport, connectMs: elapsed(start) };
}

async function call(client, name, args) {
  const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 120000 });
  assert.ok(!result.isError, result.content[0]?.text);
  return result.structuredContent;
}

async function loadScene(browser, address, expected) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  const start = performance.now();
  try {
    const page = await context.newPage();
    await page.goto(address);
    await page.waitForFunction((count) => {
      const canvas = document.querySelector("canvas.excalidraw__canvas.interactive");
      let fiber = canvas?.[Object.keys(canvas).find((key) => key.startsWith("__reactFiber$"))];
      while (fiber && !fiber.stateNode?.getSceneElementsIncludingDeleted) fiber = fiber.return;
      return fiber?.stateNode.getSceneElementsIncludingDeleted().length === count;
    }, expected, { timeout: 25000 });
    return elapsed(start);
  } finally {
    await context.close();
  }
}

async function measure(browser, name, spec, runner, temperature, sample) {
  const suffix = randomUUID().slice(0, 8);
  let result;
  let exported;
  try {
    const start = performance.now();
    result = await call(runner.client, "generate_diagram", {
      spec, outputName: `perf-${phase}-${suffix}`,
      ...(phase === "after" ? { mode: "fast" } : {}),
    });
    const generationMs = elapsed(start);
    assert.ok(result.editorUrl, result.previewError);
    const loadMs = await loadScene(browser, result.editorUrl, result.elements);
    // Start the export clock after confirming the editor loaded the native scene.
    let exportMs = null;
    if (phase === "after") {
      const exporting = performance.now();
      const source = relative(outputRoot, result.files[`${spec.id}.excalidraw`]).replaceAll("\\", "/");
      exported = await call(runner.client, "export_diagram", { scene: source, outputName: `perf-export-${suffix}` });
      exportMs = elapsed(exporting);
    }
    const totalMs = elapsed(start);
    const row = {
      workload: name, temperature, sample, connectMs: runner.connectMs, generationMs, loadMs,
      firstEditableMs: Math.round((generationMs + loadMs) * 10) / 10,
      exportMs, totalMs, localCalls: exported ? 2 : 1, mcpPeakRssBytes: await peakRss(runner.transport.pid),
      nativeElements: result.elements, png: (exported ?? result).png,
      ...(result.timings ? { generationStages: result.timings } : {}),
      ...(exported?.timings ? { exportStages: exported.timings } : {}),
    };
    await record(row);
    console.log(JSON.stringify(row));
  } finally {
    for (const output of [result, exported].filter(Boolean)) {
      assert.ok(basename(output.output).startsWith("perf-"));
      for (const file of Object.values(output.files)) await unlink(file);
      await rmdir(output.output);
    }
  }
}

await mkdir(dirnameForLog(), { recursive: true });
await writeFile(log, "", { flag: "wx" });
await record({ phase, repeats: Number(repeat), platform: platform(), arch: arch(), cpu: cpus()[0]?.model,
  systemMemoryBytes: totalmem(), node: process.version, measuredAt: new Date().toISOString() });
const ui = await chromium.launch(browserOptions);
try {
  for (const [name, path] of Object.entries(workloads)) {
    const contents = await readFile(join(root, path));
    const input = JSON.parse(contents.toString().replace(/^\uFEFF/, ""));
    await record({ workload: name, spec: path, sha256: hash(contents), profile: await profileStages(input) });
    for (let sample = 1; sample <= Number(repeat); sample++) {
      const start = performance.now();
      const site = await startPreviewServer(0);
      const editorBootstrapMs = elapsed(start);
      const runner = await startClient(site);
      try {
        await record({ editorBootstrapMs, workload: name, sample });
        await measure(ui, name, input, runner, "cold", sample);
        await measure(ui, name, input, runner, "warm", sample);
      } finally {
        await runner.client.close();
        await site.close();
        await unlink(site.state);
      }
    }
  }
} finally {
  await ui.close();
}

function dirnameForLog() {
  return resolve(log, "..");
}
