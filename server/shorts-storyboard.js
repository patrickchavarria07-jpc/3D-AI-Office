import { publicLink } from '../src/history-shorts.js';
import { highlightRegion } from '../src/shorts-edits.js';

const kinds = new Set(['photo', 'document', 'map', 'timeline', 'comparison']);
const sounds = new Set(['tick', 'reveal']);
const words = (text) => text.trim().split(/\s+/).filter(Boolean);
const key = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function readStoryboard(brief) {
  const scriptWords = words(brief.script);
  const visualUrls = new Set(brief.visuals.map((item) => publicLink(item?.url)).filter(Boolean));
  const sources = new Set((brief.sources ?? []).map((item) => publicLink(item?.url)).filter(Boolean));
  const storyboard = [];
  let previous = -1;
  let soundCount = 0;
  for (const beat of Array.isArray(brief.storyboard) ? brief.storyboard.slice(0, 8) : []) {
    const startWord = beat?.startWord;
    if (!Number.isInteger(startWord) || startWord >= scriptWords.length || startWord <= previous ||
      (!storyboard.length && startWord !== 0)) continue;
    const visualUrl = visualUrls.has(beat.visualUrl) ? beat.visualUrl : '';
    const location = beat.location;
    const validLocation = location && sources.has(location.sourceUrl) &&
      typeof location.name === 'string' && location.name.trim() &&
      Number.isFinite(location.lat) && Math.abs(location.lat) <= 90 &&
      Number.isFinite(location.lon) && Math.abs(location.lon) <= 180;
    const kind = kinds.has(beat.kind) ? beat.kind : 'photo';
    const sourceUrl = sources.has(beat.sourceUrl) || visualUrls.has(beat.sourceUrl) ? beat.sourceUrl : '';
    const entries = (Array.isArray(beat.entries) ? beat.entries : []).slice(0, kind === 'timeline' ? 3 : 2)
      .flatMap((entry) => typeof entry?.label === 'string' && typeof entry?.detail === 'string' &&
        entry.label.trim() && entry.detail.trim() ? [{ label: entry.label.trim().slice(0, 34), detail: entry.detail.trim().slice(0, 80) }] : []);
    const graphic = kind === 'timeline' || kind === 'comparison';
    const sceneKind = (kind === 'map' && !validLocation) || (graphic && (!sources.has(sourceUrl) || entries.length < 2)) ? 'photo' : kind;
    const sound = sounds.has(beat.sound) && soundCount < 2 ? beat.sound : '';
    if (sound) soundCount++;
    storyboard.push({
      kind: sceneKind,
      startWord, cue: scriptWords.slice(startWord, startWord + 6).join(' '), visualUrl,
      callout: typeof beat.callout === 'string' ? beat.callout.trim().slice(0, 75) : '',
      sound,
      ...(sourceUrl && { sourceUrl }),
      ...(typeof beat.purpose === 'string' && { purpose: beat.purpose.trim().slice(0, 180) }),
      ...(sceneKind === 'document' && highlightRegion(beat.highlight) && {
        highlight: highlightRegion(beat.highlight), focusDetail: beat.focusDetail === true,
      }),
      ...(['hold', 'zoom-in', 'zoom-out'].includes(beat.motion) && { motion: beat.motion }),
      ...(graphic && sceneKind === kind && { entries }),
      ...(kind === 'map' && validLocation && {
        location: {
          name: location.name.trim().slice(0, 80), lat: location.lat, lon: location.lon, sourceUrl: location.sourceUrl,
        },
      }),
    });
    previous = startWord;
  }
  return storyboard.length >= 2 ? storyboard : [];
}

