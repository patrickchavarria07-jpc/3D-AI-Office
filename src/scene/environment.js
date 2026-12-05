import * as THREE from 'three';
import { box, cylinder, material, mesh, textTexture } from './primitives.js';
import { breakRoom, recreation, studioBoard } from './routine.js';
import { lamp, makeArcade, makeBookshelf, makeWaterStation, rug } from './furnishings.js';
import { movePoint, pieces } from '../furniture.js';
import { downwardLamp, officeLighting } from './lighting.js';
import { floorBounds, hallway, meetingRoom, roomJunction, showRoom, workroom } from '../layout.js';

const wallSurface = material('#a89a89');
const trim = material('#665b53', { metalness: 0.12 });
const edge = material('#1a2231');
const wood = material('#be9777');
const cream = material('#e2d8cf');
const fabric = material('#69738f');
const lightStrip = new THREE.MeshBasicMaterial({ color: '#bbd9ff' });
const partitionHeight = 2.48;
const partitionTrim = 0.065;

function makeFloorTexture() {
  const texture = textTexture(256, 256, (ctx, width, height) => {
    ctx.fillStyle = '#765441';
    ctx.fillRect(0, 0, width, height);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const tone = 149 + ((x * 17 + y * 13) % 21);
        ctx.fillStyle = `rgb(${tone},${tone - 34},${tone - 55})`;
        ctx.fillRect(x * 64 + 1, y * 64 + 1, 62, 62);
      }
    }
    let seed = 13;
    for (let i = 0; i < 5500; i++) {
      seed = (seed * 48271) % 2147483647;
      const x = seed % width;
      seed = (seed * 48271) % 2147483647;
      ctx.fillStyle = i % 2 ? '#50322222' : '#ffe1b423';
      ctx.fillRect(x, seed % height, 1 + seed % 9, 1);
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function skylineTexture() {
  return textTexture(768, 256, (ctx, width, height) => {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#394c78');
    sky.addColorStop(0.55, '#7292bb');
    sky.addColorStop(1, '#d9acb1');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 27; i++) {
        const x = i * 31 - row * 15;
        const roof = 133 + (i * 59 + row * 17) % 91;
        const size = 19 + i * 11 % 18;
        ctx.fillStyle = row ? '#485c80' : '#697a9d';
        ctx.fillRect(x, roof, size, height - roof);
        for (let y = roof + 9; y < height; y += 13) {
          ctx.fillStyle = (i + y) % 5 ? '#9caac059' : '#ffe3bf9c';
          ctx.fillRect(x + 5, y, 4, 3);
          ctx.fillRect(x + 13, y, 4, 3);
        }
      }
    }
  });
}

export function plant(parent, x, z, size = 1, y = 0) {
  const group = new THREE.Group();
  parent.add(group);
  group.position.set(x, y, z);
  group.scale.setScalar(size);
  const pot = material('#d8c2b4');
  const soil = material('#403342');
  const greens = ['#357d6a', '#54937a', '#74a188'].map((color) => material(color));
  cylinder(group, pot, 0.25, 0.18, 0.34, 0, 0.17, 0);
  cylinder(group, soil, 0.215, 0.215, 0.017, 0, 0.343, 0);
  for (let i = 0; i < 8; i++) {
    const angle = i * 2.39996;
    const height = 0.46 + (i % 4) * 0.125;
    const stem = new THREE.Group();
    stem.rotation.y = angle;
    stem.position.y = 0.32;
    group.add(stem);
    const leaf = mesh(stem, new THREE.SphereGeometry(1, 10, 7), greens[i % 3], 0.16, height * 0.65, 0);
    leaf.scale.set(height * 0.52, 0.115, 0.05);
    leaf.rotation.z = 0.86;
  }
}

export function chair(parent, x, z, angle = 0, seat = fabric) {
  const chair = new THREE.Group();
  parent.add(chair);
  chair.position.set(x, 0, z);
  chair.rotation.y = angle;
  box(chair, seat, 0.63, 0.14, 0.6, 0, 0.57, 0, 0.06);
  box(chair, seat, 0.64, 0.56, 0.13, 0, 0.87, 0.28, 0.06);
  cylinder(chair, edge, 0.09, 0.1, 0.43, 0, 0.28, 0);
  for (let arm = 0; arm < 4; arm++) {
    const support = box(chair, edge, 0.54, 0.055, 0.065, 0, 0.09, 0);
    support.rotation.y = arm * Math.PI / 4;
  }
}

