// Stored output files for server-backed task backends.
//
// The writing, coding, and image backends produce real files (documents, code,
// downloaded images). Files are saved under a uuid plus a whitelisted extension
// in the project-local outputs folder and served back by the backends
// middleware so the review drawer can preview and download them.

import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const textType = 'text/plain; charset=utf-8';

const contentTypes = {
  md: textType, txt: textType, js: textType, mjs: textType, cjs: textType, jsx: textType,
  ts: textType, tsx: textType, json: 'application/json; charset=utf-8', css: textType,
  scss: textType, html: textType, py: textType, rb: textType, go: textType, rs: textType,
  java: textType, c: textType, h: textType, cpp: textType, cs: textType, php: textType,
  sh: textType, sql: textType, yml: textType, yaml: textType, toml: textType, ini: textType,
  xml: 'application/xml; charset=utf-8', csv: 'text/csv; charset=utf-8', diff: textType,
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  webp: 'image/webp', gif: 'image/gif',
};

export const outputExtensions = Object.keys(contentTypes);

export function safeOutputExtension(value) {
  const ext = String(value ?? '').toLowerCase().replace(/^[.]+/, '');
  return Object.hasOwn(contentTypes, ext) ? ext : 'txt';
}

// A safe download filename derived from a title or path, with an extension.
export function outputFileName(title, extension = 'txt') {
  const base = String(title ?? '').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  return `${base || 'output'}.${safeOutputExtension(extension)}`;
}

export async function saveOutput(root, bytes, extension = 'txt') {
  const id = `${randomUUID()}.${safeOutputExtension(extension)}`;
  await mkdir(root, { recursive: true });
  await writeFile(join(root, id), bytes, { flag: 'wx' });
  return id;
}

export function outputContentType(id) {
  const ext = extname(String(id ?? '')).slice(1).toLowerCase();
  return contentTypes[ext] ?? 'application/octet-stream';
}
