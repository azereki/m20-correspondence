// Changelog fragments: node --test tests/changelog.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, parseFragment, bumpVersion, largestBump, entryFromFragments, insertEntry } from '../scripts/changelog.mjs';

const frag = (bump, body) => '---\nbump: ' + bump + '\n---\n\n' + body;

test('a valid fragment parses', () => {
  const f = parseFragment(frag('minor', '### Added\n\n- Add a thing\n- Add another\n\n### Fixed\n\n- Fix a bug\n'), 'changes/x.md');
  assert.deepEqual(f.errors, []);
  assert.equal(f.bump, 'minor');
  assert.deepEqual(f.groups, { Added: ['Add a thing', 'Add another'], Fixed: ['Fix a bug'] });
});

test('CRLF fragments parse', () => {
  const f = parseFragment(frag('patch', '### Fixed\n\n- Fix it\n').replace(/\n/g, '\r\n'));
  assert.deepEqual(f.errors, []);
});

test('fragment problems are reported with the file and line', () => {
  assert.match(parseFragment('### Added\n\n- Add a thing\n', 'changes/a.md').errors.join('\n'), /changes\/a\.md: start with a "---" block/);
  assert.match(parseFragment(frag('huge', '### Added\n- Add\n')).errors.join('\n'), /bump must be patch, minor or major/);
  assert.match(parseFragment(frag('patch', '### Improved\n- Add\n'), 'f').errors.join('\n'), /f:5: unknown group "Improved"/);
  assert.match(parseFragment(frag('patch', '- Add a thing\n')).errors.join('\n'), /outside a change group/);
  assert.match(parseFragment(frag('patch', '### Added\n- added a thing\n')).errors.join('\n'), /capitalised imperative verb/);
  assert.match(parseFragment(frag('patch', '### Added\n')).errors.join('\n'), /empty "Added" group/);
  assert.match(parseFragment(frag('patch', '')).errors.join('\n'), /no changes listed/);
  assert.match(parseFragment(frag('patch', 'Some prose\n')).errors.join('\n'), /unexpected content/);
  assert.match(parseFragment('---\nbump: patch\n### Added\n- Add\n').errors.join('\n'), /never closed/);
});

test('versions bump by the largest fragment', () => {
  assert.equal(bumpVersion('0.6.0', 'patch'), '0.6.1');
  assert.equal(bumpVersion('0.6.3', 'minor'), '0.7.0');
  assert.equal(bumpVersion('0.6.3', 'major'), '1.0.0');
  assert.equal(largestBump([{ bump: 'patch' }, { bump: 'minor' }, { bump: 'patch' }]), 'minor');
});

test('fragments fold into one valid Common Changelog entry', () => {
  const a = parseFragment(frag('patch', '### Fixed\n\n- Fix a bug\n'));
  const b = parseFragment(frag('minor', '### Added\n\n- Add a thing\n\n### Changed\n\n- Change a thing\n\n### Fixed\n\n- Fix a bug\n'));
  const entry = entryFromFragments([a, b], '0.7.0', '2026-12-01', 'https://github.com/o/r/releases/tag/v0.7.0');
  assert.equal(entry, '## [0.7.0] - 2026-12-01\n\n### Changed\n\n- Change a thing\n\n### Added\n\n- Add a thing\n\n### Fixed\n\n- Fix a bug\n\n[0.7.0]: https://github.com/o/r/releases/tag/v0.7.0\n');
  const old = '# Changelog\n\n## [0.6.0] - 2026-11-30\n\n### Added\n\n- Add the old thing\n\n[0.6.0]: https://github.com/o/r/releases/tag/v0.6.0\n';
  const { releases, errors } = parse(insertEntry(old, entry));
  assert.deepEqual(errors, []);
  assert.deepEqual(releases.map((r) => r.version), ['0.7.0', '0.6.0']);
});
