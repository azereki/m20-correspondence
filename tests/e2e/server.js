// Mock HTTPS host for the e2e tests: a fake Roll20 editor, the sheet on the sheet-app host,
// and the GitHub Pages site from site-dist (build it first: node scripts/make-site.mjs).
//
// The fake game runs the real Correspondence Mod (mod/correspondence.js) in a vm with a small fake of
// Roll20's Mod API. Open the editor as a player with /editor/?player=<id>&gm=0|1 (and optionally
// &name=<display name>, which defaults to the id). On Send, lines starting with `!` go to the Mod
// (POST /api) and are never shown, as in Roll20. Each page long-polls GET /inbox for the Mod's whispers
// to its player: `/w gm` reaches every player opened with gm=1, `/w "<name>"` the players with that
// display name. They are shown as `(From Correspondence): <text>` whispers. &mod=0 leaves the Mod out
// of that page's game; the editor without a player (/editor/) is a game without the Mod.
// POST /reset starts the Mod again with empty state (sync.js does this first).
const https = require('https');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SHEET = process.argv[2];
const MOD_SRC = fs.readFileSync(path.join(__dirname, '../../mod/correspondence.js'), 'utf8');

/* ---------- The fake game: players, the Mod, and whispers ---------- */
const players = {}; // id -> { name, gm }
let inbox = [];     // { seq, to: playerId, text }
let seq = 0;
let waiters = [];   // long polls: { player, after, done }
let mod = null;

function deliver(to, text) {
  inbox.push({ seq: ++seq, to, text });
  if (inbox.length > 5000) inbox = inbox.slice(-2500);
  waiters = waiters.filter((w) => {
    if (w.player !== to) return true;
    w.done();
    return false;
  });
}

// Roll20's sendChat, as far as the Mod uses it: whispers to the GMs or to one player by name.
function sendChat(from, text) {
  const m = /^\/w (?:"([^"]*)"|(gm)) ([\s\S]*)$/.exec(String(text));
  if (!m) return;
  Object.keys(players).forEach((id) => {
    if (m[2] ? players[id].gm : players[id].name === m[1]) deliver(id, m[3]);
  });
}

function loadMod() {
  const handlers = {};
  const sandbox = {
    state: {},
    on: (ev, fn) => { handlers[ev] = fn; },
    sendChat,
    playerIsGM: (id) => !!(players[id] && players[id].gm),
    getObj: (type, id) => (type === 'player' && Object.prototype.hasOwnProperty.call(players, id) ? { get: (k) => (k === '_displayname' ? players[id].name : undefined) } : undefined),
    log: () => {}
  };
  vm.runInNewContext(MOD_SRC, sandbox);
  if (handlers.ready) handlers.ready();
  return handlers;
}
mod = loadMod();

function toMod(playerId, content) {
  if (typeof content !== 'string' || content.charAt(0) !== '!' || !players[playerId] || !mod['chat:message']) return;
  try { mod['chat:message']({ type: 'api', playerid: playerId, who: players[playerId].name, content }); }
  catch (e) { console.log('Mod error:', e && e.stack || e); }
}

