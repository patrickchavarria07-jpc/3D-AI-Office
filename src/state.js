import { personalities, randomPersona } from './personalities.js';

export const roles = {
  Coding: { icon: '</>', color: '#a5b4fc' },
  Research: { icon: '⌕', color: '#72d8f5' },
  Testing: { icon: '✓', color: '#f5ba7d' },
  Design: { icon: '✦', color: '#efa7df' },
};

export const statuses = {
  Working: { color: '#b9ec83', css: 'working' },
  Idle: { color: '#9ba7bb', css: 'idle' },
  'Needs Review': { color: '#ffc579', css: 'review' },
};

const storageKey = '3d-ai-office.agents.v2';
const legacyStorageKey = '3d-ai-office.agents.v1';
const defaultAgents = [
  { id: 'atlas', name: 'Atlas', role: 'Coding', task: 'Build the workspace API', status: 'Idle' },
  { id: 'iris', name: 'Iris', role: 'Research', task: 'Map user onboarding flows', status: 'Idle' },
  { id: 'vector', name: 'Vector', role: 'Testing', task: 'Verify the latest build', status: 'Idle' },
  { id: 'pixel', name: 'Pixel', role: 'Design', task: 'Refine the dashboard kit', status: 'Idle' },
];

function idleRoster(agents) {
  return agents.map((agent) => ({
    ...agent,
    task: defaultAgents.some((starter) => starter.id === agent.id && starter.task === agent.task) ? '' : agent.task,
    status: 'Idle',
  }));
}

function isStoredAgent(agent) {
  return typeof agent?.id === 'string' && agent.id.length > 0 &&
    typeof agent.name === 'string' && typeof agent.task === 'string' &&
    typeof agent.role === 'string' && Object.hasOwn(roles, agent.role) &&
    typeof agent.status === 'string' && Object.hasOwn(statuses, agent.status);
}

export function loadAgents() {
  try {
    const current = localStorage.getItem(storageKey);
    const stored = JSON.parse(current ?? localStorage.getItem(legacyStorageKey));
    if (Array.isArray(stored) && stored.length && stored.every(isStoredAgent) &&
      new Set(stored.map((agent) => agent.id)).size === stored.length) {
      if (current !== null) return stored;
      const migrated = idleRoster(stored);
      saveAgents(migrated);
      return migrated;
    }
  } catch {
    // Use the starter roster if storage is unavailable or contains invalid JSON.
  }
  return idleRoster(defaultAgents);
}

export function saveAgents(agents) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(agents));
  } catch {
    // Keep the current session usable when storage is unavailable.
  }
}

export function createAgent({ name, role, task, persona }) {
  // The static simulation also runs on HTTP origins without randomUUID().
  const id = globalThis.crypto.randomUUID?.() ??
    Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0')).join('');
  return {
    id, name: name.trim(), role, task: task.trim(),
    persona: Object.hasOwn(personalities, persona) ? persona : randomPersona(),
    status: 'Idle',
  };
}

