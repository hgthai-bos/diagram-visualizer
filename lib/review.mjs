import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { getSupportedFills, readJson } from "./project.mjs";
import { library, tokens } from "./standard.mjs";
import { parseSpec } from "./spec.mjs";
import { layoutDiagram } from "./layout.mjs";
import { layoutSemantic } from "./semantic-layout.mjs";
import { validateScene } from "./validate.mjs";
import { revisionInfo, saveScene } from "./scenes.mjs";

const active = scene => new Map(scene.elements.filter(e => !e.isDeleted).map(e => [e.id,e]));
const profileOf = scene => scene.elements.find(e => e.customData?.engineeringProfile)?.customData.engineeringProfile ?? "SKETCH";
const properties = ["roughness","roundness","fillStyle","fontFamily","lineHeight"];
const equalText = (a,b) => (a ?? "").replace(/\s+/g," ") === (b ?? "").replace(/\s+/g," ");

export async function checkRoleColors(snapshot, changes) {
  if (!changes.some(({set}) => set.backgroundColor !== undefined)) return;
  const input = await readJson(join(dirname(snapshot.sourcePath),"diagram-spec.json")).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (input?.version !== 2) return;
  const roles = new Map();
  function visit(node) {
    roles.set(node.id, tokens.colors[library[node.type].semantic]);
    node.components?.forEach(visit);
  }
  parseSpec(input).components.forEach(visit);
  for (const {id,set} of changes) {
    if (set.backgroundColor && roles.has(id) && roles.get(id).toLowerCase() !== set.backgroundColor.toLowerCase()) {
      throw new Error("Keep the registered background color for " + id + ". Manual overrides belong in the editor.");
    }
  }
}

async function reference(snapshot, supplied, api) {
  const input = supplied ?? await readJson(join(dirname(snapshot.sourcePath),"diagram-spec.json")).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  const fills = await getSupportedFills();
  if (!input) return {fills};
  const spec = parseSpec(input);
  const layout = spec.version === 2 ? await layoutSemantic(spec,api.measure,fills) : layoutDiagram(spec,fills);
  return {spec,layout,fills};
}

export function reviewScene(snapshot, supplied, engine) {
  return engine(async api => {
    const {spec,layout,fills} = await reference(snapshot,supplied,api);
    const profile = profileOf(snapshot.scene);
    const counts = validateScene(snapshot.scene, fills, {}, {reportCollisions:true});
    const findings = [...counts.collisions];
    const current = active(snapshot.scene);
    if (layout) {
      const expected = active(await api.compile(layout.elements, profile));
      for (const [id,ref] of expected) {
        const e = current.get(id);
        if (!e) {findings.push(id+" missing"); continue;}
        if (!equalText(ref.originalText ?? ref.text, e.originalText ?? e.text)) findings.push(id+" label changed");
        for (const k of ["type",...properties,"strokeStyle","strokeWidth","strokeColor","backgroundColor","startArrowhead","endArrowhead"]) {
          if (!isDeepStrictEqual(e[k] ?? null, ref[k] ?? null)) findings.push(id+" differs in "+k);
        }
        for (const k of ["startBinding","endBinding"]) {
          if (e[k]?.elementId !== ref[k]?.elementId) findings.push(id+" changed "+k);
        }
        if (e.points && profile === "TECHNICAL" && e.points.slice(1).some(([x,y],i) =>
          Math.abs(x-e.points[i][0]) > 0.01 && Math.abs(y-e.points[i][1]) > 0.01)) findings.push(id+" diagonal segment");
        if (e.type === "rectangle" && (Math.abs(e.width-ref.width)>0.1 || Math.abs(e.height-ref.height)>0.1)) {
          findings.push(id+" resized. Check proportions.");
        }
      }
      for (const id of current.keys()) if (!expected.has(id)) findings.push(id+" user addition");
      if (layout.tensors.length) {
        try { validateScene(snapshot.scene, fills, layout, {reportCollisions:true}); }
        catch (error) { findings.push(error.message); }
      }
      const flag = item => {
        if (["unknown","inferred"].includes(item.status)) findings.push(item.id+" "+item.status);
        item.components?.forEach(flag);
      };
      spec.components.forEach(flag);
      spec.relationships?.forEach(flag);
      if (!spec.evidence?.length && !spec.sources.length) findings.push("No independent evidence recorded.");
    } else findings.push("No sidecar. Supply the original specification for semantic checks.");
    return {mode:"review", ...revisionInfo(snapshot),profile,counts,findings,
      evidence:spec?.evidence ?? [], assumptions:spec?.assumptions ?? [],
      scope:"Compared against recorded facts only. Recheck references against the requested revision before approval."};
  });
}

export function restyle(snapshot, profile, engine) {
  return engine(async api => {
    const {layout,fills} = await reference(snapshot,null,api);
    if (!layout) throw new Error("Restyling requires the original diagram-spec.json sidecar.");
    const before = active(await api.compile(layout.elements, profileOf(snapshot.scene)));
    const target = active(await api.compile(layout.elements, profile));
    const changes = [], preserved = [];
    for (const [id,e] of active(snapshot.scene)) {
      const ref = before.get(id), next = target.get(id);
      if (!ref || e.type !== ref.type || e.locked) {preserved.push(id); continue;}
      const set = {};
      for (const k of properties) {
        if (isDeepStrictEqual(e[k] ?? null,ref[k] ?? null)) {
          if (!isDeepStrictEqual(e[k], next[k])) set[k] = next[k] ?? null;
        } else preserved.push(id+"."+k);
      }
      if (e.type === "text" && !e.containerId && set.fontFamily !== undefined) {
        // The SDK recenters text while measuring. Retain explicitly positioned user labels.
        if (e.x !== ref.x) set.x = e.x;
        if (e.y !== ref.y) set.y = e.y;
      }
      if (next.customData?.engineeringProfile) set.customData = {...e.customData,engineeringProfile:profile};
      if (Object.keys(set).length) changes.push({id,set});
    }
    const elements = await api.patch(snapshot.scene.elements,changes);
    const scene = {...snapshot.scene,elements};
    const {collisions} = validateScene(scene,fills,{}, {reportCollisions:true});
    return {...await saveScene(snapshot.sourcePath,snapshot.revision,scene),profile,preserved,collisions};
  });
}
