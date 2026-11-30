/*
 * Service worker: routes requests from the character sheet bridge (and the
 * popup) to the most recently used Roll20 game tab.
 */
'use strict';

// Firefox/Zen expose promise-based `browser`; Chrome/Edge use `chrome`.
const api = globalThis.browser || globalThis.chrome;

const DEFAULTS = { enabled: true, postOutcome: true, whisperDefault: false };
const ROLL20_TABS = ['https://app.roll20.net/editor*'];

async function getSettings() {
  return Object.assign({}, DEFAULTS, await api.storage.sync.get(DEFAULTS));
}

async function findRoll20Tab() {
  const tabs = await api.tabs.query({ url: ROLL20_TABS });
  if (!tabs.length) return null;
  tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return tabs[0];
}

async function status() {
  const settings = await getSettings();
  const tab = await findRoll20Tab();
  if (!tab) return { ok: true, enabled: settings.enabled, connected: false, reason: 'No Roll20 game tab is open.' };
  try {
    const r = await api.tabs.sendMessage(tab.id, { target: 'roll20', type: 'status' });
    const s = (r && r.status) || {};
    return {
      ok: true,
      enabled: settings.enabled,
      connected: !!(s.chat && s.send),
      tabTitle: tab.title,
      reason: s.chat && s.send ? '' : 'Roll20 is open but its chat box has not loaded yet.'
    };
  } catch (e) {
    return { ok: true, enabled: settings.enabled, connected: false, tabTitle: tab.title,
      reason: 'Roll20 is open but was loaded before the extension. Reload the game tab.' };
  }
}

async function relay(type, request) {
  const settings = await getSettings();
  if (!settings.enabled) return { ok: false, error: 'The Roll20 bridge is switched off in the extension popup.' };
  const tab = await findRoll20Tab();
  if (!tab) return { ok: false, error: 'No Roll20 game tab is open (app.roll20.net/editor).' };
  try {
    const resp = await api.tabs.sendMessage(tab.id, { target: 'roll20', type, request, settings });
    return resp || { ok: false, error: 'Roll20 did not answer.' };
  } catch (e) {
    return { ok: false, error: 'Could not reach the Roll20 tab. Reload the game tab and try again.' };
  }
}

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== 'background') return;
  let work;
  if (msg.type === 'status') work = status();
  else if (msg.type === 'roll' || msg.type === 'emote') work = relay(msg.type, msg.request || {});
  else return;
  work.then(sendResponse, (e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
  return true;
});
