// Release tracks: node --test tests/tracks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tracksFor, parseNameStatus, problems } from '../scripts/tracks.mjs';
import { reconcile, githubApi, targetsForEvent } from '../scripts/label-tracks.mjs';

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

test('reconciles renamed files without touching unrelated labels', async () => {
  const operations = [];
  const pr = {state:'open', changed_files:1, head:{sha:'h'}, base:{sha:'b'}, labels:[{name:'Site'}, {name:'review'}]};
  const api = {labels:async () => [], createLabel:async () => {}, openPulls:async () => [{number:1}], pull:async () => pr,
    files:async () => [{filename:'docs/a', previous_filename:'src/a.js'}],
    add:async (...v) => operations.push(['add', ...v]), remove:async (...v) => operations.push(['remove', ...v])};
  await reconcile(api);
  assert.deepEqual(operations, [['add', 1, 'extension'], ['remove', 1, 'site']]);
});

test('does not change labels for an incomplete or changing diff', async () => {
  let updates = 0;
  const pr = {state:'open', changed_files:2, head:{sha:'h'}, base:{sha:'b'}, labels:[]};
  const api = {labels:async () => [], createLabel:async () => {}, openPulls:async () => [{number:2}], pull:async () => pr,
    files:async () => [{filename:'src/a'}], add:async () => updates++, remove:async () => updates++};
  await reconcile(api);
  assert.equal(updates, 0);
  api.files = async () => [{filename:'src/a'}, {filename:'sheet/b'}];
  let reads = 0;
  api.pull = async () => ++reads === 1 ? pr : {...pr, head:{sha:'new'}};
  await reconcile(api);
  assert.equal(updates, 0);
  api.files = async () => { throw new Error('API unavailable'); };
  await assert.rejects(reconcile(api), /API unavailable/);
  pr.changed_files = 3001;
  await reconcile(api);
  assert.equal(updates, 0);
});

test('targets CI-associated PRs and keeps scheduled full scans', () => {
  assert.deepEqual(targetsForEvent('workflow_run', {workflow_run:{event:'pull_request',pull_requests:[{number:2},{number:2},{number:'3'}]}}), [2]);
  assert.deepEqual(targetsForEvent('workflow_run', {workflow_run:{event:'pull_request',pull_requests:[]}}), []);
  assert.equal(targetsForEvent('schedule', {}), null);
  assert.equal(targetsForEvent('workflow_run', {workflow_run:{event:'push'}}), null);
});

test('a targeted CI run does not scan unrelated PRs', async () => {
  const seen = [];
  const pr = {state:'open', changed_files:0, head:{sha:'h'}, base:{sha:'b'}, labels:[]};
  const api = {labels:async () => [], createLabel:async () => {}, openPulls:async () => assert.fail('unexpected full scan'),
    pull:async n => {seen.push(n); return pr;}, files:async () => [], add:async () => {}, remove:async () => {}};
  await reconcile(api, [8]);
  assert.deepEqual(seen, [8, 8]);
});

test('updates stale label metadata without creating a case variant', async () => {
  const updates = [];
  const api = {labels:async () => [{name:'Site',color:'ffffff',description:'old'}, {name:'extension',color:'5319e7',description:'Ships in the add-on; goes out in the next release to Mozilla and Google'}],
    createLabel:async () => assert.fail('unexpected create'), updateLabel:async (...args) => updates.push(args), openPulls:async () => []};
  await reconcile(api);
  assert.equal(updates.length, 1); assert.equal(updates[0][0], 'Site'); assert.equal(updates[0][1].color, '0e8a16');
});

test('paginates PR files and sends label names as JSON data', async () => {
  const calls = [];
  const fetchFn = async (url, options) => {
    calls.push({url, options});
    const rows = new URL(url).searchParams.get('page') === '1' ? Array.from({length:100}, (_, i) => ({filename:`src/${i}`})) : [{filename:'sheet/a'}];
    return {ok:true, status:200, json:async () => rows};
  };
  const api = githubApi('owner/repo', 'test-token', fetchFn);
  assert.equal((await api.files(7)).length, 101);
  await api.add(7, 'site');
  assert.deepEqual(JSON.parse(calls[2].options.body), {labels:['site']});
  assert.equal(calls[2].options.method, 'POST');
});
