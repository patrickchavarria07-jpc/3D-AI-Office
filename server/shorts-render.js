import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { countShortsImages, minimumShortsImages } from '../src/history-shorts.js';
import { generateShortsSpeech } from './shorts-speech.js';

const exec = promisify(execFile);
const userAgent = 'AIStudioHistoryShorts/1.0 (local historical video maker)';
const maxImageBytes = 12 * 1024 * 1024;

export async function readLimited(stream, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > limit) throw new Error('The file exceeds the size limit.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function commonsTitle(value) {
  try {
    const url = new URL(value);
    if (url.origin === 'https://commons.wikimedia.org' && url.pathname.startsWith('/wiki/File:')) {
      const title = decodeURIComponent(url.pathname.slice(6));
      if (!title.includes('|') && title.length < 350) return title;
    }
  } catch {
    // Only Commons file pages can be resolved by the renderer.
  }
  return '';
}

function commonsImageUrl(value) {
  try {
    const url = new URL(value);
    return !url.username && !url.password &&
      ['https://thumb.wikimedia.org', 'https://upload.wikimedia.org'].includes(url.origin) &&
      url.pathname.startsWith('/wikipedia/commons/') ? url : null;
  } catch {
    return null;
  }
}

async function fetchCommonsImage(image, signal, request) {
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
        const extension = { 'image/jpeg': 'jpg', 'image/png': 'png' }[type];
        if (!response.ok || !extension || !response.body ||
          Number(response.headers.get('content-length')) > maxImageBytes) break;
        return { extension, bytes: await readLimited(response.body, maxImageBytes) };
      } catch {
        signal.throwIfAborted();
        break;
      } finally {
        if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {});
      }
    }
  }
  return null;
}

export async function downloadVisuals(visuals, cwd, signal, request) {
  const titles = [...new Set(visuals.map((visual) => commonsTitle(visual?.url)).filter(Boolean))].slice(0, 5);
  if (!titles.length) throw new Error('The brief needs a Wikimedia Commons file-page link.');
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', redirects: '1',
    iiprop: 'url|extmetadata', iiurlwidth: '1280',
    iiextmetadatafilter: 'LicenseShortName|Artist|Attribution|Credit', titles: titles.join('|'),
  });
  const result = await request(url, { headers: { 'User-Agent': userAgent }, signal });
  if (!result.ok) throw new Error('Wikimedia Commons could not resolve the brief images. Try again.');
  const { query } = await result.json();
  const images = [];
  // Resolve titles in brief order even when Commons returns pages in a different order.
  for (const original of titles) {
    const normalized = query?.normalized?.find((item) => item.from === original)?.to ?? original;
    const title = query?.redirects?.find((item) => item.from === normalized)?.to ?? normalized;
    const page = query?.pages?.find((page) => page.title === title);
    const image = page?.imageinfo?.[0];
    const license = image?.extmetadata?.LicenseShortName?.value;
    const credit = image?.extmetadata?.Attribution?.value || image?.extmetadata?.Artist?.value || image?.extmetadata?.Credit?.value;
    if (!image || !credit ||
      !/^(Public domain|CC0(?: 1\.0)?|CC BY(?:-SA)? [234]\.\d)$/i.test(license ?? '')) continue;
    const file = await fetchCommonsImage(image, signal, request);
    if (!file) continue;
    const name = `image-${images.length}.${file.extension}`;
    await writeFile(join(cwd, name), file.bytes);
    images.push({
      name, title: title.slice(5), license,
      credit: credit.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500),
      url: image.descriptionurl,
    });
  }
  if (!images.length) throw new Error('No supported Commons images with license and credit information could be downloaded.');
  return images;
}

function captionLines(script) {
  return script.match(/\S+(?:\s+\S+){0,6}/g) ?? [];
}

