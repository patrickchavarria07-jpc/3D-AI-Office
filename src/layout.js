export const deskCapacity = 8;
export const floorBounds = { west: -12.62, east: 7.5, north: -4.55, south: 10.85 };
export const roomJunction = { x: -0.02, z: 5.18 };
export const meetingRoom = { west: 2.02, south: 2.18, doorX: 3.72, doorWidth: 1.91, tableX: 4.48, tableZ: -0.9 };
export const workroom = {
  east: meetingRoom.west, south: 3.28, doorX: -6.32, doorWidth: 2.1,
  eastAisleX: 0.76, crossAisleZ: -0.59, doorAisleZ: 2.79,
};
export const hallway = {
  x: (floorBounds.west + floorBounds.east) / 2,
  z: (workroom.south + roomJunction.z) / 2,
  width: floorBounds.east - floorBounds.west,
  depth: roomJunction.z - workroom.south,
  galleryX: -10.85, directoryX: -1.72,
  displayZ: roomJunction.z - 0.26, viewingZ: roomJunction.z - 0.71,
};
export const showRoom = {
  east: -3.4, aisleZ: 5.72,
  northDoorX: -5.76, northDoorWidth: 2.08,
  x: -7.95, z: 7.78, screenX: -12.04, screenZ: 8.16,
  presenter: [-11.42, 8.16], exhibit: [-5.0, 9.16],
  seats: [-9.35, -7.18].flatMap((x) => [6.72, 7.66, 8.60, 9.54].map((z) => [x, z])),
};
export const breakRoom = { x: 2.05, z: 7.85, front: 10.85, doorwayX: 1.08, doorwayWidth: 1.94, aisleZ: 6.66 };

const socialWalls = [
  { axis: 'x', position: meetingRoom.west, min: floorBounds.north, max: workroom.south },
  { axis: 'z', position: meetingRoom.south, min: meetingRoom.west, max: floorBounds.east,
    door: [meetingRoom.doorX, meetingRoom.doorWidth] },
  { axis: 'z', position: workroom.south, min: floorBounds.west, max: workroom.east,
    door: [workroom.doorX, workroom.doorWidth] },
  { axis: 'z', position: roomJunction.z, min: floorBounds.west, max: roomJunction.x,
    door: [showRoom.northDoorX, showRoom.northDoorWidth] },
  { axis: 'z', position: roomJunction.z, min: roomJunction.x, max: floorBounds.east,
    door: [breakRoom.doorwayX, breakRoom.doorwayWidth] },
  { axis: 'x', position: showRoom.east, min: roomJunction.z, max: floorBounds.south },
];

export function hasClearSight(first, second) {
  return !socialWalls.some(({ axis, position, min, max, door }) => {
    const across = axis === 'x' ? 'z' : 'x';
    const delta = second[axis] - first[axis];
    if (delta === 0) return false;
    const progress = (position - first[axis]) / delta;
    if (progress < 0 || progress > 1) return false;
    const crossing = first[across] + progress * (second[across] - first[across]);
    if (crossing < min || crossing > max) return false;
    return !door || Math.abs(crossing - door[0]) >= door[1] / 2;
  });
}

export function workstationPosition(index) {
  const columns = [-4.91, -2.06, -10.61, -7.76];
  const column = Math.floor(index / 4) * 2 + index % 2;
  return [columns[column], index % 4 < 2 ? -2.62 : 0.73];
}
