import style from "./standard.mjs";
import { deriveTiling } from "./tiling.mjs";

const shapeTypes = {
  rectangle: "rectangle",
  "rounded-rectangle": "rectangle",
  container: "rectangle",
  "memory-region": "rectangle",
  ellipse: "ellipse",
  diamond: "diamond",
};
const labelOffsets = { above: [0, -1], below: [0, 1], left: [-1, 0], right: [1, 0] };
const rotation = { clockwise: Math.PI / 2, counterclockwise: -Math.PI / 2 };

export function layoutDiagram(spec, supportedFills) {
  const elements = [];
  const tensors = [];
  const textFits = [];
  const seen = new Set();

  function reserve(id) {
    if (seen.has(id)) throw new Error(`Repeated diagram ID: ${id}`);
    seen.add(id);
  }

  function add(element, groupIds) {
    reserve(element.id);
    if (!supportedFills.includes(element.fillStyle)) {
      throw new Error(`${element.id}: SDK does not support fill style "${element.fillStyle}"`);
    }
    elements.push({ ...element, groupIds });
  }

  function shape(entry, groups, overrides = {}) {
    const [x, y] = entry.at;
    const [width, height] = entry.size;
    const type = shapeTypes[entry.kind];
    const properties = {
      id: entry.id,
      type,
      x, y, width, height,
      rounded: ["rounded-rectangle", "container"].includes(entry.kind),
      strokeColor: style.palette[entry.stroke] ?? entry.stroke ?? style.stroke,
      strokeWidth: entry.strokeWidth ?? style.strokeWidth,
      strokeStyle: entry.dash ?? "solid",
      backgroundColor: style.palette[entry.semantic] ?? "transparent",
      fillStyle: entry.fill ?? (entry.semantic === "padding" ? style.paddingFill : style.fill),
      ...overrides,
    };
    if (entry.semantic === "padding" && properties.fillStyle === style.paddingFill) {
      add({ ...properties, id: `${entry.id}-base`, strokeColor: "transparent", fillStyle: "solid" }, groups);
      properties.backgroundColor = style.paddingHatch;
    }
    add(properties, groups);
  }

  function text(entry, groups, middle = false) {
    const [x, y] = entry.at;
    const role = entry.role ?? (entry.kind === "annotation" ? "annotation" : "body");
    add({
      id: entry.id, type: "text", x, y,
      text: entry.text,
      fontSize: entry.size ?? style.fonts[role],
      strokeColor: style.palette[entry.color] ?? entry.color ?? style.palette.annotation,
      fillStyle: style.fill,
      anchor: entry.align ?? "left",
      middle,
      bindTo: entry.bindTo,
      angle: rotation[entry.rotate] ?? 0,
    }, groups);
  }

  function centeredLabel(id, label, center, groups, options = {}) {
    text({ id, at: center, text: label, align: "center", ...options }, groups, true);
  }

  function connector(entry, groups) {
    const [[x, y]] = entry.points;
    const arrow = entry.kind !== "line";
    const both = ["dimension", "bidirectional-arrow"].includes(entry.kind);
    const dimension = entry.kind === "dimension" ? style.dimension : null;
    add({
      id: entry.id,
      type: arrow ? "arrow" : "line",
      x, y,
      points: entry.points.map(([px, py]) => [px - x, py - y]),
      strokeColor: style.palette[entry.stroke] ?? entry.stroke ?? style.stroke,
      strokeWidth: entry.strokeWidth ?? dimension?.strokeWidth ?? style.strokeWidth,
      strokeStyle: entry.dash ?? "solid",
      fillStyle: style.fill,
      ...(arrow && { startArrowhead: both ? "arrow" : null, endArrowhead: "arrow" }),
    }, groups);
    if (entry.label) {
      const [endX, endY] = entry.points.at(-1);
      const center = [(x + endX) / 2, (y + endY) / 2];
      const labelFitsInline = y === endY
        ? Math.abs(endX - x) >= entry.label.length * style.fonts.annotation * 0.7 + 24
        : Math.abs(endY - y) >= style.fonts.annotation * 2 + 24;
      if (dimension && labelFitsInline && entry.labelSide === undefined && entry.labelOffset === undefined && entry.rotateLabel === undefined) {
        centeredLabel(`${entry.id}-label`, entry.label, center, groups, { role: "annotation", bindTo: entry.id });
        return;
      }
      const side = entry.labelSide ?? (x === endX ? "left" : "above");
      const [dx, dy] = labelOffsets[side];
      const offset = entry.labelOffset ?? dimension?.labelOffset ?? 21;
      centeredLabel(`${entry.id}-label`, entry.label, [center[0] + dx * offset, center[1] + dy * offset], groups, {
        role: "annotation",
        rotate: entry.rotateLabel ? "counterclockwise" : undefined,
      });
    }
  }

  function gridLines(id, at, rows, columns, cell, groups, dash = style.tileStroke) {
    const [x, y] = at;
    const [width, height] = cell;
    for (let column = 1; column < columns; column++) {
      const columnX = x + column * width;
      connector({ id: `${id}-column-${column}`, kind: "line", points: [[columnX, y], [columnX, y + rows * height]], dash, strokeWidth: style.tileStrokeWidth }, groups);
    }
    for (let row = 1; row < rows; row++) {
      const rowY = y + row * height;
      connector({ id: `${id}-row-${row}`, kind: "line", points: [[x, rowY], [x + columns * width, rowY]], dash, strokeWidth: style.tileStrokeWidth }, groups);
    }
  }

  function grid(entry, groups) {
    const [x, y] = entry.at;
    const [width, height] = entry.cell;
    const size = [entry.columns * width, entry.rows * height];
    if (size.some((edge) => edge > 3200)) throw new Error(`${entry.id}: diagram grid is too large to export`);
    shape({ ...entry, kind: "rectangle", size }, groups);
    for (const [index, cell] of (entry.cells ?? []).entries()) {
      const row = Math.floor(index / entry.columns);
      const column = index % entry.columns;
      const id = `${entry.id}-cell-${index}`;
      const at = [x + column * width, y + row * height];
      if (cell.semantic) {
        shape({ id, kind: "rectangle", at, size: entry.cell, semantic: cell.semantic, fill: entry.fill }, groups, { strokeColor: "transparent" });
      }
    }
    gridLines(entry.id, entry.at, entry.rows, entry.columns, entry.cell, groups, entry.dash);
    for (const [index, cell] of (entry.cells ?? []).entries()) {
      if (!cell.label) continue;
      const row = Math.floor(index / entry.columns);
      const column = index % entry.columns;
      const labelId = `${entry.id}-cell-${index}-label`;
      centeredLabel(labelId, cell.label, [x + (column + 0.5) * width, y + (row + 0.5) * height], groups, { size: entry.labelSize });
      textFits.push({ id: labelId, width: width - 12, height: height - 8 });
    }
  }

  function tiledTensor(entry, groups) {
    const tensor = deriveTiling(entry.logical, entry.tile);
    for (const [property, expected] of Object.entries(entry.expected ?? {})) {
      if (JSON.stringify(expected) !== JSON.stringify(tensor[property])) {
        throw new Error(`${entry.id}: expected ${property} ${JSON.stringify(expected)}, derived ${JSON.stringify(tensor[property])}`);
      }
    }
    const [x, y] = entry.at;
    const [rows, columns] = tensor.physical;
    const [tileRows, tileColumns] = tensor.tileGrid;
    const unit = entry.cellSize;
    const [tileWidth, tileHeight] = [entry.tile[1] * unit, entry.tile[0] * unit];
    const [width, height] = [columns * unit, rows * unit];
    if (width > 3200 || height > 3200 || tensor.totalTiles > 400) {
      throw new Error(`${entry.id}: reduce display scale or use a schematic grid for this tensor`);
    }
    const margin = style.tensorFrameMargin;
    shape({
      id: entry.id, kind: "container", at: [x - margin, y - margin],
      size: [width + margin * 2, height + margin * 2], semantic: "physical", fill: "solid",
    }, groups, { cornerRadius: style.tensorFrameRadius });
    shape({
      id: `${entry.id}-physical`, kind: "container", at: [x, y], size: [width, height], fill: "solid", semantic: "physical",
    }, groups, { strokeColor: "transparent", cornerRadius: style.tensorFrameRadius });

    for (const region of tensor.regions) {
      shape({
        id: `${entry.id}-${region.id}`,
        kind: "rectangle",
        at: [x + region.column * unit, y + region.row * unit],
        size: [region.columns * unit, region.rows * unit],
        semantic: region.id === "valid" ? "valid" : "padding",
      }, groups, { strokeColor: "transparent" });
    }
    const tileInset = Math.min(style.tileOutlineInset, tileWidth / 10, tileHeight / 10);
    for (let row = 0; row < tileRows; row++) {
      for (let column = 0; column < tileColumns; column++) {
        const index = row * tileColumns + column;
        const tileX = x + column * tileWidth;
        const tileY = y + row * tileHeight;
        // A lightly filled native rectangle can be grabbed from its interior.
        shape({
          id: `${entry.id}-tile-border-${index}`, kind: "rounded-rectangle",
          at: [tileX + tileInset, tileY + tileInset],
          size: [tileWidth - 2 * tileInset, tileHeight - 2 * tileInset],
          strokeWidth: style.tileStrokeWidth, dash: style.tileStroke,
        }, groups, { backgroundColor: style.tileFill, fillStyle: "solid" });
        if (entry.labelTiles) {
          centeredLabel(`${entry.id}-tile-${index}`, `tile ${index}`, [tileX + tileWidth * 0.27, tileY + tileHeight * 0.24], groups);
        }
      }
    }
    shape({
      id: `${entry.id}-valid-outline`, kind: "rounded-rectangle", at: [x, y],
      size: [entry.logical[1] * unit, entry.logical[0] * unit], stroke: style.validOutline,
    }, groups);
    if (entry.physicalDimensions) {
      const { tensorColumnOffset: columnOffset, tensorRowOffset: rowOffset } = style.dimension;
      connector({
        id: `${entry.id}-physical-columns`, kind: "dimension",
        points: [[x, y - columnOffset], [x + width, y - columnOffset]], label: `${columns} physical columns`,
      }, groups);
      connector({
        id: `${entry.id}-physical-rows`, kind: "dimension",
        points: [[x - rowOffset, y], [x - rowOffset, y + height]], label: `${rows} physical rows`,
      }, groups);
    }
    tensors.push({ id: entry.id, at: entry.at, unit, tileInset, labelTiles: entry.labelTiles, physicalDimensions: entry.physicalDimensions, ...tensor });
  }

  function legend(entry, groups) {
    reserve(entry.id);
    const [x, y] = entry.at;
    const [width, height] = style.legend.swatch;
    for (const [index, item] of entry.entries.entries()) {
      const top = y + index * entry.rowHeight;
      shape({
        id: `${entry.id}-swatch-${index}`, kind: "rectangle",
        at: [x, top], size: [width, height], semantic: item.semantic, fill: item.fill,
      }, groups);
      text({ id: `${entry.id}-entry-${index}`, at: [x + width + style.legend.gap, top + height / 2], text: item.label, role: "annotation" }, groups, true);
    }
  }

  function draw(entry, groups = []) {
    if (entry.kind === "group") {
      reserve(entry.id);
      for (const child of entry.children) draw(child, [`group-${entry.id}`, ...groups]);
    } else if (entry.kind in shapeTypes) {
      const boxGroups = entry.label ? [`group-${entry.id}`, ...groups] : groups;
      shape(entry, boxGroups);
      if (entry.label) {
        const [x, y] = entry.at;
        const [width, height] = entry.size;
        const id = `${entry.id}-label`;
        centeredLabel(id, entry.label, [x + width / 2, y + height / 2], boxGroups, { size: entry.labelSize });
        const inset = entry.kind === "diamond" ? 0.56 : entry.kind === "ellipse" ? 0.7 : 1;
        textFits.push({ id, width: width * inset - 10, height: height * inset - 8 });
      }
    } else if (entry.kind === "text" || entry.kind === "annotation") {
      text(entry, groups);
    } else if (entry.kind === "grid") {
      grid(entry, groups);
    } else if (entry.kind === "tiled-tensor") {
      tiledTensor(entry, groups);
    } else if (entry.kind === "legend") {
      legend(entry, groups);
    } else {
      connector(entry, groups);
    }
  }

  for (const entry of spec.components) draw(entry);
  if (elements.length > 1600) throw new Error("Split this diagram into smaller scenes (limit 1600 native elements).");
  return { elements, tensors, textFits };
}
