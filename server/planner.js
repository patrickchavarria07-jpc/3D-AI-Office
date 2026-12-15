// The planner reads a free-form task prompt (and any attached files) and
// proposes a structured task template: which backend should run it, the bot
// role that owns it, a title, a refined prompt, and any backend-specific
// fields. It is a classification + templating layer only — it never executes
// the work. The result is validated against the shared template schema before
// it is sent back, so the UI and saved presets always agree on the shape.

import { backendChoices } from '../src/backends.js';
import { validateTaskTemplate } from '../src/task-template.js';

function field(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function describeAttachments(attachments) {
  if (!Array.isArray(attachments) || !attachments.length) return 'No files were attached.';
  return `Attached files: ${attachments.slice(0, 12).map((item) =>
    `${item.name}${item.type ? ` (${item.type})` : ''}`).join(', ')}.`;
}

function buildInstruction(backends) {
  const lines = [
    'You are the planner for an office of AI agents. Read the user prompt and',
    'decide which backend system should handle the work, then propose a task template.',
    'You only assign work to a backend that exists. Never invent a backend.',
    '',
    'Available backends (id — roles — template fields — what it does):',
    ...backends.map((backend) => {
      const fields = backend.fields.map((name) => {
        const options = backend.options?.[name];
        return Array.isArray(options) ? `${name} (${options.join('|')})` : name;
      });
      return `- ${backend.id}: roles ${backend.roles.join('/')}; fields ${fields.length ? fields.join(', ') : 'none'}; ${backend.note}`;
    }),
    '',
    'Decide the backend from the intent of the prompt:',
    '- Writing prose for its own sake — a letter, email, story, article, essay, poem, speech, script, or document — -> writing.',
    '- Sourcing real pictures, photos, illustrations, or images to show or use -> images.',
    '- Researching a topic, gathering sources, drafting a brief, or finding, sourcing, or looking for content for a Short/video -> research.',
    '- Rendering or producing a video -> render (set fields.narration to "kokoro", "energetic", "local", or "none").',
    '- Writing, fixing, refactoring, or explaining code -> coding (set fields.language when the prompt names one).',
    '- Running or writing tests -> testing.',
    '- Reviewing a change for correctness, bugs, or risk -> qa.',
    '- If the prompt is a general request with no clear backend, still pick the closest one.',
    '',
    'Writing vs research: a request to write a letter, email, story, article, essay, poem, speech, script, or document is',
    'ALWAYS writing — research is only for a sourced video brief (sources, credits, visuals, and a Short/video). A request',
    'for pictures/photos/illustrations/"images of X" with no video brief is images, not research.',
    '',
    'Pipeline rule: rendering depends on a researched brief. If the prompt asks to find, source,',
    'look for, or gather footage or content and then render or produce a final video, choose research.',
    'The render stage runs only after the brief is approved, never as a standalone first step.',
    'Choose render only when the content or brief is already provided and the sole task is to',
    'render it into a video.',
    '',
    'For research, set fields.workflow to "history" for every topic except officially',
    'released UFO/UAP case footage. The "uap" workflow applies ONLY to prompts explicitly',
    'about officially released UFO/UAP case videos — mentions of UFO, UAP, unidentified',
    'aerial phenomena, DVIDS, AARO, or official government releases. Ghost sightings,',
    'historical, paranormal, mythological, or any other subject is always "history",',
    'even when the word "sighting" appears.',
    '',
    'Set fields.style for research. Use "did-you-know" ONLY when the prompt explicitly asks',
    'for "Did you know?" facts, fun facts, trivia, or surprising facts. For every other',
    'research prompt — including ghost sightings, cryptids, or any subject — use "brief",',
    'which produces a structured brief written for the subject rather than a trivia fact.',
    '',
    'For writing, set fields.kind to the piece type (letter, email, story, article, essay, poem, speech,',
    'script, or document; default document), fields.tone when the prompt implies one, and fields.length',
    '("short", "medium", or "long"; default medium).',
    '',
    'For images, set fields.query to a concrete Wikimedia Commons search phrase (2–5 words, no quotes)',
    'and fields.count (1–8, default 4).',
    '',
    'Return one JSON object with exactly these keys:',
    'title (a short title under 80 characters),',
    'description (a clear task prompt under 2000 characters that captures the intent; keep the user wording when it is already clear),',
    'backend (one of the ids above),',
    'role (one of the roles that backend serves),',
    'fields (an object with only the fields that backend declares; omit a field when unsure),',
    'confidence ("high", "medium", or "low"),',
    'note (a short reason for the choice, under 280 characters).',
    'Do not include any key outside this list.',
  ];
  return lines.join(' ');
}

async function draftJSON(request, endpoint, apiKey, instruction, input) {
  const response = await request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instruction }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: 1200,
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
    throw new Error(`Planner request failed${detail}`, { cause: response.status });
  }
  const result = await response.json();
  const text = result.candidates?.[0]?.content?.parts?.filter((part) => !part.thought)
    .map((part) => part.text ?? '').join('') ?? '';
  return JSON.parse(text);
}

