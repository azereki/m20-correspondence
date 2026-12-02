/*
 * Service worker: routes requests from the character sheet bridge (and the
 * popup) to the most recently used Roll20 game tab.
 */
'use strict';

// Firefox/Zen expose promise-based `browser`; Chrome/Edge use `chrome`.
const api = globalThis.browser || globalThis.chrome;

const DEFAULTS = { enabled: true, postOutcome: true, whisperDefault: false };
const ROLL20_TABS = ['https://app.roll20.net/editor*'];

// The latest release, from the GitHub Pages site; looked up at most every 6 hours.
const VERSION_URL = 'https://azereki.github.io/m20-correspondence/version.json';
const UPDATE_URL = 'https://azereki.github.io/m20-correspondence/#update';
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function versionInfo() {
  const installed = api.runtime.getManifest().version;
  let { latestVersion, latestCheckedAt } = await api.storage.local.get({ latestVersion: '', latestCheckedAt: 0 });
  if (Date.now() - latestCheckedAt > 6 * 60 * 60 * 1000) {
    try {
      const r = await fetch(VERSION_URL, { cache: 'no-cache' });
      const j = await r.json();
      if (j && /^\d+\.\d+\.\d+$/.test(j.version)) latestVersion = j.version;
      latestCheckedAt = Date.now();
      await api.storage.local.set({ latestVersion, latestCheckedAt });
    } catch (e) { /* offline or blocked: try again next time */ }
  }
  return { version: installed, latest: latestVersion || '', updateAvailable: !!latestVersion && newer(latestVersion, installed), updateUrl: UPDATE_URL };
}

async function getSettings() {
  return Object.assign({}, DEFAULTS, await api.storage.sync.get(DEFAULTS));
}

// With several game tabs open (an old tab Roll20 may have disconnected, a second window), prefer one
// whose page is visible, then the most recently used.
async function findRoll20Tab() {
  const tabs = await api.tabs.query({ url: ROLL20_TABS });
  if (!tabs.length) return null;
  tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  if (tabs.length === 1) return tabs[0];
  const ask = (t) => Promise.race([
    api.tabs.sendMessage(t.id, { target: 'roll20', type: 'status' }).then((r) => (r && r.status) || null, () => null),
    new Promise((res) => setTimeout(() => res(null), 1500))
  ]);
  const states = await Promise.all(tabs.map(ask));
  const live = tabs.map((t, i) => ({ t, s: states[i] })).filter((x) => x.s && x.s.chat && x.s.send);
  const pick = live.find((x) => !x.s.hidden) || live[0];
  const tab = pick ? pick.t : tabs[0];
  tab.roll20Tabs = tabs.length;
  return tab;
}

async function status() {
  const [base, v] = await Promise.all([roll20Status(), versionInfo()]);
  return Object.assign(base, v);
}

async function roll20Status() {
  const settings = await getSettings();
  const tab = await findRoll20Tab();
  if (!tab) return { ok: true, enabled: settings.enabled, connected: false, reason: 'No Roll20 game tab is open.' };
  try {
    const r = await api.tabs.sendMessage(tab.id, { target: 'roll20', type: 'status' });
    const s = (r && r.status) || {};
    return {
      ok: true,
      enabled: settings.enabled,
      connected: !!(s.chat && s.send),
      hidden: !!s.hidden,
      roll20Tabs: tab.roll20Tabs || 1,
      tabTitle: tab.title,
      reason: s.chat && s.send ? '' : 'Roll20 is open but its chat box has not loaded yet.'
    };
  } catch (e) {
    return { ok: true, enabled: settings.enabled, connected: false, tabTitle: tab.title,
      reason: 'Roll20 is open but was loaded before the extension. Reload the game tab.' };
  }
}

