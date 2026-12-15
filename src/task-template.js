// Task templates are the planner's structured proposals for a new task.
//
// A template is the planned shape of a task before it is created: which
// backend should run it, the role of the bot that will own it, the title and
// prompt, and any backend-specific fields (e.g. the research workflow). A
// template is validated here before it is shown or saved as a preset, so the
// planner and the manual form always agree on the shape.

import { backendChoices, isBackendId } from './backends.js';

const titleMax = 80;
const descriptionMax = 2000;
const noteMax = 280;

// The shape a planner must return. `fields` carries backend-specific values
// and is validated against that backend's declared field list.
export function emptyTemplate(prompt = '') {
  return {
    title: '',
    description: prompt,
    backend: '',
    role: '',
    fields: {},
    confidence: '',
    note: '',
  };
}

function cleanString(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

// Validate a planner-produced template. Returns { ok, errors, template } where
// `template` is a normalized, safe copy (never the raw object) so callers can
// save it without re-checking.
export function validateTaskTemplate(input) {
  const errors = [];
  const source = input && typeof input === 'object' ? input : {};
  const backend = cleanString(source.backend, 40);
  const role = cleanString(source.role, 40);
  const title = cleanString(source.title, titleMax);
  const description = cleanString(source.description, descriptionMax);
  const confidence = ['high', 'medium', 'low'].includes(source.confidence) ? source.confidence : '';
  const note = cleanString(source.note, noteMax);

  if (!backend || !isBackendId(backend)) {
    errors.push('Pick a backend system.');
  }
  const backendInfo = backendChoices().find((choice) => choice.id === backend);
  if (backendInfo && !backendInfo.roles.includes(role)) {
    errors.push(`Role "${role || '—'}" does not serve the ${backend} backend.`);
  }
  if (!role || !backendInfo?.roles.includes(role)) {
    errors.push('Pick a bot role that matches the backend.');
  }
  if (!title) errors.push('Enter a task title.');
  if (!description) errors.push('Enter a task prompt.');

  const fields = {};
  const rawFields = source.fields && typeof source.fields === 'object' ? source.fields : {};
  const allowed = backendInfo?.fields ?? [];
  const options = backendInfo?.options ?? {};
  for (const key of allowed) {
    const value = rawFields[key];
    if (value === undefined || value === null || value === '') continue;
    const cleaned = typeof value === 'string' ? value.trim().slice(0, 160) : value;
    // A declared field with a fixed option list keeps only listed values, so
    // an arbitrary planner value cannot steer a backend outside its contract.
    if (Array.isArray(options[key])) {
      const match = options[key].find((option) => option.toLowerCase() === String(cleaned).toLowerCase());
      if (match) fields[key] = match;
      continue;
    }
    fields[key] = cleaned;
  }

  const template = { title, description, backend, role, fields, confidence, note };
  return { ok: errors.length === 0, errors, template };
}

// Turn a validated template into the values a new task needs. The planner's
// `backend` becomes the task's `backend` field so dispatch stays data-driven;
// the role and prompt carry straight over.
export function templateToTaskValues(template) {
  return {
    type: template.backend,
    title: template.title,
    description: template.description,
    role: template.role,
    backend: template.backend,
    fields: template.fields,
  };
}

// Turn a validated template into a saved preset, matching the existing preset
// shape (id/title/description/role) plus the backend so the preset can rebuild
// the full task later.
export function templateToPreset(template, id) {
  return {
    id,
    title: template.title,
    description: template.description,
    role: template.role,
    backend: template.backend,
    fields: template.fields,
  };
}
