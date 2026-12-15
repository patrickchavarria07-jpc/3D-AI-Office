// Shared Gemini JSON call for the task backends (writing, coding, QA).
//
// Kept small and separate from the existing research/planner modules so new
// backends can reuse one defensive request/parse helper: JSON output mode,
// minimal thinking, error details surfaced through the error cause, and a
// defensive parse for answers wrapped in Markdown code fences.

export const geminiModel = 'gemini-3.5-flash-lite';
export const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent`;

export function field(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function parseJson(text) {
  let value = String(text ?? '').trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(value);
  if (fence?.[1]) value = fence[1].trim();
  if (!value.startsWith('{') && !value.startsWith('[')) {
    const starts = [value.indexOf('{'), value.indexOf('[')].filter((index) => index >= 0);
    if (starts.length) value = value.slice(Math.min(...starts));
  }
  return JSON.parse(value);
}

// A user-facing error for a failed Gemini-backed task. Keeps the status
// mapping consistent across backends.
export function geminiError(error) {
  if (error?.cause === 429) {
    return { status: 429, error: 'Gemini is rate limited or out of quota. Check your usage and retry.' };
  }
  if (error instanceof SyntaxError) {
    return {
      status: 502,
      error: 'Gemini returned a reply that could not be read as JSON. It may have been cut off — try a shorter or simpler request.',
    };
  }
  if (Number.isInteger(error?.cause)) {
    const detail = error.message && error.message !== 'Gemini request failed' ? ` (${error.message})` : '';
    return {
      status: 502,
      error: `Gemini rejected the request (HTTP ${error.cause})${detail}. Check your model access and quota, then retry.`,
    };
  }
  return {
    status: 502,
    error: `The request could not finish: ${error?.message || 'an unexpected error'}. Check your connection and retry.`,
  };
}

export async function geminiJSON({
  request, endpoint = geminiEndpoint, apiKey, instruction, input,
  maxTokens = 4000, timeoutMs = 90000, signal,
}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const response = await request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instruction }] },
      contents: [{ role: 'user', parts: [{ text: typeof input === 'string' ? input : JSON.stringify(input) }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: maxTokens,
        thinkingConfig: { thinkingLevel: 'MINIMAL' },
      },
    }),
  });
  if (!response.ok) {
    let detail = '';
    try {
      const errBody = await response.json();
      detail = errBody?.error?.message ? `: ${errBody.error.message}` : '';
    } catch {
      // Non-JSON error body — fall through with just the status.
    }
    throw new Error(`Gemini request failed${detail}`, { cause: response.status });
  }
  const result = await response.json();
  const text = result.candidates?.[0]?.content?.parts?.filter((part) => !part.thought)
    .map((part) => part.text ?? '').join('') ?? '';
  return parseJson(text);
}

// Attachments sent to a model: only text-ish files are inlined, capped so a
// large file cannot crowd out the request.
export function describeAttachments(attachments, maxEach = 12000, maxTotal = 48000) {
  if (!Array.isArray(attachments) || !attachments.length) return [];
  const list = [];
  let total = 0;
  for (const item of attachments.slice(0, 6)) {
    const name = field(item?.name, 160) || 'attachment';
    const text = typeof item?.text === 'string' ? item.text : '';
    if (!text.trim()) { list.push({ name, text: '' }); continue; }
    const clipped = text.slice(0, Math.min(maxEach, Math.max(0, maxTotal - total)));
    total += clipped.length;
    list.push({ name, text: clipped });
  }
  return list;
}
