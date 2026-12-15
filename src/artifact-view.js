// Review-drawer previews for server-backend artifacts: written pieces, found
// images, code files, test plans, and QA reviews. Every artifact renders as
// safe DOM nodes (never innerHTML) and links to its saved output file.

import { node, taskButton } from './ui-elements.js';
import { buildPreviewPage, describeSource, inputPrompts, runtimeFor } from './code-kind.js';

function fileUrl(file) {
  return file?.id ? `/api/backends/file/${encodeURIComponent(file.id)}` : '';
}

function copyButton(text, label = 'Copy') {
  const button = taskButton(label, async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = 'Copied';
    } catch {
      // Clipboard API is unavailable on some origins; use a selection fallback.
      const area = node('textarea', '');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      let copied = false;
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      area.remove();
      button.textContent = copied ? 'Copied' : 'Copy unavailable';
    }
    window.setTimeout(() => { button.textContent = label; }, 1800);
  }, 'secondary');
  return button;
}

function downloadLink(file, label = 'Download') {
  const url = fileUrl(file);
  if (!url) return null;
  const link = node('a', 'artifact-download', label);
  link.href = url;
  link.download = file.name || 'download';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

// A minimal Markdown renderer producing DOM nodes: headings, list items,
// paragraphs, and **bold** / _italic_ / `code` spans. Line breaks stay visible.
function inlineNodes(text, parent) {
  const pattern = /(\*\*[^*]+\*\*|_[^_]+_|`[^`]+`|\*[^*\n]+\*)/g;
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > cursor) parent.append(text.slice(cursor, match.index));
    const token = match[0];
    if (token.startsWith('**')) parent.append(node('strong', '', token.slice(2, -2)));
    else if (token.startsWith('`')) parent.append(node('code', '', token.slice(1, -1)));
    else parent.append(node('em', '', token.slice(1, -1)));
    cursor = match.index + token.length;
  }
  if (cursor < text.length) parent.append(text.slice(cursor));
  return parent;
}

export function markdownNodes(markdown) {
  const wrapper = node('div', 'artifact-markdown');
  const lines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  let list = null;
  let paragraph = [];
  let codeBlock = false;
  let code = [];
  const flushParagraph = () => {
    if (!paragraph.length) return;
    const p = node('p', '');
    inlineNodes(paragraph.join('\n'), p);
    wrapper.append(p);
    paragraph = [];
  };
  const closeList = () => { if (list) { wrapper.append(list); list = null; } };
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flushParagraph(); closeList();
      if (codeBlock) {
        const pre = node('pre', 'artifact-code');
        pre.append(node('code', '', code.join('\n')));
        wrapper.append(pre);
        code = []; codeBlock = false;
      } else codeBlock = true;
      continue;
    }
    if (codeBlock) { code.push(line); continue; }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph(); closeList();
      wrapper.append(inlineNodes(heading[2], node(`h${heading[1].length + 1}`)));
      continue;
    }
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      flushParagraph();
      if (!list || (numbered && list.tagName !== 'OL') || (!numbered && list.tagName !== 'UL')) {
        closeList();
        list = node(numbered ? 'ol' : 'ul', '');
      }
      list.append(inlineNodes((bullet ?? numbered)[1], node('li', '')));
      continue;
    }
    if (!line.trim()) { flushParagraph(); closeList(); continue; }
    paragraph.push(line);
  }
  flushParagraph(); closeList();
  if (codeBlock && code.length) {
    const pre = node('pre', 'artifact-code');
    pre.append(node('code', '', code.join('\n')));
    wrapper.append(pre);
  }
  return wrapper;
}

const writingLabels = {
  letter: 'Letter', email: 'Email', story: 'Story', article: 'Article', essay: 'Essay',
  poem: 'Poem', speech: 'Speech', script: 'Script', document: 'Document',
};

