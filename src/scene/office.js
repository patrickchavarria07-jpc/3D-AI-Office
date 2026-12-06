import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createEnvironment } from './environment.js';
import { createDesk, createWorkstation } from './workstation.js';
import { deskCapacity, floorBounds, hallway, meetingRoom, showRoom, workstationPosition, workroom } from '../layout.js';
import { breakRoom, createRoutine, planFurnitureRoutes } from './routine.js';
import { createRoutineMemory } from './routine-memory.js';
import { officeClock } from './office-clock.js';

export function createOffice(container, { onPick, onNavigate, onActivity, onClock, onSync, furnitureLayout }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', '3D office floor. Camera presets and agent selection are also available as buttons.');
  container.append(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#181d27');
  scene.fog = new THREE.FogExp2('#181d27', 0.029);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 150);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.085;
  controls.minDistance = 3;
  controls.maxDistance = 105;
  controls.maxPolarAngle = Math.PI / 2 - 0.055;
  controls.zoomToCursor = true;

  const environment = createEnvironment(scene);
  let destinations = planFurnitureRoutes(furnitureLayout);
  if (destinations) environment.placeFurniture(furnitureLayout);
  else destinations = planFurnitureRoutes({});
  const desks = new THREE.Group();
  scene.add(desks);
  const deskSlots = Array.from({ length: deskCapacity }, (_, index) => createDesk(desks, index));
  const workstations = new Map();
  const memory = createRoutineMemory();
  const makeRoutine = (planned) => createRoutine(Math.random, memory, {
    destinations: planned,
    onVisit(action) {
      if (action === 'lamp') environment.toggleBreakLamp();
    },
  });
  let routine = makeRoutine(destinations);
  let roster = [];
  const activities = new Map();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let activeView = { type: 'overview' };
  let transition;
  let pointerStart;
  let previousTime;
  let simulationTime = 0;
  let displayedMinute;
  let syncActive = false;

  function followTarget(id) {
    const { x, z } = workstations.get(id).actor.position;
    return new THREE.Vector3(x, 1.1, z);
  }

  function moveTo(target, offset, immediate = false) {
    const position = target.clone().add(offset);
    if (immediate || reducedMotion.matches) {
      transition = undefined;
      camera.position.copy(position);
      controls.target.copy(target);
      controls.update();
      return;
    }
    transition = {
      start: performance.now(),
      from: camera.position.clone(),
      to: position,
      targetFrom: controls.target.clone(),
      targetTo: target,
    };
  }

  function overview(immediate = false) {
    const target = new THREE.Vector3((floorBounds.west + floorBounds.east) / 2, 0.62,
      (floorBounds.north + floorBounds.south) / 2);
    const halfAngle = THREE.MathUtils.degToRad(camera.fov / 2);
    const direction = new THREE.Vector3(0.48, 0.68, 1).normalize();
    const right = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
    const up = direction.clone().cross(right).normalize();
    let distance = 0;
    for (const x of [floorBounds.west - 0.15, floorBounds.east + 0.15]) {
      for (const z of [floorBounds.north - 0.15, floorBounds.south + 0.15]) {
        for (const y of [-0.35, z < 0 ? 2.75 : 0.4]) {
          const corner = new THREE.Vector3(x, y, z).sub(target);
          const fit = Math.max(Math.abs(corner.dot(right)) / camera.aspect, Math.abs(corner.dot(up)));
          distance = Math.max(distance, corner.dot(direction) + fit / (Math.tan(halfAngle) * 0.84));
        }
      }
    }
    camera.far = Math.max(150, distance * 2.5);
    camera.updateProjectionMatrix();
    controls.maxDistance = Math.max(105, distance * 1.5);
    moveTo(target, direction.multiplyScalar(distance), immediate);
  }

  function applyView(immediate = false) {
    const narrow = Math.max(1, 1.05 / camera.aspect);
    if (activeView.type === 'overview') {
      overview(immediate);
    } else if (activeView.type === 'workroom') {
      const target = new THREE.Vector3((floorBounds.west + workroom.east) / 2, 0.65,
        (floorBounds.north + workroom.south) / 2);
      moveTo(target, new THREE.Vector3(3.2, 10.3, 12.7).multiplyScalar(narrow), immediate);
    } else if (activeView.type === 'meeting') {
      moveTo(new THREE.Vector3(meetingRoom.tableX, 0.72, meetingRoom.tableZ), new THREE.Vector3(3.3, 6.4, 7.65).multiplyScalar(narrow), immediate);
    } else if (activeView.type === 'hallway') {
      moveTo(new THREE.Vector3(hallway.x, 0.45, hallway.z), new THREE.Vector3(1.5, 13.5, 14.5).multiplyScalar(narrow), immediate);
    } else if (activeView.type === 'break') {
      moveTo(new THREE.Vector3(breakRoom.x, 0.55, breakRoom.z), new THREE.Vector3(1.7, 13.0, 6.9).multiplyScalar(narrow), immediate);
    } else if (activeView.type === 'show') {
      moveTo(new THREE.Vector3(showRoom.x, 0.7, showRoom.z), new THREE.Vector3(4.2, 7.5, 8.4).multiplyScalar(narrow), immediate);
    } else if (activeView.type === 'agent') {
      moveTo(followTarget(activeView.id), new THREE.Vector3(2.8, 2.8, 4.6).multiplyScalar(narrow), immediate);
    } else {
      const [x, z] = workstationPosition(activeView.index);
      moveTo(new THREE.Vector3(x, 1.18, z + 0.45), new THREE.Vector3(1.9, 2.65, 4.25).multiplyScalar(narrow), immediate);
    }
  }

  function interruptNavigation() {
    transition = undefined;
    activeView = { type: 'manual' };
    onNavigate();
  }

  function hitTest(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(desks.children, true).find(({ object }) => {
      // Raycaster also visits hidden groups, such as a robot's closed book.
      for (let part = object; part && part !== desks; part = part.parent) {
        if (!part.visible) return false;
      }
      return true;
    });
    for (let object = hit?.object; object && object !== desks; object = object.parent) {
      if (object.userData.agentId) return object.userData.agentId;
    }
    return undefined;
  }

  canvas.addEventListener('pointerdown', (event) => {
    pointerStart = event.isPrimary && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : undefined;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.buttons) {
      if (!pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) {
        pointerStart = undefined;
        if (activeView.type !== 'manual') interruptNavigation();
      }
      return;
    }
    if (event.pointerType === 'mouse') canvas.style.cursor = hitTest(event) ? 'pointer' : 'grab';
  });
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerId === pointerStart?.id &&
      Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) <= 5) {
      const id = hitTest(event);
      if (id) onPick(id);
    }
    pointerStart = undefined;
  });
  canvas.addEventListener('pointercancel', () => { pointerStart = undefined; });
  canvas.addEventListener('wheel', interruptNavigation, { passive: true });

  let width = 0;
  let height = 0;
  function resize() {
    const nextWidth = container.clientWidth;
    const nextHeight = container.clientHeight;
    if (!nextWidth || !nextHeight || (nextWidth === width && nextHeight === height)) return;
    width = nextWidth;
    height = nextHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    if (activeView.type !== 'manual') applyView(true);
  }
  resize();
  new ResizeObserver(resize).observe(container);
  const reportedErrors = new Set();
  function guard(label, run) {
    try {
      run();
    } catch (error) {
      const key = `${label}: ${error?.message}`;
      if (reportedErrors.has(key)) return;
      reportedErrors.add(key);
      console.error(`Office ${label} update failed`, error);
    }
  }
  renderer.setAnimationLoop((time) => {
    const elapsed = time / 1000;
    const step = previousTime === undefined ? 0 : Math.min((time - previousTime) / 1000, 0.1);
    previousTime = time;
    const following = activeView.type === 'agent';
    const targetBefore = following ? followTarget(activeView.id) : null;
    simulationTime += step;
    // three.js only schedules the next frame after this callback returns, so
    // an uncaught error here would freeze the clock and blank the canvas for
    // good. Contain simulation errors and keep rendering.
    guard('clock', () => {
      const clock = officeClock(simulationTime);
      if (clock.minuteOfDay !== displayedMinute) {
        displayedMinute = clock.minuteOfDay;
        environment.setLightingTime(clock.minuteOfDay);
        onClock(clock);
      }
    });
    guard('routine', () => routine.update(simulationTime, step, (agent, activity) => {
      workstations.get(agent.id)?.animate(elapsed, agent, activity, reducedMotion.matches);
      if (activities.get(agent.id) !== activity.label) {
        activities.set(agent.id, activity.label);
        onActivity(agent.id, activity.label);
      }
    }));
    guard('sync', () => {
      const active = routine.syncActive();
      if (active === syncActive) return;
      syncActive = active;
      onSync?.(active);
    });
    if (following) {
      const shift = followTarget(activeView.id).sub(targetBefore);
      if (transition) {
        transition.to.add(shift);
        transition.targetTo.add(shift);
      } else {
        camera.position.add(shift);
        controls.target.add(shift);
      }
    }
    if (transition) {
      const progress = THREE.MathUtils.clamp((time - transition.start) / 650, 0, 1);
      const eased = progress * progress * (3 - 2 * progress);
      camera.position.lerpVectors(transition.from, transition.to, eased);
      controls.target.lerpVectors(transition.targetFrom, transition.targetTo, eased);
      if (progress === 1) transition = undefined;
    }
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    setWallsVisible: environment.setWallsVisible,
    startSync() {
      return routine.startSync(simulationTime);
    },
    announce(id, line, duration) {
      routine.announce(id, line, duration);
    },
    setRealisticLighting(enabled) {
      environment.setRealisticLighting(enabled);
      scene.fog.density = enabled ? 0.018 : 0.029;
      for (const { deskGlow } of deskSlots) if (deskGlow) deskGlow.visible = enabled;
    },
    applyFurniture(edits, planned) {
      environment.placeFurniture(edits);
      destinations = planned;
      routine = makeRoutine(planned);
      roster.forEach((agent, index) => {
        routine.add(agent, index, ...workstationPosition(index));
        routine.setStatus(agent.id, agent.status);
      });
    },
    sync(agents, selectedId) {
      const nextRoster = agents.slice(0, deskCapacity);
      let resetRoutine = false;
      roster.forEach((previous, index) => {
        const next = nextRoster[index];
        if (previous.id === next?.id && previous.name === next.name &&
          previous.role === next.role && previous.persona === next.persona) return;
        workstations.get(previous.id).dispose();
        workstations.delete(previous.id);
        resetRoutine = true;
      });
      roster = nextRoster.map((agent) => ({ ...agent }));
      if (resetRoutine) {
        routine = makeRoutine(destinations);
        activities.clear();
      }
      roster.forEach((agent, index) => {
        if (!workstations.has(agent.id)) {
          const [x, z] = workstationPosition(index);
          const station = createWorkstation(desks, agent, index, deskSlots[index]);
          workstations.set(agent.id, station);
          if (!resetRoutine) routine.add(agent, index, x, z);
        }
        if (resetRoutine) routine.add(agent, index, ...workstationPosition(index));
        routine.setStatus(agent.id, agent.status);
        workstations.get(agent.id).sync(agent.status, agent.id === selectedId);
      });
      if (activeView.type === 'agent' && !workstations.has(activeView.id)) {
        activeView = { type: 'overview' };
        applyView();
      } else if (resetRoutine && activeView.type === 'agent') {
        applyView();
      }
    },
    focus(type, index) {
      activeView = { type, index };
      applyView();
    },
    follow(id) {
      activeView = { type: 'agent', id };
      applyView();
    },
  };
}
