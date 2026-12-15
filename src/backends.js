// Registry of backend systems.
//
// Each backend is the execution engine behind a kind of work. A backend
// declares the bot roles it serves, whether it runs on the local server
// (vs. the in-office simulation), the template fields a planner may fill,
// and any allowed values for those fields. The registry is the single source
// of truth for "which backend does this type/role map to", so adding a new
// kind of work is a matter of registering a backend and a server handler
// rather than rewiring the task runner.

export const backendRegistry = {
  research: {
    id: 'research',
    roles: ['Research'],
    server: true,
    label: 'Research',
    fields: ['workflow', 'style', 'format'],
    fieldOptions: {
      workflow: ['history', 'uap'],
      style: ['did-you-know', 'brief'],
      format: ['standard', 'listicle', 'comparison', 'timeline'],
    },
    note: 'Drafts structured briefs from sources using Gemini.',
  },
  writing: {
    id: 'writing',
    roles: ['Writing'],
    server: true,
    label: 'Writing',
    fields: ['kind', 'tone', 'length'],
    fieldOptions: {
      kind: ['letter', 'email', 'story', 'article', 'essay', 'poem', 'speech', 'script', 'document'],
      tone: ['warm', 'formal', 'casual', 'persuasive', 'playful', 'neutral'],
      length: ['short', 'medium', 'long'],
    },
    note: 'Writes letters, emails, stories, articles, essays, poems, speeches, and scripts with Gemini.',
  },
  images: {
    id: 'images',
    roles: ['Design', 'Research'],
    server: true,
    label: 'Images',
    fields: ['query', 'count'],
    note: 'Finds freely licensed images on Wikimedia Commons and downloads them locally.',
  },
  coding: {
    id: 'coding',
    roles: ['Coding'],
    server: true,
    label: 'Coding',
    fields: ['language'],
    note: 'Writes, fixes, refactors, and explains code as real files with Gemini.',
  },
  testing: {
    id: 'testing',
    roles: ['Testing'],
    server: true,
    label: 'Testing',
    fields: [],
    note: 'Writes a concrete test plan and test cases for code with Gemini.',
  },
  qa: {
    id: 'qa',
    roles: ['Testing'],
    server: true,
    label: 'QA',
    fields: [],
    note: 'Reviews code for correctness, bugs, and risk with Gemini.',
  },
  render: {
    id: 'render',
    roles: ['Design'],
    server: true,
    label: 'Video render',
    fields: ['narration', 'music'],
    note: 'Renders a 1080 × 1920 MP4 with FFmpeg and text-to-speech.',
  },
};

// Maps a legacy/built-in task type to the backend that executes it. Tasks
// created from the planner store the backend id as their type directly.
export const typeToBackend = {
  research: 'research',
  script: 'coding',
  render: 'render',
  qa: 'qa',
  upload: 'coding',
  coding: 'coding',
  testing: 'testing',
  writing: 'writing',
  images: 'images',
};

// Default backend for a role, used when a custom task is created by hand.
// The planner may pick a more specific backend (e.g. QA instead of Testing).
const roleDefaults = {
  Coding: 'coding',
  Research: 'research',
  Testing: 'testing',
  Design: 'render',
  Writing: 'writing',
};

// Every role any backend can serve. Used to validate stored task roles
// without importing the UI roster.
export const roleNames = [...new Set(Object.values(backendRegistry).flatMap((backend) => backend.roles))];

export function isRoleName(value) {
  return typeof value === 'string' && roleNames.includes(value);
}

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
    options: backend.fieldOptions ?? {},
    note: backend.note,
  }));
}

export function isBackendId(value) {
  return typeof value === 'string' && Object.hasOwn(backendRegistry, value);
}
