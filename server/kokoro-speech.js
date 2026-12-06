import { resolve } from 'node:path';
import { existsSync } from 'node:fs';

const modelId = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let loading;

function loadKokoro() {
  const localModel = resolve('.shorts-media/kokoro-model');
  const model = process.env.KOKORO_MODEL_DIR ||
    (existsSync(resolve(localModel, 'onnx/model_quantized.onnx')) ? localModel : modelId);
  loading ??= import('kokoro-js').then(({ KokoroTTS }) => KokoroTTS.from_pretrained(
    model,
    { device: 'cpu', dtype: 'q8' },
  )).catch((error) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export async function generateKokoroSpeech(text, signal) {
  signal.throwIfAborted();
  try {
    const model = await loadKokoro();
    signal.throwIfAborted();
    const audio = await model.generate(text, { voice: 'af_heart', speed: 1.08 });
    signal.throwIfAborted();
    if (!audio.audio?.length || !audio.sampling_rate) throw new Error('No speech samples returned.');
    return { wav: Buffer.from(audio.toWav()), samples: audio.audio, sampleRate: audio.sampling_rate };
  } catch (error) {
    signal.throwIfAborted();
    console.error('Kokoro narration failed', error.message);
    throw new Error('Kokoro could not generate narration. Check the local model setup or try again with an internet connection for the first download.');
  }
}

export function timeKokoroCaptions(lines, samples, sampleRate) {
  if (!lines.length) return [];
  const window = Math.max(1, Math.round(sampleRate * 0.02));
  const levels = [];
  let peak = 0;
  for (let start = 0; start < samples.length; start += window) {
    let energy = 0;
    const end = Math.min(start + window, samples.length);
    for (let i = start; i < end; i++) energy += samples[i] ** 2;
    const level = Math.sqrt(energy / (end - start));
    levels.push(level);
    peak = Math.max(peak, level);
  }
  const activity = [0];
  for (const level of levels) activity.push(activity.at(-1) + (level > peak * 0.035 ? 1 : 0.18));
  const weights = lines.map((line) => line.split(/\s+/).reduce((total, word) =>
    total + 0.75 + 0.23 * Math.min(12, word.replace(/[^\p{L}\p{N}]/gu, '').length), 0));
  const totalWeight = weights.reduce((total, weight) => total + weight, 0);
  const boundaries = [0];
  let textWeight = 0;
  let cursor = 0;
  for (const weight of weights.slice(0, -1)) {
    textWeight += weight;
    const target = activity.at(-1) * textWeight / totalWeight;
    while (cursor < levels.length - 1 && activity[cursor] < target) cursor++;
    const min = Math.max(1, cursor - 7, Math.ceil(boundaries.at(-1) * sampleRate / window) + 1);
    const max = Math.min(levels.length - 1, cursor + 7);
    let selected = Math.min(max, Math.max(min, cursor));
    const score = (index) => levels[index] / (peak || 1) + 0.035 * Math.abs(index - cursor);
    for (let index = min; index <= max; index++) {
      if (score(index) < score(selected)) selected = index;
    }
    boundaries.push(Math.max(boundaries.at(-1), selected * window / sampleRate));
  }
  boundaries.push(samples.length / sampleRate);
  return lines.map((_, index) => boundaries[index + 1] - boundaries[index]);
}
