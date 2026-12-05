import { breakBounds, footprint, furniture, placed } from '../furniture.js';

const clearance = 0.26;
const inside = ([x, z], box) => x >= box.left && x <= box.right && z >= box.top && z <= box.bottom;
const walkingBounds = { left: breakBounds.left + clearance, right: breakBounds.right - clearance,
  top: breakBounds.top + clearance, bottom: breakBounds.bottom - clearance };
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function crosses(first, second, box) {
  let enter = 0;
  let leave = 1;
  const limits = [[box.left + 0.001, box.right - 0.001], [box.top + 0.001, box.bottom - 0.001]];
  for (const [index, [low, high]] of limits.entries()) {
    const delta = second[index] - first[index];
    if (Math.abs(delta) < 1e-8) {
      if (first[index] < low || first[index] > high) return false;
      continue;
    }
    const a = (low - first[index]) / delta;
    const b = (high - first[index]) / delta;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return false;
  }
  return true;
}

export function createFurnitureRouter(edits) {
  const obstacles = furniture.filter((piece) => !piece.art)
    .map((piece) => ({ id: piece.id, ...footprint(piece, placed(piece, edits), clearance) }));
  const visible = (a, b, ignoreId) => !obstacles.some((box) => box.id !== ignoreId && crosses(a, b, box));
  const corners = obstacles.flatMap(({ left, right, top, bottom }) =>
    [[left, top], [left, bottom], [right, top], [right, bottom]])
    .filter((point) => inside(point, walkingBounds) && visible(point, point));

  return (start, target, seat) => {
    if (!inside(target, walkingBounds) || !visible(target, target) ||
      (seat && !visible(target, seat.point, seat.id))) return null;
    if (visible(start, target)) return seat ? [start, target, seat.point] : [start, target];
    const points = [start, target, ...corners];
    const costs = points.map(() => Infinity);
    costs[0] = 0;
    const previous = [];
    const pending = new Set(points.keys());
    while (pending.size) {
      let current = -1;
      for (const index of pending) {
        if (current === -1 || costs[index] < costs[current]) current = index;
      }
      if (!Number.isFinite(costs[current])) return null;
      if (current === 1) {
        const route = [];
        for (let index = current; index !== undefined; index = previous[index]) route.push(points[index]);
        route.reverse();
        if (seat) route.push(seat.point);
        return route;
      }
      pending.delete(current);
      for (const next of pending) {
        const cost = costs[current] + distance(points[current], points[next]);
        if (cost < costs[next] && visible(points[current], points[next])) {
          costs[next] = cost;
          previous[next] = current;
        }
      }
    }
    return null;
  };
}
