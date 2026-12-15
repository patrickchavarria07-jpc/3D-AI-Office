// Run a code file produced by a Coding task and report what it prints.
//
// This is an explicit user action (the "Run" button in the review drawer), not
// part of the task pipeline. The file is copied into a throwaway output folder
// with a short wall-clock timeout and a captured output cap so a runaway script
// cannot hang the request or flood the UI. Only plain source languages with a
// local runtime are supported — nothing from the request is passed to a shell.
//
// The interpreter runs on the machine that serves the app (the same computer
// running `npm run dev`), never in the browser. GUI scripts (tkinter, PyQt,
// pygame, turtle, and JavaScript apps with a canvas) can also be launched in
// their own window on that same computer via launchCode(). Python is resolved from
// PYTHON_PATH first (set in the shell or in .env.local), then from the usual
// launcher names for the platform: `py` and `python` on Windows, `python3`
// (then `python`) elsewhere. On Windows the runner also looks in the standard
// Python install folders, because a terminal started before Python was
// installed (or an install that skipped "Add python.exe to PATH") leaves the
// old PATH in the running server, and a Store-installed Python is behind a
// WindowsApps alias Node cannot spawn directly.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { describeSource, opensWindow, usesDom } from '../src/code-kind.js';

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


// ── Launching GUI apps ────────────────────────────────────────────────────
// A console run (`Run`) captures stdout for scripts that print. Scripts with
// a window (tkinter, PyQt/PySide, pygame, turtle, kivy) need a real window
// instead. launchCode() runs such a script detached on the computer that
// serves the app (the same computer running `npm run dev`). The process is
// watched for a short grace period: if it exits at once with an error (for
// example a missing toolkit), that error is returned; if it is still alive
// after the grace period, it is assumed to have opened its window.

const launchGraceMs = 2000;

async function writeLaunchFile(language, source) {
  const dir = await mkdtemp(join(tmpdir(), 'office-launch-'));
  const extension = language === 'python' ? 'py' : 'mjs';
  const file = join(dir, `main.${extension}`);
  await writeFile(file, source);
  return { dir, file };
}

// Start a window process and watch it for a short grace period. When
// `killOnGrace` is set the process is stopped once it proves it is running
// (a smoke test), instead of being left open for the user.
function spawnWindow(command, args, cwd, graceMs, { killOnGrace = false } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
        // Window toolkits need the normal environment (on Windows Tk looks up
        // SYSTEMROOT and TEMP), so inherit it instead of a stripped set.
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', HOME: cwd },
      });
    } catch (error) {
      resolve({ ok: false, missing: error.code === 'ENOENT', error: error.message });
      return;
    }
    let stdout = '';
    let stderr = '';
    const cap = 8192;
    const collect = (which) => (chunk) => {
      // Always drain the pipe so the app never blocks on a full buffer, but
      // keep only the first few kilobytes for the error report.
      if (stdout.length + stderr.length >= cap) return;
      const text = chunk.toString('utf8');
      if (which === 'out') stdout += text; else stderr += text;
    };
    child.stdout.on('data', collect('out'));
    child.stderr.on('data', collect('err'));
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      if (killOnGrace) {
        // A smoke test: the app got far enough to stay alive, so its window
        // opened. Stop it instead of leaving it on screen.
        try { child.kill('SIGKILL'); } catch { /* already gone */ }
        finish({ ok: true, running: true, stopped: true, pid: child.pid ?? null });
        return;
      }
      // Still alive after the grace period: the app is running. Let it keep
      // its window and stop holding the server's event loop open.
      child.unref();
      child.stdout.unref?.();
      child.stderr.unref?.();
      finish({ ok: true, running: true, pid: child.pid ?? null });
    }, graceMs);
    child.once('error', (error) => {
      finish({ ok: false, missing: error.code === 'ENOENT', error: error.code === 'ENOENT' ? 'missing' : error.message });
    });
    child.once('close', (code) => {
      if (code === 0) {
        finish({ ok: true, running: false, exitCode: 0, pid: child.pid ?? null });
        return;
      }
      const output = `${stdout}\n${stderr}`.trim();
      const tail = output.split('\n').slice(-8).join('\n');
      finish({
        ok: false, exited: true, exitCode: code, pid: child.pid ?? null,
        storeStub: isStoreStub(stdout, stderr) || (code === 9009 && !stdout.trim()),
        error: tail || `The app exited with code ${code}.`,
        stderr,
      });
    });
  });
}