export function makeStoryboard(brief, suggestions, visuals, locations, sources = []) {
  const scriptWords = words(brief.script);
  const scriptKeys = scriptWords.map(key);
  const beats = [];
  let nextWord = 0;
  if (Array.isArray(suggestions)) {
    for (const shot of suggestions.slice(0, 8)) {
      if (!shot || typeof shot.cue !== 'string') continue;
      const cue = words(shot.cue).slice(0, 8).map(key).filter(Boolean);
      if (cue.length < 2) continue;
      const startWord = scriptKeys.findIndex((_, index) => index >= nextWord &&
        cue.every((part, offset) => part === scriptKeys[index + offset]));
      if (startWord < 0 || (!beats.length && startWord !== 0)) continue;
      const visual = visuals[shot.visualIndex];
      const kind = shot.kind === 'document' && !visual?.document ? 'photo' : shot.kind;
      beats.push({
        ...shot, kind, startWord, visualUrl: visual?.url, location: locations[shot.locationIndex],
        sourceUrl: sources[shot.sourceIndex]?.url || visual?.url, highlight: undefined, focusDetail: false,
      });
      nextWord = startWord + Math.min(4, cue.length);
    }
  }
  const planned = readStoryboard({ ...brief, storyboard: beats });
  if (planned.length) return planned;
  // Approved images still get narration-based cuts if the model misses its exact cues.
  const visualsToUse = brief.visuals.slice(0, Math.max(2, Math.floor(scriptWords.length / 7)));
  return readStoryboard({ ...brief, storyboard: visualsToUse.map((visual, index) => ({
    startWord: Math.floor(index * scriptWords.length / visualsToUse.length), visualUrl: visual.url,
  })) });
}

export function captionSegments(script, storyboard) {
  const scriptWords = words(script);
  const starts = [...new Set([0, ...storyboard.map(({ startWord }) => startWord), scriptWords.length])];
  return starts.slice(0, -1).flatMap((startWord, index) => {
    const segments = [];
    for (let cursor = startWord; cursor < starts[index + 1]; cursor += 7) {
      segments.push({ startWord: cursor, text: scriptWords.slice(cursor, Math.min(cursor + 7, starts[index + 1])).join(' ') });
    }
    return segments;
  });
}

export function buildTimeline(storyboard, segments, timings, duration, images) {
  let offset = 0;
  const starts = new Map(segments.map(({ startWord }, index) => {
    const time = offset;
    offset += timings[index];
    return [startWord, time];
  }));
  const scenes = storyboard.length ? storyboard.map((beat, index) => {
    const selected = images.find((image) => image.briefUrl === beat.visualUrl);
    return {
      ...beat, image: ['map', 'timeline', 'comparison'].includes(beat.kind) ? null : selected ?? images[index % images.length],
      kind: beat.kind === 'document' && !selected ? 'photo' : beat.kind,
      start: starts.get(beat.startWord),
    };
  }) : images.map((image, index) => ({ kind: 'photo', image, start: index * duration / images.length }));
  return scenes.map((scene, index) => ({
    ...scene, end: scenes[index + 1]?.start ?? duration,
  }));
}

export function cueAudio(scenes, duration) {
  const rate = 24000;
  const cues = scenes.filter((scene) => sounds.has(scene.sound))
    .filter((scene, index, list) => index === 0 || scene.start - list[index - 1].start >= 0.75);
  if (!cues.length) return null;
  const wav = Buffer.alloc(44 + Math.ceil(duration * rate) * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  for (const { start, sound } of cues) {
    const sample = Math.round(start * rate);
    const length = sound === 'reveal' ? 0.22 : 0.1;
    for (let i = 0; i < rate * length && 44 + (sample + i) * 2 + 1 < wav.length; i++) {
      const time = i / rate;
      const envelope = Math.min(1, time / 0.009) * (1 - time / length) ** 2;
      const frequency = sound === 'reveal' && time > 0.08 ? 784 : 523;
      wav.writeInt16LE(Math.round(2500 * envelope * Math.sin(2 * Math.PI * frequency * time)), 44 + (sample + i) * 2);
    }
  }
  return wav;
}
