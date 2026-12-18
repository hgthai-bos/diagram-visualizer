import style, { profiles } from "./standard.mjs";
import { layoutQuality } from "./layout-quality.mjs";
import { nativeTypes } from "./native-scene.mjs";

const tolerance = 0.001;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function rotated(x, y, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [x * cos - y * sin, x * sin + y * cos];
}

function textBounds({ x, y, width, height, angle }) {
  const center = [x + width / 2, y + height / 2];
  const halfWidth = (Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height) / 2;
  const halfHeight = (Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height) / 2;
  return { left: center[0] - halfWidth, right: center[0] + halfWidth, top: center[1] - halfHeight, bottom: center[1] + halfHeight };
}

function segmentHitsText(start, end, label) {
  const { x, y, width, height, angle } = label;
  const center = [x + width / 2, y + height / 2];
  const from = rotated(start[0] - center[0], start[1] - center[1], -angle);
  const to = rotated(end[0] - center[0], end[1] - center[1], -angle);
  const halfSize = [width / 2 + 1, height / 2 + 1];
  let enter = 0;
  let leave = 1;
  for (let axis = 0; axis < 2; axis++) {
    const change = to[axis] - from[axis];
    if (Math.abs(change) < tolerance) {
      if (Math.abs(from[axis]) > halfSize[axis]) return false;
      continue;
    }
    const crossings = [(-halfSize[axis] - from[axis]) / change, (halfSize[axis] - from[axis]) / change];
    enter = Math.max(enter, Math.min(...crossings));
    leave = Math.min(leave, Math.max(...crossings));
    if (enter > leave) return false;
  }
  return true;
}

function connectorPoints(connector) {
  const absolutePoints = connector.points.map(([x, y]) => [connector.x + x, connector.y + y]);
  if (connector.angle === 0) return absolutePoints;
  const axes = [0, 1].map((axis) => absolutePoints.map((point) => point[axis]));
  const [cx, cy] = axes.map((values) => (Math.min(...values) + Math.max(...values)) / 2);
  return absolutePoints.map(([x, y]) => {
    const [dx, dy] = rotated(x - cx, y - cy, connector.angle);
    return [cx + dx, cy + dy];
  });
}

export function validateScene(scene, supportedFills, layout = {}, { reportCollisions = false, checkCollisions = true } = {}) {
  assert(scene?.type === "excalidraw" && scene.version === 2 && Array.isArray(scene.elements), "Expected an Excalidraw v2 scene.");
  assert(Object.keys(scene.files ?? {}).length === 0, "Diagrams must use native elements. Embedded image files are unsupported.");
  const elements = scene.elements.filter((element) => element && !element.isDeleted);
  assert(elements.length > 0 && elements.length <= 1600, "Expected 1 to 1600 visible scene elements.");
  const byId = new Map();
  const text = [];
  const segments = [];
  for (const element of elements) {
    assert(nativeTypes.has(element.type), `Unsupported scene element type: ${element.type}`);
    assert(typeof element.id === "string" && element.id && !byId.has(element.id), "Missing or duplicate native element ID.");
    byId.set(element.id, element);
    const { x, y, width, height, angle } = element;
    assert([x, y, width, height, angle].every(Number.isFinite) && width >= 0 && height >= 0, `Invalid geometry for ${element.id}`);
    assert(supportedFills.includes(element.fillStyle), `Invalid fill style for ${element.id}: ${element.fillStyle}`);
    if (element.type === "text") {
      assert(typeof element.text === "string" && element.text.trim() && width > 0 && height > 0, `Invalid text element ${element.id}`);
      text.push(element);
    }
    if (element.type === "line" || element.type === "arrow") {
      assert(Array.isArray(element.points) && element.points.length >= 2 && element.points.length <= 200 &&
        element.points.every((point) => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite)),
      `Invalid points for ${element.id}`);
      const points = connectorPoints(element);
      for (let index = 1; index < points.length; index++) {
        segments.push({ id: element.id, from: points[index - 1], to: points[index] });
      }
    }
  }

  const collisions = checkCollisions ? findCollisions(text, segments) : [];
  const reportedCollisions = [...new Set(collisions)].slice(0, 20);
  if (!reportCollisions) assert(collisions.length === 0, `Text collisions:\n${reportedCollisions.join("\n")}`);
  for (const fit of layout.textFits ?? []) {
    const element = byId.get(fit.id);
    assert(element?.type === "text" && element.width <= fit.width && element.height <= fit.height, `${fit.id} does not fit inside its shape or grid cell.`);
  }
  for (const tensor of layout.tensors ?? []) verifyTensor(tensor, byId, profiles[elements.find(e => e.customData?.engineeringProfile)?.customData.engineeringProfile ?? "SKETCH"]);
  return {
    elements: elements.length, labels: text.length, connectors: segments.length, tensors: layout.tensors ?? [],
    ...(reportCollisions && { collisions: reportedCollisions }),
    ...(layout.semantic && {quality:{...layoutQuality(layout.semantic,scene),
      attempts:layout.quality?.attempts,chosen:layout.quality?.chosen}}),
  };
}

