'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const S = require('../src/sync.js');
const sample = require('../sheet/characters/sample.json');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'mod', 'correspondence.js'), 'utf8');
const PS = 'playersecret0001';
const GS = 'gmsecretnumber01';
const GS2 = 'gmsecretnumber02';
const NASTY = '[[1d10]] {{x}} @{y} %{z} ?{q} #m "quote" a_b!*\'()';
const ST = { health: [0, 1, 2, 3, 0, 0, 1], wp: 5, q: 3, px: 1, name: "Ada O'Brien" };

// Loads the Mod into a fresh context with fakes for Roll20's API.
function load(stateObj, opts) {
  opts = opts || {};
  const handlers = {};
  const sent = [];
  const clock = { t: 1000000 };
  const names = Object.assign({ p1: 'Alice', p2: 'Bob', gm1: 'Gina', gm2: 'Gus' }, opts.names);
  const sandbox = {
    state: stateObj || {},
    on: (ev, fn) => { handlers[ev] = fn; },
    sendChat: (from, text, cb, o) => sent.push({ from, text, o }),
    playerIsGM: (id) => id === 'gm1' || id === 'gm2',
    getObj: (type, id) => (type === 'player' && names[id] !== undefined ? { get: () => names[id] } : undefined),
    log: () => {},
    Date: { now: () => clock.t }
  };
  vm.runInNewContext(SRC, sandbox);
  handlers.ready();
  return {
    state: sandbox.state,
    sent,
    clock,
    send(playerid, content) { handlers['chat:message']({ type: 'api', playerid, content, who: names[playerid] }); },
    sendAll(playerid, lines) { lines.forEach((l) => this.send(playerid, l)); },
    // whispers sent so far, as { to, text } with the /w prefix split off
    out() {
      return sent.map((s) => {
        const m = /^\/w (?:"([^"]*)"|(gm)) (.*)$/.exec(s.text);
        return { to: m[2] || m[1], text: m[3] };
      });
    },
    texts(to) { return this.out().filter((o) => !to || o.to === to).map((o) => o.text); },
    clear() { sent.length = 0; }
  };
}

const blob = (n) => ('abcdefghij'.repeat(100) + 'A').repeat(n).slice(0, n * 1000 - 3);
function upload(m, pid, charId, name, pieces, secret) {
  m.sendAll(pid, S.playerLines.sheet(secret || PS, charId, name, pieces));
}
const kinds = (texts, secret) => texts.map((t) => S.parseReply(t, [secret]));

test('stores a sheet sent in pieces and acks the player', () => {
  const m = load();
  const pieces = S.split(blob(3));
  upload(m, 'p1', 'ada-wren', 'Ada Wren', pieces);
  const out = m.out();
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].to, 'Alice');
  assert.strictEqual(out[0].text, `corr1 ${PS} ack ada-wren`);
  assert.strictEqual(m.sent[0].from, 'Correspondence');
  assert.strictEqual(m.sent[0].o.noarchive, true);
  const rec = m.state.Correspondence.chars.p1['ada-wren'];
  assert.strictEqual(rec.blob, pieces.join(''));
  assert.strictEqual(rec.name, 'Ada Wren');
  assert.strictEqual(rec.player, 'Alice');
  assert.strictEqual(rec.open, true);
});

test('an incomplete or wrong-count upload is not committed or acked', () => {
  const m = load();
  const pieces = S.split(blob(3));
  const lines = S.playerLines.sheet(PS, 'ada-wren', 'Ada', pieces);
  m.sendAll('p1', lines.slice(0, 3));
  assert.strictEqual(m.out().length, 0);
  assert.ok(!m.state.Correspondence.chars.p1);
  m.send('p1', `!corr1 p ${PS} sheet ada-wren 1/9 abc`);
  m.send('p1', `!corr1 p ${PS} sheet other-char 1/1 abc`);
  assert.strictEqual(m.out().length, 0);
  assert.ok(!m.state.Correspondence.chars.p1);
});

