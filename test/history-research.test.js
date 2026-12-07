import assert from 'node:assert/strict';
import test from 'node:test';
import { runHistoryResearch } from '../server/history-research.js';

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/mock:generateContent';
const ideas = ['Roman concrete', 'Antikythera mechanism', 'The Loch Ness hoax'].map((topic) => ({
  topic, query: topic, visualQuery: topic,
}));
const draft = {
  title: 'A historical curiosity', hook: 'Here is the surprising part.', script: 'A test narration.',
  take: 'A test narration with a clear point.',
  shots: ['Show the artifact', 'Show a different view'], sourceIndexes: [0, 1], visualIndexes: [0, 1],
};

function fixture(options = {}) {
  const requests = [];
  const instructions = [];
  const request = async (url, init) => {
    const address = new URL(url);
    if (url === endpoint) {
      const payload = JSON.parse(init.body);
      instructions.push(payload.systemInstruction?.parts?.[0]?.text ?? '');
      const input = JSON.parse(payload.contents[0].parts[0].text);
      requests.push(input);
      if (options.geminiStatus) {
        return new Response(JSON.stringify({ error: 'mock failure' }), { status: options.geminiStatus });
      }
      // Suffix the topic so each brief in a batch carries its own hook, the
      // way Gemini writes per-topic hooks, and intra-batch duplicate checks
      // see distinct briefs.
      const output = input.sources ? {
        ...draft, ...options.draft,
        hook: `${options.draft?.hook ?? draft.hook} About ${input.topic}.`,
      } : ideas;
      let text = JSON.stringify(output);
      if (options.badJson) text = 'this is not valid json';
      if (options.wrap) text = '```json\n' + text + '\n```';
      return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
    }
    assert.equal(init.headers['x-goog-api-key'], undefined);
    if (address.hostname === 'en.wikipedia.org') return Response.json({
      query: { pages: [{ title: 'Overview', fullurl: 'https://en.wikipedia.org/wiki/Example', extract: options.excerpt ?? 'Overview evidence.' }] },
    });
    if (address.hostname === 'api.crossref.org') return Response.json({
      message: { items: [{ title: ['Research paper'], URL: 'https://doi.org/10.0000/example', abstract: '<p>Research evidence.</p>' }] },
    });
    if (address.hostname === 'www.reddit.com') {
      if (options.communityBlock) return new Response('blocked', { status: 403 });
      const sub = (address.pathname.match(/^\/r\/([^/]+)/) || [])[1] || 'Paranormal';
      const posts = options.community ?? [{ title: 'A haunted house sighting', selftext: 'I saw a figure in the hallway at 3am.', permalink: `/r/${sub}/comments/abc/a_haunted_house_sighting/` }];
      return Response.json({ data: { children: posts.map((post) => ({ data: post })) } });
    }
    if (address.hostname === 'archive.org') {
      if (options.archiveBlock) return new Response('blocked', { status: 403 });
      // Video search hits /metadata/{id} for file details; the text archive
      // search hits /advancedsearch.php without a movies qualifier.
      if (address.pathname.startsWith('/metadata/')) {
        return Response.json({
          metadata: { licenseurl: 'https://creativecommons.org/publicdomain/zero/1.0/', creator: 'Internet Archive', title: 'A ghost film' },
          files: options.archiveVideoFiles ?? [{ name: 'ghost-film.mp4', format: 'MPEG4', size: '5000000', length: '120' }],
        });
      }
      const q = address.searchParams.get('q') ?? '';
      if (q.includes('mediatype:(movies)')) {
        if (options.noVideo) return Response.json({ response: { docs: [] } });
        return Response.json({ response: { docs: options.archiveVideo ?? [{ identifier: 'ghost-film-1', title: 'A ghost film', creator: 'Internet Archive' }] } });
      }
      const docs = options.archive ?? [{ identifier: 'ghost-archive-1', title: 'Archived ghost reports', description: 'A collection of documented haunting accounts.' }];
      return Response.json({ response: { docs } });
    }
    assert.equal(address.hostname, 'commons.wikimedia.org');
    if (options.useImageFallback && address.searchParams.get('gsrsearch').includes('filetype:bitmap')) {
      return Response.json({ query: { pages: [] } });
    }
    return Response.json({ query: { pages: ['Artifact', 'Excavation'].map((name) => ({
      title: `File:${name}.jpg`,
      imageinfo: [{
        mime: 'image/jpeg', descriptionurl: `https://commons.wikimedia.org/wiki/File:${name}.jpg`,
        extmetadata: {
          LicenseShortName: { value: options.license ?? 'CC BY 4.0' }, Artist: { value: '<b>Jane Doe</b>' },
        },
      }],
    })) } });
  };
  return { requests, instructions, request };
}