function findCollisions(text, segments) {
  const labels = text.map((element) => ({ element, bounds: textBounds(element) }));
  const collisions = [];
  for (const [index, { element, bounds }] of labels.entries()) {
    const { left, right, top, bottom } = bounds;
    for (let next = index + 1; next < labels.length; next++) {
      const other = labels[next];
      if (left < other.bounds.right && right > other.bounds.left && top < other.bounds.bottom && bottom > other.bounds.top) {
        collisions.push(`${element.id} overlaps text ${other.element.id}`);
      }
    }
    for (const segment of segments) {
      if (element.containerId === segment.id) continue; // Excalidraw masks its own arrow label.
      if (segmentHitsText(segment.from, segment.to, element)) {
        collisions.push(`${element.id} crosses ${segment.id}`);
      }
    }
  }
  return collisions;
}

function verifyTensor(tensor, byId, profile) {
  const { id, at: [x, y], unit, physical: [rows, columns], regions, tile, tileGrid, totalTiles } = tensor;
  const [logicalRows, logicalColumns] = tensor.logical;
  const totalArea = regions.reduce((sum, region) => sum + region.rows * region.columns, 0);
  assert(totalArea === rows * columns, `${id}: tile regions do not cover the physical area.`);
  const checkRect = (suffix, expected) => {
    const element = byId.get(`${id}-${suffix}`);
    assert(element?.type === "rectangle" &&
      [element.x, element.y, element.width, element.height].every((value, i) => Math.abs(value - expected[i]) < tolerance),
    `${id}-${suffix}: native rectangle geometry differs from the tensor layout.`);
    return element;
  };
  const physical = checkRect("physical", [x, y, columns * unit, rows * unit]);
  const roundedTiles = physical.backgroundColor.toLowerCase() === style.palette.physical.toLowerCase();
  for (const [index, region] of regions.entries()) {
    const right = region.column + region.columns;
    const bottom = region.row + region.rows;
    assert(region.row >= 0 && region.column >= 0 && bottom <= rows && right <= columns, `${id}: region exceeds physical boundaries.`);
    for (const other of regions.slice(index + 1)) {
      assert(right <= other.column || region.column >= other.column + other.columns ||
        bottom <= other.row || region.row >= other.row + other.rows, `${id}: tensor regions overlap.`);
    }
    const bounds = [x + region.column * unit, y + region.row * unit, region.columns * unit, region.rows * unit];
    const element = checkRect(region.id, bounds);
    const semantic = region.id === "valid" ? "valid" : "padding";
    const layeredPadding = roundedTiles && semantic === "padding";
    const paint = layeredPadding ? style.paddingHatch : style.palette[semantic];
    assert(element.backgroundColor.toLowerCase() === paint.toLowerCase() &&
      element.fillStyle === (semantic === "valid" ? profile.fill : style.paddingFill),
    `${id}-${region.id}: inconsistent semantic fill.`);
    if (layeredPadding) {
      const base = checkRect(`${region.id}-base`, bounds);
      assert(base.fillStyle === "solid" && base.backgroundColor.toLowerCase() === style.palette.padding.toLowerCase(),
        `${id}-${region.id}: inconsistent padding backing.`);
    }
  }
  const outline = checkRect("valid-outline", [x, y, logicalColumns * unit, logicalRows * unit]);
  assert(outline.strokeColor.toLowerCase() === style.validOutline.toLowerCase(), `${id}: valid data outline is miscolored.`);
  if (!roundedTiles) {
    for (const [rowOrColumn, count, getEndpoints] of [
      ["row", tileGrid[0], (i) => [[x, y + i * tile[0] * unit], [x + columns * unit, y + i * tile[0] * unit]]],
      ["column", tileGrid[1], (i) => [[x + i * tile[1] * unit, y], [x + i * tile[1] * unit, y + rows * unit]]],
    ]) {
      for (let index = 1; index < count; index++) {
        const boundary = byId.get(`${id}-${rowOrColumn}-${index}`);
        assert(boundary?.type === "line" && boundary.strokeStyle === "dashed" &&
          connectorPoints(boundary).flat().every((value, i) => Math.abs(value - getEndpoints(index).flat()[i]) < tolerance),
        `${id}: tile ${rowOrColumn} boundary ${index} is missing or misplaced.`);
      }
    }
  }
  const [tileWidth, tileHeight] = [tile[1] * unit, tile[0] * unit];
  for (let tileIndex = 0; tileIndex < totalTiles; tileIndex++) {
    const tileX = x + (tileIndex % tileGrid[1]) * tileWidth;
    const tileY = y + Math.floor(tileIndex / tileGrid[1]) * tileHeight;
    if (roundedTiles) {
      const inset = tensor.tileInset;
      const border = checkRect(`tile-border-${tileIndex}`, [tileX + inset, tileY + inset, tileWidth - 2 * inset, tileHeight - 2 * inset]);
      assert(Boolean(border.roundness) === (profile.corner === "rounded") && border.strokeStyle === style.tileStroke, `${id}: tile border ${tileIndex} must match profile corners and be dashed.`);
    }
    if (tensor.labelTiles) {
      const label = byId.get(`${id}-tile-${tileIndex}`);
      assert(label?.type === "text" && label.text === `tile ${tileIndex}` && label.x >= tileX &&
        label.x + label.width <= tileX + tileWidth && label.y >= tileY &&
        label.y + label.height <= tileY + tileHeight, `${id}: missing, misplaced, or overflowing tile label ${tileIndex}.`);
    }
  }
  if (tensor.physicalDimensions) {
    for (const [axis, length] of [["rows", rows], ["columns", columns]]) {
      const arrowId = `${id}-physical-${axis}`;
      const arrow = byId.get(arrowId);
      const endpoints = arrow && connectorPoints(arrow);
      const positionAxis = axis === "columns" ? 0 : 1;
      const shapeStart = positionAxis === 0 ? x : y;
      assert(arrow?.type === "arrow" && arrow.startArrowhead && arrow.endArrowhead && endpoints.length === 2 &&
        Math.abs(endpoints[0][positionAxis] - shapeStart) < tolerance &&
        Math.abs(endpoints[1][positionAxis] - shapeStart - length * unit) < tolerance &&
        Math.abs(endpoints[0][1 - positionAxis] - endpoints[1][1 - positionAxis]) < tolerance &&
        endpoints[0][1 - positionAxis] < (positionAxis === 0 ? y : x) &&
        byId.get(`${arrowId}-label`)?.text === `${length} physical ${axis}`, `${id}: invalid physical dimension for ${axis}.`);
    }
  }
}

export function validateExports(svg, png, expected) {
  if (svg !== undefined) {
    assert(typeof svg === "string" && svg.startsWith("<svg") && /<(path|text)\b/.test(svg), "SVG export has no rendered vectors.");
    assert(!/<(?:image|foreignObject)\b/i.test(svg), "SVG includes a non-native raster or embedded document.");
    assert(!/\burl\(\s*['"]?(?:https?:|\/)|\b(?:href|src)\s*=\s*['"](?:https?:|\/)/i.test(svg), "SVG references an external asset.");
    if (/<text\b/.test(svg)) assert(/data:[a-z0-9.+\/-]+;base64,/i.test(svg), "SVG text is missing its embedded font.");
  }
  if (!png) return undefined;
  assert(png.length > 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => png[i] === byte), "PNG signature is invalid.");
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert(width > 0 && height > 0 && width === expected.width && height === expected.height, "PNG dimensions do not match the decoded render.");
  assert(expected.ink > 100, "PNG render has insufficient non-white pixels.");
  return { width, height };
}
