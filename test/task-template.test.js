import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emptyTemplate, templateToPreset, templateToTaskValues, validateTaskTemplate,
} from '../src/task-template.js';

test('a complete template validates and is normalized', () => {
  const { ok, errors, template } = validateTaskTemplate({
    title: 'Review the parser',
    description: 'Find what is wrong with the parser code.',
    backend: 'coding',
    role: 'Coding',
    fields: {},
    confidence: 'high',
    note: 'Clear code task.',
  });
  assert.equal(ok, true);
  assert.deepEqual(errors, []);
  assert.equal(template.backend, 'coding');
  assert.equal(template.role, 'Coding');
  assert.equal(template.confidence, 'high');
});

test('a template with a mismatched role is rejected', () => {
  const { ok, errors } = validateTaskTemplate({
    title: 'T', description: 'D', backend: 'coding', role: 'Research',
  });
  assert.equal(ok, false);
  assert.ok(errors.some((message) => message.includes('Role')));
});

test('an unknown backend is rejected', () => {
  const { ok, errors } = validateTaskTemplate({
    title: 'T', description: 'D', backend: 'ghost', role: 'Coding',
  });
  assert.equal(ok, false);
  assert.ok(errors.some((message) => message.includes('backend')));
});

test('missing title and description are reported', () => {
  const { ok, errors } = validateTaskTemplate({ backend: 'coding', role: 'Coding' });
  assert.equal(ok, false);
  assert.ok(errors.some((message) => message.includes('title')));
  assert.ok(errors.some((message) => message.includes('prompt')));
});

test('only declared fields are kept', () => {
  const { ok, template } = validateTaskTemplate({
    title: 'Find UAP footage',
    description: 'Find official UAP footage.',
    backend: 'research',
    role: 'Research',
    fields: { workflow: 'uap', ignored: 'dropped' },
  });
  assert.equal(ok, true);
  assert.deepEqual(template.fields, { workflow: 'uap' });
});

test('unknown confidence is cleared', () => {
  const { ok, template } = validateTaskTemplate({
    title: 'T', description: 'D', backend: 'qa', role: 'Testing', confidence: 'sure',
  });
  assert.equal(ok, true);
  assert.equal(template.confidence, '');
});

test('templateToTaskValues carries backend, role, and fields', () => {
  const template = {
    title: 'T', description: 'D', backend: 'qa', role: 'Testing', fields: { workflow: 'uap' },
  };
  assert.deepEqual(templateToTaskValues(template), {
    type: 'qa', title: 'T', description: 'D', role: 'Testing', backend: 'qa', fields: { workflow: 'uap' },
  });
});

test('templateToPreset matches the saved preset shape', () => {
  const preset = templateToPreset({
    title: 'T', description: 'D', backend: 'coding', role: 'Coding', fields: {},
  }, 'abc');
  assert.deepEqual(preset, { id: 'abc', title: 'T', description: 'D', role: 'Coding', backend: 'coding', fields: {} });
});

test('declared options keep only listed values and drop the rest', () => {
  const { ok, template } = validateTaskTemplate({
    title: 'Write a letter', description: 'Draft a warm letter.', backend: 'writing', role: 'Writing',
    fields: { kind: 'Letter', tone: 'sarcastic', length: 'long', extra: 'ignored' },
  });
  assert.equal(ok, true);
  assert.deepEqual(template.fields, { kind: 'letter', length: 'long' });
});

test('a writing template rejects a non-writing role', () => {
  const { ok, errors } = validateTaskTemplate({
    title: 'T', description: 'D', backend: 'writing', role: 'Coding',
  });
  assert.equal(ok, false);
  assert.ok(errors.some((message) => message.includes('Role')));
});

test('emptyTemplate seeds the prompt', () => {
  assert.equal(emptyTemplate('do something').description, 'do something');
  assert.deepEqual(emptyTemplate('do something').fields, {});
});
