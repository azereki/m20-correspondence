'use strict';
// Table sync in the Roll20 content script (src/roll20.js): posting `!corr1`
// lines through the chat box and reading the Mod's whispers back. Runs
// src/m20.js, src/sync.js and src/roll20.js in a vm context with a small
// hand-rolled DOM (elements, simple selectors, MutationObserver) and a fake
// `chrome` runtime, on a fake clock that moves only when a test advances it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const SOURCES = [['m20.js', read('m20.js')], ['sync.js', read('sync.js')], ['roll20.js', read('roll20.js')]];
const SECRET = 'abc123def456ghi7';
const OTHER = 'zzz999yyy888xxx7';
const tick = () => new Promise((r) => setImmediate(r));
const flush = async () => { for (let i = 0; i < 20; i++) await tick(); };

// ---- A minimal DOM ----
let observers = [];
const work = { visited: 0 }; // elements walked by querySelectorAll
class El {
  constructor(tag, attrs, text) {
    this.tagName = tag.toUpperCase();
    this.nodeType = 1;
    this.attrs = {};
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.listeners = {};
    this.ownText = text || '';
    this.value = '';
    this.isContentEditable = false;
    Object.keys(attrs || {}).forEach((k) => this.setAttribute(k, attrs[k]));
  }
  get className() { return this.attrs.class || ''; }
  get id() { return this.attrs.id || ''; }
  get parentElement() { return this.parentNode; }
  get attributes() { return Object.keys(this.attrs).map((name) => ({ name, value: this.attrs[name] })); }
  get textContent() { return this.ownText + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.ownText = String(v); this.children = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    const record = { type: 'childList', target: this, addedNodes: [child], removedNodes: [] };
    observers.forEach((o) => { if (o.target && o.target.contains(this)) queueMicrotask(() => o.fn([record], o)); });
    return child;
  }
  contains(el) { for (let e = el; e; e = e.parentNode) if (e === this) return true; return false; }
  // Compound simple selectors only: tag, #id, .class (any number).
  matchesOne(sel) {
    const m = /^([a-z]*)((?:[#.][\w-]+)*)$/i.exec(sel.trim());
    if (!m) return false;
    if (m[1] && m[1].toUpperCase() !== this.tagName) return false;
    const classes = this.className.split(/\s+/);
    return (m[2].match(/[#.][\w-]+/g) || []).every((p) => (p[0] === '#' ? this.id === p.slice(1) : classes.includes(p.slice(1))));
  }
  matches(sel) {
    return sel.split(',').some((alt) => {
      const parts = alt.trim().split(/\s+/);
      if (!this.matchesOne(parts[parts.length - 1])) return false;
      let el = this.parentNode;
      for (let i = parts.length - 2; i >= 0; i--) {
        while (el && !el.matchesOne(parts[i])) el = el.parentNode;
        if (!el) return false;
        el = el.parentNode;
      }
      return true;
    });
  }
  closest(sel) { for (let e = this; e; e = e.parentNode) if (e.matches(sel)) return e; return null; }
  descendants() { return this.children.flatMap((c) => [c].concat(c.descendants())); }
  querySelectorAll(sel) { const all = this.descendants(); work.visited += all.length; return all.filter((e) => e.matches(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  removeEventListener() {}
  dispatchEvent() { return true; }
  click() { (this.listeners.click || []).forEach((fn) => fn()); }
}

function load(opts) {
  opts = opts || {};
  observers = [];
  const body = new El('body');
  const log = body.appendChild(new El('div', { id: 'textchat' }));
  const content = log.appendChild(new El('div', { class: 'content' }));
  const box = body.appendChild(new El('div', { id: 'textchat-input' }));
  const input = box.appendChild(new El('textarea'));
  // Roll20's textarea carries contenteditable="true"; its textContent sets only the default value.
  if (opts.editableTextarea) input.isContentEditable = true;
  const send = box.appendChild(new El('button', { class: 'btn' }));
  const clock = { now: 1000000000, timers: [], seq: 0 };
  const addTimer = (fn, ms, every) => { const id = ++clock.seq; clock.timers.push({ id, fn, at: clock.now + Math.max(0, ms || 0), every }); return id; };
  const dropTimer = (id) => { clock.timers = clock.timers.filter((t) => t.id !== id); };
  const FakeDate = class extends Date {};
  FakeDate.now = () => clock.now;
  const posted = [];
  send.addEventListener('click', () => { posted.push({ text: input.value, at: clock.now }); });
  (opts.history || []).forEach((t) => content.appendChild(whisper(t)));

  const document = {
    body, hidden: false, visibilityState: 'visible', title: 'Game',
    querySelector: (s) => body.querySelector(s),
    querySelectorAll: (s) => body.querySelectorAll(s),
    getElementById: (id) => body.descendants().find((e) => e.id === id) || null,
    addEventListener() {}, removeEventListener() {}
  };
  class MutationObserver {
    constructor(fn) { this.fn = fn; this.target = null; observers.push(this); }
    observe(target) { this.target = target; }
    disconnect() { this.target = null; }
  }
  const toBackground = [];
  let onMessage = null;
  let answerSecrets;
  const secretsAnswer = new Promise((r) => { answerSecrets = r; });
  const chrome = {
    runtime: {
      onMessage: { addListener: (fn) => { onMessage = fn; } },
      sendMessage: (msg) => {
        toBackground.push(JSON.parse(JSON.stringify(msg)));
        if (msg.type === 'syncSecretsGet') return secretsAnswer;
        return Promise.resolve({ ok: true });
      }
    }
  };
  const window = {};
  const ctx = vm.createContext({
    window, document, chrome, MutationObserver, console, location: { pathname: '/editor/' },
    Event: class Event { constructor(type) { this.type = type; } },
    setTimeout: (fn, ms) => addTimer(fn, ms, 0), clearTimeout: dropTimer,
    setInterval: (fn, ms) => addTimer(fn, ms, ms), clearInterval: dropTimer,
    Promise, Date: FakeDate, Set, Map, WeakSet,
    queueMicrotask
  });
  ctx.self = ctx;
  ctx.globalThis = ctx;
  SOURCES.forEach(([name, src]) => vm.runInContext(src, ctx, { filename: name }));

  function whisper(text) {
    const m = new El('div', { class: 'message private whisper' });
    m.appendChild(new El('span', { class: 'tstamp' }, '3:45PM'));
    m.appendChild(new El('span', { class: 'by' }, '(From Correspondence): '));
    m.appendChild(new El('span', {}, text));
    return m;
  }

  return {
    content, posted, toBackground, clock,
    answerSecrets,
    async advance(ms) {
      await flush(); // let pending observers see the current time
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
    lines: () => posted.map((p) => p.text),
    incoming: () => toBackground.filter((m) => m.type === 'syncIncoming').map((m) => m.reply),
    add(text) { return content.appendChild(whisper(text)); },
    work,
    addPlain(text) { return content.appendChild(new El('div', { class: 'message general' }, text)); },
    // Sends a message to the content script and resolves with its answer.
    send(msg) {
      return new Promise((resolve) => {
        const r = onMessage(Object.assign({ target: 'roll20' }, msg), {}, (x) => resolve(JSON.parse(JSON.stringify(x))));
        if (r !== true) setImmediate(() => resolve(undefined));
      });
    },
    // Fills in a posted roll with dice, as Roll20 would.
    resolveRoll(command) {
      const tag = /\[\[1d10\[(\w+)\]\]\]/.exec(command)[1];
      const m = new El('div', { class: 'message general' });
      const n = command.split('[[1d10[').length - 1;
      for (let i = 0; i < n; i++) m.appendChild(new El('span', { class: 'inlinerollresult showtip', title: 'Rolling 1d10[' + tag + '] = (<span class="basicdiceroll">7</span>)' }, '7'));
      content.appendChild(m);
    }
  };
}

const ROLL = { character: 'Ada Wren', label: 'Test', pool: 1, difficulty: 6 };

test('posts safe lines only', async () => {
  const env = load();
  env.answerSecrets({ ok: true, secrets: [SECRET] });
  await env.advance(5000); // the chat settles
  const good = ['!corr1 p ' + SECRET + ' state ada %7B%7D', '!corr1 p ' + SECRET + ' bye ada'];
  const r1 = await env.send({ type: 'syncPost', lines: good, key: 'sheet:ada' });
  assert.deepStrictEqual(r1, { ok: true });
  assert.deepStrictEqual(env.lines(), good);

  const bad = [
    ['!corr1 p ' + SECRET + ' bye ada', '/w gm <b>hi</b>'],
    ['!corr1 p ' + SECRET + ' state ada {"x":1}'],
    ['corr1 ' + SECRET + ' ack ada'],
    ['!corr1 p ' + SECRET + ' bye ada', 'corr1 ' + SECRET + ' row -Mx ada %7B%7D'],
    ['hello'],
    [],
    'not an array'
  ];
  for (const lines of bad) {
    const r = await env.send({ type: 'syncPost', lines, key: 'sheet:ada' });
    assert.strictEqual(r.ok, false, JSON.stringify(lines));
    assert.ok(r.error);
  }
  await flush();
  assert.deepStrictEqual(env.lines(), good, 'nothing from a rejected request is posted');
});

test('posts through a textarea marked contenteditable, as Roll20 has it', async () => {
  const env = load({ editableTextarea: true });
  env.answerSecrets({ ok: true, secrets: [SECRET] });
  await env.advance(5000);
  const lines = ['!corr1 p ' + SECRET + ' state ada %7B%7D', '!corr1 p ' + SECRET + ' bye ada'];
  assert.deepStrictEqual(await env.send({ type: 'syncPost', lines, key: 'sheet:ada' }), { ok: true });
  assert.deepStrictEqual(env.lines(), lines);
});

test('paces sync lines to 25 per 10 s', async () => {
  const env = load();
  env.answerSecrets({ ok: true, secrets: [SECRET] });
  await env.advance(5000);
  const line = (n) => '!corr1 p ' + SECRET + ' sheet ada ' + n + '/30 AAAA';
  // A typical sheet posts at once, with no timer.
  const r1 = await env.send({ type: 'syncPost', lines: [1, 2, 3, 4, 5].map(line), key: 'sheet:ada' });
  assert.deepStrictEqual(r1, { ok: true });
  assert.strictEqual(env.posted.length, 5);
  assert.ok(env.posted.every((p) => p.at === env.clock.now), 'no delay');
  await env.advance(3000);
  // 20 more fill the window; the 26th waits for the first 5 to drop out.
  let done = false;
  const all = [];
  for (let n = 6; n <= 30; n++) all.push(line(n));
  const r2 = env.send({ type: 'syncPost', lines: all, key: 'sheet:bob' }).then((r) => { done = true; return r; });
  await flush();
  assert.strictEqual(env.posted.length, 25, 'window full');
  assert.strictEqual(done, false);
  await env.advance(6999);
  assert.strictEqual(env.posted.length, 25, 'still inside the window');
  await env.advance(1);
  assert.strictEqual(env.posted.length, 30, 'the first five dropped out at 10 s');
  assert.strictEqual(env.posted[25].at - env.posted[0].at, 10000);
  assert.deepStrictEqual(await r2, { ok: true });
  assert.deepStrictEqual(env.lines(), [1, 2, 3, 4, 5].map(line).concat(all));
});

test('coalesces state behind a pending roll', async () => {
  const env = load();
  env.answerSecrets({ ok: true, secrets: [SECRET] });
  await env.advance(5000);
  const roll = env.send({ type: 'roll', request: ROLL, settings: { postOutcome: false } });
  await flush();
  assert.strictEqual(env.posted.length, 1, 'the roll is posted');
  const command = env.lines()[0];

  const line = (n) => '!corr1 p ' + SECRET + ' state ada ' + n;
  const answers = [1, 2, 3].map((n) => env.send({ type: 'syncPost', lines: [line(n)], key: 'state:ada' }));
  const other = env.send({ type: 'syncPost', lines: ['!corr1 p ' + SECRET + ' state bob 1'], key: 'state:bob' });
  await flush();
  assert.strictEqual(env.posted.length, 1, 'nothing interleaves the roll read-back');

  env.resolveRoll(command);
  const rolled = await roll;
  assert.strictEqual(rolled.ok, true);
  assert.deepStrictEqual(rolled.result.dice, [7]);

  const results = await Promise.all(answers.concat(other));
  assert.deepStrictEqual(env.lines().slice(1), [line(3), '!corr1 p ' + SECRET + ' state bob 1']);
  assert.deepStrictEqual(results, [
    { ok: true, superseded: true },
    { ok: true, superseded: true },
    { ok: true },
    { ok: true }
  ]);
});

test('hides and forwards known-secret replies', async () => {
  const env = load({ history: ['corr1 ' + SECRET + ' ack ada'] });
  await flush();
  const old = env.content.children[0];
  assert.strictEqual(old.style.display, 'none', 'replies already in the chat are hidden at once');
  assert.ok(env.toBackground.some((m) => m.type === 'syncSecretsGet'), 'asks the background for secrets');
  env.answerSecrets({ ok: true, secrets: [SECRET] });
  await flush();

  // Roll20 streams more history in over the first seconds: replays, hidden only.
  const streamed = [];
  for (let t = 0; t < 6; t++) {
    streamed.push(env.add('corr1 ' + SECRET + ' resend ada'));
    env.addPlain('Bob: an old message ' + t);
    await env.advance(1000);
  }
  assert.ok(streamed.every((m) => m.style.display === 'none'));
  assert.deepStrictEqual(env.incoming(), [], 'neither the replayed ack nor the streamed history is forwarded');
  // Past 5 s, but another message just arrived: settling waits 1.5 s after it.
  const late = env.add('corr1 ' + SECRET + ' ack bob');
  await env.advance(1499);
  assert.deepStrictEqual(env.incoming(), [], 'still part of the stream');
  assert.strictEqual(late.style.display, 'none');
  await env.advance(1);

  // Settled: new replies with a known secret are forwarded, once each.
  const m = env.add('corr1 ' + SECRET + ' resend ada');
  await flush();
  assert.strictEqual(m.style.display, 'none');
  assert.strictEqual(m.getAttribute('data-corr'), '1');
  assert.deepStrictEqual(env.incoming(), [{ secret: SECRET, kind: 'resend', charId: 'ada' }]);

  // A secret handed over later by the background is used from then on.
  assert.deepStrictEqual(await env.send({ type: 'syncSecrets', secrets: [SECRET, OTHER] }), { ok: true });
  env.add('corr1 ' + OTHER + ' hi 1');
  await flush();
  assert.deepStrictEqual(env.incoming()[1], { secret: OTHER, kind: 'hi', version: '1' });
  assert.strictEqual(env.incoming().length, 2, 'each reply is forwarded once');
});

test('a reply that arrives before the secrets is forwarded once they come', async () => {
  const env = load();
  await env.advance(5000);
  const early = env.add('corr1 ' + SECRET + ' ack bob');
  await flush();
  assert.strictEqual(early.style.display, 'none');
  assert.deepStrictEqual(env.incoming(), []);
  env.answerSecrets({ ok: true, secrets: [SECRET] });
  await flush();
  assert.deepStrictEqual(env.incoming(), [{ secret: SECRET, kind: 'ack', charId: 'bob' }]);
});

test('a new message costs no scan of the whole log', async () => {
  const env = load({ history: Array.from({ length: 300 }, (_, i) => 'old line ' + i) });
  env.answerSecrets({ ok: true, secrets: [SECRET] });
  await env.advance(5000);
  env.work.visited = 0;
  for (let i = 0; i < 10; i++) env.add('corr1 ' + SECRET + ' ack c' + i);
  await flush();
  assert.strictEqual(env.incoming().length, 10);
  assert.ok(env.work.visited < 100, 'walked ' + env.work.visited + ' elements for 10 messages in a log of 300');
});

test('ignores lines with unknown secret', async () => {
  const env = load();
  env.answerSecrets({ ok: true, secrets: [SECRET] });
  await env.advance(5000);
  const foreign = env.add('corr1 ' + OTHER + ' ack ada');
  const chat = env.addPlain('Bob: corr1 ' + SECRET + ' ack ada');
  const prose = env.addPlain('corr1 is the protocol name');
  await flush();
  assert.deepStrictEqual(env.incoming(), [], 'nothing is forwarded');
  // Reply-shaped whispers are hidden whatever their secret; ordinary chat is left alone.
  assert.strictEqual(foreign.style.display, 'none');
  assert.strictEqual(chat.style.display, undefined);
  assert.strictEqual(chat.getAttribute('data-corr'), null);
  assert.strictEqual(prose.style.display, undefined);
});

test('sync lines wait for the chat to settle, so their ack is forwarded', async () => {
  const env = load({ history: ['corr1 ' + SECRET + ' ack ada'] });
  env.answerSecrets({ ok: true, secrets: [SECRET] });
  await flush();
  let answer = null;
  const line = '!corr1 p ' + SECRET + ' bye ada';
  env.send({ type: 'syncPost', lines: [line], key: 'sheet:ada' }).then((r) => { answer = r; });
  // A roll during the settling is not held up by the waiting sync line.
  const roll = env.send({ type: 'roll', request: ROLL, settings: { postOutcome: false } });
  await flush();
  assert.strictEqual(env.posted.length, 1, 'only the roll is posted');
  env.resolveRoll(env.lines()[0]);
  assert.strictEqual((await roll).ok, true);
  await env.advance(4999);
  assert.strictEqual(env.posted.length, 1, 'held while the chat settles');
  assert.strictEqual(answer, null, 'not answered before it posts');
  await env.advance(1);
  assert.deepStrictEqual(env.lines().slice(1), [line]);
  assert.deepStrictEqual(answer, { ok: true });
  env.add('corr1 ' + SECRET + ' ack ada');
  await flush();
  assert.deepStrictEqual(env.incoming(), [{ secret: SECRET, kind: 'ack', charId: 'ada' }], 'the ack to it is forwarded, the replayed one is not');
});
