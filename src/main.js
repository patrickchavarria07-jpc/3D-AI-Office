import './styles.css';
import { createOffice } from './scene/office.js';
import {
  addTask, advanceTask, agentHasActiveTask, assignTask, canAssignTask, canRemoveTask, createAgent, deleteTask, getTask,
  loadAgents, reviewTask, roles, saveAgents, statuses, updateTask,
} from './state.js';
import { loadTasks, saveTasks, taskRole, taskTypes } from './tasks.js';
import { countShortsImages, isHistoryTask, isVideoTask, minimumShortsImages } from './history-shorts.js';
import { createUI } from './ui.js';
import { createChatUI } from './chat.js';
import { deskCapacity } from './layout.js';
import { dayMinutes, officeWeekday } from './scene/office-clock.js';
import { createBuildUI } from './build-ui.js';
import { loadFurniture } from './furniture.js';
import { planFurnitureRoutes } from './scene/routine.js';

const chat = createChatUI();
let agents = loadAgents();
const tasks = loadTasks();
const taskRuns = new Map();
const runsOnServer = (task) => isHistoryTask(task) || isVideoTask(task);
let previousMinute;
let selectedId = null;
let view = 'overview';
let office;

function addRosterTask(agent, title) {
  const type = Object.keys(taskTypes).find((type) => taskTypes[type].role === agent.role);
  const task = tasks.find((task) => task.assigneeId === agent.id && task.title === title.trim()) ??
    addTask(tasks, { type, title });
  task.assigneeId = agent.id;
  agent.task = task.id;
  return task;
}

for (const agent of agents) {
  if (agent.legacyTask?.trim()) addRosterTask(agent, agent.legacyTask);
  delete agent.legacyTask;
}
// Restore an active assignment from task storage if a save was interrupted.
for (const task of tasks) {
  if (task.status === 'in_progress' && runsOnServer(task)) {
    const agent = agents.find((agent) => agent.task === task.id);
    if (agent) releaseAssignment(task, agent);
    updateTask(tasks, task.id, {
      status: 'failed', assigneeId: null, progress: 0,
      artifacts: { ...task.artifacts, error: 'Work was interrupted. Retry to start it again.' },
    });
    continue;
  }
  if (task.status === 'needs_review' && runsOnServer(task)) continue;
  if (task.status !== 'in_progress' && task.status !== 'needs_review') continue;
  const agent = agents.find((agent) => agent.id === task.assigneeId);
  if (agent) {
    agent.task = task.id;
    agent.status = task.status === 'in_progress' ? 'Working' : 'Needs Review';
  } else {
    updateTask(tasks, task.id, { status: 'queued', assigneeId: null, progress: 0 });
  }
}
for (const agent of agents) {
  const task = getTask(tasks, agent.task);
  if (agent.task && (!task || task.assigneeId !== agent.id)) {
    agent.task = '';
    agent.status = 'Idle';
  }
}
saveTasks(tasks);
saveAgents(agents);

function startTask(task) {
  if (!task) return;
  if (isVideoTask(task) && tasks.some((other) => other.status === 'in_progress' && isVideoTask(other))) return;
  if (task.status === 'failed' && runsOnServer(task)) updateTask(tasks, task.id, { status: 'queued' });
  const agent = agents.find((agent) => canAssignTask(task, agent, tasks));
  if (!agent || !assignTask(task.id, agent.id, tasks, agents)) return;
  if (runsOnServer(task)) {
    delete task.artifacts.error;
    if (isVideoTask(task)) void runVideo(task);
    else void runResearch(task);
  }
}

