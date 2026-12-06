import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer, request as httpRequest } from 'node:http';
import { createGeminiMiddleware } from '../server/gemini.js';

// Mount the real Gemini middleware on a local server and confirm the planner
// route is wired: it is recognized (not 404), gated on an API key, and guarded
// against non-localhost callers — without needing a real Gemini key.

function startServer(middleware) {
  const server = createServer((req, res) => middleware(req, res, () => {
    res.writeHead(404); res.end();
  }));
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

test('planner route requires a configured API key', async (t) => {
  const middleware = createGeminiMiddleware('');
  const { server, port } = await startServer(middleware);
  const base = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`${base}/api/gemini/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ prompt: 'review my code' }),
  });
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.ok(body.error.includes('API key'));
});

test('planner route rejects non-localhost callers', async (t) => {
  const middleware = createGeminiMiddleware('a-test-key-value');
  const { server, port } = await startServer(middleware);
  t.after(() => new Promise((resolve) => server.close(resolve)));

  // Send a Host header that is not localhost; the middleware must refuse.
  const body = JSON.stringify({ prompt: 'review my code' });
  const response = await new Promise((resolve, reject) => {
    const req = httpRequest({
      host: '127.0.0.1', port, path: '/api/gemini/plan', method: 'POST',
      headers: { 'Content-Type': 'application/json', Host: 'evil.example.com',
        'Content-Length': Buffer.byteLength(body) },
    }, resolve);
    req.on('error', reject);
    req.end(body);
  });
  assert.equal(response.statusCode, 403);
});

test('settings route reports whether a key is configured', async (t) => {
  const middleware = createGeminiMiddleware('a-test-key-value');
  const { server, port } = await startServer(middleware);
  const base = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`${base}/api/gemini/settings`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.configured, true);
});
