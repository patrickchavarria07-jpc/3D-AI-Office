import { backgroundFor, personalityFor } from './personalities.js';

async function api(path, data) {
  const options = data === undefined ? undefined : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  };
  let response;
  let result;
  try {
    response = await fetch(`/api/gemini/${path}`, options);
    result = await response.json();
  } catch {
    throw new Error('The local Gemini server is unavailable. Start the office with npm run dev or npm run preview.');
  }
  if (!response.ok) throw new Error(result?.error || 'The request failed. Try again.');
  return result;
}

export function createChatUI() {
  const settings = document.querySelector('#gemini-dialog');
  const settingsForm = document.querySelector('#gemini-form');
  const settingsStatus = document.querySelector('#gemini-status');
  const key = document.querySelector('#gemini-key');
  const clear = document.querySelector('#clear-gemini');
  const save = settingsForm.querySelector('[type="submit"]');
  const dialog = document.querySelector('#chat-dialog');
  const form = document.querySelector('#chat-form');
  const input = document.querySelector('#chat-message');
  const send = document.querySelector('#send-chat');
  const status = document.querySelector('#chat-status');
  const log = document.querySelector('#chat-messages');
  const title = document.querySelector('#chat-title');
  const personality = document.querySelector('#chat-personality');
  const background = document.querySelector('#chat-background');
  const threads = new Map();
  let active;
  let pending = false;
  let keyConfigured = false;
  let settingsBusy = false;

  function showSettings({ configured }) {
    keyConfigured = configured;
    settingsStatus.textContent = configured ? 'API key saved. You can chat with agents.' : 'No API key saved.';
  }

  function setSettingsBusy(busy) {
    settingsBusy = busy;
    save.disabled = busy;
    clear.disabled = busy || !keyConfigured;
  }

  async function updateSettings(data) {
    if (settingsBusy) return;
    if (data === undefined) settingsStatus.textContent = 'Checking local settings…';
    setSettingsBusy(true);
    try {
      showSettings(await api('settings', data));
      if (data !== undefined) key.value = '';
    } catch (error) {
      settingsStatus.textContent = error.message;
    } finally {
      setSettingsBusy(false);
    }
  }

  document.querySelector('#open-gemini').addEventListener('click', () => {
    settings.showModal();
    updateSettings();
  });
  document.querySelector('#close-gemini').addEventListener('click', () => settings.close());
  settings.addEventListener('close', () => { key.value = ''; });
  settingsForm.addEventListener('submit', (event) => {
    event.preventDefault();
    updateSettings({ key: key.value });
  });
  clear.addEventListener('click', () => updateSettings({ clear: true }));
  document.querySelector('#close-chat').addEventListener('click', () => dialog.close());
  input.addEventListener('input', () => input.setCustomValidity(''));

  function renderThread() {
    const thread = threads.get(active.id) ?? [];
    log.replaceChildren(...thread.map(({ role, text }) => {
      const bubble = document.createElement('p');
      bubble.className = `chat-bubble chat-${role}`;
      bubble.textContent = text;
      bubble.setAttribute('aria-label', role === 'user' ? 'You' : active.name);
      return bubble;
    }));
    log.hidden = thread.length === 0;
    log.scrollTop = log.scrollHeight;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!active || pending) return;
    if (!message) {
      input.setCustomValidity('Enter a message.');
      input.reportValidity();
      return;
    }
    const { id, name, role, persona } = active;
    const thread = threads.get(id) ?? [];
    pending = send.disabled = true;
    input.readOnly = true;
    status.textContent = `${name} is replying…`;
    try {
      const { text } = await api('chat', { agent: { id, name, role, persona }, history: thread.slice(-8), message });
      threads.set(id, [...thread, { role: 'user', text: message }, { role: 'model', text }].slice(-40));
      if (active.id === id) {
        input.value = '';
        status.textContent = '';
        renderThread();
      }
    } catch (error) {
      if (active.id === id) status.textContent = error.message;
    } finally {
      pending = send.disabled = false;
      input.readOnly = false;
      if (active.id !== id) status.textContent = '';
    }
  });

  return {
    open(agent) {
      if (active?.id !== agent.id) {
        input.value = '';
        input.setCustomValidity('');
      }
      active = agent;
      title.textContent = `Chat with ${agent.name}`;
      personality.textContent = personalityFor(agent).label;
      background.textContent = backgroundFor(agent);
      status.textContent = pending ? 'A reply is in progress.' : '';
      renderThread();
      dialog.showModal();
    },
  };
}
