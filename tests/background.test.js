'use strict';
// Table sync routing in the service worker (src/background.js), run in a vm
// context with src/sync.js and a fake `chrome` (tabs, runtime, storage.session)
// on a fake clock.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const S = require('../src/sync.js');
const sample = require('../sheet/characters/sample.json');

const SYNC_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'sync.js'), 'utf8');
const BG_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'background.js'), 'utf8');
const ROLL20 = 'https://app.roll20.net/editor/';
const APP = 'https://azereki.github.io/m20-correspondence/sheets/';
const ST = { health: [0, 1, 2, 0, 0, 0, 0], wp: 5, q: 3, px: 1, name: 'Ada Wren' };
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };

function load(opts) {
  opts = opts || {};
  const clock = { now: 1000000000, timers: [], seq: 0 };
  const session = {};
  const sent = [];
  const handlers = { message: null, removed: [] };
  const tabs = opts.noRoll20 ? [] : [{ id: 7, url: ROLL20, title: 'Game', lastAccessed: 1 }];
  const settings = { enabled: opts.enabled !== false };
  const addTimer = (fn, ms, every) => { const id = ++clock.seq; clock.timers.push({ id, fn, at: clock.now + Math.max(0, ms || 0), every }); return id; };
  const dropTimer = (id) => { clock.timers = clock.timers.filter((t) => t.id !== id); };
  const chrome = {
    runtime: {
      id: 'test',
      getManifest: () => ({ version: '0.6.0' }),
      onMessage: { addListener: (fn) => { handlers.message = fn; } }
    },
    tabs: {
      query: async () => tabs.slice(),
      get: async (id) => tabs.find((t) => t.id === id),
      sendMessage: async (tabId, msg) => {
        sent.push({ tabId, msg: clone(msg) });
        if (msg.type === 'syncPost' || msg.type === 'syncSecrets') return { ok: true };
        if (msg.type === 'status') return { status: { chat: true, send: true } };
        return { ok: true };
      },
      onRemoved: { addListener: (fn) => handlers.removed.push(fn) }
    },
    storage: {
      sync: { get: async (d) => Object.assign({}, d, settings) },
      local: { get: async (d) => Object.assign({}, d), set: async () => {} },
      session: {
        get: async (key) => {
          const keys = typeof key === 'string' ? [key] : Array.isArray(key) ? key : Object.keys(session);
          const out = {};
          keys.forEach((k) => { if (k in session) out[k] = clone(session[k]); });
          return out;
        },
        set: async (obj) => { Object.keys(obj).forEach((k) => { session[k] = clone(obj[k]); }); }
      }
    }
  };
  const FakeDate = class extends Date {};
  FakeDate.now = () => clock.now;
  const ctx = vm.createContext({
    chrome, console, Date: FakeDate,
    setTimeout: (fn, ms) => addTimer(fn, ms, 0),
    clearTimeout: dropTimer,
    setInterval: (fn, ms) => addTimer(fn, ms, ms),
    clearInterval: dropTimer,
    crypto: globalThis.crypto, TextEncoder, TextDecoder, Blob,
    CompressionStream, DecompressionStream, btoa, atob, fetch: async () => { throw new Error('offline'); }
  });
  vm.runInContext(SYNC_SRC, ctx, { filename: 'sync.js' });
  vm.runInContext(BG_SRC, ctx, { filename: 'background.js' });

  const env = {
    session, sent, tabs, settings, clock,
    frame: (tab, frameId) => ({ tab: { id: tab, url: APP }, frameId: frameId || 0, url: APP }),
    roll20: () => ({ tab: { id: 7, url: ROLL20 }, frameId: 0, url: ROLL20 }),
    send(type, request, sender) {
      return new Promise((resolve) => {
        const r = handlers.message({ target: 'background', type, request }, sender || env.frame(3), (x) => resolve(clone(x)));
        if (r !== true) resolve(undefined);
      });
    },
    incoming(reply, sender) {
      return new Promise((resolve) => {
        const r = handlers.message({ target: 'background', type: 'syncIncoming', reply }, sender || env.roll20(), (x) => resolve(clone(x)));
        if (r !== true) resolve(undefined);
      });
    },
    removeTab: (id) => handlers.removed.forEach((fn) => fn(id, {})),
    async advance(ms) {
      const end = clock.now + ms;
      for (;;) {
        clock.timers.sort((a, b) => a.at - b.at);
        const t = clock.timers[0];
        if (!t || t.at > end) break;
        clock.now = t.at;
        if (t.every) t.at += t.every; else clock.timers.shift();
        t.fn();
        await flush();
      }
      clock.now = end;
      await flush();
    },
    posts: () => sent.filter((s) => s.msg.type === 'syncPost').map((s) => s.msg),
    lines: () => [].concat(...env.posts().map((p) => p.lines)),
    secrets: () => { const s = sent.filter((x) => x.msg.type === 'syncSecrets'); return s.length ? s[s.length - 1].msg.secrets : []; },
    clear: () => { sent.length = 0; }
  };
  return env;
}

