// Builds the GitHub Pages site:
//   site-dist/index.html                 install page
//   site-dist/privacy.html               privacy policy (Chrome Web Store listing)
//   site-dist/sheets/                    the sheet app: library, sheet page, sample, format, AI prompt
//   site-dist/updates.json               Firefox/Zen update manifest (manifest.json → update_url)
//   site-dist/correspondence-<v>.xpi      the signed add-on, served as application/x-xpinstall
// Usage: node scripts/make-site.mjs dist/correspondence-<version>.xpi
//        node scripts/make-site.mjs        (no add-on: for previewing the site and the sheet app)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const xpi = process.argv[2];

const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const gecko = manifest.browser_specific_settings.gecko;
const version = manifest.version;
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

const fill = (text) => text
  .replaceAll('{{VERSION}}', version)
  .replaceAll('{{XPI}}', file)
  .replaceAll('{{CHROME_ZIP}}', `${repo}/releases/download/v${version}/correspondence-chrome-${version}.zip`)
  .replaceAll('{{REPO}}', repo);
// Extensions and sheets read this to tell people an update is out.
writeFileSync(join(out, 'version.json'), JSON.stringify({ version }) + '\n');
writeFileSync(join(out, 'index.html'), fill(readFileSync(join(root, 'site', 'index.html'), 'utf8')));
writeFileSync(join(out, 'privacy.html'), fill(readFileSync(join(root, 'site', 'privacy.html'), 'utf8')));

// The sheet app. sheet.html is the engine with its placeholders left in: opened with ?id=… it
// loads that character from the browser's library, and the library fills it in for exports.
const sheet = join(root, 'sheet');
copyFileSync(join(sheet, 'app', 'index.html'), join(out, 'sheets', 'index.html'));
copyFileSync(join(sheet, 'engine.html'), join(out, 'sheets', 'sheet.html'));
copyFileSync(join(sheet, 'characters', 'sample.json'), join(out, 'sheets', 'sample.json'));
copyFileSync(join(sheet, 'character.schema.json'), join(out, 'sheets', 'character.schema.json'));
copyFileSync(join(sheet, 'ai-prompt.md'), join(out, 'sheets', 'ai-prompt.md'));
console.log('site built for', version, xpi ? '' : '(no add-on)');