// Expandable source panel that fetches the full stored file on demand (task
// artifacts keep only a bounded preview in browser storage).
function sourceViewer(label, url, fallbackText) {
  const details = node('details', 'drawer-prompt artifact-source');
  const summary = node('summary', '', label);
  details.append(summary);
  const body = node('div', '');
  details.append(body);
  let loaded = false;
  details.addEventListener('toggle', async () => {
    if (!details.open || loaded) return;
    loaded = true;
    status.textContent = 'Loading full source…';
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Could not load the file.');
      const text = await response.text();
      const pre = node('pre', 'artifact-code');
      pre.append(node('code', '', text));
      body.replaceChildren(pre);
    } catch (error) {
      if (fallbackText) {
        const pre = node('pre', 'artifact-code');
        pre.append(node('code', '', fallbackText));
        body.replaceChildren(pre);
      } else {
        body.replaceChildren(node('p', 'task-error', error.message || 'Could not load the file.'));
      }
    }
  });
  const status = node('p', 'task-meta', '');
  body.append(status);
  return details;
}

function writingContent(artifact, content) {
  const { doc = {}, file, words = 0, truncated } = artifact;
  content.append(node('h3', '', writingLabels[doc.kind] ?? 'Written piece'));
  if (doc.kind === 'email' && doc.subject) content.append(node('p', '', `Subject: ${doc.subject}`));
  const actions = node('div', 'artifact-actions');
  actions.append(copyButton(doc.markdown ?? '', 'Copy text'));
  const link = downloadLink(file, file ? `Download ${file.name}` : 'Download');
  if (link) actions.append(link);
  if (words) actions.append(node('span', 'task-meta', `${words} words`));
  content.append(actions);
  content.append(writingPreview(doc));
  if (truncated || !file) content.append(node('p', 'task-meta', 'The full text is in the downloaded file.'));
  return content;
}

// Render the structured draft when present (keeps headings/sections clear),
// falling back to the Markdown preview.
function writingPreview(doc) {
  if (doc.sections?.length) {
    const wrapper = node('div', 'history-brief artifact-writing');
    if (doc.title) wrapper.append(node('h3', '', doc.title));
    if (doc.subtitle) wrapper.append(node('p', 'task-meta', doc.subtitle));
    for (const section of doc.sections) {
      if (section.heading) wrapper.append(node('h4', '', section.heading));
      if (section.body) wrapper.append(node('p', '', section.body));
    }
    return wrapper;
  }
  if (doc.kind === 'letter' || doc.kind === 'email' || doc.kind === 'speech') {
    const wrapper = node('div', 'history-brief artifact-writing');
    if (doc.title) wrapper.append(node('h3', '', doc.title));
    if (doc.salutation) wrapper.append(node('p', '', doc.salutation));
    if (doc.body) wrapper.append(node('p', '', doc.body));
    if (doc.signoff) wrapper.append(node('p', '', doc.signoff));
    return wrapper;
  }
  return markdownNodes(doc.markdown ?? (doc.body || ''));
}

function imagesContent(artifact, content) {
  const { images = [], query } = artifact;
  content.append(node('h3', '', `Images${query ? ` · ${query}` : ''}`));
  content.append(node('p', 'task-meta', `${images.length} freely licensed image${images.length === 1 ? '' : 's'} from Wikimedia Commons. Check each credit before publishing.`));
  const grid = node('div', 'artifact-images');
  for (const image of images) {
    const figure = node('figure', 'artifact-image');
    if (image.url) {
      const link = node('a', '');
      link.href = image.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const img = node('img', '');
      img.src = image.url;
      img.alt = image.title;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', () => {
        img.replaceWith(node('p', 'task-meta', 'Preview unavailable — download the file instead.'));
      });
      link.append(img);
      figure.append(link);
    }
    const caption = node('figcaption', '');
    caption.append(node('strong', '', image.title));
    const meta = node('p', 'task-meta', `${image.credit} · ${image.license}`);
    caption.append(meta);
    const actions = node('div', 'artifact-actions');
    const download = downloadLink(image.file, 'Download');
    if (download) actions.append(download);
    if (image.pageUrl) {
      const source = node('a', 'artifact-download', 'Source page');
      source.href = image.pageUrl;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      actions.append(source);
    }
    if (actions.childElementCount) caption.append(actions);
    figure.append(caption);
    grid.append(figure);
  }
  content.append(grid);
  return content;
}

