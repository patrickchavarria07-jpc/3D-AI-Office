import assert from 'node:assert/strict';
import test from 'node:test';
import { groupTasks, newlyReviewable, queueSections } from '../src/task-queue.js';

test('review tasks lead the queue and finished work is excluded from the active count', () => {
  const tasks = [
    { id: 'older', status: 'needs_review' }, { id: 'ready', status: 'needs_review' },
    { id: 'working', status: 'in_progress' }, { id: 'waiting', status: 'queued' },
    { id: 'done', status: 'done' }, { id: 'failed', status: 'failed' },
  ];
  const { groups, active } = groupTasks(tasks);
  assert.equal(active, 4);
  assert.equal(queueSections[0].status, 'needs_review');
  assert.equal(queueSections.at(-1).status, 'done');
  assert.deepEqual(groups.needs_review.map(({ id }) => id), ['ready', 'older']);
  assert.deepEqual(groups.failed, [tasks.at(-1)]);
  assert.equal(groupTasks([]).active, 0);
});

test('review notifications omit initial state and include new or transitioned review tasks', () => {
  const tasks = ['existing', 'transitioned', 'new'].map((id) => ({ id, status: 'needs_review' }));
  assert.deepEqual(newlyReviewable(undefined, tasks), []);
  const previous = new Map([['existing', 'needs_review'], ['transitioned', 'in_progress']]);
  assert.deepEqual(newlyReviewable(previous, tasks), tasks.slice(1));
});
