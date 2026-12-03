// End-to-end test of Table sync: two Chrome instances, each with the extension, in one mock Roll20 game
// that runs the real Correspondence Mod (see server.js). A player (p1) opens sheets in the sheet app; a GM
// (g1) watches them on the Table and views them; a second GM (g2) arrives late.
// Run: node scripts/make-site.mjs && node tests/e2e/server.js & node tests/e2e/sync.js
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const https = require('https');
const path = require('path');
const EXT = path.resolve(__dirname, '../..');
const BASE = 'https://azereki.github.io/m20-correspondence/sheets/';
const GAME = 'https://app.roll20.net/editor/';
const NASTY = '<img src=x onerror=alert(1)>';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => { results.push((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  ' + extra : '')); };
const errors = [];

// Starts the mock game's Mod again with nothing stored.
function resetMod() {
  return new Promise((resolve, reject) => {
    const req = https.request({ host: '127.0.0.1', port: 8443, path: '/reset', method: 'POST', headers: { host: 'app.roll20.net' }, rejectUnauthorized: false }, (res) => { res.resume(); res.on('end', resolve); });
    req.on('error', reject); req.end();
  });
}

async function launch() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    headless: 'new',
    args: [
      '--no-sandbox', '--no-proxy-server', '--ignore-certificate-errors',
      '--host-resolver-rules=MAP app.roll20.net 127.0.0.1:8443, MAP azereki.github.io 127.0.0.1:8443',
      `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`
    ]
  });
  // Any alert() means synced text ran as markup.
  const watch = (p) => { p.on('dialog', (d) => { errors.push('dialog: ' + d.message()); d.dismiss().catch(() => {}); }); p.on('pageerror', (e) => errors.push(e.message)); };
  browser.on('targetcreated', async (t) => { const p = await t.page().catch(() => null); if (p) watch(p); });
  await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 10000 });
  return browser;
}

// Opens the game as a player and waits for the extension to let the chat settle.
async function join(browser, query) {
  const r20 = await browser.newPage();
  await r20.goto(GAME + '?' + query, { waitUntil: 'load' });
  await sleep(6500);
  return r20;
}

async function until(fn, ms, every) {
  const t0 = Date.now(); let v;
  while (Date.now() - t0 < ms) { v = await fn().catch(() => undefined); if (v) return v; await sleep(every || 200); }
  return v;
}
const rowSel = (key) => '.char[data-key="' + key + '"]';
const rowInfo = (page, key) => page.evaluate((sel) => {
  const r = document.querySelector(sel); if (!r) return null;
  return { name: r.querySelector('h3').textContent, who: r.querySelector('.who').textContent, meta: r.querySelector('.meta').textContent, health: Array.from(r.querySelectorAll('.health i')).map((i) => i.className) };
}, rowSel(key));

// Mod lines a Roll20 page shows: rendered messages that mention corr1 and aren't hidden.
const corrShown = (page) => page.evaluate(() => {
  const all = Array.from(document.querySelectorAll('#textchat .message'));
  return { whispers: all.filter((m) => /corr1/.test(m.textContent)).length, visible: all.filter((m) => /corr1/.test(m.textContent) && m.offsetParent !== null).length };
});