const actionLabels = { created: 'new', updated: 'updated', unchanged: 'unchanged' };

// Explain the most common Run failure: the script asked for input the user did
// not type, so the first input()/readline() hit end-of-file. Returns a hint
// string when the output looks like that, otherwise an empty string.
export function inputHint(source, stdout, stderr) {
  if (!/(?:EOFError|end-of-file when reading a line|EOF when reading a line)/i.test(stderr || '')) return '';
  const trimmed = (stdout || '').trim();
  const lastLine = trimmed ? trimmed.split(/\n/).pop().trim() : '';
  const asked = /[:?]$/.test(lastLine) ? ` for “${lastLine}”` : '';
  const prompts = inputPrompts(source).filter(Boolean);
  const count = prompts.length;
  const list = count ? `: ${prompts.map((prompt) => `“${prompt}”`).join(', ')}` : '';
  const asks = count
    ? ` The script asks for ${count === 1 ? 'input' : `${count} answers`}${list}.`
    : '';
  const example = count <= 1 ? '' : ' (e.g. `1`, `2`, `3` on separate lines for a calculator)';
  return `The script was waiting for input${asked}, but no input was typed, so it stopped at end-of-file.${asks} Fill in the inputs above${example}, one answer per prompt, then press Run again.`;
}

// Full text of a stored code file (the task artifact only carries a bounded
// preview). Falls back to the preview when the file cannot be loaded.
async function fullSource(file, fallback = '') {
  const url = fileUrl(file);
  if (!url) return fallback;
  try {
    const response = await fetch(url);
    if (!response.ok) return fallback;
    return await response.text();
  } catch {
    return fallback;
  }
}

