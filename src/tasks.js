export const taskTypes = {
  research: { role: 'Research' },
  script: { role: 'Coding' },
  render: { role: 'Design' },
  qa: { role: 'Testing' },
  upload: { role: 'Coding' },
  custom: {},
};

export function taskRole(task) {
  return task.type === 'custom' ? task.role : taskTypes[task.type]?.role;
}

export const taskStatuses = {
  queued: { label: 'Queued', color: 'idle' },
  in_progress: { label: 'In progress', color: 'working' },
  needs_review: { label: 'Needs review', color: 'review' },
  done: { label: 'Done', color: 'working' },
  failed: { label: 'Failed', color: 'failed' },
};

const storageKey = '3d-ai-office.tasks.v1';
const presetsKey = '3d-ai-office.task-presets.v1';

export function loadTaskPresets(tasks) {
  try {
    const stored = JSON.parse(localStorage.getItem(presetsKey));
    if (Array.isArray(stored) && stored.every((preset) => typeof preset?.id === 'string' &&
      typeof preset.title === 'string' && typeof preset.description === 'string' &&
      Object.values(taskTypes).some((type) => type.role && type.role === preset.role))) return stored;
  } catch {
    // Rebuild presets from existing custom tasks when storage is unavailable.
  }
  const presets = [];
  for (const { id, title, description, role, type } of tasks) {
    if (type === 'custom' && !presets.some((preset) =>
      preset.title === title && preset.description === description && preset.role === role)) {
      presets.push({ id, title, description, role });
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

export function createTask({ type, title, description = '', parentId = null, role }) {
  const now = new Date().toISOString();
  const id = globalThis.crypto.randomUUID?.() ??
    Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0')).join('');
  return {
    id, type, title: title.trim(), description: description.trim(), parentId,
    ...(type === 'custom' ? { role } : {}),
    status: 'queued', assigneeId: null, progress: 0, artifacts: {},
    createdAt: now, updatedAt: now,
  };
}

function isStoredTask(task) {
  return typeof task?.id === 'string' && task.id.length > 0 &&
    typeof task.title === 'string' && typeof task.description === 'string' &&
    Object.hasOwn(taskTypes, task.type) && Object.hasOwn(taskStatuses, task.status) &&
    (task.type !== 'custom' || Object.values(taskTypes).some((type) => type.role && type.role === task.role)) &&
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