async function relay(type, request) {
  const settings = await getSettings();
  if (!settings.enabled) return { ok: false, delivery: type === 'rollResult' ? undefined : 'not-sent', error: 'The Roll20 bridge is switched off in the extension popup.' };
  // A result is collected from the tab that started the roll.
  let tab = null;
  if (type === 'rollResult') {
    const id = Number(request.tab);
    tab = Number.isInteger(id) ? await api.tabs.get(id).catch(() => null) : null;
    if (tab && !/^https:\/\/app\.roll20\.net\/editor/.test(tab.url || '')) tab = null;
    if (!tab) return { ok: false, error: 'The Roll20 tab that made this roll was closed.' };
  } else tab = await findRoll20Tab();
  if (!tab) return { ok: false, delivery: 'not-sent', error: 'No Roll20 game tab is open (app.roll20.net/editor).' };
  try {
    const resp = await api.tabs.sendMessage(tab.id, { target: 'roll20', type, request, settings });
    if (resp && type === 'rollStart' && resp.ok) resp.tab = tab.id;
    return resp || { ok: false, error: 'Roll20 did not answer.' };
  } catch (e) {
    return { ok: false, error: 'Could not reach the Roll20 tab. Reload the game tab and try again.' };
  }
}

/* ---------- Table sync ----------
 * Open sheets (any frame of the sheet app) send their character here; it is
 * packed into `!corr1 p ...` lines and posted through the Roll20 tab, which
 * reads the Mod's whispers back and forwards them as `syncIncoming`. The GM's
 * Table drives the `!corr1 gm ...` side. Everything lives in storage.session,
 * because the service worker can be stopped between messages:
 *   sync:sheets  { "<tabId>:<frameId>": {charId, name, blob, st} }
 *   sync:player  {secret, status: {charId: {sent, acked}}}
 *   sync:gm      {secret, mod, rows, pieces, gets, opened}
 * Line pacing and per-key coalescing of queued lines happen in the Roll20 tab.
 */

// Chrome's service worker loads the protocol here; Firefox lists src/sync.js first.
if (typeof importScripts === 'function' && !globalThis.CorrSync) importScripts('sync.js');
const Sync = globalThis.CorrSync;

const SYNC_OFF = 'The Roll20 bridge is switched off in the extension popup.';
const NO_ROLL20 = 'No Roll20 game tab is open (app.roll20.net/editor).';
const NO_TABLE = 'The Table is not open.';
const STATE_GAP = 1000;    // at most one state line per second per character
const ACK_WAIT = 15000;    // no ack by then: the Mod isn't installed
const MOD_WAIT = 15000;    // no hi by then: the Mod isn't installed
const KEEP_EVERY = 30000;  // gm keep; the Mod drops a GM after 75 s
const TABLE_ALIVE = 75000; // stop keeping once the Table has gone quiet this long
const GET_WAIT = 20000;    // give up on a gm get with no complete answer
const SYNC_ID = /^[a-z0-9-]{1,64}$/;
const PIECE_OK = /^[A-Za-z0-9_-]{1,1000}$/;
const ROLL20_EDITOR = /^https:\/\/app\.roll20\.net\/editor/;

const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
const isId = (v) => typeof v === 'string' && SYNC_ID.test(v);
const isPlayerId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 200;
const rowKey = (playerId, charId) => encodeURIComponent(playerId) + '/' + charId;

// Storage writes are read-modify-write; run them one at a time.
let syncChain = Promise.resolve();
function serial(fn) {
  const p = syncChain.then(fn);
  syncChain = p.catch(() => {});
  return p;
}

async function sessionGet(key, fallback) {
  const o = await api.storage.session.get(key);
  return o && o[key] !== undefined && o[key] !== null ? o[key] : fallback;
}
function sessionSet(key, value) {
  return api.storage.session.set({ [key]: value });
}

async function playerData() {
  let p = await sessionGet('sync:player', null);
  if (!p || !p.secret) {
    p = { secret: Sync.newSecret(), status: {} };
    await sessionSet('sync:player', p);
  }
  return p;
}

