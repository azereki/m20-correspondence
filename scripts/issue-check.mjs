// Checks an issue against the standard in AGENTS.md (Contributing → Issues), so whoever picks it
// up can work from the issue alone.
//
//   node scripts/issue-check.mjs --title "<title>" --body-file <path|->   check a draft before filing it
//   node scripts/issue-check.mjs --issue <number>                         check a filed issue (needs gh)
//   node scripts/issue-check.mjs --linked --body-file <path|->            print the issues a pull request closes
//
// Add --json for {ok, type, problems}. Exits 1 when the issue falls short, listing every problem.
// The Issue standards workflow runs the same check and labels the issue agent-ready or needs-info.
// No dependencies.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const TYPES = ['Bug', 'Security', 'Feature', 'Improvement', 'Suggestion'];
export const SECTIONS = ['Summary', 'Goal', 'Scope', 'Acceptance criteria', 'Testing'];
const TITLE = new RegExp('^(' + TYPES.join('|') + '):[ \t]*(.*)$');
const HEADING = /^#{2,3}[ \t]+(.+?)[ \t]*#*[ \t]*$/;
const PLACEHOLDER = /^(none|unknown|n\/?a|tbd|to be decided|_no response_)\.?$/i;
const TBD = /^(tbd|to be decided)\.?$/i;
const CHECKBOX = /^[ \t]*[-*] \[[ xX]\][ \t]+\S/m;

const strip = (text) => String(text || '').replace(/\r\n?/g, '\n')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, '');

export function checkTitle(title) {
  const problems = [];
  const t = String(title || '').trim();
  const m = t.match(TITLE);
  if (!m) {
    problems.push('Title must start with one of ' + TYPES.map((x) => '`' + x + ':`').join(', ') + ', then a space and a description.');
    return { type: null, problems };
  }
  const desc = m[2].trim();
  if (desc.length < 10) problems.push('Title needs a specific description after `' + m[1] + ':` (at least 10 characters).');
  else {
    if (!/^[A-Z0-9`"'(]/.test(desc)) problems.push('Start the title\'s description with a capital letter (sentence case).');
    if (/\.$/.test(desc)) problems.push('Drop the full stop at the end of the title.');
  }
  return { type: m[1], problems };
}

// Returns {name: content} for the standard sections it finds (## or ###; issue forms write ###),
// plus the order they appeared in.
export function sections(body) {
  const found = {};
  const order = [];
  let cur = null;
  for (const line of strip(body).split('\n')) {
    const h = line.match(HEADING);
    if (h) {
      const name = SECTIONS.find((s) => s.toLowerCase() === h[1].toLowerCase());
      cur = name && !(name in found) ? name : null;
      if (cur) { found[cur] = ''; order.push(cur); }
      continue;
    }
    if (cur) found[cur] += line + '\n';
  }
  for (const k of Object.keys(found)) found[k] = found[k].trim();
  return { found, order };
}

export function checkIssue({ title, body }) {
  const { type, problems } = checkTitle(title);
  const { found, order } = sections(body);
  const suggestion = type === 'Suggestion';
  const missing = SECTIONS.filter((s) => !(s in found));
  if (missing.length) problems.push('Add the missing section' + (missing.length > 1 ? 's' : '') + ': ' + missing.map((s) => '`## ' + s + '`').join(', ') + '.');
  if (!missing.length && order.join() !== SECTIONS.join()) problems.push('Put the sections in this order: ' + SECTIONS.join(', ') + '.');
  const filled = (s) => found[s] && !/^_no response_$/i.test(found[s]);
  for (const s of SECTIONS) {
    if (!(s in found)) continue;
    const text = found[s];
    if (!filled(s)) { problems.push('`' + s + '` is empty. Write `Unknown` if you don\'t know' + (s === 'Scope' ? '.' : ', and say what is missing.')); continue; }
    if (s === 'Summary' && (PLACEHOLDER.test(text) || text.length < 20)) problems.push('`Summary` must say what this is about in a sentence or more.');
    if (s === 'Goal' && PLACEHOLDER.test(text)) problems.push('`Goal` must say why this matters.');
    if (s === 'Acceptance criteria' && !CHECKBOX.test(text) && !(suggestion && TBD.test(text)))
      problems.push('`Acceptance criteria` needs at least one checklist item (`- [ ] …`)' + (suggestion ? ', or `To be decided` for a suggestion.' : '.'));
    if (s === 'Testing' && PLACEHOLDER.test(text) && !(suggestion && TBD.test(text)))
      problems.push('`Testing` must say how to prove the work' + (suggestion ? ', or `To be decided` for a suggestion.' : '.'));
  }
  return { ok: problems.length === 0, type: type ? type.toLowerCase() : null, problems };
}

// Issue numbers a pull request description closes (Closes #12, Fixes #3, Resolves #7).
export function linkedIssues(body) {
  const re = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)[ \t]*:?[ \t]+#(\d+)\b/gi;
  const out = new Set();
  for (const m of strip(body).matchAll(re)) out.add(Number(m[1]));
  return [...out];
}

function main(argv) {
  const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const json = argv.includes('--json');
  const readBody = () => { const f = arg('--body-file'); return f === undefined ? '' : readFileSync(f === '-' ? 0 : f, 'utf8'); };
  if (argv.includes('--linked')) { console.log(linkedIssues(readBody()).join(' ')); return 0; }
  let title = arg('--title'), body;
  if (arg('--issue')) {
    const raw = execFileSync('gh', ['issue', 'view', arg('--issue'), '--json', 'title,body'], { encoding: 'utf8' });
    ({ title, body } = JSON.parse(raw));
  } else if (title === undefined) {
    console.error('usage: node scripts/issue-check.mjs (--title "<title>" --body-file <path|-> | --issue <number> | --linked --body-file <path|->) [--json]');
    return 2;
  } else body = readBody();
  const result = checkIssue({ title, body });
  if (json) console.log(JSON.stringify(result));
  else if (result.ok) console.log('Issue meets the standard.');
  else console.log('Issue falls short of the standard in AGENTS.md:\n' + result.problems.map((p) => '- ' + p).join('\n'));
  return result.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) process.exitCode = main(process.argv.slice(2));
