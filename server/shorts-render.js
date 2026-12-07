import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { countShortsImages, minimumShortsImages, publicLink } from '../src/history-shorts.js';
import { styleVariant } from '../src/originality.js';
import { generateShortsSpeech } from './shorts-speech.js';
import { generateKokoroSpeech, timeKokoroCaptions } from './kokoro-speech.js';
import { buildTimeline, captionSegments, cueAudio, readStoryboard } from './shorts-storyboard.js';
import land from './natural-earth-land.json' with { type: 'json' };
import { getUapRelease } from './uap-research.js';
import { replayPlan } from '../src/shorts-edits.js';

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
      briefUrl: publicLink(visuals.find((visual) => commonsTitle(visual?.url) === original)?.url),
      credit: credit.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500),
      url: image.descriptionurl,
    });
  }
  if (!images.length) throw new Error('No supported Commons images with license and credit information could be downloaded.');
  return images;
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

const mapPoint = (lon, lat) => [Math.round(540 + lon * 2.55), Math.round(900 - lat * 2.55)];
const coastline = land.map((ring) => ring.map(([lon, lat]) => mapPoint(lon / 10, lat / 10).join(' '))
  .join(' l '));

// `look` is the brief's style variant: caption/title sizing, accent color, and
// zoom pacing rotate per brief so consecutive uploads are not pixel-identical.
function makeSubtitles(title, lines, timings, duration, scenes, closingIndex = -1, closingStart = 0,
  archiveVideo = false, listicle = false, look = styleVariant({})) {
  const escape = (text) => text.replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim();
  const event = (layer, start, end, style, text) =>
    `Dialogue: ${layer},${timestamp(start)},${timestamp(end)},${style},,0,0,0,,${text}`;
  const events = [event(2, 0, Math.min(3, duration), 'Title', escape(title))];
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    if (i === closingIndex) start = closingStart;
    const end = start + timings[i];
    events.push(event(3, start, end, 'Caption', escape(lines[i])));
    start = end;
  }
  let listicleNumber = 0;
  for (const scene of scenes) {
    // Listicle: each content scene gets a numbered badge so viewers track the count.
    if (listicle && scene.kind !== 'closing') {
      listicleNumber += 1;
      events.push(event(2, scene.start, scene.end, 'Callout',
        String.raw`{\\an8\\pos(150,180)\\fs96\\1c&H` + look.accent + String.raw`&\\bord0}` + listicleNumber));
    }
    if (scene.kind === 'source' || scene.kind === 'intro') {
      if (scene.kind === 'source') events.push(event(2, scene.start, scene.end, 'Callout', archiveVideo ? 'Public-domain archive footage' : 'Official source footage'));
      events.push(event(2, scene.start, scene.end, 'MapCredit', escape(scene.credit)));
    }
    if (scene.kind === 'closing') {
      events.push(event(2, scene.start, scene.end, 'Callout',
        String.raw`{\an5\pos(540,900)\fad(160,170)}` + (archiveVideo ? 'Source: Internet Archive' : 'Case assessment')));
      if (archiveVideo && scene.credit) events.push(event(2, scene.start, scene.end, 'MapCredit', escape(scene.credit)));
    }
    if (scene.kind === 'replay' || scene.kind === 'freeze') {
      events.push(event(2, scene.start, scene.end, 'Title', 'Replay'));
      events.push(event(2, scene.start, scene.end, 'MapCredit', escape(scene.credit)));
      if (scene.kind === 'freeze' && scene.annotation) {
        events.push(event(2, scene.start, scene.end, 'Callout',
          String.raw`{\an8\pos(540,430)}` + escape(scene.annotation)));
      }
    }
    if (scene.kind === 'timeline' || scene.kind === 'comparison') {
      events.push(event(2, scene.start, scene.end, 'Title', scene.kind === 'timeline' ? 'Timeline' : 'Comparison'));
      scene.entries.forEach(({ label, detail }, index) => {
        const y = 610 + index * 230;
        events.push(event(2, scene.start, scene.end, 'Callout',
          String.raw`{\an8\pos(540,${y})\fs54}` + escape(label)));
        events.push(event(2, scene.start, scene.end, 'Callout',
          String.raw`{\an8\pos(540,${y + 77})\fs40\1c&HFFFFFF&}` + escape(detail)));
      });
    }
    if (scene.kind === 'map') {
      const [x, y] = mapPoint(scene.location.lon, scene.location.lat);
      const draw = (layer, path, color) => event(layer, scene.start, scene.end, 'Callout',
        String.raw`{\an7\pos(0,0)\bord0\shad0\1c&H${color}&\p1}` + path + String.raw`{\p0}`);
      for (const ring of coastline) events.push(draw(0, `m ${ring}`, '827D53'));
      events.push(draw(1, `m ${x} ${y - 19} l ${x + 19} ${y} l ${x} ${y + 19} l ${x - 19} ${y}`, '83EBCA'));
      events.push(event(2, scene.start, scene.end, 'Callout',
        String.raw`{\an8\pos(540,1190)}` + escape(scene.location.name)));
      events.push(event(2, scene.start, scene.end, 'MapCredit', 'Location map · Natural Earth'));
    }
    if (scene.callout) {
      events.push(event(2, scene.start, scene.end, 'Callout',
        String.raw`{\an8\move(540,460,540,420,0,260)\fad(140,120)}` + escape(scene.callout)));
    }
  }
  return `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Title,Arial,${look.titleSize},&H00FFFFFF,&H00FFFFFF,&H00151822,&H00151822,-1,0,0,0,100,100,0,0,3,10,0,8,100,100,160,1
Style: Caption,Arial,${look.captionSize},&H00FFFFFF,&H00FFFFFF,&H00151822,&H00151822,-1,0,0,0,100,100,0,0,3,10,0,2,90,150,${look.captionMargin},1
Style: Callout,Arial,58,&H00${look.accent},&H00FFFFFF,&H00151822,&H00151822,-1,0,0,0,100,100,0,0,3,8,0,8,100,130,400,1
Style: MapCredit,Arial,29,&H00D5C2AC,&H00FFFFFF,&H00151822,&H00151822,0,0,0,0,100,100,0,0,1,0,0,2,90,90,510,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join('\n')}
`;
}