function frameKey(sender) {
  return sender && sender.tab && Number.isInteger(sender.tab.id) ? sender.tab.id + ':' + (sender.frameId || 0) : null;
}

function holds(sheets, charId) {
  return Object.keys(sheets).some((k) => sheets[k].charId === charId);
}

// {health, wp, q, px, name} with every value checked, or null.
function cleanState(st, name) {
  if (!st || typeof st !== 'object') return null;
  try {
    return Sync.decState(Sync.encState({
      health: st.health, wp: st.wp, q: st.q, px: st.px,
      name: typeof st.name === 'string' ? st.name : String(name || '')
    }));
  } catch (e) { return null; }
}

// Posts lines through the chosen Roll20 tab, after giving it the current secrets
// so it can recognise (and hide) the Mod's replies. Never rejects.
async function syncSend(lines, key) {
  try {
    if (!(await getSettings()).enabled) return { ok: false, error: SYNC_OFF };
    const tab = await findRoll20Tab();
    if (!tab) return { ok: false, error: NO_ROLL20 };
    const p = await sessionGet('sync:player', null);
    const gm = await sessionGet('sync:gm', null);
    const secrets = [p && p.secret, gm && gm.secret].filter(Boolean);
    await api.tabs.sendMessage(tab.id, { target: 'roll20', type: 'syncSecrets', secrets });
    const r = await api.tabs.sendMessage(tab.id, { target: 'roll20', type: 'syncPost', lines, key });
    return r && r.ok ? { ok: true } : { ok: false, error: (r && r.error) || 'Roll20 did not answer.' };
  } catch (e) {
    return { ok: false, error: 'Could not reach the Roll20 tab. Reload the game tab and try again.' };
  }
}

// State lines, per character: the newest waits until a second after the last one.
const stateGate = {};
function gateOf(charId) {
  return own(stateGate, charId) ? stateGate[charId] : (stateGate[charId] = { last: 0, timer: null, line: null });
}
function queueState(charId, line) {
  const g = gateOf(charId);
  g.line = line;
  if (g.timer) return;
  const wait = g.last + STATE_GAP - Date.now();
  if (wait <= 0) flushState(charId);
  else g.timer = setTimeout(() => { g.timer = null; flushState(charId); }, wait);
}
function flushState(charId) {
  const g = gateOf(charId);
  const line = g.line;
  g.line = null;
  if (!line) return;
  g.last = Date.now();
  syncSend([line], 'state:' + charId);
}
// A sheet carries its state, so anything queued before it is stale.
function stateSentWithSheet(charId) {
  const g = gateOf(charId);
  if (g.timer) clearTimeout(g.timer);
  g.timer = null;
  g.line = null;
  g.last = Date.now();
}

async function postSheet(secret, charId, name, blob, st) {
  const lines = Sync.playerLines.sheet(secret, charId, name, Sync.split(blob));
  if (st) lines.push(Sync.playerLines.state(secret, charId, st));
  stateSentWithSheet(charId);
  const r = await syncSend(lines, 'sheet:' + charId);
  if (r.ok) {
    await serial(async () => {
      const p = await sessionGet('sync:player', null);
      if (p && own(p.status, charId)) {
        p.status[charId].sent = Date.now();
        await sessionSet('sync:player', p);
      }
    });
  }
  return r;
}

// Bye shares the sheet's key, so it replaces a sheet still waiting to be posted.
function sendBye(secret, charId) {
  const g = gateOf(charId);
  if (g.timer) clearTimeout(g.timer);
  delete stateGate[charId];
  syncSend([Sync.playerLines.bye(secret, charId)], 'sheet:' + charId);
}

