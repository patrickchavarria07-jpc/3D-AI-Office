import './styles.css';
import { createOffice } from './scene/office.js';
import {
  addTask, advanceTask, agentHasActiveTask, assignTask, canAssignTask, createAgent, getTask,
  loadAgents, reviewTask, saveAgents, statuses, updateTask,
} from './state.js';
import { loadTasks, saveTasks, taskTypes } from './tasks.js';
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
  const agent = agents.find((agent) => canAssignTask(task, agent, tasks));
  if (agent) assignTask(task.id, agent.id, tasks, agents);
}

const ui = createUI({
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
      if (task.assigneeId !== id || taskTypes[task.type].role === role) continue;
      if (task.status === 'in_progress' || task.status === 'queued') releaseAssignment(task, agent);
    }
    Object.assign(agent, { name: name.trim(), role, persona });
    saveTaskChanges();
  },
  removeAgent(id) {
    const agent = agents.find((agent) => agent.id === id);
    if (!agent) return;
    for (const task of tasks) {
      if (task.assigneeId === id && task.status !== 'done' && task.status !== 'failed') {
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
    startTask(addTask(tasks, values));
    saveTaskChanges();
  },
  startTask(id) {
    startTask(getTask(tasks, id));
    saveTaskChanges();
  },
  reviewTask(id, approved) {
    if (reviewTask(id, approved, tasks, agents)) saveTaskChanges();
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
  if (agent.task === task.id) {
    if (agentHasActiveTask(agent, tasks)) agent.status = 'Idle';
    agent.task = '';
  }
  updateTask(tasks, task.id, { status: 'queued', assigneeId: null, progress: 0 });
}

function advanceTasks(minute) {
  const elapsed = minute - (previousMinute ?? minute);
  previousMinute = minute;
  const active = tasks.filter((task) => task.status === 'in_progress');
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

function selectAgent(id) {
  const index = agents.findIndex((agent) => agent.id === id);
  if (index < 0) return;
  selectedId = id;
  view = null;
  render();
  if (index < deskCapacity) office?.follow(id);
}
