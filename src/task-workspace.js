import { countShortsImages, isHistoryTask, isVideoTask, publicLink, targetShortsImages } from './history-shorts.js';
import { deliversTake, hookOpenerOf, isDuplicateHook, recentApprovalCount, styleVariant, summarizeFormats } from './originality.js';
import { canAssignTask, canRemoveTask } from './state.js';
import { groupTasks, newlyReviewable, queueSections } from './task-queue.js';
import { taskRole } from './tasks.js';
import { node, taskButton, taskChip } from './ui-elements.js';
import { documentEditor, replayEditor, textEditor } from './brief-editor.js';
import { resolveBackend } from './backends.js';
import { artifactContent } from './artifact-view.js';

const taskTypes = {
  research: 'Research', script: 'Script', render: 'Video render',
  qa: 'QA', upload: 'Upload', coding: 'Coding', testing: 'Testing',
  writing: 'Writing', images: 'Images', custom: 'Custom',
};

function taskMetadata(task, agents) {
  const name = agents.find(({ id }) => id === task.assigneeId)?.name ??
    (task.assigneeId ? 'Removed agent' : 'Unassigned');
  const label = task.artifacts.workflow === 'uap' ? 'Official UAP footage' : task.artifacts.kind === 'history-batch' ? 'Weekly research' :
    task.artifacts.kind === 'history-brief' ? 'Research brief' :
      resolveBackend(task)?.label ?? taskTypes[task.type];
  const formatLabel = task.artifacts.format && task.artifacts.format !== 'standard' ?
    { listicle: 'Top 5 listicle', comparison: 'Comparison', timeline: 'Timeline' }[task.artifacts.format] : '';
  return [name, label, formatLabel, taskRole(task), task.artifacts.video && `${Math.round(task.artifacts.video.duration)} sec`]
    .filter(Boolean).join(' · ');
}

