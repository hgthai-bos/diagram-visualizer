import { library, edges, tokens } from "./standard.mjs";
import style from "./standard.mjs";
import { crosses, orthogonalRoute, overlaps, rectangle } from "./orthogonal-routing.mjs";
import { layoutDiagram } from "./layout.mjs";
import { deriveTiling } from "./tiling.mjs";

const headingSize = 28;
const nodeSize = 16;
const edgeSize = 14;
const nodeInset = 14;

function memoryRegions(node) {
  let cursor = 0;
  const base = node.baseAddress ?? 0;
  const hex = (value) => `0x${value.toString(16).toUpperCase()}`;
  const regions = node.regions.map((region) => {
    const start = region.offset ?? cursor;
    const end = start + region.bytes;
    if (!Number.isSafeInteger(base + end)) throw new Error(`${region.id}: address range exceeds safe integer precision.`);
    cursor = end;
    return {
      id: region.id,
      type: "node",
      label: region.label,
      detail: `[${hex(base + start)}, ${hex(base + end)})\n${region.bytes.toLocaleString("en-US")} bytes`,
      semantic: region.semantic ?? "physical",
      start, end,
    };
  }).sort((a, b) => a.start - b.start);
  for (let index = 1; index < regions.length; index++) {
    if (regions[index].start < regions[index - 1].end) throw new Error(`${node.id}: overlapping memory regions.`);
  }
  return regions;
}

function collect(node, items, depth = 0) {
  if (depth > 8) throw new Error("Nest engineering containers at most eight levels deep.");
  if (items.has(node.id)) throw new Error(`Repeated diagram ID: ${node.id}`);
  const preset = library[node.type];
  const parameters = Object.entries(node.parameters ?? {}).map(([key, value]) => `${key}: ${value}`);
  const tensor = node.type === "tensor" && node.logical;
  const tileSize = node.tile ?? node.logical;
  const detail = tensor ? `Logical ${node.logical.join(" × ")} · Tile ${tileSize.join(" × ")}` :
    node.type === "core-grid" ? `${node.rows} × ${node.columns} cores` :
      node.type === "memory-layout" ? "Address order · schematic heights" : null;
  const item = {
    node, tensor, tileSize,
    text: [node.label ?? preset.label, node.detail, detail, node.shape?.join(" × "), node.bytes && node.bytes + " bytes",
      ["inferred", "unknown"].includes(node.status) && "[" + node.status + "]",
      node.state && "[" + tokens.states[node.state].label + "]", ...parameters].filter(Boolean).join("\n"),
    semantic: node.semantic ?? preset.semantic,
    children: [],
  };
  items.set(node.id, item);
  const children = node.type === "memory-layout" ? memoryRegions(node) : node.components ?? [];
  item.children = children.map((child) => collect(child, items, depth + 1));
  if (items.size > 200) throw new Error("Split semantic diagrams with more than 200 components.");
  return item;
}

function layeredBuckets(children, relations) {
  const owner = new Map();
  function own(item, direct) {
    owner.set(item.node.id, direct);
    for (const child of item.children) own(child, direct);
  }
  for (const child of children) own(child, child);
  const dependencies = new Map(children.map((item) => [item, new Set()]));
  for (const edge of relations) {
    const source = owner.get(edge.from);
    const target = owner.get(edge.to);
    if (source && target && source !== target && edge.kind !== "feedback") dependencies.get(target).add(source);
  }
  const pending = new Set(children);
  const ranked = new Map();
  const buckets = new Map();
  const hasDependencies = [...dependencies.values()].some((set) => set.size);
  while (pending.size) {
    const item = [...pending].find((node) => [...dependencies.get(node)].every((source) => ranked.has(source))) ??
      pending.values().next().value;
    const parents = [...dependencies.get(item)].filter((source) => ranked.has(source));
    const rank = item.node.layer ?? (hasDependencies ? Math.max(0, ...parents.map((source) => ranked.get(source) + 1)) : ranked.size);
    pending.delete(item);
    ranked.set(item, rank);
    if (!buckets.has(rank)) buckets.set(rank, []);
    buckets.get(rank).push(item);
  }
  return [...buckets.entries()].sort(([a], [b]) => a - b).map(([, bucket]) => bucket);
}

