import assert from 'node:assert/strict';
import test from 'node:test';
import { canRemoveTask } from '../src/state.js';
import { groupTasks, queueSections } from '../src/task-queue.js';
import { taskStatuses } from '../src/tasks.js';

test('cancelled is a recognized task status', () => {
  assert.ok(Object.hasOwn(taskStatuses, 'cancelled'));
  assert.equal(taskStatuses.cancelled.label, 'Cancelled');
});

test('the queue has a Cancelled section', () => {
  assert.ok(queueSections.some((section) => section.status === 'cancelled'));
});

test('cancelled tasks are grouped and not counted as active', () => {
  const tasks = [
    { id: 'a', status: 'cancelled' },
    { id: 'b', status: 'queued' },
    { id: 'c', status: 'in_progress' },
  ];
  const { groups, active } = groupTasks(tasks);
  assert.deepEqual(groups.cancelled.map((task) => task.id), ['a']);
  assert.equal(active, 2);
});

test('a cancelled task can be removed', () => {
  const cancelled = { id: 'a', type: 'research', status: 'cancelled' };
  const queued = { id: 'b', type: 'research', status: 'queued' };
  assert.equal(canRemoveTask(cancelled, []), true);
  // Queued non-custom tasks still cannot be removed until cancelled/failed/done.
  assert.equal(canRemoveTask(queued, []), false);
});
