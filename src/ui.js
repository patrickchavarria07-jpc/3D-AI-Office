import { agentHasActiveTask, canAssignTask, getTask, roles, statuses } from './state.js';
import { taskStatuses, taskTypes } from './tasks.js';
import { personalities, personalityFor } from './personalities.js';
import { deskCapacity } from './layout.js';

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

export function createUI({ selectAgent, setStatus, addAgent, editAgent, removeAgent, setPreset, openChat, addTask, startTask, reviewTask }) {
  let editingId;
  const formTitle = dialog.querySelector('h2');
  const addTitle = formTitle.textContent;
  const submitAgent = form.querySelector('[type="submit"]');
  const taskInput = form.elements.task;
  const taskInputLabel = form.querySelector('[for="agent-task"]');
  const taskList = document.querySelector('#task-list');
  const taskDialog = document.querySelector('#task-dialog');
  const taskForm = document.querySelector('#task-form');
  const progressLabels = new Map();
  taskForm.elements.type.append(...Object.entries(taskTypes).map(([type, { role }]) => {
    const entry = option(type);
    entry.textContent = `${type} · ${role}`;
    return entry;
  }));
  document.querySelector('#open-task').addEventListener('click', () => taskDialog.showModal());
  document.querySelector('#cancel-task').addEventListener('click', () => taskDialog.close());
  taskForm.elements.title.addEventListener('input', () => taskForm.elements.title.setCustomValidity(''));
  taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(taskForm));
    if (!values.title.trim()) {
      taskForm.elements.title.setCustomValidity('Enter a task title.');
      taskForm.reportValidity();
      return;
    }
    addTask(values);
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

  return {
    updateTaskProgress,
    renderTasks(tasks, agents) {
      progressLabels.clear();
      taskList.replaceChildren(...tasks.map((task) => {
        const row = node('li', 'task-row');
        const assignee = agents.find((agent) => agent.id === task.assigneeId);
        row.append(node('strong', '', task.title), taskChip(task),
          node('span', 'task-meta', `${task.type} · ${assignee?.name ?? (task.assigneeId ? 'Removed agent' : 'Unassigned')}`));
        if (task.description) row.append(node('p', 'task-description', task.description));
        if (task.status === 'in_progress') {
          const label = node('span', 'task-progress');
          progressLabels.set(task.id, label);
          row.append(label);
        }
        if (task.status === 'queued') {
          const start = taskButton('Start', () => startTask(task.id));
          start.disabled = !agents.some((agent) => canAssignTask(task, agent, tasks));
          row.append(start);
        } else if (task.status === 'needs_review') {
          row.append(taskButton('Approve', () => reviewTask(task.id, true)),
            taskButton('Request changes', () => reviewTask(task.id, false)));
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
