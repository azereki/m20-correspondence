const assert = require('node:assert/strict');
const fs = require('node:fs');
const puppeteer = require('puppeteer-core');
const character = JSON.parse(fs.readFileSync('sheet/characters/sample.json'));
const engine = fs.readFileSync('sheet/engine.html','utf8');
(async () => {
 const browser=await puppeteer.launch({executablePath:process.env.CHROME});
 try {
  const page=await browser.newPage(), errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('dialog',d=>d.accept());
  await page.setRequestInterception(true);
  page.on('request',r=>r.url().startsWith('https://magic.test/') ? r.respond({contentType:'text/html',body:engine.replace('__CHARACTER__',JSON.stringify(character))}) : r.abort());
  await page.evaluateOnNewDocument(() => {
   addEventListener('message',e=>{
    const d=e.data; if (d?.source!=='correspondence:sheet') return;
    const reply=v=>window.postMessage({source:'correspondence:ext',type:'response',id:d.id,...v},'*');
    if (d.type==='hello') window.postMessage({source:'correspondence:ext',type:'hello',version:'0.6.0',features:['mage2']},'*');
    if (d.type==='status') reply({ok:true,enabled:true,connected:true});
    if (d.type==='rollStart') {localStorage.setItem('magic-test-request',JSON.stringify(d.request));reply({ok:true,rollId:d.request.attemptId,tab:1});}
    if (d.type==='rollResult') {const req=JSON.parse(localStorage.getItem('magic-test-request'));const result={ok:true,state:'done',result:{dice:[6,1],meta:req,outcome:'failure',text:'failure'}}; reply(result); reply(result);}
   });
  });
  await page.goto('https://magic.test/'); await page.click('[data-tab=magick]'); await page.$eval('#magicBtn',e=>e.click());
  await page.waitForFunction(()=>document.querySelector('#magicConsole').open);
  const change=async (sel,value)=>page.$eval(sel,(e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},value);
  await page.focus('[data-sphere-dot="Life"][data-rank="2"]'); await page.keyboard.press('Space');
  assert.equal(await page.$eval('[data-sphere-dot="Life"][data-rank="2"]',e=>e.getAttribute('aria-pressed')),'true');
  await page.keyboard.press('Space'); assert.equal(await page.$eval('[data-sphere-dot="Life"][data-rank="2"]',e=>e.getAttribute('aria-pressed')),'false');
  await page.$eval('[data-sphere-dot="Life"][data-rank="2"]',e=>e.click());
  await page.$eval('[data-magic="focusEnabled"]',e=>e.click()); await page.select('[data-magic="focusModifier"]','-1');
  assert.match(await page.$eval('#magicCalculation',e=>e.textContent),/difficulty 4/);
  await page.$eval('[data-magic="focusEnabled"]',e=>e.click()); assert.match(await page.$eval('#magicCalculation',e=>e.textContent),/difficulty 5/);
  await page.$eval('[data-magic="extended"]',e=>e.click()); await change('[data-magic="target"]','4'); await page.$eval('[data-magic="extended"]',e=>e.click());
  assert.equal(await page.$('[data-magic="target"]'),null); await page.$eval('[data-magic="extended"]',e=>e.click()); assert.equal(await page.$eval('[data-magic="target"]',e=>e.value),'4'); await page.$eval('[data-magic="extended"]',e=>e.click());
  assert.match(await page.$eval('#magicCalculation',e=>e.textContent),/Base 5/);
  await page.$eval('[data-magic="category"][value="witnessed"]',e=>e.click());
  assert.match(await page.$eval('#magicCalculation',e=>e.textContent),/Base 7/);
  await page.$eval('#magicAddMod',e=>e.click()); await change('[data-mod-value="0"]','-2'); await change('[data-magic="q"]','2');
  await page.$eval('#magicCounterMode',e=>e.click()); assert.equal(await page.$eval('[data-magic="q"]',e=>e.value),'0');
  await page.$eval('#magicEffectMode',e=>e.click()); assert.equal(await page.$eval('[data-magic="q"]',e=>e.value),'2');
  assert.match(await page.$eval('#magicCalculation',e=>e.textContent),/combined -4 → capped -3.*difficulty 4/);
  await page.reload(); await page.click('[data-tab=magick]'); await page.$eval('#magicBtn',e=>e.click());
  assert.match(await page.$eval('#magicCalculation',e=>e.textContent),/difficulty 4/);
  await change('[data-magic="name"]','Test Effect');
  await page.$eval('#magicRoll',e=>e.click());
  await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: resolved'));
  const req=await page.evaluate(()=>JSON.parse(localStorage.getItem('magic-test-request')));
  assert.equal(req.difficulty,4); assert.equal(req.pool,2);
  assert.match(await page.$eval('#magicContent',e=>e.textContent),/Raw dice: 6, 1.*failure/);
  const ledger=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':roll-resources:v1')),character.id);
  assert.equal(ledger.q,1); assert.equal(ledger.pending,null);
  await page.$eval('#magicRelease',e=>e.click()); await change('[data-magic="effectOutcome"]','success');
  assert.match(await page.$eval('#magicContent',e=>e.textContent),/Suggested: 2/);
  await change('[data-magic="paradoxAmount"]','2');
  await page.$eval('#magicParadox',e=>{e.click();e.click();});
  await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('effect: 2'));
  const after=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':roll-resources:v1')),character.id);
  assert.equal(after.px,2); assert.equal(Object.keys(after.paradoxAwards).length,1);
  await page.$eval('#magicBuff',e=>e.click()); await page.select('#buffTrait','attr:Strength');
  assert.equal(await page.$eval('#buffSource',e=>e.value),'Test Effect');
  await page.$eval('#buffAmount',e=>{e.value='1';}); await page.$eval('#buffSave',e=>e.click());
  await page.waitForFunction(id=>localStorage.getItem('correspondence:'+id+':trait-buff:attr:Strength'),{},character.id);
  await page.$eval('#closeBuffs',e=>e.click()); await page.$eval('#magicBtn',e=>e.click());
  await page.$eval('#magicNew',e=>e.click()); await page.$eval('#magicClose',e=>e.click()); await page.$eval('#counterBtn',e=>e.click());
  assert.deepEqual(await page.$$eval('[data-magic="counterMethod"] option',es=>es.slice(1).map(e=>e.textContent)),['Basic Countermagick','Offensive Countermagick','Sphere-versus-Sphere Countermagick','Anti-Magick','Unweaving']);
  await change('[data-magic="counterMethod"]','Unweaving'); await change('[data-magic="counterPool"]','2'); await change('[data-magic="counterDifficulty"]','8');
  await page.$eval('#counterRoll',e=>e.click());
  await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: counter-resolved'));
  await change('[data-magic="counterSuccess"]','2'); await change('[data-magic="counterOpposition"]','5'); await change('[data-magic="counterEffect"]','reduce');
  assert.match(await page.$eval('#magicContent',e=>e.textContent),/Remaining opposing successes: 3/);
  assert.deepEqual(errors,[]); console.log('PASS Magic preparation, difficulty preview and refresh');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
