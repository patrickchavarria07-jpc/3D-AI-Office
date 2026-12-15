import { backendForRole, isBackendId, isRoleName, typeToBackend } from './backends.js';

export const taskTypes = {
  research: { role: 'Research' },
  script: { role: 'Coding' },
  render: { role: 'Design' },
  qa: { role: 'Testing' },
  upload: { role: 'Coding' },
  coding: { role: 'Coding' },
  testing: { role: 'Testing' },
  writing: { role: 'Writing' },
  images: { role: 'Design' },
  custom: {},
};

// The role of the bot that owns a task. A stored role wins (the planner may
// pick a role a multi-role backend serves); otherwise the built-in type maps
// to its default role.
export function taskRole(task) {
  if (task?.role && isRoleName(task.role)) return task.role;
  return taskTypes[task.type]?.role;
}

export const taskStatuses = {
  queued: { label: 'Queued', color: 'idle' },
  in_progress: { label: 'In progress', color: 'working' },
  needs_review: { label: 'Needs review', color: 'review' },
  done: { label: 'Done', color: 'working' },
  failed: { label: 'Failed', color: 'failed' },
  cancelled: { label: 'Cancelled', color: 'failed' },
};

const storageKey = '3d-ai-office.tasks.v1';
const presetsKey = '3d-ai-office.task-presets.v1';

function isStoredPreset(preset) {
  return Boolean(preset) && typeof preset === 'object' &&
    typeof preset.id === 'string' && preset.id.length > 0 &&
    typeof preset.title === 'string' && typeof preset.description === 'string' &&
    typeof preset.role === 'string' &&
    (preset.backend === undefined || isBackendId(preset.backend)) &&
    (preset.fields === undefined || (preset.fields && typeof preset.fields === 'object' && !Array.isArray(preset.fields)));
}

export function loadTaskPresets(tasks) {
  try {
    const stored = JSON.parse(localStorage.getItem(presetsKey));
    if (Array.isArray(stored) && stored.every(isStoredPreset)) return stored;
  } catch {
    // Rebuild presets from existing custom tasks when storage is unavailable.
  }
  const presets = [];
  for (const { id, title, description, role, type, backend, fields } of tasks) {
    if (type === 'custom' && !presets.some((preset) =>
      preset.title === title && preset.description === description && preset.role === role)) {
      presets.push({ id, title, description, role, ...(backend ? { backend, fields } : {}) });
    }
  }
  saveTaskPresets(presets);
  return presets;
}

export function saveTaskPresets(presets) {
  try {
    localStorage.setItem(presetsKey, JSON.stringify(presets));
  } catch {
    // The presets remain usable in the current session.
  }
}

export function createTask({ type, title, description = '', parentId = null, role, backend, fields, attachments }) {
  const now = new Date().toISOString();
  const id = globalThis.crypto.randomUUID?.() ??
    Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0')).join('');
  return {
    id, type, title: title.trim(), description: description.trim(), parentId,
    ...(isRoleName(role) ? { role } : {}),
    backend: isBackendId(backend) ? backend :
      (typeToBackend[type] ?? (role ? backendForRole(role)?.id ?? '' : '')),
    fields: fields && typeof fields === 'object' && !Array.isArray(fields) ? { ...fields } : {},
    attachments: Array.isArray(attachments) ? attachments.filter(isAttachment).map((item) => ({ ...item })) : [],
    status: 'queued', assigneeId: null, progress: 0, artifacts: {},
    createdAt: now, updatedAt: now,
  };
}

// A stored attachment: a file the user attached to a task so a backend can
// work from real inputs (a source file for coding, a diff for QA, a spec for
// testing). `ref` is the stored filename served by the attachments endpoint.
export function isAttachment(value) {
  return Boolean(value) && typeof value === 'object' &&
    typeof value.id === 'string' && value.id.length > 0 &&
    typeof value.name === 'string' && typeof value.ref === 'string' && value.ref.length > 0 &&
    (value.size === undefined || Number.isFinite(value.size)) &&
    (value.type === undefined || typeof value.type === 'string');
}

function isStoredTask(task) {
  return typeof task?.id === 'string' && task.id.length > 0 &&
    typeof task.title === 'string' && typeof task.description === 'string' &&
    Object.hasOwn(taskTypes, task.type) && Object.hasOwn(taskStatuses, task.status) &&
    (task.role === undefined || isRoleName(task.role)) &&
    (task.type !== 'custom' || isRoleName(task.role)) &&
    (task.backend === '' || isBackendId(task.backend)) &&
    (task.fields === undefined || (task.fields && typeof task.fields === 'object' && !Array.isArray(task.fields))) &&
    (task.attachments === undefined ||
      (Array.isArray(task.attachments) && task.attachments.every(isAttachment))) &&
    (task.parentId === null || typeof task.parentId === 'string') &&
    (task.assigneeId === null || typeof task.assigneeId === 'string') &&
    Number.isFinite(task.progress) && task.progress >= 0 && task.progress <= 100 &&
    task.artifacts && typeof task.artifacts === 'object' && !Array.isArray(task.artifacts) &&
    typeof task.createdAt === 'string' && typeof task.updatedAt === 'string';
}

export function loadTasks() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(stored) && stored.every(isStoredTask) &&
      new Set(stored.map((task) => task.id)).size === stored.length) return stored;
  } catch {
    // Use an empty list if storage is unavailable or contains invalid JSON.
  }
  return [];
}

export function saveTasks(tasks) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(tasks));
  } catch {
    // Keep the current session usable when storage is unavailable.
  }
}
