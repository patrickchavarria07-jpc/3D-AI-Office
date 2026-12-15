import { backgroundFor, personalityFor, studioLore } from '../src/personalities.js';
import { roles } from '../src/state.js';
import { runHistoryResearch } from './history-research.js';
import { runUapResearch } from './uap-research.js';
import { runPlanner } from './planner.js';

const model = 'gemini-3.5-flash-lite';
const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const localAddress = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const settingsPath = '/api/gemini/settings';
const chatPath = '/api/gemini/chat';
const researchPath = '/api/gemini/history-research';
const uapPath = '/api/gemini/uap-research';
const planPath = '/api/gemini/plan';
// Allow one new message and eight history turns even with JSON-escaped text.
const maxBodyBytes = 128 * 1024;

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function asString(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function createGeminiMiddleware(initialKey = '', request = fetch) {
  let apiKey = initialKey.trim();
  let pending = false;

  const middleware = async (req, res, next) => {
    const path = req.url?.split('?')[0];
    if (![settingsPath, chatPath, researchPath, uapPath, planPath].includes(path)) return next();
    const { host, origin } = req.headers;
    if (!localHost.test(host ?? '') || !localAddress.has(req.socket.remoteAddress) ||
      (req.method !== 'GET' && origin !== `http${req.socket.encrypted ? 's' : ''}://${host}`)) {
      return send(res, 403, { error: 'Open the office from localhost to use Gemini.' });
    }

    if (path === settingsPath && req.method === 'GET') {
      return send(res, 200, { configured: Boolean(apiKey), model });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Unsupported request method.' });
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
      return send(res, 415, { error: 'Expected a JSON request.' });
    }

    let body;
    try {
      body = await readBody(req);
    } catch {
      // Report malformed JSON without exposing the request body.
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return send(res, 400, { error: 'Invalid request.' });
    }

    if (path === settingsPath) {
      if (body.clear === true) {
        apiKey = '';
      } else {
        const entered = asString(body.key, 257);
        if (!/^[A-Za-z0-9_.-]{10,256}$/.test(entered)) {
          return send(res, 400, { error: 'Enter a valid API key from Google AI Studio.' });
        }
        apiKey = entered;
      }
      return send(res, 200, { configured: Boolean(apiKey), model });
    }

    if (!apiKey) return send(res, 409, { error: 'Add your API key in Gemini settings first.' });
    if (path === researchPath || path === uapPath) {
      const controller = new AbortController();
      res.once('close', () => controller.abort());
      try {
        const researchRequest = (url, options) => request(url, {
          ...options, signal: AbortSignal.any([controller.signal, options.signal]),
        });
        const runResearch = path === uapPath ? runUapResearch : runHistoryResearch;
        const { status, ...result } = await runResearch({ body, apiKey, endpoint, request: researchRequest });
        if (result.error === 'Cancelled.') return;
        if (!controller.signal.aborted) return send(res, status, result);
      } catch {
        if (!controller.signal.aborted) return send(res, 502, { error: 'Research could not finish. Check your connection and retry.' });
      }
      return;
    }
    if (path === planPath) {
      const controller = new AbortController();
      res.once('close', () => controller.abort());
      try {
        const planRequest = (url, options) => request(url, {
          ...options, signal: AbortSignal.any([controller.signal, options.signal]),
        });
        const { status, ...result } = await runPlanner({ body, apiKey, endpoint, request: planRequest });
        if (!controller.signal.aborted) return send(res, status, result);
      } catch {
        if (!controller.signal.aborted) return send(res, 502, { error: 'The planner could not finish. Check your connection and retry.' });
      }
      return;
    }
    if (pending) return send(res, 429, { error: 'A reply is in progress. Try again in a moment.' });
    const message = asString(body.message, 1800);
    const name = asString(body.agent?.name, 32);
    const role = body.agent?.role;
    if (!message || !name || typeof role !== 'string' || !Object.hasOwn(roles, role)) {
      return send(res, 400, { error: 'Select an agent and enter a message.' });
    }
    const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
    const contents = history.flatMap((turn) => {
      const text = asString(turn?.text, 1800);
      return text && ['user', 'model'].includes(turn.role) ? [{ role: turn.role, parts: [{ text }] }] : [];
    });
    contents.push({ role: 'user', parts: [{ text: message }] });
    const personality = personalityFor(body.agent);
    const instruction = [
      'You are a fictional robot at AI Studio. Respond directly to the visitor in one to three short sentences.',
      `Your character name is ${JSON.stringify(name)} and your office role is ${role}.`,
      studioLore,
      backgroundFor(body.agent),
      `Your speaking style is: ${personality.voice}`,
      'Stay in character. Office activities are simulated. Never claim you performed real tasks or changed the office.',
    ].join(' ');

    pending = true;
    try {
      const response = await request(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instruction }] },
          contents,
          generationConfig: { maxOutputTokens: 400, thinkingConfig: { thinkingLevel: 'MINIMAL' } },
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        const error = response.status === 429 ? 'Gemini is rate limited or out of quota. Try again later.' :
          [400, 401, 403].includes(response.status) ? 'Gemini rejected this request. Check your API key and model access.' :
            'Gemini is temporarily unavailable. Try again later.';
        return send(res, response.status === 429 ? 429 : 502, { error });
      }
      const result = await response.json();
      const text = result.candidates?.[0]?.content?.parts
        ?.filter((part) => !part.thought && typeof part.text === 'string')
        .map((part) => part.text).join('').trim();
      if (!text) return send(res, 502, { error: 'Gemini returned no reply. Try rephrasing your message.' });
      return send(res, 200, { text });
    } catch {
      return send(res, 502, { error: 'Could not reach Gemini. Check your connection and try again.' });
    } finally {
      pending = false;
    }
  };
  middleware.getApiKey = () => apiKey;
  return middleware;
}
