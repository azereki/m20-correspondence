'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/sync.js');
const sample = require('../sheet/characters/sample.json');

const SECRET = 'abcdefghij012345';
const NASTY = '[[1d10]] {{x}} @{y} %{z} ?{q} #m "quote" a_b!*\'()';
const ST = { health: [0, 1, 2, 3, 0, 0, 1], wp: 5, q: 3, px: 1, name: NASTY };

async function blobOf(c) { return S.packSheet(S.syncCopy(c)); }

test('round-trips sample.json through pack/split/join/unpack', async () => {
  const stripped = S.syncCopy(sample);
  assert.ok(!('portrait' in stripped) && !('token' in stripped));
  const pieces = S.split(await S.packSheet(stripped));
  assert.deepStrictEqual(await S.unpackSheet(pieces.join('')), stripped);
});

test('every built line passes isSafeLine', async () => {
  const pieces = S.split(await blobOf(sample));
  const lines = [].concat(
    S.playerLines.sheet(SECRET, 'ada-wren', NASTY, pieces),
    S.playerLines.state(SECRET, 'ada-wren', ST),
    S.playerLines.bye(SECRET, 'ada-wren'),
    ['list', 'keep', 'bye'].map(v => S.gmLine(SECRET, v)),
    ['get', 'resend', 'remove'].map(v => S.gmLine(SECRET, v, '-Mx_9aB-q', 'ada-wren'))
  );
  assert.ok(lines.length > 8);
  for (const l of lines) assert.ok(S.isSafeLine(l), l);
  assert.ok(lines[0].startsWith('!corr1 p ' + SECRET + ' meta ada-wren '));
  assert.match(lines[1], new RegExp('^!corr1 p ' + SECRET + ' sheet ada-wren 1/' + pieces.length + ' '));
  assert.strictEqual(S.gmLine(SECRET, 'get', '-Mx_9aB-q', 'ada-wren'), '!corr1 gm ' + SECRET + ' get -Mx_9aB-q ada-wren');
});

test('isSafeLine rejects markup and overlong lines', () => {
  assert.ok(S.isSafeLine('!corr1 p abc state x y'));
  assert.ok(S.isSafeLine('corr1 abc hi 1'));
  for (const bad of ['!corr1 p [[1d10]]', '!corr1 p {{x}}', '!corr1 p @{y}', '!corr1 p a\nb',
    '!corr1 p "x"', '!roll corr1 x', 'hello', '!corr1 ', '!corr1 p a;b', '!corr1 p ' + 'a'.repeat(1200)]) {
    assert.ok(!S.isSafeLine(bad), bad);
  }
  assert.ok(S.isSafeLine('!corr1 p ' + 'a'.repeat(1191)));
});

test('newSecret is 16 chars of [a-z0-9]', () => {
  const a = S.newSecret(), b = S.newSecret();
  assert.match(a, /^[a-z0-9]{16}$/);
  assert.notStrictEqual(a, b);
});

test('sample packs to at most 4 pieces', async () => {
  const n = S.split(await blobOf(sample)).length;
  assert.ok(n >= 1 && n <= 4, 'pieces: ' + n);
});

test('split throws over 64 pieces, unpackSheet throws over MAX_BLOB', async () => {
  assert.strictEqual(S.split('a'.repeat(64000)).length, 64);
  assert.throws(() => S.split('a'.repeat(64001)));
  await assert.rejects(S.unpackSheet('a'.repeat(S.MAX_BLOB + 1)));
  await assert.rejects(S.unpackSheet('not a blob!'));
  await assert.rejects(S.unpackSheet('AAAA'));
});

test('decState rejects out-of-range values', () => {
  assert.deepStrictEqual(S.decState(S.encState(ST)), ST);
  const bad = (o) => S.decState(encodeURIComponent(JSON.stringify(Object.assign({}, ST, o))));
  assert.strictEqual(bad({ health: [0, 0, 0, 0, 0, 0, 4] }), null);
  assert.strictEqual(bad({ health: [0, 0, 0] }), null);
  assert.strictEqual(bad({ health: [0, 0, 0, 0, 0, 0, 1.5] }), null);
  assert.strictEqual(bad({ wp: 21 }), null);
  assert.strictEqual(bad({ q: -1 }), null);
  assert.strictEqual(bad({ px: 'x' }), null);
  assert.strictEqual(bad({ name: 'x'.repeat(81) }), null);
  assert.strictEqual(bad({ name: 5 }), null);
  assert.strictEqual(S.decState('%7Bnope'), null);
  assert.strictEqual(S.decState('%5B%5D'), null);
});

test('parseReply ignores lines with unknown secret', () => {
  assert.strictEqual(S.parseReply('corr1 zzzz hi 1', [SECRET]), null);
  assert.strictEqual(S.parseReply('corr1 ' + SECRET + ' hi 1', []), null);
  assert.strictEqual(S.parseReply('hello there', [SECRET]), null);
  assert.strictEqual(S.parseReply('corr1 ' + SECRET + ' bogus', [SECRET]), null);
  assert.strictEqual(S.parseReply('corr1 ' + SECRET + ' ack BAD_ID', [SECRET]), null);
});