test('a new meta starts a new upload and discards earlier pieces', () => {
  const m = load();
  const a = S.split(blob(3));
  m.sendAll('p1', S.playerLines.sheet(PS, 'ada-wren', 'Ada', a).slice(0, 3));
  const b = S.split('x'.repeat(1500));
  upload(m, 'p1', 'ada-wren', 'Ada v2', b);
  assert.strictEqual(m.state.Correspondence.chars.p1['ada-wren'].blob, b.join(''));
  assert.strictEqual(m.state.Correspondence.chars.p1['ada-wren'].name, 'Ada v2');
});

test('pushes row and state to subscribed GMs only', () => {
  const m = load();
  m.send('gm1', `!corr1 gm ${GS} list`);
  m.clear();
  upload(m, 'p1', 'ada-wren', 'Ada Wren', S.split(blob(2)));
  assert.deepStrictEqual(m.out().map((o) => o.to).sort(), ['Alice', 'gm']);
  const gm = m.out().find((o) => o.to === 'gm').text;
  const row = S.parseReply(gm, [GS]);
  assert.strictEqual(row.kind, 'row');
  assert.strictEqual(row.playerId, 'p1');
  assert.strictEqual(row.charId, 'ada-wren');
  assert.strictEqual(row.row.name, 'Ada Wren');
  assert.strictEqual(row.row.player, 'Alice');
  assert.strictEqual(row.row.open, true);
  assert.strictEqual(typeof row.row.updated, 'number');
  assert.strictEqual(row.row.sheetAt, row.row.updated);
  m.clear();
  m.clock.t += 5000;
  m.send('p1', S.playerLines.state(PS, 'ada-wren', ST));
  assert.deepStrictEqual(m.out().map((o) => o.to), ['gm']);
  const r2 = S.parseReply(m.out()[0].text, [GS]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r2.row.st)), { health: ST.health, wp: 5, q: 3, px: 1 });
  assert.strictEqual(r2.row.name, "Ada O'Brien");
  // a state line moves updated but not sheetAt, so a viewer only refetches for a new sheet
  assert.strictEqual(r2.row.updated, row.row.updated + 5000);
  assert.strictEqual(r2.row.sheetAt, row.row.updated);
  // gm2 never subscribed, the player is never sent rows
  assert.ok(!m.out().some((o) => o.to === 'Alice'));
});

test('list answers hi then one row per stored character', () => {
  const m = load();
  upload(m, 'p1', 'ada-wren', 'Ada', S.split(blob(1)));
  m.send('p2', S.playerLines.state(PS, 'bob-the-mage', ST));
  m.clear();
  m.send('gm1', `!corr1 gm ${GS} list`);
  const r = kinds(m.texts('gm'), GS);
  assert.strictEqual(r[0].kind, 'hi');
  assert.strictEqual(r[0].version, '1.0.0');
  assert.deepStrictEqual(r.slice(1).map((x) => x.kind), ['row', 'row']);
});

test('non-GM list gets denied, other gm verbs are ignored', () => {
  const m = load();
  upload(m, 'p1', 'ada-wren', 'Ada', S.split(blob(1)));
  m.clear();
  m.send('p2', `!corr1 gm ${GS} list`);
  assert.deepStrictEqual(m.out(), [{ to: 'Bob', text: `corr1 ${GS} denied` }]);
  m.clear();
  for (const v of ['keep', 'bye']) m.send('p2', `!corr1 gm ${GS} ${v}`);
  for (const v of ['get', 'resend', 'remove']) m.send('p2', `!corr1 gm ${GS} ${v} p1 ada-wren`);
  assert.strictEqual(m.out().length, 0);
  assert.ok(m.state.Correspondence.chars.p1['ada-wren']);
  // and the denied player is not subscribed
  m.send('p1', S.playerLines.state(PS, 'ada-wren', ST));
  assert.ok(!m.out().some((o) => o.to === 'Bob'));
});

test('get replies with the stored pieces', () => {
  const m = load();
  const pieces = S.split(blob(3));
  upload(m, 'p1', 'ada-wren', 'Ada', pieces);
  m.clear();
  m.send('gm1', S.gmLine(GS, 'get', 'p1', 'ada-wren'));
  const r = kinds(m.texts('gm'), GS);
  assert.strictEqual(r.length, 3);
  assert.deepStrictEqual(r.map((x) => [x.kind, x.playerId, x.charId, x.i, x.n]),
    [1, 2, 3].map((i) => ['sheet', 'p1', 'ada-wren', i, 3]));
  assert.strictEqual(r.map((x) => x.piece).join(''), pieces.join(''));
  // unknown character: no reply
  m.clear();
  m.send('gm1', S.gmLine(GS, 'get', 'p1', 'nobody'));
  assert.strictEqual(m.out().length, 0);
});

