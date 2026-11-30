/*
 * Correspondence Mod script, version 1.0.0
 *
 * Lets the Correspondence browser extension sync open M20 character sheets to
 * this game, so the GM can see them on a live Table. Needs a Roll20 Pro game.
 *
 * Install, once per game (the game's creator does this):
 *   1. Open the game, then Game Settings -> Mod (API) Scripts.
 *   2. New Script, name it "Correspondence", paste this whole file.
 *   3. Save Script. The sandbox restarts; no further setup is needed.
 *
 * Players' and GMs' extensions talk to this script with hidden `!corr1` chat
 * commands (Roll20 shows `!` commands to nobody) and it answers with whispers
 * whose text starts with `corr1 <secret> `. Only GMs (checked with playerIsGM)
 * can list, fetch, remove or ask for a resend of stored sheets. Sheets are
 * stored as the compressed blobs they arrive in; this script never unpacks them.
 *
 * Stored in `state.Correspondence`:
 *   { v: 1, chars: { [playerId]: { [charId]: { name, player, st, blob, sheetAt, updated, open } } } }
 * A character whose row came from a `state` line alone has `blob: null`, and a
 * GM `get` for it gets no reply. `updated` changes with every sheet, state and
 * bye; `sheetAt` only when a sheet blob is committed, so a viewer knows when to
 * fetch the sheet again. Rows carry `sheetAt` only once there is a blob.
 */
