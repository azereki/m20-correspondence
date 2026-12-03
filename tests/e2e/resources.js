// Sheet integration against a controllable Roll20 bridge. Jobs outlive page navigation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const puppeteer = require('puppeteer-core');
const character = JSON.parse(fs.readFileSync('sheet/characters/sample.json'));
const engine = fs.readFileSync('sheet/engine.html', 'utf8');
const origin = 'https://resources.test/';
const key = 'correspondence:' + character.id + ':roll-resources:v1';

(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CHROME || '/usr/bin/google-chrome'});
  try {
    const errors = [];
    async function openView() {
      const page = await browser.newPage();
      page.on('pageerror', e => errors.push(e.message));
      await page.setRequestInterception(true);
      page.on('request', r => {
        if (!r.url().startsWith(origin)) return r.abort();
        const data = r.url().endsWith('/other') ? {...character, id:'other', name:'Other mage'} : character;
        return r.respond({contentType:'text/html', body:engine.replace('__CHARACTER__', JSON.stringify(data))});
      });
      await page.evaluateOnNewDocument(() => {
        const reply = (id, value) => window.postMessage({source:'correspondence:ext', type:'response', id, ...value}, '*');
        addEventListener('message', e => {
          const d = e.data;
          if (d?.source !== 'correspondence:sheet') return;
          const mode = localStorage.getItem('mock-mode');
          if (d.type === 'hello') window.postMessage({source:'correspondence:ext', type:'hello', version:'0.6.0'}, '*');
          if (d.type === 'status') reply(d.id, {ok:true, enabled:true, connected:mode !== 'offline'});
          if (d.type === 'rollStart') {
            localStorage.setItem('submissions', String(Number(localStorage.getItem('submissions')) + 1));
            localStorage.setItem('submitted', JSON.stringify(d.request));
            reply(d.id, mode === 'uncertain' ? {ok:false,error:'Lost acknowledgement'} : {ok:true,rollId:d.request.attemptId,tab:1});
          }
          if (d.type === 'rollResult') {
            if (mode === 'hold') return reply(d.id, {ok:true,state:'pending'});
            const req = JSON.parse(localStorage.getItem('submitted'));
            const result = {dice:Array(req.pool).fill(1), meta:req, outcome:req.willpower ? 'success' : 'botch', text:req.willpower ? '1 success' : 'BOTCH'};
            const response = {ok:true, state:'done', result};
            reply(d.id, response); reply(d.id, response);
          }
        });
      });
      await page.goto(origin);
      return page;
    }
    const page = await openView();
    const click = sel => page.$eval(sel, e => e.click());
    const text = sel => page.$eval(sel, e => e.textContent);
    const state = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
    const mode = value => page.evaluate(v => localStorage.setItem('mock-mode', v), value);
    const submitted = () => page.evaluate(() => JSON.parse(localStorage.getItem('submitted')));
    const waitText = (sel, word) => page.waitForFunction((s, w) => document.querySelector(s).textContent.includes(w), {}, sel, word);
    const twice = sel => page.$eval(sel, e => { e.click(); e.click(); });
    const pending = () => page.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.pending?.ticket, {}, key);
    // Existing per-viewer state, older character file, no resource ledger yet.
    await page.evaluate(id => localStorage.setItem('correspondence:' + id, JSON.stringify({q:6, wp:2, px:1})), character.id);
    await page.reload();
    await click('#areteRow'); await click('#qUp'); await click('#qDown');
    await click('#wpBtn'); await click('#wpBtn');
    assert.equal(await text('#qNumTop'), '6');
    assert.equal(await state(), null);
    await click('#qUp'); await click('#qUp');
    assert.match(await text('#mDiffNote'), /Difficulty 5 → 3 · Spend 2 Quintessence · 4 left/);
    await click('#mDown'); await click('#mDown'); await click('#mDown');
    assert.match(await text('#mDiffNote'), /modifier cap.*difficulty limit/);
    await click('#mUp'); await click('#mUp'); await click('#mUp');
    const second = await openView();
    await second.$eval('#areteRow', e => e.click());
    await second.$eval('#qUp', e => e.click());
    await mode('hold'); await twice('#rollBtn'); await pending();
    await second.$eval('#rollBtn', e => e.click());
    await second.waitForFunction(() => document.querySelector('#result').textContent.includes('pending resource spend'));
    await second.close();
    assert.equal(await page.evaluate(() => localStorage.getItem('submissions')), '1');
    assert.equal((await submitted()).difficulty, 3);
    assert.equal((await state()).q, 6);
    await click('#clear'); await page.goto(origin + 'other');
    assert.equal(await text('#qNumTop'), String(character.quintessence));
    await mode('done'); await page.goto(origin);
    await waitText('#result','Deducted 2 Quintessence');
    assert.match(await text('#result'), /BOTCH/);
    assert.equal((await state()).q, 4);
    assert.equal((await state()).pending, null);
    // Manual correction of one of two reserved resources preserves the correction.
    await click('#areteRow'); await click('#qUp'); await click('#wpBtn');
    await mode('hold'); await click('#rollBtn'); await pending();
    await click('[data-q="5"]'); await waitText('#qNumTop', '6');
    await click('#soakBtn'); await mode('done');
    await waitText('#spendStatus','Roll confirmed');
    await twice('#spendDismiss'); await waitText('#lastSpend','kept manual correction');
    assert.equal((await state()).q, 6); assert.equal((await state()).wp, 1);
    assert.equal(await page.$eval('#wpBtn', e => e.disabled), true);
    // Unknown delivery and offline fallback never debit on submission or copy.
    await click('#clear'); await click('button[data-n="Strength"]'); await click('#wpBtn');
    await mode('uncertain'); await click('#rollBtn'); await waitText('#fbLabel','uncertain');
    assert.equal((await state()).wp, 1);
    await twice('#spendConfirm'); await waitText('#lastSpend','Deducted 1 Willpower');
    assert.equal((await state()).wp, 0);
    assert.match(await text('#wpBtn'), /0 left/);
    await mode('offline'); await page.reload(); await click('#areteRow'); await click('#qUp'); await click('#rollBtn');
    await waitText('#fbLabel','not sent'); await click('#copy');
    assert.equal((await state()).q, 6);
    await twice('#spendDismiss'); await waitText('#lastSpend','Dismissed');
    assert.equal((await state()).q, 6);
    await click('#qUp'); await click('#rollBtn'); await waitText('#spendStatus','reserved');
    await page.waitForFunction(() => !document.querySelector('#spendConfirm').hidden);
    await twice('#spendConfirm'); await waitText('#lastSpend','Deducted 1 Quintessence');
    await page.reload(); assert.equal(await text('#qNumTop'), '5'); assert.equal((await state()).wp, 0);
    assert.deepEqual(errors, []);
    console.log('PASS resource previews, snapshot, duplicate delivery, character switching, corrections, fallback and persistence');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