(async () => {
  const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '../../sheet/characters/sample.json'), 'utf8'));
  let gm = null, player = null, late = null;
  try {
    await resetMod();

    // The GM opens the game and the Table first.
    gm = await launch();
    const gmGame = await join(gm, 'player=g1&gm=1&name=Gina');
    const table = await gm.newPage();
    await table.setViewport({ width: 1100, height: 1000 });
    await table.goto(BASE + 'table.html', { waitUntil: 'load' });
    await until(() => table.$eval('#state', (e) => /No synced characters yet/.test(e.textContent)), 20000);

    // The player opens the game, then a sheet in the sheet app.
    player = await launch();
    const pGame = await join(player, 'player=p1&gm=0&name=Pat');
    const sheet = await player.newPage();
    await sheet.setViewport({ width: 1100, height: 1000 });
    await sheet.goto(BASE, { waitUntil: 'load' });
    const nasty = Object.assign({}, sample, { id: 'nasty-name', name: NASTY });
    await sheet.evaluate((a, b) => { localStorage.setItem('correspondence:char:' + a.id, JSON.stringify(a)); localStorage.setItem('correspondence:char:' + b.id, JSON.stringify(b)); }, sample, nasty);
    await sheet.goto(BASE + 'sheet.html?id=sample-ada-wren#traits', { waitUntil: 'load' });
    const pill = await until(async () => { const t = await sheet.$eval('#linkText', (e) => e.textContent); return /Synced to GM/.test(t) ? t : ''; }, 60000, 400);
    check('player sheet says Synced to GM', pill === 'Connected to Roll20 · Synced to GM', pill || await sheet.$eval('#linkText', (e) => e.textContent));

    const ADA = 'p1.sample-ada-wren';
    const listed = await until(() => rowInfo(table, ADA), 10000);
    check('GM table lists the player\'s character', !!listed && listed.name === 'Ada Wren' && listed.who === 'Pat' && /sheet open/.test(listed.meta), JSON.stringify(listed));

    // Damage on the player's sheet reaches the Table.
    await table.bringToFront();
    let t0 = Date.now();
    await sheet.$eval('[data-h="0"]', (e) => e.click());
    const hurt = await until(async () => { const r = await rowInfo(table, ADA); return r && r.health[0] === 'm1' ? Date.now() - t0 : 0; }, 10000, 100);
    check('damage on player sheet shows on GM table within 3 s', !!hurt && hurt <= 3000, hurt ? hurt + ' ms' : 'never');

    // The GM views the full sheet; an edit on the player's sheet shows there.
    await table.click(rowSel(ADA) + ' [data-act="view"]');
    const viewTarget = await gm.waitForTarget((t) => t.url().includes('sheet.html?view=' + ADA), { timeout: 30000 });
    const view = await viewTarget.page();
    await until(() => view.$eval('#viewBar', (e) => /^Viewing Ada Wren \(Pat\)/.test(e.textContent)), 15000);
    const viewedTracks = await view.evaluate(() => [document.querySelector('#wpNum').textContent, document.querySelector('#qNumTop').textContent]);
    await table.evaluate(() => localStorage.setItem('correspondence:sample-ada-wren:roll-resources:v1', JSON.stringify({wp:0, q:0, px:0})));
    await sleep(300);
    check('GM view ignores local resource changes', JSON.stringify(await view.evaluate(() => [document.querySelector('#wpNum').textContent, document.querySelector('#qNumTop').textContent])) === JSON.stringify(viewedTracks));
    // The resource ledger, rather than stale per-viewer fields, is sent to the GM view.
    await sheet.$eval('#wpcurrent [data-wp="4"]', e => e.click());
    await sheet.$eval('#qp [data-q="1"]', e => e.click());
    await sheet.$eval('#pxUp', e => e.click());
    const tracks = await until(() => view.evaluate(() => ({wp:document.querySelector('#wpNum').textContent,q:document.querySelector('#qNumTop').textContent,px:document.querySelector('#pxNum').textContent})).then(x => x.wp==='5 / 6' && x.q==='2' && x.px==='1' ? x : null),15000,200);
    check('resource ledger changes reach the GM view', !!tracks, JSON.stringify(tracks));
    const strength = (pg) => pg.$$eval('button.pick[data-n="Strength"] .dots i.on', (d) => d.length);
    const before = await strength(view);
    await sheet.bringToFront();
    await sheet.click('#editBtn'); await sleep(100);
    t0 = Date.now();
    await sheet.$$eval('button.pick[data-n="Strength"] .dots i', (d) => d[0].click());
    const after = await strength(sheet);
    const edited = await until(async () => ((await strength(view)) === after ? Date.now() - t0 : 0), 15000, 100);
    check('edit on player sheet shows in GM view within 8 s', before === 2 && after === 1 && !!edited && edited <= 8000, 'Strength ' + before + ' → ' + after + ', ' + (edited ? edited + ' ms' : 'never'));
    await sheet.click('#editBtn').catch(() => {});
    await view.close();

    // A hostile character name stays text on the Table and in the view.
    const evil = await player.newPage();
    await evil.goto(BASE + 'sheet.html?id=nasty-name', { waitUntil: 'load' });
    const EVIL = 'p1.nasty-name';
    await table.bringToFront();
    const evilRow = await until(() => rowInfo(table, EVIL), 40000);
    const tableImg = await table.$('#rows img');
    await table.click(rowSel(EVIL) + ' [data-act="view"]');
    const evilView = await (await gm.waitForTarget((t) => t.url().includes('sheet.html?view=' + EVIL), { timeout: 30000 })).page();
    await until(() => evilView.$eval('#viewBar', (e) => /^Viewing /.test(e.textContent)), 15000);
    const shownEvil = await evilView.evaluate(() => ({ name: document.querySelector('#name').textContent, bar: document.querySelector('#viewBar').textContent, img: !!document.querySelector('img[src="x"]') }));
    await sleep(500);
    check('escapes synced names', !!evilRow && evilRow.name === NASTY && !tableImg && shownEvil.name === NASTY && shownEvil.bar.startsWith('Viewing ' + NASTY + ' (Pat)') && !shownEvil.img && !errors.some((e) => e.startsWith('dialog')), JSON.stringify({ evilRow, shownEvil, errors }));
    await evilView.close();
    await evil.close();

    // Remove clears the Mod's copy; the open sheet's next state brings it back.
    await table.bringToFront();
    await table.click(rowSel(ADA) + ' [data-act="remove"]'); await sleep(150);
    await table.click(rowSel(ADA) + ' [data-act="remove"]');
    const gone = await until(async () => !(await rowInfo(table, ADA)), 8000);
    await sleep(2000);
    const stillGone = !(await rowInfo(table, ADA));
    const notice = await table.$eval('#flash', (e) => (e.hidden ? '' : e.textContent));
    await sheet.$eval('[data-h="1"]', (e) => e.click());
    const back = await until(() => rowInfo(table, ADA), 10000);
    check('remove then next state brings the row back', !!gone && stillGone && !!back && back.health[1] === 'm1', JSON.stringify({ gone, stillGone, back }));
    const noticeAfter = await table.$eval('#flash', (e) => (e.hidden ? '' : e.textContent));
    check('removal notice clears when the row comes back', /^Removed Ada Wren from the Table\.$/.test(notice) && noticeAfter === '', JSON.stringify({ notice, noticeAfter }));

    const chats = [await corrShown(gmGame), await corrShown(pGame)];
    check('no corr line visible in either chat', chats[0].whispers > 0 && chats[1].whispers > 0 && chats.every((c) => c.visible === 0) &&
      !(await gmGame.evaluate(() => /!corr1/.test(document.querySelector('#textchat').textContent))) && !(await pGame.evaluate(() => /!corr1/.test(document.querySelector('#textchat').textContent))), JSON.stringify(chats));

    // A player can open the Table, but the Mod tells it the Table is for GMs.
    const pTable = await player.newPage();
    await pTable.goto(BASE + 'table.html', { waitUntil: 'load' });
    const denied = await until(() => pTable.$eval('#state', (e) => /Only the game’s GMs can see the Table/.test(e.textContent)), 20000);
    check('player opening Table sees GMs-only message', !!denied && !(await pTable.$('.char')), await pTable.$eval('#state', (e) => e.textContent));
    await pTable.close();

    // Closing the sheet tells the Mod, and the Table shows it closed.
    await sheet.close();
    await table.bringToFront();
    const closed = await until(async () => { const r = await rowInfo(table, ADA); return r && /sheet closed/.test(r.meta) ? r : null; }, 15000);
    check('closing player sheet marks sheet closed', !!closed, JSON.stringify(await rowInfo(table, ADA)));

    // A GM who opens the Table later still sees what the Mod stored.
    await table.close();
    await gm.close(); gm = null;
    late = await launch();
    await join(late, 'player=g2&gm=1&name=Gus');
    const lateTable = await late.newPage();
    await lateTable.goto(BASE + 'table.html', { waitUntil: 'load' });
    const stored = await until(() => rowInfo(lateTable, ADA), 20000);
    check('late GM sees stored character', !!stored && stored.name === 'Ada Wren' && stored.who === 'Pat' && /sheet closed/.test(stored.meta) && stored.health[0] === 'm1' && stored.health[1] === 'm1', JSON.stringify(stored));

    // Leaving through the back-forward cache closes the Table; coming back opens it again.
    await lateTable.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    await sleep(1500);
    await lateTable.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await sleep(1500);
    await lateTable.click(rowSel(ADA) + ' [data-act="resend"]');
    const flashed = await until(() => lateTable.$eval('#flash', (e) => (e.hidden ? '' : e.textContent)), 5000);
    check('Table works again after a back-forward cache restore', /^Asked Pat’s sheet to resend\.$/.test(flashed || ''), flashed);

    if (errors.length) console.log('page errors: ' + errors.join(' | '));
  } catch (e) {
    results.push('ERROR ' + (e && e.stack || e));
  } finally {
    for (const b of [gm, player, late]) if (b) await b.close().catch(() => {});
    console.log(results.join('\n'));
    const failed = results.filter((r) => !r.startsWith('PASS')).length;
    console.log(`\n${results.length - failed}/${results.length} passed`);
    process.exit(failed ? 1 : 0);
  }
})();