function divider(walls, axis, position, min, max, surface, doors = [], lining) {
  const height = partitionHeight;
  function panel(start, end, bottom, top, material, depth) {
    if (end <= start) return;
    const midpoint = (start + end) / 2;
    const span = end - start;
    const vertical = (bottom + top) / 2;
    if (axis === 'x') box(walls, material, depth, top - bottom, span, position, vertical, midpoint);
    else box(walls, material, span, top - bottom, depth, midpoint, vertical, position);
    if (!lining || material !== surface) return;
    const inner = position + lining.direction * (depth / 2 + 0.012);
    if (axis === 'x') box(walls, lining.surface, 0.024, top - bottom, span, inner, vertical, midpoint);
    else box(walls, lining.surface, span, top - bottom, 0.024, midpoint, vertical, inner);
  }
  let last = min;
  for (const { center, width } of doors) {
    const start = center - width / 2;
    const end = center + width / 2;
    panel(last, start, 0, height, surface, 0.15);
    panel(start, end, 2.04, height, surface, 0.15);
    panel(start, end, 2.04, 2.13, trim, 0.19);
    last = end;
  }
  panel(last, max, 0, height, surface, 0.15);
  panel(min, max, height, height + partitionTrim, trim, 0.19);
}

function doorwaySign(walls, label, x, z, angle = 0, clearance = 0.082) {
  const sign = textTexture(448, 112, (ctx) => {
    ctx.fillStyle = '#263c3d';
    ctx.fillRect(0, 0, 448, 112);
    ctx.fillStyle = '#daf1da';
    ctx.font = '700 47px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 224, 58, 408);
  });
  const surface = new THREE.MeshBasicMaterial({ map: sign, toneMapped: false });
  const geometry = new THREE.PlaneGeometry(1.37, 0.34);
  for (const side of [-1, 1]) {
    const offset = side * clearance;
    const plaque = mesh(walls, geometry, surface, x + Math.sin(angle) * offset, 2.30, z + Math.cos(angle) * offset);
    plaque.rotation.y = angle + (side < 0 ? Math.PI : 0);
    plaque.castShadow = false;
  }
}

function makeMeeting(parent, walls) {
  const panel = wallSurface;
  divider(walls, 'x', meetingRoom.west, floorBounds.north + 0.09, meetingRoom.south, panel);
  divider(walls, 'z', meetingRoom.south, meetingRoom.west, floorBounds.east - 0.09, panel,
    [{ center: meetingRoom.doorX, width: meetingRoom.doorWidth }]);
  doorwaySign(walls, 'MEETING ROOM', meetingRoom.doorX, meetingRoom.south);
  const area = new THREE.Group();
  area.position.set(meetingRoom.tableX, 0, meetingRoom.tableZ);
  parent.add(area);
  rug(area, 4.7, 4.55, 0, 0, '#52716a');
  const tabletop = cylinder(area, wood, 1.24, 1.24, 0.13, 0, 0.94, 0, 48);
  tabletop.scale.z = 0.9;
  cylinder(area, edge, 0.2, 0.33, 0.85, 0, 0.46, 0);
  cylinder(area, trim, 0.46, 0.47, 0.07, 0, 0.08, 0);
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI * i / 2;
    chair(area, Math.sin(angle) * 1.68, Math.cos(angle) * 1.55, angle);
  }
  plant(area, 0, 0, 0.44, 1.01);
  box(area, cream, 0.42, 0.027, 0.25, 0.58, 1.02, 0.27, 0.012).rotation.y = 0.25;
  box(area, edge, 0.37, 0.033, 0.25, -0.48, 1.02, -0.31, 0.01).rotation.y = -0.3;
  plant(parent, 6.64, -3.46, 1.11);
  plant(parent, 6.96, 2.96, 1.2);
}

