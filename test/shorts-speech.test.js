import assert from 'node:assert/strict';
import test from 'node:test';
import { generateShortsSpeech } from '../server/shorts-speech.js';

test('energetic narration sends the script verbatim with separate voice direction', async () => {
  const script = 'Did you know? Rome built roads across an empire.';
  const bytes = Buffer.from('RIFF test audio');
  const request = async (_, options) => {
    assert.equal(options.headers['x-goog-api-key'], 'test-key');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'gemini-3.8-flash-tts');
    assert.equal(body.input[0].content[0].text, script);
    assert.equal(body.input[0].content[0].annotations[0].type, 'speech_metadata');
    assert.equal(body.generation_config.speech_config[0].voice, 'Puck');
    return Response.json({ steps: [{ type: 'model_output', content: [{ type: 'audio', data: bytes.toString('base64') }] }] });
  };
  assert.deepEqual(await generateShortsSpeech(script, 'test-key', AbortSignal.timeout(1000), request), bytes);
});