test('rows carry sheetAt only once a sheet is stored', () => {
  const m = load();
  m.send('gm1', S.gmLine(GS, 'list'));
  m.clear();
  m.send('p1', S.playerLines.state(PS, 'ada-wren', ST));
  assert.ok(!('sheetAt' in S.parseReply(m.texts('gm')[0], [GS]).row));
  m.clock.t += 1000;
  upload(m, 'p1', 'ada-wren', 'Ada Wren', S.split(blob(1)));
  const at = S.parseReply(m.texts('gm')[1], [GS]).row.sheetAt;
  assert.strictEqual(at, m.clock.t);
  m.clock.t += 1000;
  m.send('p1', S.playerLines.bye(PS, 'ada-wren'));
  const gone = S.parseReply(m.texts('gm')[2], [GS]).row;
  assert.strictEqual(gone.open, false);
  assert.strictEqual(gone.sheetAt, at);
  // a record stored before sheetAt existed falls back to updated
  const old = load({ Correspondence: { v: 1, chars: { p1: { 'ada-wren': { name: 'Ada', player: 'Alice', st: null, blob: 'abc', updated: 42, open: true } } } } });
  old.send('gm1', S.gmLine(GS, 'list'));
  assert.strictEqual(S.parseReply(old.texts('gm')[1], [GS]).row.sheetAt, 42);
});

test('get on a row with no blob replies nothing', () => {
  const m = load();
  m.send('p1', S.playerLines.state(PS, 'ada-wren', ST));
  m.clear();
  m.send('gm1', S.gmLine(GS, 'get', 'p1', 'ada-wren'));
  assert.strictEqual(m.out().length, 0);
});

test('resend whispers the player with their latest secret', () => {
  const m = load();
  upload(m, 'p1', 'ada-wren', 'Ada', S.split(blob(1)));
  m.send('p1', S.playerLines.state('newsecret0000001', 'ada-wren', ST));
  m.clear();
  m.send('gm1', S.gmLine(GS, 'resend', 'p1', 'ada-wren'));
  assert.deepStrictEqual(m.out(), [{ to: 'Alice', text: 'corr1 newsecret0000001 resend ada-wren' }]);
  assert.strictEqual(S.parseReply(m.out()[0].text, ['newsecret0000001']).charId, 'ada-wren');
});

test('remove deletes and sends gone; next state recreates the row', () => {
  const m = load();
  m.send('gm1', `!corr1 gm ${GS} list`);
  upload(m, 'p1', 'ada-wren', 'Ada', S.split(blob(1)));
  m.clear();
  m.send('gm1', S.gmLine(GS, 'remove', 'p1', 'ada-wren'));
  assert.ok(!m.state.Correspondence.chars.p1);
  const g = S.parseReply(m.texts('gm')[0], [GS]);
  assert.deepStrictEqual([g.kind, g.playerId, g.charId], ['gone', 'p1', 'ada-wren']);
  m.clear();
  m.send('p1', S.playerLines.state(PS, 'ada-wren', ST));
  const rec = m.state.Correspondence.chars.p1['ada-wren'];
  assert.strictEqual(rec.blob, null);
  assert.strictEqual(rec.name, "Ada O'Brien");
  assert.strictEqual(S.parseReply(m.texts('gm')[0], [GS]).kind, 'row');
});

test('bye marks open false and pushes the row', () => {
  const m = load();
  m.send('gm1', `!corr1 gm ${GS} list`);
  upload(m, 'p1', 'ada-wren', 'Ada', S.split(blob(1)));
  m.clear();
  m.send('p1', S.playerLines.bye(PS, 'ada-wren'));
  assert.strictEqual(m.state.Correspondence.chars.p1['ada-wren'].open, false);
  assert.strictEqual(S.parseReply(m.texts('gm')[0], [GS]).row.open, false);
  // bye for an unknown character changes nothing
  m.clear();
  m.send('p1', S.playerLines.bye(PS, 'nobody'));
  assert.strictEqual(m.out().length, 0);
  assert.ok(!m.state.Correspondence.chars.p1.nobody);
});

