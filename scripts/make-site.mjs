// Builds the GitHub Pages site:
//   site-dist/index.html                 install page
//   site-dist/privacy.html               privacy policy (Chrome Web Store listing)
//   site-dist/sheets/                    the sheet app: library, sheet page, sample, format, AI prompt
//   site-dist/updates.json               Firefox/Zen update manifest (manifest.json → update_url)
//   site-dist/correspondence-<v>.xpi      the signed add-on, served as application/x-xpinstall
//   site-dist/changelog.html             site and sheet changes (changes/site/), then every release's
// Usage: node scripts/make-site.mjs [dist/correspondence-<version>.xpi] [--released v0.1.0,v0.2.0,…]
//   The add-on's version comes from its file name, so the site always offers a released add-on
//   while the site and sheets come from main; CHANGELOG.md entries newer than it are left out.
//   Without an add-on it builds a preview from manifest.json's version. --released lists the
//   versions that have a GitHub release: the install page's "What's new" then also covers versions
//   that were never released on their own, and the changelog page links only real releases.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { basename, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseChangelog, entriesFor, parseList, cmpSemver, readFragments, siteFragmentDir } from './changelog.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const ri = argv.indexOf('--released');
const released = ri >= 0 ? parseList(argv[ri + 1]) : null;
if (ri >= 0) argv.splice(ri, 2);
const xpi = argv[0];

const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const gecko = manifest.browser_specific_settings.gecko;
const fromXpi = xpi && /^correspondence-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.xpi$/.exec(basename(xpi));
if (xpi && !fromXpi) { console.error('The add-on must be named correspondence-<version>.xpi: ' + xpi); process.exit(1); }
const version = fromXpi ? fromXpi[1] : manifest.version;
const base = new URL('./', gecko.update_url).href;            // https://<user>.github.io/<repo>/
const repo = manifest.homepage_url;                             // https://github.com/<user>/<repo>
const out = join(root, 'site-dist');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'sheets'), { recursive: true });

let file = 'correspondence-' + version + '.xpi';
if (xpi) {
  file = basename(xpi);
  copyFileSync(xpi, join(out, file));
  const hash = createHash('sha256').update(readFileSync(xpi)).digest('hex');
  const updates = {
    addons: {
      [gecko.id]: {
        updates: [{
          version,
          update_link: base + file,
          update_hash: 'sha256:' + hash,
          browser_specific_settings: { gecko: { strict_min_version: gecko.strict_min_version } }
        }]
      }
    }
  };
  writeFileSync(join(out, 'updates.json'), JSON.stringify(updates, null, 2));
  console.log('add-on', file, 'sha256', hash);
}

// This release's CHANGELOG.md entry, as HTML for the install page.
const escHtml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inline = (t) => escHtml(t).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^\w])_([^_]+)_(?=[^\w]|$)/g, '$1<i>$2</i>');
const changelog = parseChangelog(readFileSync(join(root, 'CHANGELOG.md'), 'utf8')).releases
  .filter((r) => cmpSemver(r.version, version) <= 0);
function entryHtml(entry, groupTag) {
  let html = '', open = false;
  for (const line of entry.body) {
    if (line.startsWith('### ')) { if (open) html += '</ul>'; html += '<' + groupTag + '>' + escHtml(line.slice(4)) + '</' + groupTag + '><ul>'; open = true; }
    else if (line.startsWith('- ')) html += '<li>' + inline(line.slice(2)) + '</li>';
    else if (line.trim()) html += '<p class="muted">' + inline(line.trim()) + '</p>';
  }
  return html + (open ? '</ul>' : '');
}
const longDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
// The install page shows only what this release brings (including versions folded into it).
function notesHtml() {
  const list = entriesFor(changelog, version, released ? released.concat(version) : null);
  if (list.length <= 1) return list.length ? entryHtml(list[0], 'h3') : '';
  const older = list.slice(1).map((r) => r.version);
  return '<p class="muted">Includes ' + older.join(' and ') + ', which ' + (older.length > 1 ? 'were' : 'was') + ' not released on its own.</p>' +
    list.map((r) => '<h3 class="ver">' + escHtml(r.version) + '</h3>' + entryHtml(r, 'h4')).join('');
}
// The changelog page: every version, newest first.
function historyHtml() {
  const isReleased = (v) => !released || released.includes(v) || v === version;
  return changelog.map((r, i) => {
    const pub = isReleased(r.version);
    const into = pub ? null : changelog.slice(0, i).reverse().find((x) => isReleased(x.version));
    return '<section class="rel" id="v' + escHtml(r.version) + '"><h2>' + escHtml(r.version) + '</h2>' +
      '<p class="meta">' + longDate(r.date) + ' · ' + (pub ? '<a href="' + escHtml(r.link) + '">GitHub release</a>' : 'released as part of <a href="#v' + escHtml(into ? into.version : version) + '">' + escHtml(into ? into.version : version) + '</a>') + '</p>' +
      entryHtml(r, 'h3') + '</section>';
  }).join('');
}

