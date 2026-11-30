// Repackages the web-ext build for Chrome and Edge: same files, but the manifest
// drops the Firefox-only keys (browser_specific_settings, background.scripts)
// so the Chrome Web Store sees a clean Manifest V3 package.
// Usage: node scripts/package-chrome.mjs <web-ext-build.zip> <out.zip>
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [src, out] = process.argv.slice(2).map((p) => p && resolve(p));
if (!src || !out) throw new Error('Usage: node scripts/package-chrome.mjs <web-ext-build.zip> <out.zip>');

const dir = mkdtempSync(join(tmpdir(), 'correspondence-chrome-'));
try {
  execFileSync('unzip', ['-q', src, '-d', dir]);
  const mf = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  delete mf.browser_specific_settings;
  if (mf.background) mf.background = { service_worker: mf.background.service_worker };
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(mf, null, 2) + '\n');
  if (existsSync(out)) rmSync(out);
  execFileSync('zip', ['-q', '-r', '-X', out, '.'], { cwd: dir });
  console.log('Chrome package', out, 'version', mf.version);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