function arrange(children, settings, relations, extraGap) {
  if (!children.length) return { width: 0, height: 0 };
  const { layout, direction } = settings;
  if (layout === "grid") {
    const columns = Math.min(settings.columns ?? Math.ceil(Math.sqrt(children.length)), children.length);
    const rows = Math.ceil(children.length / columns);
    const widths = Array(columns).fill(0);
    const heights = Array(rows).fill(0);
    children.forEach((child, index) => {
      widths[index % columns] = Math.max(widths[index % columns], child.width);
      heights[Math.floor(index / columns)] = Math.max(heights[Math.floor(index / columns)], child.height);
    });
    const gap = 60 + extraGap;
    const sum = (values) => values.reduce((total, value) => total + value, 0);
    children.forEach((child, index) => {
      const col = index % columns;
      const row = Math.floor(index / columns);
      child.x = sum(widths.slice(0, col)) + gap * col + (widths[col] - child.width) / 2;
      child.y = sum(heights.slice(0, row)) + gap * row + (heights[row] - child.height) / 2;
    });
    return { width: sum(widths) + gap * (columns - 1), height: sum(heights) + gap * (rows - 1) };
  }
  const horizontal = layout !== "memory" && direction === "LR";
  const primary = horizontal ? "width" : "height";
  const cross = horizontal ? "height" : "width";
  const pPosition = horizontal ? "x" : "y";
  const cPosition = horizontal ? "y" : "x";
  const buckets = layout === "memory" ? children.map((child) => [child]) : layeredBuckets(children, relations);
  const acrossGap = 46 + extraGap;
  const mainGap = (layout === "memory" ? 17 : 96) + extraGap;
  const crossSpan = (bucket) => bucket.reduce((total, item) => total + item[cross], 0) + acrossGap * (bucket.length - 1);
  const span = Math.max(...buckets.map(crossSpan));
  let main = 0;
  for (const bucket of buckets) {
    let across = (span - crossSpan(bucket)) / 2;
    const bucketSize = Math.max(...bucket.map((item) => item[primary]));
    for (const item of bucket) {
      item[pPosition] = main + (bucketSize - item[primary]) / 2;
      item[cPosition] = across;
      across += item[cross] + acrossGap;
    }
    main += bucketSize + mainGap;
  }
  return { [primary]: main - mainGap, [cross]: span };
}

function resize(item, direction, relations, extraGap) {
  const { node, children, measure, tensor, tileSize } = item;
  const width = Math.max(126, node.minWidth ?? 0, measure.width + nodeInset * 2 + 2);
  const height = Math.max(58, measure.height + nodeInset * 2 + 2);
  if (children.length) {
    const childDirection = node.direction ?? direction;
    const isMemory = node.type === "memory-layout";
    for (const child of children) resize(child, childDirection, relations, extraGap);
    if (isMemory) {
      const targetWidth = Math.max(width, ...children.map((child) => child.width));
      for (const child of children) child.width = targetWidth;
    }
    const inside = arrange(children, { ...node, layout: isMemory ? "memory" : node.layout, direction: childDirection }, relations, extraGap);
    const inset = 26;
    item.titleHeight = measure.height + 31;
    item.width = Math.max(width, inside.width + inset * 2);
    item.height = item.titleHeight + inside.height + inset;
    const padding = (item.width - inside.width) / 2;
    for (const child of children) {
      child.x += padding;
      child.y += item.titleHeight;
    }
  } else if (tensor) {
    const { physical, tileGrid } = deriveTiling(node.logical, tileSize);
    item.cellSize = Math.min(7, 310 / physical[1], 240 / physical[0]);
    if (tileGrid[0] * tileGrid[1] > 400) throw new Error(`${node.id}: show a subset of the tile grid (limit 400 displayed tiles).`);
    item.tileLabels = tileSize[1] * item.cellSize >= 120 && tileSize[0] * item.cellSize >= 32;
    const xExtent = physical[1] * item.cellSize;
    const yExtent = physical[0] * item.cellSize;
    item.width = Math.max(width, xExtent + 46);
    item.height = yExtent + measure.height + 58;
  } else if (node.type === "core-grid") {
    item.width = Math.max(width, node.columns * 42 + 40);
    item.height = node.rows * 37 + measure.height + 45;
  } else {
    item.width = width;
    item.height = height;
  }
}

