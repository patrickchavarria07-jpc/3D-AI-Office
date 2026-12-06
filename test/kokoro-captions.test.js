import assert from 'node:assert/strict';
import test from 'node:test';
import { timeKokoroCaptions } from '../server/kokoro-speech.js';

test('continuous narration keeps caption boundaries ordered and accounts for the whole audio clip', () => {
  const sampleRate = 24000;
  const samples = new Float32Array(sampleRate * 3);
  samples.fill(0.3, sampleRate * 0.1, sampleRate * 0.93);
  samples.fill(0.3, sampleRate * 1.07, sampleRate * 1.94);
  samples.fill(0.3, sampleRate * 2.08, sampleRate * 2.9);
  const times = timeKokoroCaptions(['Did you know?', 'Here is one clue.', 'Here is another.'], samples, sampleRate);
  assert.ok(times.every((time) => time > 0));
  assert.ok(Math.abs(times[0] - 1) < 0.25);
  assert.ok(Math.abs(times.reduce((total, time) => total + time, 0) - 3) < 1e-8);
});