export { describeSource, opensWindow, usesDom };

async function cleanOldLaunchFolders() {
  const base = tmpdir();
  const entries = await readdir(base, { withFileTypes: true }).catch(() => []);
  const cutoff = Date.now() - 30 * 60 * 1000;
  await Promise.all(entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('office-launch-'))
    .map(async (entry) => {
      const full = join(base, entry.name);
      try {
        const info = await stat(full);
        if (info.mtimeMs < cutoff) await rm(full, { recursive: true, force: true });
      } catch {
        // Another launch already cleaned it up.
      }
    }));
}

// Run a GUI script in its own window on the serving computer. Python window
// apps run under python.exe with the console hidden (windowsHide) so the
// toolkit's window is the only thing that appears; stdout and stderr stay
// readable so an immediate failure (missing tkinter, syntax error) is reported
// instead of failing silently.
export async function launchCode({ language, source, files = [], graceMs = launchGraceMs }) {
  if (!['python', 'javascript'].includes(language)) {
    return { ok: false, error: `Opening a window for ${language || 'this language'} is not supported here. Supported: Python and JavaScript.` };
  }
  if (typeof source !== 'string' || !source.trim()) {
    return { ok: false, error: 'There is no code to open.' };
  }
  const candidates = runtimeCandidates(language);
  if (!candidates.length) {
    return { ok: false, error: missingRuntimeError[language] || `No ${language} runtime was found on this machine.` };
  }
  const extra = (Array.isArray(files) ? files : []).filter((file) =>
    typeof file?.name === 'string' && typeof file?.source === 'string' &&
    !file.name.includes('/') && !file.name.includes('\\') && !file.name.includes('..'));
  const { dir, file } = await writeLaunchFile(language, source);
  // A small project (for example a tkinter app that loads a helper module or
  // an icon next to it) keeps its sibling files in the same temp folder.
  for (const sibling of extra) {
    const target = join(dir, sibling.name);
    if (resolve(target).startsWith(resolve(dir) + sep)) await writeFile(target, sibling.source);
  }
  cleanOldLaunchFolders().catch(() => {});
  let sawStoreStub = false;
  for (const command of candidates) {
    const result = await spawnWindow(command, [file], dir, graceMs);
    if (result.missing) continue;
    if (language === 'python' && result.storeStub) { sawStoreStub = true; continue; }
    if (result.ok) return result;
    if (language === 'python' && result.exited && !sawStoreStub) {
      const detail = launchErrorHint(result.error, result.stderr);
      return { ok: false, exited: true, exitCode: result.exitCode, error: detail.hint, detail: detail.detail };
    }
    return { ok: false, error: result.error };
  }
  if (sawStoreStub) {
    return { ok: false, error: 'Python is not set up on this PC — Windows only offers the Microsoft Store placeholder. Install Python 3 from https://www.python.org/downloads/ (tick "Add python.exe to PATH"), reopen the terminal, and run again.' };
  }
  return { ok: false, error: missingRuntimeError[language] || `No ${language} runtime was found on this machine.` };
}

