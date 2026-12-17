import './styles.css';
import { createOffice } from './scene/office.js';
import {
  addTask, advanceTask, agentHasActiveTask, assignTask, canAssignTask, canRemoveTask, createAgent, deleteTask, getTask,
  loadAgents, reviewTask, roles, saveAgents, statuses, updateTask,
} from './state.js';
import { loadTasks, saveTasks, taskRole, taskTypes } from './tasks.js';
import { backendRunsOnServer, resolveBackend } from './backends.js';
import { fetchJsonWithRetry, retryNote } from './retry.js';
import { countShortsImages, isHistoryTask, isVideoTask, targetShortsImages, formatPresets } from './history-shorts.js';
import { hookOpenerOf } from './originality.js';
import { completeLineFor } from './personalities.js';
import { highlightRegion, replayPlan } from './shorts-edits.js';
import { createUI } from './ui.js';
import { createChatUI } from './chat.js';
import { deskCapacity } from './layout.js';
import { dayMinutes, officeWeekday } from './scene/office-clock.js';
import { createBuildUI } from './build-ui.js';
import { createSyncScheduler } from './sync-schedule.js';
import { loadFurniture } from './furniture.js';
import { planFurnitureRoutes } from './scene/routine.js';

const chat = createChatUI();
let agents = loadAgents();
const tasks = loadTasks();
const taskRuns = new Map();
// Every registered backend (research, writing, images, coding, testing, qa,
// render) runs on the local server: the task runner dispatches through the
// registry instead of hardcoding backend branches.
const runsOnServer = (task) => backendRunsOnServer(task);
let previousMinute;
const syncScheduler = createSyncScheduler();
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
      artifacts: { ...task.artifacts, retrying: undefined, error: 'Work was interrupted. Retry to start it again.' },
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
  const backend = resolveBackend(task);
  // Rendering needs an approved research brief to run. Fail fast with a clear
  // message instead of assigning a bot that has nothing to work on.
  if (backend?.id === 'render' && !task.parentId) {
    updateTask(tasks, task.id, {
      status: 'failed', assigneeId: null, progress: 0,
      artifacts: { ...task.artifacts, error: 'Rendering needs an approved research brief first. Plan a research task, approve the brief, then make the video.' },
    });
    saveTaskChanges();
    return;
  }
  if (task.status === 'failed' && runsOnServer(task)) updateTask(tasks, task.id, { status: 'queued' });
  const agent = agents.find((agent) => canAssignTask(task, agent, tasks));
  if (!agent || !assignTask(task.id, agent.id, tasks, agents)) return;
  if (runsOnServer(task)) {
    delete task.artifacts.error;
    delete task.artifacts.retrying;
    // Dispatch by backend id so a newly registered server backend runs
    // through the generic runner without touching the task runner.
    if (backend?.id === 'research') void runResearch(task);
    else if (backend?.id === 'render' && task.parentId) void runVideo(task);
    else if (backend?.id) void runBackend(task, backend.id);
  }
}

