import { agentHasActiveTask, canAssignTask, canRemoveTask, getTask, roles, statuses } from './state.js';
import { loadTaskPresets, saveTaskPresets, taskRole, taskStatuses } from './tasks.js';
import { personalities, personalityFor } from './personalities.js';
import { deskCapacity } from './layout.js';
import { countShortsImages, historyPrompt, isHistoryTask, isVideoTask, minimumShortsImages, publicLink } from './history-shorts.js';

const list = document.querySelector('#agent-list');
const cards = new Map();
const presets = [...document.querySelectorAll('[data-view]')];
const dialog = document.querySelector('#add-dialog');
const form = document.querySelector('#add-form');
const addButton = document.querySelector('#open-add');

function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function option(value) {
  const element = node('option', '', value);
  element.value = value;
  return element;
}

function taskChip(task, includeTitle = false) {
  const status = taskStatuses[task.status];
  const chip = node('span', 'task-chip');
  chip.dataset.status = status.color;
  chip.append(node('span', 'status-dot'), includeTitle ? `${task.title} · ${status.label}` : status.label);
  return chip;
}

export function createUI({ tasks, selectAgent, setStatus, addAgent, editAgent, removeAgent, setPreset, openChat, addTask, startTask, reviewTask, makeVideo, findMoreImages, removeTask }) {
  let editingId;
  const formTitle = dialog.querySelector('h2');
  const addTitle = formTitle.textContent;
  const submitAgent = form.querySelector('[type="submit"]');
  const taskInput = form.elements.task;
  const taskInputLabel = form.querySelector('[for="agent-task"]');
  const taskList = document.querySelector('#task-list');
  const taskDialog = document.querySelector('#task-dialog');
  const taskForm = document.querySelector('#task-form');
  const focusLabel = document.querySelector('#task-focus-label');
  const customTaskNote = document.querySelector('#custom-task-note');
  const removePresetButton = document.querySelector('#remove-task-preset');
  const savedPresets = loadTaskPresets(tasks);
  const progressLabels = new Map();
  const openVideo = createVideoDialog(makeVideo);
  const custom = option('custom');
  custom.textContent = 'Custom';
  const historyPreset = option('history');
  historyPreset.textContent = 'Weekly History Shorts';
  function renderTaskTypes() {
    const saved = savedPresets.map((preset) => {
      const entry = option(`saved-${preset.id}`);
      entry.textContent = preset.title;
      return entry;
    });
    taskForm.elements.type.replaceChildren(custom, historyPreset, ...saved);
  }
  renderTaskTypes();
  taskForm.elements.role.append(...Object.keys(roles).map(option));
  function selectedTaskPreset() {
    return savedPresets.find(({ id }) => taskForm.elements.type.value === `saved-${id}`);
  }
  function updateTaskForm() {
    const history = taskForm.elements.type.value === 'history';
    taskForm.elements.focus.hidden = focusLabel.hidden = !history;
    customTaskNote.hidden = history;
    removePresetButton.hidden = !selectedTaskPreset();
    taskForm.elements.role.disabled = history;
    if (history) taskForm.elements.role.value = 'Research';
  }
  taskForm.elements.type.addEventListener('change', () => {
    const history = taskForm.elements.type.value === 'history';
    const preset = selectedTaskPreset();
    taskForm.elements.title.setCustomValidity('');
    taskForm.elements.description.setCustomValidity('');
    taskForm.elements.title.value = history ? 'Weekly History Shorts' : preset?.title ?? '';
    taskForm.elements.description.value = history ? historyPrompt : preset?.description ?? '';
    if (preset) taskForm.elements.role.value = preset.role;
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
    updateTaskForm();
    taskDialog.showModal();
  });
  document.querySelector('#cancel-task').addEventListener('click', () => taskDialog.close());
  taskForm.elements.title.addEventListener('input', () => taskForm.elements.title.setCustomValidity(''));
  taskForm.elements.description.addEventListener('input', () => taskForm.elements.description.setCustomValidity(''));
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
    if (values.type === 'history') {
      if (values.focus.trim()) values.description = `${values.description.trim().slice(0, 1810)}\n\nWeekly focus: ${values.focus.trim()}`;
    }
    const savePreset = values.type === 'custom';
    if (selectedTaskPreset()) values.type = 'custom';
    const task = addTask(values);
    if (task && savePreset && !savedPresets.some((preset) =>
      preset.title === task.title && preset.description === task.description && preset.role === task.role)) {
      const { id, title, description, role } = task;
      savedPresets.push({ id, title, description, role });
      saveTaskPresets(savedPresets);
      renderTaskTypes();
    }
    taskForm.reset();
    taskDialog.close();
  });

  function addCard(agent, index) {
    const card = node('article', 'agent-card');
    const button = node('button', 'agent-select');
    button.type = 'button';
    button.addEventListener('click', () => selectAgent(agent.id));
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
    const persona = node('p', 'agent-persona', personalityFor(agent).label);
    const taskSlot = node('p', 'task');
    details.append(persona, activity, taskSlot);
    const actions = node('div', 'agent-actions');
    const chat = node('button', 'chat-button', 'Chat');
    chat.type = 'button';
    chat.setAttribute('aria-label', `Chat with ${agent.name}`);
    chat.addEventListener('click', () => openChat(agent));
    actions.append(status, chat, taskButton('Edit', () => openAgentForm(agent)),
      taskButton('Remove', () => {
        if (window.confirm(`Remove ${agent.name} from the office?`)) removeAgent(agent.id);
      }));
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

  function updateTaskProgress(tasks) {
    for (const task of tasks) {
      const label = progressLabels.get(task.id);
      if (label) label.textContent = `${Math.floor(task.progress)}%`;
    }
  }

  function taskButton(label, action) {
    const button = node('button', 'chat-button', label);
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
  }

  function linkList(items) {
    const list = node('ul', 'brief-links');
    for (const item of items) {
      const url = publicLink(item.url);
      if (!url) continue;
      const link = node('a', '', item.title);
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const entry = node('li', '');
      entry.append(link);
      if (item.license) entry.append(` · ${item.license} · ${item.credit}`);
      list.append(entry);
    }
    return list;
  }

  function showBrief(artifacts) {
    const { brief } = artifacts;
    const details = node('details', 'history-brief');
    const shots = node('ol', '');
    shots.append(...brief.shots.map((shot) => node('li', '', shot)));
    details.append(node('summary', '', 'View video brief'),
      node('h4', '', 'Hook'), node('p', '', brief.hook),
      node('h4', '', 'Narration'), node('p', '', brief.script),
      node('h4', '', 'Shot list'), shots,
      node('h4', '', 'Historical sources'), linkList(brief.sources),
      node('h4', '', 'Visuals and credits'), linkList(brief.visuals));
    if (brief.uncertainty) details.append(node('h4', '', 'Historical uncertainty'), node('p', '', brief.uncertainty));
    return details;
  }

  function revisionForm(task) {
    const form = node('form', 'brief-revision');
    form.hidden = true;
    const label = node('label', '', 'What should the researcher change?');
    const feedback = node('textarea', '');
    feedback.required = true;
    feedback.maxLength = 1000;
    feedback.addEventListener('input', () => feedback.setCustomValidity(''));
    const submit = node('button', 'chat-button', 'Send feedback');
    submit.type = 'submit';
    label.append(feedback);
    form.append(label, submit);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!feedback.value.trim()) {
        feedback.setCustomValidity('Enter revision notes.');
        feedback.reportValidity();
        return;
      }
      reviewTask(task.id, false, feedback.value);
    });
    return { form, feedback };
  }

  return {
    updateTaskProgress,
    renderTasks(tasks, agents) {
      progressLabels.clear();
      taskList.replaceChildren(...tasks.map((task) => {
        const row = node('li', 'task-row');
        const assignee = agents.find((agent) => agent.id === task.assigneeId);
        row.append(node('strong', '', task.title), taskChip(task),
          node('span', 'task-meta', `${taskRole(task)} · ${assignee?.name ?? (task.assigneeId ? 'Removed agent' : 'Unassigned')}`));
        if (task.artifacts.brief) row.append(showBrief(task.artifacts));
        else if (task.description) row.append(node('p', 'task-description', task.description));
        if (task.artifacts.video) row.append(showVideo(task.artifacts.video));
        if (task.artifacts.error) row.append(node('p', 'task-description', task.artifacts.error));
        if (canRemoveTask(task, tasks)) {
          const remove = taskButton('Remove', () => {
            if (window.confirm(`Remove “${task.title}” from the task list?`)) removeTask(task.id);
          });
          remove.setAttribute('aria-label', `Remove task ${task.title}`);
          row.append(remove);
        }
        if (task.artifacts.kind === 'history-brief' && task.status === 'done') {
          const childBusy = tasks.some((child) => child.parentId === task.id && isVideoTask(child) &&
            ['queued', 'in_progress'].includes(child.status));
          const video = taskButton('Make video', () => openVideo(task));
          video.disabled = childBusy;
          row.append(video);
          if (countShortsImages(task.artifacts.brief.visuals) < minimumShortsImages) {
            const moreImages = taskButton('Find more images', () => findMoreImages(task.id));
            moreImages.disabled = childBusy;
            row.append(moreImages);
          }
        }
        if (task.status === 'in_progress') {
          const history = isHistoryTask(task);
          const video = isVideoTask(task);
          const label = node('span', 'task-progress', history ? 'Checking sources and drafting…' : video ? 'Rendering locally…' : '');
          if (!history && !video) progressLabels.set(task.id, label);
          row.append(label);
        }
        if (task.status === 'queued' || (task.status === 'failed' && (isHistoryTask(task) || isVideoTask(task)))) {
          const start = taskButton(task.status === 'failed' ? 'Retry' : 'Start', () => startTask(task.id));
          start.disabled = !agents.some((agent) => canAssignTask({ ...task, status: 'queued' }, agent, tasks)) ||
            (isVideoTask(task) && tasks.some((other) => isVideoTask(other) && other.status === 'in_progress'));
          row.append(start);
        } else if (task.status === 'needs_review') {
          row.append(taskButton('Approve', () => reviewTask(task.id, true)));
          if (task.artifacts.kind === 'history-brief') {
            const { form, feedback } = revisionForm(task);
            row.append(taskButton('Request changes', () => {
              form.hidden = false;
              feedback.focus();
            }), form);
          } else {
            row.append(taskButton('Request changes', () => reviewTask(task.id, false)));
          }
        }
        return row;
      }));
      if (!tasks.length) taskList.append(node('li', 'task-meta', 'No tasks yet.'));
      updateTaskProgress(tasks);
    },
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
        card.querySelector('.agent-persona').textContent = personalityFor(agent).label;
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

function showVideo({ mediaId, duration, credits }) {
  const details = node('details', 'history-brief video-preview');
  details.append(node('summary', '', `Preview video · ${Math.round(duration)} sec`));
  const video = node('video', '');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'none';
  video.src = `/api/shorts/video/${encodeURIComponent(mediaId)}`;
  const download = node('a', '', 'Download MP4');
  download.href = video.getAttribute('src');
  download.download = 'history-short.mp4';
  details.append(video, download, node('h4', '', 'Image credits'));
  const list = node('ul', 'brief-links');
  for (const { title, url, credit, license } of credits) {
    const item = node('li', '', `${title} · ${credit} · ${license}`);
    const safe = publicLink(url);
    if (safe) {
      const link = node('a', '', 'Source');
      link.href = safe;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      item.append(' · ', link);
    }
    list.append(item);
  }
  details.append(list);
  return details;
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
      makeVideo(briefId, { narration: voice === 'energetic' ? voice : voice === 'local', musicId });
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
