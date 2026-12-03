/*
 * Correspondence: M20 dice logic shared by the Roll20 content script and the
 * Node tests.
 *
 * Pages never send raw chat text. They send a structured request and this
 * file builds the Roll20 command itself, stripping anything Roll20 would treat
 * as markup, macros, attribute references or API commands.
 *
 * Roll types
 *   pool       Attribute + Ability (or any trait pool). 1s cancel successes;
 *              no successes plus a 1 is a botch. Specialty: 10s count twice.
 *              Willpower: +1 success that 1s cannot cancel (so no botch).
 *   magick     Same dice rules as pool, rolled on Arete.
 *   damage     Damage dice. 1s do not cancel and the roll cannot botch.
 *   soak       Soak dice. Same as damage.
 *   initiative One die plus an initiative rating (Dexterity + Wits).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.M20 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_POOL = 30;
  var MAX_TEXT = 80;
  var TYPES = { pool: 1, magick: 1, damage: 1, soak: 1, initiative: 1 };

  function clampInt(v, lo, hi, dflt) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return dflt;
    return Math.min(hi, Math.max(lo, n));
  }

  // Keep letters, digits, spaces and plain punctuation. Drops [ ] { } @ % # &
  // | < > ` * = and friends, which Roll20 uses for inline rolls, templates,
  // attribute refs, macros, queries, links and formatting.
  function cleanText(s, max) {
    s = String(s == null ? '' : s)
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/[^\p{L}\p{N} .,:;'"“”‘’()+\-–—\/×·?!]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      // Never let text start like a chat command (/w, /em) or API call (!foo).
      .replace(/^[\/!\s.,:;\-–—]+/, '');
    var limit = max || MAX_TEXT;
    return s.length > limit ? s.slice(0, limit).trim() : s;
  }

  function normalizeRoll(req) {
    req = req || {};
    var type = TYPES[req.type] ? req.type : 'pool';
    var m = {
      type: type,
      character: cleanText(req.character) || 'Mage',
      label: cleanText(req.label) || 'Roll',
      whisper: !!req.whisper,
      note: cleanText(req.note, 120)
    };
    if (type === 'initiative') {
      m.pool = 1;
      m.rating = clampInt(req.rating, 0, 30, 0);
      m.difficulty = 0;
      m.specialty = false;
      m.willpower = false;
      return m;
    }
    m.pool = clampInt(req.pool, 0, MAX_POOL, 0);
    if (m.pool < 1) throw new Error('The dice pool is empty, so there is nothing to roll.');
    m.difficulty = clampInt(req.difficulty, 2, 10, 6);
    if (type === 'magick' && req.rules === 'mage2') {
      if (req.willpower) throw new Error('Mage 2e Willpower interaction needs a Storyteller ruling.');
      m.rules = 'mage2';
    } else if (type === 'pool' && req.rules === 'manual') m.rules = 'manual';
    var damageLike = type === 'damage' || type === 'soak';
    // Mage 2e magick has no specialty successes; its botch test compares raw hits and ones.
    m.specialty = !damageLike && m.rules !== 'mage2' && !!req.specialty;
    m.willpower = !damageLike && !!req.willpower;
    return m;
  }

  function poolLine(m) {
    if (m.type === 'initiative') return 'rating ' + m.rating + ' + 1 die';
    var bits = [m.pool + (m.pool === 1 ? ' die' : ' dice'), 'diff ' + m.difficulty];
    if (m.type === 'damage' || m.type === 'soak') bits.push('1s do not cancel');
    if (m.specialty) bits.push('specialty: 10s count twice');
    if (m.willpower) bits.push('1 Willpower selected for +1 automatic success');
    return bits.join(' · ');
  }

  // Builds the chat command. Each die is its own [[1d10]] inline roll, so
  // Roll20 rolls every die and shows it as a separate box on the card. A short
  // random tag rides along as an inline label (visible only in the tooltip) so
  // the extension can tell this roll apart from older rolls Roll20 redraws.
  function buildRoll(req, settings) {
    var m = normalizeRoll(req);
    if (req && req.whisper === undefined && settings && settings.whisperDefault) m.whisper = true;
    m.tag = 'm' + Math.random().toString(36).slice(2, 8);
    var parts = [
      '&{template:default}',
      '{{name=' + m.character + '}}',
      '{{Roll=' + m.label + '}}',
      '{{Pool=' + poolLine(m) + '}}'
    ];
    if (m.note) parts.push('{{Note=' + m.note + '}}');
    parts.push('{{Dice=' + new Array(m.pool + 1).join('[[1d10[' + m.tag + ']]] ').trim() + '}}');
    return { command: (m.whisper ? '/w gm ' : '') + parts.join(' '), meta: m };
  }

  // Roll20 puts the breakdown in the inline roll's tooltip, e.g.
  //   Rolling 1d10[m3k2x] = (<span class="basicdiceroll critsuccess">10</span>)
  function stripTags(html) {
    var tags = /<[^>]*>/g;
    // Strip, decode, then strip again: the tooltip can arrive with its markup
    // escaped (&lt;span&gt;) depending on which attribute it was read from.
    return String(html || '')
      .replace(tags, '')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
      .replace(tags, '');
  }

  function parseRollTitle(title) {
    var text = stripTags(title);
    var m = /=\s*\(([^)]*)\)/.exec(text);
    if (!m) return null;
    var dice = m[1].split('+').map(function (s) { return parseInt(s.trim(), 10); });
    if (!dice.length || dice.some(function (d) { return !(d >= 1 && d <= 10); })) return null;
    var formula = /Rolling\s+(\S+)/.exec(text);
    return { dice: dice, formula: formula ? formula[1] : null };
  }

  function evaluate(dice, meta) {
    var type = meta.type || 'pool';
    if (type === 'initiative') {
      var total = dice[0] + (meta.rating || 0);
      return { successes: 0, botch: false, outcome: 'initiative', total: total, hits: 0, tens: 0, ones: 0 };
    }
    var diff = meta.difficulty;
    var hits = 0, tens = 0, ones = 0;
    dice.forEach(function (d) {
      if (d >= diff) hits++;
      if (d === 10) tens++;
      if (d === 1) ones++;
    });
    if (type === 'damage' || type === 'soak') {
      return { successes: hits, botch: false, outcome: hits > 0 ? 'success' : 'failure', hits: hits, tens: tens, ones: ones };
    }
    if (meta.rules === 'manual') return { successes: 0, botch: false, outcome: 'manual', hits: hits, tens: tens, ones: ones };
    var raw = hits + (meta.specialty ? tens : 0);
    var net = Math.max(0, raw - ones);
    var botch = !meta.willpower && (meta.rules === 'mage2' ? ones > hits : hits === 0 && ones > 0);
    var successes = net + (meta.willpower ? 1 : 0);
    var outcome = botch ? 'botch' : successes > 0 ? 'success' : 'failure';
    return { successes: successes, botch: botch, outcome: outcome, hits: hits, tens: tens, ones: ones };
  }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function outcomeText(res, meta) {
    var type = (meta && meta.type) || 'pool';
    if (type === 'initiative') return 'initiative ' + res.total;
    if (meta && meta.rules === 'manual') return 'dice recorded for Storyteller adjudication';
    if (type === 'damage') return res.successes ? plural(res.successes, 'level of damage', 'levels of damage') : 'no damage';
    if (type === 'soak') return res.successes ? 'soaks ' + plural(res.successes, 'level', 'levels') : 'soaks nothing';
    if (res.botch) return 'BOTCH';
    if (res.successes === 0) return 'failure';
    return plural(res.successes, 'success', 'successes');
  }

  function outcomeLine(meta, res) {
    var text = meta.label + ' → ' + outcomeText(res, meta);
    if (meta.whisper) return '/w gm ' + meta.character + ': ' + text;
    return '/em rolls ' + text;
  }

  function buildEmote(req, settings) {
    var text = cleanText(req && req.text, 200);
    if (!text) throw new Error('Nothing to post.');
    var whisper = req && req.whisper !== undefined ? !!req.whisper : !!(settings && settings.whisperDefault);
    return whisper ? '/w gm ' + text : '/em ' + text;
  }

  return {
    MAX_POOL: MAX_POOL,
    TYPES: Object.keys(TYPES),
    cleanText: cleanText,
    normalizeRoll: normalizeRoll,
    buildRoll: buildRoll,
    parseRollTitle: parseRollTitle,
    evaluate: evaluate,
    outcomeText: outcomeText,
    outcomeLine: outcomeLine,
    buildEmote: buildEmote,
    stripTags: stripTags
  };
});