async function piecesOf(char) {
  return S.split(await S.packSheet(S.syncCopy(char)));
}

test('syncSheet posts meta and pieces to the Roll20 tab', async () => {
  const env = load();
  const r = await env.send('syncSheet', { char: sample, st: ST });
  assert.deepStrictEqual(r, { ok: true });
  await flush();
  // Secrets go to the tab before the lines that need them.
  assert.strictEqual(env.sent[0].msg.type, 'syncSecrets');
  const secret = env.session['sync:player'].secret;
  assert.match(secret, /^[a-z0-9]{16}$/);
  assert.deepStrictEqual(env.secrets(), [secret]);
  const posts = env.posts();
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(posts[0].key, 'sheet:sample-ada-wren');
  assert.ok(env.sent.every((s) => s.tabId === 7));
  const lines = posts[0].lines;
  const pieces = await piecesOf(sample);
  assert.strictEqual(lines.length, pieces.length + 2);
  assert.strictEqual(lines[0], '!corr1 p ' + secret + ' meta sample-ada-wren Ada%20Wren');
  lines.forEach((l) => assert.ok(S.isSafeLine(l), l));
  const blob = lines.slice(1, -1).map((l, i) => {
    const t = l.split(' ');
    assert.strictEqual(t[5], (i + 1) + '/' + pieces.length);
    return t[6];
  }).join('');
  assert.deepStrictEqual(await S.unpackSheet(blob), S.syncCopy(sample));
  assert.ok(lines[lines.length - 1].startsWith('!corr1 p ' + secret + ' state sample-ada-wren '));
  const stored = env.session['sync:sheets']['3:0'];
  assert.strictEqual(stored.charId, 'sample-ada-wren');
  assert.strictEqual(stored.blob, blob);
  assert.deepStrictEqual(stored.st, ST);
});

test('syncSheet rejects malformed characters', async () => {
  const env = load();
  assert.strictEqual((await env.send('syncSheet', { char: { id: 'Bad Id', name: 'x' } })).ok, false);
  assert.strictEqual((await env.send('syncSheet', { char: 'nope' })).ok, false);
  await flush();
  assert.strictEqual(env.posts().length, 0);
});

test('syncSheet syncs a character with extra keys and a long experience log', async () => {
  const env = load();
  const c = Object.assign({ $schema: '../character.schema.json', custom: 'kept locally' }, clone(sample));
  c.experience = Object.assign({}, c.experience, { log: [] });
  for (let i = 0; i < 500; i++) c.experience.log.push(['Session ' + i, 2]);
  assert.deepStrictEqual(await env.send('syncSheet', { char: c, st: ST }), { ok: true });
  await flush();
  const blob = env.session['sync:sheets']['3:0'].blob;
  const sent = await S.unpackSheet(blob);
  assert.ok(!('$schema' in sent) && !('custom' in sent));
  assert.strictEqual(sent.experience.log.length, 500);
  assert.strictEqual(env.posts().length, 1);
});

