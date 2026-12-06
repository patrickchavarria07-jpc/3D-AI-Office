import assert from 'node:assert/strict';
import test from 'node:test';
import { addTask } from '../src/state.js';
import { createTask, loadTasks, saveTasks } from '../src/tasks.js';

test('planned task fields survive a save and reload', (t) => {
  const storage = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });

  const task = addTask([], {
    type: 'coding', title: 'Review the parser', description: 'Find what is wrong.',
    backend: 'coding', role: 'Coding', fields: {},
    attachments: [{ id: 'a1', name: 'parser.js', ref: 'a1', size: 2048, type: 'text/plain' }],
  });
  saveTasks([task]);
  const restored = loadTasks();
  assert.equal(restored.length, 1);
  assert.equal(restored[0].type, 'coding');
  assert.equal(restored[0].backend, 'coding');
  assert.deepEqual(restored[0].fields, {});
  assert.equal(restored[0].attachments.length, 1);
  assert.equal(restored[0].attachments[0].name, 'parser.js');
  assert.equal(restored[0].attachments[0].ref, 'a1');
});

test('createTask derives the backend from the type and role', () => {
  assert.equal(createTask({ type: 'coding', title: 'T', description: 'D' }).backend, 'coding');
  assert.equal(createTask({ type: 'research', title: 'T', description: 'D' }).backend, 'research');
  assert.equal(createTask({ type: 'custom', title: 'T', description: 'D', role: 'Testing' }).backend, 'testing');
  assert.equal(createTask({ type: 'custom', title: 'T', description: 'D', role: 'Nope' }).backend, '');
});

test('a task with an invalid backend id is reset to the type default', () => {
  // An explicit but unknown backend is ignored so dispatch stays consistent.
  const task = createTask({ type: 'qa', title: 'T', description: 'D', backend: 'ghost' });
  assert.equal(task.backend, 'qa');
});
