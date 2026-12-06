import assert from 'node:assert/strict';
import test from 'node:test';
import { getUapRelease, runUapResearch } from '../server/uap-research.js';

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/test:generateContent';
const player = 'https://d34w7g4gy10iej.cloudfront.net/video/2503/DOD_123456/DOD_123456.mp4';
const page = `<meta property="og:description" content="Official case notes" /><source src="${player}">PUBLIC DOMAIN &nbsp;`;

test('UAP research uses official releases and never takes media URLs or trim points from Gemini', async () => {
  const request = async (url, options) => {
    if (url !== endpoint) return new Response(page);
    const payload = JSON.parse(options.body);
    const input = JSON.parse(payload.contents[0].parts[0].text);
    assert.ok(!input.releases.some(({ id }) => id === '956683'));
    const drafts = input.releases.slice(0, 2).map(({ id, title }) => ({
      id, title, question: 'What was recorded?', explanation: 'The source clip shows the observation under review.',
      setup: 'Did you know? A government archive released this case footage.', closing: 'Details remain uncertain.',
      url: 'https://example.com/invalid.mp4', start: 500,
    }));
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(drafts) }] } }] });
  };
  const result = await runUapResearch({ body: { topics: ['DVIDS 956683'] }, apiKey: 'test-key', endpoint, request });
  assert.equal(result.status, 200);
  assert.equal(result.briefs.length, 2);
  for (const { footage } of result.briefs) {
    assert.match(footage.url, /^https:\/\/www\.dvidshub\.net\/video\//);
    assert.ok(footage.end - footage.start <= 10);
    assert.equal(footage.preview, player);
  }
  assert.ok(result.briefs.every(({ replay, footage, question }) =>
    question && replay.freezeAt >= footage.start && replay.freezeAt < footage.end && replay.marker === null));
});

test('UAP releases require the official public-domain label and a DVIDS player URL', async () => {
  await assert.rejects(getUapRelease('956683', async () => new Response(page.replace('PUBLIC DOMAIN &nbsp;', ''))), /public-domain label/);
  await assert.rejects(getUapRelease('956683', async () => new Response(page.replace(player, 'https://example.com/fake.mp4'))), /public-domain label/);
  await assert.rejects(getUapRelease('unknown', async () => assert.fail('unexpected network call')), /outside the supported/);
});
