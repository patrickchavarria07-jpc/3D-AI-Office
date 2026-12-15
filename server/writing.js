// Writing backend: letters, emails, stories, articles, essays, poems, speeches,
// and scripts. Gemini drafts the piece as JSON, the server renders it as
// Markdown (or plain text for letters/emails), stores it as an output file,
// and returns the document so the review drawer can show, copy, or download it.

import { field, geminiError, geminiJSON, describeAttachments } from './gemini-call.js';
import { outputFileName, saveOutput } from './output-files.js';

const kinds = ['letter', 'email', 'story', 'article', 'essay', 'poem', 'speech', 'script', 'document'];
const tones = ['warm', 'formal', 'casual', 'persuasive', 'playful', 'neutral'];
const lengths = ['short', 'medium', 'long'];

const lengthWords = {
  short: 'about 150–250 words',
  medium: 'about 400–600 words',
  long: 'about 900–1300 words',
};

const kindBriefs = {
  letter: 'a formal or personal letter with a salutation, body paragraphs, and a sign-off; return the salutation and sign-off as plain strings',
  email: 'an email with a short subject line, greeting, concise body, and sign-off; return the subject separately',
  story: 'a short story with a clear arc — beginning, turn, and resolution — and at least one named character',
  article: 'a well-structured article with a headline, an engaging lead, and short sections with subheadings where useful',
  essay: 'an essay with a clear thesis, developed argument in paragraphs, and a conclusion that lands the point',
  poem: 'a poem of stanzas with intentional line breaks and rhythm',
  speech: 'a speech written to be delivered aloud, with an opening hook, a clear through-line, and a strong close',
  script: 'a short script in standard screenplay-ish format (SCENE headings, character names, dialogue, and minimal stage directions)',
  document: 'a structured document with a title, summary, and clearly organized sections',
};

function renderMarkdown(doc, format) {
  const parts = [];
  if (doc.title && !['letter', 'email'].includes(format)) parts.push(`# ${doc.title}`);
  if (doc.subtitle) parts.push(`_${doc.subtitle}_`);
  if (doc.subject) parts.push(`**Subject:** ${doc.subject}`);
  if (doc.salutation) parts.push(doc.salutation);
  if (doc.body) parts.push(doc.body);
  if (Array.isArray(doc.sections) && doc.sections.length) {
    for (const section of doc.sections) {
      if (section?.heading) parts.push(`## ${section.heading}`);
      if (section?.body) parts.push(section.body);
    }
  }
  if (doc.signoff) parts.push(doc.signoff);
  return parts.filter((part) => typeof part === 'string' && part.trim()).join('\n\n').trim();
}

export async function runWriting({ body, apiKey, endpoint, request, root, signal, draft = geminiJSON }) {
  const prompt = field(body.prompt, 4000);
  if (!prompt) return { status: 400, error: 'Enter a writing prompt.' };
  const format = kinds.includes(body.kind) ? body.kind : 'document';
  const tone = tones.includes(body.tone) ? body.tone : 'neutral';
  const length = lengths.includes(body.length) ? body.length : 'medium';
  const attachments = describeAttachments(body.attachments);
  const previous = body.previous && typeof body.previous === 'object' ? body.previous : null;
  const feedback = field(body.feedback, 1200);
  const instruction = [
    'You are a careful, original writer drafting a deliverable for a task.',
    `Deliverable: ${kindBriefs[format]}.`,
    `Tone: ${tone}. Target length: ${lengthWords[length]}.`,
    'Write in your own words. Never copy passages from attached files or outside text verbatim.',
    'If attached files are provided, use them as source material (facts, names, dates) but do not quote them at length.',
    'If a previous draft and revision notes are supplied, apply the notes and return the complete revised piece.',
    'Return one JSON object with these keys:',
    'title (short title, under 100 characters),',
    'subtitle (optional, may be empty string),',
    'subject (for an email, its subject line; otherwise empty string),',
    'salutation (for a letter or email; otherwise empty string),',
    'body (the main text — for letters, emails, stories, poems, speeches, and scripts, put the whole piece here; for articles, essays, and documents, you may either use body or sections),',
    'sections (an array of { heading, body } objects for structured pieces; may be empty),',
    'signoff (for a letter or email; otherwise empty string).',
    'Do not include any key outside this list.',
  ].join(' ');

  try {
    const raw = await draft({
      request, endpoint, apiKey, instruction, signal, maxTokens: 4000,
      input: { request: prompt, format, tone, length, attachments, previous, feedback },
    });
    if (!raw || typeof raw !== 'object') throw new Error('The writer returned no draft.');
    const doc = {
      title: field(raw.title, 140),
      subtitle: field(raw.subtitle, 200),
      subject: field(raw.subject, 200),
      salutation: field(raw.salutation, 200),
      body: field(raw.body, 12000),
      sections: Array.isArray(raw.sections)
        ? raw.sections.slice(0, 12).flatMap((section) => {
          const heading = field(section?.heading, 160);
          const text = field(section?.body, 8000);
          return heading || text ? [{ heading, body: text }] : [];
        })
        : [],
      signoff: field(raw.signoff, 200),
      kind: format,
    };
    const markdown = renderMarkdown(doc, format);
    if (!markdown || markdown.length < 40) throw new Error('The writer returned an empty draft.');
    const extension = format === 'article' || format === 'essay' || format === 'document' ? 'md' : 'txt';
    const fileName = outputFileName(doc.title || prompt.slice(0, 60), extension);
    let file = null;
    if (root) {
      const fileId = await saveOutput(root, Buffer.from(markdown, 'utf8'), extension);
      file = { id: fileId, name: fileName, size: Buffer.byteLength(markdown, 'utf8') };
    }
    // The artifact is stored in browser storage, so it carries a bounded
    // preview; the full text lives in the saved output file.
    const preview = markdown.slice(0, 12000);
    const truncated = markdown.length > preview.length;
    doc.markdown = preview;
    const words = markdown.split(/\s+/).filter(Boolean).length;
    return {
      status: 201,
      artifact: {
        kind: 'writing', doc, truncated, file, words,
      },
    };
  } catch (error) {
    if (signal?.aborted) return { status: 499, error: 'Cancelled.' };
    if (error?.message && !Number.isInteger(error?.cause) && !(error instanceof SyntaxError) && error.message.startsWith('The writer')) {
      return { status: 422, error: error.message };
    }
    return geminiError(error);
  }
}
