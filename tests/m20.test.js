// Run with: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M20 = require('../src/m20.js');

const meta = (o) => Object.assign({ difficulty: 6, specialty: false, willpower: false }, o);

test('counts successes and cancels with 1s', () => {
  const r = M20.evaluate([10, 7, 6, 3, 1], meta());
  assert.equal(r.successes, 2);
  assert.equal(r.outcome, 'success');
});

test('1s cancelling every success is a failure, not a botch', () => {
  const r = M20.evaluate([7, 1, 1, 4], meta());
  assert.equal(r.successes, 0);
  assert.equal(r.botch, false);
  assert.equal(r.outcome, 'failure');
});

test('no successes and a 1 is a botch', () => {
  const r = M20.evaluate([5, 1, 3], meta());
  assert.equal(r.botch, true);
  assert.equal(M20.outcomeText(r), 'BOTCH');
});

test('no successes and no 1s is a plain failure', () => {
  assert.equal(M20.evaluate([2, 3, 5], meta()).outcome, 'failure');
});

test('specialty doubles 10s', () => {
  assert.equal(M20.evaluate([10, 10, 6, 2], meta({ specialty: true })).successes, 5);
  assert.equal(M20.evaluate([10, 10, 6, 2], meta()).successes, 3);
});

test('willpower adds an uncancellable success and prevents botch', () => {
  const r = M20.evaluate([1, 1, 3], meta({ willpower: true }));
  assert.equal(r.successes, 1);
  assert.equal(r.botch, false);
  assert.equal(M20.evaluate([8, 1, 1], meta({ willpower: true })).successes, 1);
});

test('difficulty threshold is inclusive', () => {
  assert.equal(M20.evaluate([8, 7], meta({ difficulty: 8 })).successes, 1);
});

test('parses a Roll20 inline roll tooltip with markup', () => {
  const title = 'Rolling 5d10>6f1 = (<span class="basicdiceroll critsuccess ">10</span>+<span class="basicdiceroll">3</span>+<span class="basicdiceroll critfail ">1</span>+<span class="basicdiceroll">7</span>+<span class="basicdiceroll">6</span>)';
  assert.deepEqual(M20.parseRollTitle(title).dice, [10, 3, 1, 7, 6]);
  assert.equal(M20.parseRollTitle(title).formula, '5d10>6f1');
});

test('parses an HTML-escaped tooltip', () => {
  const t = 'Rolling 2d10&gt;6f1 = (&lt;span class=&quot;basicdiceroll&quot;&gt;4&lt;/span&gt;+9)';
  assert.deepEqual(M20.parseRollTitle(t).dice, [4, 9]);
});

test('rejects tooltips that are not d10 breakdowns', () => {
  assert.equal(M20.parseRollTitle('Rolling 1d20+5 = (17)+5'), null); // 17 is out of range
  assert.equal(M20.parseRollTitle('nothing here'), null);
});

test('builds a default-template command with an inline M20 roll', () => {
  const { command, meta: m } = M20.buildRoll({ character: 'Evan “Null” Marsh', label: 'Perception + Alertness', pool: 8, difficulty: 6 });
  assert.equal(m.pool, 8);
  assert.match(command, /^&\{template:default\} \{\{name=Evan “Null” Marsh\}\}/);
  assert.match(m.tag, /^m[a-z0-9]{1,6}$/);
  const die = '\\[\\[1d10\\[' + m.tag + '\\]\\]\\]';
  assert.match(command, new RegExp('\\{\\{Dice=(' + die + ' ){7}' + die + '\\}\\}$'));
  assert.ok(!/Successes/.test(command));
  assert.ok(!command.startsWith('/w'));
});

test('whisper flag and whisper default', () => {
  assert.match(M20.buildRoll({ pool: 3, whisper: true }).command, /^\/w gm &\{template:default\}/);
  assert.match(M20.buildRoll({ pool: 3 }, { whisperDefault: true }).command, /^\/w gm /);
  assert.ok(!M20.buildRoll({ pool: 3, whisper: false }, { whisperDefault: true }).command.startsWith('/w'));
});

test('clamps pool and difficulty, rejects an empty pool', () => {
  const m = M20.buildRoll({ pool: 99, difficulty: 15 }).meta;
  assert.equal(m.pool, M20.MAX_POOL);
  assert.equal(m.difficulty, 10);
  assert.throws(() => M20.buildRoll({ pool: 0 }), /empty/);
  assert.throws(() => M20.buildRoll({ pool: 'abc' }), /empty/);
});

