import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBackendsMiddleware } from '../server/backends.js';
import { runWriting } from '../server/writing.js';
import { runImages } from '../server/images.js';
import { runCoding, runQa, runTesting } from '../server/coding.js';

function fakeResponse(payload, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => payload };
}

// A mock Gemini call that returns the supplied draft object as JSON.
function draftReturning(draft) {
  return async () => draft;
}

test('writing returns a structured document and saves an output file', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-out-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = await runWriting({
    body: { prompt: 'Write a warm letter to the team', kind: 'letter', tone: 'warm', length: 'short' },
    apiKey: 'key', root, signal: new AbortController().signal,
    draft: draftReturning({
      title: 'Welcome home', salutation: 'Dear team,', body: 'We did it. Thank you all.',
      signoff: 'With gratitude, Max',
    }),
  });
  assert.equal(result.status, 201);
  assert.equal(result.artifact.kind, 'writing');
  assert.equal(result.artifact.doc.kind, 'letter');
  assert.equal(result.artifact.file.name, 'Welcome home.txt');
  const saved = await readFile(join(root, result.artifact.file.id), 'utf8');
  assert.ok(saved.includes('Dear team,'));
  assert.ok(saved.includes('With gratitude, Max'));
  assert.ok(result.artifact.words > 0);
});

test('writing defaults an unknown kind to document and rejects empty drafts', async () => {
  const result = await runWriting({
    body: { prompt: 'Write about the launch', kind: 'nonsense' },
    apiKey: 'key', signal: new AbortController().signal,
    draft: draftReturning({ title: 'Plan', body: 'A full launch document with several useful paragraphs of detail.' }),
  });
  assert.equal(result.status, 201);
  assert.equal(result.artifact.doc.kind, 'document');
  const empty = await runWriting({
    body: { prompt: 'Write something' }, apiKey: 'key', signal: new AbortController().signal,
    draft: draftReturning({}),
  });
  assert.equal(empty.status, 422);
});

test('writing requires a prompt', async () => {
  const result = await runWriting({ body: { prompt: '   ' }, apiKey: 'key', signal: new AbortController().signal });
  assert.equal(result.status, 400);
});

test('coding returns complete files with previews and download records', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-out-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = await runCoding({
    body: { prompt: 'Write a tiny add function' },
    apiKey: 'key', root, signal: new AbortController().signal,
    draft: draftReturning({
      summary: 'Added add().',
      language: 'javascript',
      files: [{ path: 'add.js', language: 'javascript', content: 'export const add = (a, b) => a + b;\n', action: 'created' }],
    }),
  });
  assert.equal(result.status, 201);
  assert.equal(result.artifact.kind, 'coding');
  assert.equal(result.artifact.files[0].name, 'add.js');
  assert.ok(result.artifact.files[0].preview.includes('add'));
  assert.ok(result.artifact.files[0].file.id.endsWith('.js'));
  const saved = await readFile(join(root, result.artifact.files[0].file.id), 'utf8');
  assert.ok(saved.includes('export const add'));
});

test('coding keeps attached source files that were not returned in the edit', async () => {
  const result = await runCoding({
    body: {
      prompt: 'Fix the bug in app.js',
      attachments: [{ name: 'app.js', text: 'const x = 1;\nthrow new Error("bug");\n' }],
    },
    apiKey: 'key', signal: new AbortController().signal,
    draft: draftReturning({
      summary: 'Updated app.js.',
      files: [{ path: 'app.js', content: 'const x = 1;\nconsole.log(x);\n', action: 'updated' }],
    }),
  });
  assert.equal(result.status, 201);
  const names = result.artifact.files.map((file) => file.name);
  assert.ok(names.includes('app.js'));
  assert.equal(result.artifact.files.find((file) => file.name === 'app.js').action, 'updated');
});

test('testing and QA produce documents with cases and findings', async () => {
  const tests = await runTesting({
    body: { prompt: 'Test the parser' },
    apiKey: 'key', signal: new AbortController().signal,
    draft: draftReturning({
      title: 'Parser tests', summary: 'Covers empty and malformed input.',
      cases: [{ name: 'empty input', given: 'no tokens', when: 'parse()', then: 'returns []' }],
      content: '# Parser tests\n\n- empty input',
    }),
  });
  assert.equal(tests.status, 201);
  assert.equal(tests.artifact.kind, 'testing');
  assert.equal(tests.artifact.cases.length, 1);
  assert.equal(tests.artifact.cases[0].name, 'empty input');

  const qa = await runQa({
    body: { prompt: 'Review this change' },
    apiKey: 'key', signal: new AbortController().signal,
    draft: draftReturning({
      verdict: 'needs work', summary: 'One edge case is missed.',
      findings: [{ severity: 'high', title: 'Null input crashes', detail: 'parse(null) throws', suggestion: 'guard null' }],
      content: '# Review\n\n- null input',
    }),
  });
  assert.equal(qa.status, 201);
  assert.equal(qa.artifact.kind, 'qa');
  assert.equal(qa.artifact.verdict, 'needs work');
  assert.equal(qa.artifact.findings[0].severity, 'high');
});