function codeRunner(files, language) {
  const all = files.map((file) => {
    const extension = String(file.name ?? '').split('.').pop()?.toLowerCase() ?? '';
    const fileLanguage = runtimeFor(file.language) || runtimeFor(extension) ||
      (/^(?:css|scss)$/.test(extension) ? 'css' : '');
    if (!fileLanguage) return null;
    return { file, language: fileLanguage, preview: file.preview ?? '', kind: describeSource(fileLanguage, file.preview ?? '') };
  }).filter(Boolean);
  // Stylesheets are not runnable on their own; they ride along with a page.
  const entries = all.filter((entry) => entry.language !== 'css');
  if (!entries.length) return null;
  // A page project (index.html plus scripts/styles) previews in the drawer; a
  // GUI script (tkinter, PyQt, pygame) opens in a window on this computer;
  // everything else runs in the console.
  const page = entries.find((entry) => entry.kind.page);
  const windowed = entries.find((entry) => entry.kind.window);
  const target = page ?? windowed ?? entries[0];
  const mode = page ? 'page' : windowed ? 'window' : 'console';

  const panel = node('details', 'drawer-prompt artifact-runner');
  panel.append(node('summary', '', `Run ${target.file.name}`));
  const form = node('form', 'brief-edit');

  const status = node('p', 'task-meta', '');
  status.setAttribute('role', 'status');
  const runtime = node('p', 'task-meta', '');
  runtime.setAttribute('role', 'status');
  const hint = node('p', 'task-error');
  hint.hidden = true;

  const actions = node('div', 'brief-edit-grid');
  const run = node('button', 'secondary', 'Run');
  run.type = 'submit';
  actions.append(run);

  let collectInput = () => '';
  let inputArea = null;
  let promptFields = [];
  const output = node('pre', 'artifact-code');
  output.hidden = true;
  const code = node('code', '');
  output.append(code);
  const crash = node('pre', 'artifact-code');
  crash.hidden = true;
  const crashCode = node('code', '');
  crash.append(crashCode);

  const preview = node('div', 'artifact-preview');
  preview.hidden = true;

  if (mode === 'console') {
    const prompts = inputPrompts(target.preview);
    if (prompts.length) {
      // One labelled box per input() call, so the script's questions are
      // visible before the first run instead of a single mystery textarea.
      const grid = node('div', 'artifact-inputs');
      for (const [index, prompt] of prompts.entries()) {
        const label = node('label', '', prompt || `Input ${index + 1}`);
        const field = node('input', '');
        field.type = 'text';
        field.autocomplete = 'off';
        label.append(field);
        grid.append(label);
        promptFields.push(field);
      }
      form.append(grid);
      collectInput = () => promptFields.map((field) => field.value).join('\n') + (promptFields.length ? '\n' : '');
    } else {
      const label = node('label', '', 'Input (optional — answers the script’s prompts, one per line)');
      const input = node('textarea', '');
      input.rows = 2;
      input.placeholder = 'Type any input the script reads, one value per line.';
      label.append(input);
      inputArea = input;
      form.append(label);
      collectInput = () => input.value;
    }
  } else if (mode === 'window') {
    form.append(node('p', 'task-meta',
      'This is a desktop app: pressing Run opens it in its own window on the computer running the office.'));
  } else {
    form.append(node('p', 'task-meta',
      'This is a web app: pressing Run starts it in the preview below.'));
  }

  form.append(actions, runtime, status, hint);
  if (mode === 'console') form.append(output, crash);
  else if (mode === 'window') form.append(crash);
  else form.append(preview);

  // When the panel opens, ask the server which interpreter it will use so a
  // missing or placeholder Python shows before the user presses Run.
  let checked = false;
  panel.addEventListener('toggle', async () => {
    if (!panel.open || checked) return;
    checked = true;
    if (target.language !== 'python') return;
    try {
      const response = await fetch('/api/backends/run');
      if (!response.ok) return;
      const info = await response.json();
      runtime.textContent = info.python?.available
        ? `Python ${info.python.version} is set up on this machine.`
        : (info.pythonError || 'Python was not found on this machine.');
      runtime.classList.toggle('task-error', !info.python?.available);
    } catch {
      // The status line is optional; Run still reports the real error.
    }
  });

  async function runPage() {
    // Inline sibling scripts/styles into one page and show it in a sandboxed
    // frame (no same-origin access to the office, so the code stays isolated).
    const pageFiles = await Promise.all(all.filter((entry) => entry.language !== 'python').map(async (entry) => ({
      name: entry.file.name,
      language: entry.language === 'html' ? 'html' : entry.language === 'javascript' ? 'javascript' : 'css',
      source: await fullSource(entry.file.file, entry.preview),
    })));
    const html = buildPreviewPage(pageFiles);
    const frame = node('iframe', 'artifact-frame');
    frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals');
    frame.setAttribute('title', `${target.file.name} preview`);
    frame.srcdoc = html;
    preview.replaceChildren(frame);
    preview.hidden = false;
    status.textContent = 'The app is running in the preview below.';
  }

  async function runWindow() {
    // Launch detached on the serving computer; the server watches for an
    // immediate crash (missing tkinter, syntax error) and reports it.
    const launchFiles = entries.filter((entry) => entry.file.file?.id)
      .map((entry) => ({ id: entry.file.file.id, name: entry.file.name }));
    const response = await fetch('/api/backends/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: target.language,
        files: launchFiles,
        source: target.preview,
      }),
    });
    const result = await response.json();
    if (!response.ok || !result.ok) {
      const detail = result.detail && result.detail !== result.error ? result.detail : '';
      throw Object.assign(new Error(result.error || 'The app could not open a window.'), { detail });
    }
    status.textContent = result.running === false
      ? 'The app ran and closed right away (exit 0).'
      : 'The app is opening in its own window on this computer — check your taskbar for it.';
  }

  async function runConsole() {
    const input = collectInput();
    const response = await fetch('/api/backends/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: target.language,
        input,
        files: target.file.file ? [{ id: target.file.file.id }] : [],
        source: target.preview,
      }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The script could not be run.');
    const parts = [];
    if (result.stdout) parts.push(result.stdout);
    if (result.stderr) parts.push(`stderr:\n${result.stderr}`);
    if (result.timedOut || result.error) parts.push(result.error || 'The script timed out.');
    else if (result.exitCode === 0) parts.push('— finished successfully (exit 0) —');
    else parts.push(`— exited with code ${result.exitCode} —`);
    if (result.truncated) parts.push('… output was truncated.');
    const hintText = inputHint(target.preview, result.stdout, result.stderr);
    if (hintText) {
      hint.textContent = hintText;
      hint.hidden = false;
      const firstEmpty = promptFields.find((field) => !field.value.trim());
      (firstEmpty ?? inputArea)?.focus();
    }
    code.textContent = parts.join('\n').trim();
    output.hidden = false;
    status.textContent = result.ok ? `Ran in ${result.durationMs} ms.` : 'The script reported an error.';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    run.disabled = true;
    status.textContent = mode === 'window' ? 'Opening a window…' : 'Running…';
    hint.hidden = true;
    hint.textContent = '';
    crash.hidden = true;
    crashCode.textContent = '';
    if (mode === 'console') {
      output.hidden = true;
      code.textContent = '';
    }
    if (mode === 'page') preview.hidden = true;
    try {
      if (mode === 'page') await runPage();
      else if (mode === 'window') await runWindow();
      else await runConsole();
    } catch (error) {
      status.textContent = mode === 'window' ? 'The app could not open.' : 'The script reported an error.';
      hint.textContent = error.message;
      hint.hidden = false;
      if (error.detail) {
        crashCode.textContent = error.detail;
        crash.hidden = false;
      }
    } finally {
      run.disabled = false;
    }
  });
  panel.append(form);
  return panel;
}

