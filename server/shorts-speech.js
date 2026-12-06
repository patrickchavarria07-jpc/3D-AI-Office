const endpoint = 'https://generativelanguage.googleapis.com/v1beta/interactions';

const energeticStyle = 'An energetic short-form history storyteller. Open with immediate curiosity, give the opening question a brief beat, then speak at a brisk but clear conversational pace. Emphasize the surprise and land the final line with confidence. Sound excited and natural without shouting.';

export async function generateShortsSpeech(script, apiKey, signal, request = fetch, style = energeticStyle) {
  if (!apiKey) throw new Error('Add a key in Gemini settings to use the Energetic narrator.');
  const response = await request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey, 'Api-Revision': '2026-05-20' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
    body: JSON.stringify({
      model: 'gemini-3.8-flash-tts',
      store: false,
      input: [{ type: 'user_input', content: [{
        type: 'text', text: script,
        annotations: [{
          type: 'speech_metadata',
          style,
        }],
      }] }],
      response_format: { type: 'audio', mime_type: 'audio/wav' },
      generation_config: { speech_config: [{ voice: 'Puck' }] },
    }),
  });
  if (!response.ok) throw new Error(response.status === 429
    ? 'Gemini narration reached its rate or quota limit. Retry later or choose the local voice.'
    : 'Gemini narration failed. Check your key and TTS model access or choose the local voice.');
  const result = await response.json();
  const audio = result.steps?.filter((step) => step.type === 'model_output')
    .flatMap((step) => step.content ?? []).findLast((part) => part.type === 'audio');
  if (typeof audio?.data !== 'string' || audio.data.length > 12_000_000) {
    throw new Error('Gemini returned no usable narration. Retry or choose the local voice.');
  }
  return Buffer.from(audio.data, 'base64');
}
