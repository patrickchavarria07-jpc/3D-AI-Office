import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { readLimited, renderShort } from './shorts-render.js';

const prefix = '/api/shorts/';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const maxMusicBytes = 24 * 1024 * 1024;

function json(res, status, data) {
  if (!res.destroyed) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }
}

async function serveVideo(req, res, path) {
  const { size } = await stat(path);
  const range = req.headers.range;
  const headers = {
    'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600',
  };
  let start = 0;
  let end = size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else if (match?.[2]) {
      start = Math.max(0, size - Number(match[2]));
    }
    if (!match || !(match[1] || match[2]) || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  res.writeHead(range ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(path, { start, end });
  stream.on('error', () => res.destroy());
  res.once('close', () => stream.destroy());
  stream.pipe(res);
}

export function createShortsMiddleware(root = resolve('.shorts-media'), getApiKey = () => '') {
  let rendering = false;
  return async (req, res, next) => {
    const path = req.url?.split('?')[0];
    if (!path?.startsWith(prefix)) return next();
    const { host, origin } = req.headers;
    if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host ?? '') ||
      !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) ||
      (req.method === 'POST' && origin !== `http${req.socket.encrypted ? 's' : ''}://${host}`)) {
      return json(res, 403, { error: 'Open the office from localhost to use the video maker.' });
    }
    const action = path.slice(prefix.length);
    if (action.startsWith('video/') && ['GET', 'HEAD'].includes(req.method)) {
      const id = action.slice(6);
      if (!uuid.test(id)) return json(res, 404, { error: 'Video not found.' });
      try {
        await serveVideo(req, res, join(root, `${id}.mp4`));
      } catch {
        return json(res, 404, { error: 'Video not found.' });
      }
      return;
    }
    if (req.method !== 'POST' || !['music', 'render'].includes(action)) {
      return json(res, 404, { error: 'Unknown video maker action.' });
    }
    if (action === 'render' && rendering) return json(res, 429, { error: 'A video is rendering. Retry once it finishes.' });
    const limit = action === 'music' ? maxMusicBytes : 64 * 1024;
    if (Number(req.headers['content-length']) > limit) return json(res, 413, { error: 'The file exceeds the size limit.' });
    const expectedType = action === 'music' ? 'application/octet-stream' : 'application/json';
    if (req.headers['content-type']?.split(';')[0] !== expectedType) return json(res, 415, { error: 'Unexpected request format.' });
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    if (action === 'render') rendering = true;
    try {
      const bytes = await readLimited(req.iterator({ destroyOnReturn: false }), limit);
      await mkdir(root, { recursive: true });
      if (action === 'music') {
        if (!bytes.length) return json(res, 400, { error: 'Choose a background music file.' });
        const musicId = randomUUID();
        await writeFile(join(root, `${musicId}.music`), bytes, { flag: 'wx' });
        return json(res, 201, { musicId });
      }
      const body = JSON.parse(bytes.toString('utf8'));
      if (!body || ![true, false, 'energetic', 'kokoro'].includes(body.narration) ||
        (body.musicId && (typeof body.musicId !== 'string' || !uuid.test(body.musicId)))) {
        return json(res, 400, { error: 'Invalid video settings.' });
      }
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(360000)]);
      const result = await renderShort({ root, body, signal, mediaId: randomUUID(), apiKey: getApiKey() });
      return json(res, 201, result);
    } catch (error) {
      req.resume();
      return json(res, 422, { error: error instanceof SyntaxError ? 'Invalid video settings.' : error.message });
    } finally {
      if (action === 'render') rendering = false;
    }
  };
}