// Smoke-test a window app: start it, and if it is still alive after the grace
// period its window opened — then stop it. Used by the coding backend to
// check a generated GUI before handing it to the user.
export async function probeWindow({ language = 'python', source, graceMs = 2500 }) {
  if (typeof source !== 'string' || !source.trim()) return { ok: false, error: 'There is no code to test.' };
  const candidates = runtimeCandidates(language);
  if (!candidates.length) {
    return { ok: false, environment: true, error: missingRuntimeError[language] || `No ${language} runtime was found on this machine.` };
  }
  const { dir, file } = await writeLaunchFile(language === 'python' ? 'python' : 'javascript', source);
  let sawStoreStub = false;
  for (const command of candidates) {
    const result = await spawnWindow(command, [file], dir, graceMs, { killOnGrace: true });
    if (result.missing) continue;
    if (language === 'python' && result.storeStub) { sawStoreStub = true; continue; }
    if (result.ok) return { ok: true, launched: true, windowed: true };
    if (language === 'python' && result.exited) {
      const detail = launchErrorHint(result.error, result.stderr);
      return { ok: false, exited: true, exitCode: result.exitCode, error: detail.hint, detail: detail.detail };
    }
    return { ok: false, error: result.error };
  }
  return {
    ok: false, environment: true,
    error: sawStoreStub
      ? 'Python is not set up on this PC — Windows only offers the Microsoft Store placeholder.'
      : missingRuntimeError[language] || `No ${language} runtime was found on this machine.`,
  };
}

// True when a probe failure is about this computer (no toolkit installed, no
// display, no Python) rather than a bug in the generated code. The coding
// backend only asks the model to repair real code failures.
export function environmentProblem(probe) {
  if (!probe || probe.ok) return false;
  if (probe.environment) return true;
  const text = `${probe.error ?? ''}\n${probe.detail ?? ''}`;
  if (/No module named ['"]?_?(?:tkinter|PyQt|PySide|pygame|kivy|wx|customtkinter|PySimpleGUI|PySide2)/i.test(text)) return true;
  if (/no display name|DISPLAY environment variable|couldn't connect to display|could not connect to display/i.test(text)) return true;
  if (/not set up on this PC|was not found on this machine|No .* runtime was found/i.test(text)) return true;
  return false;
}

// Turn a raw Python traceback into an actionable sentence when the window
// toolkit is the thing that is missing, plus the traceback itself so the Run
// panel can show the short explanation and the full detail underneath.
function launchErrorHint(message, stderr = '') {
  const raw = `${stderr ?? ''}`.trim() || `${message ?? ''}`.trim();
  const text = `${message ?? ''}\n${stderr ?? ''}`;
  const detail = raw.split('\n').slice(-12).join('\n');
  if (/No module named ['"]?_?tkinter/i.test(text)) {
    return {
      hint: 'This app needs tkinter, which is missing from this Python install. Re-run the Python installer and tick "tcl/tk and IDLE", or on Linux install python3-tk.',
      detail,
    };
  }
  if (/No module named ['"]?(PyQt|PySide|pygame|kivy|wx|customtkinter|PySimpleGUI)/i.test(text)) {
    return {
      hint: `This app needs a third-party window library (${text.match(/No module named ['"]?([\w.]+)/i)?.[1] ?? 'GUI toolkit'}) that is not installed in this Python. Install it with pip, or ask the bot to rewrite the app with tkinter, which ships with Python.`,
      detail,
    };
  }
  // A Tk error means the toolkit loaded and the app's own code used it wrongly
  // (for example pack(pack_propagate=False)) — point at the offending line.
  const tkMatch = text.match(/_tkinter\.TclError:\s*([^\n]*)/);
  if (tkMatch) {
    const line = text.match(/File "[^"]*main\.py", line (\d+)/g);
    const lastLine = line?.pop()?.match(/line (\d+)/)?.[1] ?? '';
    const messageText = tkMatch[1].trim();
    return {
      hint: `The app crashed while building its window — its tkinter code is wrong${lastLine ? ` (main.py line ${lastLine})` : ''}: ${messageText}. Open "Request changes" on this task, paste this error, and the bot will correct the code.`,
      detail,
    };
  }
  const summary = raw.split('\n').filter(Boolean).pop() ?? `The app exited before it could open a window (code ${message ?? 'unknown'}).`;
  return { hint: `The app stopped before opening its window: ${summary}`, detail };
}

export async function readCodeFile(root, id) {
  if (!root || typeof id !== 'string' || !/^[0-9a-f-]{36}\.[a-z0-9]{1,5}$/i.test(id)) return '';
  try {
    return await readFile(join(root, id), 'utf8');
  } catch {
    return '';
  }
}
