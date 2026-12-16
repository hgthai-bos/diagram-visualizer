import { normalize } from "./semantic/normalize.mjs";
import { z } from "zod";
import style from "./standard.mjs";
import { library, edges, layouts, tokens } from "./standard.mjs";

export const diagramId = z.string().regex(/^[a-z][a-z0-9-]{0,69}$/);
const semantic = z.enum(Object.keys(style.palette));
const color = z.union([z.enum(Object.keys(tokens.colors)), z.string().regex(/^#[0-9A-Fa-f]{6}$/)]);
const coordinate = z.number().min(-10000).max(10000);
const point = z.tuple([coordinate, coordinate]);
const size = z.number().positive().max(4096);
const label = z.string().min(1).max(500);
const count = z.int().min(1).max(4096);
const shape = z.tuple([count, count]);
const direction = z.enum(["above", "below", "left", "right"]);

const componentStyle = {
  semantic: semantic.optional(),
  stroke: color.optional(),
  strokeWidth: z.number().min(1).max(4).optional(),
  fill: z.string().max(20).optional(),
  dash: z.enum(["solid", "dashed", "dotted"]).optional(),
};
const component = z.strictObject({ id: diagramId });
const box = component.extend({
  kind: z.enum(["rectangle", "rounded-rectangle", "ellipse", "diamond", "container", "memory-region"]),
  at: point,
  size: z.tuple([size, size]),
  label: label.optional(),
  labelSize: z.number().min(12).max(36).optional(),
  ...componentStyle,
});
const text = component.extend({
  kind: z.enum(["text", "annotation"]),
  at: point,
  text: label,
  role: z.enum(["title", "body", "annotation"]).optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  size: z.number().min(12).max(52).optional(),
  color: color.optional(),
  rotate: z.enum(["clockwise", "counterclockwise"]).optional(),
});
const connector = component.extend({
  kind: z.enum(["arrow", "bidirectional-arrow", "orthogonal-connector", "line", "dimension"]),
  points: z.array(point).min(2).max(32),
  stroke: color.optional(),
  strokeWidth: z.number().min(1).max(4).optional(),
  dash: componentStyle.dash,
  label: label.optional(),
  labelSide: direction.optional(),
  labelOffset: z.number().min(8).max(180).optional(),
  rotateLabel: z.boolean().optional(),
}).superRefine((entry, ctx) => {
  for (const [index, end] of entry.points.entries()) {
    if (index === 0) continue;
    const start = entry.points[index - 1];
    if (start[0] === end[0] && start[1] === end[1]) {
      ctx.addIssue({ code: "custom", path: ["points", index], message: "Repeated connector point" });
    }
    if (["orthogonal-connector", "dimension"].includes(entry.kind) && start[0] !== end[0] && start[1] !== end[1]) {
      ctx.addIssue({ code: "custom", path: ["points", index], message: "Expected an axis-aligned segment" });
    }
  }
  if (entry.kind === "dimension" && (entry.points.length !== 2 || !entry.label)) {
    ctx.addIssue({ code: "custom", message: "Dimensions require two endpoints and a label" });
  }
});
const grid = component.extend({
  kind: z.literal("grid"),
  at: point,
  rows: z.int().min(1).max(32),
  columns: z.int().min(1).max(32),
  cell: z.tuple([size, size]),
  cells: z.array(z.strictObject({ label: label.optional(), semantic: semantic.optional() })).max(1024).optional(),
  labelSize: z.number().min(12).max(36).optional(),
  ...componentStyle,
}).refine(({ rows, columns, cells }) => !cells || cells.length === rows * columns, {
  path: ["cells"], message: "Supply one cell per grid position in row-major order",
});
const tiledTensor = component.extend({
  kind: z.literal("tiled-tensor"),
  at: point,
  logical: shape,
  tile: shape,
  cellSize: z.number().min(0.1).max(32),
  labelTiles: z.boolean().default(true),
  physicalDimensions: z.boolean().default(true),
  expected: z.strictObject({
    physical: shape,
    tileGrid: shape,
    totalTiles: z.int().positive(),
    bottomPadding: z.int().nonnegative(),
    rightPadding: z.int().nonnegative(),
  }).optional(),
});
const legend = component.extend({
  kind: z.literal("legend"),
  at: point,
  rowHeight: z.number().min(28).max(60).default(style.legend.rowHeight),
  entries: z.array(z.strictObject({
    label,
    semantic,
    fill: componentStyle.fill,
  })).min(1).max(12),
});
const drawing = z.discriminatedUnion("kind", [box, text, connector, grid, tiledTensor, legend]);
const drawingGroup = component.extend({
  kind: z.literal("group"),
  get children() { return z.array(z.union([drawing, drawingGroup])).min(1).max(250); },
});

const spec = z.strictObject({
  version: z.literal(1),
  id: diagramId,
  title: label,
  sources: z.array(label).max(25).default([]),
  assumptions: z.array(label).max(25).default([]),
  components: z.array(z.union([drawing, drawingGroup])).min(1).max(250),
});

const arrangement = z.enum(["layered", "grid", "memory", "timeline"]);
const flowDirection = z.enum(["LR", "TB"]);
const regions = z.array(z.strictObject({
  id: diagramId,
  label,
  bytes: z.int().positive(),
  offset: z.int().nonnegative().optional(),
  semantic: semantic.optional(),
})).min(1).max(60);
const status = z.enum(["provided","source","runtime","inferred","unknown"]);
const attribution = { status: status.optional(), evidence: z.array(diagramId).max(32).optional() };
const evidence = z.discriminatedUnion("kind", [
  z.strictObject({ id: diagramId, kind: z.literal("source"), path: label, line: z.int().positive(), revision: label }),
  z.strictObject({ id: diagramId, kind: z.literal("runtime"), runId: label, event: label }),
]);
const semanticNode = z.strictObject({
  ...attribution, qualifiedId: z.string().optional(), parent: diagramId.optional(),
  ports: z.array(diagramId).max(24).refine((p) => new Set(p).size === p.length, "Duplicate ports").optional(),
  state: z.enum(Object.keys(tokens.states)).optional(),
  start: z.number().nonnegative().optional(), duration: z.number().positive().optional(),
  lane: z.enum(["host","transfer","accelerator"]).optional(),
  shape: z.array(count).min(1).max(12).optional(), bytes: z.int().positive().optional(),
  id: diagramId,
  type: z.enum(Object.keys(library)),
  label: label.optional(),
  detail: label.optional(),
  semantic: semantic.optional(),
  parameters: z.record(z.string().min(1).max(50), z.union([z.string().max(120), z.number(), z.boolean()]))
    .refine((items) => Object.keys(items).length <= 10, "At most 10 parameters per component.").optional(),
  minWidth: z.number().min(60).max(600).optional(),
  layer: z.int().min(0).max(100).optional(),
  layout: arrangement.optional(),
  direction: flowDirection.optional(),
  columns: z.int().min(1).max(32).optional(),
  rows: z.int().min(1).max(32).optional(),
  logical: shape.optional(),
  tile: shape.optional(),
  regions: regions.optional(),
  baseAddress: z.int().nonnegative().optional(),
  get components() { return z.array(semanticNode).min(1).max(80).optional(); },
}).superRefine((node, ctx) => {
  function invalid(path, message) {
    ctx.addIssue({ code: "custom", path: [path], message });
  }
  if (node.type === "core-grid" && (!node.rows || !node.columns || node.rows * node.columns > 400)) {
    invalid("rows", "A core grid needs rows and columns with at most 400 displayed cores.");
  }
  if (node.type === "tensor" && node.tile && !node.logical) invalid("logical", "Supply the logical tensor shape with the tile shape.");
  if (node.type === "memory-layout" && !node.regions) invalid("regions", "A memory layout needs its regions and byte sizes.");
  if (["tensor", "core-grid", "memory-layout"].includes(node.type) && node.components) {
    invalid("components", "Place this component inside a container to show neighboring components.");
  }
  if (node.type === "group" && !node.components) invalid("components", "A group needs at least one component.");
});
const relationship = z.strictObject({
  id: diagramId.optional(),
  from: diagramId,
  to: diagramId,
  kind: z.enum(Object.keys(edges)).default("data_flow"),
  ...attribution, verified: z.boolean().optional(), sourcePort: diagramId.optional(), targetPort: diagramId.optional(),
  label: label.optional(),
});
export const semanticSpec = z.strictObject({
  standardVersion: z.literal(tokens.standard_version).optional(),
  templateVersion: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
  family: z.enum(Object.keys(layouts)).optional(),
  architecture: z.strictObject({
    id: diagramId, scope: label, level: label, revision: label.optional(), contentHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    runId: label.optional(), unit: z.enum(["ns","us","ms","s"]).optional()
  }).optional(),
  evidence: z.array(evidence).max(800).optional(),
  version: z.literal(2),
  id: diagramId,
  title: label,
  sources: z.array(label).max(25).default([]),
  assumptions: z.array(label).max(25).default([]),
  direction: flowDirection.default("LR"),
  layout: arrangement.default("layered"),
  columns: z.int().min(1).max(32).optional(),
  components: z.array(semanticNode).min(1).max(80),
  relationships: z.array(relationship).max(240).default([]),
});

export function parseSpec(input) {
  const result = (input?.version === 2 ? semanticSpec : spec).safeParse(normalize(input));
  if (!result.success) {
    throw new Error(result.error.issues.map(({ path, message }) => `${path.join(".") || "diagram"}: ${message}`).join("\n"));
  }
  const graph = result.data;
  if (graph.version === 2 && (graph.layout === "timeline" || graph.family === "runtime-timeline") &&
      (graph.layout !== "timeline" || !graph.architecture?.unit || graph.components.some((n) =>
        !n.lane || n.start === undefined || !n.duration || n.components || !Number.isFinite(n.start + n.duration)))) {
    throw new Error("Timeline needs units and flat events with lane, start and duration.");
  }
  return graph;
}

export function deriveTiling(logical, tile) {
  const tileGrid = logical.map((length, axis) => Math.ceil(length / tile[axis]));
  const physical = tileGrid.map((tiles, axis) => tiles * tile[axis]);
  const [rows, columns] = physical;
  const [validRows, validColumns] = logical;
  const bottomPadding = rows - validRows;
  const rightPadding = columns - validColumns;
  const regions = [
    { id: "valid", row: 0, column: 0, rows: validRows, columns: validColumns },
    { id: "right", row: 0, column: validColumns, rows: validRows, columns: rightPadding },
    // Full physical width includes the bottom-right intersection exactly once.
    { id: "bottom", row: validRows, column: 0, rows: bottomPadding, columns },
  ].filter((region) => region.rows * region.columns > 0);
  return { logical, tile, physical, tileGrid, totalTiles: tileGrid[0] * tileGrid[1], bottomPadding, rightPadding, regions };
}
