import { createHash } from "node:crypto";
import { library, edges, layouts, tokens } from "../standard.mjs";

export const digest = (text) => createHash("sha256").update(text).digest("hex");
const key = (s) => String(s).toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d")
  .replace(/[^a-z0-9]+/g, " ").trim();
const aliases = new Map();
for (const [id, role] of Object.entries(library)) {
  for (const alias of [id, role.label, ...role.aliases ?? []]) {
    const prior = aliases.get(key(alias));
    if (prior && prior !== id) throw new Error("Ambiguous role " + alias);
    aliases.set(key(alias), id);
  }
}
function canonical(name) {
  const id = aliases.get(key(name));
  if (!id) throw new Error("Unregistered type " + name + ". Match the intended role first. Types: " + Object.keys(library).join(", "));
  return id;
}
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const byId = (a, b) => compare(a.id, b.id);
const edgeAliases = new Map([["data","data_flow"], ["control","control_flow"], ["du lieu","data_flow"],
  ["dieu khien","control_flow"], ["phu thuoc","dependency"], ["dong bo","synchronization"],
  ["phan hoi","feedback"], ["luong du lieu","data_flow"], ["luong dieu khien","control_flow"],
  ["trinh tu thuc thi","execution_flow"], ["lien ket vat ly","physical_link"],
  ...Object.keys(edges).map((k) => [key(k), k])]);

// A bounded, explicit chain shorthand. General prose is interpreted by the skill.
export function flowGraph(flow) {
  const phrase = key(String(flow).replace(/(?:->|→)/g," through "));
  const parts = phrase.replace(/^.*?\b(?:from|tu)\s+/, "").split(/\s+(?:through|via|to|qua|den|sang|then|roi)\s+/);
  if (parts.length < 2) throw new Error("Use from A through B to C or từ A qua B đến C.");
  const nodes = parts.map(canonical);
  return { components: nodes.map((type) => ({ type })), relationships: nodes.slice(1).map((to,i) => ({from:nodes[i],to})) };
}