const ui = createUI({
  tasks,
  selectAgent,
  openChat: chat.open,
  setStatus(id, status) {
    const agent = agents.find((agent) => agent.id === id);
    if (!agent || !Object.hasOwn(statuses, status) || agentHasActiveTask(agent, tasks)) return;
    agent.status = status;
    saveAgents(agents);
    render();
    ui.renderTasks(tasks, agents);
  },
  addAgent(values) {
    if (agents.length >= deskCapacity) return;
    const agent = createAgent(values);
    agents = [...agents, agent];
    if (values.task.trim()) startTask(addRosterTask(agent, values.task));
    saveTaskChanges();
    selectAgent(agent.id);
    document.querySelector('.agent-card.selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  },
  editAgent(id, { name, role, persona }) {
    const agent = agents.find((agent) => agent.id === id);
    if (!agent) return;
    for (const task of tasks) {
      if (task.assigneeId !== id || taskRole(task) === role) continue;
      if (task.status === 'in_progress' || task.status === 'queued') releaseAssignment(task, agent);
    }
    Object.assign(agent, { name: name.trim(), role, persona });
    saveTaskChanges();
  },
  removeAgent(id) {
    const agent = agents.find((agent) => agent.id === id);
    if (!agent) return;
    for (const task of tasks) {
      if (task.assigneeId === id && task.status !== 'done' && task.status !== 'failed' &&
        !(runsOnServer(task) && task.status === 'needs_review')) {
        releaseAssignment(task, agent);
      }
    }
    agents = agents.filter((agent) => agent.id !== id);
    if (selectedId === id) {
      selectedId = null;
      view = 'overview';
      office?.focus('overview');
    }
    saveTaskChanges();
  },
  addTask(values) {
    const history = values.type === 'history';
    if (!history && (values.type !== 'custom' || !Object.hasOwn(roles, values.role))) return;
    const task = addTask(tasks, { ...values, type: history ? 'research' : 'custom' });
    if (history) task.artifacts = { kind: 'history-batch' };
    startTask(task);
    saveTaskChanges();
    return task;
  },
  makeVideo(id, settings) {
    const brief = getTask(tasks, id);
    if (brief?.artifacts.kind !== 'history-brief' || brief.status !== 'done') return;
    if (tasks.some((task) => task.parentId === id && isVideoTask(task) &&
      ['queued', 'in_progress'].includes(task.status))) return;
    const task = addTask(tasks, { type: 'render', title: brief.title, parentId: id });
    task.artifacts = { kind: 'shorts-video', settings };
    startTask(task);
    saveTaskChanges();
  },
  findMoreImages(id) {
    const task = getTask(tasks, id);
    if (task?.artifacts.kind !== 'history-brief' || task.status !== 'done' ||
      countShortsImages(task.artifacts.brief.visuals) >= minimumShortsImages ||
      tasks.some((child) => child.parentId === id && isVideoTask(child) &&
        ['queued', 'in_progress'].includes(child.status))) return;
    updateTask(tasks, id, {
      status: 'queued', assigneeId: null, progress: 0,
      artifacts: { ...task.artifacts, addImages: true, feedback: 'Find at least two distinct licensed images for this story.' },
    });
    startTask(task);
    saveTaskChanges();
  },
  startTask(id) {
    startTask(getTask(tasks, id));
    saveTaskChanges();
  },
  removeTask(id) {
    const task = getTask(tasks, id);
    if (!task || !canRemoveTask(task, tasks)) return;
    deleteTask(tasks, agents, id);
    saveTaskChanges();
  },
  reviewTask(id, approved, feedback) {
    const task = getTask(tasks, id);
    if (task?.artifacts.kind === 'history-brief' && !approved && !feedback?.trim()) return;
    if (!reviewTask(id, approved, tasks, agents)) return;
    if (task.artifacts.kind === 'history-brief' && !approved) {
      task.artifacts.feedback = feedback.trim();
      startTask(task);
    }
    if (isVideoTask(task) && !approved) delete task.artifacts.video;
    saveTaskChanges();
  },
  setPreset(preset) {
    if (preset.startsWith('desk-')) {
      const index = Number(preset.slice(5)) - 1;
      selectedId = agents[index]?.id ?? null;
      view = preset;
      render();
      office?.focus('desk', index);
      return;
    }
    selectedId = null;
    view = preset;
    render();
    office?.focus(preset);
  },
});

const container = document.querySelector('#scene');
const clockLabel = document.querySelector('#office-clock');
const savedFurniture = loadFurniture();
const furnitureLayout = planFurnitureRoutes(savedFurniture) ? savedFurniture : {};
try {
  office = createOffice(container, {
    furnitureLayout,
    onPick: selectAgent,
    onActivity: ui.setActivity,
    onClock({ day, minuteOfDay }) {
      const hour = Math.floor(minuteOfDay / 60);
      const minute = String(minuteOfDay % 60).padStart(2, '0');
      clockLabel.dateTime = `${String(hour).padStart(2, '0')}:${minute}`;
      clockLabel.textContent = `Office day ${day} · ${officeWeekday(day)} ${hour % 12 || 12}:${minute} ${hour < 12 ? 'AM' : 'PM'}`;
      clockLabel.hidden = false;
      advanceTasks((day - 1) * dayMinutes + minuteOfDay);
    },
    onNavigate() {
      if (view === null) return;
      view = null;
      render();
    },
  });
} catch (error) {
  console.error('Unable to start the 3D view', error);
  const fallback = document.createElement('p');
  fallback.className = 'scene-fallback';
  fallback.textContent = 'The 3D view needs a browser with WebGL 2 enabled. You can still manage agents in the roster.';
  container.replaceChildren(fallback);
}
render();
ui.renderTasks(tasks, agents);
createBuildUI(office, furnitureLayout);

const lightingToggle = document.querySelector('#toggle-lighting');
const lightingKey = '3d-ai-office.lighting.v1';
let realisticLighting = false;
try {
  realisticLighting = localStorage.getItem(lightingKey) === 'realistic';
} catch {
  // The switch still works for this session.
}
lightingToggle.disabled = !office;
function applyLighting() {
  office?.setRealisticLighting(realisticLighting);
  lightingToggle.setAttribute('aria-pressed', String(realisticLighting));
  lightingToggle.textContent = realisticLighting ? 'Lighting: Realistic' : 'Lighting: Classic';
}
applyLighting();
lightingToggle.addEventListener('click', () => {
  realisticLighting = !realisticLighting;
  applyLighting();
  try {
    localStorage.setItem(lightingKey, realisticLighting ? 'realistic' : 'classic');
  } catch {
    // Keep the selected lighting for this session.
  }
});

const wallToggle = document.querySelector('#toggle-walls');
wallToggle.disabled = !office;
if (!office) {
  document.querySelectorAll('[data-view]').forEach((button) => { button.disabled = true; });
}
wallToggle.addEventListener('click', () => {
  const visible = wallToggle.getAttribute('aria-pressed') !== 'true';
  office?.setWallsVisible(visible);
  wallToggle.setAttribute('aria-pressed', String(visible));
});

function render() {
  ui.render(agents, selectedId, view, tasks);
  office?.sync(agents, selectedId);
}

function saveTaskChanges() {
  saveTasks(tasks);
  saveAgents(agents);
  render();
  ui.renderTasks(tasks, agents);
}

function releaseAssignment(task, agent) {
  taskRuns.get(task.id)?.abort();
  taskRuns.delete(task.id);
  if (agent.task === task.id) {
    if (agentHasActiveTask(agent, tasks)) agent.status = 'Idle';
    agent.task = '';
  }
  updateTask(tasks, task.id, { status: 'queued', assigneeId: null, progress: 0 });
}

function advanceTasks(minute) {
  const elapsed = minute - (previousMinute ?? minute);
  previousMinute = minute;
  const active = tasks.filter((task) => task.status === 'in_progress' && !runsOnServer(task));
  if (elapsed <= 0 || !active.length) return;
  let readyForReview = false;
  for (const task of active) {
    if (advanceTask(task, elapsed, agents)) readyForReview = true;
  }
  if (readyForReview) saveTaskChanges();
  else {
    saveTasks(tasks);
    ui.updateTaskProgress(active);
  }
}

async function runResearch(task) {
  const controller = new AbortController();
  taskRuns.set(task.id, controller);
  const { brief: previous, feedback, addImages, pending, attemptedTopics } = task.artifacts;
  const topics = tasks.filter((other) => other.id !== task.id && other.artifacts.brief)
    .map((other) => other.artifacts.brief.topic);
  try {
    const response = await fetch('/api/gemini/history-research', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: task.description, topics, previous, feedback, addImages, pending, attemptedTopics }),
      signal: controller.signal,
    });
    const result = await response.json();
    if (controller.signal.aborted) return;
    if (!response.ok) {
      if (Array.isArray(result.pending)) task.artifacts.pending = result.pending;
      if (Array.isArray(result.attemptedTopics)) task.artifacts.attemptedTopics = result.attemptedTopics;
      throw new Error(result.error);
    }
    const agent = agents.find((agent) => agent.task === task.id);
    if (task.artifacts.kind === 'history-batch') {
      for (const brief of result.briefs) {
        const child = addTask(tasks, {
          type: 'research', title: brief.title, description: task.description, parentId: task.id,
        });
        updateTask(tasks, child.id, {
          status: 'needs_review', progress: 100, assigneeId: task.assigneeId,
          artifacts: { kind: 'history-brief', brief },
        });
      }
      updateTask(tasks, task.id, { status: 'done', progress: 100, artifacts: { kind: 'history-batch' } });
      if (agent) agent.status = 'Idle';
    } else {
      const [brief] = result.briefs;
      updateTask(tasks, task.id, {
        title: brief.title, status: 'needs_review', progress: 100,
        artifacts: { kind: 'history-brief', brief },
      });
      if (agent) {
        agent.task = '';
        agent.status = 'Idle';
      }
    }
    saveTaskChanges();
  } catch (error) {
    if (controller.signal.aborted) return;
    const agent = agents.find((agent) => agent.task === task.id);
    if (agent) releaseAssignment(task, agent);
    updateTask(tasks, task.id, {
      status: 'failed', assigneeId: null,
      artifacts: { ...task.artifacts, error: error instanceof SyntaxError
        ? 'Research needs the local Vite server. Open the office with npm run dev or npm run preview.'
        : error.message || 'Research failed. Try again.' },
    });
    saveTaskChanges();
  } finally {
    if (taskRuns.get(task.id) === controller) taskRuns.delete(task.id);
  }
}