function codingContent(artifact, content) {
  const { files = [], summary, notes, language, launchCheck, repaired } = artifact;
  content.append(node('h3', '', 'Code'));
  if (summary) content.append(node('p', '', summary));
  if (notes) content.append(node('p', 'task-meta', notes));
  if (launchCheck?.ok) {
    content.append(node('p', 'task-meta', `The window app was started on this computer and ran cleanly${repaired ? ' (after one automatic fix)' : ''}.`));
  } else if (launchCheck?.environment) {
    content.append(node('p', 'task-meta', `The window app was not tested here: ${launchCheck.error}`));
  } else if (launchCheck && !launchCheck.ok) {
    const warning = node('p', 'task-error', `The window app still crashes when started: ${launchCheck.error}`);
    content.append(warning);
  }
  for (const file of files) {
    const header = node('div', 'artifact-actions');
    header.append(node('strong', '', file.name), node('span', 'task-meta',
      `${language && file === files[0] ? `${language} · ` : ''}${file.lines ?? 0} lines · ${actionLabels[file.action] ?? file.action}`));
    const actions = node('div', 'artifact-actions');
    actions.append(copyButton(file.preview ?? '', 'Copy'));
    const link = downloadLink(file.file, 'Download');
    if (link) actions.append(link);
    content.append(header, actions);
    const pre = node('pre', 'artifact-code');
    pre.append(node('code', '', file.preview ?? ''));
    content.append(pre);
    if (file.truncated || file.file) {
      const url = fileUrl(file.file);
      if (url) content.append(sourceViewer('Show full source', url, file.preview ?? ''));
      if (file.truncated) content.append(node('p', 'task-meta', 'The preview is truncated — open the full source or download the file.'));
    }
  }
  const runner = codeRunner(files, language);
  if (runner) content.append(runner);
  return content;
}