function renderItem(item, x, y, components) {
  const { id, rows, columns, logical } = item.node;
  const { width, height, children, measure, semantic } = item;
  item.box = rectangle(x, y, width, height);
  const compound = children.length || item.tensor || item.node.type === "core-grid";
  const state = tokens.states[item.node.type === "error" ? "error" : item.node.state ?? item.node.type] ?? {};
  const uncertain = ["unknown","inferred"].includes(item.node.status);
  const boundary = children.length || library[item.node.type].shape === "container";
  components.push({ id, kind: compound ? "container" : "rounded-rectangle", at: [x, y], size: [width, height],
    semantic, stroke: state.outline, fill: state.pattern === "cross-hatch" ? state.pattern : undefined,
    dash: uncertain || state.pattern === "dotted" ? "dotted" : boundary ? "dashed" : "solid" });
  const labelY = compound ? y + 12 : y + (height - measure.height) / 2;
  components.push({ id: `${id}-caption`, kind: "text", at: [x + width / 2, labelY], align: "center", text: measure.text, size: nodeSize });
  item.caption = rectangle(x + (width - measure.width) / 2, labelY, measure.width, measure.height, 5);
  for (const child of children) renderItem(child, x + child.x, y + child.y, components);
  const innerY = labelY + measure.height + 15;
  if (item.tensor) {
    const { physical } = deriveTiling(logical, item.tileSize);
    components.push({
      id: `${id}-tiles`, kind: "tiled-tensor", at: [x + (width - physical[1] * item.cellSize) / 2, innerY],
      logical, tile: item.tileSize, cellSize: item.cellSize, labelTiles: item.tileLabels, physicalDimensions: false,
    });
  }
  if (item.node.type === "core-grid") {
    components.push({
      id: `${id}-cells`, kind: "grid", at: [x + (width - columns * 42) / 2, innerY],
      rows, columns, cell: [42, 37], fill: "solid",
      cells: Array.from({ length: rows * columns }, () => ({ semantic })),
    });
  }
}

