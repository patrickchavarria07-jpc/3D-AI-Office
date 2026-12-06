import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backendChoices, backendForRole, backendRunsOnServer, backendRegistry,
  isBackendId, resolveBackend, typeToBackend,
} from '../src/backends.js';

test('every registered backend declares a role, label, and server flag', () => {
  for (const backend of Object.values(backendRegistry)) {
    assert.ok(backend.id, 'backend has an id');
    assert.ok(Array.isArray(backend.roles) && backend.roles.length, 'backend serves at least one role');
    assert.equal(typeof backend.server, 'boolean', 'backend has a server flag');
    assert.ok(backend.label, 'backend has a label');
    assert.ok(Array.isArray(backend.fields), 'backend declares template fields');
  }
});

test('resolveBackend maps built-in types to their backend', () => {
  assert.equal(resolveBackend({ type: 'research' }).id, 'research');
  assert.equal(resolveBackend({ type: 'render' }).id, 'render');
  assert.equal(resolveBackend({ type: 'script' }).id, 'coding');
  assert.equal(resolveBackend({ type: 'upload' }).id, 'coding');
  assert.equal(resolveBackend({ type: 'qa' }).id, 'qa');
  assert.equal(resolveBackend({ type: 'coding' }).id, 'coding');
  assert.equal(resolveBackend({ type: 'testing' }).id, 'testing');
});

test('an explicit backend field wins over the type', () => {
  // A planned task stored with type 'qa' but backend 'coding' should run coding.
  const task = { type: 'qa', backend: 'coding' };
  assert.equal(resolveBackend(task).id, 'coding');
});

test('custom tasks resolve through their role', () => {
  assert.equal(resolveBackend({ type: 'custom', role: 'Coding' }).id, 'coding');
  assert.equal(resolveBackend({ type: 'custom', role: 'Research' }).id, 'research');
  assert.equal(resolveBackend({ type: 'custom', role: 'Testing' }).id, 'testing');
  assert.equal(resolveBackend({ type: 'custom', role: 'Design' }).id, 'render');
});

test('backendRunsOnServer is true only for server-backed systems', () => {
  assert.equal(backendRunsOnServer({ type: 'research' }), true);
  assert.equal(backendRunsOnServer({ type: 'render' }), true);
  assert.equal(backendRunsOnServer({ type: 'coding' }), false);
  assert.equal(backendRunsOnServer({ type: 'testing' }), false);
  assert.equal(backendRunsOnServer({ type: 'qa' }), false);
});

test('typeToBackend covers every built-in type', () => {
  for (const [type, backend] of Object.entries(typeToBackend)) {
    assert.ok(isBackendId(backend), `type ${type} maps to a registered backend`);
  }
});

test('backendChoices exposes the planner-facing list', () => {
  const choices = backendChoices();
  assert.equal(choices.length, Object.keys(backendRegistry).length);
  for (const choice of choices) {
    assert.equal(typeof choice.id, 'string');
    assert.equal(typeof choice.label, 'string');
    assert.equal(typeof choice.server, 'boolean');
  }
});

test('isBackendId rejects unknown ids', () => {
  assert.equal(isBackendId('research'), true);
  assert.equal(isBackendId('coding'), true);
  assert.equal(isBackendId('nope'), false);
  assert.equal(isBackendId(undefined), false);
  assert.equal(isBackendId(''), false);
});

test('backendForRole returns null for unknown roles', () => {
  assert.equal(backendForRole('Coding')?.id, 'coding');
  assert.equal(backendForRole('Nope'), null);
});