test('syncState coalesces to one post per second', async () => {
  const env = load();
  await env.send('syncSheet', { char: sample, st: ST });
  await flush();
  env.clear();
  for (let wp = 1; wp <= 3; wp++) {
    assert.deepStrictEqual(await env.send('syncState', { charId: 'sample-ada-wren', st: Object.assign({}, ST, { wp }) }), { ok: true });
  }
  await env.advance(500);
  assert.strictEqual(env.posts().length, 0, 'held back within a second of the sheet');
  await env.advance(500);
  let posts = env.posts();
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(posts[0].key, 'state:sample-ada-wren');
  assert.deepStrictEqual(S.decState(posts[0].lines[0].split(' ')[5]), Object.assign({}, ST, { wp: 3 }));
  assert.strictEqual(env.session['sync:sheets']['3:0'].st.wp, 3);
  await env.advance(5000);
  env.clear();
  await env.send('syncState', { charId: 'sample-ada-wren', st: Object.assign({}, ST, { wp: 4 }) });
  await flush();
  assert.strictEqual(env.posts().length, 1, 'a lone change after a quiet second goes at once');
  await env.send('syncState', { charId: 'sample-ada-wren', st: Object.assign({}, ST, { wp: 9 }) });
  await env.advance(999);
  assert.strictEqual(env.posts().length, 1);
  await env.advance(1);
  assert.strictEqual(env.posts().length, 2);
  assert.strictEqual((await env.send('syncState', { charId: 'sample-ada-wren', st: { health: [9], wp: 1 } })).ok, false);
});

test('two frames, one character', async () => {
  const env = load();
  await env.send('syncSheet', { char: sample, st: ST }, env.frame(3));
  await env.send('syncSheet', { char: sample, st: ST }, env.frame(4, 2));
  await flush();
  env.clear();
  await env.send('syncBye', { charId: 'sample-ada-wren' }, env.frame(3));
  await flush();
  assert.deepStrictEqual(env.lines(), [], 'the other frame still has it open');
  assert.deepStrictEqual(Object.keys(env.session['sync:sheets']), ['4:2']);
  await env.send('syncBye', { charId: 'sample-ada-wren' }, env.frame(4, 2));
  await flush();
  const secret = env.session['sync:player'].secret;
  assert.deepStrictEqual(env.lines(), ['!corr1 p ' + secret + ' bye sample-ada-wren']);
  assert.deepStrictEqual(env.session['sync:sheets'], {});

  // A closed tab drops its frames, and says bye once the last copy goes.
  await env.send('syncSheet', { char: sample, st: ST }, env.frame(5));
  await env.send('syncSheet', { char: sample, st: ST }, env.frame(5, 1));
  await env.send('syncSheet', { char: sample, st: ST }, env.frame(6));
  await flush();
  env.clear();
  env.removeTab(5);
  await flush();
  assert.deepStrictEqual(env.lines(), []);
  assert.deepStrictEqual(Object.keys(env.session['sync:sheets']), ['6:0']);
  env.removeTab(6);
  await flush();
  assert.deepStrictEqual(env.lines(), ['!corr1 p ' + secret + ' bye sample-ada-wren']);
});

test('resend reply re-posts the stored sheet', async () => {
  const env = load();
  await env.send('syncSheet', { char: sample, st: ST });
  await flush();
  const first = env.posts()[0].lines;
  const secret = env.session['sync:player'].secret;
  env.clear();
  // Unknown secrets and other senders are ignored.
  await env.incoming({ secret: 'wrongsecret00000', kind: 'resend', charId: 'sample-ada-wren' });
  await env.incoming({ secret, kind: 'resend', charId: 'sample-ada-wren' }, env.frame(3));
  await flush();
  assert.strictEqual(env.posts().length, 0);
  assert.deepStrictEqual(await env.incoming({ secret, kind: 'resend', charId: 'sample-ada-wren' }), { ok: true });
  await flush();
  const posts = env.posts();
  assert.strictEqual(posts.length, 1);
  assert.strictEqual(posts[0].key, 'sheet:sample-ada-wren');
  assert.deepStrictEqual(posts[0].lines, first);
});

