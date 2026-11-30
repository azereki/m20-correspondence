// End-to-end test of the extension against a sandboxed Claude artifact frame (mocked) and mock Roll20.
// Run: node sheet/build.mjs && node tests/e2e/server.js sheet/dist/<id>.html & node tests/e2e/run.js
// The checks expect the trait numbers of the maintainer's private test character.
// (needs puppeteer-core and Chrome; server.js needs key.pem/cert.pem: a self-signed pair is fine)
const puppeteer = require('puppeteer-core');
const path = require('path');
const EXT = path.resolve(__dirname, '../..');
const SHOTS = __dirname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => { results.push((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); };

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    headless: 'new',
    args: [
      '--no-sandbox', '--no-proxy-server', '--ignore-certificate-errors',
      '--host-resolver-rules=MAP app.roll20.net 127.0.0.1:8443, MAP claude.ai 127.0.0.1:8443, MAP *.frame.claudeusercontent.com 127.0.0.1:8443, MAP azereki.github.io 127.0.0.1:8443',
      `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`
    ]
  });
  try {
    const sw = await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 10000 });
    const extId = new URL(sw.url()).host;
    check('extension service worker started', !!extId, extId);

    const r20 = await browser.newPage();
    await r20.goto('https://app.roll20.net/editor/', { waitUntil: 'load' });
    await sleep(800);
    await r20.evaluate(() => { document.querySelector('#textchat-input textarea').value = 'half-typed draft'; });

    const page = await browser.newPage();
    await page.setViewport({ width: 1120, height: 1400 });
    page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()); });
    page.on('pageerror', (e) => console.log('pageerror:', e.message));
    await page.goto('https://claude.ai/wrap', { waitUntil: 'load' });
    await sleep(500);
    const frame = page.frames().find((f) => f.url().includes('claudeusercontent'));
    check('sheet loaded in sandboxed cross-origin frame', !!frame);

    let link = '';
    for (let i = 0; i < 30 && !/Connected/.test(link); i++) { await sleep(400); link = await frame.$eval('#linkText', (e) => e.textContent); }
    check('sheet sees extension and Roll20', link === 'Connected to Roll20', link);

    const click = async (sel) => { await frame.$eval(sel, (e) => e.click()); await sleep(80); };
    const waitVerdict = async () => { for (let i = 0; i < 60; i++) { const v = await frame.$('#result .verdict, #result .err'); if (v) return frame.evaluate((e) => e.textContent, v); await sleep(200); } return null; };

    // Roll 1: Perception 4 + Alertness 4, diff 6
    await r20.evaluate(() => { window.__forced = [10, 10, 7, 3, 1, 2, 6, 5]; });
    await click('button.pick[data-n="Perception"]');
    await click('button.pick[data-n="Alertness"]');
    check('pool shows 8', (await frame.$eval('#poolNum', (e) => e.textContent)) === '8');
    await click('#rollBtn');
    let v = await waitVerdict();
    check('roll 1 verdict', v === '3 successes', v);
    await sleep(500);
    let posted = await r20.evaluate(() => window.__posted.slice());
    check('template command posted', /^&\{template:default\} \{\{name=Evan “Null” Marsh\}\} \{\{Roll=Perception \+ Alertness\}\}.*\{\{Dice=(\[\[1d10\[m[a-z0-9]+\]\]\] ?){8}\}\}$/.test(posted[0]), posted[0]);
    check('verdict line posted', posted[1] === '/em rolls Perception + Alertness → 3 successes', posted[1]);
    check('card shows one box per die', (await r20.evaluate(() => document.querySelector('#textchat .content .message:last-child') && document.querySelectorAll('#textchat .content .message')[0].querySelectorAll('.inlinerollresult').length)) === 8);
    check('player draft restored', (await r20.$eval('#textchat-input textarea', (e) => e.value)) === 'half-typed draft');
    await frame.$eval('.sheet', () => {});
    await page.screenshot({ path: SHOTS + '/shot-desktop.png', clip: { x: 0, y: 0, width: 1120, height: 1400 } });

    // Tabs
    await click('.tab[data-tab="combat"]');
    check('combat tab shows', await frame.$eval('[data-panel="combat"]', (e) => !e.hidden) && await frame.$eval('[data-panel="traits"]', (e) => e.hidden));
    // Initiative: Dexterity 3 + Wits 3 + one die
    await r20.evaluate(() => { window.__forced = [7]; });
    await click('#initBtn');
    check('initiative tray shows rating 6', (await frame.$eval('#poolNum', (e) => e.textContent)) === '6');
    await frame.$eval('#result', (e) => { e.innerHTML = ''; });
    await click('#rollBtn');
    v = await waitVerdict();
    check('initiative verdict', v === 'initiative 13', v);
    // Soak: Stamina 2, 1s do not cancel
    await r20.evaluate(() => { window.__forced = [6, 1]; });
    await click('#soakBtn');
    await frame.$eval('#result', (e) => { e.innerHTML = ''; });
    await click('#rollBtn');
    v = await waitVerdict();
    check('soak verdict (1s do not cancel)', v === 'soaks 1 level', v);
    await click('.tab[data-tab="traits"]');
    await click('#clear');
    await click('button.pick[data-n="Perception"]');
    await click('button.pick[data-n="Alertness"]');

    // Roll 2: specialty + Willpower
    await r20.evaluate(() => { window.__forced = [10, 1, 1, 2, 3, 4, 5, 8]; window.__lateTitle = true; });
    await click('#spec'); await click('#wpBtn');
    await frame.$eval('#result', (e) => { e.innerHTML = ''; });
    await click('#rollBtn');
    v = await waitVerdict();
    check('specialty + willpower verdict', v === '2 successes', v);
    await r20.evaluate(() => { window.__lateTitle = false; });
    check('Willpower chat effect and receipt agree', await r20.evaluate(() => window.__posted.some(line => line.includes('1 Willpower selected for +1 automatic success'))) &&
      (await frame.$eval('#result', e => e.textContent)).includes('Deducted 1 Willpower'));
    check('willpower spent', (await frame.$eval('#wpNum', (e) => e.textContent)) === '6 / 7');

    // Roll 3: magick botch, GM whisper
    await r20.evaluate(() => { window.__forced = [1, 3]; window.__posted = []; });
    await click('#areteRow'); await click('#gm');
    check('magick difficulty coincidental Sphere 2 = 5', (await frame.$eval('#mDiffNote', (e) => e.textContent)).includes('Difficulty 5 → 5'));
    await click('#qUp');
    check('spending 1 Quintessence lowers difficulty to 4', (await frame.$eval('#mDiffNote', (e) => e.textContent)).includes('Difficulty 5 → 4 · Spend 1 Quintessence · 3 left afterward'));
    await frame.$eval('#result', (e) => { e.innerHTML = ''; });
    await click('#rollBtn');
    v = await waitVerdict();
    check('confirmed botch records the selected Quintessence', (await frame.$eval('#result', e => e.textContent)).includes('Deducted 1 Quintessence'));
    check('magick botch', v === 'BOTCH', v);
    check('Quintessence spent 4 → 3', (await frame.$eval('#qNumTop', (e) => e.textContent)) === '3');
    await sleep(400);
    posted = await r20.evaluate(() => window.__posted.slice());
    check('whispered to GM', posted[0].startsWith('/w gm &{template:default}') && /Selected 1 Quintessence/.test(posted[0]) && posted[1] === '/w gm Evan “Null” Marsh: Arete: coincidental magick, Sphere 2 → BOTCH', posted.join(' || '));

    // Wound penalty
    await click('#areteRow'); await click('#gm');
    await click('#clear');
    // Old untagged 1-die roll redrawn first; the real roll arrives 2s later
    await click('button.pick[data-n="Strength"]'); await click('button.pick[data-n="Melee"]');
    check('untrained Skill raises difficulty to 7', /→ 7 \(untrained Skill \+1\)/.test(await frame.$eval('#diffNote', (e) => e.textContent)));
    await r20.evaluate(() => { window.__forced = [9]; window.__archiveFirst = true; });
    await frame.$eval('#result', (e) => { e.innerHTML = ''; });
    await click('#rollBtn');
    v = await waitVerdict();
    check('ignores redrawn old roll, reads the tagged one', v === '1 success', v);
    posted = await r20.evaluate(() => window.__posted.slice(-2));
    check('dice carry a hidden tag', /\{\{Dice=\[\[1d10\[m[a-z0-9]+\]\]\]\}\}$/.test(posted[0]), posted[0].slice(-40));
    await r20.evaluate(() => { window.__archiveFirst = false; });
    await click('#clear');
    await click('button.pick[data-n="Wits"]'); await click('button.pick[data-n="Enigmas"]');
    await click('[data-h="0"]'); await click('[data-h="1"]'); await click('[data-h="2"]');
    check('wound penalty applied (7 - 1 = 6)', (await frame.$eval('#poolNum', (e) => e.textContent)) === '6');

    // Merged-version checks: new XP pools and tooltips still work
    await click('[data-pool="5"]');
    check('Dexterity + Firearms pool loads as 4', (await frame.$eval('#poolNum', (e) => e.textContent)) === '3', 'wounded -1 so 3');
    await frame.hover('button.pick[data-n="Computer"]');
    await sleep(150);
    const tip = await frame.$eval('#tipbox', (e) => e.hidden ? '' : e.textContent);
    check('tooltip shows on hover', /Software, networks/.test(tip), tip.slice(0, 40));
    const sph = await frame.$$eval('#spheres .tr', (rs) => rs.map((r) => r.querySelector('.n').firstChild.textContent + r.querySelectorAll('.dots i.on').length).join(','));
    check('spheres match live sheet', sph === 'Correspondence2,Entropy2,Forces2,Life0,Matter2,Mind1,Prime0,Spirit0,Time0', sph);

    // Diagnostics when Roll20 never shows the result
    await r20.evaluate(() => { window.__noRender = true; });
    await frame.$eval('#result', (e) => { e.innerHTML = ''; });
    await click('#rollBtn');
    await r20.bringToFront(); // a visible Roll20 tab gives up after 25 seconds
    let err = '';
    for (let i = 0; i < 160 && !err; i++) { await sleep(250); err = await frame.$eval('#result', (e) => (e.querySelector('.err') || {}).textContent || ''); }
    check('timeout error carries debug info', /Debug: tab \w+→\w+; url \S+; new messages \d+; new rolls 0/.test(err), err.slice(0, 160));
    check('button not stuck after error', (await frame.$eval('#rollBtn', (e) => e.textContent)).startsWith('Roll '));
    await page.bringToFront();
    await r20.evaluate(() => { window.__noRender = false; });

    // Popup test button
    const pop = await browser.newPage();
    await pop.goto(`chrome-extension://${extId}/popup.html`);
    await sleep(700);
    check('popup status', (await pop.$eval('#statusText', (e) => e.textContent)) === 'Connected to Roll20');
    await pop.click('#test'); await sleep(700);
    posted = await r20.evaluate(() => window.__posted.slice(-1)[0]);
    check('popup test line', posted === '/em is connected through Correspondence.', posted);
    await pop.close();

    // Fallback when Roll20 is closed
    await r20.close();
    await sleep(300);
    await frame.$eval('#result', (e) => { e.innerHTML = ''; });
    await click('#rollBtn');
    await sleep(1500);
    const fb = await frame.$eval('#fallback', (e) => !e.hidden);
    const cmd = await frame.$eval('#cmd', (e) => e.value);
    check('fallback command shown when Roll20 closed', fb && /\[\[3d10>6f1\]\]/.test(cmd), cmd);
    await page.screenshot({ path: SHOTS + '/shot-fallback.png', clip: { x: 0, y: 700, width: 1120, height: 700 } });

    // Narrow + dark render
    const m = await browser.newPage();
    await m.setViewport({ width: 390, height: 844 });
    await m.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    await m.goto('https://abc123.frame.claudeusercontent.com/sheet', { waitUntil: 'networkidle2' }).catch(() => {});
    await sleep(800);
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check('no horizontal overflow at 390px', !overflow);
    await m.screenshot({ path: SHOTS + '/shot-mobile-dark.png' }); await m.evaluate(() => { document.querySelector('button.pick[data-n="Wits"]').click(); document.querySelector('button.pick[data-n="Enigmas"]').click(); }); await sleep(200); await m.screenshot({ path: SHOTS + '/shot-mobile-open.png' });
  } catch (e) {
    results.push('ERROR ' + e.stack);
  } finally {
    console.log(results.join('\n'));
    await browser.close();
  }
})();
