export const minimumShortsImages = 2;

export const historyPrompt = 'Find two surprising, well-documented historical stories for 30–45 second YouTube Shorts. Explore different periods and regions. For each story, deliver a working title, a hook, a narration script, a shot list, and at least two credible historical sources. Start both the hook and narration with “Did you know?” Find at least two distinct public-domain or appropriately licensed images per story, with a source page, license, and credit for each. Avoid topics already in our queue or archive. Explain disputed claims, and pick a different story if the facts or visuals cannot be verified.';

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
