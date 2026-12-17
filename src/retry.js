// Automatic retries for Gemini-backed requests.
//
// Tasks reach Gemini through the local server, and the usual failures there
// are transient: rate limits and quota exhaustion (HTTP 429) and upstream
// hiccups (502/503/504). Every task request goes through
// fetchJsonWithRetry, which re-issues the same request up to 20 times with
// exponential backoff before the task is marked failed. Because each run
// starts a fresh cycle, pressing Retry after a failed task gets another
// full round of 20 attempts.

// Total attempts per run: one try plus automatic retries before the task
// fails and the Retry button becomes the way to start another round.
export const maxAttempts = 20;

// Statuses worth retrying: rate limits/quota (429) and transient upstream
// failures. Everything else (400 bad request, 403, 409 missing key, 422)
// is deterministic, so it fails immediately with the server's real message
// instead of burning through the whole retry cycle.
export const retryableStatuses = new Set([429, 502, 503, 504]);

// Exponential backoff capped at 20 seconds: quick enough that a blip
// recovers in seconds, slow enough that a per-minute quota window has time
// to pass before the later attempts fire.
export function backoffMs(attempt) {
  return Math.min(20000, 1000 * 2 ** Math.max(0, attempt - 1));
}

// Jittered wait before the next attempt, so parallel tasks do not retry in
// lockstep against the same rate limit.
export function nextDelayMs(attempt) {
  return Math.round(backoffMs(attempt) * (0.8 + Math.random() * 0.4));
}

// Human-readable note shown on a task while it waits to retry.
export function retryNote({ status, attempt, attempts }) {
  const reason = status === 429 ? 'Gemini is rate limited'
    : status === 0 ? 'The local server is not responding'
      : 'Gemini hit a temporary error';
  return `${reason} — retrying (attempt ${attempt} of ${attempts})…`;
}

function abortReason(signal) {
  return signal?.reason ?? new DOMException('The request was aborted.', 'AbortError');
}

// A backoff wait that rejects as soon as the run is cancelled, so Cancel
// works even while the task is sleeping between attempts.
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortReason(signal)); return; }
    const onAbort = () => { clearTimeout(timer); reject(abortReason(signal)); };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// POST a JSON request and retry transient failures up to `attempts` times.
//
// Returns { status, result, attemptsUsed } once the server answers — the
// caller decides what to do with a non-2xx status, exactly as it did with a
// plain fetch. Only these outcomes leave the loop early:
//   - a 2xx reply, or a status that is not worth retrying;
//   - a reply that is not JSON at all (the local server is not serving the
//     app, e.g. the Vite dev server is down) — never retried;
//   - an abort — never retried.
// A network failure that persists for every attempt throws an Error that
// names the attempt count. `init.body` may be a function: it is re-evaluated
// for each attempt so a retry can pick up state a failed attempt reported
// (research's pending subjects, for example). `onRetry` fires before each
// wait with the upcoming attempt number and the failed reply.
export async function fetchJsonWithRetry(url, init = {}, {
  attempts = maxAttempts,
  onRetry,
  delayMs = nextDelayMs,
} = {}) {
  const signal = init.signal;
  const limit = Math.max(1, attempts);
  let lastNetworkError = null;
  for (let attempt = 1; attempt <= limit; attempt += 1) {
    if (signal?.aborted) throw abortReason(signal);
    let response;
    try {
      const body = typeof init.body === 'function' ? init.body() : init.body;
      response = await fetch(url, { ...init, body });
    } catch (error) {
      if (signal?.aborted) throw abortReason(signal);
      // The server never answered (restart, dropped connection): the one
      // failure type where every attempt is worth making again.
      lastNetworkError = error;
      if (attempt >= limit) break;
      onRetry?.({ attempt: attempt + 1, attempts: limit, status: 0, result: null });
      await sleep(delayMs(attempt), signal);
      continue;
    }
    let result = null;
    try {
      result = await response.json();
    } catch {
      // A reply that is not JSON means the local server itself is wrong
      // (an HTML page from the dev server, say) — retrying cannot help.
      throw new SyntaxError('The local server returned a reply that is not JSON.');
    }
    if (response.ok) return { status: response.status, result, attemptsUsed: attempt };
    if (!retryableStatuses.has(response.status) || attempt >= limit) {
      return { status: response.status, result, attemptsUsed: attempt };
    }
    onRetry?.({ attempt: attempt + 1, attempts: limit, status: response.status, result });
    await sleep(delayMs(attempt), signal);
  }
  throw new Error(
    `The local server did not respond after ${limit} attempts. Check that the office server is still running, then retry.`,
    { cause: lastNetworkError },
  );
}
