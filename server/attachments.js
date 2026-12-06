// Attachment storage for task inputs.
//
// A task can carry attached files (a source file for coding, a diff or spec
// for testing/QA). Files are uploaded one at a time as a raw body, stored under
// a uuid on the local server, and served back so a backend (and the review
// drawer) can work from real inputs. Attachments live in a project-local
// folder and never enter Git.

import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { resolve, join, extname } from 'node:path';

const prefix = '/api/attachments';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isAttachmentPath = (path) => path === prefix || path.startsWith(`${prefix}/`);
const maxAttachmentBytes = 16 * 1024 * 1024;
const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const localAddress = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

const contentTypes = {
  '.js': 'text/plain; charset=utf-8',
  '.mjs': 'text/plain; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.py': 'text/plain; charset=utf-8',
  '.css': 'text/plain; charset=utf-8',
  '.html': 'text/plain; charset=utf-8',
  '.diff': 'text/plain; charset=utf-8',
  '.patch': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4',
};

function json(res, status, data) {
  if (!res.destroyed) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  }
}

async function readBody(req, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new Error('The file exceeds the size limit.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// Keep only the basename and strip characters that are unsafe in a header.
function safeName(value) {
  const base = String(value ?? '').split(/[\\/]/).pop() ?? '';
  return base.replace(/[\r\n"]/g, ' ').slice(0, 160) || 'attachment';
}

export function createAttachmentsMiddleware(root = resolve('.office-media/attachments')) {
  return async (req, res, next) => {
    const path = req.url?.split('?')[0];
    if (!isAttachmentPath(path)) return next();
    const { host, origin } = req.headers;
    if (!localHost.test(host ?? '') || !localAddress.has(req.socket.remoteAddress) ||
      (req.method === 'POST' && origin !== `http${req.socket.encrypted ? 's' : ''}://${host}`)) {
      return json(res, 403, { error: 'Open the office from localhost to attach files.' });
    }
    const id = path === prefix ? '' : path.slice(prefix.length + 1);
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (!uuid.test(id)) return json(res, 404, { error: 'Attachment not found.' });
      try {
        const { size } = await stat(join(root, id));
        const headers = {
          'Content-Type': contentTypes[extname(id).toLowerCase()] ?? 'application/octet-stream',
          'Content-Length': size,
          'Cache-Control': 'private, max-age=3600',
        };
        res.writeHead(req.method === 'HEAD' ? 200 : 200, headers);
        if (req.method === 'HEAD') return res.end();
        const stream = createReadStream(join(root, id));
        stream.on('error', () => res.destroy());
        res.once('close', () => stream.destroy());
        return stream.pipe(res);
      } catch {
        return json(res, 404, { error: 'Attachment not found.' });
      }
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Unsupported request method.' });
    if (path !== prefix) return json(res, 404, { error: 'Upload to /api/attachments.' });
    if (req.headers['content-type']?.split(';')[0] !== 'application/octet-stream') {
      return json(res, 415, { error: 'Expected a raw file upload.' });
    }
    if (Number(req.headers['content-length']) > maxAttachmentBytes) {
      return json(res, 413, { error: 'The file exceeds the 16 MB limit.' });
    }
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    try {
      const bytes = await readBody(req, maxAttachmentBytes);
      if (!bytes.length) return json(res, 400, { error: 'Choose a file to attach.' });
      const id = randomUUID();
      await mkdir(root, { recursive: true });
      await writeFile(join(root, id), bytes, { flag: 'wx' });
      const name = safeName(req.headers['x-file-name']);
      return json(res, 201, {
        id, name, size: bytes.length,
        type: contentTypes[extname(name).toLowerCase()]?.split(';')[0] ?? 'application/octet-stream',
        ref: id,
      });
    } catch (error) {
      req.resume();
      if (error?.message?.includes('size limit')) return json(res, 413, { error: error.message });
      return json(res, 422, { error: 'The attachment could not be saved.' });
    }
  };
}
