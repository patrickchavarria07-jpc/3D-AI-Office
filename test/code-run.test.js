import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canRun, runCode, runtimeCandidates } from '../server/code-run.js';
import { createBackendsMiddleware } from '../server/backends.js';

test('runCode runs Python and JavaScript and returns their output', async () => {
  assert.equal(canRun('python'), true);
  assert.equal(canRun('javascript'), true);
  assert.equal(canRun('cobol'), false);

  const py = await runCode({ language: 'python', source: 'print(6 * 7)\n' });
  assert.equal(py.ok, true);
  assert.equal(py.stdout.trim(), '42');
  assert.equal(py.exitCode, 0);

  const js = await runCode({ language: 'javascript', source: 'console.log(2 + 2);\n' });
  assert.equal(js.ok, true);
  assert.equal(js.stdout.trim(), '4');

  const input = await runCode({ language: 'python', source: 'x = input("> ")\nprint(x.upper())\n', input: 'hello\n' });
  assert.equal(input.ok, true);
  assert.ok(input.stdout.includes('HELLO'), 'the script reads its stdin');
});

test('runtimeCandidates prefers PYTHON_PATH and falls back to platform defaults', () => {
  const previous = process.env.PYTHON_PATH;
  try {
    delete process.env.PYTHON_PATH;
    const defaults = runtimeCandidates('python');
    assert.ok(defaults.includes(process.platform === 'win32' ? 'py' : 'python3'));
    process.env.PYTHON_PATH = ' /opt/py/bin/python3 ';
    assert.equal(runtimeCandidates('python')[0], '/opt/py/bin/python3');
    // JavaScript always runs under the Node binary serving the app.
    assert.deepEqual(runtimeCandidates('javascript'), [process.execPath]);
    assert.deepEqual(runtimeCandidates('cobol'), []);
  } finally {
    if (previous === undefined) delete process.env.PYTHON_PATH;
    else process.env.PYTHON_PATH = previous;
  }
});

test('a PYTHON_PATH that does not exist falls back to the default interpreter', async () => {
  const previous = process.env.PYTHON_PATH;
  try {
    process.env.PYTHON_PATH = '/nonexistent/python-does-not-exist';
    const result = await runCode({ language: 'python', source: 'print("fallback works")\n' });
    assert.equal(result.ok, true);
    assert.equal(result.stdout.trim(), 'fallback works');
  } finally {
    if (previous === undefined) delete process.env.PYTHON_PATH;
    else process.env.PYTHON_PATH = previous;
  }
});

test('runCode reports a non-zero exit and stderr from a broken script', async () => {
  const result = await runCode({ language: 'python', source: 'raise SystemExit("boom")\n' });
  assert.equal(result.ok, false);
  assert.notEqual(result.exitCode, 0);
  assert.ok(result.stderr.includes('boom'));
});

test('runCode stops a script that runs too long', async () => {
  const result = await runCode({ language: 'python', source: 'while True:\n    pass\n', timeoutMs: 700 });
  assert.equal(result.ok, false);
  assert.equal(result.timedOut, true);
  assert.ok(result.error.includes('seconds'));
});

test('runCode rejects unsupported languages and empty source', async () => {
  const unsupported = await runCode({ language: 'ruby', source: 'puts 1' });
  assert.equal(unsupported.ok, false);
  assert.ok(unsupported.error.includes('Supported'));
  const empty = await runCode({ language: 'python', source: '   ' });
  assert.equal(empty.ok, false);
});

