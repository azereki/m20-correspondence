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
  // Pretend a newer release is out, to see the update notices.
  const versionFile = path.join(__dirname, '../../site-dist/version.json');
  const realVersion = fs.readFileSync(versionFile, 'utf8');
  fs.writeFileSync(versionFile, JSON.stringify({ version: '9.9.9' }));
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
    await (await page.target().createCDPSession()).send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + 'sheet.html?id=sample-ada-wren#traits', { waitUntil: 'load' });
    check('sheet loads the character', (await page.$eval('#name', (e) => e.textContent)) === 'Ada Wren');
    check('app shows Edit', await page.$eval('#editBtn', (e) => !e.hidden));
    await page.click('#charMenu summary'); await sleep(100);
    const menu = await page.$$eval('#charList a', (as) => as.map((a) => a.textContent + '|' + a.getAttribute('href')));
    check('characters menu lists the library', menu.some((m) => m.startsWith('Ada Wren') && m.endsWith('sheet.html?id=sample-ada-wren')) && menu.some((m) => m.startsWith('<img')) && menu.some((m) => m.endsWith('|./')), JSON.stringify(menu));
    await page.click('#charMenu summary');
    await page.click('#jsonBtn'); await sleep(100);
    const shown = await page.$eval('#dataText', (e) => ({ ro: e.readOnly, v: JSON.parse(e.value) }));
    check('JSON button shows the character file read-only', shown.ro && shown.v.id === 'sample-ada-wren' && !('updated' in shown.v) && await page.$eval('#dataSave', (e) => e.hidden));
    await page.click('#dataDown'); await sleep(500);
    check('JSON downloads from the sheet', fs.existsSync(path.join(dl, 'sample-ada-wren.json')));
    await page.click('#dataDlg button[value="cancel"]');
    let link = '';
    for (let i = 0; i < 30 && !/Connected/.test(link); i++) { await sleep(300); link = await page.$eval('#linkText', (e) => e.textContent); }
    check('extension bridge works on the sheet app', link === 'Connected to Roll20', link);
    let upd = ''; for (let i = 0; i < 20 && !upd; i++) { await sleep(300); upd = await page.$eval('#updLink', (e) => (e.hidden ? '' : e.textContent)); }
    check('sheet says a newer extension is out', upd === 'Update: Correspondence 9.9.9 is out', upd);
    const extId = new URL((await browser.waitForTarget((t) => t.type() === 'service_worker')).url()).host;
    const pop = await browser.newPage();
    await pop.goto(`chrome-extension://${extId}/popup.html`); await sleep(800);
    check('popup shows the version and the update', /^Version \d+\.\d+\.\d+$/.test(await pop.$eval('#ver', (e) => e.textContent)) && /9\.9\.9 is out/.test(await pop.$eval('#update', (e) => (e.hidden ? '' : e.textContent))));
    await pop.close(); await page.bringToFront();

    await r20.evaluate(() => { window.__forced = [10, 8, 7, 3, 1]; });
    await page.click('button.pick[data-n="Perception"]'); await page.click('button.pick[data-n="Alertness"]');
    await page.click('#rollBtn');
    let v = null; for (let i = 0; i < 60 && !v; i++) { v = await page.$('#result .verdict'); if (!v) await sleep(200); }
    check('roll from the sheet app', v && (await page.$eval('.verdict', (e) => e.textContent)) === '2 successes');

    // Roll20 in a background tab: the sheet waits, says why, and gets the result once Roll20 is looked at.
    await page.bringToFront(); await sleep(200);
    check('Roll20 tab is hidden behind the sheet', await r20.evaluate(() => document.hidden));
    await r20.evaluate(() => { window.__holdWhileHidden = true; window.__forced = [9, 9, 9, 2, 2]; });
    await page.click('#rollBtn');
    let waitText = ''; for (let i = 0; i < 20 && !/background/.test(waitText); i++) { await sleep(250); waitText = await page.$eval('#result', (e) => e.textContent); }
    check('sheet explains the background-tab wait', /Waiting for Roll20/.test(waitText), waitText);
    await sleep(3000);
    check('still waiting after the old 25-second budget would matter', !(await page.$('#result .verdict')) && !(await page.$('#result .err')));
    await r20.bringToFront(); await sleep(200);
    v = null; for (let i = 0; i < 40 && !v; i++) { v = await page.$('#result .verdict'); if (!v) await sleep(250); }
    check('result arrives once Roll20 is visible', v && (await page.$eval('#result .verdict', (e) => e.textContent)) === '3 successes');
    await r20.evaluate(() => { window.__holdWhileHidden = false; });
    await page.bringToFront();

    // A real extension posts each die to the mock Roll20 game.
    await page.click('#charMenu summary'); await page.click('#buffMenu');
    await page.select('#buffTrait', 'attr:Perception');
    await page.$eval('#buffAmount', e => { e.value = '3'; });
    await page.type('#buffSource', 'Life magick'); await page.click('#buffSave');
    await page.click('#closeBuffs');
    check('direct tray updates an already selected trait', await page.$eval('#poolNum', e => e.textContent) === '8');
    await page.click('[data-pool="1"]'); // Perception 3 + temporary 3 + Awareness 3
    await page.click('#rollBtn');
    await page.waitForFunction(() => document.querySelector('#result .lbl')?.textContent.includes('3 temporary'));
    const posted = await r20.evaluate(() => __posted.filter(s => s.includes('{{Dice=')).at(-1));
    check('buffed saved pool posts nine individual dice and its breakdown',
      (posted.match(/\[\[1d10/g) || []).length === 9 && posted.includes('9 dice') &&
      posted.includes('Perception: 3 permanent, 3 temporary, 6 effective'));
    await page.click('#jsonBtn');
    const exported = await page.$eval('#dataText', e => JSON.parse(e.value));
    check('buffed JSON keeps permanent traits and XP', exported.attributes.Mental.Perception === 3 &&
      JSON.stringify(exported.experience) === JSON.stringify(shown.v.experience) && !JSON.stringify(exported).includes('Life magick'));
    await page.click('#dataDlg button[value="cancel"]');
    await lib.bringToFront(); await lib.goto('about:blank');
    const custom = 'Unusually Long Custom Ability';
    const copy = {...exported, id:'buff-import-copy', otherTraits:[...exported.otherTraits, {name:custom, value:2}],
      pools:[{pool:'  Intelligence+' + custom + '  '}, {pool:'Intelligence + ' + custom + ' + 1'}]};
    await lib.goto(BASE + '#add=' + Buffer.from(JSON.stringify(copy)).toString('base64url'));
    await lib.click('#yes'); await lib.waitForSelector('.card[data-id="buff-import-copy"]');
    await page.bringToFront();
    const sheetUrl = page.url();
    await page.goto(BASE + 'sheet.html?id=buff-import-copy');
    check('imported character with new ID starts at permanent rating', await page.$eval('#activeBuffPanel', e => e.hidden));
    await page.click('#charMenu summary'); await page.click('#buffMenu');
    for (const trait of ['attr:Intelligence', 'abil:' + custom]) {
      await page.select('#buffTrait', trait);
      await page.$eval('#buffAmount', e => { e.value = '2'; }); await page.click('#buffSave');
    }
    await page.click('#closeBuffs');
    await page.evaluate(() => { for (let i = 0; i < 4; i++) document.querySelectorAll('#health [data-h]')[i].click(); });
    await page.click('[data-pool="0"]');
    check('spacing around + preserves both tray chips', await page.$eval('#chipB', e => !e.hidden && e.textContent.includes('Unusually Long Custom Ability')));
    await page.click('#rollBtn');
    await page.waitForFunction(() => document.querySelector('#result .verdict'));
    const wounded = await r20.evaluate(() => __posted.filter(s => s.includes('{{Dice=')).at(-1));
    check('two buffs leave room for the wound penalty on the Roll20 card', wounded.includes(
      '{{Note=Wound penalty -2 · Buffs: Intelligence 3+2 to 5, ' + custom + ' 2+2 to 4}}') && wounded.includes('7 dice'), wounded);
    await page.click('[data-pool="1"]');
    check('numeric terms stay visible in the full expression', await page.$eval('#chipA', e => e.textContent.endsWith(' + 1')));
    await page.goto(sheetUrl);
    check('switching back restores the original buff', await page.$eval('#activeBuffSummary', e => e.textContent.includes('Life magick')));
    await page.click('#manageBuffs'); await page.click('[data-remove-buff="attr:Perception"]'); await page.click('#closeBuffs');
    check('removing the buff restores permanent dots', await page.$$eval('button[data-n="Perception"] .dots .on', els => els.length) === 3);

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

    // Knowledges cost the current rating, Talents and Skills twice that (M20 chart).
    await page.click('.tab[data-tab="traits"]');
    const logLen = (await stored()).experience.log.length;
    await page.$$eval('button.pick[data-n="Esoterica"] .dots i', (d) => d[2].click()); await sleep(100);
    await page.$$eval('button.pick[data-n="Alertness"] .dots i', (d) => d[2].click()); await sleep(100);
    c = await stored();
    check('Knowledge 2→3 costs 2, Talent 2→3 costs 4', JSON.stringify(c.experience.log.slice(logLen)) === JSON.stringify([['Esoterica 2 → 3', 2], ['Alertness 2 → 3', 4]]), JSON.stringify(c.experience.log.slice(logLen)));
    await page.click('.tab[data-tab="magick"]');
    await page.$$eval('[data-bg="Mentor"] .dots i', (d) => d[2].click()); await sleep(100);
    c = await stored();
    check('Backgrounds change without spending XP', c.backgrounds.Mentor === 3 && c.experience.log.length === logLen + 2 && /aren’t bought with experience/.test(await page.$eval('#editMsg', (e) => e.textContent)));

    // List editors.
    const fill = async (pairs) => { for (const [label, value] of pairs) await page.evaluate((l, v) => { const lab = Array.from(document.querySelectorAll('#itemFields label')).find((x) => x.firstChild.textContent === l); const el = lab.querySelector('input, select, textarea'); el.value = v; }, label, value); };
    await page.$eval('[data-add="rotes"]', (e) => e.click()); await sleep(100);
    check('add-rote form opens', await page.$eval('#itemDlg', (d) => d.open) && (await page.$eval('#itemTitle', (e) => e.textContent)) === 'Add rote');
    await fill([['Name', 'Spark Gap'], ['Spheres', 'Forces 1'], ['Highest Sphere rank', '1'], ['Type', 'vulgar'], ['Effect', 'A small arc of current.']]);
    await page.click('#itemSave'); await sleep(150);
    c = await stored();
    check('rote added from the form', c.rotes.some((r) => r.name === 'Spark Gap' && r.highest === 1 && r.type === 'vulgar' && r.effect === 'A small arc of current.'));
    const ri = c.rotes.findIndex((r) => r.name === 'Spark Gap');
    await page.$eval(`[data-ed="rotes:${ri}"]`, (e) => e.click()); await sleep(100);
    await fill([['Highest Sphere rank', '9']]); await page.click('#itemSave'); await sleep(100);
    check('form checks number ranges', await page.$eval('#itemErr', (e) => !e.hidden && /from 1 to 5/.test(e.textContent)));
    const cancel = () => page.click('#itemForm button[value="cancel"]');
    await cancel();
    await page.$eval('[data-add="backgrounds"]', (e) => e.click()); await fill([['Name', 'Library'], ['Rating', '2']]); await page.click('#itemSave'); await sleep(150);
    check('background added', (await stored()).backgrounds.Library === 2);
    await page.$eval('[data-add="backgrounds"]', (e) => e.click()); await fill([['Name', 'avatar']]); await page.click('#itemSave'); await sleep(100);
    check('duplicate background refused', await page.$eval('#itemErr', (e) => !e.hidden && /already/.test(e.textContent)));
    await cancel(); await sleep(100);
    check('cancel closes the form', await page.$eval('#itemDlg', (d) => !d.open));
    const lines = await page.$('#focus [data-lines]');
    // (The sticky edit bar can sit over the element, so focus it directly.)
    await lines.evaluate((e) => { e.focus(); const r = document.createRange(); r.selectNodeContents(e); r.collapse(false); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); });
    await page.keyboard.press('Enter'); await page.keyboard.type('Thunder'); await lines.evaluate((e) => e.blur()); await sleep(150);
    check('one-per-line lists save as lists', JSON.stringify((await stored()).focus.practices) === JSON.stringify(['Witchcraft', 'Medicine-Work', 'Thunder']), JSON.stringify((await stored()).focus.practices));

    await page.click('.tab[data-tab="combat"]');
    await page.$eval('[data-ed="weapons:0"]', (e) => e.click()); await sleep(100);
    await fill([['Attack roll', 'Dexterity + Meele']]); await page.click('#itemSave'); await sleep(100);
    check('misspelled traits in a pool are caught', /“Meele” isn’t a trait/.test(await page.$eval('#itemErr', (e) => e.textContent)));
    await fill([['Attack roll', 'Dexterity + Melee'], ['Damage', 'Strength + 2'], ['Damage type', 'L']]); await page.click('#itemSave'); await sleep(150);
    check('weapon edited', (await stored()).combat.weapons[0].damage === 'Strength + 2');
    await page.$eval('[data-del="weapons:0"]', (e) => e.click()); await sleep(50);
    check('first remove click only arms it', (await stored()).combat.weapons.length === 1 && /Remove\?/.test(await page.$eval('[data-del="weapons:0"]', (e) => e.textContent)));
    await page.$eval('[data-del="weapons:0"]', (e) => e.click()); await sleep(150);
    check('second click removes it', (await stored()).combat.weapons.length === 0);

    await page.click('.tab[data-tab="traits"]');
    check('specialties panel shows while editing', await page.$eval('#specPanel', (e) => !e.hidden));
    await page.$eval('[data-add="specialties"]', (e) => e.click()); await sleep(100);
    await page.$eval('#if0', (e) => { e.value = 'Crafts'; }); await page.$eval('#if1', (e) => { e.value = 'Herbal remedies'; });
    await page.click('#itemSave'); await sleep(150);
    check('specialty added and shown on the trait', (await stored()).specialties.Crafts === 'Herbal remedies' && /Herbal remedies/.test(await page.$eval('button.pick[data-n="Crafts"]', (e) => e.textContent)));
    await page.$eval('[data-add="pools"]', (e) => e.click()); await fill([['Pool', 'Wits + Crafts']]); await page.click('#itemSave'); await sleep(150);
    check('dice pool added', (await stored()).pools.some((p) => p.pool === 'Wits + Crafts'));

    // Text.
    await page.click('.tab[data-tab="traits"]');
    const concept = await page.$$eval('#ids [data-edit]', (els) => els.findIndex((e) => e.dataset.edit === '["fields","Concept"]'));
    const fields = await page.$$('#ids [data-edit]');
    await fields[concept].click(); await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
    await page.keyboard.type('Ward sister'); await page.keyboard.press('Enter'); await sleep(150);
    check('text edits save', (await stored()).fields.Concept === 'Ward sister');
    check('trait clicks do not load rolls while editing', await page.evaluate(() => { document.querySelector('#clear').click(); document.querySelector('button.pick[data-n="Wits"] .n').click(); return document.querySelector('#chipA').textContent === 'Attribute'; }));

    // Combat choices must follow edits to the character without a page reload.
    await page.click('.tab[data-tab="combat"]');
    await page.click('#combatActionsBtn'); await page.click('[data-command="reference"]');
    check('missing Dodge disables its action', await page.$eval('[data-action="3"]', (e) => e.disabled));
    check('split-pool actions require manual resolution', await page.$eval('[data-action="14"]', (e) => e.disabled) && await page.$eval('[data-action="17"]', (e) => e.disabled));
    await page.click('#closeCombatActions'); await page.click('#consoleClose');

    // Data editor.
    await page.click('#dataBtn'); await sleep(100);
    await page.$eval('#dataText', (e) => { const d = JSON.parse(e.value); d.rotes.push({ name: 'Test Rote', spheres: 'Forces 1', highest: 1, type: 'vulgar' }); d.id = 'hijack'; d.abilities.Talents.Dodge = 2; d.specialties.Firearms = 'Pistols'; e.value = JSON.stringify(d); });
    await page.click('#dataSave'); await sleep(150);
    c = await stored();
    check('data editor saves and keeps the id', c.rotes.some((r) => r.name === 'Test Rote') && c.id === 'sample-ada-wren');
    await page.click('#dataBtn'); await page.$eval('#dataText', (e) => { e.value = '{ broken'; }); await page.click('#dataSave');
    check('data editor rejects bad JSON', await page.$eval('#dataErr', (e) => !e.hidden));
    await page.keyboard.press('Escape');
    await page.click('#doneBtn'); await sleep(100);
    check('done leaves edit mode', await page.$eval('#editbar', (e) => e.hidden) && !(await page.$('[contenteditable="plaintext-only"]')));

    await page.click('#combatActionsBtn'); await page.click('[data-command="reference"]');
    check('added Dodge is available without reload', !(await page.$eval('[data-action="3"]', (e) => e.disabled)));
    await page.click('[data-action="13"]');
    check('automatic fire loads its bonus and difficulty', await page.$eval('#poolNum', (e) => +e.textContent >= 10) && await page.$eval('#diffNum', (e) => e.textContent === '8'));
    check('combat actions do not automatically enable specialties', await page.$eval('#spec', (e) => e.getAttribute('aria-pressed') === 'false'));
    await page.click('.tab[data-tab="traits"]');
    await page.$eval('button.pick[data-n="Wits"]', (e) => e.click());
    check('manual trait selection resets combat difficulty', await page.$eval('#diffNum', (e) => e.textContent === '6'));

    await page.reload({ waitUntil: 'load' }); await sleep(300);
    check('edits survive a reload', (await page.$eval('#areteTop', (e) => e.querySelectorAll('i.on').length)) === 3);
    await page.click('.tab[data-tab="magick"]');
    check('new rote is on the sheet', /Test Rote/.test(await page.$eval('#rotes', (e) => e.textContent)));

    // The library has no single-page sheet export.
    await lib.bringToFront(); await lib.reload({ waitUntil: 'load' });
    check('no single-page sheet export', !!(await lib.$('.card[data-id="sample-ada-wren"] [data-act="json"]')) && !(await lib.$('.card[data-id="sample-ada-wren"] [data-act="html"]')));

    // A standalone sheet's menu carries the character to the app.
    const solo = await browser.newPage();
    await solo.goto('file://' + path.resolve(__dirname, '../../sheet/dist/sample-ada-wren.html'), { waitUntil: 'load' });
    await solo.click('#charMenu summary'); await sleep(100);
    const addHref = await solo.$eval('#charList a', (a) => a.href);
    check('standalone sheet offers Add to the sheet app', addHref.startsWith(BASE + '#add='), addHref.slice(0, 80));
    await sleep(2200);
    check('standalone sheet points to the sheet app for rolling', /sheet app/.test(await solo.$eval('#linkText', (e) => e.textContent)));
    await solo.close();
    await lib.bringToFront();
    await lib.evaluate(() => localStorage.removeItem('correspondence:char:sample-ada-wren'));
    await lib.goto('about:blank'); await lib.goto(addHref, { waitUntil: 'load' }); await sleep(300);
    check('app asks to add the shared character', /Add <b>Ada Wren<\/b>/.test(await lib.$eval('#flash', (e) => e.innerHTML)) && !lib.url().includes('#add='));
    await lib.click('#yes'); await sleep(200);
    check('shared character added with its fields', ((await lib.evaluate(() => JSON.parse(localStorage.getItem('correspondence:char:sample-ada-wren')))) || {}).fields?.Concept === 'Night-shift nurse and hedge herbalist');

    // Missing character goes back to the library with a note.
    await lib.goto(BASE + 'sheet.html?id=nobody', { waitUntil: 'load' }); await sleep(400);
    check('unknown id returns to the library', lib.url().startsWith(BASE + '#missing=nobody') && /isn’t in this browser/.test(await lib.$eval('#flash', (e) => e.textContent)));

    check('no page errors', errors.length === 0, errors.join(' | '));
  } catch (e) {
    results.push('ERROR ' + (e && e.stack || e));
  } finally {
    fs.writeFileSync(versionFile, realVersion);
    await browser.close();
    console.log(results.join('\n'));
    const failed = results.filter((r) => !r.startsWith('PASS')).length;
    console.log(`\n${results.length - failed}/${results.length} passed`);
    process.exit(failed ? 1 : 0);
  }
})();