function sourceLinks(items) {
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

// Precomputed originality notes for the review drawer: opener rotation, hook
// uniqueness against other briefs, take delivery, format variety, and the
// brief's visual style variant. `others` are the briefs of other tasks.
function originalityNotes(brief, others) {
  const notes = [];
  const opening = brief.hook || (brief.kind === 'uap' ? brief.script : '');
  const opener = hookOpenerOf(opening);
  notes.push(opener
    ? { text: `Opening phrase: “${opener}” — the pool rotates between episodes.` }
    : { text: 'Opening: free-form hook, no fixed phrase.' });
  const recentHooks = others
    .map((other) => other.hook || (other.kind === 'uap' ? other.script : ''))
    .filter((hook) => typeof hook === 'string' && hook.trim());
  if (isDuplicateHook(opening, recentHooks)) {
    notes.push({ text: 'Warning: this hook repeats the phrasing of a recent upload.', warn: true });
  } else {
    notes.push({ text: 'Hook phrasing is distinct from recent uploads.' });
  }
  if (brief.kind !== 'uap') {
    if (brief.take) {
      notes.push(deliversTake(brief.script, brief.take)
        ? { text: 'Narration delivers the editorial take.' }
        : { text: 'The narration does not yet deliver the take — revise before approving.', warn: true });
    } else {
      notes.push({ text: 'No editorial take — legacy brief written before the take field.' });
    }
  }
  const formats = others.map((other) => other.format).filter((format) => typeof format === 'string' && format);
  const mix = summarizeFormats(formats.slice(-8));
  if (mix) notes.push({ text: `Recent format mix: ${mix}.` });
  const streak = formats.slice(-5);
  if (streak.length >= 3 && new Set(streak).size === 1) {
    notes.push({ text: `The last ${streak.length} briefs all used “${streak[0]}” — vary the format for the next upload.`, warn: true });
  }
  notes.push({ text: `Visual style: ${styleVariant(brief).label}.` });
  if (brief.revisedAt) notes.push({ text: `Manually revised ${new Date(brief.revisedAt).toLocaleString()}.` });
  return notes;
}

function briefContent(brief, save, notes = []) {
  const content = node('div', 'history-brief');
  if (notes.length) {
    content.append(node('h3', '', 'Originality check'));
    for (const note of notes) content.append(node('p', note.warn ? 'task-error' : 'task-meta', note.text));
  }
  if (brief.format && brief.format !== 'standard' && brief.kind !== 'uap') {
    const formatNames = { listicle: 'Top 5 listicle', comparison: 'Comparison', timeline: 'Timeline story' };
    content.append(node('h3', '', 'Format'), node('p', 'task-meta', formatNames[brief.format] ?? brief.format));
  }
  if (brief.question) content.append(node('h3', '', 'Episode question'), node('p', '', brief.question));
  if (brief.takeaway) content.append(node('h3', '', 'Viewer takeaway'), node('p', '', brief.takeaway));
  if (brief.take) content.append(node('h3', '', 'Editorial take'), node('p', '', brief.take));
  if (brief.kind === 'uap') {
    const { footage } = brief;
    content.append(node('h3', '', 'Narrated setup'), node('p', '', brief.script),
      node('h3', '', 'Source footage'), node('p', '', `${footage.start}–${footage.end} seconds of the official release`),
      sourceLinks([{ title: 'Watch official footage', ...footage }]),
      node('h3', '', 'Replay explanation'), node('p', '', brief.replay?.explanation || 'Add an explanation to include a replay.'),
      ...(brief.replay ? [node('p', 'task-meta', `Freeze at ${brief.replay.freezeAt}s${brief.replay.annotation ? ` · ${brief.replay.annotation}` : ''}`)] : []),
      node('h3', '', 'Closing card'), node('p', '', brief.closing),
      node('h3', '', 'Case assessment'), node('p', '', brief.assessment), sourceLinks(brief.sources));
    if (save) {
      const editor = node('details', 'drawer-prompt');
      editor.append(node('summary', '', 'Edit replay and marker'), replayEditor(brief, save));
      content.append(editor);
    }
    return content;
  }
  const shots = node('ol', '');
  const storyboard = brief.storyboard?.length ? brief.storyboard : null;
  if (storyboard) {
    const labels = { photo: 'Image', document: 'Document highlight', map: 'Location map', timeline: 'Timeline', comparison: 'Comparison' };
    shots.append(...storyboard.map((beat) => {
      const item = node('li', '');
      item.append(node('strong', '', labels[beat.kind] ?? 'Image'), ` · “${beat.cue}”`);
      if (beat.location) item.append(` · ${beat.location.name}`);
      if (beat.purpose) item.append(node('p', '', beat.purpose));
      if (beat.callout) item.append(` · Callout: ${beat.callout}`);
      if (beat.sound) item.append(` · Sound: ${beat.sound}`);
      if (beat.entries?.length) {
        const rows = node('ul', '');
        rows.append(...beat.entries.map(({ label, detail }) => node('li', '', `${label} · ${detail}`)));
        item.append(rows);
      }
      const visual = brief.visuals.find(({ url }) => url === beat.visualUrl);
      const source = (brief.sources ?? []).find(({ url }) => url === (beat.sourceUrl || beat.location?.sourceUrl)) ?? visual;
      if (source) item.append(sourceLinks([source]));
      if (save && beat.kind === 'document') {
        const editor = node('details', 'drawer-prompt');
        editor.append(node('summary', '', beat.highlight ? 'Edit highlight' : 'Place highlight'),
          documentEditor(visual, beat, (changes) => save({ ...changes, startWord: beat.startWord })));
        item.append(editor);
      }
      return item;
    }));
  } else {
    shots.append(...brief.shots.map((shot) => node('li', '', shot)));
  }
  content.append(node('h3', '', 'Hook'), node('p', '', brief.hook),
    node('h3', '', 'Narration'), node('p', '', brief.script),
    node('h3', '', storyboard ? 'Storyboard' : 'Shot list'), shots,
    node('h3', '', 'Historical sources'), sourceLinks(brief.sources),
    node('h3', '', 'Visuals and credits'), sourceLinks(brief.visuals));
  if (brief.uncertainty) content.append(node('h3', '', 'Historical uncertainty'), node('p', '', brief.uncertainty));
  if (save) {
    const editor = node('details', 'drawer-prompt');
    editor.append(node('summary', '', 'Revise hook, take, and narration'), textEditor(brief, save));
    content.append(editor);
  }
  return content;
}

function attachmentContent(attachments) {
  const content = node('div', 'history-brief');
  content.append(node('h3', '', 'Attached files'));
  const list = node('ul', 'brief-links');
  for (const item of attachments) {
    const link = node('a', '', item.name);
    link.href = `/api/attachments/${encodeURIComponent(item.ref)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const entry = node('li', '');
    entry.append(link);
    if (item.size) entry.append(` · ${Math.round(item.size / 1024)} KB`);
    list.append(entry);
  }
  content.append(list);
  return content;
}

function videoContent({ mediaId, credits = [] }) {
  const content = node('div', 'video-preview history-brief');
  if (!mediaId) {
    content.append(node('p', 'task-error', 'This task has no video file to preview.'));
    return content;
  }
  const video = node('video', '');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = `/api/shorts/video/${encodeURIComponent(mediaId)}`;
  video.setAttribute('aria-label', 'Rendered Short');
  const download = node('a', '', 'Download MP4');
  download.href = video.src;
  download.download = 'history-short.mp4';
  const status = node('p', 'task-meta', 'Loading video preview…');
  status.setAttribute('role', 'status');
  video.addEventListener('loadedmetadata', () => { status.textContent = ''; });
  video.addEventListener('error', () => {
    status.textContent = 'Video unavailable. The local file may have been moved or removed.';
    video.hidden = download.hidden = true;
  });
  content.append(status, video, download, node('h3', '', 'Media credits'), sourceLinks(credits));
  return content;
}

export function createTaskWorkspace({ startTask, reviewTask, openVideo, findMoreImages, removeTask, editBrief, cancelTask }) {
  const workspace = document.querySelector('.workspace');
  const header = document.querySelector('.topbar');
  const scenePanel = document.querySelector('.viewport');
  const sidebar = document.querySelector('#workspace-sidebar');
  const tabs = [...document.querySelectorAll('.sidebar-tabs [role=tab]')];
  const panels = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls')));
  const scrollAreas = [document.querySelector('#task-queue'), document.querySelector('#agent-list')];
  const scrollPositions = [0, 0];
  const [queue] = scrollAreas;
  const taskCount = document.querySelector('#task-count');
  const indicator = document.querySelector('#review-indicator');
  const mobileSwitch = document.querySelector('#workspace-switch');
  const mobile = window.matchMedia('(max-width: 780px)');
  const overlay = document.querySelector('#review-overlay');
  const drawer = document.querySelector('#review-drawer');
  const drawerTitle = document.querySelector('#review-title');
  const drawerMeta = document.querySelector('#review-meta');
  const drawerBody = document.querySelector('#review-body');
  const drawerActions = document.querySelector('#review-actions');
  const toast = document.querySelector('#review-toast');
  const progressLabels = new Map();
  const completed = node('details', 'queue-completed');
  const completedTitle = node('summary', 'queue-heading');
  const completedList = node('ul', 'task-list');
  completed.append(completedTitle, completedList);
  let activeTab = 0;
  let previousStatuses;
  let toastTimer;
  let taskList = [];
  let agentList = [];
  let openedId;
  let openedContent = [];
  let returnFocus;
  let editingFeedback = false;
  let feedbackDraft = '';
  let submittedFeedback = false;
  let submissionMessage = '';
  let submitting = false;
  let actionsKey = '';

  function showMobileView(view) {
    workspace.dataset.mobileView = view;
    mobileSwitch.textContent = view === 'office' ? `Show ${activeTab === 0 ? 'tasks' : 'agents'}` : 'Show office';
    mobileSwitch.setAttribute('aria-expanded', String(view === 'sidebar'));
    if (view === 'sidebar') scrollAreas[activeTab].scrollTop = scrollPositions[activeTab];
  }

  function selectTab(index, focus = false) {
    if (activeTab !== index) {
      if (scrollAreas[activeTab].clientHeight) scrollPositions[activeTab] = scrollAreas[activeTab].scrollTop;
      activeTab = index;
      tabs.forEach((tab, tabIndex) => {
        const selected = tabIndex === index;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
        panels[tabIndex].hidden = !selected;
      });
      scrollAreas[index].scrollTop = scrollPositions[index];
    }
    if (focus) tabs[index].focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(index));
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      selectTab(event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + 1) % tabs.length, true);
    });
  });
  mobileSwitch.addEventListener('click', () => {
    const showSidebar = workspace.dataset.mobileView === 'office';
    if (!showSidebar) scrollPositions[activeTab] = scrollAreas[activeTab].scrollTop;
    showMobileView(showSidebar ? 'sidebar' : 'office');
    if (showSidebar) tabs[activeTab].focus();
  });
  indicator.addEventListener('click', () => {
    if (mobile.matches && openedId) closeDrawer(false);
    selectTab(0);
    showMobileView('sidebar');
    queue.scrollTop = 0;
    queue.focus({ preventScroll: true });
  });

  function updateOverlay() {
    scenePanel.inert = Boolean(openedId);
    sidebar.inert = Boolean(openedId) && mobile.matches;
    header.inert = sidebar.inert;
    drawer.toggleAttribute('aria-modal', Boolean(openedId) && mobile.matches);
    if (drawer.hasAttribute('aria-modal')) drawer.setAttribute('aria-modal', 'true');
  }

  function closeDrawer(restoreFocus = true) {
    if (!openedId) return;
    const previousId = openedId;
    openedId = undefined;
    overlay.hidden = true;
    updateOverlay();
    drawerBody.replaceChildren();
    drawerActions.replaceChildren();
    if (restoreFocus) {
      const current = [...queue.querySelectorAll('[data-task-open]')].find((button) => button.dataset.taskOpen === previousId);
      const target = returnFocus?.isConnected ? returnFocus : current;
      (target?.getClientRects().length ? target : tabs[activeTab]).focus({ preventScroll: true });
    }
  }

  function openDrawer(task, trigger) {
    if (openedId === task.id) {
      drawerTitle.focus({ preventScroll: true });
      return;
    }
    returnFocus = trigger;
    openedId = task.id;
    openedContent = [];
    actionsKey = '';
    editingFeedback = submittedFeedback = false;
    feedbackDraft = task.artifacts.feedback ?? '';
    submissionMessage = '';
    overlay.hidden = false;
    updateOverlay();
    renderDrawer();
    drawerTitle.focus({ preventScroll: true });
  }

  mobile.addEventListener('change', updateOverlay);
  document.querySelector('#close-review').addEventListener('click', () => closeDrawer());
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) closeDrawer();
  });
  document.addEventListener('keydown', (event) => {
    if (!openedId || document.querySelector('dialog[open]') || event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDrawer();
    } else if (event.key === 'Tab' && mobile.matches) {
      const items = [...drawer.querySelectorAll('button, a[href], textarea, video[controls]')]
        .filter((element) => !element.disabled && element.getClientRects().length);
      const first = items[0];
      const last = items.at(-1);
      if (!drawer.contains(document.activeElement) ||
        (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  });

  function readyToStart(task) {
    return agentList.some((agent) => canAssignTask({ ...task, status: 'queued' }, agent, taskList)) &&
      !(isVideoTask(task) && taskList.some((other) => isVideoTask(other) && other.status === 'in_progress'));
  }

  function busyVideo(task) {
    return taskList.some((child) => child.parentId === task.id && isVideoTask(child) &&
      ['queued', 'in_progress'].includes(child.status));
  }

  function startButton(task) {
    const button = taskButton(task.status === 'failed' ? 'Retry' : 'Start', () => startTask(task.id), 'secondary');
    button.disabled = !readyToStart(task);
    return button;
  }

  function makeVideoButton(task) {
    const button = taskButton('Make video', () => openVideo(task), 'primary');
    button.disabled = busyVideo(task);
    return button;
  }

  function removeButton(task) {
    return taskButton('Remove', () => {
      if (window.confirm(`Remove “${task.title}” from the task list?`)) removeTask(task.id);
    }, 'quiet-button');
  }

  function cancelButton(task) {
    return taskButton('Cancel', () => cancelTask?.(task.id), 'secondary');
  }

  function workingMessageFor(task) {
    if (task.status !== 'in_progress') return '';
    // A task waiting out an automatic Gemini retry says so instead of the
    // generic working message; see src/retry.js.
    if (task.artifacts.retrying) return task.artifacts.retrying;
    if (isVideoTask(task)) return 'Rendering locally…';
    if (isHistoryTask(task)) return 'Checking sources and drafting…';
    const backend = resolveBackend(task)?.id;
    if (backend === 'writing') return 'Writing the draft…';
    if (backend === 'images') return 'Searching and downloading images…';
    if (backend === 'coding') return 'Writing the code…';
    if (backend === 'testing') return 'Writing the test plan…';
    if (backend === 'qa') return 'Reviewing the code…';
    return `${Math.floor(task.progress)}%`;
  }

  function createCard(task) {
    const card = node('li', 'queue-card');
    card.dataset.taskId = task.id;
    const heading = node('div', 'queue-card-heading');
    heading.append(node('strong', '', task.title), taskChip(task));
    card.append(heading, node('p', 'task-meta', taskMetadata(task, agentList)));
    if (task.status === 'in_progress') {
      const label = node('p', 'task-progress', workingMessageFor(task));
      progressLabels.set(task.id, label);
      card.append(label);
    }
    if (task.artifacts.error) card.append(node('p', 'queue-error', task.artifacts.error));
    const actions = node('div', 'queue-card-actions');
    const label = task.artifacts.video ? 'Preview' : task.artifacts.brief ? 'Review brief' :
      task.artifacts.artifact ? 'Review result' : task.status === 'needs_review' ? 'Review task' : 'Details';
    const open = taskButton(label, () => openDrawer(task, open),
      task.status === 'needs_review' ? 'primary' : 'secondary');
    open.dataset.taskOpen = task.id;
    actions.append(open);
    if (task.artifacts.kind === 'history-brief' && task.status === 'done') actions.append(makeVideoButton(task));
    if (task.status === 'queued' || task.status === 'failed') {
      actions.append(startButton(task));
    }
    if (task.status === 'in_progress' || task.status === 'queued') actions.append(cancelButton(task));
    if (canRemoveTask(task, taskList)) actions.append(removeButton(task));
    card.append(actions);
    return card;
  }

  function renderDrawer() {
    if (!openedId) return;
    const task = taskList.find(({ id }) => id === openedId);
    if (!task) return closeDrawer();
    drawerTitle.textContent = task.title;
    drawerMeta.textContent = taskMetadata(task, agentList);
    const workingMessage = workingMessageFor(task);
    const editable = ['needs_review', 'done'].includes(task.status) && !busyVideo(task);
    const others = taskList.filter((item) => item.id !== task.id && item.artifacts.brief)
      .map((item) => item.artifacts.brief);
    const notes = task.artifacts.brief ? originalityNotes(task.artifacts.brief, others) : [];
    const notesKey = notes.map((note) => `${note.warn ? '!' : ''}${note.text}`).join('|');
    const approvals = recentApprovalCount(taskList);
    const contentKey = [task.artifacts.brief, task.artifacts.video, task.artifacts.artifact, task.description,
      task.artifacts.error, workingMessage, editable, notesKey];
    if (contentKey.some((value, index) => value !== openedContent[index])) {
      openedContent = contentKey;
      const content = [];
      if (task.artifacts.error) content.push(node('p', 'task-error', task.artifacts.error));
      if (workingMessage) content.push(node('p', 'task-meta', workingMessage));
      if (task.artifacts.brief) content.push(briefContent(task.artifacts.brief,
        editable && ((changes) => editBrief(task.id, changes)), notes));
      if (task.artifacts.video) content.push(videoContent(task.artifacts.video));
      if (task.artifacts.artifact) content.push(artifactContent(task.artifacts.artifact));
      if (task.description) {
        const prompt = node('details', 'drawer-prompt');
        prompt.open = !task.artifacts.brief && !task.artifacts.video && !task.artifacts.artifact;
        prompt.append(node('summary', '', 'Task prompt'), node('p', 'task-description', task.description));
        content.push(prompt);
      }
      if (task.attachments?.length) content.push(attachmentContent(task.attachments));
      if (!content.length) content.push(node('p', 'task-meta', 'No task details or media yet.'));
      drawerBody.replaceChildren(...content);
    }
    if (submittedFeedback && task.status === 'needs_review') {
      submittedFeedback = false;
      feedbackDraft = '';
    }
    const key = JSON.stringify([task.status, readyToStart(task), busyVideo(task), canRemoveTask(task, taskList),
      editingFeedback, submittedFeedback, submissionMessage, Boolean(task.artifacts.error), Boolean(task.artifacts.brief),
      Boolean(task.artifacts.artifact), task.artifacts.feedback ?? '', approvals]);
    if (key === actionsKey) return;
    actionsKey = key;
    const restoreActionFocus = drawerActions.contains(document.activeElement);
    const actions = node('div', 'drawer-action-row');
    actions.append(taskChip(task));
    if (task.status === 'needs_review') {
      if (!editingFeedback) {
        actions.append(taskButton('Approve', () => void submitReview(task, true), 'primary'));
        actions.append(taskButton('Request changes', () => {
          const revises = task.artifacts.kind === 'history-brief' || Boolean(task.artifacts.artifact);
          if (!revises) return void submitReview(task, false);
          editingFeedback = true;
          renderDrawer();
          drawerActions.querySelector('textarea').focus();
        }, 'secondary'));
      }
    } else if (task.status === 'queued' || task.status === 'failed') {
      actions.append(startButton(task));
    }
    if (task.status === 'in_progress' || task.status === 'queued') actions.append(cancelButton(task));
    if (task.artifacts.kind === 'history-brief' && task.status === 'done') {
      actions.append(makeVideoButton(task));
      if (task.artifacts.workflow !== 'uap' && countShortsImages(task.artifacts.brief.visuals) < targetShortsImages) {
        const more = taskButton('Find more images', () => findMoreImages(task.id), 'secondary');
        more.disabled = busyVideo(task);
        actions.append(more);
      }
    }
    if (canRemoveTask(task, taskList)) actions.append(removeButton(task));
    const elements = [actions];
    if (approvals >= 3) {
      elements.push(node('p', 'task-meta',
        `${approvals} briefs approved in the past 24h — a healthy pace is 1–3 a day for steady, varied uploads.`));
    }
    if (editingFeedback && task.status === 'needs_review') elements.unshift(feedbackForm(task));
    else if ((submittedFeedback || (task.status === 'failed' && feedbackDraft)) && task.status !== 'done') {
      elements.unshift(node('p', 'task-meta', task.status === 'failed'
        ? `Revision failed. Saved feedback: ${feedbackDraft}`
        : 'Feedback saved. The revision will appear here when ready.'));
    }
    if (submissionMessage) {
      const message = node('p', 'task-error', submissionMessage);
      message.setAttribute('role', 'alert');
      elements.unshift(message);
    }
    drawerActions.replaceChildren(...elements);
    if (restoreActionFocus) (drawerActions.querySelector('textarea, button:not(:disabled)') ?? drawerTitle).focus({ preventScroll: true });
  }

  function feedbackForm(task) {
    const form = node('form', 'brief-revision');
    const label = node('label', '', task.artifacts.kind === 'history-brief' || !task.artifacts.artifact
      ? 'What should the researcher change?' : 'What should change in the result?');
    const feedback = node('textarea', '');
    feedback.required = true;
    feedback.maxLength = 1000;
    feedback.value = feedbackDraft;
    feedback.addEventListener('input', () => {
      feedbackDraft = feedback.value;
      feedback.setCustomValidity('');
    });
    label.append(feedback);
    const send = node('button', 'primary', 'Send feedback');
    send.type = 'submit';
    form.append(label, send, taskButton('Cancel', () => {
      editingFeedback = false;
      submissionMessage = '';
      renderDrawer();
    }, 'quiet-button'));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!feedback.value.trim()) {
        feedback.setCustomValidity('Enter revision notes.');
        feedback.reportValidity();
        return;
      }
      void submitReview(task, false, feedback.value);
    });
    return form;
  }

  async function submitReview(task, approved, feedback) {
    if (submitting) return;
    submitting = true;
    submissionMessage = '';
    editingFeedback = false;
    submittedFeedback = Boolean(feedback);
    if (feedback) feedbackDraft = feedback;
    try {
      if (!await reviewTask(task.id, approved, feedback)) throw new Error('The task could not be updated. Try again.');
    } catch (error) {
      if (openedId !== task.id) return;
      editingFeedback = Boolean(feedback);
      submittedFeedback = false;
      submissionMessage = error.message;
      renderDrawer();
    } finally {
      submitting = false;
    }
  }

  return {
    showOffice() {
      if (scrollAreas[activeTab].clientHeight) scrollPositions[activeTab] = scrollAreas[activeTab].scrollTop;
      showMobileView('office');
      if (mobile.matches) mobileSwitch.focus();
    },
    updateTaskProgress(tasks) {
      for (const task of tasks) {
        const label = progressLabels.get(task.id);
        if (label && !isHistoryTask(task) && !isVideoTask(task) && !task.artifacts.artifact) {
          label.textContent = `${Math.floor(task.progress)}%`;
        }
      }
    },
    renderTasks(tasks, agents) {
      taskList = tasks;
      agentList = agents;
      const { groups, active } = groupTasks(tasks);
      taskCount.textContent = `${active} active`;
      taskCount.title = 'Queued, in progress, and needs review';
      indicator.textContent = `${groups.needs_review.length} need review`;
      indicator.dataset.attention = String(groups.needs_review.length > 0);
      const fresh = newlyReviewable(previousStatuses, tasks);
      previousStatuses = new Map(tasks.map((task) => [task.id, task.status]));
      if (fresh.length) {
        toast.textContent = fresh.length === 1 ? `Ready for review: ${fresh[0].title}` : `${fresh.length} tasks are ready for review.`;
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => { toast.textContent = ''; }, 5500);
      }
      const previousScroll = queue.scrollTop;
      const focusedCard = document.activeElement?.closest('[data-task-id]');
      const focusedLabel = focusedCard ? document.activeElement.textContent : null;
      progressLabels.clear();
      const sections = queueSections.flatMap(({ status, label }) => {
        const list = groups[status];
        if (status === 'done') {
          if (!list.length) return [];
          completedTitle.textContent = `${label} · ${list.length}`;
          completedList.replaceChildren(...list.map(createCard));
          return [completed];
        }
        if (!list.length && status !== 'needs_review') return [];
        const section = node('section', `queue-section queue-section-${status}`);
        const heading = node('h3', 'queue-heading', `${label} · ${list.length}`);
        section.append(heading);
        if (!list.length) section.append(node('p', 'queue-empty', 'No tasks need review.'));
        else {
          const cards = node('ul', 'task-list');
          cards.append(...list.map(createCard));
          section.append(cards);
        }
        return [section];
      });
      queue.replaceChildren(...sections);
      queue.scrollTop = previousScroll;
      if (focusedCard) {
        const card = [...queue.querySelectorAll('[data-task-id]')].find((item) => item.dataset.taskId === focusedCard.dataset.taskId);
        const replacement = [...(card?.querySelectorAll('button') ?? [])].find((button) => button.textContent === focusedLabel);
        (replacement?.getClientRects().length && !replacement.disabled ? replacement : queue).focus({ preventScroll: true });
      }
      renderDrawer();
    },
  };
}
