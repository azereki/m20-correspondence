// Run after node sheet/build.mjs. This standalone test reopens the same browser profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'correspondence-buffs-'));
  const url = pathToFileURL(path.resolve('sheet/dist/sample-ada-wren.html')).href;
  let browser, page;
  const launch = async () => {
    browser = await puppeteer.launch({executablePath: process.env.CHROME || '/usr/bin/google-chrome', userDataDir: profile});
    page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on('request', req => req.url().startsWith('file:') ? req.continue() : req.abort());
    await page.goto(url);
  };
  const text = selector => page.$eval(selector, e => e.textContent);
  const click = selector => page.$eval(selector, e => e.click());
  const setBuff = async (trait, amount) => {
    await click('#charMenu summary'); await click('#buffMenu');
    await page.select('#buffTrait', trait);
    await page.$eval('#buffAmount', (e, n) => { e.value = n; e.dispatchEvent(new Event('input')); }, amount);
    await click('#buffSave'); await click('#closeBuffs');
  };
  try {
    await launch();
    await setBuff('attr:Strength', 3);
    await click('[data-dmg="0"]'); // Pocketknife, Strength + 1
    assert.equal(await text('#poolNum'), '6');
    await setBuff('attr:Strength', 8);
    assert.equal(await text('#poolNum'), '11'); // updates loaded damage expression
    const dots = '[data-n="Strength"] .dots';
    assert.equal(await page.$eval(dots, e => e.getAttribute('aria-label')), 'Strength: 2 permanent, 8 temporary, 10 effective');
    for (const edition of ['20th', '35th', 'tarot', 'awakened']) {
      for (const mode of ['light', 'dark']) {
        await click('#themes [data-v="' + edition + '"]');
        await click('#themes [data-v="' + mode + '"]');
        assert.equal(await page.$$eval(dots + ' i.temp', els => els.length), 8);
        assert.equal(await page.$eval(dots + ' i.temp', e => getComputedStyle(e).borderStyle), 'dashed');
        assert.equal(await page.$$eval(dots + ' i.on', els => els.length), 2);
      }
    }
    await page.reload();
    assert.match(await text('#activeBuffSummary'), /8 temporary, 10 effective/);
    await browser.close(); browser = null;
    await launch();
    assert.match(await text('#activeBuffSummary'), /8 temporary, 10 effective/);
    await setBuff('abil:Herbalism', 1);
    await click('button[data-n="Herbalism"]');
    assert.equal(await text('#poolNum'), '3');
    await setBuff('attr:Dexterity', 2);
    await click('[data-atk="0"]'); assert.equal(await text('#poolNum'), '5');
    await click('[data-man="0"]'); assert.equal(await text('#poolNum'), '4');
    await click('#initBtn'); assert.equal(await text('#poolNum'), '6');
    await setBuff('attr:Stamina', 2);
    await click('#soakBtn');
    assert.equal(await text('#soakNum'), await text('#poolNum'));
    assert.match(await text('#penNote'), /Stamina: 3 permanent, 2 temporary, 5 effective/);
    await setBuff('abil:Firearms', 2);
    await click('#clear'); await click('[data-n="Firearms"]');
    assert.equal(await text('#poolNum'), '2');
    assert.match(await text('#diffNote'), /7 .*untrained Skill/);
    assert.equal(await page.$eval('#spec', e => e.getAttribute('aria-pressed')), 'false');
    await click('#combatActionsBtn'); await click('[data-command="attack"]'); await click('#consoleAdd');
    await click('[data-console-act="execute"]');
    await page.waitForFunction(() => document.querySelector('#consoleMessage').textContent.includes('Choose 1–30 whole dice.'));
    await click('#consoleClose');
    await setBuff('attr:Strength', 0);
    assert.equal(await page.$$eval(dots + ' i.temp', els => els.length), 0);
    console.log('PASS temporary trait controls, eight theme variants, dice paths and browser restart');
  } finally {
    if (browser) await browser.close();
    fs.rmSync(profile, {recursive: true, force: true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