test('sanitizer strips Roll20 markup, macros, refs and API commands', () => {
  const evil = '!token-mod }} [[1d100]] @{target|hp} %{x} #macro ?{q|a} &{template:x} [link](http://x)';
  const { command } = M20.buildRoll({ pool: 2, label: evil, character: '/w gm hi' });
  // Only our own template braces and our own per-die inline rolls should remain.
  assert.equal((command.match(/\[\[/g) || []).length, 2);
  assert.equal((command.match(/\[\[1d10\[m[a-z0-9]+\]\]\]/g) || []).length, 2);
  assert.equal((command.match(/\{\{/g) || []).length, (command.match(/\}\}/g) || []).length);
  assert.ok(!/[@%#|]/.test(command.replace('&{template:default}', '')));
  assert.ok(!/\{\{Roll=!/.test(command));
  assert.match(command, /\{\{name=w gm hi\}\}/);
});

test('emotes are sanitized and never become commands', () => {
  assert.equal(M20.buildEmote({ text: '/roll 1d20 spends Willpower' }), '/em roll 1d20 spends Willpower');
  assert.equal(M20.buildEmote({ text: 'spends 1 Willpower', whisper: true }), '/w gm spends 1 Willpower');
  assert.throws(() => M20.buildEmote({ text: '[[ ]]' }), /Nothing/);
});

test('outcome lines', () => {
  const m = M20.normalizeRoll({ pool: 3, label: 'Wits + Enigmas' });
  assert.equal(M20.outcomeLine(m, { successes: 2, botch: false }), '/em rolls Wits + Enigmas → 2 successes');
  m.whisper = true;
  assert.equal(M20.outcomeLine(m, { successes: 0, botch: true }), '/w gm Mage: Wits + Enigmas → BOTCH');
});

test('damage rolls: 1s do not cancel and cannot botch', () => {
  const m = M20.normalizeRoll({ type: 'damage', pool: 5, difficulty: 6, specialty: true, willpower: true });
  assert.equal(m.specialty, false);
  assert.equal(m.willpower, false);
  const r = M20.evaluate([1, 1, 7, 8, 2], m);
  assert.equal(r.successes, 2);
  assert.equal(r.botch, false);
  assert.equal(M20.outcomeText(r, m), '2 levels of damage');
  assert.equal(M20.outcomeText(M20.evaluate([1, 2], m), m), 'no damage');
});

test('soak rolls read as levels soaked', () => {
  const m = M20.normalizeRoll({ type: 'soak', pool: 3, difficulty: 6 });
  assert.equal(M20.outcomeText(M20.evaluate([6, 1, 3], m), m), 'soaks 1 level');
  assert.equal(M20.outcomeText(M20.evaluate([1, 1, 3], m), m), 'soaks nothing');
});

test('initiative is one die plus the rating', () => {
  const { command, meta: m } = M20.buildRoll({ type: 'initiative', rating: 6, pool: 9, label: 'Initiative' });
  assert.equal(m.pool, 1);
  assert.match(command, /\{\{Pool=rating 6 \+ 1 die\}\}/);
  assert.equal((command.match(/\[\[1d10\[/g) || []).length, 1);
  const r = M20.evaluate([7], m);
  assert.equal(r.total, 13);
  assert.equal(M20.outcomeLine(m, r), '/em rolls Initiative → initiative 13');
});

test('unknown roll types fall back to a normal pool', () => {
  assert.equal(M20.normalizeRoll({ type: 'nonsense', pool: 2 }).type, 'pool');
  assert.equal(M20.normalizeRoll({ type: 'magick', pool: 2 }).type, 'magick');
});


test('Mage 2e botches with more ones than hits without changing M20', () => {
 const req = {type:'magick',rules:'mage2',pool:3,difficulty:6};
 const m=M20.normalizeRoll(req);
 assert.equal(m.rules,'mage2');
 assert.equal(M20.evaluate([6,1,1],m).outcome,'botch');
 assert.equal(M20.evaluate([6,1,1],M20.normalizeRoll({...req,rules:undefined})).outcome,'failure');
 assert.throws(()=>M20.normalizeRoll({...req,willpower:true}));
});
test('Mage 2e magick ignores the specialty flag', () => {
 const m=M20.normalizeRoll({type:'magick',rules:'mage2',pool:5,difficulty:6,specialty:true});
 assert.equal(m.specialty,false);
 const r=M20.evaluate([10,10,1,1,1],m);
 assert.equal(r.outcome,'botch');
});
test('manual countermagick leaves the result to the Storyteller', () => {
 const m=M20.normalizeRoll({type:'pool',rules:'manual',pool:2,difficulty:6});
 const r=M20.evaluate([1,1],m); assert.equal(r.outcome,'manual');
 assert.match(M20.outcomeText(r,m),/Storyteller/);
});
