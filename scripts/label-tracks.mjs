// PR metadata and filenames are data, never commands or checkout references.
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { tracksFor } from './tracks.mjs';

const definitions = {
  extension: { color: '5319e7', description: 'Ships in the add-on; goes out in the next release to Mozilla and Google' },
  site: { color: '0e8a16', description: 'Site and sheets; live when it merges' }
};

// A completed PR CI run only needs to update its associated PRs. Fork runs
// without associated PR metadata are covered by the periodic full scan.
export function targetsForEvent(eventName, event) {
  if (eventName !== 'workflow_run' || event.workflow_run?.event !== 'pull_request') return null;
  return [...new Set((event.workflow_run.pull_requests || []).map(pr => pr.number).filter(Number.isSafeInteger))];
}

export async function reconcile(api, targets = null) {
  const labels = await api.labels();
  for (const [name, details] of Object.entries(definitions)) {
    const existing = labels.find(label => label.name.toLowerCase() === name);
    if (!existing) await api.createLabel(name, details);
    else if (existing.color.toLowerCase() !== details.color || existing.description !== details.description) await api.updateLabel(existing.name, details);
  }
  const errors = [];
  for (const pr of targets === null ? await api.openPulls() : targets.map(number => ({number}))) {
    try {
      const current = await api.pull(pr.number);
      if (current.state !== 'open') continue;
      // GitHub caps the files API at 3,000. Do not label an incomplete diff.
      if (current.changed_files > 3000) { console.warn(`::warning::#${pr.number}: more than 3,000 changed files; skipped`); continue; }
      const files = await api.files(pr.number);
      if (files.length !== current.changed_files) { console.warn(`::warning::#${pr.number}: incomplete changed-file list; retry on the next run`); continue; }
      const fresh = await api.pull(pr.number);
      if (fresh.state !== 'open' || fresh.head.sha !== current.head.sha || fresh.base.sha !== current.base.sha) {
        console.warn(`::warning::#${pr.number}: pull request changed during classification; retry on the next run`); continue;
      }
      const wanted = tracksFor(files.flatMap(f => [f.filename, f.previous_filename].filter(Boolean)));
      const existing = fresh.labels.map(label => label.name.toLowerCase());
      for (const name of Object.keys(definitions)) {
        if (wanted.includes(name) && !existing.includes(name)) await api.add(pr.number, name);
        if (!wanted.includes(name) && existing.includes(name)) await api.remove(pr.number, name);
      }
      console.log(`#${pr.number}: ${wanted.join(', ') || 'none'}`);
    } catch (error) { errors.push(`#${pr.number}: ${error.message}`); }
  }
  if (errors.length) throw new Error(errors.join('\n'));
}

export function githubApi(repo, token, fetchFn = fetch) {
  const root = `https://api.github.com/repos/${repo}`;
  async function request(path, options = {}) {
    const response = await fetchFn(root + path, { signal: AbortSignal.timeout(30000), ...options, headers: {
      Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json', ...(options.headers || {})
    } });
    if (!response.ok) throw new Error(`GitHub API ${response.status} for ${path}`);
    return response.status === 204 ? null : response.json();
  }
  async function pages(path, maxPages = Infinity) {
    const result = [];
    for (let page = 1; ; page++) {
      const rows = await request(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
      result.push(...rows);
      if (rows.length < 100 || page === maxPages) return result;
    }
  }
  return {
    labels: () => pages('/labels'),
    createLabel: (name, details) => request('/labels', { method: 'POST', body: JSON.stringify({name, ...details}) }),
    updateLabel: (name, details) => request(`/labels/${encodeURIComponent(name)}`, { method: 'PATCH', body: JSON.stringify(details) }),
    openPulls: () => pages('/pulls?state=open'),
    pull: number => request(`/pulls/${number}`),
    files: number => pages(`/pulls/${number}/files`, 30),
    add: (number, name) => request(`/issues/${number}/labels`, { method: 'POST', body: JSON.stringify({labels: [name]}) }),
    remove: (number, name) => request(`/issues/${number}/labels/${encodeURIComponent(name)}`, { method: 'DELETE' })
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  reconcile(githubApi(process.env.REPO, process.env.GH_TOKEN), targetsForEvent(process.env.GITHUB_EVENT_NAME, event)).catch(error => { console.error(error); process.exitCode = 1; });
}