test('drops lines over 1200 chars and players over 8 characters', () => {
  const m = load();
  m.send('p1', `!corr1 p ${PS} sheet ada-wren 1/1 ${'a'.repeat(1190)}`);
  m.send('p1', `!corr1 p ${PS} meta ada-wren ${'a'.repeat(1200)}`);
  assert.ok(!m.state.Correspondence.chars.p1);
  for (let i = 0; i < 10; i++) m.send('p1', S.playerLines.state(PS, 'char-' + i, ST));
  assert.strictEqual(Object.keys(m.state.Correspondence.chars.p1).length, 8);
  m.clear();
  // existing characters still update; a pending ninth upload is refused too
  m.send('p1', S.playerLines.state(PS, 'char-0', Object.assign({}, ST, { wp: 9 })));
  assert.strictEqual(m.state.Correspondence.chars.p1['char-0'].st.wp, 9);
  upload(m, 'p1', 'char-extra', 'X', S.split(blob(1)));
  assert.ok(!m.state.Correspondence.chars.p1['char-extra']);
  assert.strictEqual(m.out().length, 0);
});

test('invalid ids, secrets and states are dropped', () => {
  const m = load();
  m.send('p1', `!corr1 p ${PS} state Bad_Id ${S.encState(ST)}`);
  m.send('p1', `!corr1 p BAD state ada-wren ${S.encState(ST)}`);
  m.send('p1', `!corr1 p ${PS} state ada-wren ${encodeURIComponent('{"health":[0],"wp":1,"q":1,"px":1,"name":"x"}')}`);
  m.send('p1', `!corr1 p ${PS} state ada-wren ${encodeURIComponent('{"health":[0,0,0,0,0,0,9],"wp":1,"q":1,"px":1,"name":"x"}')}`);
  m.send('p1', `!corr1 p ${PS} state ada-wren ${encodeURIComponent(JSON.stringify(Object.assign({}, ST, { name: 'n'.repeat(81) })))}`);
  m.send('p1', `!corr1 p ${PS} state constructor %7B`);
  m.send('nobody', S.playerLines.state(PS, 'ada-wren', ST));
  assert.deepStrictEqual(Object.keys(m.state.Correspondence.chars), []);
});

test('rate limit: 31st command in 10 s ignored', () => {
  const m = load();
  for (let i = 0; i < 31; i++) m.send('p1', S.playerLines.state(PS, 'char-' + (i % 8), Object.assign({}, ST, { wp: i % 20 })));
  // command 30 (index 29) was the last accepted; index 30 would have set char-6 to 10
  assert.strictEqual(m.state.Correspondence.chars.p1['char-5'].st.wp, 9);
  assert.strictEqual(m.state.Correspondence.chars.p1['char-6'].st.wp, 2);
  // after the window passes, commands work again
  m.clock.t += 10001;
  m.send('p1', S.playerLines.state(PS, 'char-0', Object.assign({}, ST, { wp: 20 })));
  assert.strictEqual(m.state.Correspondence.chars.p1['char-0'].st.wp, 20);
  // other players have their own budget
  m.send('p2', S.playerLines.state(PS, 'bob', ST));
  assert.ok(m.state.Correspondence.chars.p2.bob);
});

test('subscription expires after 75 s without keep', () => {
  const m = load();
  m.send('gm1', `!corr1 gm ${GS} list`);
  m.clock.t += 74000;
  m.send('gm1', `!corr1 gm ${GS} keep`);
  m.clear();
  m.clock.t += 74000;
  m.send('p1', S.playerLines.state(PS, 'ada-wren', ST));
  assert.deepStrictEqual(m.out().map((o) => o.to), ['gm']);
  m.clear();
  m.clock.t += 2000; // 76 s since the last keep
  m.send('p1', S.playerLines.state(PS, 'ada-wren', ST));
  assert.strictEqual(m.out().length, 0);
  // a keep after expiry re-subscribes and sends the table again
  m.send('gm1', `!corr1 gm ${GS} keep`);
  assert.strictEqual(S.parseReply(m.texts('gm')[0], [GS]).kind, 'hi');
  // bye ends it at once
  m.send('gm1', `!corr1 gm ${GS} bye`);
  m.clear();
  m.send('p1', S.playerLines.state(PS, 'ada-wren', ST));
  assert.strictEqual(m.out().length, 0);
});