// Stop a queued or in-progress task: abort any server run, release the bot,
// and mark the task cancelled so it can be removed. This un-sticks a bot that
// was assigned to a task with nothing to do.
function cancelTask(id) {
  const task = getTask(tasks, id);
  if (!task || !['queued', 'in_progress'].includes(task.status)) return;
  taskRuns.get(task.id)?.abort();
  taskRuns.delete(task.id);
  const agent = agents.find((agent) => agent.task === task.id);
  if (agent) {
    if (agentHasActiveTask(agent, tasks)) agent.status = 'Idle';
    agent.task = '';
  }
  updateTask(tasks, id, { status: 'cancelled', assigneeId: null, progress: 0, artifacts: { ...task.artifacts, retrying: undefined, error: undefined } });
  saveTaskChanges();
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
    const history = ['history', 'uap', 'listicle', 'comparison', 'timeline'].includes(values.type);
    const typeOk = Object.hasOwn(taskTypes, values.type);
    const customOk = values.type === 'custom' && Object.hasOwn(roles, values.role);
    if (!history && !typeOk && !customOk) return;
    const plannedResearch = values.backend === 'research' && values.fields?.workflow;
    const task = addTask(tasks, {
      ...values,
      type: history ? 'research' : values.type,
      backend: history ? 'research' : values.backend,
    });
    if (history) {
      const preset = values.type === 'uap' ? null : formatPresets[values.type];
      task.artifacts = preset
        ? { kind: 'history-batch', workflow: preset.workflow, style: preset.style, format: preset.format }
        : { kind: 'history-batch', workflow: values.type, style: 'did-you-know' };
    } else if (plannedResearch) task.artifacts = { kind: 'history-batch', workflow: values.fields.workflow, style: values.fields.style, format: values.fields.format };
    startTask(task);
    saveTaskChanges();
    return task;
  },
  planTask,
  uploadAttachment,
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
  editBrief(id, changes) {
    const task = getTask(tasks, id);
    const brief = task?.artifacts.brief;
    if (!brief || !['needs_review', 'done'].includes(task.status) || tasks.some((child) =>
      child.parentId === id && isVideoTask(child) && ['queued', 'in_progress'].includes(child.status))) return false;
    let edited;
    if (brief.kind === 'uap') {
      const replay = replayPlan(changes.replay, brief.footage);
      if (!replay) return false;
      edited = { ...brief, replay };
    } else if (typeof changes?.startWord === 'number') {
      const beat = brief.storyboard?.find((item) => item.startWord === changes.startWord);
      if (beat?.kind !== 'document') return false;
      const highlight = highlightRegion(changes.highlight);
      if (changes.highlight && !highlight) return false;
      edited = { ...brief, storyboard: brief.storyboard.map((item) => item === beat ?
        { ...item, highlight, focusDetail: Boolean(highlight && changes.focusDetail) } : item) };
    } else if (changes && ('hook' in changes || 'script' in changes || 'take' in changes)) {
      // Text revision: rewriting the hook, take, or narration in the reviewer's
      // own words is the authentic editorial edit YouTube's inauthentic-content
      // policy asks for. revisedAt records that a human touched the brief.
      const hook = typeof changes.hook === 'string' ? changes.hook.trim().slice(0, 300) : brief.hook;
      const script = typeof changes.script === 'string' ? changes.script.trim().slice(0, 1300) : brief.script;
      const take = typeof changes.take === 'string' ? changes.take.trim().slice(0, 300) : brief.take ?? '';
      if (!hook || !script) return false;
      edited = { ...brief, hook, script, take, revisedAt: new Date().toISOString() };
    } else return false;
    updateTask(tasks, id, { artifacts: { ...task.artifacts, brief: edited } });
    saveTaskChanges();
    return true;
  },
  findMoreImages(id) {
    const task = getTask(tasks, id);
    if (task?.artifacts.kind !== 'history-brief' || task.artifacts.workflow === 'uap' || task.status !== 'done' ||
      countShortsImages(task.artifacts.brief.visuals) >= targetShortsImages ||
      tasks.some((child) => child.parentId === id && isVideoTask(child) &&
        ['queued', 'in_progress'].includes(child.status))) return;
    updateTask(tasks, id, {
      status: 'queued', assigneeId: null, progress: 0,
      artifacts: { ...task.artifacts, addImages: true, feedback: 'Find more useful licensed visuals for this story. Aim for four or five and skip filler.' },
    });
    startTask(task);
    saveTaskChanges();
  },
  startTask(id) {
    startTask(getTask(tasks, id));
    saveTaskChanges();
  },
  cancelTask(id) {
    cancelTask(id);
  },
  removeTask(id) {
    const task = getTask(tasks, id);
    if (!task || !canRemoveTask(task, tasks)) return;
    deleteTask(tasks, agents, id);
    saveTaskChanges();
  },
  reviewTask(id, approved, feedback) {
    const task = getTask(tasks, id);
    const revises = task?.artifacts.kind === 'history-brief' || Boolean(task?.artifacts.artifact);
    if (task?.artifacts.kind === 'history-brief' && !approved && !feedback?.trim()) return false;
    if (revises && !approved && !feedback?.trim()) return false;
    if (!reviewTask(id, approved, tasks, agents)) return false;
    // Approval timestamps drive the cadence nudge: steady, varied uploads are
    // what YouTube's policies reward over mass-produced batches.
    if (approved && task.artifacts.kind === 'history-brief') task.artifacts.approvedAt = Date.now();
    if (revises && !approved) {
      task.artifacts.feedback = feedback.trim();
      startTask(task);
    }
    if (isVideoTask(task) && !approved) delete task.artifacts.video;
    saveTaskChanges();
    return true;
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
const meetingButton = document.querySelector('[data-view="meeting"]');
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
      // Sync standups happen on their own at random times through the day.
      // The camera stays put; the Meeting room button lights up instead.
      if (syncScheduler.due(day, minuteOfDay) && !office?.startSync()) syncScheduler.retry(minuteOfDay);
    },
    onSync(active) {
      meetingButton?.classList.toggle('live', active);
      if (meetingButton) meetingButton.title = active ? 'A sync is happening in the meeting room' : '';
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

// Ask the planner to turn a free-form prompt into a validated task template.
// Gemini rate limits surface as 429 here too, so the request joins the same
// automatic retry cycle as task runs; `onRetry` surfaces the wait to the UI.
async function planTask(prompt, attachments, onRetry) {
  const { status, result } = await fetchJsonWithRetry('/api/gemini/plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, attachments }),
  }, { onRetry });
  if (status < 200 || status >= 300) throw new Error(result?.error || 'The planner could not finish.');
  return result.template;
}

