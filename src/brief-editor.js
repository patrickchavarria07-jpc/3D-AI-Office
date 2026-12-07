import { highlightRegion, replayPlan, visualPreview } from './shorts-edits.js';
import { node } from './ui-elements.js';

function numberField(form, label, value, min = 0, max = 100) {
  const wrapper = node('label', '', label);
  const input = node('input', '');
  input.type = 'number';
  input.step = '0.1';
  input.min = min;
  input.max = max;
  input.value = value ?? '';
  wrapper.append(input);
  form.append(wrapper);
  return input;
}

function finish(form, save) {
  const actions = node('div', 'drawer-action-row');
  const submit = node('button', 'secondary', 'Save edit');
  const status = node('p', 'task-meta');
  status.setAttribute('role', 'status');
  actions.append(submit, status);
  form.append(actions);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    status.textContent = save() || 'Saved.';
  });
}

export function documentEditor(visual, beat, save) {
  const form = node('form', 'brief-edit');
  const fields = node('div', 'brief-edit-grid');
  const x = numberField(fields, 'Left %', beat.highlight?.x);
  const y = numberField(fields, 'Top %', beat.highlight?.y);
  const width = numberField(fields, 'Width %', beat.highlight?.width);
  const height = numberField(fields, 'Height %', beat.highlight?.height);
  const values = [x, y, width, height];
  const region = () => highlightRegion({ x: x.valueAsNumber, y: y.valueAsNumber, width: width.valueAsNumber, height: height.valueAsNumber });
  const previewUrl = visualPreview(visual?.preview);
  if (previewUrl) {
    const guide = node('p', 'task-meta', 'Drag a box around the headline or detail, or enter its position below.');
    const preview = node('div', 'brief-media-editor');
    const image = node('img', '');
    image.src = previewUrl;
    image.alt = visual.title;
    image.loading = 'lazy';
    image.draggable = false;
    const box = node('span', 'brief-highlight');
    box.setAttribute('aria-hidden', 'true');
    const paint = () => {
      const selection = region();
      box.hidden = !selection;
      if (selection) Object.assign(box.style, {
        left: `${selection.x}%`, top: `${selection.y}%`, width: `${selection.width}%`, height: `${selection.height}%`,
      });
    };
    const point = (event) => {
      const rect = image.getBoundingClientRect();
      const clamp = (value) => Math.max(0, Math.min(100, value));
      return [clamp((event.clientX - rect.left) * 100 / rect.width), clamp((event.clientY - rect.top) * 100 / rect.height)];
    };
    let origin;
    preview.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      origin = point(event);
      preview.setPointerCapture(event.pointerId);
    });
    preview.addEventListener('pointermove', (event) => {
      if (!origin) return;
      const [endX, endY] = point(event);
      const left = Math.floor(Math.min(origin[0], endX) * 10) / 10;
      const top = Math.floor(Math.min(origin[1], endY) * 10) / 10;
      [left, top, Math.floor(Math.abs(endX - origin[0]) * 10) / 10, Math.floor(Math.abs(endY - origin[1]) * 10) / 10]
        .forEach((value, index) => { values[index].value = value; });
      paint();
    });
    const stop = () => { origin = null; };
    preview.addEventListener('pointerup', stop);
    preview.addEventListener('pointercancel', stop);
    for (const input of values) input.addEventListener('input', paint);
    image.addEventListener('error', () => {
      preview.hidden = true;
      guide.textContent = 'Preview unavailable. Open the source image and enter the position below.';
    });
    preview.append(image, box);
    form.append(guide, preview);
    paint();
  } else {
    form.append(node('p', 'task-meta', 'Use the source image to enter the highlight position as percentages.'));
  }
  form.append(fields);
  const focus = node('input', '');
  focus.type = 'checkbox';
  focus.checked = Boolean(beat.focusDetail);
  const focusLabel = node('label', 'brief-checkbox');
  focusLabel.append(focus, 'Zoom into the selected detail');
  form.append(focusLabel);
  finish(form, () => {
    const highlight = region();
    if (!highlight && values.some((input) => input.value !== '')) return 'Enter a box that stays within the image. Leave all fields empty to clear it.';
    return save({ highlight, focusDetail: Boolean(highlight && focus.checked) }) ? '' :
      'This edit could not be saved while the brief is in use.';
  });
  return form;
}

