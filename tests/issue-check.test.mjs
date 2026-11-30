// Run with: node --test tests/issue-check.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkIssue, checkTitle, linkedIssues } from '../scripts/issue-check.mjs';

const body = (o = {}) => {
  const s = Object.assign({
    Summary: 'Rolls sent from a background Roll20 tab never reach the sheet.',
    Goal: 'Players can roll without keeping Roll20 in front.',
    Scope: 'src/background.js only.',
    'Acceptance criteria': '- [ ] A roll from a background tab shows its result',
    Testing: 'Add an e2e case in tests/e2e/run.js; check by hand in real Roll20.',
  }, o);
  return Object.entries(s).filter(([, v]) => v !== null).map(([k, v]) => '## ' + k + '\n' + v).join('\n\n');
};
const ok = (title, b = body()) => checkIssue({ title, body: b });

test('a complete issue passes and reports its type', () => {
  const r = ok('Bug: Rolls from background Roll20 tabs never arrive');
  assert.deepEqual(r, { ok: true, type: 'bug', problems: [] });
});

test('the title needs a known type and a real description', () => {
  assert.equal(checkTitle('Rolls never arrive').type, null);
  assert.equal(checkTitle('bug: Rolls never arrive at all').problems.length, 1);
  assert.match(checkTitle('Bug: ').problems[0], /specific description/);
  assert.match(checkTitle('Feature: add a combat picker').problems[0], /capital/);
  assert.match(checkTitle('Feature: Add a combat picker.').problems[0], /full stop/);
});

test('missing and out-of-order sections are reported', () => {
  assert.match(ok('Feature: Add a combat action picker', body({ Goal: null, Testing: null })).problems.join(), /Goal.*Testing/);
  const swapped = body().replace('## Goal', '## TMP').replace('## Scope', '## Goal').replace('## TMP', '## Scope');
  assert.match(ok('Feature: Add a combat action picker', swapped).problems.join(), /order/);
});

test('issue forms write ### headings and _No response_ for blanks', () => {
  const form = body().replace(/^## /gm, '### ');
  assert.equal(ok('Improvement: Faster sheet loading on big characters', form).ok, true);
  const blank = form.replace('src/background.js only.', '_No response_');
  assert.match(ok('Improvement: Faster sheet loading on big characters', blank).problems.join(), /Scope.*empty/);
});

test('acceptance criteria need a checklist item, except To be decided on a suggestion', () => {
  const tbd = body({ 'Acceptance criteria': 'To be decided', Testing: 'To be decided' });
  assert.equal(ok('Suggestion: Show botch odds next to the pool', tbd).ok, true);
  const r = ok('Feature: Show botch odds next to the pool', tbd);
  assert.equal(r.problems.length, 2);
  assert.equal(ok('Feature: Show botch odds next to the pool', body({ 'Acceptance criteria': '- [ ] ' })).ok, false);
});

test('Scope may be Unknown, but Summary and Goal may not', () => {
  assert.equal(ok('Bug: Health track resets on reload', body({ Scope: 'Unknown' })).ok, true);
  assert.equal(ok('Bug: Health track resets on reload', body({ Goal: 'Unknown' })).ok, false);
  assert.equal(ok('Bug: Health track resets on reload', body({ Summary: 'Broken.' })).ok, false);
});

test('headings inside comments and code fences are ignored', () => {
  const b = '<!-- ## Summary -->\n```\n## Goal\n```\n' + body();
  assert.equal(ok('Bug: Health track resets on reload', b).ok, true);
  assert.equal(ok('Bug: Health track resets on reload', '<!--\n' + body() + '\n-->').ok, false);
});

test('linked issues come from closing keywords outside comments', () => {
  assert.deepEqual(linkedIssues('Closes #12, fixes #3 and Resolves: #12'), [12, 3]);
  assert.deepEqual(linkedIssues('<!-- Closes #12 -->\nRelated to #4'), []);
});