// Surface an automatic retry on the task card. Research failures also carry
// the subjects a failed attempt already checked, so the next attempt picks
// them up from task.artifacts instead of re-burning quota on the same work.
function noteRetry(task, controller, info) {
  if (controller.signal.aborted) return;
  if (Array.isArray(info.result?.pending)) task.artifacts.pending = info.result.pending;
  if (Array.isArray(info.result?.attemptedTopics)) task.artifacts.attemptedTopics = info.result.attemptedTopics;
  updateTask(tasks, task.id, {
    artifacts: { ...task.artifacts, retrying: retryNote(info) },
  });
  saveTaskChanges();
}

// Upload one attachment to the local server and return its stored record.
async function uploadAttachment(file) {
  const response = await fetch('/api/attachments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': file.name },
    body: file,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The attachment could not be uploaded.');
  return result;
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

// Have the agent who finished a task announce it in their own voice, so the
// office reacts to completed work instead of silently moving on.
function announceCompletion(task) {
  if (!office || !task?.assigneeId) return;
  const agent = agents.find((agent) => agent.id === task.assigneeId);
  if (!agent) return;
  office.announce(agent.id, completeLineFor(agent));
}

function advanceTasks(minute) {
  const elapsed = minute - (previousMinute ?? minute);
  previousMinute = minute;
  const active = tasks.filter((task) => task.status === 'in_progress' && !runsOnServer(task));
  if (elapsed <= 0 || !active.length) return;
  let readyForReview = false;
  for (const task of active) {
    if (advanceTask(task, elapsed, agents)) {
      readyForReview = true;
      announceCompletion(task);
    }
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
  const { brief: previous, feedback, addImages, workflow, format } = task.artifacts;
  const otherBriefs = tasks.filter((other) => other.id !== task.id && other.artifacts.brief)
    .map((other) => other.artifacts.brief);
  const topics = otherBriefs.map((brief) => brief.topic);
  // Recent hooks and openers feed the originality guardrails: research must
  // not repeat the channel's recent openings or hook phrasing.
  const recentHooks = otherBriefs
    .map((brief) => brief.hook || (brief.kind === 'uap' ? brief.script : ''))
    .filter((hook) => typeof hook === 'string' && hook.trim()).slice(-16);
  const recentOpeners = recentHooks.map(hookOpenerOf).filter(Boolean);
  try {
    const { status, result } = await fetchJsonWithRetry(
      workflow === 'uap' ? '/api/gemini/uap-research' : '/api/gemini/history-research',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        // Built per attempt so the pending/attemptedTopics a failed attempt
        // reported (harvested in noteRetry) are sent on the next try and the
        // retry skips subjects that were already checked.
        body: () => JSON.stringify({
          prompt: task.description, topics, previous, feedback, addImages,
          pending: task.artifacts.pending, attemptedTopics: task.artifacts.attemptedTopics,
          style: task.artifacts.style, format: task.artifacts.format, recentHooks, recentOpeners,
        }),
      },
      { onRetry: (info) => noteRetry(task, controller, info) },
    );
    if (controller.signal.aborted) return;
    if (status < 200 || status >= 300) {
      if (Array.isArray(result?.pending)) task.artifacts.pending = result.pending;
      if (Array.isArray(result?.attemptedTopics)) task.artifacts.attemptedTopics = result.attemptedTopics;
      throw new Error(result?.error || 'Research failed. Try again.');
    }
    const agent = agents.find((agent) => agent.task === task.id);
    if (task.artifacts.kind === 'history-batch') {
      for (const brief of result.briefs) {
        const child = addTask(tasks, {
          type: 'research', title: brief.title, description: task.description, parentId: task.id,
        });
        updateTask(tasks, child.id, {
          status: 'needs_review', progress: 100, assigneeId: task.assigneeId,
          artifacts: { kind: 'history-brief', brief, workflow, format },
        });
      }
      updateTask(tasks, task.id, { status: 'done', progress: 100, artifacts: { kind: 'history-batch', workflow, format } });
      if (agent) agent.status = 'Idle';
      announceCompletion(task);
    } else {
      const [brief] = result.briefs;
      updateTask(tasks, task.id, {
        title: brief.title, status: 'needs_review', progress: 100,
        artifacts: { kind: 'history-brief', brief, workflow },
      });
      if (agent) {
        agent.task = '';
        agent.status = 'Idle';
      }
      announceCompletion(task);
    }
    saveTaskChanges();
  } catch (error) {
    if (controller.signal.aborted) return;
    const agent = agents.find((agent) => agent.task === task.id);
    const researcher = task.assigneeId;
    if (agent) releaseAssignment(task, agent);
    if (addImages && previous) {
      updateTask(tasks, task.id, {
        status: 'done', assigneeId: researcher, progress: 100,
        artifacts: { kind: 'history-brief', workflow, brief: previous,
          error: 'No additional images were saved. The approved brief is still available to render.' },
      });
      saveTaskChanges();
      return;
    }
    updateTask(tasks, task.id, {
      status: 'failed', assigneeId: null,
      artifacts: { ...task.artifacts, retrying: undefined, error: error instanceof SyntaxError
        ? 'Research needs the local Vite server. Open the office with npm run dev or npm run preview.'
        : error.message || 'Research failed. Try again.' },
    });
    saveTaskChanges();
  } finally {
    if (taskRuns.get(task.id) === controller) taskRuns.delete(task.id);
  }
}

// Generic runner for the server-backed task backends (writing, images, coding,
// testing, qa). Sends the task prompt, planned fields, attachments, and any
// previous artifact with revision notes, then stores the returned artifact for
// review. Registering a new server backend needs no change here.
async function runBackend(task, backendId) {
  const controller = new AbortController();
  taskRuns.set(task.id, controller);
  const { feedback, artifact } = task.artifacts;
  const attachments = (task.attachments ?? []).map(({ name, ref, type, size }) => ({ name, ref, type, size }));
  try {
    const { status, result } = await fetchJsonWithRetry(`/api/backends/${encodeURIComponent(backendId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: () => JSON.stringify({
        ...(task.fields ?? {}),
        prompt: task.description || task.title,
        attachments,
        ...(feedback && artifact ? { previous: artifact, feedback } : {}),
      }),
    }, { onRetry: (info) => noteRetry(task, controller, info) });
    if (controller.signal.aborted) return;
    if (status < 200 || status >= 300) throw new Error(result?.error || 'The task failed. Try again.');
    if (!result.artifact) throw new Error('The task finished without producing a result.');
    const agent = agents.find((agent) => agent.task === task.id);
    if (agent) {
      agent.task = '';
      agent.status = 'Idle';
    }
    updateTask(tasks, task.id, {
      status: 'needs_review', progress: 100,
      artifacts: { ...task.artifacts, artifact: result.artifact, feedback: undefined, retrying: undefined, error: undefined },
    });
    announceCompletion(task);
    saveTaskChanges();
  } catch (error) {
    if (controller.signal.aborted) return;
    const agent = agents.find((agent) => agent.task === task.id);
    if (agent) releaseAssignment(task, agent);
    updateTask(tasks, task.id, {
      status: 'failed', assigneeId: null, progress: 0,
      artifacts: {
        ...task.artifacts,
        retrying: undefined,
        error: error instanceof SyntaxError
          ? 'This task needs the local Vite server. Open the office with npm run dev or npm run preview.'
          : error.message || 'The task failed. Try again.',
      },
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
    announceCompletion(task);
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
