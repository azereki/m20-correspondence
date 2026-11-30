/*
 * Service worker: routes requests from the character sheet bridge (and the
 * popup) to the most recently used Roll20 game tab.
 */
'use strict';

// Firefox/Zen expose promise-based `browser`; Chrome/Edge use `chrome`.
const api = globalThis.browser || globalThis.chrome;

const DEFAULTS = { enabled: true, postOutcome: true, whisperDefault: false };
const ROLL20_TABS = ['https://app.roll20.net/editor*'];

// The latest release, from the GitHub Pages site; looked up at most every 6 hours.
const VERSION_URL = 'https://azereki.github.io/m20-correspondence/version.json';
const UPDATE_URL = 'https://azereki.github.io/m20-correspondence/#update';
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function versionInfo() {
  const installed = api.runtime.getManifest().version;
  let { latestVersion, latestCheckedAt } = await api.storage.local.get({ latestVersion: '', latestCheckedAt: 0 });
  if (Date.now() - latestCheckedAt > 6 * 60 * 60 * 1000) {
    try {
      const r = await fetch(VERSION_URL, { cache: 'no-cache' });
      const j = await r.json();
      if (j && /^\d+\.\d+\.\d+$/.test(j.version)) latestVersion = j.version;
      latestCheckedAt = Date.now();
      await api.storage.local.set({ latestVersion, latestCheckedAt });
    } catch (e) { /* offline or blocked: try again next time */ }
  }
  return { version: installed, latest: latestVersion || '', updateAvailable: !!latestVersion && newer(latestVersion, installed), updateUrl: UPDATE_URL };
}

async function getSettings() {
  return Object.assign({}, DEFAULTS, await api.storage.sync.get(DEFAULTS));
}

// With several game tabs open (an old tab Roll20 may have disconnected, a second window), prefer one
// whose page is visible, then the most recently used.
async function findRoll20Tab() {
  const tabs = await api.tabs.query({ url: ROLL20_TABS });
  if (!tabs.length) return null;
  tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  if (tabs.length === 1) return tabs[0];
  const ask = (t) => Promise.race([
    api.tabs.sendMessage(t.id, { target: 'roll20', type: 'status' }).then((r) => (r && r.status) || null, () => null),
    new Promise((res) => setTimeout(() => res(null), 1500))
  ]);
  const states = await Promise.all(tabs.map(ask));
  const live = tabs.map((t, i) => ({ t, s: states[i] })).filter((x) => x.s && x.s.chat && x.s.send);
  const pick = live.find((x) => !x.s.hidden) || live[0];
  const tab = pick ? pick.t : tabs[0];
  tab.roll20Tabs = tabs.length;
  return tab;
}

async function status() {
  const [base, v] = await Promise.all([roll20Status(), versionInfo()]);
  return Object.assign(base, v);
}

async function roll20Status() {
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
      hidden: !!s.hidden,
      roll20Tabs: tab.roll20Tabs || 1,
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
  if (!settings.enabled) return { ok: false, delivery: type === 'rollResult' ? undefined : 'not-sent', error: 'The Roll20 bridge is switched off in the extension popup.' };
  // A result is collected from the tab that started the roll.
  let tab = null;
  if (type === 'rollResult') {
    const id = Number(request.tab);
    tab = Number.isInteger(id) ? await api.tabs.get(id).catch(() => null) : null;
    if (tab && !/^https:\/\/app\.roll20\.net\/editor/.test(tab.url || '')) tab = null;
    if (!tab) return { ok: false, error: 'The Roll20 tab that made this roll was closed.' };
  } else tab = await findRoll20Tab();
  if (!tab) return { ok: false, delivery: 'not-sent', error: 'No Roll20 game tab is open (app.roll20.net/editor).' };
  try {
    const resp = await api.tabs.sendMessage(tab.id, { target: 'roll20', type, request, settings });
    if (resp && type === 'rollStart' && resp.ok) resp.tab = tab.id;
    return resp || { ok: false, error: 'Roll20 did not answer.' };
  } catch (e) {
    return { ok: false, error: 'Could not reach the Roll20 tab. Reload the game tab and try again.' };
  }
}

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== 'background') return;
  let work;
  if (msg.type === 'status') work = status();
  else if (msg.type === 'roll' || msg.type === 'emote' || msg.type === 'rollStart' || msg.type === 'rollResult') work = relay(msg.type, msg.request || {});
  else return;
  work.then(sendResponse, (e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
  return true;
});
