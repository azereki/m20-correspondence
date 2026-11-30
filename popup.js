'use strict';
const api = globalThis.browser || globalThis.chrome;
const DEFAULTS = { enabled: true, postOutcome: true, whisperDefault: false };
const $ = (id) => document.getElementById(id);

function send(type, request) {
  return api.runtime.sendMessage({ target: 'background', type, request });
}

async function refresh() {
  const box = $('status');
  try {
    const s = await send('status');
    box.className = 'status ' + (s.connected && s.enabled ? 'ok' : 'warn');
    $('statusText').textContent = !s.enabled ? 'Bridge is off' : s.connected ? 'Connected to Roll20' : 'Not connected';
    $('statusSub').textContent = s.connected ? (s.tabTitle || '') : (s.reason || '');
    $('ver').textContent = 'Version ' + (s.version || api.runtime.getManifest().version) + (s.latest && !s.updateAvailable ? ' · up to date' : '');
    const u = $('update'); u.hidden = !s.updateAvailable;
    if (s.updateAvailable) {
      u.textContent = 'Version ' + s.latest + ' is out. ';
      const a = document.createElement('a'); a.href = s.updateUrl; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'How to update'; u.appendChild(a);
    }
  } catch (e) {
    box.className = 'status warn';
    $('statusText').textContent = 'Not connected';
    $('statusSub').textContent = String(e.message || e);
  }
}

async function init() {
  const settings = await api.storage.sync.get(DEFAULTS);
  for (const key of Object.keys(DEFAULTS)) {
    $(key).checked = !!settings[key];
    $(key).addEventListener('change', async () => {
      await api.storage.sync.set({ [key]: $(key).checked });
      refresh();
    });
  }
  $('test').addEventListener('click', async () => {
    $('msg').textContent = 'Sending…';
    const r = await send('emote', { text: 'is connected through Correspondence.', whisper: false });
    $('msg').textContent = r && r.ok ? 'Posted. Check the Roll20 chat.' : (r && r.error) || 'Failed.';
  });
  refresh();
}

init();
