// Builds one sheet page per character: node sheet/build.mjs [character.json ...]
// With no arguments it builds every *.json in sheet/characters (and private/).
// Output goes to sheet/dist/<id>.html, a standalone page that opens in a browser on its own.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const engine = readFileSync(join(here, 'engine.html'), 'utf8');
const listJson = (dir) => existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => join(dir, f)) : [];
const inputs = process.argv.slice(2).length ? process.argv.slice(2) : [...listJson(join(here, 'characters')), ...listJson(join(here, 'characters', 'private'))];
const out = join(here, 'dist');
mkdirSync(out, { recursive: true });

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
for (const file of inputs) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  if (!data.id || !data.name) throw new Error(file + ': a character needs "id" and "name"');
  // Keep the JSON inert inside <script>: no "</script>" or "<!--" can close it early.
  const json = JSON.stringify(data, null, 2).replace(/</g, '\\u003c');
  const html = engine.replace('__TITLE__', escapeHtml(data.name)).replace('__CHARACTER__', () => json);
  const target = join(out, data.id + '.html');
  writeFileSync(target, html);
  console.log('built', target);
}
