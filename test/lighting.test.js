import assert from 'node:assert/strict';
import test from 'node:test';
import { Raycaster, Scene, Vector3 } from 'three';
import { floorBounds } from '../src/layout.js';
import { createEnvironment } from '../src/scene/environment.js';

test('window openings pass sunlight and hidden walls still block it', (context) => {
  const drawing = new Proxy({}, {
    get(target, property) {
      if (property === 'createLinearGradient') return () => ({ addColorStop() {} });
      return target[property] ?? (() => {});
    },
  });
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => drawing }) };
  context.after(() => { globalThis.document = previousDocument; });
  const scene = new Scene();
  const environment = createEnvironment(scene);
  function shadowLights() {
    let count = 0;
    scene.traverseVisible((object) => { if (object.isLight && object.castShadow) count++; });
    return count;
  }
  assert.equal(shadowLights(), 1);
  environment.setRealisticLighting(true);
  assert.ok(shadowLights() > 1);
  const hallwayLights = [];
  scene.traverseVisible((object) => {
    if (object.name.startsWith('Hallway ceiling light')) hallwayLights.push(object);
  });
  assert.equal(hallwayLights.length, 3);
  assert.ok(hallwayLights.every((light) => light.castShadow && light.shadow.mapSize.x === 256));
  const walls = scene.getObjectByName('Office walls');
  scene.updateMatrixWorld(true);
  const center = (floorBounds.west + floorBounds.east) / 2;
  const ray = (height) => new Raycaster(new Vector3(center, height, floorBounds.north - 0.55),
    new Vector3(0, 0, 1), 0, 0.9).intersectObject(walls, true).filter(({ object }) => object.castShadow);
  assert.equal(ray(1.55).length, 0);
  const shadowWall = ray(2.60)[0]?.object;
  assert.ok(shadowWall?.receiveShadow);
  assert.equal(shadowWall.material.colorWrite, false);
  environment.setWallsVisible(true);
  assert.equal(ray(2.60)[0].object, shadowWall);
  assert.equal(shadowWall.material.colorWrite, true);
  environment.setRealisticLighting(false);
  assert.equal(shadowLights(), 1);
  assert.equal(ray(2.60).length, 0);
});
