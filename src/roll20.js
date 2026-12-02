/*
 * Content script for the Roll20 game page (app.roll20.net/editor).
 * Types the command into Roll20's own chat box, clicks Send, then watches the
 * chat log for the inline roll and reads the individual dice back.
 */
(function () {
  'use strict';
  if (window.__correspondenceLoaded) return;
  window.__correspondenceLoaded = true;
  var api = globalThis.browser || globalThis.chrome;

  var SEL_INPUT = ['#textchat-input textarea', 'textarea#textchat-input', '#textchat-input [contenteditable="true"]'];
  var SEL_SEND = ['#textchat-input .btn', '#textchat-input button[type="submit"]', '#textchat-input button'];
  var SEL_LOG = ['#textchat .content', '.textchatcontainer .content', '#textchat', '.textchatcontainer'];
  var ROLL_TIMEOUT_MS = 25000;
  // Browsers slow down or pause background tabs, and Roll20 may not show a roll until its tab is
  // looked at again. While this tab is hidden a roll waits this long; once it is visible, 25 seconds.
  var HIDDEN_TIMEOUT_MS = 10 * 60 * 1000;

  function first(list) {
    for (var i = 0; i < list.length; i++) {
      var el = document.querySelector(list[i]);
      if (el) return el;
    }
    return null;
  }

  function status() {
    return { chat: !!first(SEL_INPUT), send: !!first(SEL_SEND), log: !!first(SEL_LOG), title: document.title, hidden: document.hidden };
  }

  function postToChat(text) {
    var input = first(SEL_INPUT);
    var send = first(SEL_SEND);
    if (!input || !send) {
      throw new Error('Could not find the Roll20 chat box. Wait for the game to finish loading, then try again.');
    }
    // Roll20's textarea carries contenteditable="true"; a form field still takes .value
    // (its textContent only sets the default, which a used textarea ignores).
    var editable = input.isContentEditable && !('value' in input);
    var draft = editable ? input.textContent : input.value;
    if (editable) input.textContent = text; else input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    send.click();
    // Put back whatever the player had half-typed.
    if (editable) input.textContent = draft; else input.value = draft;
  }

  function rollTitle(span) {
    return span.getAttribute('original-title') || span.getAttribute('data-original-title') || span.getAttribute('title') || '';
  }

  function clip(s, n) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  // Resolves with the dice from the first chat message, posted after the
  // request was sent, whose inline rolls hold exactly `pool` dice. Roll20 can
  // fill in tooltips after the rolls are inserted, so new rolls are re-checked
  // on DOM changes and on a timer until they parse or the wait times out.
  function waitForRoll(pool, tag) {
    return new Promise(function (resolve, reject) {
      var scope = document.getElementById('textchat') || first(SEL_LOG);
      if (!scope) return reject(new Error('Could not find the Roll20 chat log.'));
      var before = new Set(Array.prototype.slice.call(scope.querySelectorAll('.inlinerollresult')));
      var msgsBefore = scope.querySelectorAll('.message').length;
      var startHidden = document.visibilityState;
      var waitedHidden = document.hidden;
      var lastTitle = '';
      var lastAttrs = '';
      var tagged = 0;
      var done = false;
      var timer, ticker, observer;

      function finish(ok, value) {
        if (done) return;
        done = true;
        observer.disconnect();
        clearTimeout(timer);
        clearInterval(ticker);
        document.removeEventListener('visibilitychange', onVisible);
        if (ok) resolve(value); else reject(value);
      }

      // Groups the new inline rolls by chat message and resolves with the
      // first message whose rolls, taken together, hold exactly `pool` dice.
      // Works for one [[1d10]] per die and for a single [[Nd10]] roll.
      function check() {
        if (done) return;
        var groups = [];
        var byMsg = new Map();
        Array.prototype.forEach.call(scope.querySelectorAll('.inlinerollresult'), function (s) {
          if (before.has(s)) return;
          var msg = s.closest('.message') || s.parentElement;
          if (!byMsg.has(msg)) { byMsg.set(msg, []); groups.push(msg); }
          byMsg.get(msg).push(s);
        });
        for (var g = 0; g < groups.length; g++) {
          var spans = byMsg.get(groups[g]);
          var dice = [];
          var complete = true;
          var mine = 0;
          for (var i = 0; i < spans.length; i++) {
            var title = rollTitle(spans[i]);
            lastTitle = title;
            lastAttrs = Array.prototype.map.call(spans[i].attributes, function (a) { return a.name; }).join(',');
            if (M20.stripTags(title).indexOf(tag) < 0) { complete = false; continue; }
            mine++;
            var parsed = M20.parseRollTitle(title);
            if (!parsed) { complete = false; break; }
            dice = dice.concat(parsed.dice);
          }
          tagged = Math.max(tagged, mine);
          if (complete && dice.length === pool) {
            finish(true, { dice: dice, roll20Total: null });
            return;
          }
        }
      }

      observer = new MutationObserver(check);
      observer.observe(scope, { childList: true, subtree: true, attributes: true, attributeFilter: ['title', 'original-title', 'data-original-title'] });
      ticker = setInterval(check, 500);
      function arm() { clearTimeout(timer); timer = setTimeout(timeout, document.hidden ? HIDDEN_TIMEOUT_MS : ROLL_TIMEOUT_MS); }
      function onVisible() { if (document.hidden) return; check(); if (!done) arm(); }
      document.addEventListener('visibilitychange', onVisible);
      function timeout() {
        check();
        if (done) return;
        var msgs = scope.querySelectorAll('.message');
        var newRolls = Array.prototype.filter.call(scope.querySelectorAll('.inlinerollresult'), function (s) { return !before.has(s); }).length;
        var last = msgs.length ? msgs[msgs.length - 1] : null;
        var debug = [
          'tab ' + startHidden + '→' + document.visibilityState,
          'url ' + location.pathname,
          'new messages ' + (msgs.length - msgsBefore),
          'new rolls ' + newRolls,
          'tagged ' + tagged + '/' + pool,
          'roll attrs [' + lastAttrs + ']',
          'tooltip "' + clip(M20.stripTags(lastTitle), 120) + '"',
          'last message "' + clip(last && last.textContent, 100) + '"'
        ].join('; ');
        var why = waitedHidden
          ? 'The roll was sent while the Roll20 tab was in the background, and its result did not show up. Check the Roll20 chat before rolling again: if the roll is there, it went through.'
          : 'The roll was sent but its result did not show up in chat within 25 seconds. Check the Roll20 chat before rolling again.';
        finish(false, new Error(why + ' Debug: ' + debug));
      }
      arm();
      check();
    });
  }

  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function doRoll(request, settings) {
    var built;
    try {
      built = M20.buildRoll(request, settings);
      if (!first(SEL_INPUT) || !first(SEL_SEND)) throw new Error('Could not find the Roll20 chat box.');
    } catch (err) {
      err.delivery = 'not-sent';
      throw err;
    }
    var waiting = waitForRoll(built.meta.pool, built.meta.tag);
    postToChat(built.command);
    return waiting.then(function (raw) {
      var res = M20.evaluate(raw.dice, built.meta);
      var out = Object.assign({ meta: built.meta, dice: raw.dice, roll20Total: raw.roll20Total, text: M20.outcomeText(res, built.meta) }, res);
      if (!settings || settings.postOutcome !== false) {
        return delay(150).then(function () { postToChat(M20.outcomeLine(built.meta, res)); return out; });
      }
      return out;
    });
  }

  // One roll at a time, so each result is matched to the right request.
  var queue = Promise.resolve();
  function enqueue(fn) {
    var next = queue.then(fn, fn);
    queue = next.catch(function () {});
    return next;
  }

  // Rolls started with rollStart and collected with rollResult. The sheet polls, so no message
  // channel has to stay open while a roll waits on a background tab.
  var jobs = {};
  var jobSeq = 0;
  function startJob(request, settings) {
    // Caller-generated attempts make retransmission safe while this game tab lives.
    var attempt = request && request.attemptId;
    if (attempt && !/^[a-zA-Z0-9-]{1,100}$/.test(attempt)) throw new Error('Invalid roll attempt identifier.');
    var id = attempt ? 'attempt-' + attempt : 'r' + Date.now().toString(36) + (++jobSeq);
    if (jobs[id]) {
      if (jobs[id].requestKey !== JSON.stringify(request)) throw new Error('This attempt already belongs to a different roll.');
      return id;
    }
    var job = jobs[id] = { state: 'pending', at: Date.now(), requestKey: JSON.stringify(request) };
    enqueue(function () { return doRoll(request, settings); }).then(
      function (result) { job.state = 'done'; job.result = result; },
      function (err) { job.state = 'error'; job.error = String((err && err.message) || err); job.delivery = err.delivery; }
    );
    // Forget results nobody collected.
    Object.keys(jobs).forEach(function (k) { if (Date.now() - jobs[k].at > 30 * 60 * 1000) delete jobs[k]; });
    return id;
  }

  /* ---------- Table sync ----------
   * The background hands this tab `!corr1 ...` lines (syncPost) and the secrets
   * the Mod stamps on its replies (syncSecrets). Lines are posted through the
   * chat box inside the roll queue, so they never interleave a roll's read-back.
   * The Mod's replies are whispers reading `corr1 <secret> <kind> ...`: every
   * one is hidden, whatever its secret, and only those that arrive once the
   * chat has settled after load and carry a current secret are forwarded as
   * syncIncoming. Replies Roll20 replays on load are hidden only.
   */
  // The Mod takes at most 30 commands per 10 s from a player; stay under it.
  var SYNC_WINDOW_MS = 10000;
  var SYNC_WINDOW_MAX = 25;
  var SECRET_OK = /^[a-z0-9]{1,32}$/;
  var WHISPER_REPLY = /^.*?\((?:From|To) [^)]*\):\s*(corr1 [a-z0-9]{1,32} [a-z]+(?: [A-Za-z0-9._~%\-\/ ]*)?)$/;
  var syncSecrets = [];
  var secretsGiven = false;
  var syncTimes = []; // when the sync lines of the last SYNC_WINDOW_MS were posted
  var syncWaiting = Object.create(null); // key -> request not yet started
  var handled = new WeakSet(); // replies forwarded, or replayed at startup
  var chatScope = null;

  // Posts at once while the window has room; otherwise waits for the oldest
  // line in it to drop out.
  function postSyncLines(lines) {
    var i = 0;
    function next() {
      if (i >= lines.length) return;
      var now = Date.now();
      while (syncTimes.length && syncTimes[0] <= now - SYNC_WINDOW_MS) syncTimes.shift();
      if (syncTimes.length >= SYNC_WINDOW_MAX) return delay(syncTimes[0] + SYNC_WINDOW_MS - now).then(next);
      postToChat(lines[i++]);
      syncTimes.push(Date.now());
      return next();
    }
    return Promise.resolve().then(next);
  }

  // Answers once the lines are posted. While a request for the same key still
  // waits in the queue, a newer one takes its place; the older is answered with
  // the newer's outcome, marked superseded.
  // Only Mod commands: a reply-shaped line (no "!") would show in the game's chat.
  function isCommand(line) {
    return CorrSync.isSafeLine(line) && line.indexOf('!corr1 ') === 0;
  }

  function syncPost(lines, key, answer) {
    if (!Array.isArray(lines) || !lines.length || !lines.every(isCommand)) {
      answer({ ok: false, error: 'Refused to post a table sync line that is not in the safe format.' });
      return;
    }
    key = typeof key === 'string' ? key : '';
    var waiting = key ? syncWaiting[key] : null;
    if (waiting) {
      waiting.superseded.push(waiting.answer);
      waiting.lines = lines.slice();
      waiting.answer = answer;
      return;
    }
    var entry = { lines: lines.slice(), answer: answer, superseded: [] };
    if (key) syncWaiting[key] = entry;
    function settle(r) {
      entry.superseded.forEach(function (a) { a(Object.assign({ superseded: true }, r)); });
      entry.answer(r);
    }
    // Held until the chat has settled, so the Mod's answer can't be taken for
    // a replay; queued only then, so rolls don't wait on the settling.
    chatReadyOrGiveUp().then(function () {
      return enqueue(function () {
        if (key && syncWaiting[key] === entry) delete syncWaiting[key];
        return postSyncLines(entry.lines);
      });
    }).then(
      function () { settle({ ok: true }); },
      function (err) { settle({ ok: false, error: String((err && err.message) || err) }); }
    );
  }

  function setSecrets(list) {
    var next = Array.isArray(list) ? list.filter(function (s) { return typeof s === 'string' && SECRET_OK.test(s); }) : [];
    var changed = next.join(' ') !== syncSecrets.join(' ');
    syncSecrets = next;
    // Replies that arrived before these secrets were known.
    if (changed && chatScope) scanChat(chatScope);
  }

  // The reply text of a Mod whisper ("(From Correspondence): corr1 ..."), or null.
  function replyText(msg) {
    var text = String(msg.textContent || '');
    if (text.length > 2000) return null; // the Mod never sends more than 1200 characters
    var m = WHISPER_REPLY.exec(text.replace(/\s+/g, ' ').trim());
    return m ? m[1] : null;
  }

  // Hides a reply-shaped message. Forwards it only once the chat has settled
  // (see watchChat) and only if it carries a current secret.
  function checkMessage(msg) {
    if (!msg) return;
    var text = replyText(msg);
    if (!text) return;
    if (msg.getAttribute('data-corr') !== '1') {
      msg.style.display = 'none';
      msg.setAttribute('data-corr', '1');
    }
    if (handled.has(msg)) return;
    if (!chatSettled) { handled.add(msg); return; } // a replay from before this page loaded
    var reply = CorrSync.parseReply(text, syncSecrets);
    if (!reply) return;
    handled.add(msg);
    try {
      var sent = api.runtime.sendMessage({ target: 'background', type: 'syncIncoming', reply: reply });
      if (sent && typeof sent.catch === 'function') sent.catch(function () {});
    } catch (e) { /* the extension was reloaded; this page is stale */ }
  }

  function scanChat(scope) {
    Array.prototype.forEach.call(scope.querySelectorAll('.message'), checkMessage);
  }

  // Looks only at what changed: the message around each added or edited node,
  // or the messages inside an added node. Never the whole log.
  function onChatChange(mutations) {
    var seen = new Set();
    var added = false;
    function visit(node) {
      var el = node && node.nodeType === 1 ? node : node && node.parentElement;
      if (!el) return;
      var msg = el.closest('.message');
      if (msg) seen.add(msg);
      else if (node.nodeType === 1) Array.prototype.forEach.call(el.querySelectorAll('.message'), function (m) { seen.add(m); });
    }
    mutations.forEach(function (m) {
      if (m.type === 'characterData') { visit(m.target); return; }
      Array.prototype.forEach.call(m.addedNodes || [], function (n) { added = true; visit(n); });
    });
    if (added && !chatSettled) chatLastAdd = Date.now();
    seen.forEach(checkMessage);
  }

  // Roll20 replays recent chat after the page loads, possibly in a stream after
  // this script starts. Until the log has settled (watched for SETTLE_MIN_MS,
  // and nothing added for SETTLE_QUIET_MS), every reply is treated as a replay:
  // hidden, never forwarded, so a stale ack or resend isn't acted on.
  var SETTLE_MIN_MS = 5000;
  var SETTLE_QUIET_MS = 1500;
  var SETTLE_GIVE_UP_MS = 30000; // no chat log by then: post anyway, and fail if it's still missing
  var chatSettled = false;
  var chatWatchedAt = 0;
  var chatLastAdd = 0;
  var markChatReady;
  var chatReady = new Promise(function (r) { markChatReady = r; });
  function chatReadyOrGiveUp() {
    return chatSettled ? Promise.resolve() : Promise.race([chatReady, delay(SETTLE_GIVE_UP_MS)]);
  }
  function settleCheck() {
    var at = Math.max(chatWatchedAt + SETTLE_MIN_MS, chatLastAdd + SETTLE_QUIET_MS);
    if (Date.now() >= at) { chatSettled = true; markChatReady(); return; }
    setTimeout(settleCheck, at - Date.now());
  }

  function watchChat() {
    // A document that can't look elements up yet (or a test's stand-in) has no chat to watch now.
    if (typeof document.getElementById !== 'function' || typeof document.querySelector !== 'function') {
      if (typeof setTimeout === 'function') setTimeout(watchChat, 1000);
      return;
    }
    var scope = document.getElementById('textchat') || first(SEL_LOG);
    if (!scope) { setTimeout(watchChat, 1000); return; }
    chatScope = scope;
    chatWatchedAt = chatLastAdd = Date.now();
    scanChat(scope);
    new MutationObserver(onChatChange).observe(scope, { childList: true, subtree: true, characterData: true });
    setTimeout(settleCheck, SETTLE_MIN_MS);
    var asked;
    try { asked = api.runtime.sendMessage({ target: 'background', type: 'syncSecretsGet' }); } catch (e) { return; }
    if (!asked || typeof asked.then !== 'function') return;
    asked.then(function (r) {
      if (!secretsGiven && r && r.ok) setSecrets(r.secrets);
    }, function () {});
  }
  watchChat();

  api.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg || msg.target !== 'roll20') return;
    if (msg.type === 'syncSecrets') {
      secretsGiven = true;
      setSecrets(msg.secrets);
      sendResponse({ ok: true });
      return;
    }
    if (msg.type === 'syncPost') {
      syncPost(msg.lines, msg.key, sendResponse);
      return true;
    }
    if (msg.type === 'status') {
      sendResponse({ ok: true, status: status() });
      return;
    }
    if (msg.type === 'rollStart') {
      try { sendResponse({ ok: true, rollId: startJob(msg.request, msg.settings), hidden: document.hidden }); }
      catch (e) { sendResponse({ ok: false, error: e.message }); }
      return;
    }
    if (msg.type === 'rollResult') {
      var job = jobs[msg.request && msg.request.rollId];
      if (!job) { sendResponse({ ok: false, error: 'Roll20 has no record of that roll. The game tab may have been reloaded.' }); return; }
      // Retain terminal results so repeated polling cannot lose an acknowledged roll.
      if (job.state === 'done') sendResponse({ ok: true, state: 'done', result: job.result });
      else if (job.state === 'error') sendResponse({ ok: false, state: 'error', error: job.error, delivery: job.delivery });
      else sendResponse({ ok: true, state: 'pending', hidden: document.hidden });
      return;
    }
    var job;
    if (msg.type === 'roll') {
      job = function () { return doRoll(msg.request, msg.settings); };
    } else if (msg.type === 'emote') {
      job = function () { postToChat(M20.buildEmote(msg.request, msg.settings)); return { posted: true }; };
    } else {
      return;
    }
    enqueue(job).then(
      function (result) { sendResponse({ ok: true, result: result }); },
      function (err) { sendResponse({ ok: false, error: String((err && err.message) || err), delivery: err.delivery }); }
    );
    return true;
  });
})();
