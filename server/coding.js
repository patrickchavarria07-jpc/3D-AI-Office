// Coding backend: writes, fixes, refactors, or explains code as real files
// with Gemini. Given attached source files or a previous revision, it edits
// them in place (returning complete updated file contents) so the result can
// be downloaded and used. Also serves the Testing and QA backends, which
// produce a test plan or a code review as a document.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { field, geminiError, geminiJSON, describeAttachments } from './gemini-call.js';
import { outputFileName, safeOutputExtension, saveOutput } from './output-files.js';
import { describeSource, environmentProblem, probeWindow } from './code-run.js';

const extensions = {
  javascript: 'js', js: 'js', node: 'js', jsx: 'jsx', typescript: 'ts', ts: 'ts', tsx: 'tsx',
  python: 'py', py: 'py', html: 'html', css: 'css', scss: 'scss', json: 'json', markdown: 'md',
  md: 'md', bash: 'sh', shell: 'sh', sh: 'sh', sql: 'sql', go: 'go', rust: 'rs', rs: 'rs',
  java: 'java', c: 'c', cpp: 'cpp', 'c++': 'cpp', csharp: 'cs', cs: 'cs', php: 'php',
  ruby: 'rb', rb: 'rb', yaml: 'yml', yml: 'yml', xml: 'xml', text: 'txt', txt: 'txt', diff: 'diff',
};

function languageFromName(name) {
  const ext = String(name ?? '').split('.').pop()?.toLowerCase();
  return Object.hasOwn(extensions, ext) ? ext : '';
}

function extensionForPath(name, fallback) {
  const ext = String(name ?? '').split('.').pop()?.toLowerCase();
  if (ext && Object.hasOwn(extensions, ext) && ext !== 'text') return safeOutputExtension(ext);
  return safeOutputExtension(extensions[fallback] ?? fallback ?? 'txt');
}

function explainLanguage(value) {
  const text = field(value, 40).toLowerCase();
  return Object.hasOwn(extensions, text) ? extensions[text] : '';
}

function buildFiles(raw, baseFiles, attachments) {
  // Start from the previous files (or the attached source) so an edit can
  // return complete updated content without losing untouched files.
  const base = new Map();
  for (const file of baseFiles ?? []) {
    if (file?.name && typeof file?.content === 'string') base.set(file.name, file);
  }
  for (const attachment of attachments ?? []) {
    if (attachment?.name && typeof attachment?.text === 'string' && !base.has(attachment.name)) {
      base.set(attachment.name, { name: attachment.name, language: languageFromName(attachment.name), content: attachment.text, action: 'unchanged' });
    }
  }
  const changed = new Map();
  for (const entry of Array.isArray(raw?.files) ? raw.files.slice(0, 12) : []) {
    const name = field(entry?.path ?? entry?.name, 120).replace(/^[/\\]+/, '').replace(/\.\.[/\\]/g, '').trim();
    const content = typeof entry?.content === 'string' ? entry.content.slice(0, 60000) : '';
    if (!name || !content.trim()) continue;
    const action = ['created', 'updated', 'unchanged'].includes(entry?.action) ? entry.action : (base.has(name) ? 'updated' : 'created');
    changed.set(name, { name, content, language: languageFromName(name) || field(entry?.language, 30), action });
  }
  const files = [];
  const seen = new Set();
  for (const [name, file] of base) {
    if (changed.has(name)) {
      files.push(changed.get(name));
      seen.add(name);
    } else {
      files.push({ ...file, action: 'unchanged' });
    }
  }
  for (const [name, file] of changed) {
    if (!seen.has(name)) files.push(file);
  }
  return files;
}