function edgeLabel(path, measure, obstacles, routes) {
  const length = ([a, b]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const segments = path.slice(1).map((point, index) => [path[index], point]).sort((a, b) => length(b) - length(a));
  for (const [a, b] of segments) {
    for (const ratio of [0.5, 0.25, 0.75]) {
      const x = a[0] + (b[0] - a[0]) * ratio;
      const y = a[1] + (b[1] - a[1]) * ratio;
      const padding = 12;
      const candidates = a[1] === b[1] ?
        [[x - measure.width / 2, y - measure.height - padding], [x - measure.width / 2, y + padding]] :
        [[x + padding, y - measure.height / 2], [x - measure.width - padding, y - measure.height / 2]];
      for (const [left, top] of candidates) {
        const box = rectangle(left, top, measure.width, measure.height, 5);
        if (obstacles.some((obstacle) => overlaps(box, obstacle))) continue;
        if ([...routes, path].some((points) => points.slice(1).some((point, index) => crosses(points[index], point, box)))) continue;
        return { left, top, box };
      }
    }
  }
  return null;
}

function routeEdges(spec, items, parents, metrics, components) {
  const appliedLabels = [];
  const routes = [];
  const captions = [...items.values()].filter(({ children }) => children.length || spec.layout === "timeline").map(({ caption }) => caption);
  const count = new Map();
  for (const [index, edge] of spec.relationships.entries()) {
    const from = items.get(edge.from);
    const to = items.get(edge.to);
    const id = edge.id ?? `flow-${index + 1}`;
    const fromParents = parents.get(from);
    const toParents = parents.get(to);
    const exclude = new Set([from, to, ...fromParents, ...toParents]);
    const direction = fromParents.findLast((container) => toParents.includes(container) && container.node.direction)
      ?.node.direction ?? spec.direction;
    const obstacles = [
      ...[...items.values()].filter((item) => !exclude.has(item))
        .map(({ box }) => rectangle(box.left, box.top, box.right - box.left, box.bottom - box.top, 8)),
      ...captions,
      ...appliedLabels,
    ];
    const seen = count.get(from) ?? 0;
    count.set(from, seen + 1);
    const offset = seen ? (seen % 2 ? 1 : -1) * Math.ceil(seen / 2) * 7 : 0;
    const path = orthogonalRoute(from.box, to.box, obstacles, direction, offset);
    if (!path) return `No clear route for ${id} (${edge.from} to ${edge.to}).`;
    const rule = edges[edge.kind];
    const uncertain = ["unknown","inferred"].includes(edge.status);
    components.push({ id, kind: rule.arrow === "none" ? "line" : rule.arrow === "both" ? "bidirectional-arrow" : "orthogonal-connector",
      points: path, dash: uncertain ? edges.unverified.pattern : rule.pattern,
      stroke: style.palette[rule.stroke], strokeWidth: uncertain ? edges.unverified.width : rule.width });
    if (metrics[index].text) {
      const borders = [...fromParents,...toParents].flatMap(({box:{left,top,right,bottom}}) => [
        rectangle(left,top,1,bottom-top,1),rectangle(right,top,1,bottom-top,1),
        rectangle(left,top,right-left,1,1),rectangle(left,bottom,right-left,1,1),
      ]);
      const measure = metrics[index];
      const placement = edgeLabel(path, measure, [...obstacles, ...borders, from.box, to.box], routes);
      if (!placement) return `No clear caption space for ${id}.`;
      appliedLabels.push(placement.box);
      components.push({ id: `${id}-caption`, kind: "annotation", at: [placement.left, placement.top],
        text: measure.text, size: edgeSize });
    }
    routes.push(path);
  }
  return null;
}

export async function layoutSemantic(spec, measure, fills) {
  const items = new Map();
  const roots = spec.components.map((node) => collect(node, items));
  const parents = new Map();
  function assign(item, path = []) {
    parents.set(item, path);
    for (const child of item.children) assign(child, [...path, item]);
  }
  for (const item of roots) assign(item);
  for (const { from, to } of spec.relationships) {
    if (!items.has(from) || !items.has(to)) throw new Error(`Unknown component in relationship ${from} → ${to}.`);
  }
  const measured = await measure([
    { text: spec.title, fontSize: headingSize, wrapAt: 980 },
    ...[...items.values()].map(({ text }) => ({ text, fontSize: nodeSize, wrapAt: 254 })),
    ...spec.relationships.map(({ label, status }) => ({ text: [label, ["unknown","inferred"].includes(status) && "[" + status + "]"]
      .filter(Boolean).join(" "), fontSize: edgeSize, wrapAt: 160 })),
  ]);
  const title = measured[0];
  [...items.values()].forEach((item, index) => { item.measure = measured[index + 1]; });
  const edgeMetrics = measured.slice(items.size + 1);
  let failure;
  for (const extraGap of [0, 48, 102]) {
    for (const item of roots) resize(item, spec.direction, spec.relationships, extraGap);
    if (spec.layout === "timeline") {
      const span = Math.max(...roots.map(({ node }) => node.start + node.duration));
      const scale = 1260 / span;
      // Preserve exact time geometry. Captions go outside short bars, each event gets its own track.
      let y = 40;
      for (const lane of ["host","transfer","accelerator"]) {
        for (const item of roots.filter(({node}) => node.lane === lane)) {
          item.x = item.node.start * scale + 160;
          item.y = y;
          item.width = item.node.duration * scale;
          item.height = 32;
          y += 96 + item.measure.height + extraGap;
        }
      }
    } else arrange(roots, spec, spec.relationships, extraGap);
    const components = [{ id: "diagram-title", kind: "text", at: [28, 24], text: title.text, size: headingSize }];
    for (const item of roots) {
      const x = 28 + item.x, y = 56 + title.height + item.y;
      if (spec.layout !== "timeline") renderItem(item, x, y, components);
      else {
        const {id,lane,start,duration} = item.node;
        const label = item.measure.text + "  [" + start + ", " + (start + duration) + ") " + spec.architecture.unit;
        components.push({id, kind:"rounded-rectangle", at:[x,y], size:[item.width,item.height], semantic:item.semantic},
          {id:id+"-lane", kind:"text", at:[28,y+3], text:lane, size:nodeSize},
          {id:id+"-caption", kind:"text", at:[x,y-12-item.measure.height], text:label, size:nodeSize});
        item.box = rectangle(x, y, item.width, item.height);
        item.caption = rectangle(x,y-12-item.measure.height,item.measure.width+220,item.measure.height,4);
      }
    }
    failure = routeEdges(spec, items, parents, edgeMetrics, components);
    if (!failure) {
      const result = layoutDiagram({ ...spec, version: 1, components }, fills);
      const byId = new Map(result.elements.map((element) => [element.id, element]));
      spec.relationships.forEach((edge, index) => {
        if (edge.from === edge.to || edges[edge.kind].arrow === "none") return; // Excalidraw treats self-loops as ordinary polylines in this layout.
        const arrow = byId.get(edge.id ?? `flow-${index + 1}`);
        arrow.start = { id: edge.from };
        arrow.end = { id: edge.to };
      });
      return result;
    }
  }
  throw new Error(`${failure} Change the grouping or layout direction, or split the diagram into views.`);
}
