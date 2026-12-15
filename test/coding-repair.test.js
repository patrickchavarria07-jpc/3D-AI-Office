import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runCoding } from '../server/coding.js';

// The word tkinter in a comment makes the classifier treat the file as a
// window app without importing Tk (which would fail on machines without it).
const BROKEN = '# tkinter calculator\nimport sys\nsys.stderr.write("_tkinter.TclError: bad option -pack_propagate\\n")\nsys.exit(1)\n';
const WORKING = '# tkinter calculator\nimport time\ntime.sleep(5)\n';

test('a crashing window app is sent back for one repair and re-tested', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-out-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const calls = [];
  const draft = async (options) => {
    calls.push(options.input);
    if (calls.length === 1) {
      return {
        summary: 'A calculator with a tkinter window.',
        language: 'python',
        files: [{ path: 'main.py', language: 'python', content: BROKEN, action: 'created' }],
      };
    }
    return {
      summary: 'Fixed the tkinter pack call.',
      language: 'python',
      files: [{ path: 'main.py', language: 'python', content: WORKING, action: 'updated' }],
    };
  };
  const result = await runCoding({
    body: { prompt: 'Make a calculator with a simple UI in Python' },
    apiKey: 'key', root, signal: new AbortController().signal, draft,
  });
  assert.equal(result.status, 201);
  assert.equal(calls.length, 2, 'the model was asked once to repair the crash');
  assert.ok(JSON.stringify(calls[1]).includes('pack_propagate'), 'the repair prompt carries the error');
  assert.equal(result.artifact.repaired, true);
  assert.equal(result.artifact.launchCheck.ok, true);
  assert.ok(result.artifact.files[0].preview.includes('time.sleep'));
  assert.match(result.artifact.summary, /Fixed/);
});

test('a clean window app is tested once and reported as verified', async () => {
  const calls = [];
  const draft = async (options) => {
    calls.push(options);
    return {
      summary: 'A windowed app.',
      language: 'python',
      files: [{ path: 'main.py', language: 'python', content: WORKING, action: 'created' }],
    };
  };
  const result = await runCoding({
    body: { prompt: 'Make a small app with a window' },
    apiKey: 'key', signal: new AbortController().signal, draft,
  });
  assert.equal(result.status, 201);
  assert.equal(calls.length, 1);
  assert.deepEqual(result.artifact.launchCheck, { ok: true, verified: true });
  assert.equal(result.artifact.repaired, undefined);
});

test('a plain console script is not smoke-tested', async () => {
  let calls = 0;
  const draft = async () => {
    calls += 1;
    return {
      summary: 'Prints the sum.',
      language: 'python',
      files: [{ path: 'add.py', language: 'python', content: 'print(1 + 2)\n', action: 'created' }],
    };
  };
  const result = await runCoding({
    body: { prompt: 'Print the sum of 1 and 2' },
    apiKey: 'key', signal: new AbortController().signal, draft,
  });
  assert.equal(calls, 1);
  assert.equal(result.artifact.launchCheck, undefined);
});

test('a machine without tkinter is reported as an environment limit, not a code bug', async (t) => {
  const { environmentProblem, probeWindow } = await import('../server/code-run.js');
  const probe = await probeWindow({ source: 'import tkinter\nimport time\ntime.sleep(5)\n', graceMs: 500 });
  if (!environmentProblem(probe)) {
    t.skip('this machine has tkinter (or no Python window runtime), so the missing-toolkit path does not apply');
    return;
  }
  let calls = 0;
  const draft = async () => {
    calls += 1;
    return {
      summary: 'A windowed app.',
      language: 'python',
      files: [{ path: 'main.py', language: 'python', content: 'import tkinter\nimport time\ntime.sleep(5)\n', action: 'created' }],
    };
  };
  const result = await runCoding({
    body: { prompt: 'Make a calculator with a window UI' },
    apiKey: 'key', signal: new AbortController().signal, draft,
  });
  assert.equal(calls, 1, 'no repair round when this computer lacks the toolkit');
  assert.equal(result.artifact.launchCheck.ok, false);
  assert.equal(result.artifact.launchCheck.environment, true);
  assert.match(result.artifact.launchCheck.error, /tkinter|window/i);
});
