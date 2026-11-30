// Enforces Common Changelog (https://common-changelog.org/) for CHANGELOG.md.
//
// Pull requests don't edit CHANGELOG.md or the version. One that changes the extension adds a
// fragment, changes/<branch-name>.md, with its lines (see changes/README.md). Cutting a release
// folds every such fragment into one CHANGELOG.md entry, so CHANGELOG.md stays the only source of
// truth for the extension's release notes. Only the maintainer picks the version, when releasing.
// Site and sheet changes go live without a release; their fragments, changes/site/*.md, stay where
// they are and make-site.mjs shows them on the changelog page (scripts/tracks.mjs has the split).
//
//   node scripts/changelog.mjs check            lint the file and every fragment (both kinds);
//                                               manifest.json's version must be the newest entry
//   node scripts/changelog.mjs release [--bump patch|minor|major] [--date YYYY-MM-DD] [--dry-run]
//       fold changes/*.md into a new entry: the version is manifest.json's raised by --bump (patch
//       if not given). Writes CHANGELOG.md and manifest.json, deletes the fragments and prints the
//       new version. --dry-run prints the entry instead and changes nothing.
//   node scripts/changelog.mjs notes <version> [--released a,b,c]
//       print that release's entry (used as the GitHub release text). With --released (the versions
//       that already have a GitHub release), it also includes every unreleased version in between,
//       so changes from a version that was never published on its own still reach the notes.
//
// No dependencies. Exits non-zero with every problem listed.
import { readFileSync, writeFileSync, readdirSync, existsSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const GROUPS = ['Changed', 'Added', 'Removed', 'Fixed'];
const RELEASE = /^## \[(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\] - (\d{4}-\d{2}-\d{2})$/;
const LINKDEF = /^\[(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]: (https:\/\/\S+)$/;

export function cmpSemver(a, b) {
  const [ma, pa = ''] = a.split('-'); const [mb, pb = ''] = b.split('-');
  const x = ma.split('.').map(Number), y = mb.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  if (pa === pb) return 0;
  if (!pa) return 1; if (!pb) return -1;           // a release outranks its prereleases
  return pa < pb ? -1 : 1;
}
const validDate = (s) => { const d = new Date(s + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };

export function parse(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const errors = [];
  const releases = [];
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (lines[i] !== '# Changelog') errors.push('line ' + (i + 1) + ': the file must start with "# Changelog"');
  i++;
  let cur = null;
  let group = null;
  let seenGroups = [];
  for (; i < lines.length; i++) {
    const line = lines[i];
    const n = i + 1;
    if (!line.trim()) continue;
    if (line.startsWith('## ')) {
      const m = RELEASE.exec(line);
      if (!m) { errors.push('line ' + n + ': release heading must be "## [X.Y.Z] - YYYY-MM-DD" (no "Unreleased" section, no "v" prefix)'); cur = null; continue; }
      if (!validDate(m[2])) errors.push('line ' + n + ': ' + m[2] + ' is not a real date');
      cur = { version: m[1], date: m[2], line: n, notice: null, groups: {}, link: null, body: [] };
      releases.push(cur); group = null; seenGroups = [];
      continue;
    }
    if (!cur) { errors.push('line ' + n + ': content before the first release'); continue; }
    const link = LINKDEF.exec(line);
    if (link) {
      if (link[1] !== cur.version) errors.push('line ' + n + ': link definition for ' + link[1] + ' belongs at the bottom of its own release');
      else cur.link = link[2];
      continue;
    }
    if (cur.link) { errors.push('line ' + n + ': the link definition must be the last line of release ' + cur.version); continue; }
    cur.body.push(line);
    if (line.startsWith('### ')) {
      const name = line.slice(4).trim();
      if (!GROUPS.includes(name)) { errors.push('line ' + n + ': unknown group "' + name + '" (use ' + GROUPS.join(', ') + ')'); group = null; continue; }
      if (seenGroups.includes(name)) errors.push('line ' + n + ': duplicate "' + name + '" group in ' + cur.version);
      const last = seenGroups[seenGroups.length - 1];
      if (last && GROUPS.indexOf(name) < GROUPS.indexOf(last)) errors.push('line ' + n + ': groups must be in the order ' + GROUPS.join(', '));
      seenGroups.push(name); group = name; cur.groups[name] = [];
      continue;
    }
    if (line.startsWith('- ')) {
      if (!group) { errors.push('line ' + n + ': list item outside a change group'); continue; }
      const item = line.slice(2).trim();
      if (!/^(\*\*[^*]+\*\* )?[A-Z]/.test(item)) errors.push('line ' + n + ': a change starts with a capitalised imperative verb (e.g. "Add", "Fix"), optionally after "**Breaking:** "');
      cur.groups[group].push(item);
      continue;
    }
    if (/^\s+\S/.test(line) && group) { errors.push('line ' + n + ': keep each change on one line'); continue; }
    if (/^[_*].*[_*]$/.test(line.trim()) && !group && !Object.keys(cur.groups).length) {
      if (cur.notice) errors.push('line ' + n + ': a release may have only one notice');
      cur.notice = line.trim();
      continue;
    }
    errors.push('line ' + n + ': unexpected content in release ' + cur.version + ' (only a notice, change groups and a link definition are allowed)');
  }
  const seen = new Set();
  releases.forEach((r, k) => {
    if (seen.has(r.version)) errors.push('line ' + r.line + ': duplicate release ' + r.version);
    seen.add(r.version);
    if (k > 0 && cmpSemver(releases[k - 1].version, r.version) <= 0) errors.push('line ' + r.line + ': releases must be sorted newest version first');
    if (!r.notice && !Object.keys(r.groups).length) errors.push('line ' + r.line + ': release ' + r.version + ' needs at least one change group, or a notice explaining why not');
    Object.entries(r.groups).forEach(([g, items]) => { if (!items.length) errors.push('line ' + r.line + ': empty "' + g + '" group in ' + r.version); });
    if (!r.link) errors.push('line ' + r.line + ': release ' + r.version + ' needs a link definition "[' + r.version + ']: https://…" at its bottom');
  });
  if (!releases.length) errors.push('no releases found');
  return { releases, errors };
}

// The entries a release of `version` brings: itself, plus older entries back to (not including) the
// newest version that already had a release. `released` lists published versions; without it, just one.
export function entriesFor(releases, version, released) {
  const i = releases.findIndex((r) => r.version === version);
  if (i < 0) return [];
  if (!released) return [releases[i]];
  const done = new Set(released.filter((v) => v !== version));
  const out = [releases[i]];
  for (let k = i + 1; k < releases.length && !done.has(releases[k].version); k++) out.push(releases[k]);
  return out;
}
export const parseList = (s) => String(s || '').split(',').map((x) => x.trim().replace(/^v/, '')).filter(Boolean);

// ---- Fragments (changes/*.md) ----
// A fragment holds only change groups, as in CHANGELOG.md:
//   ### Added
//
//   - Add a combat console to the sheet
// It never names a version or a bump: the maintainer picks the bump when cutting the release
// (patch unless they say otherwise), so contributors can't raise the version.
export const BUMPS = ['patch', 'minor', 'major'];
const ITEM = /^(\*\*[^*]+\*\* )?[A-Z]/;

export function parseFragment(text, name = 'fragment') {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const errors = [];
  const at = (i) => name + ':' + (i + 1) + ': ';
  const groups = {};
  let group = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (line.startsWith('### ')) {
      const g = line.slice(4).trim();
      if (!GROUPS.includes(g)) { errors.push(at(i) + 'unknown group "' + g + '" (use ' + GROUPS.join(', ') + ')'); group = null; continue; }
      group = g; groups[g] = groups[g] || [];
      continue;
    }
    if (line.startsWith('- ')) {
      if (!group) { errors.push(at(i) + 'list item outside a change group (put "### Added", "### Fixed" or similar above it)'); continue; }
      const item = line.slice(2).trim();
      if (!ITEM.test(item)) errors.push(at(i) + 'a change starts with a capitalised imperative verb (e.g. "Add", "Fix"), optionally after "**Breaking:** "');
      groups[group].push(item);
      continue;
    }
    if (/^\s+\S/.test(line) && group) { errors.push(at(i) + 'keep each change on one line'); continue; }
    if (line.trim() === '---' || /^(bump|version):/i.test(line.trim()) || line.startsWith('## ')) {
      errors.push(at(i) + 'a fragment never sets a version or bump; the maintainer picks it when releasing (patch by default)');
      continue;
    }
    errors.push(at(i) + 'unexpected content (a fragment holds only "### Group" headings and "- Change" lines)');
  }
  Object.entries(groups).forEach(([g, items]) => { if (!items.length) errors.push(name + ': empty "' + g + '" group'); });
  if (!Object.keys(groups).length) errors.push(name + ': no changes listed');
  return { name, groups, errors };
}

export function bumpVersion(version, bump) {
  const [x, y, z] = version.split('-')[0].split('.').map(Number);
  if (bump === 'major') return (x + 1) + '.0.0';
  if (bump === 'minor') return x + '.' + (y + 1) + '.0';
  return x + '.' + y + '.' + (z + 1);
}

// One CHANGELOG.md entry from several fragments: groups in Common Changelog order, duplicates dropped.
export function entryFromFragments(fragments, version, date, link) {
  const merged = {};
  for (const f of fragments) for (const [g, items] of Object.entries(f.groups)) {
    merged[g] = merged[g] || [];
    for (const item of items) if (!merged[g].includes(item)) merged[g].push(item);
  }
  const out = ['## [' + version + '] - ' + date, ''];
  for (const g of GROUPS) if (merged[g] && merged[g].length) out.push('### ' + g, '', ...merged[g].map((x) => '- ' + x), '');
  out.push('[' + version + ']: ' + link);
  return out.join('\n') + '\n';
}

// Puts a new entry above the newest release.
export function insertEntry(text, entry) {
  const lf = text.replace(/\r\n/g, '\n');
  const k = lf.search(/^## \[/m);
  if (k < 0) return lf.replace(/\n*$/, '\n\n') + entry;
  return lf.slice(0, k) + entry + '\n' + lf.slice(k);
}

const fragmentDir = join(root, 'changes');
export const siteFragmentDir = join(fragmentDir, 'site');
// changes/*.md are extension fragments; changes/site/*.md are site fragments.
export function readFragments(dir = fragmentDir) {
  if (!existsSync(dir)) return [];
  const prefix = dir === siteFragmentDir ? 'changes/site/' : 'changes/';
  return readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort()
    .map((f) => ({ ...parseFragment(readFileSync(join(dir, f), 'utf8'), prefix + f), file: join(dir, f) }));
}

function release(args, releases, errors) {
  const di = args.indexOf('--date');
  const date = di >= 0 ? args[di + 1] : new Date().toISOString().slice(0, 10);
  const dry = args.includes('--dry-run');
  const bi = args.indexOf('--bump');
  const bump = bi >= 0 ? args[bi + 1] : 'patch';
  const fragments = readFragments();
  const problems = errors.slice();
  fragments.forEach((f) => problems.push(...f.errors));
  if (!BUMPS.includes(bump)) problems.push('--bump must be patch, minor or major');
  if (!validDate(date || '')) problems.push('--date ' + date + ' is not a real date (YYYY-MM-DD)');
  if (!fragments.length) problems.push('Nothing to release: changes/ has no fragments.');
  if (problems.length) { console.error('Cannot release:\n  ' + problems.join('\n  ')); process.exit(1); }
  const manifestPath = join(root, 'manifest.json');
  const manifestText = readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(manifestText);
  const version = bumpVersion(manifest.version, bump);
  if (releases.some((r) => r.version === version)) { console.error('CHANGELOG.md already has ' + version + '.'); process.exit(1); }
  const entry = entryFromFragments(fragments, version, date, manifest.homepage_url.replace(/\/$/, '') + '/releases/tag/v' + version);
  if (dry) { process.stdout.write(entry); return; }
  const next = insertEntry(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), entry);
  const after = parse(next);
  if (after.errors.length) { console.error('The new CHANGELOG.md would be invalid:\n  ' + after.errors.join('\n  ')); process.exit(1); }
  writeFileSync(join(root, 'CHANGELOG.md'), next);
  writeFileSync(manifestPath, manifestText.replace(/("version"\s*:\s*")[^"]+(")/, '$1' + version + '$2'));
  fragments.forEach((f) => unlinkSync(f.file));
  console.error('Released ' + version + ' from ' + fragments.length + ' fragment(s).');
  process.stdout.write(version + '\n');
}

function main() {
  const args = process.argv.slice(2);
  const [cmd, arg] = args;
  const ri = args.indexOf('--released');
  const released = ri >= 0 ? parseList(args[ri + 1]) : null;
  const text = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
  const { releases, errors } = parse(text);
  if (cmd === 'check') {
    const version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).version;
    if (releases.length && releases[0].version !== version) {
      errors.push('manifest.json is version ' + version + ' but the newest CHANGELOG.md entry is ' + releases[0].version + '. Don\'t raise the version by hand: add a fragment to changes/ and let a release do it.');
    }
    const fragments = readFragments();
    const site = readFragments(siteFragmentDir);
    fragments.concat(site).forEach((f) => errors.push(...f.errors));
    if (errors.length) { console.error('CHANGELOG.md or a changes/ fragment does not follow Common Changelog:\n  ' + errors.join('\n  ')); process.exit(1); }
    console.log('CHANGELOG.md ok: ' + releases.length + ' release(s), newest ' + releases[0].version + '; ' + fragments.length + ' extension fragment(s) waiting in changes/; ' + site.length + ' site fragment(s) in changes/site/');
  } else if (cmd === 'release') {
    release(args, releases, errors);
  } else if (cmd === 'notes') {
    const list = entriesFor(releases, arg, released);
    if (!list.length) { console.error('No CHANGELOG.md entry for ' + arg); process.exit(1); }
    if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
    if (list.length === 1) { process.stdout.write(list[0].body.join('\n').trim() + '\n'); return; }
    const older = list.slice(1).map((r) => r.version);
    process.stdout.write('_Includes ' + older.join(' and ') + ', which ' + (older.length > 1 ? 'were' : 'was') + ' not released on its own._\n\n' +
      list.map((r) => '## ' + r.version + '\n\n' + r.body.join('\n').trim()).join('\n\n') + '\n');
  } else {
    console.error('Usage: node scripts/changelog.mjs check | release [--bump patch|minor|major] [--date YYYY-MM-DD] [--dry-run] | notes <version> [--released a,b,c]');
    process.exit(2);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
