import { z } from "zod";
import { parseSpec, deriveTiling } from "../../lib/spec.mjs";
import { profiles, library, edges, layouts } from "../../lib/standard.mjs";
import { asScene } from "../../lib/native-scene.mjs";
import { validateScene } from "../../lib/validate.mjs";
import { traceGraph } from "../../lib/adapters/trace.mjs";
import { parseSuppliedSource } from "../../lib/adapters/source-core.mjs";
import { requireValue, Problem } from "./store.mjs";
import fills from "virtual:engineering-fills";

export const id = z.uuid();
export const revision = z.string().regex(/^[0-9]{8}-[a-f0-9]{64}$/);
const profile = z.enum(Object.keys(profiles));
const coordinate = z.number().min(-10000).max(10000);
const patch = z.strictObject({
  id: z.string().min(1).max(260),
  set: z.strictObject({
    text: z.string().trim().min(1).max(2000).optional(),
    x: coordinate.optional(), y: coordinate.optional(),
    strokeWidth: z.number().min(0.5).max(8).optional(),
    locked: z.boolean().optional(),
  }).refine(obj => Object.keys(obj).length > 0),
});
const fields = {diagramId: id, revision};
const read = {diagramId: id, revision: revision.optional()};
const spec = z.record(z.string(), z.unknown()).describe(
  "A v2 semantic graph with id, title, family, components [{id,type,label?,layer?,ports?,components?}] and relationships [{from,to,kind?,sourcePort?,targetPort?}], " +
  "or {version:2,id,title,flow} for a simple English or Vietnamese chain. Families: " +
  Object.keys(layouts).join(", ") + ". Roles: " + Object.keys(library).join(", ") + ". Edges: " + Object.keys(edges).join(", "));
export const inputs = {
  generate_diagram: z.strictObject({spec:spec.optional(), profile:profile.default("SKETCH"),
    mode:z.enum(["fast","standard","deep","source","trace"]).default("standard"), evidenceId:id.optional()}),
  get_diagram: z.strictObject({...read, mode:z.literal("review").optional(), offset:z.int().min(0).max(1600).default(0)}),
  update_diagram: z.strictObject({...fields, changes:z.array(patch).min(1).max(50).optional(), profile:profile.optional()}),
  save_revision: z.strictObject({...fields, restoreRevision:revision.optional()}),
  export_diagram: z.strictObject({...read, format:z.enum(["svg","png","excalidraw"])}),
  list_my_diagrams: z.strictObject({offset:z.int().min(0).max(100000).default(0)}),
  get_visual_standard: z.strictObject({}),
};
export const nativeSave = z.strictObject({...fields, profile, scene:z.record(z.string(),z.unknown())});
export const history = z.strictObject({diagramId:id, before:z.int().positive().optional()});

export function parsed(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) throw new Problem(400, "Invalid input at " +
    (result.error.issues[0].path.join(".").slice(0,100) || "arguments") + ". Check the tool schema.");
  return result.data;
}

function graph(raw) {
  requireValue(raw?.version === 2, "Provide a version 2 semantic spec.");
  requireValue(JSON.stringify(raw).length <= 72000, "Use a smaller graph.");
  try {
    const data = parseSpec(raw);
    const walk = nodes => nodes.flatMap(n => [n, ...walk(n.components || [])]);
    const nodes = walk(data.components);
    let cost = 0;
    for (const n of nodes) {
      cost += (n.regions?.length ?? 0) + (n.type === "core-grid" ? n.columns*n.rows : 0);
      if (n.logical) cost += deriveTiling(n.logical,n.tile || n.logical).totalTiles;
    }
    requireValue(cost <= 400 && nodes.length <= 80 && data.relationships.length <= 120);
    return data;
  } catch {
    throw new Problem(400, "Invalid semantic graph. Check registered roles, unique IDs, links and size limits.");
  }
}

export async function newDocument(db, {mode,profile,spec,evidenceId}) {
  if (["fast","standard","deep"].includes(mode)) {
    requireValue(spec && !evidenceId && !spec.sources?.length && !spec.source && !spec.trace && !spec.evidence?.length,
      "FAST, STANDARD and DEEP take only a supplied graph. Use a private evidence grant for SOURCE or TRACE.");
    spec = graph(spec);
  } else {
    requireValue(evidenceId && !spec, "Use only the authorized evidenceId in SOURCE or TRACE.", 403);
    spec = await db.evidence(mode,evidenceId);
  }
  return {spec, mode, profile, scene:null, nativeProfile:profile, changes:[]};
}

// Evidence can only be approved by a same-origin browser operation. No MCP file, URL or shell input.
export async function authorize(db, input) {
  const {mode,payload,title} = parsed(z.strictObject({mode:z.enum(["source","trace"]),
    confirmed:z.literal(true), title:z.string().trim().min(1).max(150),
    payload:z.record(z.string(),z.unknown())}),input);
  const base={id:"evidence-view",title};
  requireValue(JSON.stringify(payload).length <= 32000, "Select at most 32k characters of evidence.");
  if (mode==="source") {
    const paths=Object.keys(payload.files || {});
    requireValue(paths.length>0 && paths.length<=8 && paths.every(p =>
      /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,80}\.(c|h|cc|cpp|hpp|cxx|md|txt)$/.test(p) && !p.includes("..")),
      "Select only C/C++ or text excerpts with simple filenames.");
  }
  try {
    const data = mode==="trace" ? traceGraph({...base,trace:payload}) : parseSuppliedSource({...base,source:payload});
    return await db.grant(mode,graph(data));
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem(400,"Unable to process this evidence. Check the selected file format.");
  }
}

export function checkedScene(input) {
  try {
    const sc = asScene(input);
    requireValue(sc.elements.length <= 1600 && sc.elements.every(e =>
      !e.link && !e.fileId && [e.x,e.y,e.width,e.height].every(x=>Math.abs(x)<=100000)));
    validateScene(sc, fills, {}, {checkCollisions:false});
    return {type:"excalidraw",version:2,source:"Excalidraw",elements:sc.elements,files:{},
      appState:{viewBackgroundColor: /^#[a-f0-9]{6}$/i.test(sc.appState?.viewBackgroundColor) ?
        sc.appState.viewBackgroundColor : "#ffffff"}};
  } catch {throw new Problem(400,"Use a valid native scene with shapes and text only, without external links.");}
}