function makeBreakRoomFloor(room, backZ) {
  const west = showRoom.east;
  const east = floorBounds.east - 0.10;
  const north = roomJunction.z;
  const width = east - west;
  const depth = backZ - north;
  const tile = textTexture(256, 256, (ctx) => {
    const colors = ['#678681', '#9aaca1', '#8fa49a', '#72918a'];
    ctx.fillStyle = '#d9d7c5';
    ctx.fillRect(0, 0, 256, 256);
    for (let index = 0; index < colors.length; index++) {
      const x = (index % 2) * 128;
      const y = Math.floor(index / 2) * 128;
      ctx.fillStyle = colors[index];
      ctx.fillRect(x + 2, y + 2, 124, 124);
      ctx.fillStyle = '#ffffff26';
      ctx.fillRect(x + 6, y + 6, 116, 3);
    }
  });
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.repeat.set(Math.round(width / 1.38), Math.round(depth / 1.38));
  tile.anisotropy = 4;
  const floor = mesh(room, new THREE.PlaneGeometry(width, depth), material('#ffffff', { map: tile }),
    (west + east) / 2, 0.014, (north + backZ) / 2);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
}

function makeBilliardsTable(room) {
  const { x, z, width, depth } = recreation.billiards;
  const base = material('#332937');
  const rail = material('#ac7552');
  const felt = material('#367958');
  const pocket = material('#171b22');
  const top = 0.87;
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) box(room, base, 0.21, 0.75, 0.21, x + side * 1.0, 0.38, z + end * 0.49, 0.035);
    for (const end of [-1, 1]) {
      box(room, rail, 1.06, 0.12, 0.115, x + end * 0.62, top + 0.05, z + side * (depth - 0.115) / 2, 0.027);
    }
    box(room, rail, 0.115, 0.12, 1.00, x + side * (width - 0.115) / 2, top + 0.05, z, 0.027);
  }
  box(room, base, width, 0.20, depth, x, top - 0.105, z, 0.065);
  box(room, felt, width - 0.12, 0.032, depth - 0.12, x, top, z, 0.02);
  for (const px of [-1.22, 0, 1.22]) {
    for (const pz of [-0.60, 0.60]) cylinder(room, pocket, 0.081, 0.081, 0.018, x + px, top + 0.042, z + pz, 16);
  }
  const ball = new THREE.SphereGeometry(0.042, 12, 8);
  const colors = ['#e7ddd1', '#efc863', '#ee835b', '#34344d', '#ab738c', '#7db7cb', '#be6152'];
  const positions = [[-0.64, 0.02], [0.37, 0], [0.45, -0.046], [0.45, 0.046], [0.53, -0.091], [0.53, 0], [0.53, 0.091]];
  for (const [index, [dx, dz]] of positions.entries()) {
    mesh(room, ball, material(colors[index], { roughness: 0.29 }), x + dx, top + 0.06, z + dz);
  }
  const cue = cylinder(room, cream, 0.012, 0.019, 1.17, x - 0.32, top + 0.055, z + 0.37, 10);
  cue.rotation.z = Math.PI / 2;
}

