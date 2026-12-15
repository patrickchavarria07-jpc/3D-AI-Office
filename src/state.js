import { personalities, randomPersona } from './personalities.js';
import { createTask, taskRole } from './tasks.js';

export const roles = {
  Coding: { icon: '</>', color: '#a5b4fc' },
  Research: { icon: '⌕', color: '#72d8f5' },
  Testing: { icon: '✓', color: '#f5ba7d' },
  Design: { icon: '✦', color: '#efa7df' },
  Writing: { icon: '✎', color: '#a4e8b4' },
};

export const statuses = {
  Working: { color: '#b9ec83', css: 'working' },
  Idle: { color: '#9ba7bb', css: 'idle' },
  'Needs Review': { color: '#ffc579', css: 'review' },
};

const storageKey = '3d-ai-office.agents.v3';
const previousStorageKey = '3d-ai-office.agents.v2';
const legacyStorageKey = '3d-ai-office.agents.v1';
// A roster saved before the Writing role existed gets one Writing bot once,
// so Writing tasks have someone to own them. The marker keeps a deliberately
// removed Writing bot from coming back on the next reload.
const writingMigrationKey = '3d-ai-office.agents.writing.v1';
const defaultAgents = [
  { id: 'atlas', name: 'Atlas', role: 'Coding', task: 'Build the workspace API', status: 'Idle' },
  { id: 'iris', name: 'Iris', role: 'Research', task: 'Map user onboarding flows', status: 'Idle' },
  { id: 'vector', name: 'Vector', role: 'Testing', task: 'Verify the latest build', status: 'Idle' },
  { id: 'pixel', name: 'Pixel', role: 'Design', task: 'Refine the dashboard kit', status: 'Idle' },
  { id: 'quill', name: 'Quill', role: 'Writing', task: 'Draft the launch letter', status: 'Idle' },
];

function withWritingBot(agents) {
  if (agents.some((agent) => agent.role === 'Writing')) return agents;
  try {
    if (localStorage.getItem(writingMigrationKey)) return agents;
    localStorage.setItem(writingMigrationKey, '1');
  } catch {
    // Without storage the starter roster below already includes a writer.
  }
  return [...agents, { id: 'quill', name: 'Quill', role: 'Writing', task: '', persona: 'Writing', status: 'Idle' }];
}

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
    const previous = localStorage.getItem(previousStorageKey);
    const stored = JSON.parse(current ?? previous ?? localStorage.getItem(legacyStorageKey));
    if (Array.isArray(stored) && (current !== null || stored.length) && stored.every(isStoredAgent) &&
      new Set(stored.map((agent) => agent.id)).size === stored.length) {
      if (current !== null) return withWritingBot(stored);
      return withWritingBot((previous !== null ? stored : idleRoster(stored)).map(({ task, ...agent }) => ({
        ...agent, task: '', legacyTask: task,
      })));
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

export function createAgent({ name, role, persona }) {
  // The static simulation also runs on HTTP origins without randomUUID().
  const id = globalThis.crypto.randomUUID?.() ??
    Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0')).join('');
  return {
    id, name: name.trim(), role, task: '',
    persona: Object.hasOwn(personalities, persona) ? persona : randomPersona(),
    status: 'Idle',
  };
}

export function addTask(tasks, values) {
  const task = createTask(values);
  tasks.push(task);
  return task;
}

export function getTask(tasks, id) {
  return tasks.find((task) => task.id === id);
}

export function updateTask(tasks, id, changes) {
  const task = getTask(tasks, id);
  if (task) Object.assign(task, changes, { updatedAt: new Date().toISOString() });
  return task;
}

export function deleteTask(tasks, agents, id) {
  const index = tasks.findIndex((task) => task.id === id);
  if (index < 0) return;
  for (const agent of agents.filter((agent) => agent.task === id)) {
    if (agentHasActiveTask(agent, tasks)) agent.status = 'Idle';
    agent.task = '';
  }
  tasks.splice(index, 1);
  for (const task of tasks.filter((task) => task.parentId === id)) {
    updateTask(tasks, task.id, { parentId: null });
  }
}

export function canRemoveTask(task, tasks) {
  return (task.type === 'custom' || ['done', 'failed', 'cancelled'].includes(task.status)) &&
    !tasks.some((child) => child.parentId === task.id && child.artifacts.kind === 'shorts-video' &&
      ['queued', 'in_progress', 'failed'].includes(child.status));
}

export function agentHasActiveTask(agent, tasks) {
  const task = getTask(tasks, agent.task);
  return task?.status === 'in_progress' || task?.status === 'needs_review';
}

export function canAssignTask(task, agent, tasks) {
  return task?.status === 'queued' && agent && agent.role === taskRole(task) &&
    (!task.assigneeId || task.assigneeId === agent.id) && !agentHasActiveTask(agent, tasks) &&
    agent.status === 'Idle';
}

export function assignTask(taskId, agentId, tasks, agents) {
  const task = getTask(tasks, taskId);
  const agent = agents.find(({ id }) => id === agentId);
  if (!canAssignTask(task, agent, tasks)) return false;
  updateTask(tasks, taskId, { status: 'in_progress', assigneeId: agentId, progress: 0 });
  agent.task = taskId;
  agent.status = 'Working';
  return true;
}

const minutesPerTask = 60;

export function advanceTask(task, elapsedMinutes, agents) {
  if (task.status !== 'in_progress' || elapsedMinutes <= 0) return false;
  const workedMinutes = Math.round(task.progress * minutesPerTask / 100) + elapsedMinutes;
  task.progress = Math.min(100, workedMinutes * 100 / minutesPerTask);
  task.updatedAt = new Date().toISOString();
  if (task.progress < 100) return false;
  task.status = 'needs_review';
  const agent = agents.find((agent) => agent.id === task.assigneeId && agent.task === task.id);
  if (agent) agent.status = 'Needs Review';
  return true;
}

export function reviewTask(taskId, approved, tasks, agents) {
  const task = getTask(tasks, taskId);
  if (task?.status !== 'needs_review') return false;
  const agent = agents.find((agent) => agent.id === task.assigneeId && agent.task === taskId);
  if (agent) {
    agent.status = 'Idle';
    if (!approved) agent.task = '';
  }
  updateTask(tasks, taskId, approved ? { status: 'done' } :
    { status: 'queued', assigneeId: null, progress: 0 });
  return true;
}

