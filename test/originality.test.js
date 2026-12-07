import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deliversTake, hookOpenerOf, isDuplicateHook, pickOpener, recentApprovalCount,
  styleVariant, summarizeFormats, withOpener,
} from '../src/originality.js';

test('pickOpener keeps "Did you know?" for a fresh channel and rotates away from recent openers', () => {
  assert.equal(pickOpener([]), 'Did you know?');
  assert.equal(pickOpener(['Did you know?']), 'Here is a fact most people miss:');
  // With the whole pool seen, the least recently used opener comes back.
  const all = ['Did you know?', 'Here is a fact most people miss:', 'Most people get this detail wrong:',
    'Here is the part few people remember:', 'This story has a strange ending:', 'Few people know this part:',
    'One detail changes the whole story:', 'It started with something ordinary:'];
  assert.equal(pickOpener([...all.slice(1), all[0]]), all[1]);
  // Raw hooks are accepted wherever openers are expected.
  assert.equal(pickOpener(['Did you know? Rome fell in a day.']), 'Here is a fact most people miss:');
});

test('withOpener replaces a different opener instead of stacking', () => {
  assert.equal(
    withOpener('Did you know? Rome fell in a day.', 'Most people get this detail wrong:'),
    'Most people get this detail wrong: Rome fell in a day.',
  );
  assert.equal(withOpener('rome fell without notice', 'Did you know?'), 'Did you know? Rome fell without notice');
  assert.equal(withOpener('', 'Did you know?'), '');
});

test('hookOpenerOf recognizes the pool and ignores free-form hooks', () => {
  assert.equal(hookOpenerOf('Did you know? The rest of the hook.'), 'Did you know?');
  assert.equal(hookOpenerOf('It started with something ordinary: A bakery.'), 'It started with something ordinary:');
  assert.equal(hookOpenerOf('A completely free-form opening line.'), '');
  assert.equal(hookOpenerOf(null), '');
});

test('isDuplicateHook compares phrasing after the opener is stripped, prefix included', () => {
  const recent = ['Did you know? The aqueduct carried water for centuries.'];
  assert.ok(isDuplicateHook('The aqueduct carried water for centuries and then some.', recent));
  assert.ok(isDuplicateHook('The aqueduct carried water', recent));
  assert.ok(!isDuplicateHook('A completely different story about salt trading routes.', recent));
  assert.ok(!isDuplicateHook('Short', recent), 'hooks too short to judge are never flagged');
});

test('deliversTake requires real overlap between the take and the narration', () => {
  assert.ok(deliversTake('A test narration with a clear point.', 'A test narration with a clear point.'));
  assert.ok(!deliversTake('A test narration.', 'The forgotten aqueduct still carries water today.'));
  assert.ok(deliversTake('Anything at all.', 'Okay.'), 'takes too short to judge do not force an append');
});

test('styleVariant is stable per brief and rotates across different briefs', () => {
  const brief = { title: 'The aqueduct that still flows', topic: 'Roman aqueducts' };
  assert.deepEqual(styleVariant(brief), styleVariant(brief));
  assert.ok(['A', 'B', 'C'].includes(styleVariant(brief).label[0]));
  assert.notEqual(styleVariant({ title: 'One story', topic: 'alpha' }).index,
    styleVariant({ title: 'Another story', topic: 'beta' }).index);
});

test('recentApprovalCount counts history briefs approved inside the last day', () => {
  const now = 1_000_000_000_000;
  const tasks = [
    { artifacts: { kind: 'history-brief', approvedAt: now - 60_000 } },
    { artifacts: { kind: 'history-brief', approvedAt: now - 25 * 60 * 60 * 1000 } },
    { artifacts: { kind: 'history-batch', approvedAt: now } },
    { artifacts: { kind: 'history-brief' } },
  ];
  assert.equal(recentApprovalCount(tasks, now), 1);
  assert.equal(recentApprovalCount(null, now), 0);
});

test('summarizeFormats counts the recent format mix', () => {
  assert.equal(summarizeFormats(['standard', 'standard', 'timeline']), 'standard ×2 · timeline ×1');
  assert.equal(summarizeFormats([]), '');
});