function makeBreakRoom(room, walls, capture) {
  const wall = wallSurface;
  const upholstery = material('#a15f50');
  const coffee = material('#614742');
  const lining = material('#346963');
  const backZ = breakRoom.front - 0.18;
  makeBreakRoomFloor(room, backZ);
  capture(room, 'billiards', () => makeBilliardsTable(room));
  divider(walls, 'x', showRoom.east, roomJunction.z, breakRoom.front, wall,
    [], { surface: lining, direction: 1 });
  divider(walls, 'z', backZ, showRoom.east, 7.4, wall, [], { surface: lining, direction: -1 });
  const sideDepth = backZ - roomJunction.z;
  box(walls, lining, 0.026, partitionHeight, sideDepth, floorBounds.east - 0.132, partitionHeight / 2,
    roomJunction.z + sideDepth / 2);
  box(walls, trim, 7.40, 0.15, 0.045, 3.67, 0.085, backZ - 0.08);
  const { doorwayX, doorwayWidth } = breakRoom;
  const wallEnd = 7.4;
  const partition = walls;
  divider(partition, 'z', roomJunction.z, roomJunction.x, wallEnd, wall,
    [{ center: doorwayX, width: doorwayWidth }], { surface: lining, direction: 1 });
  box(walls, lining, roomJunction.x - showRoom.east, partitionHeight, 0.024,
    (roomJunction.x + showRoom.east) / 2, partitionHeight / 2, roomJunction.z + 0.087);
  box(partition, lightStrip, doorwayWidth - 0.14, 0.028, 0.038, doorwayX, 2.026, roomJunction.z + 0.08);
  doorwaySign(walls, 'BREAK ROOM', doorwayX, roomJunction.z, 0, 0.104);

  capture(room, 'coffee', () => {
    const coffeeStation = new THREE.Group();
    coffeeStation.position.z = recreation.coffeeZ;
    room.add(coffeeStation);
    box(coffeeStation, edge, 2.33, 0.83, 0.64, 5.88, 0.45, 0, 0.055);
    box(coffeeStation, wood, 2.42, 0.10, 0.72, 5.88, 0.91, 0, 0.043);
    box(coffeeStation, cream, 0.63, 0.52, 0.44, 6.07, 1.22, -0.04, 0.045);
    box(coffeeStation, edge, 0.51, 0.30, 0.052, 6.07, 1.18, 0.193, 0.018);
    box(coffeeStation, lightStrip, 0.18, 0.035, 0.035, 6.07, 1.39, 0.201);
    cylinder(coffeeStation, coffee, 0.064, 0.052, 0.13, 6.07, 1.035, 0.23);
    for (const x of [6.58, 6.79, 6.99]) cylinder(coffeeStation, cream, 0.066, 0.057, 0.14, x, 1.02, 0.06);
  });

  capture(room, 'sofa', () => {
    box(room, edge, 2.54, 0.26, 0.97, 5.8, 0.19, 9.49, 0.065);
    for (const x of [5.04, 5.8, 6.56]) {
      box(room, upholstery, 0.68, 0.20, 0.72, x, 0.43, 9.41, 0.075);
    }
    box(room, upholstery, 2.54, 0.69, 0.25, 5.8, 0.63, 9.91, 0.085);
    for (const x of [4.59, 7.01]) box(room, upholstery, 0.21, 0.42, 0.94, x, 0.48, 9.47, 0.075);
    box(room, cream, 0.37, 0.32, 0.17, 5.13, 0.73, 9.69, 0.07).rotation.z = 0.23;
    box(room, material('#b36a55'), 0.39, 0.34, 0.17, 6.48, 0.74, 9.69, 0.07).rotation.z = -0.25;
  });

  for (const [index, { x, z, size }] of recreation.plants.entries()) {
    capture(room, `plants-${index}`, () => plant(room, x, z, size));
  }

  capture(room, 'magazine', () => {
    const { x: tableX, z: tableZ } = recreation.sideTable;
    const table = cylinder(room, wood, 0.40, 0.40, 0.10, tableX, 0.58, tableZ);
    table.scale.z = 0.85;
    cylinder(room, edge, 0.09, 0.20, 0.53, tableX, 0.28, tableZ);
    cylinder(room, cream, 0.07, 0.056, 0.12, tableX + 0.10, 0.68, tableZ - 0.05);
    box(room, material('#ab6e58'), 0.29, 0.045, 0.20, tableX - 0.17, 0.66, tableZ - 0.07, 0.012).rotation.y = 0.3;
  });

  for (const [index, { x, z, facingIn }] of recreation.shelves.entries()) {
    const shelf = new THREE.Group();
    shelf.position.set(x, 0, z);
    if (facingIn) shelf.rotation.y = Math.PI;
    capture(room, `books-${index}`, () => room.add(shelf));
    makeBookshelf(shelf, 0, 0);
  }
  capture(room, 'arcade', () => makeArcade(room, recreation.arcade.x, recreation.arcade.z));

  const { snacks, puzzle, lounge } = recreation;
  rug(room, 2.21, 1.42, -2.05, 9.82, '#785659');
  capture(room, 'snacks', () => {
    box(room, edge, 0.57, 0.80, 1.05, snacks.x, 0.44, snacks.z, 0.045);
    box(room, wood, 0.67, 0.08, 1.16, snacks.x, 0.88, snacks.z, 0.04);
    for (const [index, color] of ['#c98767', '#9ead72', '#dcad66'].entries()) {
      box(room, material(color), 0.22, 0.16, 0.21, snacks.x, 1.0, snacks.z + (index - 1) * 0.34, 0.025);
    }
  });

  capture(room, 'puzzle', () => {
    box(room, wood, 1.08, 0.09, 0.86, puzzle.x, 0.77, puzzle.z, 0.04);
    cylinder(room, edge, 0.10, 0.22, 0.72, puzzle.x, 0.37, puzzle.z);
    const tiles = ['#d3aa80', '#8cb9ab', '#ad87a2'].map((color) => material(color));
    for (let index = 0; index < 12; index++) {
      box(room, tiles[index % tiles.length], 0.15, 0.028, 0.135,
        puzzle.x - 0.30 + index % 4 * 0.19, 0.83, puzzle.z - 0.18 + Math.floor(index / 4) * 0.175, 0.012);
    }
  });

  capture(room, 'lounge', () => {
    box(room, edge, 0.83, 0.32, 0.88, lounge.x, 0.18, lounge.z, 0.06);
    box(room, upholstery, 0.77, 0.19, 0.84, lounge.x, 0.43, lounge.z, 0.07);
    box(room, upholstery, 0.86, 0.58, 0.18, lounge.x, 0.64, lounge.z + 0.38, 0.07);
  });

  const { x: lampX, z: lampZ, height } = recreation.lamp;
  let bulb;
  let glow;
  const classicGlow = new THREE.PointLight('#ffc17a', 10, 5, 2);
  capture(room, 'lamp', () => {
    bulb = lamp(room, lampX, lampZ, height);
    glow = downwardLamp(room, bulb);
    classicGlow.position.copy(glow.position);
    room.add(classicGlow);
  });
  let realistic = false;
  function syncLamp() {
    glow.visible = realistic && bulb.visible;
    classicGlow.visible = !realistic && bulb.visible;
  }
  syncLamp();
  return {
    toggle() { bulb.visible = !bulb.visible; syncLamp(); },
    setRealistic(enabled) { realistic = enabled; syncLamp(); },
  };
}