// Site and sheet changes: live as soon as they merge, so they're dated by when their fragment
// was added (from git; today for one that isn't committed yet), newest first, one entry a day.
function addedOn(file) {
  try {
    const out = execFileSync('git', ['log', '--no-renames', '--diff-filter=A', '--format=%cs', '--', file], { cwd: root, encoding: 'utf8' }).trim().split('\n');
    if (out[out.length - 1]) return out[out.length - 1];
  } catch {}
  return new Date().toISOString().slice(0, 10);
}
function siteHistoryHtml() {
  const days = {};
  for (const f of readFragments(siteFragmentDir)) {
    const d = addedOn(f.file);
    days[d] = days[d] || {};
    for (const [g, items] of Object.entries(f.groups)) days[d][g] = (days[d][g] || []).concat(items);
  }
  const dates = Object.keys(days).sort().reverse();
  if (!dates.length) return '<p class="muted">No changes yet.</p>';
  return dates.map((d) => '<section class="rel" id="site-' + d + '"><h2>' + longDate(d) + '</h2>' +
    ['Changed', 'Added', 'Removed', 'Fixed'].filter((g) => days[d][g])
      .map((g) => '<h3>' + g + '</h3><ul>' + days[d][g].map((x) => '<li>' + inline(x) + '</li>').join('') + '</ul>').join('') +
    '</section>').join('');
}

const fill = (text) => text
  .replaceAll('{{NOTES}}', notesHtml())
  .replaceAll('{{VERSION}}', version)
  .replaceAll('{{XPI}}', file)
  .replaceAll('{{CHROME_ZIP}}', `${repo}/releases/download/v${version}/correspondence-chrome-${version}.zip`)
  .replaceAll('{{REPO}}', repo);
// Extensions and sheets read this to tell people an update is out.
writeFileSync(join(out, 'version.json'), JSON.stringify({ version }) + '\n');
writeFileSync(join(out, 'index.html'), fill(readFileSync(join(root, 'site', 'index.html'), 'utf8')));
writeFileSync(join(out, 'privacy.html'), fill(readFileSync(join(root, 'site', 'privacy.html'), 'utf8')));
writeFileSync(join(out, 'changelog.html'), fill(readFileSync(join(root, 'site', 'changelog.html'), 'utf8')).replaceAll('{{HISTORY}}', historyHtml()).replaceAll('{{SITE_HISTORY}}', siteHistoryHtml()));

// The sheet app. sheet.html is the engine with its placeholders left in: opened with ?id=… it
// loads that character from the browser's library, and the library fills it in for exports.
const sheet = join(root, 'sheet');
copyFileSync(join(sheet, 'app', 'index.html'), join(out, 'sheets', 'index.html'));
copyFileSync(join(sheet, 'app', 'table.html'), join(out, 'sheets', 'table.html'));
copyFileSync(join(sheet, 'engine.html'), join(out, 'sheets', 'sheet.html'));
copyFileSync(join(sheet, 'characters', 'sample.json'), join(out, 'sheets', 'sample.json'));
copyFileSync(join(sheet, 'character.schema.json'), join(out, 'sheets', 'character.schema.json'));
copyFileSync(join(sheet, 'ai-prompt.md'), join(out, 'sheets', 'ai-prompt.md'));
console.log('site built for', version, xpi ? '' : '(no add-on)');