test('weekly research skips archived topics and saves only source and visual records returned by the APIs', async () => {
  const { request, requests } = fixture({ draft: { sources: [{ url: 'https://invented.example' }] } });
  const result = await runHistoryResearch({
    body: { prompt: 'Historical fun facts', topics: ['roman concrete'], style: 'did-you-know' }, apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.briefs.map(({ topic }) => topic), ['Antikythera mechanism', 'The Loch Ness hoax']);
  assert.equal(result.briefs[0].sources[1].url, 'https://doi.org/10.0000/example');
  assert.equal(result.briefs[0].visuals[0].credit, 'Jane Doe');
  assert.equal(result.briefs[0].visuals.length, 2);
  assert.equal(result.briefs[0].script, 'Did you know? A test narration.');
  assert.equal(result.briefs[0].hook, 'Did you know? Here is the surprising part. About Antikythera mechanism.');
  assert.equal(result.briefs[0].take, 'A test narration with a clear point.');
  assert.equal(requests[1].sources[1].excerpt, 'Research evidence.');
});

test('idea generation is anchored to the user prompt subject', async () => {
  const { request, instructions } = fixture();
  await runHistoryResearch({
    body: { prompt: 'ghost sighting videos and ghost folklore for a short' },
    apiKey: 'test-key', endpoint, request,
  });
  // The first Gemini call generates candidate topics; its instruction must
  // steer the model to explore the prompt subject, not unrelated history.
  const ideasInstruction = instructions[0];
  assert.ok(ideasInstruction.includes('prompt'));
  assert.ok(ideasInstruction.toLowerCase().includes('research direction'));
  assert.ok(ideasInstruction.toLowerCase().includes('stay on the prompt subject'));
  assert.ok(ideasInstruction.toLowerCase().includes('never drift'));
});

test('research parses Gemini JSON even when the model wraps it in code fences', async () => {
  const { request } = fixture({ wrap: true });
  const result = await runHistoryResearch({ body: { prompt: 'History' }, apiKey: 'test-key', endpoint, request });
  assert.equal(result.status, 200);
  assert.equal(result.briefs.length, 2);
});

test('a Gemini error response reports the status instead of a generic message', async () => {
  const { request } = fixture({ geminiStatus: 400 });
  const result = await runHistoryResearch({ body: { prompt: 'History' }, apiKey: 'test-key', endpoint, request });
  assert.equal(result.status, 502);
  assert.match(result.error, /HTTP 400/);
  assert.doesNotMatch(result.error, /could not finish\. Check Gemini settings/);
});

test('a non-JSON Gemini response reports a parse error instead of a generic message', async () => {
  const { request } = fixture({ badJson: true });
  const result = await runHistoryResearch({ body: { prompt: 'History' }, apiKey: 'test-key', endpoint, request });
  assert.equal(result.status, 502);
  assert.match(result.error, /could not be read as JSON/);
  assert.doesNotMatch(result.error, /could not finish\. Check Gemini settings/);
});

test('a revision returns one brief and sends the original brief and editorial feedback to Gemini', async () => {
  const { request, requests } = fixture();
  const original = await runHistoryResearch({ body: { prompt: 'History' }, apiKey: 'test-key', endpoint, request });
  const previous = { ...original.briefs[0], visuals: original.briefs[0].visuals.slice(0, 1) };
  requests.length = 0;
  const feedback = 'Make the opening more specific.';
  const revised = await runHistoryResearch({ body: { prompt: 'History', previous, feedback }, apiKey: 'test-key', endpoint, request });
  assert.equal(revised.status, 200);
  assert.equal(revised.briefs.length, 1);
  assert.equal(requests[1].previous.topic, previous.topic);
  assert.equal(requests[1].feedback, feedback);
});

test('expanding a legacy brief keeps its story and adds two usable images', async () => {
  const { request } = fixture();
  const original = await runHistoryResearch({ body: { prompt: 'History' }, apiKey: 'test-key', endpoint, request });
  const previous = { ...original.briefs[1], title: 'My approved title', visuals: original.briefs[1].visuals.slice(0, 1) };
  const revised = await runHistoryResearch({
    body: { prompt: 'History', previous, feedback: 'Find more images', addImages: true },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(revised.status, 200);
  assert.equal(revised.briefs[0].topic, previous.topic);
  assert.equal(revised.briefs[0].title, previous.title);
  assert.equal(revised.briefs[0].script, previous.script);
  assert.equal(revised.briefs[0].visuals.length, 2);
});

test('a draft cannot count the same image twice', async () => {
  const { request } = fixture({ noVideo: true, draft: { visualIndexes: [0, 0] } });
  const result = await runHistoryResearch({ body: { prompt: 'History' }, apiKey: 'test-key', endpoint, request });
  assert.equal(result.status, 502);
  assert.match(result.error, /at least two distinct licensed images/);
});

test('research falls back to article-title image search and resumes a partially verified batch', async () => {
  const { request } = fixture({ useImageFallback: true });
  const first = await runHistoryResearch({
    body: { prompt: 'History', topics: ['Roman concrete', 'Antikythera mechanism'] }, apiKey: 'test-key', endpoint, request,
  });
  assert.equal(first.status, 502);
  assert.equal(first.pending.length, 1);
  const second = await runHistoryResearch({
    body: { prompt: 'History', pending: first.pending, attemptedTopics: first.attemptedTopics },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(second.status, 200);
  assert.deepEqual(second.briefs.map(({ topic }) => topic), ['The Loch Ness hoax', 'Roman concrete']);
});

test('research rejects scripts that copy a long passage from the evidence', async () => {
  const excerpt = 'The runners started at noon on an unpaved road outside the city gates before turning north.';
  const { request } = fixture({ excerpt, draft: { script: `Did you know? ${excerpt}` } });
  const result = await runHistoryResearch({ body: { prompt: 'History' }, apiKey: 'test-key', endpoint, request });
  assert.equal(result.status, 502);
  assert.deepEqual(result.pending, []);
});

test('research fails when the available visuals lack a supported license', async () => {
  const { request } = fixture({ noVideo: true, license: 'All rights reserved' });
  const result = await runHistoryResearch({ body: { prompt: 'History' }, apiKey: 'test-key', endpoint, request });
  assert.equal(result.status, 502);
  assert.match(result.error, /at least two distinct licensed images/);
});

test('brief style does not force the "Did you know?" trivia opening', async () => {
  const { request } = fixture({ draft: { hook: 'A structured hook about the subject.', script: 'A subject-focused narration.' } });
  const result = await runHistoryResearch({
    body: { prompt: 'Ghost sightings in old houses', topics: ['hauntings'], style: 'brief' },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  assert.ok(result.briefs.length > 0);
  for (const brief of result.briefs) {
    assert.ok(brief.hook && !brief.hook.startsWith('Did you know?'), `hook should not start with Did you know?, got: ${brief.hook}`);
    assert.ok(brief.script && !brief.script.startsWith('Did you know?'), `script should not start with Did you know?, got: ${brief.script}`);
  }
});

test('research rotates the trivia opener against recent uploads and across the batch', async () => {
  const { request } = fixture();
  const result = await runHistoryResearch({
    body: { prompt: 'History', style: 'did-you-know', recentOpeners: ['Did you know?'] },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  assert.equal(result.briefs.length, 2);
  assert.ok(result.briefs[0].hook.startsWith('Here is a fact most people miss:'), result.briefs[0].hook);
  assert.ok(result.briefs[0].script.startsWith('Here is a fact most people miss:'), result.briefs[0].script);
  // The second brief in the batch rotates again instead of reusing the opener.
  assert.ok(result.briefs[1].hook.startsWith('Most people get this detail wrong:'), result.briefs[1].hook);
});

test('fresh briefs require an editorial take the narration can deliver', async () => {
  const { request } = fixture({ draft: { take: '' } });
  const result = await runHistoryResearch({ body: { prompt: 'History' }, apiKey: 'test-key', endpoint, request });
  assert.equal(result.status, 502);
  assert.deepEqual(result.pending, []);
});

test('research appends the take when the model leaves it out of the narration', async () => {
  const { request } = fixture({ draft: { take: 'The forgotten aqueduct still carries water today.' } });
  const result = await runHistoryResearch({
    body: { prompt: 'History', style: 'brief' }, apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  for (const brief of result.briefs) {
    assert.ok(brief.script.endsWith('The forgotten aqueduct still carries water today.'), brief.script);
    assert.ok(!brief.script.startsWith('Did you know?'), brief.script);
  }
});

test('research rejects hooks that repeat recent uploads', async () => {
  // Pin the draft hook so both batch candidates collide with the recent hook's
  // first eight words; every candidate is then rejected as a repeat.
  const repeated = 'Here is the surprising part. About Roman concrete.';
  const { request } = fixture({ draft: { hook: repeated } });
  const result = await runHistoryResearch({
    body: { prompt: 'History', recentHooks: [repeated] },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 502);
  assert.deepEqual(result.pending, []);
});

test('research searches community and archive sources and includes them as evidence', async () => {
  const { request, requests } = fixture({
    community: [{ title: 'A haunted house sighting', selftext: 'I saw a figure in the hallway at 3am.', permalink: '/r/Paranormal/comments/abc/a_haunted_house_sighting/' }],
    archive: [{ identifier: 'ghost-archive-1', title: 'Archived ghost reports', description: 'A collection of documented haunting accounts.' }],
  });
  const result = await runHistoryResearch({
    body: { prompt: 'Ghost sightings in old houses', topics: ['hauntings'], style: 'brief' },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  // The drafting call receives the merged source list; community + archive must be present.
  const draftingSources = requests[1].sources;
  assert.ok(draftingSources.some((s) => s.url.includes('reddit.com')), 'a Reddit community source should be included');
  assert.ok(draftingSources.some((s) => s.url.includes('archive.org')), 'an archive source should be included');
  assert.ok(draftingSources.some((s) => s.url.includes('wikipedia.org')), 'the Wikipedia source should still be present');
});

test('research degrades gracefully when community and archive sources are blocked', async () => {
  // Reddit/archive returning 403 must not fail the research; the engine falls
  // back to Wikipedia + Crossref and still produces briefs.
  const { request, requests } = fixture({ communityBlock: true, archiveBlock: true });
  const result = await runHistoryResearch({
    body: { prompt: 'Ghost sightings in old houses', topics: ['hauntings'], style: 'brief' },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  assert.ok(result.briefs.length > 0);
  const draftingSources = requests[1].sources;
  assert.ok(!draftingSources.some((s) => s.url.includes('reddit.com')), 'no Reddit source when blocked');
  assert.ok(!draftingSources.some((s) => s.url.includes('archive.org')), 'no archive source when blocked');
  assert.ok(draftingSources.some((s) => s.url.includes('wikipedia.org')), 'Wikipedia source still present');
});

test('research produces an archive-video brief when a public-domain clip is found', async () => {
  const { request } = fixture({ draft: { script: 'A sighting story narration.', hook: 'A hook about the sighting.' } });
  const result = await runHistoryResearch({
    body: { prompt: 'Ghost sightings in old houses', topics: ['hauntings'], style: 'brief' },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  assert.ok(result.briefs.length > 0);
  const videoBrief = result.briefs.find((brief) => brief.kind === 'archive-video');
  assert.ok(videoBrief, 'at least one brief should render around an archive video clip');
  assert.equal(videoBrief.footage.media, 'https://archive.org/download/ghost-film-1/ghost-film.mp4');
  assert.equal(videoBrief.footage.license, 'https://creativecommons.org/publicdomain/zero/1.0/');
  assert.ok(videoBrief.footage.length > 0, 'the clip length should be recorded');
});

test('research falls back to a still-image brief when no archive video is found', async () => {
  // No public-domain MP4: archiveVideoSearch returns [], so briefs stay image-based.
  const { request } = fixture({ archiveVideoFiles: [{ name: 'no-video.txt', format: 'Text' }] });
  const result = await runHistoryResearch({
    body: { prompt: 'Ghost sightings in old houses', topics: ['hauntings'], style: 'brief' },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  assert.ok(result.briefs.length > 0);
  assert.ok(result.briefs.every((brief) => brief.kind !== 'archive-video'));
});

test('research applies the listicle format to the drafting instruction and brief', async () => {
  const { request, instructions } = fixture({ draft: { script: '1) First item. 2) Second item.', hook: 'Top 5 list.' } });
  const result = await runHistoryResearch({
    body: { prompt: 'Top 5 mysterious places', topics: ['mysteries'], style: 'brief', format: 'listicle' },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  // The drafting instruction must tell the model to write a numbered list.
  assert.ok(instructions[1].includes('numbered list'), 'listicle drafting instruction should mention a numbered list');
  assert.ok(result.briefs.some((brief) => brief.format === 'listicle'), 'brief should carry the listicle format');
});

test('research applies the comparison format to the drafting instruction', async () => {
  const { request, instructions } = fixture({ draft: { script: 'Comparing two sides.', hook: 'Two sides compared.' } });
  const result = await runHistoryResearch({
    body: { prompt: 'Cats versus dogs', topics: ['pets'], style: 'brief', format: 'comparison' },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  assert.ok(instructions[1].includes('comparison of two sides'), 'comparison drafting instruction should mention two sides');
  assert.ok(result.briefs.some((brief) => brief.format === 'comparison'));
});

test('research applies the timeline format and defaults unknown formats to standard', async () => {
  const { request, instructions } = fixture({ draft: { script: 'First event, then the next.', hook: 'A story in order.' } });
  const result = await runHistoryResearch({
    body: { prompt: 'The fall of Rome', topics: ['rome'], style: 'brief', format: 'timeline' },
    apiKey: 'test-key', endpoint, request,
  });
  assert.equal(result.status, 200);
  assert.ok(instructions[1].includes('chronological story'), 'timeline drafting instruction should mention chronology');
  assert.ok(result.briefs.some((brief) => brief.format === 'timeline'));

  const { request: req2, instructions: instr2 } = fixture({ draft: { script: 'A plain narration.', hook: 'A hook.' } });
  const standard = await runHistoryResearch({
    body: { prompt: 'Some subject', topics: ['subject'], style: 'brief', format: 'nonsense' },
    apiKey: 'test-key', endpoint, request: req2,
  });
  assert.equal(standard.status, 200);
  assert.ok(!instr2[1].includes('numbered list'));
  assert.ok(standard.briefs.every((brief) => brief.format === 'standard'));
});
