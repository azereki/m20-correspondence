// Enforces Common Changelog (https://common-changelog.org/) for CHANGELOG.md.
//
//   node scripts/changelog.mjs check            lint the file; manifest.json's version must be the newest entry
//   node scripts/changelog.mjs notes <version>  print that release's entry (used as the GitHub release text)
//
// No dependencies. Exits non-zero with every problem listed.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const GROUPS = ['Changed', 'Added', 'Removed', 'Fixed'];
const RELEASE = /^## \[(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\] - (\d{4}-\d{2}-\d{2})$/;
const LINKDEF = /^\[(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]: (https:\/\/\S+)$/;

function cmpSemver(a, b) {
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

function main() {
  const [cmd, arg] = process.argv.slice(2);
  const text = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
  const { releases, errors } = parse(text);
  if (cmd === 'check') {
    const version = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')).version;
    if (releases.length && releases[0].version !== version) {
      errors.push('manifest.json is version ' + version + ' but the newest CHANGELOG.md entry is ' + releases[0].version + '. Add "## [' + version + '] - YYYY-MM-DD" with its changes.');
    }
    if (errors.length) { console.error('CHANGELOG.md does not follow Common Changelog:\n  ' + errors.join('\n  ')); process.exit(1); }
    console.log('CHANGELOG.md ok: ' + releases.length + ' release(s), newest ' + releases[0].version);
  } else if (cmd === 'notes') {
    const r = releases.find((x) => x.version === arg);
    if (!r) { console.error('No CHANGELOG.md entry for ' + arg); process.exit(1); }
    if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
    process.stdout.write(r.body.join('\n').trim() + '\n');
  } else {
    console.error('Usage: node scripts/changelog.mjs check | notes <version>');
    process.exit(2);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
