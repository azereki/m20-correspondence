// Builds the GitHub Pages site for a signed release:
//   site-dist/index.html                 install page
//   site-dist/privacy.html               privacy policy (Chrome Web Store listing)
//   site-dist/updates.json               Firefox/Zen update manifest (manifest.json → update_url)
//   site-dist/correspondence-<v>.xpi      the signed add-on, served as application/x-xpinstall
// Usage: node scripts/make-site.mjs dist/correspondence-<version>.xpi
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const xpi = process.argv[2];
if (!xpi) throw new Error('Pass the path to the signed .xpi');

const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const gecko = manifest.browser_specific_settings.gecko;
const version = manifest.version;
const base = new URL('./', gecko.update_url).href;            // https://<user>.github.io/<repo>/
const repo = manifest.homepage_url;                             // https://github.com/<user>/<repo>
const file = basename(xpi);
const out = join(root, 'site-dist');
mkdirSync(out, { recursive: true });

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

const page = readFileSync(join(root, 'site', 'index.html'), 'utf8')
  .replaceAll('{{VERSION}}', version)
  .replaceAll('{{XPI}}', file)
  .replaceAll('{{CHROME_ZIP}}', `${repo}/releases/download/v${version}/correspondence-chrome-${version}.zip`)
  .replaceAll('{{REPO}}', repo);
writeFileSync(join(out, 'index.html'), page);
writeFileSync(join(out, 'privacy.html'), readFileSync(join(root, 'site', 'privacy.html'), 'utf8').replaceAll('{{REPO}}', repo));
console.log('site built for', version, 'sha256', hash);
