import * as THREE from 'three';
import { roles, statuses } from '../state.js';
import { chair, plant } from './environment.js';
import { lamp } from './furnishings.js';
import { box, cylinder, material, mesh, textTexture } from './primitives.js';
import { deskFacing, deskScreen, deskSeat } from './routine.js';
import { workstationPosition } from '../layout.js';

const desktop = material('#c5a28a');
const frame = material('#30394c', { metalness: 0.24 });
const plastic = material('#e6e8f0');
const visor = material('#202940', { roughness: 0.33 });
const bookCover = material('#a35748');
const bookPages = material('#f1dead');
const waterGlass = material('#83c5ca');

function makeRobot(group, color) {
  const shell = material(color);
  const faceLight = new THREE.MeshBasicMaterial({ color: '#bceaff', toneMapped: false });
  const robot = new THREE.Group();
  robot.rotation.y = deskFacing;
  robot.rotation.order = 'YXZ';
  group.add(robot);
  box(robot, shell, 0.55, 0.57, 0.39, 0, 0.23, 0, 0.13);
  box(robot, plastic, 0.28, 0.22, 0.055, 0, 0.29, 0.194, 0.025);
  box(robot, faceLight, 0.12, 0.027, 0.015, 0, 0.29, 0.227, 0.007);
  const arms = [];
  const legs = [];
  for (const direction of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(direction * 0.31, 0.32, 0);
    arm.rotation.z = direction * 0.18;
    robot.add(arm);
    box(arm, plastic, 0.15, 0.39, 0.16, 0, -0.13, 0, 0.06);
    box(arm, shell, 0.13, 0.13, 0.14, 0, -0.35, 0, 0.045);
    arms.push(arm);
    const hip = new THREE.Group();
    hip.position.set(direction * 0.15, 0.02, 0);
    robot.add(hip);
    box(hip, plastic, 0.17, 0.24, 0.18, 0, -0.11, 0, 0.045);
    const knee = new THREE.Group();
    knee.position.y = -0.23;
    hip.add(knee);
    cylinder(knee, frame, 0.073, 0.073, 0.17, 0, 0, 0, 12).rotation.z = Math.PI / 2;
    box(knee, plastic, 0.14, 0.21, 0.15, 0, -0.095, 0, 0.038);
    const ankle = new THREE.Group();
    ankle.position.y = -0.20;
    knee.add(ankle);
    box(ankle, shell, 0.19, 0.12, 0.26, 0, 0.02, 0.05, 0.042);
    legs.push({ hip, knee, ankle });
  }
  const mug = cylinder(arms[1], plastic, 0.06, 0.048, 0.125, 0.05, -0.3, 0.1, 14);
  mug.rotation.x = 0.85;
  const glass = cylinder(arms[1], waterGlass, 0.055, 0.045, 0.13, 0.05, -0.3, 0.1, 14);
  const book = new THREE.Group();
  book.position.set(0, 0.25, 0.45);
  robot.add(book);
  for (const side of [-1, 1]) {
    const page = new THREE.Group();
    page.position.x = side * 0.09;
    page.rotation.z = side * 0.18;
    book.add(page);
    box(page, bookCover, 0.185, 0.23, 0.021, 0, 0, 0, 0.008);
    box(page, bookPages, 0.168, 0.204, 0.019, 0, 0, -0.018, 0.006);
  }
  book.rotation.x = -0.54;
  const head = new THREE.Group();
  head.position.y = 0.57;
  robot.add(head);
  box(head, plastic, 0.68, 0.49, 0.54, 0, 0.16, 0, 0.115);
  box(head, visor, 0.54, 0.28, 0.07, 0, 0.15, 0.264, 0.065);
  for (const direction of [-1, 1]) {
    box(head, faceLight, 0.075, 0.105, 0.016, direction * 0.116, 0.157, 0.305, 0.017);
    box(head, shell, 0.075, 0.23, 0.22, direction * 0.342, 0.16, 0, 0.045);
  }
  cylinder(head, frame, 0.015, 0.02, 0.14, 0.15, 0.44, 0);
  mesh(head, new THREE.SphereGeometry(0.049, 12, 8), faceLight, 0.15, 0.52, 0);
  return { robot, head, faceLight, arms, legs, mug, glass, book, shell };
}

