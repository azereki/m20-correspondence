// Changelog fragments: node --test tests/changelog.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, parseFragment, bumpVersion, entryFromFragments, insertEntry } from '../scripts/changelog.mjs';

test('a valid fragment parses', () => {
  const f = parseFragment('### Added\n\n- Add a thing\n- Add another\n\n### Fixed\n\n- Fix a bug\n', 'changes/x.md');
  assert.deepEqual(f.errors, []);
  assert.deepEqual(f.groups, { Added: ['Add a thing', 'Add another'], Fixed: ['Fix a bug'] });
});

test('CRLF fragments parse', () => {
  assert.deepEqual(parseFragment('### Fixed\r\n\r\n- Fix it\r\n').errors, []);
});

test('a fragment cannot pick a version or bump', () => {
  for (const text of ['---\nbump: minor\n---\n\n### Added\n- Add\n', 'bump: patch\n### Added\n- Add\n', '## [0.7.0] - 2026-12-01\n### Added\n- Add\n']) {
    assert.match(parseFragment(text).errors.join('\n'), /never sets a version or bump/);
  }
});

test('fragment problems are reported with the file and line', () => {
  assert.match(parseFragment('### Improved\n- Add\n', 'f').errors.join('\n'), /f:1: unknown group "Improved"/);
  assert.match(parseFragment('- Add a thing\n').errors.join('\n'), /outside a change group/);
  assert.match(parseFragment('### Added\n- added a thing\n').errors.join('\n'), /capitalised imperative verb/);
  assert.match(parseFragment('### Added\n').errors.join('\n'), /empty "Added" group/);
  assert.match(parseFragment('').errors.join('\n'), /no changes listed/);
  assert.match(parseFragment('Some prose\n').errors.join('\n'), /unexpected content/);
});

test('versions bump as asked', () => {
  assert.equal(bumpVersion('0.6.0', 'patch'), '0.6.1');
  assert.equal(bumpVersion('0.6.3', 'minor'), '0.7.0');
  assert.equal(bumpVersion('0.6.3', 'major'), '1.0.0');
});

test('fragments fold into one valid Common Changelog entry', () => {
  const a = parseFragment('### Fixed\n\n- Fix a bug\n');
  const b = parseFragment('### Added\n\n- Add a thing\n\n### Changed\n\n- Change a thing\n\n### Fixed\n\n- Fix a bug\n');
  const entry = entryFromFragments([a, b], '0.6.1', '2026-12-01', 'https://github.com/o/r/releases/tag/v0.6.1');
  assert.equal(entry, '## [0.6.1] - 2026-12-01\n\n### Changed\n\n- Change a thing\n\n### Added\n\n- Add a thing\n\n### Fixed\n\n- Fix a bug\n\n[0.6.1]: https://github.com/o/r/releases/tag/v0.6.1\n');
  const old = '# Changelog\n\n## [0.6.0] - 2026-11-30\n\n### Added\n\n- Add the old thing\n\n[0.6.0]: https://github.com/o/r/releases/tag/v0.6.0\n';
  const { releases, errors } = parse(insertEntry(old, entry));
  assert.deepEqual(errors, []);
  assert.deepEqual(releases.map((r) => r.version), ['0.6.1', '0.6.0']);
});
