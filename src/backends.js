// Registry of backend systems.
//
// Each backend is the execution engine behind a kind of work. A backend
// declares the bot roles it serves, whether it runs on the local server
// (vs. the in-office simulation), and the template fields a planner may
// fill when it proposes a task for it. The registry is the single source of
// truth for "which backend does this type/role map to", so adding coding,
// testing, or QA later is a matter of registering a backend and a handler
// rather than rewiring the task runner.

export const backendRegistry = {
  research: {
    id: 'research',
    roles: ['Research'],
    server: true,
    label: 'Research',
    fields: ['workflow', 'style'],
    note: 'Drafts structured briefs from sources using Gemini.',
  },
  render: {
    id: 'render',
    roles: ['Design'],
    server: true,
    label: 'Video render',
    fields: ['narration', 'music'],
    note: 'Renders a 1080 × 1920 MP4 with FFmpeg and text-to-speech.',
  },
  coding: {
    id: 'coding',
    roles: ['Coding'],
    server: false,
    label: 'Coding',
    fields: [],
    note: 'Edits and explains code. Runs as the office simulation until built.',
  },
  testing: {
    id: 'testing',
    roles: ['Testing'],
    server: false,
    label: 'Testing',
    fields: [],
    note: 'Exercises a build and reports results. Runs as the simulation until built.',
  },
  qa: {
    id: 'qa',
    roles: ['Testing'],
    server: false,
    label: 'QA',
    fields: [],
    note: 'Reviews a change for correctness and risk. Runs as the simulation until built.',
  },
};

// Maps a built-in task type to the backend that executes it. Custom tasks
// fall back to their role through backendForRole().
export const typeToBackend = {
  research: 'research',
  script: 'coding',
  render: 'render',
  qa: 'qa',
  upload: 'coding',
  coding: 'coding',
  testing: 'testing',
};

// Default backend for a role, used when a custom task is created by hand.
// The planner may pick a more specific backend (e.g. QA instead of Testing).
const roleDefaults = {
  Coding: 'coding',
  Research: 'research',
  Testing: 'testing',
  Design: 'render',
};

export function backendForRole(role) {
  const id = roleDefaults[role];
  return id ? backendRegistry[id] : null;
}

// Resolve the backend that should execute a task. An explicit `backend` field
// (set by the planner or a saved template) wins; otherwise the task type
// decides, and custom tasks use their role.
export function resolveBackend(task) {
  if (task?.backend && Object.hasOwn(backendRegistry, task.backend)) return backendRegistry[task.backend];
  const id = typeToBackend[task?.type];
  if (id) return backendRegistry[id];
  return backendForRole(task?.role);
}

export function backendRunsOnServer(task) {
  return Boolean(resolveBackend(task)?.server);
}

// Choices handed to the planner and shown in the UI.
export function backendChoices() {
  return Object.values(backendRegistry).map((backend) => ({
    id: backend.id,
    label: backend.label,
    roles: backend.roles,
    server: backend.server,
    fields: backend.fields,
    note: backend.note,
  }));
}

export function isBackendId(value) {
  return typeof value === 'string' && Object.hasOwn(backendRegistry, value);
}
