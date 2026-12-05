import assert from 'node:assert/strict';
import test from 'node:test';
import { addTask, advanceTask, assignTask, reviewTask } from '../src/state.js';
import { loadTasks, saveTasks } from '../src/tasks.js';

test('task progress survives reload and both review actions release the assignee', (t) => {
  const storage = new Map();
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
  });
  t.after(() => {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;
  });

  const agents = [
    { id: 'iris', role: 'Research', status: 'Idle', task: '' },
    { id: 'vector', role: 'Testing', status: 'Idle', task: '' },
  ];
  const tasks = [];
  const { id } = addTask(tasks, { type: 'research', title: 'Map onboarding' });
  const next = addTask(tasks, { type: 'research', title: 'Review findings' });
  assert.equal(assignTask(id, 'vector', tasks, agents), false);
  assert.equal(assignTask(id, 'iris', tasks, agents), true);
  assert.equal(agents[0].status, 'Working');
  assert.equal(assignTask(next.id, 'iris', tasks, agents), false);
  assert.equal(advanceTask(tasks[0], 30, agents), false);

  saveTasks(tasks);
  const restored = loadTasks();
  assert.equal(restored[0].progress, 50);
  assert.equal(advanceTask(restored[0], 30, agents), true);
  assert.equal(restored[0].status, 'needs_review');
  assert.equal(agents[0].status, 'Needs Review');

  assert.equal(reviewTask(id, false, restored, agents), true);
  assert.equal(restored[0].status, 'queued');
  assert.equal(restored[0].assigneeId, null);
  assert.equal(agents[0].status, 'Idle');
  assert.equal(agents[0].task, '');

  assert.equal(assignTask(id, 'iris', restored, agents), true);
  assert.equal(advanceTask(restored[0], 60, agents), true);
  assert.equal(reviewTask(id, true, restored, agents), true);
  assert.equal(restored[0].status, 'done');
  assert.equal(agents[0].status, 'Idle');
  assert.equal(agents[0].task, id);
});
