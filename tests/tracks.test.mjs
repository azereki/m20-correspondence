// Release tracks: node --test tests/tracks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tracksFor, parseNameStatus, problems } from '../scripts/tracks.mjs';

const ns = (...lines) => parseNameStatus(lines.join('\n'));

test('files sort into the extension and site tracks', () => {
  assert.deepEqual(tracksFor(['src/m20.js']), ['extension']);
  assert.deepEqual(tracksFor(['manifest.json', 'popup.js', 'icons/48.png']), ['extension']);
  assert.deepEqual(tracksFor(['sheet/engine.html']), ['site']);
  assert.deepEqual(tracksFor(['site/index.html', 'scripts/make-site.mjs']), ['site']);
  assert.deepEqual(tracksFor(['src/bridge.js', 'sheet/app/index.html']), ['extension', 'site']);
});

test('tests, docs, CI and release tooling are in neither track', () => {
  assert.deepEqual(tracksFor(['tests/m20.test.js', 'README.md', 'docs/x.md', '.github/workflows/ci.yml', 'scripts/cws-publish.mjs', 'changes/x.md']), []);
});

test('each track touched needs its own fragment', () => {
  assert.deepEqual(problems(ns('M\tsrc/m20.js', 'A\tchanges/fix-dice.md')), []);
  assert.deepEqual(problems(ns('M\tsheet/engine.html', 'A\tchanges/site/new-theme.md')), []);
  assert.match(problems(ns('M\tsrc/m20.js')).join('\n'), /changes\/<branch-name>\.md/);
  assert.match(problems(ns('M\tsheet/engine.html', 'A\tchanges/new-theme.md')).join('\n'), /changes\/site\/<branch-name>\.md/);
  assert.equal(problems(ns('M\tsrc/m20.js', 'M\tsheet/engine.html', 'A\tchanges/x.md')).length, 1);
  assert.deepEqual(problems(ns('M\tsrc/m20.js', 'M\tsheet/engine.html', 'A\tchanges/x.md', 'A\tchanges/site/x.md')), []);
});

test('README files and deletions are not fragments', () => {
  assert.equal(problems(ns('M\tsrc/m20.js', 'M\tchanges/README.md')).length, 1);
  assert.equal(problems(ns('M\tsheet/engine.html', 'M\tchanges/site/README.md')).length, 1);
  assert.equal(problems(ns('M\tsrc/m20.js', 'D\tchanges/old.md')).length, 1);
});

test('a renamed file counts in both of its places', () => {
  assert.deepEqual(tracksFor(ns('R100\tsrc/a.js\tdocs/a.js').flatMap((c) => c.paths)), ['extension']);
  assert.deepEqual(problems(ns('M\tsheet/engine.html', 'R100\tchanges/x.md\tchanges/site/x.md')), []);
});

test('CHANGELOG.md is off limits, and no-changelog waives everything', () => {
  assert.match(problems(ns('M\tCHANGELOG.md')).join('\n'), /Don't edit CHANGELOG\.md/);
  assert.deepEqual(problems(ns('M\tCHANGELOG.md', 'M\tsrc/m20.js'), ['no-changelog']), []);
});

test('changes outside both tracks need nothing', () => {
  assert.deepEqual(problems(ns('M\ttests/m20.test.js', 'M\tREADME.md')), []);
});
