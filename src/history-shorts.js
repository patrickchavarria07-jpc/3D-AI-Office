export const minimumShortsImages = 2;
export const targetShortsImages = 4;
export const uapPrompt = 'Find two officially released UFO/UAP case videos for Shorts. Give each episode one specific question. Write an original “Did you know?” setup, then plan the credited clip and a narrated replay explaining the key detail. Close with the official assessment or what remains unknown.';

export const historyPrompt = 'Find two surprising, well-documented historical stories for 30–45 second YouTube Shorts. Ask one specific question per episode and give viewers a clear takeaway. Write an original “Did you know?” script backed by at least two credible sources. Aim for four or five useful licensed visuals, with two as the minimum. Look for archival documents, maps, illustrations, and surviving objects. Use a sourced timeline or comparison when it would explain more than another photo. Give each narration beat a purpose and a source, let readable visuals hold, and flag disputed claims. Avoid topics in the archive.';

export const listiclePrompt = 'Make a Top 5 list Short about the research subject. Find five distinct, well-documented items and write a numbered narration: “1) …” through “5) …”, each item one clear sentence with a licensed visual and a source. 30–45 second YouTube Short. Give viewers a clear takeaway at the end. Aim for four or five useful licensed visuals with two as the minimum.';

export const comparisonPrompt = 'Compare two sides of the research subject in a 30–45 second YouTube Short. Research both sides from credible sources, then write an original narration that walks through the key differences. Include a comparison graphic and licensed visuals for each side, with a clear takeaway for viewers. Aim for four or five useful licensed visuals with two as the minimum.';

export const timelinePrompt = 'Tell a chronological story about the research subject in a 30–45 second YouTube Short. Research the key events in order from credible sources, then write an original narration that follows the timeline. Include a timeline graphic and licensed visuals for each beat, with a clear takeaway for viewers. Aim for four or five useful licensed visuals with two as the minimum.';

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
