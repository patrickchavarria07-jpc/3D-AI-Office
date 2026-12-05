import * as THREE from 'three';
import { floorBounds, hallway, meetingRoom, showRoom } from '../layout.js';

const daylight = new THREE.Color('#e8efff');
const sunset = new THREE.Color('#ff9d57');
const dusk = new THREE.Color('#53698f');
const blend = THREE.MathUtils.smoothstep;
const windowIntensity = 3.5;
const ceilingZones = [
  { name: 'Workroom', centers: [[-10.15, -0.60], [-5.45, -0.60], [-0.75, -0.60]], intensity: 37 },
  { name: 'Meeting Room', centers: [[meetingRoom.tableX, meetingRoom.tableZ]], intensity: 34 },
  { name: 'Show & Tell', centers: [[showRoom.x - 2.05, showRoom.z], [showRoom.x + 2.35, showRoom.z]], intensity: 30 },
  { name: 'Break Room', centers: [[-0.85, 7.83], [4.75, 7.83]], intensity: 33 },
  { name: 'Hallway', centers: [[-9.60, hallway.z], [-3.05, hallway.z], [3.95, hallway.z]], intensity: 17, hall: true },
];

export function lightLevels(minute) {
  return {
    warmth: blend(minute, 14 * 60, 16.75 * 60),
    daylight: 1 - blend(minute, 16.75 * 60, 18.5 * 60),
  };
}

export function downwardLamp(parent, bulb) {
  const light = new THREE.SpotLight('#ffbe7f', 19, 5.5, Math.PI * 0.38, 0.68, 2);
  light.position.copy(bulb.position);
  light.position.y -= 0.045;
  light.target.position.copy(light.position);
  light.target.position.y = 0;
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.camera.near = 0.12;
  light.shadow.normalBias = 0.028;
  parent.add(light, light.target);
  return light;
}

export function officeLighting(scene, glass) {
  const realistic = new THREE.Group();
  const classic = new THREE.Group();
  scene.add(realistic, classic);
  const sun = new THREE.DirectionalLight('#e8efff', windowIntensity);
  const centerX = (floorBounds.west + floorBounds.east) / 2;
  sun.target.position.set(centerX, 0, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 13, bottom: -13, near: 0.5, far: 46 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.022;
  realistic.add(sun, sun.target);
  const ceiling = ceilingZones.flatMap(({ name, centers, intensity, hall }) => centers.map(([x, z], index) => {
    const spread = hall ? Math.PI * 0.39 : Math.PI * 0.43;
    const light = new THREE.SpotLight('#ffecd5', intensity, hall ? 6.4 : 7.9, spread, 0.58, 1.55);
    light.name = `${name} ceiling light ${index + 1}`;
    light.position.set(x, 2.42, z);
    light.target.position.set(x, 0, z);
    light.castShadow = true;
    const resolution = hall ? 256 : 512;
    light.shadow.mapSize.set(resolution, resolution);
    light.shadow.camera.near = 0.16;
    light.shadow.normalBias = 0.033;
    realistic.add(light, light.target);
    return { light, intensity };
  }));
  const depth = floorBounds.south - floorBounds.north;
  const centerZ = (floorBounds.north + floorBounds.south) / 2;
  const radius = Math.max(floorBounds.east - floorBounds.west, depth) * 0.82;
  const key = new THREE.DirectionalLight('#ffe0b6', 2.15);
  key.position.set(centerX - 4, 10, centerZ + 6);
  key.target.position.set(centerX, 0, centerZ);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.025;
  Object.assign(key.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0.5, far: 28 + depth });
  key.shadow.camera.updateProjectionMatrix();
  const fill = new THREE.DirectionalLight('#a8c8ff', 0.9);
  fill.position.set(6, 5, -7);
  classic.add(new THREE.HemisphereLight('#fff1df', '#775745', 2.05), key, key.target, fill);
  let currentMinute = 9 * 60;
  function setTime(minute) {
    currentMinute = minute;
    if (!realistic.visible) return;
    const { warmth, daylight: strength } = lightLevels(minute);
    sun.intensity = windowIntensity * strength;
    sun.visible = strength > 0;
    sun.color.copy(daylight).lerp(sunset, warmth);
    sun.position.set(centerX + THREE.MathUtils.lerp(5, -7, warmth),
      THREE.MathUtils.lerp(11, 4.6, warmth), floorBounds.north - 13);
    for (const { light, intensity } of ceiling) light.intensity = intensity * (1 + strength * 0.18);
    glass.color.copy(daylight).lerp(sunset, warmth).lerp(dusk, 1 - strength);
  }
  function setRealistic(enabled) {
    realistic.visible = enabled;
    classic.visible = !enabled;
    if (enabled) setTime(currentMinute);
    else glass.color.set('#ffffff');
  }
  setRealistic(false);
  return { setTime, setRealistic };
}
