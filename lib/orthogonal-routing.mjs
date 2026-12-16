const opposite = { left: "right", right: "left", top: "bottom", bottom: "top" };
const horizontal = (side) => side === "left" || side === "right";
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const contains = (outer, inner) => outer !== inner && outer.left <= inner.left && outer.right >= inner.right &&
  outer.top <= inner.top && outer.bottom >= inner.bottom;

export function rectangle(x, y, width, height, margin = 0) {
  return { left: x - margin, right: x + width + margin, top: y - margin, bottom: y + height + margin };
}

export function overlaps(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function crosses(a, b, box) {
  if (a[1] === b[1]) {
    return a[1] > box.top && a[1] < box.bottom && Math.min(a[0], b[0]) < box.right && Math.max(a[0], b[0]) > box.left;
  }
  return a[0] > box.left && a[0] < box.right && Math.min(a[1], b[1]) < box.bottom && Math.max(a[1], b[1]) > box.top;
}

function valid(points, obstacles) {
  return points.slice(1).every((point, i) => obstacles.every((box) => !crosses(points[i], point, box)));
}

function compact(points) {
  const path = [];
  for (const point of points) {
    if (path.length && same(point, path.at(-1))) continue;
    if (path.length > 1) {
      const [a, b] = path.slice(-2);
      const straight = (axis) => a[axis] === b[axis] && b[axis] === point[axis] &&
        (b[1 - axis] - a[1 - axis]) * (point[1 - axis] - b[1 - axis]) >= 0;
      if (straight(0) || straight(1)) path.pop();
    }
    path.push(point);
  }
  return path;
}

function port(box, side, offset = 0) {
  const isHorizontal = horizontal(side);
  const [low, high] = isHorizontal ? [box.top, box.bottom] : [box.left, box.right];
  const crossAxis = Math.max(low + 8, Math.min(high - 8, Math.round((low + high) / 2 + offset)));
  const face = box[side];
  const outward = face + (side === "left" || side === "top" ? -16 : 16);
  return isHorizontal ? [[face, crossAxis], [outward, crossAxis]] : [[crossAxis, face], [crossAxis, outward]];
}

function visibilityPath(s, t, obstacles) {
  const axes = [
    [s[0], t[0], ...obstacles.flatMap(({ left, right }) => [left, right])],
    [s[1], t[1], ...obstacles.flatMap(({ top, bottom }) => [top, bottom])],
  ].map((values) => [...new Set(values)].sort((a, b) => a - b));
  const [xs, ys] = axes;
  if (xs.length * ys.length > 100_000) return null;
  const width = xs.length;
  const index = ([x, y]) => ys.indexOf(y) * width + xs.indexOf(x);
  const start = index(s);
  const goal = index(t);
  const previous = new Map([[start, null]]);
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const current = queue[q];
    if (current === goal) {
      const path = [];
      for (let next = goal; next !== null; next = previous.get(next)) path.push([xs[next % width], ys[Math.floor(next / width)]]);
      return path.reverse();
    }
    const i = current % width;
    const j = Math.floor(current / width);
    const point = [xs[i], ys[j]];
    for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const x = i + di;
      const y = j + dj;
      const next = y * width + x;
      if (x < 0 || x >= width || y < 0 || y >= ys.length || previous.has(next)) continue;
      if (!valid([point, [xs[x], ys[y]]], obstacles)) continue;
      previous.set(next, current);
      queue.push(next);
    }
  }
  return null;
}

export function orthogonalRoute(source, target, obstacles, direction, offset) {
  const xChange = target.left + target.right - source.left - source.right;
  const yChange = target.top + target.bottom - source.top - source.bottom;
  const sideways = xChange < 0 ? "left" : "right";
  const downwards = yChange < 0 ? "top" : "bottom";
  const [first, second] = direction === "LR" ? [sideways, downwards] : [downwards, sideways];
  const sameNode = source === target;
  const combinations = sameNode ? [[first, second], [second, opposite[first]]] :
    [[first, opposite[first]], [second, opposite[second]], [first, opposite[second]], [second, opposite[first]],
      [first, first], [second, second]];
  const expanded = (box) => ({ left: box.left - 9, right: box.right + 9, top: box.top - 9, bottom: box.bottom + 9 });
  const middleObstacles = [...obstacles];
  if (!contains(source, target)) middleObstacles.push(expanded(source));
  if (!contains(target, source)) middleObstacles.push(expanded(target));
  const fallbacks = [];
  for (const [begin, end] of combinations) {
    const [a, s] = port(source, begin, offset);
    const [b, t] = port(target, end, offset);
    if (!valid([a, s], obstacles) || !valid([t, b], obstacles)) continue;
    if (same(s, t)) return compact([a, s, b]);
    const trackX = [(s[0] + t[0]) / 2, s[0], t[0], ...middleObstacles.flatMap(({ left, right }) => [left, right])];
    const trackY = [(s[1] + t[1]) / 2, s[1], t[1], ...middleObstacles.flatMap(({ top, bottom }) => [top, bottom])];
    const vertical = trackX.map((x) => [s, [x, s[1]], [x, t[1]], t]);
    const level = trackY.map((y) => [s, [s[0], y], [t[0], y], t]);
    const route = (horizontal(begin) ? [...vertical, ...level] : [...level, ...vertical])
      .find((points) => valid(compact(points), middleObstacles));
    if (route) return compact([a, ...route, b]);
    fallbacks.push([a, s, t, b]);
  }
  for (const [a, s, t, b] of fallbacks) {
    const route = visibilityPath(s, t, middleObstacles);
    if (route) return compact([a, ...route, b]);
  }
  return null;
}