test('parses each reply kind', () => {
  const p = (t) => S.parseReply(t, ['other00000000000', SECRET]);
  const pre = 'corr1 ' + SECRET + ' ';
  assert.deepStrictEqual(p(pre + 'hi 1.2'), { secret: SECRET, kind: 'hi', version: '1.2' });
  assert.deepStrictEqual(p(pre + 'denied'), { secret: SECRET, kind: 'denied' });
  assert.deepStrictEqual(p(pre + 'ack ada'), { secret: SECRET, kind: 'ack', charId: 'ada' });
  assert.deepStrictEqual(p(pre + 'resend ada'), { secret: SECRET, kind: 'resend', charId: 'ada' });
  assert.deepStrictEqual(p(pre + 'gone -Mx_9 ada'), { secret: SECRET, kind: 'gone', playerId: '-Mx_9', charId: 'ada' });
  const row = { name: NASTY, wp: 4 };
  const wire = encodeURIComponent(JSON.stringify(row)).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  const r = p(pre + 'row -Mx_9 ada ' + wire);
  assert.deepStrictEqual(r, { secret: SECRET, kind: 'row', playerId: '-Mx_9', charId: 'ada', row });
  assert.strictEqual(p(pre + 'row -Mx ada %7Bbad').row, null);
  assert.deepStrictEqual(p(pre + 'sheet -Mx_9 ada 2/3 AbC-d_e'),
    { secret: SECRET, kind: 'sheet', playerId: '-Mx_9', charId: 'ada', i: 2, n: 3, piece: 'AbC-d_e' });
  assert.strictEqual(p(pre + 'sheet -Mx ada 4/3 abc'), null);
  assert.strictEqual(p(pre + 'sheet -Mx ada 1/65 abc'), null);
  assert.deepStrictEqual(p('(From Some (GM)): ' + pre + 'ack ada'), { secret: SECRET, kind: 'ack', charId: 'ada' });
});

test('validateSheet rejects oversized and malformed sheets', () => {
  assert.ok(S.validateSheet(S.syncCopy(sample)));
  assert.ok(S.validateSheet(sample));
  const c = () => JSON.parse(JSON.stringify(sample));
  const mut = (f) => { const o = c(); f(o); return o; };
  assert.ok(!S.validateSheet(null));
  assert.ok(!S.validateSheet([]));
  assert.ok(!S.validateSheet('x'));
  assert.ok(!S.validateSheet(mut(o => { o.id = 'Bad Id'; })));
  assert.ok(!S.validateSheet(mut(o => { o.id = 'a'.repeat(65); })));
  assert.ok(!S.validateSheet(mut(o => { o.name = 'x'.repeat(81); })));
  assert.ok(!S.validateSheet(mut(o => { o.name = 5; })));
  assert.ok(!S.validateSheet(mut(o => { o.evil = 1; })));
  assert.ok(!S.validateSheet(mut(o => { o.story = 'x'.repeat(20001); })));
  assert.ok(S.validateSheet(mut(o => { o.merits = new Array(2000).fill('a'); })));
  assert.ok(!S.validateSheet(mut(o => { o.merits = new Array(2001).fill('a'); })));
  assert.ok(S.validateSheet(mut(o => { o.name = '<script>alert(1)</script>'; })));
});

test('syncCopy keeps only the character file keys, without images, and clips the name', () => {
  const c = Object.assign({ $schema: '../character.schema.json', homebrew: { x: 1 } }, JSON.parse(JSON.stringify(sample)));
  c.name = 'n'.repeat(79) + '\u{1F600}';
  const copy = S.syncCopy(c);
  assert.ok(!('$schema' in copy) && !('homebrew' in copy));
  assert.ok(!('portrait' in copy) && !('token' in copy));
  assert.strictEqual(copy.name, 'n'.repeat(79));
  assert.deepStrictEqual(copy.spheres, sample.spheres);
  assert.ok(S.validateSheet(copy));
  assert.ok('$schema' in c && c.name.length === 81, 'the original is untouched');
});

test('a 500-entry experience log syncs', async () => {
  const c = JSON.parse(JSON.stringify(sample));
  c.experience = Object.assign({}, c.experience, { log: [] });
  for (let i = 0; i < 500; i++) c.experience.log.push(['Session ' + i + ' award', 3]);
  const copy = S.syncCopy(c);
  assert.ok(S.validateSheet(copy));
  const pieces = S.split(await S.packSheet(copy));
  assert.deepStrictEqual(await S.unpackSheet(pieces.join('')), copy);
});

test('an empty name sends the character id in the meta line', () => {
  const meta = S.playerLines.sheet('abc', 'ada-wren', '', ['a'])[0];
  assert.strictEqual(meta, '!corr1 p abc meta ada-wren ada-wren');
  assert.strictEqual(meta.split(' ').length, 6);
  assert.ok(S.isSafeLine(meta));
});

test('names with lone surrogates or an emoji at the 80 boundary still encode', () => {
  const emoji = 'a'.repeat(79) + '\u{1F600}';
  const meta = S.playerLines.sheet('abc', 'x', emoji, ['a'])[0];
  assert.ok(S.isSafeLine(meta));
  assert.strictEqual(decodeURIComponent(meta.split(' ')[5]), 'a'.repeat(79));
  const lone = S.playerLines.sheet('abc', 'x', 'a\uD800b\uDC00', ['a'])[0];
  assert.strictEqual(decodeURIComponent(lone.split(' ')[5]), 'a\uFFFDb\uFFFD');
  const st = S.decState(S.encState(Object.assign({}, ST, { name: emoji })).replace(/^/, ''));
  assert.strictEqual(st.name, 'a'.repeat(79));
  assert.ok(S.decState(S.encState(Object.assign({}, ST, { name: 'x\uD83D' }))));
  assert.ok(S.isSafeLine(S.playerLines.state('abc', 'x', Object.assign({}, ST, { name: 'x\uDE00' }))));
});