function makeShowRoom(room) {
  const stage = material('#6f5149');
  const seating = material('#6e7394');
  const { x, z, screenX, screenZ } = showRoom;
  rug(room, 8.7, 4.8, x, z + 0.40, '#554c6a');
  box(room, stage, 1.05, 0.06, 3.8, screenX + 0.08, 0.033, screenZ, 0.025);
  box(room, edge, 0.17, 1.71, 3.72, screenX, 1.38, screenZ, 0.065);
  box(room, edge, 0.33, 0.57, 0.22, screenX, 0.29, screenZ);
  const slide = textTexture(768, 332, (ctx) => {
    ctx.fillStyle = '#292734';
    ctx.fillRect(0, 0, 768, 332);
    ctx.fillStyle = '#bca2ed';
    ctx.fillRect(43, 48, 78, 8);
    ctx.font = '700 28px sans-serif';
    ctx.fillText('AI STUDIO', 43, 103);
    ctx.fillStyle = '#f3ebfe';
    ctx.font = '700 76px sans-serif';
    ctx.fillText('SHOW & TELL', 43, 205);
    ctx.fillStyle = '#d3c3de';
    ctx.font = '500 29px sans-serif';
    ctx.fillText('Fridays at 3 PM', 47, 266);
  });
  const screen = mesh(room, new THREE.PlaneGeometry(3.53, 1.52),
    new THREE.MeshBasicMaterial({ map: slide, toneMapped: false }), screenX + 0.092, 1.38, screenZ);
  screen.rotation.y = Math.PI / 2;
  screen.castShadow = false;
  for (const [seatX, seatZ] of showRoom.seats) chair(room, seatX + 0.09, seatZ, Math.PI / 2, seating);

  const [exhibitX, exhibitZ] = showRoom.exhibit;
  const displayZ = exhibitZ + 0.72;
  box(room, edge, 1.72, 0.76, 0.55, exhibitX, 0.42, displayZ, 0.045);
  box(room, wood, 1.8, 0.1, 0.66, exhibitX, 0.84, displayZ, 0.028);
  mesh(room, new THREE.IcosahedronGeometry(0.25), material('#90aadd'), exhibitX - 0.45, 1.14, displayZ)
    .rotation.set(0.25, -0.3, 0.08);
  box(room, material('#c68d73'), 0.35, 0.29, 0.29, exhibitX + 0.28, 1.03, displayZ, 0.06).rotation.y = 0.37;
  plant(room, -3.93, 10.15, 0.89);
}