test('images searches Commons, downloads licensed files, and filters unsupported licenses', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-out-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  let requested = '';
  const request = async (url, init) => {
    const href = String(url);
    if (href.includes('commons.wikimedia.org/w/api.php')) {
      requested = new URL(href).searchParams.get('gsrsearch');
      return {
        ok: true, headers: new Headers(),
        json: async () => ({
          query: {
            pages: [
              {
                title: 'File:Good.jpg', imageinfo: [{
                  mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Good.jpg',
                  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1/Good.jpg/1024px-Good.jpg',
                  extmetadata: {
                    LicenseShortName: { value: 'CC BY 4.0' }, Artist: { value: 'Jane Doe' },
                    ImageDescription: { value: 'A lighthouse at dusk' },
                  },
                }],
              },
              {
                title: 'File:Restricted.jpg', imageinfo: [{
                  mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Restricted.jpg',
                  thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2/Restricted.jpg/1024px-Restricted.jpg',
                  extmetadata: { LicenseShortName: { value: 'All rights reserved' }, Artist: { value: 'Corp' } },
                }],
              },
            ],
          },
        }),
      };
    }
    if (href.startsWith('https://upload.wikimedia.org/')) {
      const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      return { ok: true, status: 200, headers: new Headers({ 'content-type': 'image/jpeg', 'content-length': String(bytes.length) }), body: new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } }) };
    }
    throw new Error(`Unexpected URL ${href}`);
  };
  const result = await runImages({
    body: { prompt: 'lighthouses', query: 'lighthouse', count: 3 },
    root, signal: new AbortController().signal, request,
  });
  assert.equal(result.status, 201);
  assert.equal(requested, 'lighthouse filetype:bitmap');
  assert.equal(result.artifact.images.length, 1);
  const [image] = result.artifact.images;
  assert.equal(image.title, 'Good.jpg');
  assert.equal(image.license, 'CC BY 4.0');
  assert.equal(image.credit, 'Jane Doe');
  assert.ok(image.file.id.endsWith('.jpg'));
  assert.equal(image.url, `/api/backends/file/${encodeURIComponent(image.file.id)}`);
  const saved = await readFile(join(root, image.file.id));
  assert.equal(saved.length, 6);
});

test('images reports a clear error when no licensed images are found', async () => {
  const request = async () => ({
    ok: true, headers: new Headers(),
    json: async () => ({ query: { pages: [] } }),
  });
  const result = await runImages({
    body: { prompt: 'an obscure thing', query: 'obscure thing' },
    signal: new AbortController().signal, request,
  });
  assert.equal(result.status, 422);
  assert.ok(result.error.includes('freely licensed'));
});

test('backends middleware gates localhost, API key, and serves output files', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-out-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, '11111111-2222-3333-4444-555555555555.md'), '# Hello');
  const middleware = createBackendsMiddleware(root, { getApiKey: () => '' });
  const server = createServer((req, res) => middleware(req, res, () => {
    res.writeHead(404); res.end();
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  // Writing needs an API key first.
  const noKey = await fetch(`${base}/api/backends/writing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ prompt: 'hello' }),
  });
  assert.equal(noKey.status, 409);
  assert.ok((await noKey.json()).error.includes('API key'));

  // Unknown backend is a 404, not a crash.
  const unknown = await fetch(`${base}/api/backends/ghost`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ prompt: 'hello' }),
  });
  assert.equal(unknown.status, 404);

  // A saved output file is served back.
  const file = await fetch(`${base}/api/backends/file/11111111-2222-3333-4444-555555555555.md`);
  assert.equal(file.status, 200);
  assert.equal(await file.text(), '# Hello');

  // Path traversal outside the output folder is rejected.
  const traversal = await fetch(`${base}/api/backends/file/..%2Fpackage.json`);
  assert.equal(traversal.status, 404);
});

test('backends middleware rejects callers without a matching origin', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-out-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const middleware = createBackendsMiddleware(root, { getApiKey: () => 'a-key' });
  const server = createServer((req, res) => middleware(req, res, () => {
    res.writeHead(404); res.end();
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${port}/api/backends/writing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'hello' }),
  });
  assert.equal(response.status, 403);
});

test('backends middleware inlines attachment text and runs a backend end to end', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-out-'));
  const attachmentsRoot = await mkdtemp(join(tmpdir(), 'office-attach-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  t.after(() => rm(attachmentsRoot, { recursive: true, force: true }));
  const ref = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  await writeFile(join(attachmentsRoot, ref), 'export const value = 41;');
  let captured;
  const request = async (url, options) => {
    const payload = JSON.parse(options.body);
    captured = JSON.parse(payload.contents[0].parts[0].text);
    return fakeResponse({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              summary: 'Bumped value to 42.', files: [{ path: 'value.js', content: 'export const value = 42;', action: 'updated' }],
            }),
          }],
        },
      }],
    });
  };
  const middleware = createBackendsMiddleware(root, {
    getApiKey: () => 'a-key', attachmentsRoot, request,
    endpoint: 'https://example.test/model',
  });
  const server = createServer((req, res) => middleware(req, res, () => {
    res.writeHead(404); res.end();
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`${base}/api/backends/coding`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({
      prompt: 'Bump the value to 42',
      attachments: [{ name: 'value.js', ref }],
    }),
  });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.artifact.kind, 'coding');
  assert.equal(body.artifact.files[0].name, 'value.js');
  assert.equal(captured.attachments[0].name, 'value.js');
  assert.ok(captured.attachments[0].text.includes('value = 41'));
});
