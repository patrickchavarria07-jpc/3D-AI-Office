import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAttachmentsMiddleware } from '../server/attachments.js';
import { createTask, isAttachment } from '../src/tasks.js';

test('isAttachment validates a stored attachment record', () => {
  assert.equal(isAttachment({ id: 'a', name: 'app.js', ref: 'a' }), true);
  assert.equal(isAttachment({ id: 'a', name: 'app.js', ref: 'a', size: 12, type: 'text/plain' }), true);
  assert.equal(isAttachment({ id: 'a', name: 'app.js' }), false);
  assert.equal(isAttachment({ name: 'app.js', ref: 'a' }), false);
  assert.equal(isAttachment(null), false);
});

test('createTask stores attachments and rejects invalid ones', () => {
  const task = createTask({
    type: 'coding', title: 'Review code', description: 'Review the parser',
    attachments: [{ id: 'a', name: 'app.js', ref: 'a', size: 10 }],
  });
  assert.equal(task.attachments.length, 1);
  assert.equal(task.backend, 'coding');
  const bad = createTask({ type: 'coding', title: 'T', description: 'D', attachments: [{ name: 'x' }] });
  assert.deepEqual(bad.attachments, []);
});

test('attachment middleware uploads and serves a file', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-attach-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const middleware = createAttachmentsMiddleware(root);
  const server = createServer((req, res) => middleware(req, res, () => {
    res.writeHead(404); res.end();
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  // Upload a file with the required Origin header.
  const upload = await fetch(`${base}/api/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'parser.js', Origin: base },
    body: Buffer.from('const x = 1;\n'),
  });
  assert.equal(upload.status, 201);
  const attachment = await upload.json();
  assert.equal(attachment.name, 'parser.js');
  assert.equal(attachment.ref, attachment.id);
  assert.ok(attachment.size > 0);

  // Serve it back.
  const serve = await fetch(`${base}/api/attachments/${attachment.ref}`);
  assert.equal(serve.status, 200);
  assert.equal(await serve.text(), 'const x = 1;\n');

  // Unknown ids are rejected.
  const missing = await fetch(`${base}/api/attachments/not-a-uuid`);
  assert.equal(missing.status, 404);
});

test('attachment middleware rejects uploads without a matching origin', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'office-attach-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const middleware = createAttachmentsMiddleware(root);
  const server = createServer((req, res) => middleware(req, res, () => {
    res.writeHead(404); res.end();
  }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${port}/api/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'x.js' },
    body: Buffer.from('data'),
  });
  assert.equal(response.status, 403);
});
