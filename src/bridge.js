/*
 * Runs on the Correspondence sheet app (azereki.github.io/m20-correspondence). A sheet page
 * talks to it with window.postMessage; this script forwards the request to the
 * extension and posts the answer back to the page.
 *
 *   page -> { source: 'correspondence:sheet', id, type: 'hello'|'status'|'roll'|'rollStart'|'rollResult'|'emote'
 *             |'syncSheet'|'syncState'|'syncBye'|'syncStatus' (table sync, open sheets)
 *             |'tableOpen'|'tableKeep'|'tablePoll'|'tableGet'|'tableResend'|'tableRemove'|'tableClose' (the GM's Table), request }
 *   ext  -> { source: 'correspondence:ext',   id, type: 'hello'|'response', ok, result, error, ... }
 */
(function () {
  'use strict';
  if (window.__correspondenceBridge) return;
  window.__correspondenceBridge = true;

  var IN = 'correspondence:sheet';
  var OUT = 'correspondence:ext';
  var ALLOWED = {
    status: 1, roll: 1, emote: 1, rollStart: 1, rollResult: 1,
    syncSheet: 1, syncState: 1, syncBye: 1, syncStatus: 1,
    tableOpen: 1, tableKeep: 1, tablePoll: 1, tableGet: 1, tableResend: 1, tableRemove: 1, tableClose: 1
  };
  var api = globalThis.browser || globalThis.chrome;
  var version = api.runtime.getManifest().version;

  function post(msg) {
    msg.source = OUT;
    window.postMessage(msg, '*');
  }

  window.addEventListener('message', function (ev) {
    if (ev.source !== window) return;
    var d = ev.data;
    if (!d || d.source !== IN || typeof d.type !== 'string') return;
    if (d.type === 'hello') {
      post({ type: 'hello', id: d.id || null, version: version, features: ['sync', 'mage2'] });
      return;
    }
    if (!ALLOWED[d.type]) return;
    var id = d.id;
    // Promise form works in both Chrome MV3 and Firefox.
    var sent;
    try {
      sent = api.runtime.sendMessage({ target: 'background', type: d.type, request: d.request || {} });
    } catch (e) {
      post({ type: 'response', id: id, ok: false, error: 'The extension was reloaded. Refresh this page.' });
      return;
    }
    Promise.resolve(sent).then(function (resp) {
      post(Object.assign({ type: 'response', id: id }, resp || { ok: false, error: 'No answer from the extension.' }));
    }, function (err) {
      post({ type: 'response', id: id, ok: false, error: String((err && err.message) || err) });
    });
  });

  post({ type: 'hello', id: null, version: version, features: ['sync', 'mage2'] });
})();