function wavSeconds(bytes) {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF') throw new Error('Narration did not produce a WAV file.');
  let byteRate = 0;
  for (let cursor = 12; cursor + 8 <= bytes.length;) {
    const size = bytes.readUInt32LE(cursor + 4);
    const id = bytes.toString('ascii', cursor, cursor + 4);
    if (id === 'fmt ' && size >= 16 && cursor + 24 <= bytes.length) byteRate = bytes.readUInt32LE(cursor + 16);
    if (id === 'data' && byteRate) return size / byteRate;
    cursor += 8 + size + (size % 2);
  }
  throw new Error('Could not determine the narration duration.');
}

function timestamp(seconds) {
  const ticks = Math.round(seconds * 100);
  return `${Math.floor(ticks / 360000)}:${String(Math.floor(ticks / 6000) % 60).padStart(2, '0')}:${String(Math.floor(ticks / 100) % 60).padStart(2, '0')}.${String(ticks % 100).padStart(2, '0')}`;
}

function makeSubtitles(title, lines, timings, duration) {
  const escape = (text) => text.replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim();
  const events = [`Dialogue: 0,${timestamp(0)},${timestamp(Math.min(4, duration))},Title,,0,0,0,,${escape(title)}`];
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    const end = start + timings[i];
    events.push(`Dialogue: 0,${timestamp(start)},${timestamp(end)},Caption,,0,0,0,,${escape(lines[i])}`);
    start = end;
  }
  return `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Title,Arial,74,&H00FFFFFF,&H00FFFFFF,&H00151822,&H00151822,-1,0,0,0,100,100,0,0,3,10,0,8,100,100,160,1
Style: Caption,Arial,64,&H00FFFFFF,&H00FFFFFF,&H00151822,&H00151822,-1,0,0,0,100,100,0,0,3,10,0,2,90,150,265,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join('\n')}
`;
}