test('syncStatus goes waiting -> synced on ack, -> no-mod after 15 s', async () => {
  const env = load();
  await env.send('syncSheet', { char: sample, st: ST });
  await flush();
  const secret = env.session['sync:player'].secret;
  assert.deepStrictEqual(await env.send('syncStatus', { charId: 'sample-ada-wren' }), { ok: true, state: 'waiting' });
  await env.advance(5000);
  await env.incoming({ secret, kind: 'ack', charId: 'sample-ada-wren' });
  assert.deepStrictEqual(await env.send('syncStatus', { charId: 'sample-ada-wren' }), { ok: true, state: 'synced' });

  const quiet = load();
  await quiet.send('syncSheet', { char: sample, st: ST });
  await flush();
  await quiet.advance(14999);
  assert.strictEqual((await quiet.send('syncStatus', { charId: 'sample-ada-wren' })).state, 'waiting');
  await quiet.advance(1);
  assert.strictEqual((await quiet.send('syncStatus', { charId: 'sample-ada-wren' })).state, 'no-mod');
  assert.strictEqual((await quiet.send('syncStatus', { charId: 'constructor' })).state, 'waiting');

  assert.strictEqual((await load({ enabled: false }).send('syncStatus', { charId: 'sample-ada-wren' })).state, 'off');
  assert.strictEqual((await load({ noRoll20: true }).send('syncStatus', { charId: 'sample-ada-wren' })).state, 'no-roll20');
});

test('tableGet reassembles and validates', async () => {
  const env = load();
  assert.deepStrictEqual(await env.send('tableOpen', {}), { ok: true });
  const gm = env.session['sync:gm'].secret;
  assert.match(gm, /^[a-z0-9]{16}$/);
  assert.ok(env.secrets().includes(gm));
  assert.deepStrictEqual(env.lines(), ['!corr1 gm ' + gm + ' list']);
  env.clear();

  const who = { playerId: '-Mx_9aB-q', charId: 'sample-ada-wren' };
  assert.deepStrictEqual(await env.send('tableGet', who), { ok: true, state: 'pending' });
  assert.deepStrictEqual(await env.send('tableGet', who), { ok: true, state: 'pending' });
  assert.deepStrictEqual(env.lines(), ['!corr1 gm ' + gm + ' get -Mx_9aB-q sample-ada-wren'], 'asks once');

  const pieces = await piecesOf(sample);
  for (let i = pieces.length; i >= 1; i--) {
    await env.incoming({ secret: gm, kind: 'sheet', playerId: who.playerId, charId: 'sample-ada-wren', i, n: pieces.length, piece: pieces[i - 1] });
    if (i > 1) assert.strictEqual((await env.send('tableGet', who)).state, 'pending');
  }
  const done = await env.send('tableGet', who);
  assert.strictEqual(done.state, 'done');
  assert.deepStrictEqual(done.sheet, S.syncCopy(sample));

  // A sheet that carries images anyway arrives without them.
  const pic = Object.assign(S.syncCopy(sample), { id: 'pic', portrait: 'https://example.invalid/x.png', token: 'https://example.invalid/t.png' });
  const picPieces = S.split(await S.packSheet(pic));
  const picWho = { playerId: 'p5', charId: 'pic' };
  await env.send('tableGet', picWho);
  for (let i = 1; i <= picPieces.length; i++) await env.incoming({ secret: gm, kind: 'sheet', playerId: 'p5', charId: 'pic', i, n: picPieces.length, piece: picPieces[i - 1] });
  const picDone = await env.send('tableGet', picWho);
  assert.strictEqual(picDone.state, 'done');
  assert.ok(!('portrait' in picDone.sheet) && !('token' in picDone.sheet));

  // A sheet that fails validation is dropped.
  const bad = S.split(await S.packSheet({ id: 'bad-one', name: 'x', evil: '<script>' }));
  const badWho = { playerId: 'p2', charId: 'bad-one' };
  env.clear();
  await env.send('tableGet', badWho);
  await env.incoming({ secret: gm, kind: 'sheet', playerId: 'p2', charId: 'bad-one', i: 1, n: 1, piece: bad[0] });
  const r = await env.send('tableGet', badWho);
  assert.strictEqual(r.ok, false);
  assert.ok(!('sheet' in r));

  // Pieces nobody asked for are not kept.
  await env.incoming({ secret: gm, kind: 'sheet', playerId: 'p3', charId: 'sample-ada-wren', i: 1, n: 1, piece: bad[0] });
  assert.deepStrictEqual(env.session['sync:gm'].pieces, {});

  // A get with no answer gives up.
  const lost = { playerId: 'p4', charId: 'sample-ada-wren' };
  assert.strictEqual((await env.send('tableGet', lost)).state, 'pending');
  await env.advance(20000);
  assert.strictEqual((await env.send('tableGet', lost)).ok, false);
});

