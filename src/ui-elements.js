import { taskStatuses } from './tasks.js';

export function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function taskButton(label, action, className = 'chat-button') {
  const button = node('button', className, label);
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}

export function taskChip(task, includeTitle = false) {
  const status = taskStatuses[task.status];
  const chip = node('span', 'task-chip');
  chip.dataset.status = status.color;
  const dot = node('span', 'status-dot');
  dot.setAttribute('aria-hidden', 'true');
  chip.append(dot, includeTitle ? `${task.title} · ${status.label}` : status.label);
  return chip;
}
