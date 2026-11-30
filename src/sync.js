/*
 * Correspondence: table sync protocol, shared by the extension, the sheet app
 * and the Node tests. The Roll20 Mod (mod/correspondence.js) is a separate
 * self-contained file and shares fixtures with this module's tests instead.
 *
 * Open sheets send their character to the Mod as `!corr1 ...` chat commands;
 * the Mod answers with whispers whose text starts with `corr1 <secret> `.
 * Every line, in both directions, may contain only [A-Za-z0-9._~%\-\/ ] after
 * the prefix (isSafeLine), so no page text reaches Roll20 as markup.
 *
 * Sheets travel as JSON -> deflate-raw -> base64url without padding, cut into
 * pieces. Free text and small JSON are encodeURIComponent'd, with the
 * characters it keeps but the safe alphabet lacks (! ' ( ) *) escaped as well.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CorrSync = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = 'corr1';
  var PIECE = 1000;
  var MAX_PIECES = 64;
  var MAX_BLOB = 64000;
  var MAX_LINE = 1200;
  var MAX_INFLATED = 2000000;
  var SAFE_LINE = /^!?corr1 [A-Za-z0-9._~%\-\/ ]+$/;
  var ID_RE = /^[a-z0-9-]{1,64}$/;
  var SECRET_RE = /^[a-z0-9]{1,32}$/;
  var BLOB_RE = /^[A-Za-z0-9_\-]*$/;
  var PIECE_RE = /^[A-Za-z0-9_\-]{1,1000}$/;
  var STRING_MAX = 20000;
  var ARRAY_MAX = 2000; // entries per list or object; MAX_BLOB is the real bound
  var NAME_MAX = 80;
  var MAX_DEPTH = 12;
  var SHEET_KEYS = ['id', 'name', 'subtitle', 'fields', 'attributes', 'abilities', 'otherTraits',
    'specialties', 'spheres', 'affinity', 'arete', 'willpower', 'quintessence', 'paradox',
    'backgrounds', 'resonance', 'resonanceNote', 'merits', 'flaws', 'freebieNote', 'pools',
    'focus', 'rotes', 'wonders', 'combat', 'story', 'experience', 'xpCosts', 'theme',
    'portrait', 'token', 'tips', 'updated'];

  function isSafeLine(line) {
    return typeof line === 'string' && line.length <= MAX_LINE && SAFE_LINE.test(line);
  }

  function newSecret() {
    var alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = '';
    var buf = new Uint8Array(32);
    while (out.length < 16) {
      globalThis.crypto.getRandomValues(buf);
      for (var i = 0; i < buf.length && out.length < 16; i++) {
        if (buf[i] < 252) out += alphabet.charAt(buf[i] % 36); // 252 = 7 * 36, no modulo bias
      }
    }
    return out;
  }

  // Replace lone surrogates with U+FFFD, so encodeURIComponent cannot throw.
  function wellFormed(s) {
    s = String(s);
    if (typeof s.toWellFormed === 'function') return s.toWellFormed();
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

  // Well-formed and at most NAME_MAX units, never splitting a surrogate pair.
  function clipName(s) {
    s = wellFormed(s).slice(0, NAME_MAX);
    var last = s.charCodeAt(s.length - 1);
    return last >= 0xD800 && last <= 0xDBFF ? s.slice(0, -1) : s;
  }

  // encodeURIComponent, plus the characters it keeps that the safe alphabet lacks.
  function enc(s) {
    return encodeURIComponent(wellFormed(s)).replace(/[!'()*]/g, function (c) {
      return '%' + c.charCodeAt(0).toString(16).toUpperCase();
    });
  }

  function dec(s) {
    try { return decodeURIComponent(s); } catch (e) { return null; }
  }

  // The copy a sheet syncs as: the character file's own keys only (no `$schema` or
  // custom fields), without images, and with the name clipped to NAME_MAX.
  function syncCopy(char) {
    var src = JSON.parse(JSON.stringify(char));
    var copy = {};
    SHEET_KEYS.forEach(function (k) {
      if (k !== 'portrait' && k !== 'token' && Object.prototype.hasOwnProperty.call(src, k)) copy[k] = src[k];
    });
    if (typeof copy.name === 'string') copy.name = clipName(copy.name);
    return copy;
  }

  function toBase64Url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i += 8192) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(s) {
    var b64 = s.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function readAll(stream, limit) {
    var reader = stream.getReader();
    var chunks = [];
    var total = 0;
    for (;;) {
      var r = await reader.read();
      if (r.done) break;
      total += r.value.length;
      if (limit && total > limit) {
        await reader.cancel();
        throw new Error('sheet too large');
      }
      chunks.push(r.value);
    }
    var out = new Uint8Array(total);
    var at = 0;
    chunks.forEach(function (c) { out.set(c, at); at += c.length; });
    return out;
  }

  async function packSheet(char) {
    var bytes = new TextEncoder().encode(JSON.stringify(char));
    var stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return toBase64Url(await readAll(stream, 0));
  }

  async function unpackSheet(blob) {
    if (typeof blob !== 'string' || blob.length === 0 || blob.length > MAX_BLOB || !BLOB_RE.test(blob)) {
      throw new Error('bad sheet blob');
    }
    var bytes = fromBase64Url(blob);
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    var text = new TextDecoder('utf-8', { fatal: true }).decode(await readAll(stream, MAX_INFLATED));
    var obj = JSON.parse(text);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('bad sheet');
    return obj;
  }

  function split(blob) {
    var n = Math.ceil(blob.length / PIECE);
    if (n > MAX_PIECES) throw new Error('sheet too large to sync');
    var pieces = [];
    for (var i = 0; i < n; i++) pieces.push(blob.slice(i * PIECE, (i + 1) * PIECE));
    return pieces;
  }

  function isInt(v, lo, hi) {
    return typeof v === 'number' && isFinite(v) && Math.floor(v) === v && v >= lo && v <= hi;
  }

  function encState(st) {
    return enc(JSON.stringify({
      health: st.health, wp: st.wp, q: st.q, px: st.px, name: clipName(st.name)
    }));
  }

  function decState(s) {
    var text = dec(s);
    if (text === null) return null;
    var o;
    try { o = JSON.parse(text); } catch (e) { return null; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    if (!Array.isArray(o.health) || o.health.length !== 7) return null;
    for (var i = 0; i < 7; i++) if (!isInt(o.health[i], 0, 3)) return null;
    if (!isInt(o.wp, 0, 20) || !isInt(o.q, 0, 20) || !isInt(o.px, 0, 20)) return null;
    if (typeof o.name !== 'string' || o.name.length > NAME_MAX) return null;
    return { health: o.health.slice(), wp: o.wp, q: o.q, px: o.px, name: o.name };
  }

  function need(re, v, what) {
    if (typeof v !== 'string' || !re.test(v)) throw new Error('bad ' + what);
    return v;
  }

  var playerLines = {
    sheet: function (secret, charId, name, pieces) {
      need(SECRET_RE, secret, 'secret');
      need(ID_RE, charId, 'character id');
      // An empty name would leave the meta line one token short, so the id stands in.
      var lines = ['!corr1 p ' + secret + ' meta ' + charId + ' ' + enc(clipName(name || '') || charId)];
      pieces.forEach(function (piece, i) {
        lines.push('!corr1 p ' + secret + ' sheet ' + charId + ' ' + (i + 1) + '/' + pieces.length + ' ' + piece);
      });
      return lines;
    },
    state: function (secret, charId, st) {
      need(SECRET_RE, secret, 'secret');
      need(ID_RE, charId, 'character id');
      return '!corr1 p ' + secret + ' state ' + charId + ' ' + encState(st);
    },
    bye: function (secret, charId) {
      need(SECRET_RE, secret, 'secret');
      need(ID_RE, charId, 'character id');
      return '!corr1 p ' + secret + ' bye ' + charId;
    }
  };

  var GM_VERBS = { list: 0, keep: 0, bye: 0, get: 1, resend: 1, remove: 1 };

  function gmLine(secret, verb, playerId, charId) {
    need(SECRET_RE, secret, 'secret');
    if (!Object.prototype.hasOwnProperty.call(GM_VERBS, verb)) throw new Error('bad verb');
    var line = '!corr1 gm ' + secret + ' ' + verb;
    if (GM_VERBS[verb]) {
      if (typeof playerId !== 'string' || !playerId) throw new Error('bad player id');
      line += ' ' + enc(playerId) + ' ' + need(ID_RE, charId, 'character id');
    }
    return line;
  }

  function parseReply(text, secrets) {
    if (typeof text !== 'string') return null;
    text = text.replace(/^\(From .*?\): /, '').trim();
    if (!isSafeLine(text)) return null;
    var t = text.split(' ');
    if (t[0] !== VERSION || t.length < 3) return null;
    var secret = t[1];
    if (!Array.isArray(secrets) || secrets.indexOf(secret) < 0) return null;
    var kind = t[2];
    var out = { secret: secret, kind: kind };
    var playerId;
    switch (kind) {
      case 'hi':
        if (t.length !== 4) return null;
        out.version = t[3];
        return out;
      case 'denied':
        return t.length === 3 ? out : null;
      case 'ack':
      case 'resend':
        if (t.length !== 4 || !ID_RE.test(t[3])) return null;
        out.charId = t[3];
        return out;
      case 'gone':
        if (t.length !== 5 || !ID_RE.test(t[4]) || (playerId = dec(t[3])) === null) return null;
        out.playerId = playerId;
        out.charId = t[4];
        return out;
      case 'row':
        if (t.length !== 6 || !ID_RE.test(t[4]) || (playerId = dec(t[3])) === null) return null;
        out.playerId = playerId;
        out.charId = t[4];
        out.row = null;
        try {
          var parsed = JSON.parse(dec(t[5]));
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) out.row = parsed;
        } catch (e) { /* row stays null */ }
        return out;
      case 'sheet':
        if (t.length !== 7 || !ID_RE.test(t[4]) || (playerId = dec(t[3])) === null) return null;
        var m = /^(\d{1,2})\/(\d{1,2})$/.exec(t[5]);
        if (!m || !PIECE_RE.test(t[6])) return null;
        var i = Number(m[1]), n = Number(m[2]);
        if (i < 1 || n > MAX_PIECES || i > n) return null;
        out.playerId = playerId;
        out.charId = t[4];
        out.i = i;
        out.n = n;
        out.piece = t[6];
        return out;
      default:
        return null;
    }
  }

  function checkValue(v, depth) {
    if (v === null || typeof v === 'number' || typeof v === 'boolean') return true;
    if (typeof v === 'string') return v.length <= STRING_MAX;
    if (depth >= MAX_DEPTH || typeof v !== 'object') return false;
    if (Array.isArray(v)) {
      if (v.length > ARRAY_MAX) return false;
      return v.every(function (x) { return checkValue(x, depth + 1); });
    }
    var keys = Object.keys(v);
    if (keys.length > ARRAY_MAX) return false;
    return keys.every(function (k) {
      return k.length <= 200 && k !== '__proto__' && checkValue(v[k], depth + 1);
    });
  }

  function validateSheet(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    if (typeof obj.id !== 'string' || !ID_RE.test(obj.id)) return false;
    if (typeof obj.name !== 'string' || obj.name.length > NAME_MAX) return false;
    if (!Object.keys(obj).every(function (k) { return SHEET_KEYS.indexOf(k) >= 0; })) return false;
    return checkValue(obj, 0);
  }

  return {
    VERSION: VERSION,
    PIECE: PIECE,
    MAX_PIECES: MAX_PIECES,
    MAX_BLOB: MAX_BLOB,
    isSafeLine: isSafeLine,
    newSecret: newSecret,
    syncCopy: syncCopy,
    packSheet: packSheet,
    unpackSheet: unpackSheet,
    split: split,
    encState: encState,
    decState: decState,
    playerLines: playerLines,
    gmLine: gmLine,
    parseReply: parseReply,
    validateSheet: validateSheet
  };
});
