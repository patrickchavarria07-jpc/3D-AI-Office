// Middleware for the task backends: writing, images, coding, testing, and QA.
//
// Each backend lives behind one route (/api/backends/:backend). The route is
// gated the same way as the Gemini middleware: localhost only, JSON POST, and
// the Gemini API key must be configured (the images backend degrades to a
// literal query without a key). Output files are served from /api/backends/file.

import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { geminiEndpoint, geminiJSON } from './gemini-call.js';
import { runWriting } from './writing.js';
import { runImages } from './images.js';
import { runCoding, runQa, runTesting } from './coding.js';
import { outputContentType } from './output-files.js';
import { canRun, launchCode, readCodeFile, runCode } from './code-run.js';

const prefix = '/api/backends';
const filePrefix = `${prefix}/file/`;
const runPath = `${prefix}/run`;
const openPath = `${prefix}/open`;
const runLanguages = new Set(['python', 'javascript']);
const pythonCheckScript = 'import sys; print(sys.version.split()[0])';
const outputId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[a-z0-9]{1,5}$/i;
const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const localAddress = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const maxBodyBytes = 160 * 1024;

function json(res, status, data) {
  if (!res.destroyed) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodyBytes) { req.resume(); return null; }
    chunks.push(chunk);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const runners = {
  writing: (options) => runWriting(options),
  images: (options) => runImages(options),
  coding: (options) => runCoding(options),
  testing: (options) => runTesting(options),
  qa: (options) => runQa(options),
};

// Resolve an attachment's stored text on the server so backends can work from
// real file contents without a second HTTP round trip.
async function loadAttachmentText(attachment, attachmentsRoot) {
  if (!attachment?.ref || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(attachment.ref)) return '';
  try {
    const path = join(attachmentsRoot, attachment.ref);
    const { size } = await stat(path);
    if (size > 200 * 1024) return '';
    const bytes = await readFile(path);
    // Only inline text-ish files.
    const text = bytes.toString('utf8');
    return /[\x00-\x08\x0e-\x1f]/.test(text.slice(0, 2000)) ? '' : text;
  } catch {
    return '';
  }
}