(function () {
  'use strict';

  var MOD_VERSION = '1.0.0';
  var MAX_LINE = 1200;
  var MAX_CHARS_PER_PLAYER = 8;
  var MAX_PIECES = 64;
  var PIECE = 1000;
  var NAME_MAX = 80;
  var RATE_COUNT = 30;
  var RATE_WINDOW = 10000;
  var SUB_TTL = 75000;
  var SAFE_LINE = /^!corr1 [A-Za-z0-9._~%\-\/ ]+$/;
  var ID_RE = /^[a-z0-9-]{1,64}$/;
  var SECRET_RE = /^[a-z0-9]{1,32}$/;
  var PIECE_RE = /^[A-Za-z0-9_\-]{1,1000}$/;
  var COUNT_RE = /^(\d{1,2})\/(\d{1,2})$/;

  var pending = {};  // "playerId|charId" -> { name, n, pieces }; never persisted
  var subs = {};     // gm playerId -> { secret, until }; in memory only
  var secrets = {};  // playerId -> latest secret that player sent; in memory only
  var rate = {};     // playerId -> timestamps of recent commands

  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function now() { return Date.now(); }

  function store() {
    if (!state.Correspondence || state.Correspondence.v !== 1 || typeof state.Correspondence.chars !== 'object') {
      state.Correspondence = { v: 1, chars: {} };
    }
    return state.Correspondence;
  }

  // Replace lone surrogates with U+FFFD so encodeURIComponent cannot throw.
  function wellFormed(s) {
    s = String(s);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xFC00) === 0xDC00) {
        out += s.charAt(i) + s.charAt(i + 1);
        i++;
      } else {
        out += (c >= 0xD800 && c <= 0xDFFF) ? '\uFFFD' : s.charAt(i);
      }
    }
    return out;
  }

  // Same as the extension's enc(): encodeURIComponent plus ! ' ( ) * escaped.
  function enc(s) {
    return encodeURIComponent(wellFormed(s)).replace(/[!'()*]/g, function (c) {
      return '%' + c.charCodeAt(0).toString(16).toUpperCase();
    });
  }

  function dec(s) {
    try { return decodeURIComponent(s); } catch (e) { return null; }
  }

  function isInt(v, lo, hi) {
    return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= lo && v <= hi;
  }

  function clip(s, n) {
    s = wellFormed(s).slice(0, n);
    var last = s.charCodeAt(s.length - 1);
    return last >= 0xD800 && last <= 0xDBFF ? s.slice(0, -1) : s;
  }

  function parseState(encoded) {
    var text = dec(encoded);
    if (text === null) return null;
    var o;
    try { o = JSON.parse(text); } catch (e) { return null; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    if (!Array.isArray(o.health) || o.health.length !== 7) return null;
    for (var i = 0; i < 7; i++) if (!isInt(o.health[i], 0, 3)) return null;
    if (!isInt(o.wp, 0, 20) || !isInt(o.q, 0, 20) || !isInt(o.px, 0, 20)) return null;
    if (typeof o.name !== 'string' || o.name.length > NAME_MAX) return null;
    return { st: { health: o.health.slice(), wp: o.wp, q: o.q, px: o.px }, name: o.name };
  }

  function displayName(playerId) {
    var p = getObj('player', playerId);
    return p ? String(p.get('_displayname')) : null;
  }

  function whisper(playerId, text) {
    var name = displayName(playerId);
    if (name === null) return;
    name = name.replace(/["\r\n]/g, '');
    if (!name) return;
    sendChat('Correspondence', '/w "' + name + '" ' + text, null, { noarchive: true });
  }

  // Player-bound replies go by display name (names can be faked, so nothing
  // but ack, resend and denied is ever sent this way).
  function reply(playerId, secret, rest) {
    whisper(playerId, 'corr1 ' + secret + ' ' + rest);
  }

  // GM-bound replies go to /w gm, which only GMs receive; a player cannot
  // intercept them by choosing a look-alike display name.
  function replyGm(secret, rest) {
    sendChat('Correspondence', '/w gm corr1 ' + secret + ' ' + rest, null, { noarchive: true });
  }

  function liveSubs() {
    var t = now();
    var out = [];
    Object.keys(subs).forEach(function (id) {
      if (subs[id].until > t) out.push(id);
      else delete subs[id];
    });
    return out;
  }

  // A row line must stay within MAX_LINE once 'corr1 <secret> ' is prepended,
  // or the extension drops it. Shorten the player name, then the name, to fit.
  function rowText(playerId, charId, rec) {
    var name = rec.name;
    var player = clip(rec.player, NAME_MAX);
    for (;;) {
      var row = { name: name, player: player, st: rec.st, updated: rec.updated, open: rec.open };
      if (rec.blob) row.sheetAt = typeof rec.sheetAt === 'number' ? rec.sheetAt : rec.updated;
      var json = JSON.stringify(row);
      var text = 'row ' + enc(playerId) + ' ' + charId + ' ' + enc(json);
      if (text.length + 6 + 32 + 1 <= MAX_LINE || (!player && !name)) return text;
      if (player) player = clip(player, Math.max(0, player.length - 5));
      else name = clip(name, Math.max(0, name.length - 5));
    }
  }

  function pushRow(playerId, charId, rec) {
    var text = rowText(playerId, charId, rec);
    liveSubs().forEach(function (gm) { replyGm(subs[gm].secret, text); });
  }

  function limited(playerId) {
    var t = now();
    var list = (rate[playerId] || []).filter(function (ts) { return t - ts < RATE_WINDOW; });
    rate[playerId] = list;
    if (list.length >= RATE_COUNT) return true;
    list.push(t);
    return false;
  }

  function playerChars(playerId) {
    var s = store();
    return own(s.chars, playerId) ? s.chars[playerId] : null;
  }

  // May this player hold (or start) a record for charId? At most 8 per player.
  function mayHold(playerId, charId) {
    var seen = {};
    var chars = playerChars(playerId);
    if (chars) Object.keys(chars).forEach(function (id) { seen[id] = true; });
    var prefix = playerId + '|';
    Object.keys(pending).forEach(function (k) {
      if (k.indexOf(prefix) === 0) seen[k.slice(prefix.length)] = true;
    });
    return own(seen, charId) || Object.keys(seen).length < MAX_CHARS_PER_PLAYER;
  }

  function record(playerId, charId, create) {
    var s = store();
    if (!own(s.chars, playerId)) {
      if (!create) return null;
      s.chars[playerId] = {};
    }
    var chars = s.chars[playerId];
    if (!own(chars, charId)) {
      if (!create) return null;
      chars[charId] = { name: '', player: '', st: null, blob: null, updated: 0, open: true };
    }
    return chars[charId];
  }

  function handlePlayer(playerId, t) {
    // t: !corr1 p <secret> <kind> <charId> ...
    var secret = t[2];
    var kind = t[3];
    var charId = t[4];
    if (!SECRET_RE.test(secret) || !ID_RE.test(charId || '')) return;
    secrets[playerId] = secret;
    var key = playerId + '|' + charId;
    var player = displayName(playerId);
    var rec;

    if (kind === 'meta') {
      if (t.length !== 6) return;
      var name = dec(t[5]);
      if (name === null || !mayHold(playerId, charId)) return;
      pending[key] = { name: clip(name, NAME_MAX), n: 0, pieces: {} };
    } else if (kind === 'sheet') {
      if (t.length !== 7 || !own(pending, key)) return;
      var m = COUNT_RE.exec(t[5]);
      if (!m || !PIECE_RE.test(t[6])) return;
      var i = Number(m[1]), n = Number(m[2]);
      if (i < 1 || n < 1 || n > MAX_PIECES || i > n) return;
      var up = pending[key];
      if (up.n && up.n !== n) { delete pending[key]; return; }
      up.n = n;
      up.pieces[i] = t[6];
      if (Object.keys(up.pieces).length < n) return;
      var blob = '';
      for (var k = 1; k <= n; k++) blob += up.pieces[k];
      delete pending[key];
      if (!mayHold(playerId, charId)) return;
      rec = record(playerId, charId, true);
      rec.name = up.name;
      rec.player = player;
      rec.blob = blob;
      rec.updated = now();
      rec.sheetAt = rec.updated;
      rec.open = true;
      reply(playerId, secret, 'ack ' + charId);
      pushRow(playerId, charId, rec);
    } else if (kind === 'state') {
      if (t.length !== 6) return;
      var parsed = parseState(t[5]);
      if (!parsed || !mayHold(playerId, charId)) return;
      rec = record(playerId, charId, true);
      rec.name = parsed.name;
      rec.player = player;
      rec.st = parsed.st;
      rec.updated = now();
      rec.open = true;
      pushRow(playerId, charId, rec);
    } else if (kind === 'bye') {
      if (t.length !== 5) return;
      rec = record(playerId, charId, false);
      if (!rec) return;
      rec.open = false;
      rec.updated = now();
      pushRow(playerId, charId, rec);
    }
  }

  function sendTable(gm, secret) {
    replyGm(secret, 'hi ' + MOD_VERSION);
    var s = store();
    Object.keys(s.chars).forEach(function (pid) {
      Object.keys(s.chars[pid]).forEach(function (cid) {
        replyGm(secret, rowText(pid, cid, s.chars[pid][cid]));
      });
    });
  }

  function handleGm(playerId, t) {
    // t: !corr1 gm <secret> <verb> [<encPlayerId> <charId>]
    var secret = t[2];
    var verb = t[3];
    if (!SECRET_RE.test(secret) || !verb) return;
    if (!playerIsGM(playerId)) {
      if (verb === 'list' && t.length === 4) reply(playerId, secret, 'denied');
      return;
    }
    if (verb === 'list' || verb === 'keep') {
      if (t.length !== 4) return;
      var wasLive = own(subs, playerId) && subs[playerId].until > now();
      subs[playerId] = { secret: secret, until: now() + SUB_TTL };
      if (verb === 'list' || !wasLive) sendTable(playerId, secret);
    } else if (verb === 'bye') {
      if (t.length === 4) delete subs[playerId];
    } else if (verb === 'get' || verb === 'resend' || verb === 'remove') {
      if (t.length !== 6) return;
      var target = dec(t[4]);
      var charId = t[5];
      if (target === null || !ID_RE.test(charId)) return;
      var chars = playerChars(target);
      if (!chars || !own(chars, charId)) return;
      var rec = chars[charId];
      if (verb === 'get') {
        if (!rec.blob) return;
        var n = Math.ceil(rec.blob.length / PIECE);
        for (var i = 0; i < n; i++) {
          replyGm(secret, 'sheet ' + enc(target) + ' ' + charId + ' ' + (i + 1) + '/' + n + ' ' +
            rec.blob.slice(i * PIECE, (i + 1) * PIECE));
        }
      } else if (verb === 'resend') {
        if (own(secrets, target)) reply(target, secrets[target], 'resend ' + charId);
      } else {
        delete chars[charId];
        if (!Object.keys(chars).length) delete store().chars[target];
        delete pending[target + '|' + charId];
        var gone = 'gone ' + enc(target) + ' ' + charId;
        liveSubs().forEach(function (gm) { replyGm(subs[gm].secret, gone); });
      }
    }
  }

  function handleMessage(msg) {
    if (!msg || msg.type !== 'api' || typeof msg.content !== 'string') return;
    if (msg.content.indexOf('!corr1 ') !== 0) return;
    var playerId = msg.playerid;
    if (typeof playerId !== 'string' || displayName(playerId) === null) return;
    if (msg.content.length > MAX_LINE || !SAFE_LINE.test(msg.content)) return;
    if (limited(playerId)) return;
    var t = msg.content.split(' ');
    if (t.length < 4) return;
    if (t[1] === 'p') handlePlayer(playerId, t);
    else if (t[1] === 'gm') handleGm(playerId, t);
  }

  on('ready', function () {
    store();
    log('Correspondence Mod ' + MOD_VERSION + ' ready');
  });
  on('chat:message', handleMessage);
})();