function makeHallway(room, walls, capture) {
  const frame = material('#45414b');
  const paper = ['#d7af88', '#88a9a3', '#a99ab7', '#d6c4aa'];
  rug(room, hallway.width - 0.65, hallway.depth - 0.64, hallway.x, hallway.z, '#666474');

  for (const [index, x] of [-11.65, -7.91, -1.51].entries()) {
    const print = textTexture(264, 188, (ctx) => {
      ctx.fillStyle = '#e5d7c5';
      ctx.fillRect(0, 0, 264, 188);
      for (let i = 0; i < paper.length; i++) {
        ctx.fillStyle = paper[(i + index) % paper.length];
        ctx.beginPath();
        ctx.arc(61 + i * 46, 93 + (i % 2 ? 21 : -18), 39, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    capture(walls, `art-${index}`, () => {
      const z = workroom.south + 0.104;
      box(walls, frame, 0.97, 0.72, 0.055, x, 1.55, z, 0.023);
      mesh(walls, new THREE.PlaneGeometry(0.87, 0.62),
        new THREE.MeshBasicMaterial({ map: print, toneMapped: false }), x, 1.55, z + 0.032).castShadow = false;
    });
  }

  const displays = [
    { x: hallway.galleryX, title: 'STUDIO GALLERY', lines: ['Early sketches', 'Swatches and studies'] },
    { x: hallway.directoryX, title: 'DIRECTORY', lines: ['‹  Show & Tell', 'Break room  ›'] },
  ];
  for (const { x, title, lines } of displays) {
    const { displayZ: z } = hallway;
    box(room, edge, 0.72, 0.065, 0.30, x, 0.05, z, 0.025);
    box(room, edge, 0.075, 0.96, 0.09, x, 0.52, z, 0.016);
    box(room, frame, 1.29, 0.69, 0.11, x, 1.28, z, 0.034);
    const graphic = textTexture(384, 192, (ctx) => {
      ctx.fillStyle = '#292d3b';
      ctx.fillRect(0, 0, 384, 192);
      ctx.fillStyle = '#c1b7df';
      ctx.font = '700 28px sans-serif';
      ctx.fillText(title, 24, 46);
      ctx.fillStyle = '#ede3d7';
      ctx.font = '500 24px sans-serif';
      lines.forEach((line, index) => ctx.fillText(line, 24, 102 + index * 42));
    });
    const display = mesh(room, new THREE.PlaneGeometry(1.19, 0.60),
      new THREE.MeshBasicMaterial({ map: graphic, toneMapped: false }), x, 1.28, z - 0.057);
    display.rotation.y = Math.PI;
    display.castShadow = false;
  }
  plant(room, -12.18, hallway.displayZ - 0.15, 0.74);
  plant(room, 7.03, hallway.displayZ - 0.22, 0.75);
}

function makeStudioBoard(room) {
  const { x, z } = studioBoard;
  for (const offset of [-0.54, 0.54]) {
    box(room, edge, 0.075, 1.12, 0.08, x + offset, 0.56, z - 0.03, 0.016);
    box(room, edge, 0.13, 0.06, 0.39, x + offset, 0.04, z + 0.08, 0.016);
  }
  box(room, edge, 1.64, 0.92, 0.095, x, 1.47, z, 0.025);
  const notes = textTexture(512, 264, (ctx) => {
    ctx.fillStyle = '#29383b';
    ctx.fillRect(0, 0, 512, 264);
    ctx.fillStyle = '#e4f0dc';
    ctx.font = '700 36px sans-serif';
    ctx.fillText('STUDIO BOARD', 26, 53);
    const colors = ['#d7e3b8', '#eabeb1', '#a9cfdd', '#d0bde6'];
    for (let index = 0; index < colors.length; index++) {
      const left = 26 + index * 119;
      const top = 86 + (index % 2) * 20;
      ctx.fillStyle = colors[index];
      ctx.fillRect(left, top, 102, 116);
      ctx.fillStyle = '#59656c';
      for (let line = 0; line < 4; line++) ctx.fillRect(left + 13, top + 27 + line * 15, 76 - (line % 3) * 12, 3);
    }
  });
  mesh(room, new THREE.PlaneGeometry(1.54, 0.82), new THREE.MeshBasicMaterial({ map: notes, toneMapped: false }),
    x, 1.47, z + 0.051).castShadow = false;
}

export function createEnvironment(scene) {
  const room = new THREE.Group();
  scene.add(room);
  const editable = new Map();
  function capture(parent, id, build) {
    const start = parent.children.length;
    build();
    const children = parent.children.slice(start);
    const group = new THREE.Group();
    group.add(...children);
    parent.add(group);
    editable.set(id, group);
  }
  const walls = new THREE.Group();
  walls.name = 'Office walls';
  room.add(walls);
  const { west: westX, east: eastX, north: northZ, south: southZ } = floorBounds;
  const width = eastX - westX;
  const depth = southZ - northZ;
  const centerX = (eastX + westX) / 2;
  const centerZ = (northZ + southZ) / 2;
  const ground = mesh(scene, new THREE.PlaneGeometry(220, 220), new THREE.MeshBasicMaterial({ color: '#161c26' }), 0, -0.38, 0);
  ground.rotation.x = -Math.PI / 2;
  ground.castShadow = false;
  const grid = new THREE.GridHelper(140, 140, '#35424e', '#29333e');
  grid.position.y = -0.365;
  grid.material.transparent = true;
  grid.material.opacity = 0.55;
  scene.add(grid);

  const tileTexture = makeFloorTexture();
  const floorMaterial = material('#ffffff', { map: tileTexture });
  box(room, edge, width, 0.36, depth, centerX, -0.18, centerZ);
  const floor = mesh(room, new THREE.PlaneGeometry(width, depth), floorMaterial, centerX, 0.008, centerZ);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  box(room, trim, width + 0.03, 0.045, 0.028, centerX, -0.13, southZ);
  box(room, trim, 0.028, 0.045, depth, eastX + 0.01, -0.13, centerZ);
  tileTexture.repeat.set(width / 3, depth / 3);

  const north = walls;
  const west = walls;
  const east = walls;
  const south = walls;
  for (const [wall, x] of [[west, westX], [east, eastX]]) {
    box(wall, wallSurface, 0.24, 2.72, depth, x, 1.36, centerZ);
    box(wall, trim, 0.28, 0.07, depth, x, 2.73, centerZ);
  }
  box(south, wallSurface, width + 0.22, 2.72, 0.24, centerX, 1.36, southZ);
  box(south, trim, width + 0.23, 0.07, 0.28, centerX, 2.73, southZ);
  const windowWidth = width - 1.35;
  const windowBottom = 0.76;
  const windowTop = 2.43;
  box(north, wallSurface, width + 0.22, windowBottom, 0.24, centerX, windowBottom / 2, northZ);
  box(north, wallSurface, width + 0.22, 2.72 - windowTop, 0.24, centerX, (2.72 + windowTop) / 2, northZ);
  for (const direction of [-1, 1]) {
    const jamb = (width + 0.22 - windowWidth) / 2;
    box(north, wallSurface, jamb, windowTop - windowBottom, 0.24,
      centerX + direction * (windowWidth + jamb) / 2, (windowBottom + windowTop) / 2, northZ);
  }
  const glass = new THREE.MeshBasicMaterial({ map: skylineTexture(), toneMapped: false });
  const lighting = officeLighting(scene, glass);
  mesh(north, new THREE.PlaneGeometry(windowWidth + 0.08, 1.78), glass, centerX, 1.59, northZ - 0.20).castShadow = false;
  box(north, trim, windowWidth + 0.30, 0.065, 0.09, centerX, 2.47, -4.392);
  box(north, trim, windowWidth + 0.30, 0.09, 0.22, centerX, 0.72, -4.34);
  for (let i = 0; i <= 9; i++) {
    box(north, trim, 0.10, 1.8, 0.16, centerX + (i / 9 - 0.5) * windowWidth, 1.61, northZ);
  }
  box(west, edge, 0.045, 0.96, 2.2, westX + 0.15, 1.57, -2.88);
  const wallArt = textTexture(512, 224, (ctx) => {
    ctx.fillStyle = '#252d41';
    ctx.fillRect(0, 0, 512, 224);
    ctx.strokeStyle = '#5d789c';
    ctx.lineWidth = 2;
    for (let x = -112; x < 512; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 224);
      ctx.lineTo(x + 224, 0);
      ctx.stroke();
    }
    ctx.fillStyle = '#c1e1f1';
    ctx.fillRect(132, 81, 248, 6);
    ctx.fillRect(132, 110, 168, 6);
    ctx.fillRect(132, 139, 205, 6);
  });
  const art = mesh(west, new THREE.PlaneGeometry(2.07, 0.83),
    new THREE.MeshBasicMaterial({ map: wallArt }), westX + 0.177, 1.57, -2.88);
  art.rotation.y = Math.PI / 2;
  art.castShadow = false;
  for (const [wall, direction] of [[west, 1], [east, -1]]) {
    const x = direction === 1 ? westX + 0.155 : eastX - 0.155;
    const picturePositions = direction === 1 ? [0.94, 2.08] : [0.94, 3.01];
    for (const [index, z] of picturePositions.entries()) {
      box(wall, edge, 0.07, 0.76, 0.88, x, 1.64, z, 0.029);
      const print = textTexture(190, 160, (ctx) => {
        ctx.fillStyle = index ? '#d8c4a7' : '#e6cea7';
        ctx.fillRect(0, 0, 190, 160);
        ctx.fillStyle = '#b67559';
        ctx.beginPath();
        ctx.arc(120, 53, 25, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = index ? '#5e726b' : '#7b8570';
        ctx.beginPath();
        ctx.moveTo(0, 151);
        ctx.lineTo(74, 53);
        ctx.lineTo(132, 121);
        ctx.lineTo(190, 78);
        ctx.lineTo(190, 160);
        ctx.lineTo(0, 160);
        ctx.fill();
      });
      const picture = mesh(wall, new THREE.PlaneGeometry(0.79, 0.67),
        new THREE.MeshBasicMaterial({ map: print, toneMapped: false }), x + direction * 0.039, 1.64, z);
      picture.rotation.y = direction * Math.PI / 2;
    }
  }
  plant(room, westX + 0.58, -3.7, 1.18);
  plant(room, westX + 0.57, 3.65, 0.94);
  divider(walls, 'x', workroom.east, meetingRoom.south, workroom.south, wallSurface);
  divider(walls, 'z', workroom.south, westX + 0.09, workroom.east, wallSurface,
    [{ center: workroom.doorX, width: workroom.doorWidth }]);
  doorwaySign(walls, 'WORKROOM', workroom.doorX, workroom.south);
  divider(walls, 'z', roomJunction.z, westX + 0.09, roomJunction.x, wallSurface,
    [{ center: showRoom.northDoorX, width: showRoom.northDoorWidth }]);
  doorwaySign(walls, 'SHOW & TELL', showRoom.northDoorX, roomJunction.z);
  makeHallway(room, walls, capture);
  makeMeeting(room, walls);
  const breakLamp = makeBreakRoom(room, walls, capture);
  makeShowRoom(room);
  makeStudioBoard(room);
  const lamps = [[westX + 0.57, -1.45], [6.76, -2.55]].map(([x, z]) => {
    const bulb = lamp(room, x, z);
    const glow = downwardLamp(room, bulb);
    glow.intensity = 12;
    glow.shadow.mapSize.set(512, 512);
    const classic = new THREE.PointLight('#ffc17a', 10, 5, 2);
    classic.position.copy(glow.position);
    room.add(classic);
    return { glow, classic };
  });
  const waterStation = new THREE.Group();
  waterStation.position.set(recreation.water.x, 0, recreation.water.z);
  waterStation.rotation.y = Math.PI / 2;
  room.add(waterStation);
  makeWaterStation(waterStation, 0, 0);

  const wallMaterials = new Map();
  const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  walls.traverse((object) => {
    if (object.isMesh) wallMaterials.set(object, { surface: object.material, casts: object.castShadow });
  });
  function setWallsVisible(visible) {
    for (const [object, { surface }] of wallMaterials) {
      object.material = visible ? surface : shadowOnly;
    }
  }
  function setRealisticLighting(enabled) {
    lighting.setRealistic(enabled);
    breakLamp.setRealistic(enabled);
    for (const { glow, classic } of lamps) {
      glow.visible = enabled;
      classic.visible = !enabled;
    }
    for (const [object, { casts }] of wallMaterials) object.castShadow = enabled && casts;
  }
  setWallsVisible(false);
  setRealisticLighting(false);
  return {
    setWallsVisible,
    setRealisticLighting,
    toggleBreakLamp: breakLamp.toggle,
    setLightingTime: lighting.setTime,
    placeFurniture(edits) {
      for (const [id, group] of editable) {
        const piece = pieces[id];
        const place = edits[id] ?? piece;
        const [x, z] = movePoint([0, 0], piece, place);
        group.position.set(x, 0, z);
        group.rotation.y = place.turns * Math.PI / 2;
      }
    },
  };
}