export function createBackendsMiddleware(root = resolve('.office-media/outputs'), {
  getApiKey = () => '', attachmentsRoot = resolve('.office-media/attachments'),
  request = fetch, endpoint = geminiEndpoint, imagesEndpoint,
} = {}) {
  return async (req, res, next) => {
    const path = req.url?.split('?')[0];
    if (path !== prefix && !path.startsWith(`${prefix}/`)) return next();
    const { host, origin } = req.headers;
    if (!localHost.test(host ?? '') || !localAddress.has(req.socket.remoteAddress) ||
      (req.method === 'POST' && origin !== `http${req.socket.encrypted ? 's' : ''}://${host}`)) {
      return json(res, 403, { error: 'Open the office from localhost to run server tasks.' });
    }
    if (path === openPath && req.method === 'POST') {
      // The user pressed Run on a script with a window: start it detached on
      // this computer so its GUI appears. Console languages still run via
      // POST /api/backends/run; HTML/DOM pages render in the preview frame.
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
        return json(res, 415, { error: 'Expected a JSON request.' });
      }
      let payload;
      try {
        payload = await readJson(req);
      } catch {
        payload = null;
      }
      if (!payload) return json(res, 400, { error: 'Invalid request.' });
      const language = runLanguages.has(payload.language) ? payload.language : '';
      if (!language) return json(res, 400, { error: 'Opening a window is only supported for Python and JavaScript apps.' });
      const requested = Array.isArray(payload.files) ? payload.files.filter((file) => typeof file?.id === 'string').slice(0, 8) : [];
      let source = '';
      const files = [];
      for (const entry of requested) {
        const content = await readCodeFile(root, entry.id);
        if (!content) continue;
        const name = typeof entry.name === 'string' ? entry.name : '';
        if (!source) source = content;
        if (name) files.push({ name: name.split(/[\\/]/).pop(), source: content });
      }
      if (!source && typeof payload.source === 'string') source = payload.source.slice(0, 60000);
      if (!source.trim()) return json(res, 400, { error: 'There is no code to open. Open the task after it finishes, then try again.' });
      const result = await launchCode({ language, source, files });
      return json(res, result.ok ? 200 : 422, { language, ...result });
    }
    if (path === runPath && req.method === 'GET') {
      // Report which local interpreters are available so the Run panel can
      // confirm the setup without executing any task code.
      const python = await runCode({ language: 'python', source: pythonCheckScript, timeoutMs: 5000 });
      const version = python.ok ? python.stdout.trim().split(/\s+/).pop() || '' : '';
      return json(res, 200, {
        python: { available: Boolean(version), version },
        ...(python.error ? { pythonError: python.error } : {}),
      });
    }
    if (path === runPath && req.method === 'POST') {
      // The user pressed Run in the review drawer: execute the code file once
      // with a short timeout and report its output. Nothing is kept.
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
        return json(res, 415, { error: 'Expected a JSON request.' });
      }
      let payload;
      try {
        payload = await readJson(req);
      } catch {
        payload = null;
      }
      if (!payload) return json(res, 400, { error: 'Invalid request.' });
      const language = runLanguages.has(payload.language) ? payload.language : '';
      if (!language) return json(res, 400, { error: 'Running this language is not supported here. Supported: Python and JavaScript.' });
      if (!canRun(language)) return json(res, 400, { error: 'Running this language is not supported here. Supported: Python and JavaScript.' });
      const target = Array.isArray(payload.files) ? payload.files.find((file) => file?.id) : null;
      let source = target ? await readCodeFile(root, target.id) : '';
      if (!source && typeof payload.source === 'string') source = payload.source.slice(0, 60000);
      if (!source.trim()) return json(res, 400, { error: 'There is no code to run. Open the task after it finishes, then try again.' });
      const input = typeof payload.input === 'string' ? payload.input.slice(0, 4000) : '';
      const result = await runCode({ language, source, input });
      if (res.destroyed) return;
      return json(res, 200, { language, ...result });
    }
    if (path.startsWith(filePrefix)) {
      if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, { error: 'Unsupported request method.' });
      const id = decodeURIComponent(path.slice(filePrefix.length));
      if (!outputId.test(id)) return json(res, 404, { error: 'File not found.' });
      try {
        const filePath = join(root, id);
        const { size } = await stat(filePath);
        res.writeHead(200, {
          'Content-Type': outputContentType(id),
          'Content-Length': size,
          'Cache-Control': 'private, max-age=3600',
          'Content-Disposition': `inline; filename="${id}"`,
        });
        if (req.method === 'HEAD') return res.end();
        const stream = createReadStream(filePath);
        stream.on('error', () => res.destroy());
        res.once('close', () => stream.destroy());
        return stream.pipe(res);
      } catch {
        return json(res, 404, { error: 'File not found.' });
      }
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Unsupported request method.' });
    const backend = path.slice(prefix.length + 1);
    if (backend === 'run') return json(res, 405, { error: 'Run expects a POST request.' });
    const runner = runners[backend];
    if (!runner) return json(res, 404, { error: 'Unknown task backend.' });
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
      return json(res, 415, { error: 'Expected a JSON request.' });
    }
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    let body;
    try {
      body = await readJson(req);
    } catch {
      // Treat malformed JSON as an invalid request below.
    }
    if (!body) return json(res, 400, { error: 'Invalid request.' });
    const apiKey = getApiKey();
    if (backend !== 'images' && !apiKey) {
      return json(res, 409, { error: 'Add your API key in Gemini settings first.' });
    }
    // Inline attachment text so coding and writing can work from real files.
    if (Array.isArray(body.attachments)) {
      body.attachments = await Promise.all(body.attachments.slice(0, 6).map(async (item) => {
        const text = await loadAttachmentText(item, attachmentsRoot);
        return {
          name: typeof item?.name === 'string' ? item.name.slice(0, 160) : 'attachment',
          ...(text ? { text } : {}),
        };
      }));
    }
    await mkdir(root, { recursive: true }).catch(() => {});
    const draft = (options) => geminiJSON({ endpoint, ...options, apiKey });
    try {
      const { status, ...result } = await runner({
        body, apiKey, endpoint: endpoint, request,
        root, signal: controller.signal, draft,
        ...(imagesEndpoint ? { searchEndpoint: imagesEndpoint } : {}),
      });
      if (controller.signal.aborted) return;
      return json(res, status, result);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error?.code === 'ENOENT' || error?.code === 'EACCES') {
        return json(res, 500, { error: 'The local output folder could not be written.' });
      }
      return json(res, 502, { error: 'The task backend could not finish. Check your connection and retry.' });
    }
  };
}