export async function renderShort({ body, root, mediaId, signal, apiKey, request = fetch }) {
  const { brief, narration, musicId } = body;
  if (typeof brief?.title !== 'string' || typeof brief.script !== 'string' ||
    !brief.script.trim() || !Array.isArray(brief.visuals) || brief.script.length > 1600) {
    throw new Error('The render needs an approved brief with a title, narration script, and visuals.');
  }
  const localBinary = join(root, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  const ffmpeg = process.env.FFMPEG_PATH || (existsSync(localBinary) ? localBinary : 'ffmpeg');
  const cwd = join(root, `work-${mediaId}`);
  await mkdir(cwd);
  try {
    const images = await downloadVisuals(brief.visuals, cwd, signal, request);
    if (countShortsImages(brief.visuals) >= minimumShortsImages && images.length < minimumShortsImages) {
      throw new Error('Only one image from the brief could be downloaded. Retry the render or ask Research for updated image links.');
    }
    const lines = captionLines(brief.script);
    const options = { cwd, signal, windowsHide: true, maxBuffer: 1024 * 1024 };
    let timings = lines.map((line) => line.split(/\s+/).length * 0.43);
    if (narration === 'energetic') {
      const audio = await generateShortsSpeech(brief.script, apiKey, signal, request);
      const seconds = wavSeconds(audio);
      if (seconds <= 0 || seconds > 180) throw new Error('Gemini returned an invalid narration duration.');
      const weight = timings.reduce((total, time) => total + time, 0);
      timings = timings.map((time) => time * seconds / weight);
      await writeFile(join(cwd, 'narration.wav'), audio);
    } else if (narration) {
      await Promise.all(lines.map((line, index) => writeFile(join(cwd, `speech-${index}.txt`), line)));
      const speechInputs = lines.flatMap((_, index) => ['-f', 'lavfi', '-i', `flite=textfile=speech-${index}.txt:voice=slt`]);
      const speechOutputs = lines.flatMap((_, index) => ['-map', `${index}:a`, '-c:a', 'pcm_s16le', `voice-${index}.wav`]);
      try {
        await exec(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...speechInputs, ...speechOutputs], options);
      } catch (error) {
        if (error.code === 'ENOENT') throw new Error('FFmpeg is unavailable. Put FFmpeg on PATH or set FFMPEG_PATH.');
        console.error('Shorts narration failed', error.stderr || error.message);
        throw new Error('Local narration failed. Use an FFmpeg build with the Flite filter or choose captions only.');
      }
      const voices = await Promise.all(lines.map((_, index) => readFile(join(cwd, `voice-${index}.wav`))));
      timings = voices.map(wavSeconds);
      await writeFile(join(cwd, 'voice.txt'), lines.map((_, index) => `file voice-${index}.wav`).join('\n'));
    }
    const duration = Math.max(1, timings.reduce((total, seconds) => total + seconds, 0) + 0.6);
    await writeFile(join(cwd, 'captions.ass'), makeSubtitles(brief.title.slice(0, 100), lines, timings, duration));

    const slideFrames = Math.ceil(duration * 30 / images.length);
    const inputs = images.flatMap(({ name }) => ['-i', name]);
    const videoFilters = images.map((_, index) => {
      const progress = `on/${Math.max(1, slideFrames - 1)}`;
      const zoom = index % 2 === 0 ? `1.02+0.14*${progress}` : `1.16-0.14*${progress}`;
      // A larger working canvas reduces visible stepping when the crop moves by a pixel.
      return [
        `[${index}:v]trim=end_frame=1`,
        'scale=2160:3840:force_original_aspect_ratio=decrease:force_divisible_by=2',
        'pad=2160:3840:(ow-iw)/2:(oh-ih)/2:color=0x151822',
        `zoompan=z='${zoom}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${slideFrames}:s=1080x1920:fps=30`,
        `setsar=1,format=yuv420p[v${index}]`,
      ].join(',');
    });
    const slides = images.map((_, index) => `[v${index}]`).join('');
    videoFilters.push(`${slides}concat=n=${images.length}:v=1:a=0,ass=captions.ass[v]`);
    const voiceIndex = images.length;
    const musicIndex = voiceIndex + Number(Boolean(narration));
    if (narration === 'energetic') inputs.push('-i', 'narration.wav');
    else if (narration) inputs.push('-f', 'concat', '-safe', '1', '-i', 'voice.txt');
    if (musicId) inputs.push('-protocol_whitelist', 'file', '-format_whitelist', 'mp3,wav,aac,mov,ogg,flac',
      '-stream_loop', '-1', '-i', join(root, `${musicId}.music`));
    const maps = ['-map', '[v]'];
    if (musicId && narration) {
      videoFilters.push(`[${musicIndex}:a]volume=0.15[music];[${voiceIndex}:a][music]amix=inputs=2:duration=longest:normalize=0[a]`);
      maps.push('-map', '[a]');
    } else if (musicId) {
      videoFilters.push(`[${musicIndex}:a]volume=0.5[a]`);
      maps.push('-map', '[a]');
    } else if (narration) {
      maps.push('-map', `${voiceIndex}:a`);
    }

    try {
      await exec(ffmpeg, [
        '-hide_banner', '-loglevel', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', ...inputs,
        '-filter_complex_threads', '1', '-filter_complex', videoFilters.join(';'), ...maps,
        '-t', String(duration), '-c:v', 'libx264', '-preset', 'fast', '-crf', '22', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-movflags', '+faststart', 'output.mp4',
      ], options);
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('FFmpeg is unavailable. Put FFmpeg on PATH or set FFMPEG_PATH.');
      console.error('Shorts encoding failed', error.stderr || error.message);
      throw new Error('FFmpeg could not encode the video. Check the background audio file or try again without it.');
    }
    signal.throwIfAborted();
    await rename(join(cwd, 'output.mp4'), join(root, `${mediaId}.mp4`));
    return { mediaId, duration, credits: images.map(({ name, ...credit }) => credit) };
  } finally {
    for (const file of await readdir(cwd)) await unlink(join(cwd, file));
    await rmdir(cwd);
  }
}