function testingContent(artifact, content) {
  const { title, summary, cases = [], content: markdown, file } = artifact;
  content.append(node('h3', '', title || 'Test plan'));
  if (summary) content.append(node('p', '', summary));
  const actions = node('div', 'artifact-actions');
  const link = downloadLink(file, file ? `Download ${file.name}` : 'Download');
  if (link) actions.append(link);
  if (cases.length) actions.append(node('span', 'task-meta', `${cases.length} test case${cases.length === 1 ? '' : 's'}`));
  content.append(actions);
  if (cases.length) {
    const list = node('ol', 'artifact-findings');
    for (const item of cases) {
      const entry = node('li', '');
      entry.append(node('strong', '', item.name));
      if (item.given || item.when || item.then) {
        entry.append(node('p', '', `Given ${item.given || '…'}; when ${item.when || '…'}; then ${item.then || '…'}.`));
      }
      list.append(entry);
    }
    content.append(list);
  }
  if (markdown) {
    const details = node('details', 'drawer-prompt');
    details.append(node('summary', '', 'Full test plan'));
    details.append(markdownNodes(markdown));
    content.append(details);
  }
  return content;
}

function qaContent(artifact, content) {
  const { verdict, summary, findings = [], content: markdown, file } = artifact;
  content.append(node('h3', '', 'QA review'));
  const chip = node('span', 'artifact-verdict', `Verdict: ${verdict}`);
  chip.dataset.verdict = verdict;
  content.append(chip);
  if (summary) content.append(node('p', '', summary));
  const actions = node('div', 'artifact-actions');
  const link = downloadLink(file, file ? `Download ${file.name}` : 'Download');
  if (link) actions.append(link);
  if (findings.length) actions.append(node('span', 'task-meta', `${findings.length} finding${findings.length === 1 ? '' : 's'}`));
  content.append(actions);
  if (findings.length) {
    const list = node('ul', 'artifact-findings');
    for (const finding of findings) {
      const entry = node('li', '');
      const badge = node('span', 'finding-severity', finding.severity);
      badge.dataset.severity = finding.severity;
      entry.append(badge, ' ', node('strong', '', finding.title));
      if (finding.detail) entry.append(node('p', '', finding.detail));
      if (finding.suggestion) entry.append(node('p', 'task-meta', `Suggestion: ${finding.suggestion}`));
      list.append(entry);
    }
    content.append(list);
  }
  if (markdown) {
    const details = node('details', 'drawer-prompt');
    details.append(node('summary', '', 'Full review'));
    details.append(markdownNodes(markdown));
    content.append(details);
  }
  return content;
}

export function artifactLabel(artifact) {
  if (!artifact) return '';
  switch (artifact.kind) {
    case 'writing': return writingLabels[artifact.doc?.kind] ?? 'Writing';
    case 'images': return 'Images';
    case 'coding': return 'Code';
    case 'testing': return 'Test plan';
    case 'qa': return 'QA review';
    default: return 'Result';
  }
}

export function artifactContent(artifact) {
  const content = node('div', 'history-brief artifact');
  if (!artifact || typeof artifact !== 'object') {
    content.append(node('p', 'task-meta', 'No task details or media yet.'));
    return content;
  }
  switch (artifact.kind) {
    case 'writing': return writingContent(artifact, content);
    case 'images': return imagesContent(artifact, content);
    case 'coding': return codingContent(artifact, content);
    case 'testing': return testingContent(artifact, content);
    case 'qa': return qaContent(artifact, content);
    default: {
      content.append(node('h3', '', artifactLabel(artifact)));
      const pre = node('pre', 'artifact-code');
      pre.append(node('code', '', JSON.stringify(artifact, null, 2)));
      content.append(pre);
      return content;
    }
  }
}
