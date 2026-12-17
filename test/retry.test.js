import assert from 'node:assert/strict';
import test from 'node:test';
import { backoffMs, fetchJsonWithRetry, maxAttempts, retryNote, retryableStatuses } from '../src/retry.js';

function reply(status, data) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

function stubFetch(handler) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return handler(calls.length, init);
  };
  return { calls, restore: () => { globalThis.fetch = original; } };
}

test('a successful reply returns without retrying', async (t) => {
  const stub = stubFetch(() => reply(200, { ok: true }));
  t.after(stub.restore);
  const retries = [];
  const result = await fetchJsonWithRetry('/api/backends/coding', {}, {
    delayMs: () => 0,
    onRetry: (info) => retries.push(info),
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.result, { ok: true });
  assert.equal(result.attemptsUsed, 1);
  assert.equal(stub.calls.length, 1);
  assert.equal(retries.length, 0);
});

test('a rate-limited request retries through the whole 20-attempt cycle', async (t) => {
  const stub = stubFetch(() => reply(429, { error: 'Gemini is rate limited or out of quota.' }));
  t.after(stub.restore);
  const retries = [];
  const result = await fetchJsonWithRetry('/api/gemini/history-research', {}, {
    delayMs: () => 0,
    onRetry: (info) => retries.push(info),
  });
  assert.equal(result.status, 429);
  assert.equal(result.attemptsUsed, maxAttempts);
  assert.equal(stub.calls.length, 20);
  // 19 waits, announcing attempts 2 through 20 — then the task fails and
  // the Retry button starts a fresh cycle of 20.
  assert.equal(retries.length, 19);
  assert.deepEqual(retries.map((info) => info.attempt), Array.from({ length: 19 }, (_, i) => i + 2));
  assert.ok(retries.every((info) => info.status === 429));
  assert.match(retries[0].result.error, /rate limited/);
});

test('transient gateway failures retry and then succeed', async (t) => {
  let attempt = 0;
  const stub = stubFetch(() => (++attempt < 3 ? reply(502, { error: 'upstream busy' }) : reply(200, { briefs: [] })));
  t.after(stub.restore);
  const retries = [];
  const result = await fetchJsonWithRetry('/api/gemini/history-research', {}, {
    delayMs: () => 0,
    onRetry: (info) => retries.push(info),
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.result, { briefs: [] });
  assert.equal(result.attemptsUsed, 3);
  assert.equal(stub.calls.length, 3);
  assert.equal(retries.length, 2);
  assert.ok(retries.every((info) => info.status === 502));
});

test('a client error fails on the first attempt with the server message', async (t) => {
  const stub = stubFetch(() => reply(400, { error: 'Invalid request.' }));
  t.after(stub.restore);
  const retries = [];
  const result = await fetchJsonWithRetry('/api/backends/coding', {}, {
    delayMs: () => 0,
    onRetry: (info) => retries.push(info),
  });
  assert.equal(result.status, 400);
  assert.equal(result.result.error, 'Invalid request.');
  assert.equal(stub.calls.length, 1);
  assert.equal(retries.length, 0);
});

test('network failures retry and the final error names the attempt count', async (t) => {
  const stub = stubFetch(() => { throw new TypeError('fetch failed'); });
  t.after(stub.restore);
  const retries = [];
  await assert.rejects(
    () => fetchJsonWithRetry('/api/backends/coding', {}, {
      delayMs: () => 0,
      onRetry: (info) => retries.push(info),
    }),
    (error) => error instanceof Error && /after 20 attempts/.test(error.message),
  );
  assert.equal(stub.calls.length, 20);
  assert.equal(retries.length, 19);
});

test('a non-JSON reply fails immediately without retrying', async (t) => {
  const stub = stubFetch(() => ({
    ok: true,
    status: 200,
    json: async () => { throw new SyntaxError('Unexpected token <'); },
  }));
  t.after(stub.restore);
  await assert.rejects(
    () => fetchJsonWithRetry('/api/backends/coding', {}, { delayMs: () => 0 }),
    (error) => error instanceof SyntaxError && /not JSON/.test(error.message),
  );
  assert.equal(stub.calls.length, 1);
});

test('cancelling during backoff rejects immediately', async (t) => {
  const stub = stubFetch(() => reply(429, { error: 'quota' }));
  t.after(stub.restore);
  const controller = new AbortController();
  await assert.rejects(
    () => fetchJsonWithRetry('/api/backends/coding', { signal: controller.signal }, {
      delayMs: () => 60_000,
      onRetry: () => controller.abort(),
    }),
    (error) => error?.name === 'AbortError',
  );
  assert.equal(stub.calls.length, 1);
});

test('a function body is rebuilt for every attempt', async (t) => {
  let attempt = 0;
  const stub = stubFetch(() => (++attempt <= 2 ? reply(502, { error: 'busy' }) : reply(200, { ok: true })));
  t.after(stub.restore);
  let built = 0;
  const result = await fetchJsonWithRetry('/api/gemini/history-research', {
    body: () => JSON.stringify({ n: (built += 1) }),
  }, { delayMs: () => 0 });
  assert.equal(result.status, 200);
  assert.deepEqual(stub.calls.map(({ init }) => init.body), ['{"n":1}', '{"n":2}', '{"n":3}']);
});

test('a custom attempt limit is honored', async (t) => {
  const stub = stubFetch(() => reply(429, { error: 'quota' }));
  t.after(stub.restore);
  const retries = [];
  const result = await fetchJsonWithRetry('/api/gemini/plan', {}, {
    attempts: 3,
    delayMs: () => 0,
    onRetry: (info) => retries.push(info),
  });
  assert.equal(result.status, 429);
  assert.equal(result.attemptsUsed, 3);
  assert.equal(stub.calls.length, 3);
  assert.equal(retries.length, 2);
});

test('only transient statuses are worth retrying', () => {
  for (const status of [429, 502, 503, 504]) assert.ok(retryableStatuses.has(status));
  for (const status of [400, 401, 403, 409, 422]) assert.ok(!retryableStatuses.has(status));
});

test('backoff grows exponentially and caps at twenty seconds', () => {
  assert.equal(backoffMs(1), 1000);
  assert.equal(backoffMs(2), 2000);
  assert.equal(backoffMs(3), 4000);
  assert.equal(backoffMs(5), 16000);
  assert.equal(backoffMs(6), 20000);
  assert.equal(backoffMs(20), 20000);
});

test('retryNote names the reason and the upcoming attempt', () => {
  assert.match(retryNote({ status: 429, attempt: 3, attempts: 20 }), /rate limited/);
  assert.match(retryNote({ status: 429, attempt: 3, attempts: 20 }), /attempt 3 of 20/);
  assert.match(retryNote({ status: 0, attempt: 2, attempts: 20 }), /not responding/);
  assert.match(retryNote({ status: 502, attempt: 2, attempts: 20 }), /temporary error/);
});