function paintScreen(ctx, status, role, index) {
  const color = statuses[status].color;
  ctx.fillStyle = status === 'Idle' ? '#222a3c' : '#15243d';
  ctx.fillRect(0, 0, 384, 224);
  ctx.fillStyle = '#334465';
  ctx.fillRect(0, 0, 384, 32);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(17, 16, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 15px monospace';
  ctx.fillText(role.toUpperCase(), 31, 21);
  ctx.fillStyle = '#aebfdb';
  ctx.font = '600 12px monospace';
  ctx.fillText(status.toUpperCase(), 21, 200);
  for (let i = 0; i < 6; i++) {
    const offset = (i * 63 + index * 31) % 120;
    ctx.fillStyle = i % 2 ? '#778eb7' : color;
    ctx.globalAlpha = status === 'Idle' ? 0.36 : 0.86;
    ctx.fillRect(21 + (i % 3) * 14, 52 + i * 19, 62 + offset, 5);
    ctx.fillStyle = '#617fae';
    ctx.fillRect(236, 52 + i * 19, 25 + (offset % 72), 5);
  }
  ctx.globalAlpha = 1;
}

export function createDesk(parent, index) {
  const [x, z] = workstationPosition(index);
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  parent.add(group);
  const accent = material('#748476');

  box(group, material('#515c74'), 2.75, 0.022, 2.75, 0, 0.015, 0.2, 0.01);
  box(group, desktop, 2.52, 0.13, 1.12, 0, 1.01, 0, 0.042);
  for (const side of [-1, 1]) {
    box(group, frame, 0.085, 0.9, 0.085, side * 1.11, 0.48, -0.38);
    box(group, frame, 0.085, 0.9, 0.085, side * 1.11, 0.48, 0.39);
    box(group, frame, 0.1, 0.1, 0.87, side * 1.11, 0.11, 0);
  }
  box(group, frame, 0.52, 0.045, 0.29, -0.12, 1.1, -0.25, 0.019);
  box(group, frame, 0.12, 0.26, 0.12, -0.12, 1.22, -0.29, 0.023);
  box(group, frame, 1.52, 0.9, 0.105, -0.12, 1.71, -0.31, 0.05);
  function paintAvailable(ctx) {
    ctx.fillStyle = '#202936';
    ctx.fillRect(0, 0, 384, 224);
    ctx.font = '600 22px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#9fb5ba';
    ctx.fillText(`DESK ${String(index + 1).padStart(2, '0')} AVAILABLE`, 192, 119);
    ctx.textAlign = 'start';
  }
  const screenTexture = textTexture(384, 224, paintAvailable);
  screenTexture.anisotropy = 4;
  const screenMaterial = new THREE.MeshBasicMaterial({ map: screenTexture, toneMapped: false });
  mesh(group, new THREE.PlaneGeometry(1.42, 0.80), screenMaterial, deskScreen.x, 1.71, deskScreen.z).castShadow = false;
  box(group, frame, 0.68, 0.035, 0.24, -0.13, 1.095, 0.43, 0.018);
  for (let i = 0; i < 3; i++) {
    box(group, plastic, 0.53, 0.007, 0.016, -0.13, 1.115, 0.37 + 0.05 * i);
  }
  box(group, plastic, 0.105, 0.043, 0.155, 0.39, 1.097, 0.22, 0.026);
  box(group, accent, 0.28, 0.04, 0.3, -0.9, 1.093, 0.15, 0.013).rotation.y = 0.18;
  plant(group, 0.92, -0.18, 0.43, 1.075);
  let deskGlow;
  if (index % 2 === 0) {
    const bulb = lamp(group, -1.02, -0.32, 0.53, 1.075);
    deskGlow = new THREE.PointLight('#ffc995', 1.4, 1.8, 2);
    deskGlow.position.copy(bulb.position);
    deskGlow.position.y -= 0.04;
    deskGlow.visible = false;
    group.add(deskGlow);
  } else {
    for (const [level, surface] of [bookCover, bookPages].entries()) {
      box(group, surface, 0.33, 0.041, 0.27, -1.01, 1.10 + level * 0.042, -0.29, 0.015)
        .rotation.y = 0.13 * level;
    }
  }
  chair(group, deskSeat.x, deskSeat.z + 0.09, deskFacing + Math.PI, accent);
  const halo = new THREE.Mesh(new THREE.RingGeometry(1.30, 1.36, 48),
    new THREE.MeshBasicMaterial({ color: '#c2ef91', transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.set(0, 0.041, 0.21);
  halo.visible = false;
  group.add(halo);
  return { group, accent, screenTexture, halo, deskGlow, paintAvailable };
}

export function createWorkstation(parent, agent, index, { group, accent, screenTexture, halo, paintAvailable }) {
  const { x, z } = group.position;
  group.userData.agentId = agent.id;
  const color = roles[agent.role].color;
  accent.color.set(color);
  const actor = new THREE.Group();
  actor.position.set(x + deskSeat.x, 0, z + deskSeat.z);
  actor.userData.agentId = agent.id;
  parent.add(actor);
  const { robot, head, faceLight, arms, legs, mug, glass, book, shell } = makeRobot(actor, color);

  const badgeMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const badge = mesh(actor, new THREE.SphereGeometry(0.072, 14, 10), badgeMaterial, 0, 1.84, 0);
  badge.castShadow = false;
  const nameTexture = textTexture(320, 72, (ctx) => {
    ctx.fillStyle = '#171e2c';
    ctx.roundRect(23, 5, 274, 62, 16);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.font = '700 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(agent.name, 160, 37, 240);
  });
  const name = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTexture, transparent: true, depthWrite: false }));
  name.position.set(0, 2.17, 0);
  name.scale.set(1.55, 0.35, 1);
  actor.add(name);
  const speech = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  speech.position.set(0, 2.65, 0);
  speech.scale.set(2.17, 0.53, 1);
  actor.add(speech);
  let previousLine;
  let walkingDistance = 0;
  let lastFrame;
  let turnSpeed = 0;

  let currentStatus;
  return {
    dispose() {
      actor.removeFromParent();
      actor.traverse((object) => {
        if (object.isMesh) object.geometry.dispose();
      });
      for (const surface of [shell, faceLight, badgeMaterial, name.material, speech.material]) surface.dispose();
      nameTexture.dispose();
      speech.material.map?.dispose();
      delete group.userData.agentId;
      halo.visible = false;
      accent.color.set('#748476');
      paintAvailable(screenTexture.image.getContext('2d'));
      screenTexture.needsUpdate = true;
    },
    sync(status, selected) {
      halo.visible = selected;
      if (currentStatus === status) return;
      currentStatus = status;
      badgeMaterial.color.set(statuses[status].color);
      faceLight.color.set(status === 'Idle' ? '#829bb9' : statuses[status].color);
      paintScreen(screenTexture.image.getContext('2d'), status, agent.role, index);
      screenTexture.needsUpdate = true;
    },
    actor,
    animate(elapsed, agentState, { pose, seatHeight, line, gesture, gestureProgress = 0 }, reducedMotion) {
      const working = currentStatus === 'Working';
      const walking = pose === 'walking';
      const seated = pose === 'sitting';
      const atDesk = agentState.phase === 'desk';
      if (walking) walkingDistance += Math.hypot(agentState.x - actor.position.x, agentState.z - actor.position.z);
      const cycle = 0.8;
      const stride = walkingDistance * (2 * Math.PI / cycle);
      const swing = walking ? Math.cos(stride) : 0;
      const stepLift = walking ? Math.abs(Math.sin(stride)) : 0;
      actor.position.set(agentState.x, 0, agentState.z);
      const angle = agentState.facing - robot.rotation.y;
      const remainingTurn = Math.atan2(Math.sin(angle), Math.cos(angle));
      const seconds = lastFrame === undefined ? 0 : THREE.MathUtils.clamp(elapsed - lastFrame, 0, 0.1);
      lastFrame = elapsed;
      const targetSpeed = THREE.MathUtils.clamp(remainingTurn * 10, -7.5, 7.5);
      turnSpeed = THREE.MathUtils.damp(turnSpeed, targetSpeed, 21, seconds);
      const turn = Math.abs(turnSpeed * seconds);
      robot.rotation.y += Math.sign(remainingTurn) * Math.min(Math.abs(remainingTurn), turn);
      const deskCycle = (elapsed + index * 1.3) % (working ? 4.6 : 6.4);
      const typing = atDesk && currentStatus !== 'Needs Review'
        ? THREE.MathUtils.smoothstep(deskCycle, 0.14, 0.48) *
          (1 - THREE.MathUtils.smoothstep(deskCycle, 2.8, working ? 4.3 : 3.65))
        : 0;
      robot.rotation.x = typing * (gesture === 'typing' ? 0.13 : 0.10);
      robot.rotation.z = 0;
      robot.position.x = Math.sin(robot.rotation.y) * typing * 0.11;
      robot.position.z = Math.cos(robot.rotation.y) * typing * 0.11;
      robot.position.y = seated ? (seatHeight ?? (atDesk ? 0.68 : 0.53)) : walking ? 0.403 + stepLift * 0.009 : 0.45;
      legs.forEach(({ hip, knee, ankle }, side) => {
        let hipAngle = seated ? -1.51 : 0;
        let kneeAngle = seated ? 1.53 : 0;
        if (walking) {
          const phase = (walkingDistance / cycle + side * 0.5) % 1;
          const swingPhase = Math.max(0, phase * 2 - 1);
          const forward = phase < 0.5
            ? cycle * (0.25 - phase)
            : cycle * (-0.25 + 0.5 * swingPhase * swingPhase * (3 - 2 * swingPhase));
          const lift = Math.sin(Math.PI * swingPhase) * (reducedMotion ? 0.105 : 0.15);
          const down = robot.position.y + hip.position.y - 0.04 - lift;
          const thigh = -knee.position.y;
          const shin = -ankle.position.y;
          const reach = Math.hypot(forward, down);
          const cosine = (value) => Math.acos(THREE.MathUtils.clamp(value, -1, 1));
          hipAngle = -Math.atan2(forward, down) - cosine((thigh ** 2 + reach ** 2 - shin ** 2) / (2 * thigh * reach));
          kneeAngle = Math.PI - cosine((thigh ** 2 + shin ** 2 - reach ** 2) / (2 * thigh * shin));
        }
        hip.rotation.x = hipAngle;
        knee.rotation.x = kneeAngle;
        ankle.rotation.x = -hipAngle - kneeAngle;
      });
      const armSwing = (reducedMotion ? 0.28 : 0.58) * swing;
      arms[0].rotation.x = armSwing;
      mug.visible = pose === 'coffee';
      glass.visible = pose === 'water';
      book.visible = pose === 'reading';
      const drinking = mug.visible || glass.visible;
      arms[1].rotation.x = drinking ? -0.8 - (reducedMotion ? 0 : Math.sin(elapsed * 2) * 0.24) : -armSwing;
      mug.rotation.x = glass.rotation.x = -arms[1].rotation.x;
      const envelope = THREE.MathUtils.smoothstep(gestureProgress, 0, 0.15) *
        (1 - THREE.MathUtils.smoothstep(gestureProgress, 0.78, 1));
      const waving = gesture === 'waving';
      const speaking = waving || gesture === 'speaking';
      const emphasis = speaking ? envelope * (reducedMotion ? 0.55 : 1) : 0;
      const beat = reducedMotion ? 0 : Math.sin(gestureProgress * Math.PI * (waving ? 7 : 4) + index) * 0.30;
      arms.forEach((arm, side) => {
        const lead = side === index % arms.length;
        const reach = waving ? (lead ? 1.65 : 0.25) : (lead ? 1.02 : 0.68);
        arm.rotation.x -= emphasis * (reach + (lead ? beat : -beat * 0.65));
        const spread = waving && lead ? 1.10 + beat : (lead ? 0.83 : 0.57);
        arm.rotation.z = (side === 0 ? -1 : 1) * (0.18 + emphasis * spread);
        const tapPhase = elapsed * (reducedMotion ? 9 : 17) + side * Math.PI + index;
        const tap = Math.max(0, Math.sin(tapPhase)) * (reducedMotion ? 0.055 : 0.16);
        arm.rotation.x -= typing * (1.83 - tap);
        arm.rotation.z = THREE.MathUtils.lerp(arm.rotation.z, side === 0 ? 0.34 : -0.26, typing);
        if (book.visible) {
          arm.rotation.x = -1.30;
          arm.rotation.z = side === 0 ? 0.46 : -0.46;
        } else if (pose === 'playing') {
          arm.rotation.x = -1.45 - Math.max(0, Math.sin(elapsed * 9 + side * Math.PI)) * (reducedMotion ? 0.08 : 0.25);
          arm.rotation.z = side === 0 ? 0.22 : -0.22;
        }
      });
      badge.position.y = robot.position.y + 1.18 + (working ? Math.sin(elapsed * 2.5 + index) * 0.04 : 0);
      const lookAhead = reducedMotion ? 0 : THREE.MathUtils.clamp(remainingTurn * 0.34, -0.42, 0.42);
      head.rotation.y = lookAhead + (!reducedMotion && (working || line) ? Math.sin(elapsed * 2.7 + index) * 0.14 : 0);
      const nodPhase = THREE.MathUtils.clamp((gestureProgress - 0.19) / 0.69, 0, 1);
      const nodPulse = Math.sin(nodPhase * Math.PI * (reducedMotion ? 1 : 2)) ** 2;
      const nod = gesture === 'listening' ? nodPulse * (reducedMotion ? 0.14 : 0.31) : emphasis * (0.09 + nodPulse * 0.15);
      head.rotation.x = (currentStatus === 'Needs Review' ? -0.13 : 0) + nod + typing * 0.08 + (book.visible ? 0.30 : 0);
      speech.visible = Boolean(line);
      if (line && line !== previousLine) {
        speech.material.map?.dispose();
        speech.material.map = speechTexture(line);
        // Keep the bubble's width and tail position fixed; grow it upward for
        // lines that wrap.
        const { height } = speech.material.map.image;
        speech.scale.set(2.17, 2.17 * height / 448, 1);
        speech.position.y = 2.65 + (speech.scale.y - 0.53) / 2;
        speech.material.needsUpdate = true;
      }
      previousLine = line;
    },
  };
}

// Word-wrap a speech line into at most three rows that fit the bubble.
function wrapSpeech(ctx, line, maxWidth) {
  const rows = [];
  let row = '';
  for (const word of line.split(/\s+/)) {
    const next = row ? `${row} ${word}` : word;
    if (row && ctx.measureText(next).width > maxWidth) {
      rows.push(row);
      row = word;
    } else {
      row = next;
    }
  }
  if (row) rows.push(row);
  if (rows.length <= 3) return rows;
  return [...rows.slice(0, 2), rows.slice(2).join(' ')];
}

function speechTexture(line) {
  const width = 448;
  const font = '700 36px sans-serif';
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = font;
  const rows = wrapSpeech(measure, line, 404);
  const rowHeight = 42;
  const bubble = 30 + rows.length * rowHeight;
  return textTexture(width, bubble + 21, (ctx) => {
    ctx.fillStyle = '#e3eeec';
    ctx.roundRect(4, 4, 440, bubble - 4, 21);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(203, bubble - 2);
    ctx.lineTo(224, bubble + 15);
    ctx.lineTo(245, bubble - 2);
    ctx.fill();
    ctx.fillStyle = '#233630';
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    rows.forEach((text, index) => ctx.fillText(text, 224, 4 + 15 + rowHeight * (index + 0.5), 414));
  });
}
