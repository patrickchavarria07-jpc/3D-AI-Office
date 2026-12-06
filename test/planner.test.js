import assert from 'node:assert/strict';
import test from 'node:test';
import { runPlanner } from '../server/planner.js';

function fakeResponse(payload, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => payload };
}

// Build a mock `request` that returns a canned Gemini JSON payload.
function mockRequest(draft) {
  return async () => fakeResponse({
    candidates: [{ content: { parts: [{ text: JSON.stringify(draft) }] } }],
  });
}

const base = { apiKey: 'test-key', endpoint: 'https://example.test/model', request: mockRequest({}) };

test('a valid planner draft returns a normalized template', async () => {
  const request = mockRequest({
    title: 'Review the parser',
    description: 'Review what is wrong with the parser.',
    backend: 'coding',
    role: 'Coding',
    fields: {},
    confidence: 'high',
    note: 'Clear code task.',
  });
  const result = await runPlanner({ ...base, body: { prompt: 'review my parser code' }, request });
  assert.equal(result.status, 200);
  assert.equal(result.template.backend, 'coding');
  assert.equal(result.template.role, 'Coding');
  assert.equal(result.template.title, 'Review the parser');
});

test('an invalid draft returns 422 with errors and the normalized draft', async () => {
  const request = mockRequest({
    title: '', description: '', backend: 'ghost', role: 'Nope', fields: {},
  });
  const result = await runPlanner({ ...base, body: { prompt: 'do something' }, request });
  assert.equal(result.status, 422);
  assert.ok(Array.isArray(result.errors) && result.errors.length > 0);
  assert.equal(result.template.backend, 'ghost');
});

test('a role that does not serve the backend is rejected', async () => {
  const request = mockRequest({
    title: 'T', description: 'D', backend: 'research', role: 'Coding', fields: {},
  });
  const result = await runPlanner({ ...base, body: { prompt: 'x' }, request });
  assert.equal(result.status, 422);
  assert.ok(result.errors.some((message) => message.includes('Role')));
});

test('a rate-limited response returns 429', async () => {
  const request = async () => fakeResponse({ error: 'rate limited' }, { ok: false, status: 429 });
  const result = await runPlanner({ ...base, body: { prompt: 'x' }, request });
  assert.equal(result.status, 429);
  assert.ok(result.error.includes('rate limited'));
});

test('a network failure returns 502', async () => {
  const request = async () => { throw new Error('down'); };
  const result = await runPlanner({ ...base, body: { prompt: 'x' }, request });
  assert.equal(result.status, 502);
  assert.ok(result.error);
});

test('a missing prompt returns 400 without calling Gemini', async () => {
  let called = false;
  const request = async () => { called = true; return fakeResponse({}); };
  const result = await runPlanner({ ...base, body: { prompt: '   ' }, request });
  assert.equal(result.status, 400);
  assert.equal(called, false);
});

test('attachments are summarized for the planner', async () => {
  let captured;
  const request = async (url, options) => {
    captured = JSON.parse(options.body).contents[0].parts[0].text;
    return fakeResponse({ candidates: [{ content: { parts: [{ text: JSON.stringify({
      title: 'T', description: 'D', backend: 'qa', role: 'Testing', fields: {},
    }) }] } }] });
  };
  const result = await runPlanner({
    ...base,
    body: { prompt: 'review the change', attachments: [{ name: 'diff.txt', type: 'text/plain' }] },
    request,
  });
  assert.equal(result.status, 200);
  assert.ok(captured.includes('diff.txt'));
});

test('the instruction tells the planner render depends on a researched brief', async () => {
  let instruction = '';
  const request = async (url, options) => {
    const payload = JSON.parse(options.body);
    instruction = payload.systemInstruction.parts[0].text;
    return fakeResponse({ candidates: [{ content: { parts: [{ text: JSON.stringify({
      title: 'T', description: 'D', backend: 'research', role: 'Research', fields: {},
    }) }] } }] });
  };
  const result = await runPlanner({ ...base, body: { prompt: 'find ghost videos and render them' }, request });
  assert.equal(result.status, 200);
  // The pipeline rule must steer find+render prompts toward research, not render.
  assert.ok(instruction.includes('Pipeline rule'));
  assert.ok(instruction.includes('choose research'));
  assert.ok(instruction.includes('render only when'));
});

