import { agentHasActiveTask, getTask, roles, statuses } from './state.js';
import { loadTaskPresets, saveTaskPresets, taskTypes } from './tasks.js';
import { backendChoices } from './backends.js';
import { personalities, personalityFor } from './personalities.js';
import { deskCapacity } from './layout.js';
import { historyPrompt, uapPrompt, formatPresets } from './history-shorts.js';
import { recentApprovalCount, summarizeFormats } from './originality.js';
import { createTaskWorkspace } from './task-workspace.js';
import { retryNote } from './retry.js';
import { node, taskButton, taskChip } from './ui-elements.js';

const list = document.querySelector('#agent-list');
const cards = new Map();
const presets = [...document.querySelectorAll('[data-view]')];
const dialog = document.querySelector('#add-dialog');
const form = document.querySelector('#add-form');
const addButton = document.querySelector('#open-add');

function option(value) {
  const element = node('option', '', value);
  element.value = value;
  return element;
}

export function createUI({ tasks, selectAgent, setStatus, addAgent, editAgent, removeAgent, setPreset, openChat, addTask, startTask, reviewTask, makeVideo, findMoreImages, removeTask, editBrief, planTask, uploadAttachment, cancelTask }) {
  let editingId;
  const formTitle = dialog.querySelector('h2');
  const addTitle = formTitle.textContent;
  const submitAgent = form.querySelector('[type="submit"]');
  const taskInput = form.elements.task;
  const taskInputLabel = form.querySelector('[for="agent-task"]');
  const taskDialog = document.querySelector('#task-dialog');
  const taskForm = document.querySelector('#task-form');
  const focusLabel = document.querySelector('#task-focus-label');
  const customTaskNote = document.querySelector('#custom-task-note');
  const cadenceNote = document.querySelector('#cadence-note');
  const removePresetButton = document.querySelector('#remove-task-preset');
  const planButton = document.querySelector('#plan-task');
  const attachmentsInput = document.querySelector('#task-attachments');
  const attachmentList = document.querySelector('#task-attachment-list');
  const planStatus = document.querySelector('#task-plan-status');
  const savedPresets = loadTaskPresets(tasks);
  const taskWorkspace = createTaskWorkspace({ startTask, reviewTask, openVideo: createVideoDialog(makeVideo), findMoreImages, removeTask, editBrief, cancelTask });
  const pendingAttachments = [];
  let planning = false;
  let plannedFields = {};

  function renderAttachments() {
    attachmentList.hidden = pendingAttachments.length === 0;
    attachmentList.replaceChildren(...pendingAttachments.map((item, index) => {
      const entry = node('div', 'attachment-item');
      entry.append(node('span', 'attachment-name', `${item.name}${item.size ? ` · ${Math.round(item.size / 1024)} KB` : ''}`));
      entry.append(taskButton('Remove', () => {
        pendingAttachments.splice(index, 1);
        renderAttachments();
      }, 'quiet-button attachment-remove'));
      return entry;
    }));
  }

  function setPlanStatus(text, isError = false) {
    planStatus.textContent = text;
    planStatus.classList.toggle('task-error', isError);
  }

  function applyTemplate(template) {
    // A planner could name a backend that is not in the select; keep the
    // current choice and surface the mismatch instead of silently dropping it.
    if ([...taskForm.elements.type.options].some((item) => item.value === template.backend)) {
      taskForm.elements.type.value = template.backend;
    }
    taskForm.elements.role.value = template.role;
    taskForm.elements.title.value = template.title;
    taskForm.elements.description.value = template.description;
    plannedFields = template.fields ?? {};
    updateTaskForm();
  }

  async function handlePlan() {
    if (planning) return;
    const prompt = taskForm.elements.description.value.trim();
    if (!prompt) {
      setPlanStatus('Enter a prompt first, then plan.', true);
      return;
    }
    planning = true;
    planButton.disabled = true;
    setPlanStatus('Planning…');
    try {
      const template = await planTask(prompt, pendingAttachments,
        (info) => setPlanStatus(retryNote(info)));
      applyTemplate(template);
      setPlanStatus(`Planned for ${template.backend}${template.confidence ? ` (${template.confidence} confidence)` : ''}. Review before creating.`);
    } catch (error) {
      setPlanStatus(error.message, true);
    } finally {
      planning = false;
      planButton.disabled = false;
    }
  }

  async function handleAttachments(event) {
    const files = [...(event.target.files ?? [])];
    event.target.value = '';
    for (const file of files) {
      try {
        const attachment = await uploadAttachment(file);
        pendingAttachments.push(attachment);
      } catch (error) {
        setPlanStatus(error.message, true);
      }
    }
    renderAttachments();
  }

  const custom = option('custom');
  custom.textContent = 'Custom';
  const historyPreset = option('history');
  historyPreset.textContent = 'Weekly History Shorts';
  const uapPreset = option('uap');
  uapPreset.textContent = 'UFO/UAP Sightings';
  const listiclePreset = option('listicle');
  listiclePreset.textContent = 'Top 5 Listicle';
  const comparisonPreset = option('comparison');
  comparisonPreset.textContent = 'Comparison';
  const timelinePreset = option('timeline');
  timelinePreset.textContent = 'Timeline Story';
  function renderTaskTypes() {
    const backendOptions = backendChoices().map((backend) => {
      const entry = option(backend.id);
      entry.textContent = backend.label;
      return entry;
    });
    const saved = savedPresets.map((preset) => {
      const entry = option(`saved-${preset.id}`);
      entry.textContent = preset.title;
      return entry;
    });
    taskForm.elements.type.replaceChildren(custom, historyPreset, uapPreset, listiclePreset, comparisonPreset, timelinePreset, ...backendOptions, ...saved);
  }
  renderTaskTypes();
  taskForm.elements.role.append(...Object.keys(roles).map(option));
  function selectedTaskPreset() {
    return savedPresets.find(({ id }) => taskForm.elements.type.value === `saved-${id}`);
  }
  function updateTaskForm() {
    const value = taskForm.elements.type.value;
    const history = ['history', 'uap', 'listicle', 'comparison', 'timeline'].includes(value);
    const uap = value === 'uap';
    taskForm.elements.focus.hidden = focusLabel.hidden = !history;
    focusLabel.textContent = uap ? 'Case focus (optional)' : 'Weekly focus (optional)';
    taskForm.elements.focus.placeholder = uap ? 'e.g. Navy footage' : 'e.g. Ancient inventions';
    customTaskNote.hidden = history;
    removePresetButton.hidden = !selectedTaskPreset();
    taskForm.elements.role.disabled = history;
    const backendInfo = backendChoices().find((backend) => backend.id === value);
    const preset = selectedTaskPreset();
    if (history) taskForm.elements.role.value = 'Research';
    else if (preset?.role) taskForm.elements.role.value = preset.role;
    else if (backendInfo?.roles?.length) {
      // Keep the role the planner chose when the backend serves it; otherwise
      // fall back to the backend's first role.
      if (!backendInfo.roles.includes(taskForm.elements.role.value)) {
        taskForm.elements.role.value = backendInfo.roles[0];
      }
    } else if (taskTypes[value]?.role) taskForm.elements.role.value = taskTypes[value].role;
    else if (value === 'custom') taskForm.elements.role.value = taskForm.elements.role.value || 'Coding';
    // Cadence nudge: steady, varied uploads are what YouTube's policies reward
    // over mass-produced batches, so the dialog says so before you queue more.
    if (history) {
      const approvals = recentApprovalCount(tasks);
      const formats = tasks.filter((item) => item.artifacts.brief && item.artifacts.brief.kind !== 'uap')
        .map((item) => item.artifacts.format || item.artifacts.brief.format).filter(Boolean);
      const parts = [];
      if (approvals >= 3) parts.push(`${approvals} briefs approved in the past 24h.`);
      parts.push('A healthy pace is 1–3 a day, with hooks and formats varied across uploads.');
      const mix = summarizeFormats(formats.slice(-8));
      if (mix) parts.push(`Recent mix: ${mix}.`);
      cadenceNote.textContent = parts.join(' ');
      cadenceNote.hidden = false;
    } else cadenceNote.hidden = true;
  }
  taskForm.elements.type.addEventListener('change', () => {
    const builtIn = taskForm.elements.type.value;
    const history = builtIn === 'history' || builtIn === 'uap' || Object.hasOwn(formatPresets, builtIn);
    const preset = selectedTaskPreset();
    taskForm.elements.title.setCustomValidity('');
    taskForm.elements.description.setCustomValidity('');
    if (history) {
      const formatPreset = builtIn === 'uap' ? null : formatPresets[builtIn];
      taskForm.elements.title.value = builtIn === 'uap' ? uapPreset.textContent
        : formatPreset ? `${formatPreset.format === 'listicle' ? 'Top 5' : formatPreset.format === 'comparison' ? 'Comparison' : formatPreset.format === 'timeline' ? 'Timeline' : 'Weekly History'} Shorts` : historyPreset.textContent;
      taskForm.elements.description.value = builtIn === 'uap' ? uapPrompt : (formatPreset ? formatPreset.prompt : historyPrompt);
    } else if (preset) {
      taskForm.elements.title.value = preset.title;
      taskForm.elements.description.value = preset.description;
    }
    plannedFields = {};
    updateTaskForm();
  });
  removePresetButton.addEventListener('click', () => {
    const preset = selectedTaskPreset();
    if (!preset || !window.confirm(`Remove “${preset.title}” from saved task presets?`)) return;
    savedPresets.splice(savedPresets.indexOf(preset), 1);
    saveTaskPresets(savedPresets);
    renderTaskTypes();
    taskForm.reset();
    updateTaskForm();
    taskForm.elements.type.focus();
  });
  document.querySelector('#open-task').addEventListener('click', () => {
    pendingAttachments.length = 0;
    plannedFields = {};
    setPlanStatus('');
    renderAttachments();
    updateTaskForm();
    taskDialog.showModal();
  });
  document.querySelector('#cancel-task').addEventListener('click', () => taskDialog.close());
  taskForm.elements.title.addEventListener('input', () => taskForm.elements.title.setCustomValidity(''));
  taskForm.elements.description.addEventListener('input', () => taskForm.elements.description.setCustomValidity(''));
  planButton.addEventListener('click', () => void handlePlan());
  attachmentsInput.addEventListener('change', (event) => void handleAttachments(event));
  taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(taskForm));
    if (!values.title.trim()) {
      taskForm.elements.title.setCustomValidity('Enter a task title.');
      taskForm.reportValidity();
      return;
    }
    if (!values.description.trim()) {
      taskForm.elements.description.setCustomValidity('Enter a task prompt.');
      taskForm.reportValidity();
      return;
    }
    if (['history', 'uap', 'listicle', 'comparison', 'timeline'].includes(values.type)) {
      if (values.focus.trim()) values.description = `${values.description.trim().slice(0, 1810)}\n\nFocus: ${values.focus.trim()}`;
    }
    const preset = selectedTaskPreset();
    if (preset) {
      values.type = taskTypes[preset.backend] ? preset.backend : 'custom';
      values.role = preset.role;
      values.backend = preset.backend ?? '';
      values.fields = preset.fields ?? {};
    } else if (taskTypes[values.type] && values.type !== 'custom') {
      values.backend = values.type;
      values.fields = plannedFields;
    }
    values.attachments = pendingAttachments;
    const savePreset = !['history', 'uap', 'listicle', 'comparison', 'timeline'].includes(values.type);
    const task = addTask(values);
    if (task && savePreset && !savedPresets.some((preset) =>
      preset.title === task.title && preset.description === task.description && preset.role === task.role)) {
      const { id, title, description, role, backend, fields } = task;
      savedPresets.push({ id, title, description, role, ...(backend ? { backend, fields } : {}) });
      saveTaskPresets(savedPresets);
      renderTaskTypes();
    }
    pendingAttachments.length = 0;
    plannedFields = {};
    setPlanStatus('');
    renderAttachments();
    taskForm.reset();
    taskDialog.close();
  });

  function addCard(agent, index) {
    const card = node('article', 'agent-card');
    const button = node('button', 'agent-select');
    button.type = 'button';
    button.addEventListener('click', () => {
      taskWorkspace.showOffice();
      selectAgent(agent.id);
    });
    const icon = node('span', 'role-icon', roles[agent.role].icon);
    icon.style.setProperty('--role-color', roles[agent.role].color);
    icon.setAttribute('aria-hidden', 'true');
    const identity = node('span', 'identity');
    identity.append(node('strong', 'agent-name', agent.name), node('span', 'agent-role', agent.role));
    const hasDesk = index < deskCapacity;
    button.disabled = !hasDesk;
    button.append(icon, identity, node('span', 'desk-label', hasDesk ? `Desk ${String(index + 1).padStart(2, '0')}` : 'Off floor'));
    const details = node('div', 'agent-details');
    const activity = node('p', 'activity', hasDesk ? 'At desk' : 'No desk assigned');
    const status = node('div', 'status-control');
    const dot = node('span', 'status-dot');
    const select = node('select', 'status-select');
    select.setAttribute('aria-label', `Status for ${agent.name}`);
    select.append(...Object.keys(statuses).map(option));
    select.addEventListener('change', () => setStatus(agent.id, select.value));
    status.append(dot, select);
    const taskSlot = node('p', 'task');
    details.append(activity, taskSlot);
    const actions = node('div', 'agent-actions');
    const chat = node('button', 'chat-button', 'Chat');
    chat.type = 'button';
    chat.setAttribute('aria-label', `Chat with ${agent.name}`);
    chat.addEventListener('click', () => openChat(agent));
    const menu = node('details', 'agent-menu');
    const trigger = node('summary', 'chat-button', '⋯');
    const menuActions = node('div', 'agent-menu-actions');
    menuActions.append(taskButton('Edit', () => {
      menu.open = false;
      openAgentForm(agent);
    }), taskButton('Remove', () => {
        menu.open = false;
        trigger.focus({ preventScroll: true });
        if (window.confirm(`Remove ${agent.name} from the office?`)) removeAgent(agent.id);
      }));
    menu.append(trigger, menuActions);
    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) {
        event.stopPropagation();
        menu.open = false;
        trigger.focus();
      }
    });
    actions.append(status, chat, menu);
    details.append(actions);
    card.append(button, details);
    list.append(card);
    const entry = { card, button, select, status, activity, taskSlot };
    cards.set(agent.id, entry);
    return entry;
  }

  form.elements.role.append(...Object.keys(roles).map(option));
  const defaultPersona = option('');
  defaultPersona.textContent = 'Random personality';
  form.elements.persona.append(defaultPersona, ...Object.entries(personalities).map(([key, personality]) => {
    const entry = option(key);
    entry.textContent = personality.label;
    return entry;
  }));
  function openAgentForm(agent) {
    editingId = agent?.id;
    form.reset();
    form.elements.name.setCustomValidity('');
    formTitle.textContent = agent ? 'Edit agent' : addTitle;
    defaultPersona.textContent = agent ? 'Role default' : 'Random personality';
    submitAgent.textContent = agent ? 'Save changes' : 'Add agent';
    taskInput.hidden = taskInputLabel.hidden = Boolean(agent);
    if (agent) {
      form.elements.name.value = agent.name;
      form.elements.role.value = agent.role;
      form.elements.persona.value = agent.persona && Object.hasOwn(personalities, agent.persona) ? agent.persona : '';
    }
    dialog.showModal();
  }
  addButton.addEventListener('click', () => openAgentForm());
  document.querySelector('#close-add').addEventListener('click', () => dialog.close());
  document.querySelector('#cancel-add').addEventListener('click', () => dialog.close());
  form.elements.name.addEventListener('input', () => form.elements.name.setCustomValidity(''));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    if (!values.name.trim()) {
      form.elements.name.setCustomValidity('Enter an agent name.');
      form.reportValidity();
      return;
    }
    if (editingId) editAgent(editingId, values);
    else addAgent(values);
    form.reset();
    dialog.close();
  });
  presets.forEach((button) => button.addEventListener('click', () => setPreset(button.dataset.view)));
  document.addEventListener('click', (event) => {
    for (const menu of list.querySelectorAll('.agent-menu[open]')) {
      if (!menu.contains(event.target)) menu.open = false;
    }
  });

  return {
    ...taskWorkspace,
    setActivity(id, label) {
      const entry = cards.get(id);
      if (entry) entry.activity.textContent = label;
    },
    render(agents, selectedId, view, tasks) {
      for (const [id, entry] of cards) {
        if (!agents.some((agent) => agent.id === id)) {
          entry.card.remove();
          cards.delete(id);
        }
      }
      agents.forEach((agent, index) => {
        const { card, button, select, status, taskSlot, activity } = cards.get(agent.id) ?? addCard(agent, index);
        const selected = agent.id === selectedId;
        card.classList.toggle('selected', selected);
        button.setAttribute('aria-pressed', String(selected));
        const offFloor = index >= deskCapacity;
        if (button.disabled !== offFloor) activity.textContent = offFloor ? 'No desk assigned' : 'At desk';
        button.disabled = offFloor;
        button.querySelector('.desk-label').textContent = button.disabled ? 'Off floor' : `Desk ${String(index + 1).padStart(2, '0')}`;
        const role = roles[agent.role];
        const icon = button.querySelector('.role-icon');
        icon.textContent = role.icon;
        icon.style.setProperty('--role-color', role.color);
        button.querySelector('.agent-name').textContent = agent.name;
        button.querySelector('.agent-role').textContent = agent.role;
        button.setAttribute('aria-label', offFloor ? `${agent.name}, off floor` : `Follow ${agent.name}`);
        card.querySelector('.agent-menu summary').setAttribute('aria-label', `Actions for ${agent.name}`);
        card.querySelector('.chat-button').setAttribute('aria-label', `Chat with ${agent.name}`);
        select.setAttribute('aria-label', `Status for ${agent.name}`);
        select.value = agent.status;
        select.disabled = agentHasActiveTask(agent, tasks);
        status.dataset.status = statuses[agent.status].css;
        const task = getTask(tasks, agent.task);
        taskSlot.hidden = !task;
        taskSlot.replaceChildren(...(task ? [taskChip(task, true)] : []));
      });
      const desksUsed = Math.min(agents.length, deskCapacity);
      document.querySelector('#view-count').textContent = `${desksUsed} / ${deskCapacity} desks occupied`;
      addButton.disabled = agents.length >= deskCapacity;
      addButton.textContent = addButton.disabled ? 'Workroom full' : '+ Add agent';
      document.querySelector('#roster-count').textContent = agents.length;
      document.querySelector('#status-summary').replaceChildren(...Object.entries(statuses).map(([label, status]) => {
        const count = agents.filter((agent) => agent.status === label).length;
        const item = node('span', 'summary-item');
        item.dataset.status = status.css;
        item.append(node('span', 'status-dot'), `${count} ${label.toLowerCase()}`);
        return item;
      }));
      presets.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
    },
  };
}