// The "uap" research workflow is reserved for officially released UFO/UAP case
// footage. The model can confuse any "sighting" topic (ghosts, etc.) with UAP,
// so the workflow is re-checked against the prompt here. Only a clear UAP signal
// keeps "uap"; everything else is forced to "history".
const uapSignals = ['ufo', 'uap', 'unidentified', 'dvids', 'aaro', 'official release',
  'official footage', 'uap case', 'unidentified aerial', 'unidentified object'];

function workflowForPrompt(prompt, chosen) {
  const text = prompt.toLowerCase();
  const hasUapSignal = uapSignals.some((signal) => text.includes(signal));
  if (chosen === 'uap' && hasUapSignal) return 'uap';
  return 'history';
}

// The "did-you-know" style is reserved for prompts that explicitly ask for
// trivia/fun facts. Anything else — ghosts, cryptids, general research — is a
// structured "brief". Re-check the model's choice so a ghost prompt never gets
// the trivia framing just because the history engine defaults to it.
const funFactSignals = ['did you know', 'fun fact', 'trivia', 'surprising fact', 'fun facts'];

function styleForPrompt(prompt, chosen) {
  const text = prompt.toLowerCase();
  if (chosen === 'did-you-know' && funFactSignals.some((signal) => text.includes(signal))) return 'did-you-know';
  return 'brief';
}

export async function runPlanner({ body, apiKey, endpoint, request }) {
  const prompt = field(body.prompt, 2000);
  if (!prompt) return { status: 400, error: 'Enter a prompt to plan a task.' };
  const attachments = Array.isArray(body.attachments) ? body.attachments
    .slice(0, 12)
    .map((item) => ({ name: field(item?.name, 160), type: field(item?.type, 80), size: Number(item?.size) || 0 }))
    .filter((item) => item.name) : [];
  const backends = backendChoices();
  try {
    const draft = await draftJSON(request, endpoint, apiKey, buildInstruction(backends), {
      prompt,
      ...(attachments.length ? { attachments } : {}),
    });
    const { ok, errors, template } = validateTaskTemplate(draft);
    // Override the workflow deterministically so a ghost-sighting prompt never
    // routes into the UAP pipeline just because the word "sighting" appears.
    if (template.backend === 'research') {
      template.fields.workflow = workflowForPrompt(prompt, template.fields.workflow);
      template.fields.style = styleForPrompt(prompt, template.fields.style);
    }
    if (ok) return { status: 200, template };
    // Return the normalized draft with the validation errors so the UI can
    // show what the planner produced and what to fix.
    return { status: 422, errors, template };
  } catch (error) {
    if (error.cause === 429) {
      return { status: 429, error: 'Gemini is rate limited or out of quota. Check your usage and retry.' };
    }
    const detail = (error.message && error.message !== 'Planner request failed')
      ? ` (${error.message})` : '';
    return { status: 502, error: `The planner could not finish${detail}. Check Gemini settings and your connection, then retry.` };
  }
}
