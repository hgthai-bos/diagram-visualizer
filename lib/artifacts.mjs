import { lstat, mkdir, mkdtemp, open, realpath, rename, rmdir, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { sourceGraph } from "./adapters/source.mjs";
import { traceGraph } from "./adapters/trace.mjs";
import { profiles } from "./standard.mjs";
import { withEngine } from "./browser.mjs";
import { openGeneratedPreview } from "./editor-client.mjs";
import { layoutDiagram } from "./layout.mjs";
import { getSupportedFills, outputRoot, root } from "./project.mjs";
import { readScene, revisionInfo, RevisionConflict } from "./scenes.mjs";
import { layoutSemantic } from "./semantic-layout.mjs";
import { parseSpec } from "./spec.mjs";
import { validateExports, validateScene } from "./validate.mjs";

const json = (data) => JSON.stringify(data, null, 2) + "\n";
export const generationModes = ["fast", "standard", "deep", "source", "trace"];
export const exportFormats = ["svg", "png"];

function selectedFormats(formats) {
  const values = [...new Set(formats)];
  if (values.some((format) => !exportFormats.includes(format))) throw new Error("Choose svg or png exports.");
  return values;
}

function profile() {
  const timings = {};
  async function time(stage, operation) {
    const start = performance.now();
    try {
      return await operation();
    } finally {
      timings[stage] = performance.now() - start;
    }
  }
  return { timings, time };
}

function artifactSummary(files, scene, counts, image) {
  const windows = process.platform === "win32";
  const quote = (value) => `'${value.replaceAll("'", windows ? "''" : "'\\''")}'`;
  const command = [process.execPath, join(root, "scripts", "render-diagram.mjs"), files[scene]].map(quote).join(" ");
  return {
    output: dirname(files[scene]),
    files,
    ...counts,
    ...(image && { png: image }),
    previewCommand: windows ? `& ${command}` : command,
  };
}

async function requireNewDirectory(path) {
  try {
    await lstat(path);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  throw new Error(`Output already exists. Choose a new directory: ${path}`);
}

async function writeArtifacts(output, files) {
  const parent = dirname(output);
  await mkdir(parent, { recursive: true });
  const targetParent = await realpath(parent);
  const target = join(targetParent, basename(output));
  const stage = await mkdtemp(join(targetParent, ".diagram-"));
  try {
    for (const [name, content] of Object.entries(files)) {
      await writeFile(join(stage, name), content, { flag: "wx" });
    }
    await requireNewDirectory(target);
    await rename(stage, target);
  } catch (error) {
    for (const name of Object.keys(files)) {
      await unlink(join(stage, name)).catch((cleanupError) => {
        if (cleanupError.code !== "ENOENT") throw cleanupError;
      });
    }
    await rmdir(stage);
    throw error;
  }
  return Object.fromEntries(Object.keys(files).map((name) => [name, join(target, name)]));
}

async function addArtifacts(output, files) {
  const written = {};
  try {
    for (const [name, content] of Object.entries(files)) {
      const path = join(output, name);
      const handle = await open(path, "wx");
      written[name] = path;
      try {
        await handle.writeFile(content);
      } finally {
        await handle.close();
      }
    }
  } catch (error) {
    await Promise.all(Object.values(written).map((path) => unlink(path)));
    throw error;
  }
  return written;
}

function report(title, counts, image, version, spec) {
  const lines = [
    `# ${title.replace(/[\r\n]+/g, " ")} validation`,
    "",
    `- PASS — ${counts.elements} native editable elements, including ${counts.labels} text labels.`,
    counts.collisions?.length
      ? `- REVIEW — The saved scene has label or connector overlaps.\n${counts.collisions.map((item) => `  - ${item}`).join("\n")}`
      : `- PASS — Compared bounds for ${counts.labels} text labels and ${counts.connectors} connector segments. No unintended text collisions detected.`,
    ...(image ? [`- PASS — Decoded PNG is ${image.width} × ${image.height} px.`] : []),
    `- PASS — Native Excalidraw SDK processing stayed on loopback. Chromium reported ${version}.`,
    "",
  ];
  for (const tensor of counts.tensors) {
    const valid = tensor.logical[0] * tensor.logical[1];
    const physical = tensor.physical[0] * tensor.physical[1];
    const padded = tensor.regions.filter((region) => region.id !== "valid")
      .map((region) => `${region.id} ${region.rows} × ${region.columns} = ${region.rows * region.columns}`).join(", ");
    lines.push(
      `## Tiling geometry for \`${tensor.id}\``,
      "",
      `- PASS — Logical ${tensor.logical.join(" × ")}, tile ${tensor.tile.join(" × ")}, physical ${tensor.physical.join(" × ")}.`,
      `- PASS — ${tensor.tileGrid.join(" × ")} tile grid, ${tensor.totalTiles} tiles with ${tensor.labelTiles ? "row-major labels" : "labels omitted by the spec"}.`,
      `- PASS — ${tensor.bottomPadding} bottom rows and ${tensor.rightPadding} right columns. Native regions are disjoint and cover ${physical} entries.`,
      `- PASS — ${valid} valid entries and ${physical - valid} padding entries${padded ? ` (${padded})` : ""}.`,
      "",
    );
  }
  if (spec?.sources.length) lines.push("## Sources recorded in the spec", "", ...spec.sources.map((source) => `- ${source}`), "");
  if (spec?.assumptions.length) lines.push("## Assumptions recorded in the spec", "", ...spec.assumptions.map((item) => `- ${item}`), "");
  return lines.join("\n") + "\n";
}

async function renderFiles(api, scene, specId, formats, time) {
  if (!formats.length) return { files: {}, timings: {} };
  const rendered = await time("renderMs", () => api.render(scene, formats));
  if (formats.some((format) => typeof rendered[format] !== "string")) throw new Error("The renderer did not return all requested formats.");
  const png = rendered.png && Buffer.from(rendered.png, "base64");
  const image = await time("exportValidationMs", () => validateExports(rendered.svg, png, rendered));
  return {
    files: {
      ...(rendered.svg && { [`${specId}.svg`]: rendered.svg }),
      ...(png && { [`${specId}.png`]: png }),
    },
    image,
    timings: rendered.timings,
  };
}

export async function generateDiagram(input, output, {
  profile: visual = "SKETCH", mode = "deep", formats = mode === "deep" ? exportFormats : [], engine = withEngine, preview = false, onPreview,
} = {}) {
  if (!generationModes.includes(mode)) throw new Error("Unsupported generation mode.");
  if (!Object.hasOwn(profiles, visual)) throw new Error("Choose SKETCH or TECHNICAL.");
  if (Boolean(input?.source) !== (mode === "source") || Boolean(input?.trace) !== (mode === "trace")) {
    throw new Error("SOURCE requires spec.source and TRACE requires spec.trace. Supply only the matching input.");
  }
  formats = selectedFormats(formats);
  const start = performance.now();
  const { timings, time } = profile();
  const facts = mode === "source" ? await time("analysisMs", () => sourceGraph(input)) :
    mode === "trace" ? await time("analysisMs", () => traceGraph(input)) : input;
  const spec = await time("schemaMs", () => parseSpec(facts));
  const supportedFills = await getSupportedFills();
  const target = resolve(output ?? join(outputRoot, spec.id));
  await requireNewDirectory(target);
  const sceneFile = `${spec.id}.excalidraw`;
  const result = await engine(async (api) => {
    Object.assign(timings, { browserStartupMs: api.browserStartupMs, engineLoadMs: api.engineLoadMs, queueMs: api.queueMs ?? 0 });
    const layout = await time("layoutMs", () => spec.version === 2 ?
      layoutSemantic(spec, (labels) => time("textMeasurementMs", () => api.measure(labels)), supportedFills) :
      layoutDiagram(spec, supportedFills));
    const scene = await time("compileMs", () => api.compile(layout.elements, visual));
    const counts = await time("validationMs", () => validateScene(scene, supportedFills, layout, { checkCollisions: mode !== "fast" }));
    const files = await time("publishSceneMs", () => writeArtifacts(target, {
      [sceneFile]: json(scene), "diagram-spec.json": json(spec),
    }));
    const base = artifactSummary(files, sceneFile, counts);
    const opened = preview ? await time("editorRegisterMs", () => openGeneratedPreview(base)) : base;
    timings.firstEditableMs = performance.now() - start;
    if (onPreview && opened.editorUrl) await onPreview(opened);
    try {
      const rendered = await renderFiles(api, scene, spec.id, formats, time);
      Object.assign(timings, rendered.timings);
      if (mode === "deep") {
        rendered.files["validation-report.md"] = await time("reportMs", () => report(spec.title, counts, rendered.image, api.version, spec));
      }
      Object.assign(files, await time("publishExportsMs", () => addArtifacts(base.output, rendered.files)));
      return { ...opened, ...artifactSummary(files, sceneFile, counts, rendered.image) };
    } catch (error) {
      if (!preview) throw error;
      return { ...opened, exportError: error.message };
    }
  });
  timings.totalMs = performance.now() - start;
  return { ...result, mode, profile: visual, validation: mode === "fast" ? "structural" : "full", timings };
}

export async function validateDiagram(input, suppliedSpec, engine = withEngine) {
  const fills = await getSupportedFills();
  const spec = suppliedSpec ? parseSpec(suppliedSpec) : input?.type !== "excalidraw" ? parseSpec(input) : null;
  if (input?.type === "excalidraw") {
    if (spec?.version === 2) return engine(async ({ measure }) => validateScene(input, fills, await layoutSemantic(spec, measure, fills)));
    const layout = spec ? layoutDiagram(spec, fills) : {};
    return validateScene(input, fills, layout);
  }
  return engine(async ({ compile, measure }) => {
    const layout = spec.version === 2 ? await layoutSemantic(spec, measure, fills) : layoutDiagram(spec, fills);
    return validateScene(await compile(layout.elements), fills, layout);
  });
}

export async function exportDiagram(path, output, { formats = exportFormats, engine = withEngine, revision } = {}) {
  formats = selectedFormats(formats);
  if (!formats.length) throw new Error("Select at least one export format.");
  const start = performance.now();
  const { timings, time } = profile();
  const fills = await getSupportedFills();
  const snapshot = await time("readSceneMs", () => readScene(path));
  if (revision !== undefined && revision !== snapshot.revision) throw new RevisionConflict();
  const { scene, contents } = snapshot;
  const counts = await time("validationMs", () => validateScene(scene, fills, {}, { reportCollisions: snapshot.version > 0 }));
  const id = basename(snapshot.sourcePath).replace(/\.excalidraw$/i, "");
  const target = resolve(output);
  await requireNewDirectory(target);
  const rendered = await engine(async (api) => {
    Object.assign(timings, { browserStartupMs: api.browserStartupMs, engineLoadMs: api.engineLoadMs, queueMs: api.queueMs ?? 0 });
    return { ...await renderFiles(api, scene, id, formats, time), version: api.version };
  });
  Object.assign(timings, rendered.timings);
  const sceneFile = `${id}.excalidraw`;
  const validationReport = await time("reportMs", () => report(id, counts, rendered.image, rendered.version));
  const files = await time("publishExportsMs", () => writeArtifacts(target, {
    [sceneFile]: contents,
    ...rendered.files,
    "validation-report.md": validationReport,
  }));
  timings.totalMs = performance.now() - start;
  return { ...artifactSummary(files, sceneFile, counts, rendered.image), exportedRevision: revisionInfo(snapshot), timings };
}
