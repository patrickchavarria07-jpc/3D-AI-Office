// Originality guardrails shared by the research server, the renderer, and the
// review UI.
//
// YouTube's inauthentic-content policy penalizes channels whose uploads look
// like one template stamped out repeatedly: identical openers, reused hook
// phrasing, and narration with no per-video editorial perspective. These
// helpers keep briefs varied and make the variation visible to the reviewer.

// Openers a trivia-framed brief may start with. "Did you know?" stays first so
// a request with no history keeps the classic opening, but repeated uploads
// rotate through the rest of the pool.
export const hookOpeners = [
  'Did you know?',
  'Here is a fact most people miss:',
  'Most people get this detail wrong:',
  'Here is the part few people remember:',
  'This story has a strange ending:',
  'Few people know this part:',
  'One detail changes the whole story:',
  'It started with something ordinary:',
];

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The opener (if any) a hook or setup begins with.
export function hookOpenerOf(text) {
  if (typeof text !== 'string') return '';
  const trimmed = text.trim();
  for (const opener of hookOpeners) {
    if (trimmed.toLowerCase().startsWith(opener.toLowerCase())) return opener;
  }
  return '';
}

// Least-recently-used opener from the pool. `recent` may hold openers or the
// hooks themselves; anything that does not start with a pool opener is ignored.
export function pickOpener(recent = []) {
  const seen = recent.map(hookOpenerOf).filter(Boolean);
  for (const opener of hookOpeners) {
    if (!seen.includes(opener)) return opener;
  }
  const lastUsed = new Map();
  seen.forEach((opener, index) => lastUsed.set(opener, index));
  return hookOpeners.reduce((oldest, opener) =>
    (lastUsed.get(opener) ?? Infinity) < (lastUsed.get(oldest) ?? Infinity) ? opener : oldest, hookOpeners[0]);
}

// Strip any pool opener from the front of `text` and prepend the chosen one,
// so a rotation can replace an opener the model wrote instead of stacking.
export function withOpener(text, opener) {
  if (typeof text !== 'string' || !opener) return '';
  let rest = text.trim();
  for (const candidate of [...hookOpeners].sort((a, b) => b.length - a.length)) {
    rest = rest.replace(new RegExp(`^["“']?${escapeRegExp(candidate)}[\\s.,:!?]*`, 'i'), '');
  }
  rest = rest.trim();
  return rest ? `${opener} ${rest[0].toUpperCase()}${rest.slice(1)}` : '';
}

// First eight significant words after the opener is stripped. Two hooks that
// share this fingerprint read as the same opening to a scrolling viewer.
export function hookFingerprint(text) {
  let source = typeof text === 'string' ? text : '';
  const opener = hookOpenerOf(source);
  if (opener) source = source.slice(opener.length);
  return (source.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8).join(' ');
}

export function isDuplicateHook(hook, recent = []) {
  const words = (value) => hookFingerprint(value).split(' ').filter(Boolean);
  const fingerprint = words(hook);
  if (fingerprint.length < 3) return false;
  return recent.some((other) => {
    const candidate = words(other);
    if (candidate.length < 3) return false;
    // Equal, or one is a word-boundary prefix of the other: a hook that only
    // differs after the shared opening still reads as a repeat.
    const shared = Math.min(fingerprint.length, candidate.length);
    return fingerprint.slice(0, shared).join(' ') === candidate.slice(0, shared).join(' ');
  });
}

const stopWords = new Set(('the a an and or but if then than that this these those of in on at to from by with as ' +
  'for is are was were be been it its he she they we you i his her their our my me not no so such into over under ' +
  'about what when where which who whom how why after before between during again more most other some any each both ' +
  'few own same too very can will just now has have had do does did').split(' '));

function contentWords(text) {
  return (typeof text === 'string' ? text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [] : [])
    .filter((word) => word.length >= 3 && !stopWords.has(word));
}

// True when the narration actually delivers the take — at least half of the
// take's content words appear in the script. Used to decide whether the take
// must be appended as the closing sentence.
export function deliversTake(script, take) {
  const words = contentWords(take);
  if (words.length < 3) return true; // too short to judge; do not force an append
  const present = new Set(contentWords(script));
  return words.filter((word) => present.has(word)).length / words.length >= 0.5;
}

const styleVariants = [
  { label: 'A · teal captions, steady zoom', accent: '83EBCA', captionSize: 64, captionMargin: 265, titleSize: 74, zoom: 0.14 },
  { label: 'B · gold captions, tight zoom', accent: 'EFBF75', captionSize: 58, captionMargin: 300, titleSize: 66, zoom: 0.10 },
  { label: 'C · sky captions, wide zoom', accent: '9AD1F5', captionSize: 68, captionMargin: 235, titleSize: 82, zoom: 0.18 },
];

// Stable per-brief presentation variant (caption styling and zoom pacing), so
// consecutive uploads from the same pipeline do not look identical.
export function styleVariant(brief) {
  const text = `${brief?.title ?? ''}|${brief?.topic ?? ''}`;
  let hash = 0;
  for (const character of text) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  const index = hash % styleVariants.length;
  return { index, ...styleVariants[index] };
}

// Briefs approved within the last 24 hours, for the cadence nudge.
export function recentApprovalCount(tasks, now = Date.now()) {
  const day = 24 * 60 * 60 * 1000;
  return (Array.isArray(tasks) ? tasks : []).filter((task) =>
    task?.artifacts?.kind === 'history-brief' &&
    Number.isFinite(task.artifacts.approvedAt) && now - task.artifacts.approvedAt < day).length;
}

// "standard ×3 · timeline ×1" — shown to reviewers so an all-one-format streak
// is visible before it becomes the channel's template.
export function summarizeFormats(formats) {
  const counts = new Map();
  for (const format of Array.isArray(formats) ? formats : []) {
    if (typeof format === 'string' && format) counts.set(format, (counts.get(format) ?? 0) + 1);
  }
  return [...counts].map(([format, count]) => `${format} ×${count}`).join(' · ');
}