export function normalize(input) {
  if (!input || input.version !== 2) return input;
  const { flow, ...spec } = structuredClone(input);
  if (flow !== undefined) {
    if (spec.components || spec.relationships) throw new Error("Supply a flow or an explicit graph.");
    Object.assign(spec, flowGraph(flow));
  }
  const team = Boolean(flow || spec.architecture || spec.family || spec.standardVersion || spec.evidence);
  if (team) {
    spec.standardVersion ??= tokens.standard_version;
    spec.family ??= "data-flow";
    spec.architecture ??= { id: spec.id, scope: spec.id, level: "overview" };
    const policy = layouts[spec.family];
    spec.direction ??= policy?.direction;
    spec.layout ??= policy?.layout;
  }
  const nodes = new Map(), containers = [], ids = new Set();
  function register(node, parent, depth) {
    if (depth > 8 || nodes.size > 200) throw new Error("Split the hierarchy into smaller views.");
    const typed = aliases.get(key(node.type));
    const labeled = node.label && aliases.get(key(node.label));
    // A recognized display alias can refine a generic box. Preserve explicit uncertainty.
    if (team && labeled && node.status !== "unknown" && ["node","group"].includes(typed)) {
      node.type = labeled;
    } else node.type = canonical(node.type);
    if (team && !node.id && node.label && aliases.get(key(node.label)) === node.type) {
      node.label = library[node.type].label;
    }
    node.id ??= node.type;
    if (ids.has(node.id)) throw new Error("Repeated diagram ID: " + node.id);
    ids.add(node.id);
    nodes.set(node.id, node);
    if (node.parent && parent && node.parent !== parent) throw new Error("Conflicting parent for " + node.id);
    if (parent) node.parent = parent;
    const role = library[node.type];
    if (node.semantic && node.semantic !== role.semantic && (team || !["group","node"].includes(node.type))) {
      throw new Error("Use registered color for " + node.type);
    }
    if (team) {
      node.label ??= role.label;
      node.status ??= node.type === "unknown" ? "unknown" : "provided";
      if (node.parameters) node.parameters = Object.fromEntries(Object.entries(node.parameters).sort(([a],[b]) => compare(a,b)));
      node.ports?.sort();
      node.evidence?.sort();
    }
    containers.push(node);
    for (const region of node.regions ?? []) {
      if (ids.has(region.id)) throw new Error("Repeated diagram ID: " + region.id);
      ids.add(region.id);
    }
    for (const child of node.components ?? []) register(child, node.id, depth + 1);
    delete node.components;
  }
  for (const node of spec.components ?? []) register(node, undefined, 0);
  spec.components = [];
  const {id,scope,level} = spec.architecture ?? {};
  for (const node of containers) {
    const path = [node.id];
    let p = node;
    while (p.parent) {
      p = nodes.get(p.parent);
      if (!p || path.includes(p.id) || path.length > 8) throw new Error("Missing parent, cycle or excessive depth for " + node.id);
      path.unshift(p.id);
    }
    if (team) node.qualifiedId = [id,scope,level,...path].map(encodeURIComponent).join("/");
    if (node.parent) (nodes.get(node.parent).components ??= []).push(node);
    else spec.components.push(node);
    if (!team) delete node.parent;
  }
  if (team) {
    const order = layouts[spec.family]?.order ?? [];
    const rank = (n) => order.includes(n.type) ? order.indexOf(n.type) : order.length;
    const sort = (a,b) => (a.layer ?? 0) - (b.layer ?? 0) || (a.start ?? 0) - (b.start ?? 0) ||
      rank(a) - rank(b) || byId(a,b);
    spec.components.sort(sort);
    for (const n of containers) n.components?.sort(sort);
    spec.evidence?.sort(byId);
  }
  const refs = new Map();
  for (const ev of spec.evidence ?? []) {
    if (refs.has(ev.id)) throw new Error("Duplicate evidence ID " + ev.id);
    if (ev.kind === "source" && spec.architecture.revision && ev.revision !== spec.architecture.revision) throw new Error("Stale source revision");
    if (ev.kind === "runtime" && spec.architecture.runId && ev.runId !== spec.architecture.runId) throw new Error("Mixed runtime runs");
    refs.set(ev.id,ev);
  }
  function verify(entry) {
    const provenance = (entry.evidence ?? []).map((ref) => {
      if (!refs.has(ref)) throw new Error("Unknown evidence " + ref);
      return refs.get(ref).kind;
    });
    if (["source","runtime"].includes(entry.status) && !provenance.includes(entry.status)) throw new Error("Missing matching evidence for " + entry.id);
  }
  for (const n of containers) verify(n);
  for (const edge of spec.relationships ?? []) {
    for (const [end, port] of [["from","sourcePort"],["to","targetPort"]]) {
      if (!ids.has(edge[end])) throw new Error("Unknown component in relationship " + edge[end]);
      if (edge[port] && !nodes.get(edge[end])?.ports?.includes(edge[port])) throw new Error("Unknown port " + edge[port]);
    }
    edge.kind = edgeAliases.get(key(edge.kind ?? "data")) ?? edge.kind;
    const def = edges[edge.kind];
    if (edge.kind === "unverified") edge.status ??= "unknown";
    if (team) edge.status ??= "provided";
    if (def?.label_required && !edge.label) throw new Error("Label required for " + edge.kind);
    if (edge.kind === "bidirectional_data" && (!edge.verified || !["source","runtime"].includes(edge.status))) {
      throw new Error("Bidirectional flow requires verified evidence.");
    }
    if (edge.verified && !["source","runtime"].includes(edge.status)) throw new Error("Verified links require evidence.");
    edge.evidence?.sort();
    verify(edge);
    if (team) edge.id ??= "link-" + digest(JSON.stringify([edge.from,edge.sourcePort,edge.to,edge.targetPort,edge.kind,edge.label])).slice(0,16);
  }
  if (team) spec.relationships?.sort(byId);
  const all = new Set(ids);
  for (const [i,edge] of (spec.relationships ?? []).entries()) {
    const name = edge.id ?? "flow-" + (i+1);
    if (all.has(name)) throw new Error("Repeated diagram ID: " + name);
    all.add(name);
  }
  return spec;
}