test('the run route executes a stored code file and validates its request', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-out-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.py';
  await writeFile(join(root, id), 'print("hello from file")\n');
  const middleware = createBackendsMiddleware(root, { getApiKey: () => '' });
  const server = createServer((req, res) => middleware(req, res, () => {
    res.writeHead(404); res.end();
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`${base}/api/backends/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ language: 'python', files: [{ id }] }),
  });
  // The run route needs no Gemini key; it uses the stored file.
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.stdout.trim(), 'hello from file');

  const unsupported = await fetch(`${base}/api/backends/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ language: 'cobol', source: 'DISPLAY 1' }),
  });
  assert.equal(unsupported.status, 400);

  const missing = await fetch(`${base}/api/backends/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ language: 'python' }),
  });
  assert.equal(missing.status, 400);
});

test('Windows Store Python stubs are detected and reported as not set up', async (t) => {
  const { isStoreStub } = await import('../server/code-run.js');
  assert.equal(isStoreStub('', 'Python was not found; run without arguments to install from the Microsoft Store, or disable this shortcut from Settings > Apps > Advanced app settings > App execution aliases.'), true);
  assert.equal(isStoreStub('', 'Traceback (most recent call last):\nValueError: bad input'), false);

  // Put only stub launchers on PATH so every candidate looks like the
  // Windows Store alias: the runner must surface install guidance, not the
  // stub's raw message.
  const bin = await mkdtemp(join(tmpdir(), 'office-stub-'));
  t.after(() => rm(bin, { recursive: true, force: true }));
  const stub = '#!/bin/sh\necho "Python was not found; run without arguments to install from the Microsoft Store, or disable this shortcut from Settings > Apps > Advanced app settings > App execution aliases." >&2\nexit 9009\n';
  await writeFile(join(bin, 'python3'), stub, { mode: 0o755 });
  await writeFile(join(bin, 'python'), stub, { mode: 0o755 });
  const previousPath = process.env.PATH;
  const previousPython = process.env.PYTHON_PATH;
  t.after(() => {
    process.env.PATH = previousPath;
    if (previousPython === undefined) delete process.env.PYTHON_PATH;
    else process.env.PYTHON_PATH = previousPython;
  });
  process.env.PATH = bin;
  delete process.env.PYTHON_PATH;
  const result = await runCode({ language: 'python', source: 'print("hi")' });
  assert.equal(result.ok, false);
  assert.ok(result.error.includes('Microsoft Store'), 'the message explains the Store placeholder');
  assert.ok(result.error.includes('python.org'), 'the message points at the installer');
});

test('the run check reports whether Python is available and its version', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-out-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const middleware = createBackendsMiddleware(root, { getApiKey: () => '' });
  const server = createServer((req, res) => middleware(req, res, () => {
    res.writeHead(404); res.end();
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`${base}/api/backends/run`);
  assert.equal(response.status, 200);
  const info = await response.json();
  assert.equal(info.python.available, true);
  assert.match(info.python.version, /^3\.\d+\.\d+/);
});

test('the open route launches a window app and reports an immediate crash', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-out-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const crashing = 'bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee.py';
  await writeFile(join(root, crashing), 'raise SystemExit("window toolkit missing")\n');
  const middleware = createBackendsMiddleware(root, { getApiKey: () => '' });
  const server = createServer((req, res) => middleware(req, res, () => {
    res.writeHead(404); res.end();
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const post = (body) => fetch(`${base}/api/backends/open`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify(body),
  });

  // An app that exits non-zero at once is reported as a failure with its message.
  const crashed = await post({ language: 'python', files: [{ id: crashing, name: 'main.py' }] });
  assert.equal(crashed.status, 422);
  const crashBody = await crashed.json();
  assert.equal(crashBody.ok, false);
  assert.match(crashBody.error, /window toolkit missing/);

  // A script that exits cleanly right away counts as launched.
  const clean = await post({ language: 'python', source: 'print("opened and closed")\n' });
  assert.equal(clean.status, 200);
  const cleanBody = await clean.json();
  assert.equal(cleanBody.ok, true);
  assert.equal(cleanBody.running, false);

  const unsupported = await post({ language: 'ruby', source: 'puts 1' });
  assert.equal(unsupported.status, 400);
  const empty = await post({ language: 'python' });
  assert.equal(empty.status, 400);
});
