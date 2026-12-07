export const minimumShortsImages = 2;
export const targetShortsImages = 4;
export const uapPrompt = 'Find two officially released UFO/UAP case videos for Shorts. Give each episode one specific question. Write an original setup that opens with a fresh hook — the opener rotates each episode — then plan the credited clip and a narrated replay explaining the key detail. Close with the official assessment or what remains unknown.';

export const historyPrompt = 'Find two surprising, well-documented historical stories for 30–45 second YouTube Shorts. Ask one specific question per episode and give viewers a clear takeaway. Write an original script that opens with a fresh hook — the opener rotates each episode — and closes on an original editorial take about what people usually get wrong, backed by at least two credible sources. Aim for four or five useful licensed visuals, with two as the minimum. Look for archival documents, maps, illustrations, and surviving objects. Use a sourced timeline or comparison when it would explain more than another photo. Give each narration beat a purpose and a source, let readable visuals hold, and flag disputed claims. Avoid topics in the archive.';

export const listiclePrompt = 'Make a Top 5 list Short about the research subject for a 30–45 second YouTube Short. Research the subject and find five distinct, well-documented items worth ranking. Write an original narration that runs as a numbered list — “1) …” through “5) …” — with each item a single clear sentence that states what the item is and why it matters. Give each item its own licensed visual and cite at least two credible sources across the list. Open with a one-line hook that names the list, order the items from most to least surprising or notable, and close with a clear takeaway. Aim for four or five useful licensed visuals with two as the minimum; look for photos, archival documents, maps, and illustrations.';

export const comparisonPrompt = 'Compare two sides of the research subject in a 30–45 second YouTube Short. Research both sides from credible sources and identify the key points of contrast. Write an original narration that walks through the differences one at a time, naming each side clearly as you go. Include a comparison graphic that lays the two sides out side by side, and give each side its own licensed visual. Open with a one-line hook that frames the comparison and close with a clear takeaway for viewers. Cite at least two credible sources and aim for four or five useful licensed visuals with two as the minimum.';

export const timelinePrompt = 'Tell a chronological story about the research subject in a 30–45 second YouTube Short. Research the subject and identify the key events in order from credible sources. Write an original narration that follows the timeline from the first event to the last, with each beat building on the one before. Include a timeline graphic that shows the key events in order, and give each beat its own licensed visual. Open with a one-line hook that frames the story and close with a clear takeaway. Cite at least two credible sources and aim for four or five useful licensed visuals with two as the minimum; look for photos, archival documents, maps, and illustrations.';

// Built-in video format presets. Each maps a UI type key to its research
// prompt, default workflow, style, and format. The format steers the drafting
// and render layout; workflow stays "history" (only UAP uses the uap workflow).
export const formatPresets = {
  history: { prompt: historyPrompt, workflow: 'history', style: 'did-you-know', format: 'standard' },
  listicle: { prompt: listiclePrompt, workflow: 'history', style: 'brief', format: 'listicle' },
  comparison: { prompt: comparisonPrompt, workflow: 'history', style: 'brief', format: 'comparison' },
  timeline: { prompt: timelinePrompt, workflow: 'history', style: 'brief', format: 'timeline' },
};

export function countShortsImages(visuals) {
  return new Set(visuals.map((visual) => publicLink(visual?.url)).filter(Boolean)).size;
}

export function isHistoryTask(task) {
  return ['history-batch', 'history-brief'].includes(task.artifacts.kind);
}

export function isVideoTask(task) {
  return task.artifacts.kind === 'shorts-video';
}

export function publicLink(value) {
  if (typeof value !== 'string' || value.length > 2500) return '';
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    // Invalid links stay out of the brief.
  }
  return '';
}