function createVideoDialog(makeVideo) {
  const dialog = document.querySelector('#video-dialog');
  const form = document.querySelector('#video-form');
  const title = document.querySelector('#video-brief-title');
  const status = document.querySelector('#video-form-status');
  const submit = form.querySelector('[type="submit"]');
  const cancel = document.querySelector('#cancel-video');
  const reuseLabel = document.querySelector('#video-reuse-label');
  const reuseName = document.querySelector('#video-reuse-name');
  const musicKey = '3d-ai-office.shorts-music.v1';
  let briefId;
  let music;
  try {
    music = JSON.parse(localStorage.getItem(musicKey));
  } catch {
    // The file can still be selected for each video.
  }
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => {
    if (submit.disabled) event.preventDefault();
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = form.elements.music.files[0];
    if (file?.size > 24 * 1024 * 1024) {
      status.textContent = 'Choose a background music file under 24 MB.';
      return;
    }
    submit.disabled = cancel.disabled = true;
    let musicId = form.elements.reuse.checked ? music?.id : undefined;
    try {
      if (file) {
        status.textContent = 'Saving background music locally…';
        const response = await fetch('/api/shorts/music', {
          method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        musicId = result.musicId;
        music = { id: musicId, name: file.name };
        try {
          localStorage.setItem(musicKey, JSON.stringify(music));
        } catch {
          // The track can still be reused during this session.
        }
      }
      const voice = form.elements.voice.value;
      makeVideo(briefId, { narration: ['energetic', 'kokoro'].includes(voice) ? voice : voice === 'local', musicId });
      dialog.close();
    } catch (error) {
      status.textContent = error instanceof SyntaxError
        ? 'Restart the local Vite server before uploading music.' : error.message;
    } finally {
      submit.disabled = cancel.disabled = false;
    }
  });
  return (task) => {
    briefId = task.id;
    form.reset();
    title.textContent = task.title;
    status.textContent = '';
    reuseLabel.hidden = !music?.id;
    reuseName.textContent = music?.name ?? '';
    form.elements.reuse.checked = Boolean(music?.id);
    dialog.showModal();
  };
}
