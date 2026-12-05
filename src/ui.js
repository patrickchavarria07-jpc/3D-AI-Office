import { roles, statuses } from './state.js';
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

export function createUI({ selectAgent, setStatus, addAgent, setPreset, openChat }) {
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
    details.append(persona, activity);
    if (agent.task) details.append(node('p', 'task', agent.task));
    const actions = node('div', 'agent-actions');
    const chat = node('button', 'chat-button', 'Chat');
    chat.type = 'button';
    chat.setAttribute('aria-label', `Chat with ${agent.name}`);
    chat.addEventListener('click', () => openChat(agent));
    actions.append(status, chat);
    details.append(actions);
    card.append(button, details);
    list.append(card);
    const entry = { card, button, select, status, activity };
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
  addButton.addEventListener('click', () => dialog.showModal());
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
    addAgent(values);
    form.reset();
    dialog.close();
  });
  presets.forEach((button) => button.addEventListener('click', () => setPreset(button.dataset.view)));

  return {
    setActivity(id, label) {
      const entry = cards.get(id);
      if (entry) entry.activity.textContent = label;
    },
    render(agents, selectedId, view) {
      agents.forEach((agent, index) => {
        const { card, button, select, status } = cards.get(agent.id) ?? addCard(agent, index);
        const selected = agent.id === selectedId;
        card.classList.toggle('selected', selected);
        button.setAttribute('aria-pressed', String(selected));
        select.value = agent.status;
        status.dataset.status = statuses[agent.status].css;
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