// Hook, take, and narration fields for the reviewer's own rewrite — the
// authentic editorial edit YouTube's inauthentic-content policy rewards.
export function textEditor(brief, save) {
  const form = node('form', 'brief-edit');
  const hookLabel = node('label', '', 'Hook');
  const hook = node('input', '');
  hook.type = 'text';
  hook.maxLength = 300;
  hook.required = true;
  hook.value = brief.hook ?? '';
  hookLabel.append(hook);
  const takeLabel = node('label', '', 'Editorial take — what people get wrong or why it matters');
  const take = node('input', '');
  take.type = 'text';
  take.maxLength = 300;
  take.value = brief.take ?? '';
  takeLabel.append(take);
  const scriptLabel = node('label', '', 'Narration');
  const script = node('textarea', '');
  script.maxLength = 1300;
  script.required = true;
  script.rows = 8;
  script.value = brief.script ?? '';
  scriptLabel.append(script);
  form.append(hookLabel, takeLabel, scriptLabel);
  finish(form, () => {
    if (!hook.value.trim() || !script.value.trim()) return 'The hook and narration cannot be empty.';
    return save({ hook: hook.value, script: script.value, take: take.value }) ? '' :
      'This edit could not be saved while the brief is in use.';
  });
  return form;
}

export function replayEditor(brief, save) {
  const form = node('form', 'brief-edit');
  const { footage } = brief;
  const replay = brief.replay;
  const fields = node('div', 'brief-edit-grid');
  const time = numberField(fields, 'Freeze at source second', replay?.freezeAt ?? footage.start, footage.start, footage.end - 0.2);
  time.required = true;
  const x = numberField(fields, 'Marker left % (optional)', replay?.marker?.x);
  const y = numberField(fields, 'Marker top % (optional)', replay?.marker?.y);
  const explanation = node('textarea', '');
  explanation.maxLength = 320;
  explanation.required = true;
  explanation.value = replay?.explanation ?? '';
  const notes = node('label', '', 'What the replay explains');
  notes.append(explanation);
  const annotation = node('input', '');
  annotation.maxLength = 70;
  annotation.value = replay?.annotation ?? '';
  const annotationLabel = node('label', '', 'On-screen annotation (optional)');
  annotationLabel.append(annotation);
  if (typeof footage.preview === 'string' && /^https:\/\/d34w7g4gy10iej\.cloudfront\.net\/video\/\d+\/DOD_\d+\/DOD_\d+\.mp4$/i.test(footage.preview)) {
    const preview = node('div', 'brief-media-editor replay-editor');
    const video = node('video', '');
    video.src = footage.preview;
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('aria-label', 'Replay freeze frame');
    const guide = node('p', 'task-meta', 'Choose a freeze time, then click the detail to mark it. You can also enter the coordinates below.');
    video.addEventListener('error', () => {
      preview.hidden = true;
      guide.textContent = 'Preview unavailable. Open the official source video and enter the time and marker coordinates below.';
    });
    const marker = node('span', 'brief-highlight replay-marker');
    marker.setAttribute('aria-hidden', 'true');
    const draw = () => {
      marker.hidden = !Number.isFinite(x.valueAsNumber) || !Number.isFinite(y.valueAsNumber);
      marker.style.left = `${x.valueAsNumber}%`;
      marker.style.top = `${y.valueAsNumber}%`;
    };
    const seek = () => { if (video.readyState && Number.isFinite(time.valueAsNumber)) video.currentTime = time.valueAsNumber; };
    video.addEventListener('loadedmetadata', seek);
    time.addEventListener('input', seek);
    x.addEventListener('input', draw);
    y.addEventListener('input', draw);
    video.addEventListener('click', (event) => {
      const { left, top, width, height } = video.getBoundingClientRect();
      x.value = ((event.clientX - left) * 100 / width).toFixed(1);
      y.value = ((event.clientY - top) * 100 / height).toFixed(1);
      draw();
    });
    form.append(guide, preview);
    preview.append(video, marker);
    draw();
  }
  form.append(fields, notes, annotationLabel);
  finish(form, () => {
    if (Boolean(x.value) !== Boolean(y.value)) return 'Enter both marker coordinates, or clear both fields.';
    const plan = replayPlan({
      freezeAt: time.valueAsNumber, explanation: explanation.value, annotation: annotation.value,
      marker: { x: x.valueAsNumber, y: y.valueAsNumber },
    }, footage);
    if (!plan) return 'Enter a freeze time inside the source excerpt and write an explanation.';
    return save({ replay: plan }) ? '' : 'This edit could not be saved while the brief is in use.';
  });
  return form;
}
