import assert from 'node:assert/strict';
import test from 'node:test';
import { loadAgents } from '../src/state.js';

function withStorage(t, values) {
  const map = new Map(Object.entries(values));
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  return map;
}

const fourRoles = [
  { id: 'atlas', name: 'Atlas', role: 'Coding', task: '', status: 'Idle' },
  { id: 'iris', name: 'Iris', role: 'Research', task: '', status: 'Idle' },
  { id: 'vector', name: 'Vector', role: 'Testing', task: '', status: 'Idle' },
  { id: 'pixel', name: 'Pixel', role: 'Design', task: '', status: 'Idle' },
];

test('an older saved roster gains one Writing bot on load', (t) => {
  withStorage(t, { '3d-ai-office.agents.v3': JSON.stringify(fourRoles) });
  const agents = loadAgents();
  const writer = agents.find((agent) => agent.role === 'Writing');
  assert.ok(writer, 'a Writing bot is added');
  assert.equal(writer.name, 'Quill');
  assert.equal(agents.length, 5);
});

test('a roster that already has a Writing bot is left alone', (t) => {
  const stored = [...fourRoles, { id: 'sage', name: 'Sage', role: 'Writing', task: '', status: 'Idle' }];
  withStorage(t, { '3d-ai-office.agents.v3': JSON.stringify(stored) });
  const agents = loadAgents();
  assert.equal(agents.filter((agent) => agent.role === 'Writing').length, 1);
  assert.equal(agents.find((agent) => agent.role === 'Writing').name, 'Sage');
});

test('a deliberately removed Writing bot does not return on reload', (t) => {
  const storage = withStorage(t, { '3d-ai-office.agents.v3': JSON.stringify(fourRoles) });
  const first = loadAgents();
  assert.ok(first.some((agent) => agent.role === 'Writing'));
  // The app saves the migrated roster; the user then removes the writer.
  storage.set('3d-ai-office.agents.v3', JSON.stringify(fourRoles));
  const second = loadAgents();
  assert.equal(second.some((agent) => agent.role === 'Writing'), false);
});

test('a fresh install starts with a Writing bot', (t) => {
  withStorage(t, {});
  const agents = loadAgents();
  assert.ok(agents.some((agent) => agent.role === 'Writing' && agent.name === 'Quill'));
});