test('tablePoll reports denied', async () => {
  const env = load();
  await env.send('tableOpen', {});
  const gm = env.session['sync:gm'].secret;
  assert.deepStrictEqual(await env.send('tablePoll', {}), { ok: true, mod: 'unknown', rows: [] });
  await env.incoming({ secret: gm, kind: 'denied' });
  assert.deepStrictEqual(await env.send('tablePoll', {}), { ok: true, mod: 'denied', rows: [] });
});

test('tablePoll reports ok, missing and shape-checked rows', async () => {
  const env = load();
  await env.send('tableOpen', {});
  const gm = env.session['sync:gm'].secret;
  const st = { health: [0, 0, 0, 0, 0, 0, 1], wp: 4, q: 2, px: 0 };
  const row = { name: 'Ada <b>', player: 'Alice', st, updated: 123, open: true };
  await env.incoming({ secret: gm, kind: 'hi', version: '1' });
  await env.incoming({ secret: gm, kind: 'row', playerId: 'p1', charId: 'sample-ada-wren', row: Object.assign({}, row, { sheetAt: 100 }) });
  await env.incoming({ secret: gm, kind: 'row', playerId: 'p1', charId: 'no-state', row: Object.assign({}, row, { st: null }) });
  for (const broken of [
    Object.assign({}, row, { name: 'x'.repeat(81) }),
    Object.assign({}, row, { player: 5 }),
    Object.assign({}, row, { st: { health: [0, 0, 0], wp: 4, q: 2, px: 0 } }),
    Object.assign({}, row, { st: Object.assign({}, st, { wp: 99 }) }),
    Object.assign({}, row, { updated: 'now' }),
    Object.assign({}, row, { open: 'yes' }),
    Object.assign({}, row, { sheetAt: 'later' }),
    Object.assign({}, row, { sheetAt: Infinity }),
    null
  ]) {
    await env.incoming({ secret: gm, kind: 'row', playerId: 'p2', charId: 'broken', row: broken });
  }
  await env.incoming({ secret: 'othersecret00000', kind: 'row', playerId: 'p3', charId: 'other', row });
  const poll = await env.send('tablePoll', {});
  assert.strictEqual(poll.mod, 'ok');
  assert.deepStrictEqual(poll.rows.sort((a, b) => a.charId.localeCompare(b.charId)), [
    { playerId: 'p1', charId: 'no-state', name: 'Ada <b>', player: 'Alice', st: null, updated: 123, sheetAt: null, open: true },
    { playerId: 'p1', charId: 'sample-ada-wren', name: 'Ada <b>', player: 'Alice', st, updated: 123, sheetAt: 100, open: true }
  ]);
  await env.incoming({ secret: gm, kind: 'gone', playerId: 'p1', charId: 'no-state' });
  assert.strictEqual((await env.send('tablePoll', {})).rows.length, 1);
  env.clear();
  assert.deepStrictEqual(await env.send('tableRemove', { playerId: 'p1', charId: 'sample-ada-wren' }), { ok: true });
  assert.deepStrictEqual(await env.send('tableResend', { playerId: 'p1', charId: 'sample-ada-wren' }), { ok: true });
  assert.deepStrictEqual(env.lines(), ['!corr1 gm ' + gm + ' remove p1 sample-ada-wren', '!corr1 gm ' + gm + ' resend p1 sample-ada-wren']);
  assert.strictEqual((await env.send('tablePoll', {})).rows.length, 0);

  const quiet = load();
  await quiet.send('tableOpen', {});
  await quiet.advance(14999);
  assert.strictEqual((await quiet.send('tablePoll', {})).mod, 'unknown');
  await quiet.advance(1);
  assert.strictEqual((await quiet.send('tablePoll', {})).mod, 'missing');
});

