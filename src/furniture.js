import { breakRoom, floorBounds, roomJunction, showRoom, workroom } from './layout.js';

export const recreation = {
  shelves: [
    { x: -1.52, z: roomJunction.z + 0.43 },
    { x: 2.93, z: roomJunction.z + 0.43 },
    { x: 3.16, z: 10.20, facingIn: true },
  ],
  coffeeZ: roomJunction.z + 0.47,
  arcade: { x: 6.86, z: 7.52 },
  billiards: { x: 2.62, z: 8.18, width: 2.66, depth: 1.40 },
  water: { x: 7.02, z: 3.93 },
  snacks: { x: -2.84, z: 8.04 },
  puzzle: { x: -1.32, z: 8.69 },
  lounge: { x: -2.74, z: 10.04 },
  sideTable: { x: -1.60, z: 10.12 },
  lamp: { x: 0.57, z: 10.10, height: 1.65 },
  plants: [{ x: 6.94, z: 6.63, size: 0.80 }, { x: 6.89, z: 8.49, size: 0.72 }],
};

const item = (id, label, { x, z }, width, depth) => ({ id, label, x, z, width, depth, turns: 0 });
const artPositions = [-11.65, -7.91, -1.51];
export const furniture = [
  item('billiards', 'Billiards table', recreation.billiards, 2.66, 1.40),
  item('coffee', 'Coffee counter', { x: 5.88, z: recreation.coffeeZ }, 2.42, 0.72),
  item('sofa', 'Couch', { x: 5.8, z: 9.57 }, 2.65, 1.04),
  item('magazine', 'Side table', recreation.sideTable, 0.80, 0.68),
  ...recreation.shelves.map((shelf, index) => item(`books-${index}`, `Bookshelf ${index + 1}`, shelf, 1.55, 0.55)),
  item('arcade', 'Arcade', { x: recreation.arcade.x - 0.10, z: recreation.arcade.z }, 0.86, 0.81),
  item('snacks', 'Snack cart', recreation.snacks, 0.67, 1.16),
  item('puzzle', 'Puzzle table', recreation.puzzle, 1.08, 0.86),
  item('lounge', 'Chair', recreation.lounge, 0.86, 0.94),
  item('lamp', 'Floor lamp', recreation.lamp, 0.58, 0.58),
  ...recreation.plants.map((plant, index) => item(`plants-${index}`, `Plant ${index + 1}`, plant, 0.60, 0.60)),
  ...artPositions.map((x, index) => ({
    ...item(`art-${index}`, `Hallway frame ${index + 1}`, { x, z: workroom.south + 0.104 }, 0.97, 0.13),
    art: true,
  })),
];

export const breakBounds = { left: showRoom.east + 0.10, right: floorBounds.east - 0.15,
  top: roomJunction.z + 0.09, bottom: breakRoom.front - 0.275 };
export const breakDoorLanes = [-0.44, 0.44].map((offset) => breakRoom.doorwayX + offset);
export const pieces = Object.fromEntries(furniture.map((piece) => [piece.id, piece]));
export const placed = (piece, edits) => edits[piece.id] ?? piece;
export const storageKey = '3d-ai-office.furniture.v1';

export function rotateOffset(x, z, turns) {
  return [[x, z], [z, -x], [-x, -z], [-z, x]][turns];
}

export function movePoint(point, piece, position) {
  const [x, z] = rotateOffset(point[0] - piece.x, point[1] - piece.z, position.turns);
  return [position.x + x, position.z + z];
}

export function footprint(piece, position, padding = 0) {
  const swapped = position.turns % 2;
  const halfWidth = (swapped ? piece.depth : piece.width) / 2 + padding;
  const halfDepth = (swapped ? piece.width : piece.depth) / 2 + padding;
  return { left: position.x - halfWidth, right: position.x + halfWidth,
    top: position.z - halfDepth, bottom: position.z + halfDepth };
}

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export function placementError(id, position, edits) {
  const piece = pieces[id];
  if (!piece || !Number.isFinite(position?.x) || !Number.isFinite(position.z) ||
    !Number.isInteger(position.turns) || position.turns < 0 || position.turns > 3) return 'Invalid placement.';
  const box = footprint(piece, position);
  if (piece.art) {
    if (position.z !== piece.z || position.turns !== 0 || box.left < floorBounds.west + 0.25 ||
      box.right > workroom.east - 0.20) return 'Keep the frame on the Workroom wall.';
    if (Math.abs(position.x - workroom.doorX) < (piece.width + workroom.doorWidth) / 2 + 0.04) return 'Keep the doorway clear.';
    if (Math.abs(position.x + 9.30) < 1.36) return 'Keep the studio board clear.';
  } else {
    if (box.left < breakBounds.left || box.right > breakBounds.right ||
      box.top < breakBounds.top || box.bottom > breakBounds.bottom) return 'Keep furniture inside the break room.';
    const entrance = { left: breakRoom.doorwayX - 0.95, right: breakRoom.doorwayX + 0.95,
      top: breakBounds.top, bottom: breakRoom.aisleZ + 0.15 };
    if (overlaps(box, entrance)) return 'Keep the break-room entrance clear.';
  }
  const other = furniture.find((candidate) => candidate.id !== id && Boolean(candidate.art) === Boolean(piece.art) &&
    overlaps(box, footprint(candidate, placed(candidate, edits))));
  return other ? `Too close to ${other.label.toLowerCase()}.` : '';
}

export function loadFurniture() {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    const edits = {};
    for (const { id } of furniture) {
      const position = data?.[id];
      if (position && !placementError(id, position, data)) edits[id] = position;
    }
    return edits;
  } catch {
    return {};
  }
}