test('a find-and-render prompt is accepted as a research template', async () => {
  const request = mockRequest({
    title: 'Ghost sightings short',
    description: 'Find ghost sighting footage and produce a YouTube Short.',
    backend: 'research',
    role: 'Research',
    fields: { workflow: 'history' },
    confidence: 'high',
  });
  const result = await runPlanner({ ...base, body: { prompt: 'look for ghost sightings videos for a youtube short and render the final mp4' }, request });
  assert.equal(result.status, 200);
  assert.equal(result.template.backend, 'research');
  assert.equal(result.template.fields.workflow, 'history');
});

test('a ghost-sighting prompt is forced to the history workflow, not uap', async () => {
  // The model may wrongly pick "uap" because of the word "sighting"; the guard
  // must override it to "history" since the prompt has no UAP signal.
  const request = mockRequest({
    title: 'Ghost sighting brief',
    description: 'Look for ghost sighting videos and prepare a brief.',
    backend: 'research',
    role: 'Research',
    fields: { workflow: 'uap' },
    confidence: 'medium',
  });
  const result = await runPlanner({
    ...base,
    body: { prompt: 'Look for ghost sighting videos, gather their information, and prepare a structured brief including a script and source video details for a YouTube short 30 to 45 second video.' },
    request,
  });
  assert.equal(result.status, 200);
  assert.equal(result.template.backend, 'research');
  assert.equal(result.template.fields.workflow, 'history');
});

test('a clear UAP prompt keeps the uap workflow', async () => {
  const request = mockRequest({
    title: 'Official UAP footage',
    description: 'Find officially released UAP case footage.',
    backend: 'research',
    role: 'Research',
    fields: { workflow: 'uap' },
    confidence: 'high',
  });
  const result = await runPlanner({ ...base, body: { prompt: 'Find official UAP footage for a short' }, request });
  assert.equal(result.status, 200);
  assert.equal(result.template.fields.workflow, 'uap');
});

test('the workflow guard also applies to invalid drafts', async () => {
  const request = mockRequest({
    title: '', description: '', backend: 'research', role: 'Research', fields: { workflow: 'uap' },
  });
  const result = await runPlanner({ ...base, body: { prompt: 'ghost sighting videos brief' }, request });
  assert.equal(result.status, 422);
  assert.equal(result.template.fields.workflow, 'history');
});

test('a cryptid or bigfoot prompt stays on the history workflow', async () => {
  // "sightings" must not trigger the UAP flow, and the subject stays cryptid/bigfoot.
  const request = mockRequest({
    title: 'Cryptid sightings short',
    description: 'Research cryptid and bigfoot sightings for a short.',
    backend: 'research',
    role: 'Research',
    fields: { workflow: 'uap' },
    confidence: 'medium',
  });
  const result = await runPlanner({
    ...base,
    body: { prompt: 'Look for cryptid or bigfoot sightings, gather their information, and prepare a structured brief for a YouTube short.' },
    request,
  });
  assert.equal(result.status, 200);
  assert.equal(result.template.backend, 'research');
  assert.equal(result.template.fields.workflow, 'history');
});

test('a ghost-sighting prompt is forced to the brief style, not did-you-know', async () => {
  // A subject prompt (no fun-fact/trivia signal) must not use the trivia framing.
  const request = mockRequest({
    title: 'Ghost sighting brief',
    description: 'Prepare a structured brief about ghost sightings.',
    backend: 'research',
    role: 'Research',
    fields: { workflow: 'history', style: 'did-you-know' },
    confidence: 'medium',
  });
  const result = await runPlanner({
    ...base,
    body: { prompt: 'Look for ghost sighting videos, gather their information, and prepare a structured brief for a short.' },
    request,
  });
  assert.equal(result.status, 200);
  assert.equal(result.template.fields.workflow, 'history');
  assert.equal(result.template.fields.style, 'brief');
});

test('an explicit fun-fact prompt keeps the did-you-know style', async () => {
  const request = mockRequest({
    title: 'Did you know short',
    description: 'A Did you know fun fact short.',
    backend: 'research',
    role: 'Research',
    fields: { workflow: 'history', style: 'did-you-know' },
    confidence: 'high',
  });
  const result = await runPlanner({
    ...base,
    body: { prompt: 'Find a Did you know fun fact about an obscure invention and make a short.' },
    request,
  });
  assert.equal(result.status, 200);
  assert.equal(result.template.fields.style, 'did-you-know');
});

test('the style guard also applies to invalid drafts', async () => {
  const request = mockRequest({
    title: '', description: '', backend: 'research', role: 'Research',
    fields: { workflow: 'history', style: 'did-you-know' },
  });
  const result = await runPlanner({ ...base, body: { prompt: 'ghost sighting videos brief' }, request });
  assert.equal(result.status, 422);
  assert.equal(result.template.fields.style, 'brief');
});
