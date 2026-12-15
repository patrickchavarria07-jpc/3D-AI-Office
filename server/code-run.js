// Run a code file produced by a Coding task and report what it prints.
//
// This is an explicit user action (the "Run" button in the review drawer), not
// part of the task pipeline. The file is copied into a throwaway output folder
// with a short wall-clock timeout and a captured output cap so a runaway script
// cannot hang the request or flood the UI. Only plain source languages with a
// local runtime are supported — nothing from the request is passed to a shell.
//
// The interpreter runs on the machine that serves the app (the same computer
// running `npm run dev`), never in the browser. Python is resolved from
// PYTHON_PATH first (set in the shell or in .env.local), then from the usual
// launcher names for the platform: `py` and `python` on Windows, `python3`
// (then `python`) elsewhere. On Windows the runner also looks in the standard
// Python install folders, because a terminal started before Python was
// installed (or an install that skipped "Add python.exe to PATH") leaves the
// old PATH in the running server, and a Store-installed Python is behind a
// WindowsApps alias Node cannot spawn directly.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Standard Windows locations for a python.org or Store-installed interpreter.
// Order: the launcher-free `py` handles both, then per-user and all-users
// python.org installs (newest version first), then the Store package folder.
function windowsPythonCandidates() {
  const programFiles = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean);
  const found = [];
  const push = (path) => { if (path && existsSync(path)) found.push(path); };
  const local = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Programs', 'Python') : '';
  const versions = (dir) => {
    try {
      return readdirSync(dir).filter((name) => /^Python3\d+$/.test(name))
        .sort((first, second) => Number(second.slice(7)) - Number(first.slice(7)));
    } catch {
      return [];
    }
  };
  for (const name of versions(local)) push(join(local, name, 'python.exe'));
  for (const base of programFiles) {
    for (const name of versions(base)) push(join(base, name, 'python.exe'));
  }
  // Microsoft Store Python: a real package executable behind the alias.
  if (process.env.LOCALAPPDATA) {
    const packages = join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps');
    try {
      for (const entry of readdirSync(packages).filter((name) => /^PythonSoftwareFoundation\.Python\.3/.test(name)).sort().reverse()) {
        push(join(packages, entry, 'python.exe'));
      }
    } catch {
      // No Store Python installed.
    }
  }
  return found;
}

// Commands to try, in order, for a language. Reading PYTHON_PATH at call time
// lets .env.local and shell overrides apply after Vite starts.
export function runtimeCandidates(language) {
  if (language === 'python') {
    const candidates = [];
    if (process.env.PYTHON_PATH?.trim()) candidates.push(process.env.PYTHON_PATH.trim());
    if (process.platform === 'win32') {
      candidates.push('py', 'python', 'python3', ...windowsPythonCandidates());
    } else {
      candidates.push('python3', 'python');
    }
    return [...new Set(candidates)];
  }
  if (language === 'javascript') return [process.execPath];
  return [];
}

const missingRuntimeError = {
  python: 'Python was not found on this machine. Install Python 3 from https://www.python.org/downloads/ (tick "Add python.exe to PATH") and reopen the terminal, or set PYTHON_PATH to the full path of python.exe.',
  javascript: 'No JavaScript runtime was found on this machine.',
};

// Windows ships a Microsoft Store "app execution alias" named python.exe and
// python3.exe. Running it prints a store message and exits with code 9009
// instead of executing the script. Treat that output as "this candidate is not
// a real interpreter" so the runner falls through to the next one (or reports
// a clear install hint) instead of showing the stub's message.
export function isStoreStub(stdout, stderr) {
  const text = `${stdout ?? ''}\n${stderr ?? ''}`;
  return /Microsoft Store|App execution aliases|app execution alias/i.test(text) ||
    /Python was not found; run without arguments/i.test(text);
}

export function runtimeFor(language) {
  const [command] = runtimeCandidates(language);
  return command ? { command, args: (file) => [file] } : null;
}

export function canRun(language) {
  return runtimeCandidates(language).length > 0;
}

function spawnOnce(command, file, { dir, input, timeoutMs, maxOutputBytes }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, [file], {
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
      finish({ ok: false, missing: error.code === 'ENOENT', error: error.code === 'ENOENT' ? 'missing' : error.message });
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
    }
    child.stdin.end();
  });
}

export async function runCode({ language, source, input = '', timeoutMs = 8000, maxOutputBytes = 64 * 1024 }) {
  const candidates = runtimeCandidates(language);
  if (!candidates.length) {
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
    let sawStoreStub = false;
    for (const command of candidates) {
      const result = await spawnOnce(command, file, { dir, input, timeoutMs, maxOutputBytes });
      // A launcher that is not installed (ENOENT) falls through to the next
      // candidate instead of failing the run.
      if (result.missing) continue;
      // Windows' Microsoft Store alias prints a store message and exits with
      // 9009 without running the script; skip it like a missing launcher.
      if (language === 'python' && (isStoreStub(result.stdout, result.stderr) ||
        (result.exitCode === 9009 && !result.stdout.trim()))) {
        sawStoreStub = true;
        continue;
      }
      return result;
    }
    if (sawStoreStub && language === 'python') {
      return {
        ok: false,
        error: 'Python is not set up on this PC — Windows only offers the Microsoft Store placeholder. Install Python 3 from https://www.python.org/downloads/ (tick "Add python.exe to PATH"), reopen the terminal, and run again. If Python is installed somewhere custom, set PYTHON_PATH to the full path of python.exe.',
      };
    }
    return { ok: false, error: missingRuntimeError[language] || `No ${language} runtime was found on this machine.` };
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