test('each GM is answered with their own secret', () => {
  const m = load();
  m.send('gm1', `!corr1 gm ${GS} list`);
  m.send('gm2', `!corr1 gm ${GS2} list`);
  m.clear();
  m.send('p1', S.playerLines.state(PS, 'ada-wren', ST));
  // one /w gm whisper per subscriber, each stamped with that GM's secret
  const t = m.texts('gm');
  assert.strictEqual(t.length, 2);
  assert.strictEqual(S.parseReply(t[0], [GS]).kind, 'row');
  assert.strictEqual(S.parseReply(t[1], [GS2]).kind, 'row');
  assert.strictEqual(S.parseReply(t[0], [GS2]), null);
});

test('whisper target strips quotes', () => {
  const m = load(null, { names: { p1: 'Al"ice "the" Great' } });
  upload(m, 'p1', 'ada-wren', 'Ada', S.split(blob(1)));
  assert.strictEqual(m.sent[0].text, `/w "Alice the Great" corr1 ${PS} ack ada-wren`);
  assert.strictEqual(m.state.Correspondence.chars.p1['ada-wren'].player, 'Al"ice "the" Great');
});

test('ignores everything that is not an api !corr1 command', () => {
  const m = load();
  const line = S.playerLines.state(PS, 'ada-wren', ST);
  m.send('p1', '!corr2 p x state a b');
  m.send('p1', '!corr1');
  m.send('p1', `!corr1 x ${PS} state ada-wren ${S.encState(ST)}`);
  m.send('p1', line.replace('!corr1', '!corr1 [[1d10]]'));
  assert.deepStrictEqual(Object.keys(m.state.Correspondence.chars), []);
});

test('state survives a reload of the script', () => {
  const a = load();
  upload(a, 'p1', 'ada-wren', 'Ada', S.split(blob(2)));
  a.send('p1', S.playerLines.state(PS, 'ada-wren', ST));
  const saved = JSON.parse(JSON.stringify(a.state));
  const b = load(saved);
  assert.strictEqual(b.state.Correspondence.chars.p1['ada-wren'].blob.length, S.split(blob(2)).join('').length);
  b.send('gm1', `!corr1 gm ${GS} list`);
  const r = kinds(b.texts('gm'), GS);
  assert.deepStrictEqual(r.map((x) => x.kind), ['hi', 'row']);
  b.clear();
  b.send('gm1', S.gmLine(GS, 'get', 'p1', 'ada-wren'));
  assert.strictEqual(b.out().length, 2);
});

test('an unusable stored state is reset', () => {
  const m = load({ Correspondence: { v: 99, chars: 5 } });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(m.state.Correspondence)), { v: 1, chars: {} });
});

test('fixture: lines from src/sync.js are accepted and replies parse and are safe', async () => {
  const m = load();
  const blobStr = await S.packSheet(S.syncCopy(sample));
  const pieces = S.split(blobStr);
  m.send('gm1', S.gmLine(GS, 'list'));
  m.clear();
  m.sendAll('p1', S.playerLines.sheet(PS, sample.id, NASTY, pieces));
  m.send('p1', S.playerLines.state(PS, sample.id, Object.assign({}, ST, { name: NASTY })));
  m.send('p1', S.playerLines.bye(PS, sample.id));
  for (const o of m.out()) {
    assert.ok(S.isSafeLine(o.text), 'unsafe reply: ' + o.text);
  }
  const player = kinds(m.texts('Alice'), PS);
  assert.deepStrictEqual(player.map((x) => [x.kind, x.charId]), [['ack', sample.id]]);
  const gm = kinds(m.texts('gm'), GS);
  assert.deepStrictEqual(gm.map((x) => x.kind), ['row', 'row', 'row']);
  assert.strictEqual(gm[1].row.name, NASTY);
  assert.strictEqual(gm[2].row.open, false);
  m.clear();
  m.send('gm1', S.gmLine(GS, 'get', 'p1', sample.id));
  m.send('gm1', S.gmLine(GS, 'resend', 'p1', sample.id));
  m.send('gm1', S.gmLine(GS, 'keep'));
  m.send('gm1', S.gmLine(GS, 'remove', 'p1', sample.id));
  for (const o of m.out()) assert.ok(S.isSafeLine(o.text), 'unsafe reply: ' + o.text);
  const sheets = kinds(m.texts('gm'), GS).filter((x) => x.kind === 'sheet');
  assert.strictEqual(sheets.length, pieces.length);
  assert.strictEqual(sheets.map((x) => x.piece).join(''), blobStr);
  assert.strictEqual(kinds(m.texts('gm'), GS).pop().kind, 'gone');
  assert.strictEqual(S.parseReply(m.texts('Alice')[0], [PS]).kind, 'resend');
  // a player id and a name with awkward characters survive the round trip
  const odd = load(null, { names: { 'p-odd_1': "O'Brien (GM)" } });
  odd.send('gm1', S.gmLine(GS, 'list'));
  odd.clear();
  odd.send('p-odd_1', S.playerLines.state(PS, 'ada-wren', ST));
  const row = S.parseReply(odd.texts('gm')[0], [GS]);
  assert.strictEqual(row.playerId, 'p-odd_1');
  assert.strictEqual(row.row.player, "O'Brien (GM)");
});

