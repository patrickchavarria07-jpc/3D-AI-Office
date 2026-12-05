import * as THREE from 'three';
import { box, cylinder, material, mesh, textTexture } from './primitives.js';

const oak = material('#b97b50');
const walnut = material('#634137');
const ivory = material('#f1dec1');
const green = material('#597c69');
const terracotta = material('#ae604b');
const navy = material('#352b41');
const warmGlow = new THREE.MeshBasicMaterial({ color: '#ffce8c', toneMapped: false });
const bookColors = ['#b96650', '#637d78', '#d4ae70', '#8a739e', '#d3c7a7'].map((color) => material(color));

export function rug(parent, width, depth, x, z, color) {
  box(parent, material(color), width, 0.024, depth, x, 0.017, z, 0.012);
  for (const offset of [-0.38, -0.34, 0.34, 0.38]) {
    box(parent, ivory, width * 0.91, 0.002, 0.018, x, 0.030, z + offset * depth);
  }
}

export function lamp(parent, x, z, height = 1.85, baseY = 0) {
  cylinder(parent, walnut, 0.19, 0.22, 0.045, x, baseY + 0.028, z);
  cylinder(parent, oak, 0.024, 0.029, height - 0.22, x, baseY + (height - 0.22) / 2, z);
  cylinder(parent, ivory, 0.18, 0.29, 0.33, x, baseY + height - 0.16, z);
  const bulb = cylinder(parent, warmGlow, 0.24, 0.24, 0.028, x, baseY + height - 0.338, z);
  bulb.castShadow = false;
  return bulb;
}

export function makeBookshelf(parent, x, z) {
  box(parent, walnut, 1.48, 1.49, 0.18, x, 0.75, z - 0.18, 0.025);
  for (const side of [-0.73, 0.73]) box(parent, oak, 0.09, 1.50, 0.46, x + side, 0.75, z, 0.025);
  for (const level of [0.08, 0.54, 1.0, 1.48]) {
    box(parent, oak, 1.48, 0.065, 0.46, x, level, z, 0.018);
  }
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 8; i++) {
      const height = 0.21 + ((i * 7 + row) % 5) * 0.032;
      const book = box(parent, bookColors[(i + row) % bookColors.length], 0.095, height, 0.28,
        x - 0.52 + i * 0.139, 0.114 + row * 0.46 + height / 2, z + 0.02, 0.009);
      book.rotation.z = i === 7 ? -0.16 : 0;
    }
  }
}

export function makeArcade(parent, x, z) {
  const cabinet = new THREE.Group();
  cabinet.position.set(x, 0, z);
  cabinet.rotation.y = -Math.PI / 2;
  parent.add(cabinet);
  box(cabinet, navy, 0.77, 1.72, 0.62, 0, 0.86, 0, 0.06);
  box(cabinet, terracotta, 0.81, 0.22, 0.65, 0, 1.68, 0, 0.04);
  box(cabinet, green, 0.81, 0.12, 0.34, 0, 0.98, 0.36, 0.025);
  cylinder(cabinet, terracotta, 0.035, 0.022, 0.115, -0.19, 1.085, 0.43, 12);
  for (const button of [0.1, 0.23]) cylinder(cabinet, ivory, 0.043, 0.043, 0.029, button, 1.055, 0.44, 14);
  const game = textTexture(256, 192, (ctx) => {
    ctx.fillStyle = '#263344';
    ctx.fillRect(0, 0, 256, 192);
    ctx.fillStyle = '#f4ce91';
    ctx.font = 'bold 19px monospace';
    ctx.fillText('ORBIT CLUB', 65, 31);
    ctx.strokeStyle = '#9cdbc2';
    ctx.lineWidth = 3;
    for (const radius of [30, 47, 64]) {
      ctx.beginPath();
      ctx.ellipse(128, 108, radius, radius * 0.64, -0.3, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.fillStyle = '#f4a18a';
    ctx.fillRect(174, 78, 10, 10);
    ctx.fillRect(76, 128, 7, 7);
  });
  mesh(cabinet, new THREE.PlaneGeometry(0.62, 0.45), new THREE.MeshBasicMaterial({ map: game, toneMapped: false }),
    0, 1.31, 0.319).castShadow = false;
}

export function makeWaterStation(parent, x, z) {
  box(parent, ivory, 0.48, 0.93, 0.48, x, 0.47, z, 0.035);
  box(parent, navy, 0.28, 0.31, 0.025, x, 0.67, z - 0.244, 0.021);
  cylinder(parent, material('#70b7bf'), 0.16, 0.165, 0.32, x, 1.105, z, 24);
  cylinder(parent, ivory, 0.088, 0.09, 0.05, x, 0.95, z, 16);
}