/* ---------- The fake editor page ---------- */
function roll20(game) {
  const cfg = JSON.stringify(game).replace(/</g, '\\u003c');
  return `<!doctype html><html><head><title>Mock Roll20 Game</title></head><body>
<div id="textchat"><div class="content"></div></div>
<div id="textchat-input"><textarea contenteditable="true"></textarea><button class="btn">Send</button></div>
<script>
window.__posted = []; window.__forced = null; window.__game = ${cfg};
// The Mod's whispers to this player, shown the way Roll20 shows a whisper.
(function poll(after) {
  if (!__game.player) return;
  fetch('/inbox?player=' + encodeURIComponent(__game.player) + '&after=' + after).then((r) => r.json()).then((r) => {
    r.texts.forEach((t) => {
      const m = document.createElement('div'); m.className = 'message whisper';
      const by = document.createElement('span'); by.className = 'by'; by.textContent = '(From Correspondence):';
      m.appendChild(by); m.appendChild(document.createTextNode(' ' + t));
      document.querySelector('#textchat .content').appendChild(m);
    });
    poll(r.cursor);
  }, () => setTimeout(() => poll(after), 1000));
})(__game.cursor);
// Mod commands reach the Mod in the order they were sent.
let toMod = Promise.resolve();
document.querySelector('#textchat-input .btn').addEventListener('click', () => {
  const ta = document.querySelector('#textchat-input textarea'); const v = ta.value; ta.value = '';
  if (!v.trim()) return; __posted.push(v);
  if (v.charAt(0) === '!') {
    if (__game.mod) toMod = toMod.then(() => fetch('/api', { method: 'POST', body: JSON.stringify({ player: __game.player, content: v }) })).catch(() => {});
    return;
  }
  if (window.__noRender) return;
  if (window.__archiveFirst) {
    const old = document.createElement('div'); old.className = 'message general';
    old.innerHTML = '<div class="sheet-rolltemplate-default">old card <span class="inlinerollresult showtip" title="Rolling 1d10 = (4)">4</span></div>';
    document.querySelector('#textchat .content').appendChild(old);
  }
  const render = () => setTimeout(() => {
    const m = document.createElement('div'); m.className = 'message general';
    const parts = v.split(/(\\[\\[\\d+d10(?:>\\d+)?(?:f1)?(?:\\[[^\\]]*\\])?\\]\\])/);
    if (parts.length > 1) {
      m.innerHTML = '<div class="sheet-rolltemplate-default"></div>';
      const box = m.firstChild;
      for (const p of parts) {
        const r = /^\\[\\[(\\d+)d10(?:>(\\d+))?(f1)?(\\[[^\\]]*\\])?\\]\\]$/.exec(p);
        if (!r) { box.appendChild(document.createTextNode(p)); continue; }
        const n = +r[1];
        const dice = Array.from({ length: n }, () => (window.__forced && window.__forced.length ? window.__forced.shift() : 1 + Math.floor(Math.random() * 10)));
        const total = r[2] ? dice.filter((x) => x >= +r[2]).length - (r[3] ? dice.filter((x) => x === 1).length : 0) : dice.reduce((a, b) => a + b, 0);
        const title = 'Rolling ' + r[0].slice(2, -2) + ' = (' + dice.map((x) => '<span class="basicdiceroll' + (x === 10 ? ' critsuccess' : '') + (x === 1 ? ' critfail' : '') + '">' + x + '</span>').join('+') + ')';
        const s = document.createElement('span'); s.className = 'inlinerollresult showtip';
        if (window.__lateTitle) setTimeout(() => s.setAttribute('title', title), 1200); else s.setAttribute('title', title);
        s.textContent = total; box.appendChild(s);
      }
    } else m.textContent = v;
    document.querySelector('#textchat .content').appendChild(m);
  }, window.__archiveFirst ? 2000 : 200);
  // Like a throttled background tab: nothing shows until the tab is looked at.
  if (window.__holdWhileHidden && document.hidden) document.addEventListener('visibilitychange', function go() { if (!document.hidden) { document.removeEventListener('visibilitychange', go); render(); } });
  else render();
});
</script></body></html>`;
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 100000) req.destroy(); });
    req.on('end', () => resolve(body));
  });
}

async function game(req, res) {
  const url = new URL(req.url, 'https://app.roll20.net');
  const q = url.searchParams;
  const json = (v) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(v)); };
  if (req.method === 'POST' && url.pathname === '/api') {
    let m = null;
    try { m = JSON.parse(await readBody(req)); } catch (e) { m = null; }
    if (m) toMod(m.player, m.content);
    return json({ ok: true });
  }
  if (req.method === 'POST' && url.pathname === '/reset') {
    mod = loadMod(); inbox = [];
    return json({ ok: true });
  }
  if (url.pathname === '/inbox') {
    const player = q.get('player') || '';
    const after = Number(q.get('after')) || 0;
    const answer = () => json({ cursor: seq, texts: inbox.filter((m) => m.to === player && m.seq > after).map((m) => m.text) });
    if (inbox.some((m) => m.to === player && m.seq > after)) return answer();
    const w = { player, done: () => { clearTimeout(t); answer(); } };
    const t = setTimeout(() => { waiters = waiters.filter((x) => x !== w); answer(); }, 20000);
    waiters.push(w);
    req.on('close', () => { clearTimeout(t); waiters = waiters.filter((x) => x !== w); });
    return;
  }
  const player = q.get('player') || '';
  if (player) players[player] = { name: q.get('name') || player, gm: q.get('gm') === '1' };
  res.end(roll20({ player, mod: !!player && q.get('mod') !== '0', cursor: seq }));
}

https.createServer({ key: fs.readFileSync(path.join(__dirname, 'key.pem')), cert: fs.readFileSync(path.join(__dirname, 'cert.pem')) }, (req, res) => {
  const host = (req.headers.host || '').split(':')[0];
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (host === 'app.roll20.net') return game(req, res);
  if (host === 'azereki.github.io') {
    if (SHEET && new URL(req.url, 'https://x').pathname === '/m20-correspondence/e2e/sheet.html') return res.end(fs.readFileSync(SHEET));
    const site = path.join(__dirname, '../../site-dist');
    let rel = decodeURIComponent(new URL(req.url, 'https://x').pathname).replace(/^\/m20-correspondence\//, '');
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const file = path.join(site, rel);
    if (!file.startsWith(site) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end('not found'); }
    const types = { '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8' };
    res.setHeader('content-type', types[path.extname(file)] || 'application/octet-stream');
    return res.end(fs.readFileSync(file));
  }
  res.statusCode = 404; res.end('nope');
}).listen(8443, () => console.log('listening'));
