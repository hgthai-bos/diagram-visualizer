import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { exportDiagram, exportFormats, generateDiagram, generationModes, validateDiagram } from "../lib/artifacts.mjs";
import { reusableEngine } from "../lib/browser.mjs";
import { openPreview } from "../lib/editor-client.mjs";
import { getSupportedFills, root } from "../lib/project.mjs";
import { managedOutput, managedScene, readScene, RevisionConflict, revisionInfo, saveScene } from "../lib/scenes.mjs";
import { reviewScene, restyle, checkRoleColors } from "../lib/review.mjs";
import { profiles, library, edges, layouts } from "../lib/standard.mjs";
import { diagramId } from "../lib/spec.mjs";

const server = new McpServer({ name: "engineering-visualization", version: "1.1.0" }, {
  instructions: `Read ${join(root, "AGENTS.md")} for the local engineering workflow. Use a compact version 2 semantic spec and FAST for ordinary diagrams. Return editorUrl as soon as the scene is ready. Use the engineering-diagrams skill. SOURCE accepts supplied files, TRACE accepts events, REVIEW uses validate_diagram. Choose SKETCH or TECHNICAL separately. Export only the requested formats in FAST and STANDARD. Preserve native IDs, saved revisions, and source assumptions.`,
});
const renderer = reusableEngine();
const profileInput = z.enum(Object.keys(profiles));
const graphGuide = [
  "Use {version:2,id,title,family,components:[{id,type,label?,detail?,components?}],relationships:[{from,to,kind?,label?}]}.",
  "IDs are lowercase kebab-case. Nest components for containers. Use core-grid with rows and columns.",
  "For padding use tensor with logical:[48,80],tile:[32,32]. Put capacity in detail. Use parameters for extra facts.",
  "SOURCE/TRACE take id,title and source/trace instead. V1 geometry accepted.",
  "Families: " + Object.keys(layouts).join(", "),
  "Required type per component: " + Object.keys(library).join(", "),
  "Relationship kind: " + Object.keys(edges).join(", "),
].join(" ");
const specInput = z.record(z.string(), z.unknown()).describe(graphGuide);
const formatsInput = z.array(z.enum(exportFormats)).max(2).optional();
const relativeScene = z.string().min(1).max(260).describe("Path to an .excalidraw scene relative to the toolkit output directory.");
const elementId = z.string().min(1).max(260);
const revision = z.string().regex(/^\d{8}-[a-f0-9]{64}$/).describe("Revision returned by read_scene.");
const color = z.string().regex(/^(?:transparent|#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8}))$/i);
const coordinate = z.number().min(-1_000_000).max(1_000_000);
const elementEdits = z.strictObject({
  id: elementId,
  set: z.strictObject({
    text: z.string().max(4000).refine((value) => value.trim().length > 0).optional(),
    x: coordinate.optional(),
    y: coordinate.optional(),
    strokeColor: color.optional(),
    backgroundColor: color.optional(),
    fillStyle: z.enum(await getSupportedFills()).optional(),
    strokeStyle: z.enum(["solid", "dashed", "dotted"]).optional(),
    strokeWidth: z.number().min(0.5).max(16).optional(),
    opacity: z.number().int().min(0).max(100).optional(),
    locked: z.boolean().optional(),
  }).refine((set) => Object.keys(set).length > 0, "Provide at least one changed property."),
});

async function result(operation) {
  try {
    const value = await operation();
    return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value };
  } catch (error) {
    return { content: [{ type: "text", text: error.message }], isError: true };
  }
}

server.registerTool("generate_diagram", {
  title: "Generate an editable engineering diagram",
  description: graphGuide + " Choose the most specific registered role. Use unknown only for genuinely unresolved facts. FAST returns an editable preview and spec. SOURCE analyzes spec.source {revision, files}. TRACE reads spec.trace {runId, unit, events}. STANDARD adds full layout validation. DEEP adds full validation, a report, and SVG and PNG by default.",
  inputSchema: { spec: specInput, profile: profileInput.default("SKETCH"), outputName: diagramId.optional(), mode: z.enum(generationModes).default("fast"), formats: formatsInput },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}, ({ spec, outputName, mode, formats, profile }, extra) => result(async () => {
  const dir = diagramId.parse(outputName ?? spec.id);
  return generateDiagram(spec, join(await managedOutput(true), dir), {
    mode, formats, profile, engine: renderer.run, preview: true,
    onPreview: ({ editorUrl }) => {
      const progressToken = extra._meta?.progressToken;
      if (progressToken === undefined) return;
      return extra.sendNotification({
        method: "notifications/progress",
        params: { progressToken, progress: 1, total: 2, message: `Editable scene ready at ${editorUrl}` },
      }).catch(() => {});
    },
  });
}));

server.registerTool("open_preview", {
  title: "Open the latest saved revision in the local Excalidraw editor",
  description: "Start or reuse the local editor and return a clickable URL for an existing scene. Use the path of the original scene relative to output.",
  inputSchema: { scene: relativeScene },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, ({ scene }) => result(async () => openPreview(await managedScene(scene))));

server.registerTool("read_scene", {
  title: "Read the current native elements and revision of an engineering scene",
  description: "Read the latest browser save or Codex revision. Use elementIds to inspect specific native elements or page through the scene with offset and limit.",
  inputSchema: {
    scene: relativeScene,
    elementIds: z.array(elementId).min(1).max(100).optional(),
    offset: z.number().int().nonnegative().default(0),
    limit: z.number().int().min(1).max(100).default(50),
  },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, ({ scene, elementIds, offset, limit }) => result(async () => {
  const snapshot = await readScene(await managedScene(scene));
  const native = snapshot.scene.elements.filter((element) => !element.isDeleted);
  const ids = elementIds && new Set(elementIds);
  return {
    ...revisionInfo(snapshot),
    totalElements: native.length,
    elements: ids ? native.filter(({ id }) => ids.has(id)) : native.slice(offset, offset + limit),
    ...(ids ? {} : { nextOffset: offset + limit < native.length ? offset + limit : null }),
  };
}));

server.registerTool("patch_scene", {
  title: "Save targeted native element edits as a new local revision",
  description: "Update text, appearance, or the position of independent elements by ID using the revision from read_scene. Existing bindings, IDs, and other edits are preserved. Pass profile alone to restyle compatible saved elements. Reload to see the new revision.",
  inputSchema: { scene: relativeScene, revision, profile: profileInput.optional(), changes: z.array(elementEdits).min(1).max(100).optional() },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}, ({ scene, revision, changes, profile }) => result(async () => {
  const snapshot = await readScene(await managedScene(scene));
  if (snapshot.revision !== revision) throw new RevisionConflict();
  if (profile && changes) throw new Error("Apply profile changes in their own revision.");
  if (profile) return restyle(snapshot, profile, renderer.run);
  if (!changes) throw new Error("Supply changes or a profile.");
  const elements = new Map(snapshot.scene.elements.filter(({ isDeleted }) => !isDeleted).map((element) => [element.id, element]));
  const seen = new Set();
  for (const { id, set } of changes) {
    const element = elements.get(id);
    if (!element) throw new Error(`No active element has the ID ${id}.`);
    if (seen.has(id)) throw new Error(`Combine the changes for element ${id}.`);
    seen.add(id);
    if (set.text !== undefined && element.type !== "text") throw new Error(`Element ${id} is not text.`);
    if ((set.x !== undefined || set.y !== undefined) && (element.containerId || element.boundElements?.length ||
        element.startBinding || element.endBinding || element.type === "frame")) {
      throw new Error(`Move attached elements or frames in the Excalidraw editor (${id}).`);
    }
  }
  await checkRoleColors(snapshot, changes);
  const updated = await renderer.run(({ patch }) => patch(snapshot.scene.elements, changes));
  return saveScene(snapshot.sourcePath, revision, { ...snapshot.scene, elements: updated });
}));

server.registerTool("validate_diagram", {
  title: "Validate a local engineering diagram",
  description: "Use mode review with an existing scene to compare saved labels, styles, evidence and connectors against its spec. Check native geometry and label collisions. Pass a spec to check tile math and native dimensions. An existing scene path is relative to output.",
  inputSchema: { mode: z.enum(["review","validate"]).optional(), spec: specInput.optional(), scene: relativeScene.optional() },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, ({ spec, scene, mode }) => result(async () => {
  if (mode === "review") {
    if (!scene) throw new Error("REVIEW requires an existing scene.");
    return reviewScene(await readScene(await managedScene(scene)), spec, renderer.run);
  }
  if (!spec && !scene) throw new Error("Provide a diagram spec, a relative scene path, or both.");
  return scene ? validateDiagram((await readScene(await managedScene(scene))).scene, spec, renderer.run) :
    validateDiagram(spec, undefined, renderer.run);
}));

server.registerTool("export_diagram", {
  title: "Export an edited local engineering diagram",
  description: "Export the latest saved revision to SVG, high-resolution PNG, or both. Copy the native scene and validation report into a fresh local directory.",
  inputSchema: { scene: relativeScene, revision: revision.optional(), outputName: diagramId, formats: formatsInput },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
}, ({ scene, outputName, formats, revision }) => result(async () =>
  exportDiagram(await managedScene(scene), join(await managedOutput(), outputName), { formats, revision, engine: renderer.run })));

await server.connect(new StdioServerTransport());
process.stdin.once("end", () => { void renderer.close().catch(() => {}); });