test('the Table keeps its subscription alive and closes it', async () => {
  const env = load();
  await env.send('tableOpen', {});
  const gm = env.session['sync:gm'].secret;
  env.clear();
  await env.advance(30000);
  assert.deepStrictEqual(env.lines(), ['!corr1 gm ' + gm + ' keep']);
  env.clear();
  // A Table that stopped polling stops being kept alive.
  await env.advance(90000);
  assert.deepStrictEqual(env.lines(), ['!corr1 gm ' + gm + ' keep'], 'one more at 60 s, none at 90 s');
  env.clear();
  await env.advance(60000);
  assert.deepStrictEqual(env.lines(), []);
  // tableKeep restarts it at once.
  await env.send('tableKeep', {});
  assert.deepStrictEqual(env.lines(), ['!corr1 gm ' + gm + ' keep']);
  env.clear();
  assert.deepStrictEqual(await env.send('tableClose', {}), { ok: true });
  assert.deepStrictEqual(env.lines(), ['!corr1 gm ' + gm + ' bye']);
  assert.strictEqual(env.session['sync:gm'], null);
  assert.strictEqual((await env.send('tableKeep', {})).ok, false);
});

test('sync and Table requests come from the sheet app only', async () => {
  const env = load();
  const r1 = await env.send('syncSheet', { char: sample, st: ST }, env.roll20());
  const r2 = await env.send('tableOpen', {}, env.roll20());
  const r3 = await env.send('tableOpen', {}, { tab: { id: 9, url: 'https://evil.example/m20-correspondence/' }, frameId: 0, url: 'https://evil.example/' });
  await flush();
  assert.deepStrictEqual([r1.ok, r2.ok, r3.ok], [false, false, false]);
  assert.deepStrictEqual(env.posts(), []);
  assert.strictEqual(env.session['sync:gm'], undefined);
});

test('state from a frame without that character open is not posted', async () => {
  const env = load();
  await env.send('syncSheet', { char: sample, st: ST });
  await env.advance(5000);
  await env.send('syncBye', { charId: 'sample-ada-wren' });
  await flush();
  env.clear();
  assert.strictEqual((await env.send('syncState', { charId: 'sample-ada-wren', st: ST })).ok, false);
  assert.strictEqual((await env.send('syncState', { charId: 'never-opened', st: ST }, env.frame(4))).ok, false);
  await env.advance(5000);
  assert.deepStrictEqual(env.lines(), []);
});

test('a sheet synced before Roll20 opened is posted once a tab appears', async () => {
  const env = load({ noRoll20: true });
  await env.send('syncSheet', { char: sample, st: ST });
  await flush();
  assert.deepStrictEqual(env.posts(), []);
  assert.strictEqual((await env.send('syncStatus', { charId: 'sample-ada-wren' })).state, 'no-roll20');
  env.tabs.push({ id: 7, url: ROLL20, title: 'Game', lastAccessed: 1 });
  assert.strictEqual((await env.send('syncStatus', { charId: 'sample-ada-wren' })).state, 'waiting');
  await flush();
  assert.strictEqual((await env.send('syncStatus', { charId: 'sample-ada-wren' })).state, 'waiting');
  await flush();
  const posts = env.posts();
  assert.strictEqual(posts.length, 1, 'posted once, not on every poll');
  assert.strictEqual(posts[0].key, 'sheet:sample-ada-wren');
  assert.ok(posts[0].lines[0].includes(' meta sample-ada-wren '));
  // The ack clock runs from that post.
  await env.advance(15000);
  assert.strictEqual((await env.send('syncStatus', { charId: 'sample-ada-wren' })).state, 'no-mod');
  await env.incoming({ secret: env.session['sync:player'].secret, kind: 'ack', charId: 'sample-ada-wren' });
  assert.strictEqual((await env.send('syncStatus', { charId: 'sample-ada-wren' })).state, 'synced');
});

test('a Roll20 tab can ask for the current secrets', async () => {
  const env = load();
  assert.deepStrictEqual(await env.send('syncSecretsGet', {}, env.roll20()), { ok: true, secrets: [] });
  await env.send('syncSheet', { char: sample, st: ST });
  await env.send('tableOpen', {});
  const player = env.session['sync:player'].secret;
  const gm = env.session['sync:gm'].secret;
  assert.deepStrictEqual(await env.send('syncSecretsGet', {}, env.roll20()), { ok: true, secrets: [player, gm] });
  // Only from a Roll20 game tab.
  assert.deepStrictEqual(await env.send('syncSecretsGet', {}), { ok: false });
  assert.deepStrictEqual(await env.send('syncSecretsGet', {}, { tab: { id: 9, url: 'https://evil.example/editor' }, frameId: 0, url: 'https://evil.example/editor' }), { ok: false });
});