export async function runCoding({
  body, apiKey, endpoint, request, root, signal, draft = geminiJSON,
  mode = 'edit', // 'edit' for coding, 'tests' for testing, 'review' for qa
}) {
  const prompt = field(body.prompt, 4000);
  // A stored task artifact carries only a bounded preview of each file; the
  // full source lives in the output folder. Resolve it so a revision edits
  // the whole file instead of truncating it, and so the model receives the
  // real content as an attachment.
  const previousFiles = [];
  for (const file of Array.isArray(body.previous?.files) ? body.previous.files : []) {
    if (!file?.name) continue;
    let content = typeof file.content === 'string' ? file.content : '';
    const fileId = file.file?.id;
    if (root && fileId && /^[0-9a-f-]{36}\.[a-z0-9]{1,5}$/i.test(fileId)) {
      try {
        const full = await readFile(join(root, fileId), 'utf8');
        if (full) content = full.slice(0, 60000);
      } catch {
        // Fall back to the stored preview when the file is gone.
      }
    }
    if (!content) content = typeof file.preview === 'string' ? file.preview : '';
    if (content) previousFiles.push({ name: file.name, language: file.language, content, action: file.action });
  }
  const priorAttachments = previousFiles.map((file) => ({ name: file.name, text: file.content }));
  const attachments = describeAttachments([...priorAttachments, ...(body.attachments ?? [])], 14000, 52000);
  const hasInput = prompt || previousFiles.length || attachments.length;
  if (!hasInput) return { status: 400, error: 'Describe what the code should do, or attach a source file.' };
  const language = explainLanguage(body.language);
  const feedback = field(body.feedback, 1200);
  const previous = body.previous && typeof body.previous === 'object' ? body.previous : null;

  const codeInstruction = [
    'You are a precise software engineer completing a coding task.',
    'Work only from the request, the attached files, and the previous revision supplied. Never invent APIs you cannot rely on.',
    'When attached files are supplied and the task is to fix, refactor, test, or explain them, keep their existing names and return complete updated file contents for any file you touch.',
    'When the user asks for an app with a user interface, window, screen, GUI, or visual layout, build a real window instead of a text menu:',
    'for Python use tkinter (it ships with Python — do not use PyQt, PySide, pygame, or third-party libraries unless the user asks),',
    'start the app with a guarded call so the file can also be imported without opening the window, and put widgets, entry fields, and buttons in one complete .py file.',
    'Tkinter rules: call geometry managers only with their own options — widget.pack(side=..., fill=..., expand=..., padx=..., pady=...) and widget.grid(row=..., column=..., sticky=..., padx=..., pady=...); edge methods are separate calls (frame.pack_propagate(False), frame.grid_propagate(False), and configure(width=..., height=...) in .pack()/.grid() or inside .configure()); never pass pack_propagate, grid_propagate, or configure to .pack().',
    'For a web app with a UI, return a complete index.html that works when opened on its own (inline CSS and JavaScript unless the user asks for separate files).',
    'For a plain script with no UI request, write the simplest console program that does the job.',
    'Return one JSON object with these keys:',
    'summary (a 1–3 sentence explanation of what you did),',
    'files (an array of { path, language, content, action } where action is "created", "updated", or "unchanged"; content is always the full file),',
    'notes (short usage or follow-up notes, may be empty),',
    'language (primary language, e.g. javascript, python, html).',
    'Do not include any key outside this list.',
  ].join(' ');

  const testsInstruction = [
    'You are a test engineer writing a concrete test plan and test cases for the supplied code or request.',
    'Return one JSON object with these keys:',
    'title (short title),',
    'summary (1–3 sentences),',
    'cases (an array of { name, given, when, then } describing concrete test cases, including edge and error cases),',
    'content (a full Markdown test plan document combining the summary and cases, ready to hand to a developer).',
    'Do not include any key outside this list.',
  ].join(' ');

  const reviewInstruction = [
    'You are a QA reviewer checking code for correctness, bugs, and risk.',
    'Return one JSON object with these keys:',
    'verdict ("pass", "needs work", or "blocked"),',
    'summary (1–3 sentences),',
    'findings (an array of { severity, title, detail, suggestion } where severity is "high", "medium", or "low"),',
    'content (a full Markdown review document combining the verdict, summary, and findings).',
    'Do not include any key outside this list.',
  ].join(' ');

  try {
    if (mode === 'edit') {
      const raw = await draft({
        request, endpoint, apiKey, signal, maxTokens: 6000,
        instruction: codeInstruction,
        input: { request: prompt, language: language || 'auto', attachments, previous, feedback },
      });
      let files = buildFiles(raw, previousFiles, attachments);
      if (!files.length) return { status: 422, error: 'The coding task returned no files. Add more detail to the request and retry.' };
      let summary = field(raw.summary, 1200);
      const notes = field(raw.notes, 1200);
      const primary = language || files[0].language || 'text';
      const previewLimit = 4000;

      // ── Smoke-test window apps before handing them over ────────────────
      // For a UI app (tkinter and friends) start the first generated file on
      // this computer. If it crashes in its own code, send the error back to
      // the model once for a repair and test the result again. A failure that
      // belongs to this machine (missing Tk, no display) is noted instead of
      // treated as a bug in the code.
      let launchCheck = null;
      let repaired = false;
      if (signal?.aborted) return { status: 499, error: 'Cancelled.' };
      // Only desktop-window apps can be smoke-tested here (web pages render
      // in the drawer preview instead).
      const mainFile = () => files.find((file) => describeSource(file.language || file.name.split('.').pop(), file.content).window);
      const firstCheck = mainFile();
      if (firstCheck) {
        let probe = await probeWindow({ source: firstCheck.content });
        if (!probe.ok && !environmentProblem(probe) && !signal?.aborted) {
          repaired = true;
          const fixRaw = await draft({
            request, endpoint, apiKey, signal, maxTokens: 6000,
            instruction: `${codeInstruction} A previous attempt was run and crashed. Fix the code so it starts cleanly. Return the complete corrected file(s).`,
            input: {
              request: prompt, language: primary,
              attachments: [{ name: firstCheck.name, text: firstCheck.content.slice(0, 52000) }],
              error: { message: probe.error, detail: probe.detail ?? '' },
            },
          });
          const fixed = buildFiles(fixRaw, files, []);
          if (fixed.length) {
            files = fixed;
            summary = field(fixRaw.summary, 1200) || summary;
          }
          const secondCheck = mainFile();
          if (secondCheck) probe = await probeWindow({ source: secondCheck.content });
        }
        launchCheck = probe.ok
          ? { ok: true, verified: true }
          : environmentProblem(probe)
            ? { ok: false, environment: true, error: probe.error }
            : { ok: false, error: probe.error, ...(probe.detail ? { detail: probe.detail } : {}) };
      }

      const stored = [];
      for (const file of files) {
        if (root && typeof file.content === 'string') {
          const ext = extensionForPath(file.name, file.language || primary);
          const id = await saveOutput(root, Buffer.from(file.content, 'utf8'), ext);
          file.file = { id, name: outputFileName(file.name.replace(/\.[^.]+$/, ''), ext), size: Buffer.byteLength(file.content, 'utf8') };
        }
        // Keep a bounded preview in the task record; the full content is in
        // the saved output file for editing and download.
        const preview = file.content.slice(0, previewLimit);
        stored.push({
          name: file.name, language: file.language, action: file.action,
          lines: file.content.split('\n').length,
          preview,
          truncated: file.content.length > preview.length,
          ...(file.file ? { file: file.file } : {}),
        });
      }
      return {
        status: 201,
        artifact: {
          kind: 'coding', mode: 'edit', summary, notes, language: primary, files: stored,
          ...(launchCheck ? { launchCheck, ...(repaired ? { repaired: true } : {}) } : {}),
        },
      };
    }
    if (mode === 'tests') {
      const raw = await draft({
        request, endpoint, apiKey, signal, maxTokens: 4000,
        instruction: testsInstruction,
        input: { request: prompt, attachments, previous, feedback },
      });
      const cases = Array.isArray(raw?.cases) ? raw.cases.slice(0, 30).flatMap((item) => {
        const name = field(item?.name, 160);
        if (!name) return [];
        return [{ name, given: field(item?.given, 300), when: field(item?.when, 300), then: field(item?.then, 300) }];
      }) : [];
      let content = typeof raw?.content === 'string' ? raw.content.slice(0, 40000) : '';
      if (!content.trim()) {
        content = [`# ${field(raw?.title, 120) || 'Test plan'}`, '', field(raw?.summary, 1200), '',
          ...cases.map((item) => `- **${item.name}** — Given ${item.given}; when ${item.when}; then ${item.then}.`)].join('\n');
      }
      const title = field(raw?.title, 140) || 'Test plan';
      const file = root ? { id: await saveOutput(root, Buffer.from(content, 'utf8'), 'md'), name: outputFileName(title, 'md'), size: Buffer.byteLength(content, 'utf8') } : null;
      return { status: 201, artifact: { kind: 'testing', title, summary: field(raw?.summary, 1200), cases, content, ...(file ? { file } : {}) } };
    }
    // mode === 'review' (QA)
    const raw = await draft({
      request, endpoint, apiKey, signal, maxTokens: 4000,
      instruction: reviewInstruction,
      input: { request: prompt, attachments, previous, feedback },
    });
    const verdict = ['pass', 'needs work', 'blocked'].includes(raw?.verdict) ? raw.verdict : 'needs work';
    const findings = Array.isArray(raw?.findings) ? raw.findings.slice(0, 30).flatMap((item) => {
      const title = field(item?.title, 160);
      if (!title) return [];
      return [{
        severity: ['high', 'medium', 'low'].includes(item?.severity) ? item.severity : 'medium',
        title, detail: field(item?.detail, 600), suggestion: field(item?.suggestion, 400),
      }];
    }) : [];
    const summary = field(raw?.summary, 1200);
    let content = typeof raw?.content === 'string' ? raw.content.slice(0, 40000) : '';
    if (!content.trim()) {
      content = [`# QA review — ${verdict}`, '', summary, '',
        ...findings.map((item) => `- **[${item.severity}] ${item.title}** — ${item.detail}${item.suggestion ? ` Suggestion: ${item.suggestion}` : ''}`)].join('\n');
    }
    const title = `QA review — ${verdict}`;
    const file = root ? { id: await saveOutput(root, Buffer.from(content, 'utf8'), 'md'), name: outputFileName('QA review', 'md'), size: Buffer.byteLength(content, 'utf8') } : null;
    return { status: 201, artifact: { kind: 'qa', verdict, summary, findings, content, ...(file ? { file } : {}) } };
  } catch (error) {
    if (signal?.aborted) return { status: 499, error: 'Cancelled.' };
    return geminiError(error);
  }
}

export async function runTesting(options) {
  return runCoding({ ...options, mode: 'tests' });
}

export async function runQa(options) {
  return runCoding({ ...options, mode: 'review' });
}
