import './styles.css';
import { createOffice } from './scene/office.js';
import { createAgent, loadAgents, saveAgents, statuses } from './state.js';
import { createUI } from './ui.js';
import { createChatUI } from './chat.js';
import { deskCapacity } from './layout.js';
import { officeWeekday } from './scene/office-clock.js';
import { createBuildUI } from './build-ui.js';
import { loadFurniture } from './furniture.js';
import { planFurnitureRoutes } from './scene/routine.js';

const chat = createChatUI();
let agents = loadAgents();
let selectedId = null;
let view = 'overview';
let office;

const ui = createUI({
  selectAgent,
  openChat: chat.open,
  setStatus(id, status) {
    if (!Object.hasOwn(statuses, status)) return;
    agents = agents.map((agent) => agent.id === id ? { ...agent, status } : agent);
    saveAgents(agents);
    render();
  },
  addAgent(values) {
    if (agents.length >= deskCapacity) return;
    const agent = createAgent(values);
    agents = [...agents, agent];
    saveAgents(agents);
    selectAgent(agent.id);
    document.querySelector('.agent-card.selected')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
  ui.render(agents, selectedId, view);
  office?.sync(agents, selectedId);
}

function selectAgent(id) {
  const index = agents.findIndex((agent) => agent.id === id);
  if (index < 0) return;
  selectedId = id;
  view = null;
  render();
  if (index < deskCapacity) office?.follow(id);
}