async function syncSheet(req, sender) {
  const where = frameKey(sender);
  const char = req.char;
  if (!where || !char || typeof char !== 'object' || Array.isArray(char)) return { ok: false, error: 'No character to sync.' };
  let stripped, blob;
  try {
    stripped = Sync.syncCopy(char);
    if (!Sync.validateSheet(stripped)) return { ok: false, error: 'This character cannot be synced.' };
    blob = await Sync.packSheet(stripped);
    Sync.split(blob);
  } catch (e) {
    return { ok: false, error: 'This character is too large to sync.' };
  }
  const charId = stripped.id;
  const st = cleanState(req.st, stripped.name);
  const job = await serial(async () => {
    const p = await playerData();
    const sheets = await sessionGet('sync:sheets', {});
    const old = own(sheets, where) ? sheets[where] : null;
    sheets[where] = { charId, name: stripped.name, blob, st };
    if (!own(p.status, charId)) p.status[charId] = { sent: 0, acked: 0 };
    const byes = old && old.charId !== charId && !holds(sheets, old.charId) ? [old.charId] : [];
    byes.forEach((id) => { delete p.status[id]; });
    await sessionSet('sync:sheets', sheets);
    await sessionSet('sync:player', p);
    return { secret: p.secret, byes };
  });
  job.byes.forEach((id) => sendBye(job.secret, id));
  postSheet(job.secret, charId, stripped.name, blob, st).catch(() => {});
  return { ok: true };
}

async function syncState(req, sender) {
  const where = frameKey(sender);
  const charId = req.charId;
  if (!where || !isId(charId)) return { ok: false, error: 'No character to sync.' };
  const job = await serial(async () => {
    const sheets = await sessionGet('sync:sheets', {});
    // Only a frame that has this character open may post its state.
    const entry = own(sheets, where) && sheets[where].charId === charId ? sheets[where] : null;
    if (!entry) return null;
    const st = cleanState(req.st, entry.name);
    if (!st) return null;
    entry.st = st;
    await sessionSet('sync:sheets', sheets);
    return { secret: (await playerData()).secret, st };
  });
  if (!job) return { ok: false, error: 'That state cannot be synced.' };
  queueState(charId, Sync.playerLines.state(job.secret, charId, job.st));
  return { ok: true };
}

// Drops frames' copies; says bye for characters no other frame still has open.
function dropFrames(match) {
  return serial(async () => {
    const sheets = await sessionGet('sync:sheets', {});
    const gone = [];
    Object.keys(sheets).forEach((k) => {
      if (match(k, sheets[k])) { gone.push(sheets[k].charId); delete sheets[k]; }
    });
    if (!gone.length) return null;
    await sessionSet('sync:sheets', sheets);
    const p = await playerData();
    const byes = gone.filter((id, i) => gone.indexOf(id) === i && !holds(sheets, id));
    byes.forEach((id) => { delete p.status[id]; });
    await sessionSet('sync:player', p);
    return { secret: p.secret, byes };
  }).then((job) => { if (job) job.byes.forEach((id) => sendBye(job.secret, id)); });
}

async function syncBye(req, sender) {
  const where = frameKey(sender);
  if (where && isId(req.charId)) await dropFrames((k, e) => k === where && e.charId === req.charId);
  return { ok: true };
}

// Characters whose unsent sheet is being posted now; polls don't post it twice.
const catchingUp = {};

async function syncStatus(req, sender) {
  if (!(await getSettings()).enabled) return { ok: true, state: 'off' };
  if (!(await findRoll20Tab())) return { ok: true, state: 'no-roll20' };
  const p = await sessionGet('sync:player', null);
  const s = p && isId(req.charId) && own(p.status, req.charId) ? p.status[req.charId] : null;
  if (s && s.acked) return { ok: true, state: 'synced' };
  // A sheet that arrived while Roll20 was closed or the bridge was off was never
  // posted; now that a tab is here, post the copy this frame holds.
  if (s && !s.sent && !own(catchingUp, req.charId)) {
    const where = frameKey(sender);
    const sheets = await sessionGet('sync:sheets', {});
    const e = where && own(sheets, where) && sheets[where].charId === req.charId ? sheets[where] : null;
    if (e) {
      catchingUp[req.charId] = true;
      postSheet(p.secret, e.charId, e.name, e.blob, e.st).catch(() => {})
        .then(() => { delete catchingUp[req.charId]; });
    }
  }
  if (s && s.sent && Date.now() - s.sent >= ACK_WAIT) return { ok: true, state: 'no-mod' };
  return { ok: true, state: 'waiting' };
}

