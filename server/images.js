// Images backend: finds freely licensed images on Wikimedia Commons for a
// request and downloads them locally so the task carries real pictures. Uses
// the same Commons search + license rules as research, and stores each image
// as an output file so the review drawer can preview and download them.

import { field } from './gemini-call.js';
import { outputFileName, saveOutput } from './output-files.js';

const userAgent = 'AIStudioImages/1.0 (local image research tool)';
const searchEndpoint = 'https://commons.wikimedia.org/w/api.php';
const supportedLicense = /^(Public domain|CC0(?: 1\.0)?|CC BY(?:-SA)? [234]\.\d)$/i;
const maxEach = 12 * 1024 * 1024;
const maxTotal = 48 * 1024 * 1024;
const allowedOrigin = new Set(['https://upload.wikimedia.org', 'https://thumb.wikimedia.org']);

function plainText(value, max) {
  return field(typeof value === 'string' ? value.replace(/<[^>]*>/g, ' ') : '', max);
}

function commonsImageUrl(value) {
  try {
    const url = new URL(value);
    return !url.username && !url.password && allowedOrigin.has(url.origin) &&
      url.pathname.startsWith('/wikipedia/commons/') ? url : null;
  } catch {
    return null;
  }
}

async function readLimited(stream, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw new Error('Image exceeds the size limit.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function fetchImage(image, signal, request, remaining) {
  for (const candidate of [image.thumburl, image.url]) {
    let url = commonsImageUrl(candidate);
    for (let redirect = 0; url && redirect < 3; redirect++) {
      let response;
      try {
        response = await request(url.href, { headers: { 'User-Agent': userAgent }, signal, redirect: 'manual' });
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          url = location ? commonsImageUrl(new URL(location, url).href) : null;
          continue;
        }
        const type = response.headers.get('content-type')?.split(';')[0];
        const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type];
        const stated = Number(response.headers.get('content-length'));
        if (!response.ok || !extension || !response.body ||
          stated > maxEach || stated > remaining) break;
        const bytes = await readLimited(response.body, Math.min(maxEach, remaining));
        return { extension, bytes, mime: type };
      } catch {
        if (signal?.aborted) throw new Error('Cancelled.');
        break;
      } finally {
        if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {});
      }
    }
  }
  return null;
}

function normalizeQuery(value, fallback) {
  return field(value, 120).replace(/["']/g, '').trim() || field(fallback, 120).replace(/["']/g, '').trim();
}

export async function runImages({
  body, root, signal, request = fetch, draft = null,
  searchEndpoint: endpoint = searchEndpoint,
}) {
  const prompt = field(body.prompt, 2000);
  if (!prompt) return { status: 400, error: 'Enter what kind of images to find.' };
  const count = Math.min(8, Math.max(1, Math.round(Number(body.count)) || 4));
  const feedback = field(body.feedback, 200);
  // A revision ("find different pictures, e.g. at night") steers the search.
  let query = normalizeQuery(feedback || body.query, '');
  let queries = query ? [query] : [];
  // Without an explicit query, ask Gemini to turn the request into short
  // Commons search phrases (falling back to the literal prompt keywords).
  if (!queries.length && draft) {
    try {
      const raw = await draft({
        request, instruction: [
          'You turn an image request into 2–3 short Wikimedia Commons search phrases.',
          'Return a JSON object with one key, queries, an array of plain search phrases (no quotes, no boolean operators).',
          'Prefer concrete, depictable subjects. Keep each phrase under 6 words.',
        ].join(' '),
        input: { request: prompt }, maxTokens: 400, timeoutMs: 30000, signal,
      });
      queries = (Array.isArray(raw?.queries) ? raw.queries : []).map((q) => normalizeQuery(q, '')).filter(Boolean).slice(0, 3);
    } catch {
      // Fall back to the literal prompt words below.
    }
  }
  if (!queries.length) {
    const words = prompt.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
      .filter((word) => word.length > 2).slice(0, 6).join(' ').trim();
    queries = [words || prompt.slice(0, 60)];
  }

  try {
    const seen = new Set();
    const visualPages = [];
    for (const search of queries) {
      const url = new URL(endpoint);
      url.search = new URLSearchParams({
        action: 'query', format: 'json', formatversion: '2', generator: 'search',
        gsrsearch: `${search} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '16',
        prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '1024',
        iiextmetadatafilter: 'LicenseShortName|Artist|Attribution|Credit|ImageDescription',
      });
      const response = await request(url, { headers: { 'User-Agent': userAgent }, signal: AbortSignal.timeout(12000) });
      if (!response.ok) continue;
      const value = await response.json();
      for (const page of value?.query?.pages ?? []) {
        if (seen.has(page.title)) continue;
        const image = page.imageinfo?.[0];
        const metadata = image?.extmetadata ?? {};
        const license = field(metadata.LicenseShortName?.value, 140);
        const credit = plainText(metadata.Attribution?.value || metadata.Artist?.value || metadata.Credit?.value, 220);
        const title = field(String(page.title ?? '').replace(/^File:/, ''), 180);
        if (!supportedLicense.test(license) || !credit || !title) continue;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(image?.mime)) continue;
        if (!commonsImageUrl(image.thumburl) && !commonsImageUrl(image.url)) continue;
        seen.add(page.title);
        visualPages.push({
          title, credit, license, image,
          description: plainText(metadata.ImageDescription?.value, 280),
          pageUrl: typeof image.descriptionurl === 'string' ? image.descriptionurl : '',
        });
      }
      if (visualPages.length >= count * 3) break;
    }

    const images = [];
    let total = 0;
    for (const candidate of visualPages) {
      if (images.length >= count) break;
      if (total >= maxTotal) break;
      const file = await fetchImage(candidate.image, signal, request, maxTotal - total);
      if (!file) continue;
      total += file.bytes.length;
      const id = root
        ? await saveOutput(root, file.bytes, file.extension)
        : '';
      images.push({
        title: candidate.title,
        credit: candidate.credit,
        license: candidate.license,
        description: candidate.description,
        pageUrl: candidate.pageUrl,
        mime: file.mime,
        size: file.bytes.length,
        ...(id ? { file: { id, name: outputFileName(candidate.title.replace(/\.[a-z0-9]+$/i, ''), file.extension), size: file.bytes.length } } : {}),
        ...(root && id ? { url: `/api/backends/file/${encodeURIComponent(id)}` } : {}),
      });
    }

    if (!images.length) {
      return {
        status: 422,
        error: `No freely licensed images (Public domain, CC0, or CC BY) were found for “${queries[0]}”. Try a simpler or more concrete subject.`,
      };
    }
    return { status: 201, artifact: { kind: 'images', query: queries[0], queries, images } };
  } catch (error) {
    if (signal?.aborted) return { status: 499, error: 'Cancelled.' };
    if (error instanceof SyntaxError) return { status: 502, error: 'Wikimedia Commons returned an unreadable reply. Retry the image search.' };
    return { status: 502, error: `The image search could not finish: ${error?.message || 'an unexpected error'}. Check your connection and retry.` };
  }
}