async function runVideo(task) {
  const controller = new AbortController();
  taskRuns.set(task.id, controller);
  try {
    const brief = getTask(tasks, task.parentId);
    if (brief?.status !== 'done' || !brief.artifacts.brief) throw new Error('Approve the linked research brief first.');
    const response = await fetch('/api/shorts/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brief: brief.artifacts.brief, ...task.artifacts.settings }),
      signal: controller.signal,
    });
    const video = await response.json();
    if (!response.ok) throw new Error(video.error);
    if (controller.signal.aborted) return;
    const agent = agents.find((agent) => agent.task === task.id);
    if (agent) {
      agent.task = '';
      agent.status = 'Idle';
    }
    updateTask(tasks, task.id, {
      status: 'needs_review', progress: 100, artifacts: { ...task.artifacts, video },
    });
    startTask(tasks.find((other) => other.status === 'queued' && isVideoTask(other)));
    saveTaskChanges();
  } catch (error) {
    if (controller.signal.aborted) return;
    const agent = agents.find((agent) => agent.task === task.id);
    if (agent) releaseAssignment(task, agent);
    updateTask(tasks, task.id, {
      status: 'failed', assigneeId: null, progress: 0,
      artifacts: { ...task.artifacts, error: error instanceof SyntaxError
        ? 'The video maker requires the local Vite server. Restart npm run dev or npm run preview.'
        : error.message || 'Video rendering failed.' },
    });
    saveTaskChanges();
  } finally {
    if (taskRuns.get(task.id) === controller) taskRuns.delete(task.id);
  }
}

function selectAgent(id) {
  const index = agents.findIndex((agent) => agent.id === id);
  if (index < 0) return;
  selectedId = id;
  view = null;
  render();
  if (index < deskCapacity) office?.follow(id);
}