// A row from the Mod, as the Table may use it, or null.
function cleanRow(r) {
  const row = r.row;
  if (!isPlayerId(r.playerId) || !isId(r.charId) || !row || typeof row !== 'object') return null;
  if (typeof row.name !== 'string' || row.name.length > 80) return null;
  if (typeof row.player !== 'string' || row.player.length > 80) return null;
  if (typeof row.updated !== 'number' || !isFinite(row.updated) || typeof row.open !== 'boolean') return null;
  // sheetAt: when the Mod last stored a sheet for this row; absent until it has one.
  if (row.sheetAt !== undefined && (typeof row.sheetAt !== 'number' || !isFinite(row.sheetAt))) return null;
  let st = null;
  if (row.st !== null) {
    const ok = row.st && typeof row.st === 'object' && !Array.isArray(row.st);
    const s = ok ? cleanState(Object.assign({}, row.st, { name: '' }), '') : null;
    if (!s) return null;
    st = { health: s.health, wp: s.wp, q: s.q, px: s.px };
  }
  const sheetAt = row.sheetAt === undefined ? null : row.sheetAt;
  return { playerId: r.playerId, charId: r.charId, name: row.name, player: row.player, st, updated: row.updated, sheetAt, open: row.open };
}

// Applies a reply stamped with the GM secret; true when gm changed.
function gmReply(gm, r) {
  const key = isPlayerId(r.playerId) && isId(r.charId) ? rowKey(r.playerId, r.charId) : null;
  if (r.kind === 'hi') gm.mod = 'ok';
  else if (r.kind === 'denied') gm.mod = 'denied';
  else if (r.kind === 'row') {
    const row = cleanRow(r);
    if (!row) return false;
    gm.rows[key] = row;
    if (gm.mod === 'unknown') gm.mod = 'ok';
  } else if (r.kind === 'gone' && key) {
    delete gm.rows[key];
    delete gm.pieces[key];
    delete gm.gets[key];
  } else if (r.kind === 'sheet' && key && own(gm.gets, key)) {
    const n = r.n, i = r.i;
    if (!Number.isInteger(n) || !Number.isInteger(i) || i < 1 || i > n || n > Sync.MAX_PIECES) return false;
    if (typeof r.piece !== 'string' || !PIECE_OK.test(r.piece)) return false;
    let pc = own(gm.pieces, key) ? gm.pieces[key] : null;
    if (!pc || pc.n !== n) pc = gm.pieces[key] = { n, parts: {} };
    pc.parts[i] = r.piece;
  } else return false;
  return true;
}

// The Roll20 content script, in a game tab.
function fromRoll20(sender) {
  const url = (sender && (sender.url || (sender.tab && sender.tab.url))) || '';
  return !!(sender && sender.tab) && ROLL20_EDITOR.test(url);
}

// A freshly loaded Roll20 tab asks which secrets the Mod's replies may carry.
async function syncSecretsGet(sender) {
  if (!fromRoll20(sender)) return { ok: false };
  const p = await sessionGet('sync:player', null);
  const gm = await sessionGet('sync:gm', null);
  return { ok: true, secrets: [p && p.secret, gm && gm.secret].filter(Boolean) };
}

