import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTimeline, captionSegments, cueAudio, makeStoryboard } from '../server/shorts-storyboard.js';

const first = { url: 'https://commons.wikimedia.org/wiki/File:Test.jpg', document: true };
const second = { url: 'https://commons.wikimedia.org/wiki/File:Photo.jpg' };
const stLouis = { name: 'St. Louis', lat: 38.63, lon: -90.20, sourceUrl: 'https://en.wikipedia.org/wiki/St._Louis' };
const brief = {
  script: 'Did you know? The archives remember this race. It happened in St. Louis. The finish surprised the crowds.',
  sources: [{ url: stLouis.sourceUrl }], visuals: [first, second],
};
const suggestions = [
  { kind: 'document', cue: 'Did you know?', visualIndex: 0 },
  { kind: 'map', cue: 'It happened in', locationIndex: 0, sound: 'reveal' },
  { kind: 'photo', cue: 'The finish surprised', visualIndex: 1 },
];

test('storyboard aligns sourced shots to narration segments and adds a timed cue', () => {
  const storyboard = makeStoryboard(brief, suggestions, [first, second], [stLouis]);
  assert.deepEqual(storyboard.map(({ kind }) => kind), ['document', 'map', 'photo']);
  assert.deepEqual(storyboard[1].location, stLouis);
  const captions = captionSegments(brief.script, storyboard);
  assert.equal(captions.find(({ startWord }) => startWord === storyboard[1].startWord).text, 'It happened in St. Louis.');
  const scenes = buildTimeline(storyboard, captions, captions.map(() => 1), captions.length + 0.5, [
    { briefUrl: first.url, name: 'document.jpg' }, { briefUrl: second.url, name: 'photo.jpg' },
  ]);
  assert.equal(scenes[0].image.name, 'document.jpg');
  assert.equal(scenes[1].start, 2);
  assert.equal(scenes[2].end, captions.length + 0.5);
  const cue = cueAudio(scenes, scenes[2].end);
  assert.ok(cue.subarray(44, 44 + 2 * 48000).every((sample) => sample === 0));
  assert.ok(cue.subarray(44 + 2 * 48000).some((sample) => sample !== 0));
});

test('unsupported location and document beats fall back to photos', () => {
  const storyboard = makeStoryboard({ ...brief, sources: [] }, suggestions, [second, first], [stLouis]);
  assert.deepEqual(storyboard.map(({ kind }) => kind), ['photo', 'photo', 'photo']);
  assert.equal(storyboard[1].location, undefined);
});

test('a sourced comparison becomes a graphic and an unsourced timeline falls back', () => {
  const entries = [{ label: 'Before', detail: 'First condition' }, { label: 'After', detail: 'Second condition' }];
  const storyboard = makeStoryboard(brief, [
    { kind: 'comparison', cue: 'Did you know?', entries, sourceIndex: 0 },
    { kind: 'timeline', cue: 'It happened in', entries },
  ], [first, second], [], brief.sources);
  assert.equal(storyboard[0].kind, 'comparison');
  assert.deepEqual(storyboard[0].entries, entries);
  assert.equal(storyboard[1].kind, 'photo');
});
