// End-to-end test of the sheet app on GitHub Pages (mocked): library, import, rolling through the
// extension from a top-level page, editing with experience, the data editor, export, and escaping.
// Run: node scripts/make-site.mjs && node tests/e2e/server.js sheet/dist/sample-ada-wren.html & node tests/e2e/app.js
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const EXT = path.resolve(__dirname, '../..');
const BASE = 'https://azereki.github.io/m20-correspondence/sheets/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => { results.push((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  ' + extra : '')); };

(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || '/usr/bin/google-chrome',
    headless: 'new',
    args: [
      '--no-sandbox', '--no-proxy-server', '--ignore-certificate-errors',
      '--host-resolver-rules=MAP app.roll20.net 127.0.0.1:8443, MAP azereki.github.io 127.0.0.1:8443',
      `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`
    ]
  });
  const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'corr-dl-'));
  try {
    await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 10000 });
    const r20 = await browser.newPage();
    await r20.goto('https://app.roll20.net/editor/', { waitUntil: 'load' });
    await sleep(600);

    const lib = await browser.newPage();
    await lib.setViewport({ width: 1100, height: 1000 });
    const errors = [];
    lib.on('pageerror', (e) => errors.push(e.message));
    const cdp = await lib.target().createCDPSession();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });

    // Library: empty, then the sample.
    await lib.goto(BASE, { waitUntil: 'load' });
    check('library shows empty state', await lib.$eval('#none', (e) => !e.hidden));
    await lib.click('#addSample'); await sleep(400);
    check('sample added to library', (await lib.$$eval('.card', (els) => els.map((e) => e.dataset.id))).includes('sample-ada-wren'));

    // Import by link: same id asks before replacing.
    await lib.goto(BASE + '?import=' + encodeURIComponent(BASE + 'sample.json'), { waitUntil: 'load' }); await sleep(500);
    check('import link asks first', /Add <b>Ada Wren<\/b>/.test(await lib.$eval('#flash', (e) => e.innerHTML)));
    await lib.click('#yes'); await sleep(200);
    check('existing id asks replace or keep both', !!(await lib.$('#both')));
    await lib.click('#both'); await sleep(200);
    check('keep both makes a second copy', (await lib.$$eval('.card', (els) => els.map((e) => e.dataset.id))).includes('sample-ada-wren-2'));
    await lib.$eval('.card[data-id="sample-ada-wren-2"] [data-act="del"]', (e) => e.click());
    await lib.$eval('.card[data-id="sample-ada-wren-2"] [data-act="del"]', (e) => e.click()); await sleep(150);
    check('delete needs a second click and removes it', !(await lib.$('.card[data-id="sample-ada-wren-2"]')));

    // Hostile text stays text.
    const evil = { id: 'evil', name: '<img src=x onerror="window.__xss=1">', subtitle: '"><script>window.__xss=2</script>', fields: { '<b onmouseover=window.__xss=3>': '<svg onload=window.__xss=4>' }, attributes: { Physical: { Strength: 2 } }, rotes: [{ name: '<img src=y onerror=window.__xss=5>', effect: '</script><script>window.__xss=6</script>' }], portrait: 'javascript:window.__xss=7', experience: { total: 0, log: [['<i onclick=x>', 1]] } };
    await lib.click('details:nth-of-type(1) summary');
    await lib.$eval('#paste', (e, v) => { e.value = v; }, JSON.stringify(evil));
    await lib.click('#addPaste'); await sleep(200);
    check('pasted character added', !!(await lib.$('.card[data-id="evil"]')));
    check('library escapes names', (await lib.evaluate(() => window.__xss)) === undefined && !(await lib.$('.card img[src="x"]')));
    const ev = await browser.newPage();
    await ev.goto(BASE + 'sheet.html?id=evil', { waitUntil: 'load' }); await sleep(500);
    await ev.click('.tab[data-tab="magick"]'); await ev.click('.tab[data-tab="story"]'); await sleep(200);
    check('sheet escapes every field', (await ev.evaluate(() => window.__xss)) === undefined && (await ev.$eval('#name', (e) => e.textContent)) === evil.name);
    await ev.close();

    // The sheet, loaded from the library on a top-level github.io page.
    const page = await browser.newPage();
    await page.setViewport({ width: 1100, height: 1000 });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + 'sheet.html?id=sample-ada-wren#traits', { waitUntil: 'load' });
    check('sheet loads the character', (await page.$eval('#name', (e) => e.textContent)) === 'Ada Wren');
    check('app shows Edit and All characters', await page.$eval('#editBtn', (e) => !e.hidden) && await page.$eval('#libLink', (e) => !e.hidden));
    let link = '';
    for (let i = 0; i < 30 && !/Connected/.test(link); i++) { await sleep(300); link = await page.$eval('#linkText', (e) => e.textContent); }
    check('extension bridge works on the sheet app', link === 'Connected to Roll20', link);

    await r20.evaluate(() => { window.__forced = [10, 8, 7, 3, 1]; });
    await page.click('button.pick[data-n="Perception"]'); await page.click('button.pick[data-n="Alertness"]');
    await page.click('#rollBtn');
    let v = null; for (let i = 0; i < 60 && !v; i++) { v = await page.$('.verdict'); if (!v) await sleep(200); }
    check('roll from the sheet app', v && (await page.$eval('.verdict', (e) => e.textContent)) === '2 successes');

    // Editing.
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('correspondence:char:sample-ada-wren')));
    await page.click('#editBtn'); await sleep(100);
    check('edit bar shows', await page.$eval('#editbar', (e) => !e.hidden));
    const setEarned = async (n) => {
      await page.click('.tab[data-tab="story"]');
      await page.click('[data-xptotal]'); await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
      await page.keyboard.type(String(n)); await page.keyboard.press('Enter'); await sleep(150);
    };
    await setEarned(12);
    check('earned XP saved', (await stored()).experience.total === 12);
    await page.click('.tab[data-tab="traits"]');
    const strength = 'button.pick[data-n="Strength"] .dots i';
    await page.$$eval(strength, (d) => d[2].click()); await sleep(100);
    let c = await stored();
    check('raising Strength 2→3 costs 8 XP', c.attributes.Physical.Strength === 3 && JSON.stringify(c.experience.log.slice(-1)) === JSON.stringify([['Strength 2 → 3', 8]]), JSON.stringify(c.experience.log));
    check('XP left shown', /4 XP unspent/.test(await page.$eval('#xpLeft', (e) => e.textContent)));
    await page.$$eval(strength, (d) => d[2].click()); await sleep(100);
    c = await stored();
    check('lowering it again refunds the purchase', c.attributes.Physical.Strength === 2 && c.experience.log.length === 0);
    await page.$$eval('button.pick[data-n="Art"] .dots i', (d) => d[0].click()); await sleep(100);
    c = await stored();
    check('new Ability costs 3', c.abilities.Talents.Art === 1 && c.experience.log[0][1] === 3);
    await page.click('.tab[data-tab="magick"]');
    await page.$$eval('[data-sph="Forces"] .dots i', (d) => d[0].click()); await sleep(100);
    check('too little XP is refused', (await stored()).spheres.Forces === 0 && /costs 10 XP; 9 unspent/.test(await page.$eval('#editMsg', (e) => e.textContent)), await page.$eval('#editMsg', (e) => e.textContent));
    await setEarned(40); await page.click('.tab[data-tab="magick"]');
    await page.$$eval('[data-sph="Forces"] .dots i', (d) => d[0].click()); await sleep(100);
    c = await stored();
    check('new Sphere costs 10', c.spheres.Forces === 1 && c.experience.log[1][1] === 10);
    await page.$$eval('[data-sph="Forces"] .dots i', (d) => d[2].click()); await sleep(100);
    check('Sphere above Arete is refused', (await stored()).spheres.Forces === 1 && /cannot go above Arete/.test(await page.$eval('#editMsg', (e) => e.textContent)));
    await page.click('#xpToggle');
    await page.$$eval('[data-sph="Life"] .dots i', (d) => d[2].click()); await sleep(100);
    c = await stored();
    check('with Spend XP off, ratings change freely', c.spheres.Life === 3 && c.experience.log.length === 2);
    await page.click('#xpToggle');
    check('Arete dots are editable', await page.$$eval('#areteDots i', (d) => { d[2].click(); return true; }) && (await stored()).arete === 3 && (await stored()).experience.log.slice(-1)[0][1] === 16);

    // Text.
    await page.click('.tab[data-tab="traits"]');
    const concept = await page.$$eval('#ids [data-edit]', (els) => els.findIndex((e) => e.dataset.edit === '["fields","Concept"]'));
    const fields = await page.$$('#ids [data-edit]');
    await fields[concept].click(); await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
    await page.keyboard.type('Ward sister'); await page.keyboard.press('Enter'); await sleep(150);
    check('text edits save', (await stored()).fields.Concept === 'Ward sister');
    check('trait clicks do not load rolls while editing', await page.evaluate(() => { document.querySelector('#clear').click(); document.querySelector('button.pick[data-n="Wits"] .n').click(); return document.querySelector('#chipA').textContent === 'Attribute'; }));

    // Data editor.
    await page.click('#dataBtn'); await sleep(100);
    await page.$eval('#dataText', (e) => { const d = JSON.parse(e.value); d.rotes.push({ name: 'Test Rote', spheres: 'Forces 1', highest: 1, type: 'vulgar' }); d.id = 'hijack'; e.value = JSON.stringify(d); });
    await page.click('#dataSave'); await sleep(150);
    c = await stored();
    check('data editor saves and keeps the id', c.rotes.some((r) => r.name === 'Test Rote') && c.id === 'sample-ada-wren');
    await page.click('#dataBtn'); await page.$eval('#dataText', (e) => { e.value = '{ broken'; }); await page.click('#dataSave');
    check('data editor rejects bad JSON', await page.$eval('#dataErr', (e) => !e.hidden));
    await page.keyboard.press('Escape');
    await page.click('#doneBtn'); await sleep(100);
    check('done leaves edit mode', await page.$eval('#editbar', (e) => e.hidden) && !(await page.$('[contenteditable="plaintext-only"]')));

    await page.reload({ waitUntil: 'load' }); await sleep(300);
    check('edits survive a reload', (await page.$eval('#areteTop', (e) => e.querySelectorAll('i.on').length)) === 3);
    await page.click('.tab[data-tab="magick"]');
    check('new rote is on the sheet', /Test Rote/.test(await page.$eval('#rotes', (e) => e.textContent)));

    // Export for Claude.
    await lib.bringToFront(); await lib.reload({ waitUntil: 'load' });
    await lib.$eval('.card[data-id="sample-ada-wren"] [data-act="html"]', (e) => e.click());
    let file = ''; for (let i = 0; i < 30 && !file; i++) { await sleep(200); file = fs.readdirSync(dl).find((f) => f === 'sample-ada-wren.html') || ''; }
    const html = file ? fs.readFileSync(path.join(dl, file), 'utf8') : '';
    check('export makes a standalone sheet', /<title>Ada Wren<\/title>/.test(html) && html.includes('"Ward sister"') && !html.includes('__CHARACTER__') && !html.includes('"updated"'));

    // Missing character goes back to the library with a note.
    await lib.goto(BASE + 'sheet.html?id=nobody', { waitUntil: 'load' }); await sleep(400);
    check('unknown id returns to the library', lib.url().startsWith(BASE + '#missing=nobody') && /isn’t in this browser/.test(await lib.$eval('#flash', (e) => e.textContent)));

    check('no page errors', errors.length === 0, errors.join(' | '));
  } catch (e) {
    results.push('ERROR ' + (e && e.stack || e));
  } finally {
    await browser.close();
    console.log(results.join('\n'));
    const failed = results.filter((r) => !r.startsWith('PASS')).length;
    console.log(`\n${results.length - failed}/${results.length} passed`);
    process.exit(failed ? 1 : 0);
  }
})();
