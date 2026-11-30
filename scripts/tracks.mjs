// Sorts a pull request's files into the two release tracks (see changes/README.md):
//   extension  what ships in the add-on. It reaches players only through a release that goes to
//              Mozilla and the Chrome Web Store, and its notes go in changes/<branch-name>.md.
//   site       the GitHub Pages site and the sheets. It goes live when it merges to main, and its
//              notes go in changes/site/<branch-name>.md.
// Anything else (tests, docs, CI, release tooling) is in neither track and needs no fragment.
//
//   node scripts/tracks.mjs labels < paths       print the tracks the paths touch, one per line
//   node scripts/tracks.mjs check  < name-status fail unless each track touched has its fragment and
//       CHANGELOG.md is left alone. Input is `git diff --name-status` output. LABELS (comma separated)
//       holds the pull request's labels: no-changelog waives both rules.
//
// No dependencies.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const TRACKS = {
  extension: [/^manifest\.json$/, /^src\//, /^popup\.(html|js)$/, /^icons\//, /^web-ext-config\.cjs$/],
  site: [/^site\//, /^sheet\//, /^scripts\/make-site\.mjs$/]
};
const FRAGMENT = {
  extension: /^changes\/(?!README\.md$)[^/]+\.md$/,
  site: /^changes\/site\/(?!README\.md$)[^/]+\.md$/
};
const WHERE = { extension: 'changes/<branch-name>.md', site: 'changes/site/<branch-name>.md' };

export function tracksFor(paths) {
  return Object.keys(TRACKS).filter((t) => paths.some((p) => TRACKS[t].some((re) => re.test(p))));
}

// `git diff --name-status` lines: "M\tpath", "A\tpath", "D\tpath", "R100\told\tnew".
export function parseNameStatus(text) {
  return text.split(/\r?\n/).filter(Boolean).map((line) => {
    const [status, ...paths] = line.split('\t');
    return { status: status[0], paths };
  });
}

export function problems(changes, labels = []) {
  if (labels.includes('no-changelog')) return [];
  const all = changes.flatMap((c) => c.paths);
  const written = changes.filter((c) => c.status !== 'D').map((c) => c.paths[c.paths.length - 1]);
  const out = [];
  if (written.includes('CHANGELOG.md')) out.push("Don't edit CHANGELOG.md. Describe the change in a changes/ fragment; a release folds the extension fragments into CHANGELOG.md.");
  for (const t of tracksFor(all)) {
    if (!written.some((p) => FRAGMENT[t].test(p))) {
      out.push('This changes the ' + t + ', so add a fragment, ' + WHERE[t] + ', that describes it for players (see changes/README.md). If players won\'t notice it, ask the maintainer to label the pull request no-changelog.');
    }
  }
  return out;
}

function main() {
  const [cmd] = process.argv.slice(2);
  const input = readFileSync(0, 'utf8');
  if (cmd === 'labels') {
    const tracks = tracksFor(input.split(/\r?\n/).filter(Boolean));
    if (tracks.length) process.stdout.write(tracks.join('\n') + '\n');
  } else if (cmd === 'check') {
    const changes = parseNameStatus(input);
    const labels = String(process.env.LABELS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const tracks = tracksFor(changes.flatMap((c) => c.paths));
    console.log('Tracks: ' + (tracks.join(', ') || 'none'));
    const found = problems(changes, labels);
    if (labels.includes('no-changelog')) console.log('Labelled no-changelog, so no fragment is needed.');
    found.forEach((p) => console.log('::error::' + p));
    process.exit(found.length ? 1 : 0);
  } else {
    console.error('Usage: node scripts/tracks.mjs labels < paths | check < name-status');
    process.exit(2);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
