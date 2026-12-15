// Run a code file produced by a Coding task and report what it prints.
//
// This is an explicit user action (the "Run" button in the review drawer), not
// part of the task pipeline. The file is copied into a throwaway output folder
// with a short wall-clock timeout, no stdin, and a captured output cap so a
// runaway script cannot hang the request or flood the UI. Only plain source
// languages with a local runtime are supported — nothing from the request is
// passed to a shell.

import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const runtimes = {
  python: { command: process.env.PYTHON_PATH || 'python3', args: (file) => [file] },
  javascript: { command: process.execPath, args: (file) => [file] },
};

export function runtimeFor(language) {
  return Object.prototype.hasOwnProperty.call(runtimes, language) ? runtimes[language] : null;
}

export function canRun(language) {
  return Boolean(runtimeFor(language));
}

export async function runCode({ language, source, input = '', timeoutMs = 8000, maxOutputBytes = 64 * 1024 }) {
  const runtime = runtimeFor(language);
  if (!runtime) {
    return { ok: false, error: `Running ${language || 'this language'} is not supported here. Supported: Python and JavaScript.` };
  }
  if (typeof source !== 'string' || !source.trim()) {
    return { ok: false, error: 'There is no code to run.' };
  }
  const dir = await mkdtemp(join(tmpdir(), 'office-run-'));
  const extension = language === 'python' ? 'py' : language === 'javascript' ? 'mjs' : 'txt';
  const file = join(dir, `main.${extension}`);
  await writeFile(file, source);
  try {
    const result = await new Promise((resolve) => {
      const started = Date.now();
      const child = spawn(runtime.command, runtime.args(file), {
        cwd: dir, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
        env: { PATH: process.env.PATH, PYTHONIOENCODING: 'utf-8', HOME: dir },
      });
      let stdout = '';
      let stderr = '';
      let truncated = false;
      const append = (which, chunk) => {
        const text = chunk.toString('utf8');
        if ((stdout.length + stderr.length + text.length) > maxOutputBytes) {
          truncated = true;
          return;
        }
        if (which === 'out') stdout += text; else stderr += text;
      };
      child.stdout.on('data', (chunk) => append('out', chunk));
      child.stderr.on('data', (chunk) => append('err', chunk));
      let settled = false;
      const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        finish({
          ok: false, timedOut: true, stdout, stderr, truncated,
          error: `The script ran longer than ${Math.max(1, Math.round(timeoutMs / 1000))} seconds and was stopped.`,
        });
      }, timeoutMs);
      child.on('error', (error) => {
        clearTimeout(timer);
        finish({ ok: false, error: error.code === 'ENOENT' ? `No ${language} runtime was found on this machine.` : error.message });
      });
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        finish({
          ok: code === 0, exitCode: code, signal: signal ?? null, stdout, stderr, truncated,
          durationMs: Date.now() - started,
          ...(code !== 0 && !stderr ? { error: `The script exited with code ${code}.` } : {}),
        });
      });
      if (typeof input === 'string' && input.length) {
        child.stdin.write(input);
        child.stdin.end();
      } else {
        child.stdin.end();
      }
    });
    return result;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Read the full source of a code file from the output folder when it is not
// already inline (task artifacts carry a bounded preview).
export async function readCodeFile(root, id) {
  if (!root || typeof id !== 'string' || !/^[0-9a-f-]{36}\.[a-z0-9]{1,5}$/i.test(id)) return '';
  try {
    return await readFile(join(root, id), 'utf8');
  } catch {
    return '';
  }
}