test('GM-bound replies are /w gm, never by display name', () => {
  // a player who renames themselves to the GM's name gets nothing
  const m = load(null, { names: { p2: 'Gina' } });
  m.send('gm1', `!corr1 gm ${GS} list`);
  upload(m, 'p1', 'ada-wren', 'Ada', S.split(blob(1)));
  m.send('gm1', S.gmLine(GS, 'get', 'p1', 'ada-wren'));
  m.send('gm1', S.gmLine(GS, 'remove', 'p1', 'ada-wren'));
  const gmBound = m.sent.filter((s) => / corr1 gmsecretnumber01 /.test(s.text));
  assert.ok(gmBound.length >= 4);
  gmBound.forEach((s) => assert.ok(s.text.startsWith('/w gm corr1 '), s.text));
  assert.ok(!m.sent.some((s) => s.text.startsWith('/w "Gina"')));
  // player-bound replies still go by name
  assert.ok(m.sent.some((s) => s.text === `/w "Alice" corr1 ${PS} ack ada-wren`));
});

test('rows with max-length non-ASCII names still fit and parse', () => {
  const cjk = '漢'.repeat(80);
  const m = load(null, { names: { p1: '字'.repeat(200) } });
  m.send('gm1', S.gmLine(GS, 'list'));
  m.clear();
  m.send('p1', S.playerLines.state(PS, 'ada-wren', Object.assign({}, ST, { name: cjk })));
  const text = m.out()[0].text;
  assert.ok(S.isSafeLine(text), 'row line too long: ' + text.length);
  const row = S.parseReply(text, [GS]);
  assert.strictEqual(row.kind, 'row');
  assert.ok(row.row.name.length > 0 && row.row.player.length > 0);
  // the same fit applies when the table is listed
  m.clear();
  m.send('gm1', S.gmLine(GS, 'list'));
  assert.strictEqual(S.parseReply(m.texts('gm')[1], [GS]).kind, 'row');
  // a 32-char secret leaves less room and still fits
  const long = 'a1'.repeat(16);
  m.clear();
  m.send('gm1', S.gmLine(long, 'list'));
  assert.ok(S.parseReply(m.texts('gm')[1], [long]));
});

test('the Mod file is pure ASCII, so it pastes into the Roll20 script editor intact', () => {
  const raw = fs.readFileSync(path.join(__dirname, '..', 'mod', 'correspondence.js'));
  const at = raw.findIndex((b) => b > 0x7f);
  assert.strictEqual(at, -1, 'non-ASCII byte at offset ' + at);
});

test('a character with an empty name is stored under its id', () => {
  const m = load();
  const lines = S.playerLines.sheet(PS, 'ada-wren', '', S.split(blob(1)));
  assert.strictEqual(lines[0].split(' ').length, 6);
  m.sendAll('p1', lines);
  assert.deepStrictEqual(m.texts(), [`corr1 ${PS} ack ada-wren`]);
  assert.strictEqual(m.state.Correspondence.chars.p1['ada-wren'].name, 'ada-wren');
});