export async function renderShort({ body, root, mediaId, signal, apiKey, request = fetch }) {
  const { brief, narration, musicId } = body;
  const uap = brief?.kind === 'uap';
  const archiveVideo = brief?.kind === 'archive-video' && typeof brief?.footage?.media === 'string';
  const listicle = brief?.format === 'listicle';
  if (typeof brief?.title !== 'string' || typeof brief.script !== 'string' ||
    !brief.script.trim() || (!uap && !Array.isArray(brief.visuals)) || brief.script.length > 1600) {
    throw new Error('The render needs an approved brief with a title, narration script, and visuals.');
  }
  const localBinary = join(root, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  const ffmpeg = process.env.FFMPEG_PATH || (existsSync(localBinary) ? localBinary : 'ffmpeg');
  // Caption styling and zoom pacing rotate per brief so consecutive renders
  // from the pipeline are not visually identical.
  const look = styleVariant(brief);
  const cwd = join(root, `work-${mediaId}`);
  await mkdir(cwd);
  try {
    const images = (uap || archiveVideo) ? [] : await downloadVisuals(brief.visuals, cwd, signal, request);
    if (!uap && countShortsImages(brief.visuals) >= minimumShortsImages && images.length < minimumShortsImages) {
      throw new Error('Only one image from the brief could be downloaded. Retry the render or ask Research for updated image links.');
    }
    const storyboard = (uap || archiveVideo) ? [] : readStoryboard(brief);
    const segments = captionSegments(brief.script, storyboard);
    const lines = segments.map(({ text }) => text);
    const setupCount = lines.length;
    const footage = archiveVideo ? brief.footage : null;
    const release = uap ? await getUapRelease(brief.footage?.id, request, signal) : null;
    const replay = replayPlan(brief.replay, release);
    if (replay) lines.push(...captionSegments(replay.explanation, []).map(({ text }) => text));
    const replayCount = lines.length;
    if (uap && typeof brief.closing === 'string') {
      lines.push(...captionSegments(brief.closing.slice(0, 130), []).map(({ text }) => text));
    }
    const options = { cwd, signal, windowsHide: true, maxBuffer: 1024 * 1024 };
    let timings = lines.map((line) => line.split(/\s+/).length * 0.43);
    if (narration === 'kokoro') {
      const setup = await generateKokoroSpeech(brief.script, signal);
      await writeFile(join(cwd, 'narration.wav'), setup.wav);
      timings = timeKokoroCaptions(lines.slice(0, setupCount), setup.samples, setup.sampleRate);
      const closing = lines.slice(setupCount);
      if (closing.length) {
        const speech = await generateKokoroSpeech(closing.join(' '), signal);
        await writeFile(join(cwd, 'closing.wav'), speech.wav);
        timings.push(...timeKokoroCaptions(closing, speech.samples, speech.sampleRate));
      }
    } else if (narration === 'energetic' && uap) {
      timings = [];
      for (const [index, line] of lines.entries()) {
        const audio = await generateShortsSpeech(line, apiKey, signal, request,
          'Clear, brisk documentary narration. Keep the voice consistent, with no extra pauses or words.');
        const seconds = wavSeconds(audio);
        if (seconds <= 0 || seconds > 35) throw new Error('The narrator returned an invalid caption audio segment.');
        timings.push(seconds);
        await writeFile(join(cwd, `voice-${index}.wav`), audio);
      }
    } else if (narration === 'energetic') {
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
    }
    const hasClosingVoice = Boolean(uap && narration && lines.length > setupCount);
    if (narration && narration !== 'kokoro' && (uap || narration !== 'energetic')) {
      const entries = lines.map((_, index) => `file voice-${index}.wav`);
      await writeFile(join(cwd, 'voice.txt'), entries.slice(0, setupCount).join('\n'));
      if (hasClosingVoice) await writeFile(join(cwd, 'closing-voice.txt'), entries.slice(setupCount).join('\n'));
    }
    const setupSeconds = Math.ceil(Math.max(1, timings.slice(0, setupCount).reduce((total, seconds) => total + seconds, 0) +
      (uap ? 0 : 0.6)) * 30) / 30;
    let duration = setupSeconds;
    let sourceAudio = false;
    if (release) {
      const response = await request(release.media, { signal, redirect: 'error' });
      if (!response.ok || !response.body) {
        throw new Error('The official DVIDS player file could not be downloaded.');
      }
      const limit = 100 * 1024 * 1024;
      if (Number(response.headers.get('content-length')) > limit) {
        await response.body.cancel();
        throw new Error('The official DVIDS player file is too large for a local render.');
      }
      const bytes = await readLimited(response.body, limit);
      if (bytes.toString('ascii', 4, 8) !== 'ftyp') throw new Error('DVIDS did not return an MP4 file.');
      await writeFile(join(cwd, 'source.mp4'), bytes);
      try {
        await exec(ffmpeg, ['-v', 'error', '-nostdin', '-ss', String(release.start), '-i', 'source.mp4',
          '-t', String(release.end - release.start), '-map', '0:a:0', 'source-audio.wav'], options);
        sourceAudio = true;
      } catch (error) {
        signal.throwIfAborted();
        if (!/matches no streams|does not contain any stream/i.test(error.stderr ?? '')) throw error;
      }
    }
    // Archive-video briefs: download the public-domain MP4 (no source audio —
    // narration plays over the clip). The clip spans the narration duration.
    if (archiveVideo) {
      const response = await request(footage.media, { signal, redirect: 'error' });
      if (!response.ok || !response.body) {
        throw new Error('The archive video file could not be downloaded.');
      }
      const limit = 100 * 1024 * 1024;
      if (Number(response.headers.get('content-length')) > limit) {
        await response.body.cancel();
        throw new Error('The archive video file is too large for a local render.');
      }
      const bytes = await readLimited(response.body, limit);
      if (bytes.toString('ascii', 4, 8) !== 'ftyp') throw new Error('The archive source did not return an MP4 file.');
      await writeFile(join(cwd, 'source.mp4'), bytes);
    }
    const introSeconds = 2;
    const narrationSeconds = timings.slice(0, setupCount).reduce((total, seconds) => total + seconds, 0);
    const clipSeconds = archiveVideo ? Math.min(Math.max(1, footage.end - footage.start), Math.max(1, narrationSeconds)) : 0;
    const archiveClipEnd = archiveVideo ? introSeconds + clipSeconds : 0;
    const archiveDuration = archiveVideo ? archiveClipEnd + 2 : 0;
    const clipEnd = release ? setupSeconds + release.end - release.start : archiveClipEnd;
    const replaySeconds = replay ? timings.slice(setupCount, replayCount).reduce((total, seconds) => total + seconds, 0) : 0;
    const closingStart = clipEnd + replaySeconds;
    if (release) duration = closingStart + Math.max(3,
      timings.slice(replayCount).reduce((total, seconds) => total + seconds, 0) + 0.5);
    if (archiveVideo) duration = archiveDuration;
    const leadIn = replay ? Math.min(1.5, replay.freezeAt - release.start, replaySeconds * 0.35) : 0;
    const timeline = release ? [
      { kind: 'intro', start: 0, end: setupSeconds, credit: release.credit },
      { kind: 'source', start: setupSeconds, end: clipEnd, credit: release.credit },
      ...(replay ? [
        { kind: 'replay', start: clipEnd, end: clipEnd + leadIn, seek: replay.freezeAt - leadIn, credit: release.credit },
        { kind: 'freeze', start: clipEnd + leadIn, end: closingStart, seek: replay.freezeAt,
          annotation: replay.annotation, marker: replay.marker, credit: release.credit },
      ] : []),
      { kind: 'closing', start: closingStart, end: duration },
    ] : archiveVideo ? [
      { kind: 'intro', start: 0, end: introSeconds, credit: footage.credit, seek: footage.start },
      { kind: 'source', start: introSeconds, end: archiveClipEnd, credit: footage.credit, seek: footage.start },
      { kind: 'closing', start: archiveClipEnd, end: archiveDuration },
    ] : buildTimeline(storyboard, segments, timings, duration, images);
    const scenes = timeline.filter((scene) =>
      Math.round(scene.end * 30) > Math.round(scene.start * 30));
    const subtitleClosingIndex = archiveVideo ? 0 : (uap ? setupCount : -1);
    const subtitleClosingStart = archiveVideo ? introSeconds : clipEnd;
    await writeFile(join(cwd, 'captions.ass'), makeSubtitles(brief.title.slice(0, 100), lines, timings, duration, scenes,
      subtitleClosingIndex, subtitleClosingStart, archiveVideo, listicle, look));

    const isFootage = (scene) => ['source', 'intro', 'replay', 'freeze'].includes(scene.kind);
    const inputs = scenes.flatMap((scene) => {
      if (isFootage(scene)) return ['-ss', String(scene.seek ?? release.start), '-i', 'source.mp4'];
      return scene.image ? ['-i', scene.image.name] : ['-f', 'lavfi', '-i', 'color=c=0x162438:s=1080x1920:r=30'];
    });
    const videoFilters = scenes.map((scene, index) => {
      const slideFrames = Math.max(1, Math.round(scene.end * 30) - Math.round(scene.start * 30));
      if (isFootage(scene)) {
        const timing = ['intro', 'freeze'].includes(scene.kind) ? `trim=end_frame=1,tpad=stop_mode=clone:stop=${slideFrames - 1}` :
          `trim=end_frame=${slideFrames}`;
        const marker = scene.marker ? `drawbox=x=max(0\\,min(iw-44\\,iw*${scene.marker.x / 100}-22)):y=max(0\\,min(ih-44\\,ih*${scene.marker.y / 100}-22)):w=44:h=44:color=0xefbf75:t=5,` : '';
        return `[${index}:v]fps=30,${timing},setpts=PTS-STARTPTS,scale=1080:1550:force_original_aspect_ratio=decrease:force_divisible_by=2,${marker}pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x101820,setsar=1,format=yuv420p[v${index}]`;
      }
      if (!scene.image) return `[${index}:v]trim=end_frame=${slideFrames},setsar=1,format=yuv420p[v${index}]`;
      const progress = `on/${Math.max(1, slideFrames - 1)}`;
      const motion = scene.motion || (scene.kind === 'document' ? 'hold' : index % 2 === 0 ? 'zoom-in' : 'zoom-out');
      const depth = look.zoom.toFixed(2);
      const zoom = motion === 'hold' ? '1' : motion === 'zoom-in' ? `1.02+${depth}*${progress}` :
        `${(1.02 + look.zoom).toFixed(2)}-${depth}*${progress}`;
      const region = scene.highlight;
      const highlight = region ? `drawbox=x=iw*${region.x / 100}:y=ih*${region.y / 100}:w=iw*${region.width / 100}:h=ih*${region.height / 100}:color=0xefbf75:t=12` :
        'drawbox=color=0xefbf75:t=10';
      const detail = scene.focusDetail && region ? [
        `crop=w=iw*${Math.min(1, Math.max(0.30, region.width / 70))}:h=ih*${Math.min(1, Math.max(0.25, region.height / 65))}:x=iw*${(region.x + region.width / 2) / 100}-ow/2:y=ih*${(region.y + region.height / 2) / 100}-oh/2`,
        'scale=1800:2450:force_original_aspect_ratio=decrease:force_divisible_by=2',
      ] : [];
      // A larger working canvas reduces visible stepping when the crop moves by a pixel.
      return [
        `[${index}:v]trim=end_frame=1`,
        `scale=${scene.kind === 'document' ? '1800:2450' : '2160:3840'}:force_original_aspect_ratio=decrease:force_divisible_by=2`,
        ...(scene.kind === 'document' ? [highlight, ...detail] : []),
        'pad=2160:3840:(ow-iw)/2:(oh-ih)/2:color=0x151822',
        `zoompan=z='${zoom}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${slideFrames}:s=1080x1920:fps=30`,
        `setsar=1,format=yuv420p[v${index}]`,
      ].join(',');
    });
    const slides = scenes.map((_, index) => `[v${index}]`).join('');
    videoFilters.push(`${slides}concat=n=${scenes.length}:v=1:a=0,ass=captions.ass[v]`);
    const voiceIndex = scenes.length;
    const musicIndex = voiceIndex + Number(Boolean(narration));
    if (narration === 'kokoro' || (narration === 'energetic' && !uap)) inputs.push('-i', 'narration.wav');
    else if (narration) inputs.push('-f', 'concat', '-safe', '1', '-i', 'voice.txt');
    if (musicId) inputs.push('-protocol_whitelist', 'file', '-format_whitelist', 'mp3,wav,aac,mov,ogg,flac',
      '-stream_loop', '-1', '-i', join(root, `${musicId}.music`));
    const maps = ['-map', '[v]'];
    const mixes = narration ? [`[${voiceIndex}:a]`] : [];
    if (musicId) {
      const volume = narration ? 0.15 : 0.5;
      const gain = release ? `volume='if(between(t,${setupSeconds},${clipEnd}),0,${volume})':eval=frame` : `volume=${volume}`;
      videoFilters.push(`[${musicIndex}:a]${gain}[music]`);
      mixes.push('[music]');
    }
    let nextAudioInput = musicIndex + Number(Boolean(musicId));
    if (hasClosingVoice) {
      if (narration === 'kokoro') inputs.push('-i', 'closing.wav');
      else inputs.push('-f', 'concat', '-safe', '1', '-i', 'closing-voice.txt');
      videoFilters.push(`[${nextAudioInput++}:a]adelay=${Math.round(clipEnd * 1000)}:all=1[closing_voice]`);
      mixes.push('[closing_voice]');
    }
    if (sourceAudio) {
      inputs.push('-i', 'source-audio.wav');
      videoFilters.push(`[${nextAudioInput++}:a]adelay=${Math.round(setupSeconds * 1000)}:all=1[source_audio]`);
      mixes.push('[source_audio]');
    }
    const cue = (narration || musicId) && cueAudio(scenes, duration);
    if (cue) {
      await writeFile(join(cwd, 'cues.wav'), cue);
      inputs.push('-i', 'cues.wav');
      mixes.push(`[${nextAudioInput}:a]`);
    }
    if (mixes.length) {
      videoFilters.push(`${mixes.join('')}amix=inputs=${mixes.length}:duration=longest:normalize=0[a]`);
      maps.push('-map', '[a]');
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
    const used = new Set(scenes.flatMap(({ image }) => image ? [image.name] : []));
    const credits = images.filter(({ name }) => used.has(name)).map(({ name, briefUrl, ...credit }) => credit);
    if (scenes.some((scene) => scene.kind === 'map')) credits.push({
      title: 'World land outlines', credit: 'Natural Earth', license: 'Public domain',
      url: 'https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/',
    });
    if (release) credits.push({ title: release.title, credit: release.credit, license: release.license, url: release.url });
    if (archiveVideo) credits.push({ title: footage.title, credit: footage.credit, license: footage.license, url: footage.url });
    return { mediaId, duration, credits };
  } finally {
    for (const file of await readdir(cwd)) await unlink(join(cwd, file));
    await rmdir(cwd);
  }
}