async function syncIncoming(reply, sender) {
  if (!fromRoll20(sender)) return { ok: false };
  if (!reply || typeof reply !== 'object' || typeof reply.secret !== 'string' || typeof reply.kind !== 'string') return { ok: false };
  const resend = await serial(async () => {
    const p = await sessionGet('sync:player', null);
    if (p && reply.secret === p.secret) {
      if (!isId(reply.charId)) return null;
      if (reply.kind === 'ack' && own(p.status, reply.charId)) {
        p.status[reply.charId].acked = Date.now();
        await sessionSet('sync:player', p);
      } else if (reply.kind === 'resend') {
        const sheets = await sessionGet('sync:sheets', {});
        const k = Object.keys(sheets).find((x) => sheets[x].charId === reply.charId);
        if (k) return Object.assign({ secret: p.secret }, sheets[k]);
      }
      return null;
    }
    const gm = await sessionGet('sync:gm', null);
    if (gm && reply.secret === gm.secret && gmReply(gm, reply)) await sessionSet('sync:gm', gm);
    return null;
  });
  if (resend) postSheet(resend.secret, resend.charId, resend.name, resend.blob, resend.st).catch(() => {});
  return { ok: true };
}

// The GM side. The Table polls; while it does, a timer sends gm keep.
let keepTimer = null;
let tableSeen = 0;
function startKeep() {
  if (!keepTimer) keepTimer = setInterval(keepTick, KEEP_EVERY);
}
function stopKeep() {
  if (keepTimer) clearInterval(keepTimer);
  keepTimer = null;
}
async function keepTick() {
  if (Date.now() - tableSeen > TABLE_ALIVE) return stopKeep();
  const gm = await sessionGet('sync:gm', null);
  if (!gm) return stopKeep();
  syncSend([Sync.gmLine(gm.secret, 'keep')], 'gm:keep');
}

async function tableOpen() {
  if (!(await getSettings()).enabled) return { ok: false, error: SYNC_OFF };
  const gm = { secret: Sync.newSecret(), mod: 'unknown', rows: {}, pieces: {}, gets: {}, opened: Date.now() };
  await serial(() => sessionSet('sync:gm', gm));
  tableSeen = Date.now();
  stopKeep();
  startKeep();
  return syncSend([Sync.gmLine(gm.secret, 'list')], 'gm:list');
}

async function tableKeep() {
  tableSeen = Date.now();
  const gm = await sessionGet('sync:gm', null);
  if (!gm) return { ok: false, error: NO_TABLE };
  if (keepTimer) return { ok: true };
  startKeep();
  return syncSend([Sync.gmLine(gm.secret, 'keep')], 'gm:keep');
}

async function tablePoll() {
  tableSeen = Date.now();
  const gm = await sessionGet('sync:gm', null);
  if (!gm) return { ok: true, mod: 'unknown', rows: [] };
  startKeep(); // again after a service-worker restart
  let mod = gm.mod;
  if (mod === 'unknown' && Date.now() - gm.opened >= MOD_WAIT) mod = 'missing';
  return { ok: true, mod, rows: Object.keys(gm.rows).map((k) => gm.rows[k]) };
}

async function tableGet(req) {
  const { playerId, charId } = req;
  if (!isPlayerId(playerId) || !isId(charId)) return { ok: false, error: 'No such character.' };
  const key = rowKey(playerId, charId);
  const job = await serial(async () => {
    const gm = await sessionGet('sync:gm', null);
    if (!gm) return { error: NO_TABLE };
    const pc = own(gm.pieces, key) ? gm.pieces[key] : null;
    if (pc && Object.keys(pc.parts).length === pc.n) {
      let blob = '';
      for (let i = 1; i <= pc.n; i++) blob += pc.parts[i];
      delete gm.pieces[key];
      delete gm.gets[key];
      await sessionSet('sync:gm', gm);
      return { blob };
    }
    if (own(gm.gets, key)) {
      if (Date.now() - gm.gets[key] < GET_WAIT) return { pending: true };
      delete gm.gets[key];
      delete gm.pieces[key];
      await sessionSet('sync:gm', gm);
      return { error: 'The Correspondence Mod did not send this sheet.' };
    }
    gm.gets[key] = Date.now();
    delete gm.pieces[key];
    await sessionSet('sync:gm', gm);
    return { pending: true, ask: gm.secret };
  });
  if (job.error) return { ok: false, error: job.error };
  if (job.ask) {
    const r = await syncSend([Sync.gmLine(job.ask, 'get', playerId, charId)], 'gm:get:' + key);
    if (!r.ok) {
      await serial(async () => {
        const gm = await sessionGet('sync:gm', null);
        if (gm && own(gm.gets, key)) { delete gm.gets[key]; await sessionSet('sync:gm', gm); }
      });
      return r;
    }
  }
  if (job.pending) return { ok: true, state: 'pending' };
  let sheet = null;
  try { sheet = await Sync.unpackSheet(job.blob); } catch (e) { sheet = null; }
  if (!sheet || !Sync.validateSheet(sheet) || sheet.id !== charId) return { ok: false, error: 'The synced sheet was damaged or invalid.' };
  // Sheets sync without images; one that carries them anyway must not make the GM's browser fetch them.
  delete sheet.portrait;
  delete sheet.token;
  return { ok: true, state: 'done', sheet };
}

// gm resend / gm remove for one row; remove also drops the local copy at once.
async function tableAsk(verb, req) {
  const { playerId, charId } = req;
  if (!isPlayerId(playerId) || !isId(charId)) return { ok: false, error: 'No such character.' };
  const key = rowKey(playerId, charId);
  const gm = await serial(async () => {
    const g = await sessionGet('sync:gm', null);
    if (g && verb === 'remove') {
      delete g.rows[key];
      delete g.pieces[key];
      delete g.gets[key];
      await sessionSet('sync:gm', g);
    }
    return g;
  });
  if (!gm) return { ok: false, error: NO_TABLE };
  return syncSend([Sync.gmLine(gm.secret, verb, playerId, charId)], 'gm:' + verb + ':' + key);
}

async function tableClose() {
  stopKeep();
  const gm = await serial(async () => {
    const g = await sessionGet('sync:gm', null);
    await sessionSet('sync:gm', null);
    return g;
  });
  if (gm) await syncSend([Sync.gmLine(gm.secret, 'bye')], 'gm:bye');
  return { ok: true };
}

api.tabs.onRemoved.addListener((tabId) => {
  const prefix = tabId + ':';
  dropFrames((k) => k.indexOf(prefix) === 0).catch(() => {});
});

const SHEET_APP = /^https:\/\/azereki\.github\.io\/m20-correspondence\//;
// Sync and Table requests come only from the sheet app, through the bridge.
function fromSheetApp(sender) {
  const url = (sender && (sender.url || (sender.tab && sender.tab.url))) || '';
  return !!(sender && sender.tab) && SHEET_APP.test(url);
}

const SYNC_TYPES = {
  syncSheet, syncState, syncBye, syncStatus,
  tableOpen, tableKeep, tablePoll, tableGet, tableClose,
  tableResend: (req) => tableAsk('resend', req),
  tableRemove: (req) => tableAsk('remove', req)
};

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== 'background') return;
  let work;
  if (msg.type === 'status') work = status();
  else if (msg.type === 'roll' || msg.type === 'emote' || msg.type === 'rollStart' || msg.type === 'rollResult') work = relay(msg.type, msg.request || {});
  else if (msg.type === 'syncIncoming') work = syncIncoming(msg.reply, sender);
  else if (msg.type === 'syncSecretsGet') work = syncSecretsGet(sender);
  else if (own(SYNC_TYPES, msg.type)) {
    work = fromSheetApp(sender) ? SYNC_TYPES[msg.type](msg.request || {}, sender)
      : Promise.resolve({ ok: false, error: 'Table sync requests come from the sheet app only.' });
  }
  else return;
  work.then(sendResponse, (e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
  return true;
});
