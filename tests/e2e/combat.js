const assert = require('node:assert/strict');
const fs = require('node:fs');
const puppeteer = require('puppeteer-core');
// Standalone sheet integration with a structured bridge mock. Real extension tests
// remain in run.js and app.js; this isolates combat state and editing behavior.
(async () => {
 const browser = await puppeteer.launch({executablePath:process.env.CHROME || '/usr/bin/google-chrome',headless:true});
 try {
  const character = JSON.parse(fs.readFileSync('sheet/characters/sample.json','utf8'));
  character.attributes.Physical.Dexterity=4;
  character.abilities.Skills.Firearms=4;
  character.abilities.Talents.Dodge=3;
  character.specialties.Firearms='Pistols'; character.customNote={keep:'unknown field'};
  character.combat.weapons=[{id:'pistol',name:'Pistol',category:'firearm',attack:'Dexterity + Firearms',difficulty:6,damage:'4',ammoCapacity:10,ammoLoaded:6,ammoReserve:12}];
  const html=fs.readFileSync('sheet/engine.html','utf8').replace('__TITLE__','Test').replace('__CHARACTER__',JSON.stringify(character));
  const other = JSON.parse(JSON.stringify(character)); other.id='other-character'; other.combat.weapons=[{name:'Legacy weapon',attack:'Dexterity + Firearms',clip:'ambiguous'}];
  const otherHtml=fs.readFileSync('sheet/engine.html','utf8').replace('__TITLE__','Other').replace('__CHARACTER__',JSON.stringify(other));
  const page=await browser.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>r.url().startsWith('https://combat.test/') ? r.respond({status:200,contentType:'text/html',body:r.url().includes('/other') ? otherHtml : html}) : r.abort());
  await page.evaluateOnNewDocument(()=>{
   window.requests=[]; window.jobs={};
   window.addEventListener('message',e=>{
    const d=e.data;if(d.source!=='correspondence:sheet')return;
    const reply=x=>window.postMessage({source:'correspondence:ext',type:'response',id:d.id,...x},'*');
    if(d.type==='hello')window.postMessage({source:'correspondence:ext',type:'hello',version:'0.6.0'},'*');
    if(d.type==='status')reply({ok:true,connected:true,enabled:true});
    if(d.type==='rollStart'){
     requests.push(d.request);const id=d.request.attemptId;jobs[id]=d.request;
     reply({ok:true,rollId:id,tab:1});
    }
    if(d.type==='rollResult'){
     const r=jobs[d.request.rollId];
     if (window.holdResult) { reply({ok:true,state:'pending'}); return; }
     if (window.forceUncertain) { reply({ok:false,error:'Simulated delivery loss'}); return; }
     reply({ok:true,state:'done',result:{dice:Array(r.pool).fill(7),text:'Success',outcome:'success',meta:r}});
    }
   });
  });
  await page.goto('https://combat.test/');
  await page.click('[data-tab="combat"]'); await page.click('#combatActionsBtn');
  await page.click('[data-command="attack"]'); await page.click('#consoleAdd'); await page.click('#consoleAdd');
  await page.click('[data-command="defend"]'); await page.select('#consoleSelect','1'); await page.click('#consoleAdd');
  const change=async(selector,value)=>page.$eval(selector,(e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},String(value));
  for(let i=0;i<3;i++) await change(`.console-action:nth-child(${i+1}) [data-field="allocation"]`,[2,2,3][i]);
  assert.match(await page.$eval('#consoleBudget',e=>e.textContent),/7 allocated \/ 7 suggested/);
  await page.click('#consoleClose');
  await page.evaluate(()=>{const k='correspondence:sample-ada-wren';const p=JSON.parse(localStorage.getItem(k)||'{}');p.health=[1,1,1,1,0,0,0];localStorage.setItem(k,JSON.stringify(p));});
  await page.reload();await page.click('[data-tab="combat"]');await page.click('#combatActionsBtn');
  assert.match(await page.$eval('#consoleBudget',e=>e.textContent),/7 allocated \/ 5 suggested: 2 over/);
  const editor = await browser.newPage();
  await editor.setRequestInterception(true);
  editor.on('request', r => r.url().startsWith('https://combat.test/') ? r.respond({contentType:'text/html',body:html}) : r.abort());
  await editor.goto('https://combat.test/');
  await editor.click('#charMenu summary'); await editor.click('#buffMenu');
  await editor.select('#buffTrait','attr:Dexterity');
  await editor.$eval('#buffAmount', e => { e.value = '3'; });
  await editor.type('#buffSource', 'Life magick');
  // An unrelated write in another view refreshes the list while leaving the editor's draft intact.
  const otherBuff = 'correspondence:sample-ada-wren:trait-buff:abil:Herbalism';
  await page.evaluate(k => localStorage.setItem(k, JSON.stringify({amount:1,source:'Other tab'})), otherBuff);
  await editor.waitForFunction(() => document.querySelector('#buffList').textContent.includes('Other tab'));
  assert.equal(await editor.$eval('#buffAmount', e => e.value), '3');
  assert.equal(await editor.$eval('#buffSource', e => e.value), 'Life magick');
  await editor.click('#buffSave');
  await editor.close();
  await page.bringToFront();
  await page.waitForFunction(() => document.querySelector('#consoleBudget').textContent.includes('8 suggested'));
  assert.match(await page.$eval('#consoleBudget', e => e.textContent), /7 allocated \/ 8 suggested/); // 7 base + 3 buff - 2 wounds
  assert.equal(await page.$eval('.console-action:first-child [data-field="allocation"]', e => e.value), '2');
  await change('.console-action:first-child [data-field="ammoCost"]',1);
  await change('.console-action:first-child [data-field="difficulty"]',7);
  const circumstance = 'The Storyteller approved this specific allocation after the character changed position.';
  await change('.console-action:first-child [data-field="note"]', circumstance);
  await page.click('.console-action:first-child [data-field="willpower"]');
  await page.click('.console-action:first-child [data-console-act="execute"]');
  await page.waitForFunction(()=>document.querySelector('.console-action').textContent.includes('resolved'));
  const request=await page.evaluate(()=>requests[0]);assert.equal(request.pool,2);assert.equal(request.difficulty,7);assert.equal(request.specialty,false);
  assert.equal(require('../../src/m20.js').normalizeRoll(request).note, circumstance + ' · Buffs: Dexterity 4+3 to 7');
  assert.equal(request.willpower, true);
  assert.match(await page.$eval('.console-action:first-child', e => e.textContent), /Deducted 1 Willpower/);
  await page.click('#consoleClose'); await page.click('#charMenu summary'); await page.click('#buffMenu');
  await page.click('[data-remove-buff="attr:Dexterity"]'); await page.click('#closeBuffs'); await page.click('#combatActionsBtn');
  assert.match(await page.$eval('.console-action:first-child', e => e.textContent), /3 temporary, 7 effective/);
  assert.doesNotMatch(await page.$eval('.console-action:nth-child(2)', e => e.textContent), /temporary/);
  assert.match(await page.$eval('#consoleBudget', e => e.textContent), /7 allocated \/ 5 suggested/);
  await page.click('[data-command="weapons"]');
  assert.equal(await page.$eval('[data-weapon-field="ammoLoaded"]',e=>e.value),'5');
  assert.equal(await page.$eval('[data-weapon-field="difficulty"]',e=>e.value),'6');
  await page.click('[data-command="reload"]');await page.click('#consoleAdd');
  await page.click('.console-action:last-child [data-console-act="execute"]');
  await page.click('[data-command="weapons"]');
  assert.equal(await page.$eval('[data-weapon-field="ammoLoaded"]',e=>e.value),'10');
  assert.equal(await page.$eval('[data-weapon-field="ammoReserve"]',e=>e.value),'7');
  // Repeated execution clicks must not consume twice.
  await page.click('[data-command="attack"]'); await page.click('#consoleQuick');
  await change('.console-action:last-child [data-field="ammoCost"]',2);
  await page.evaluate(()=>{window.forceUncertain=true; const b=document.querySelector('.console-action:last-child [data-console-act="execute"]');b.click();b.click();});
  await page.waitForFunction(()=>document.querySelector('.console-action:last-child').textContent.includes('uncertain'));
  assert.equal(await page.evaluate(()=>requests.length),2);
  await page.click('[data-command="weapons"]');
  assert.equal(await page.$eval('[data-weapon-field="ammoLoaded"]',e=>e.value),'10');
  await page.click('.console-action:last-child [data-console-act="fired"]');
  await page.click('[data-command="weapons"]');
  assert.equal(await page.$eval('[data-weapon-field="ammoLoaded"]',e=>e.value),'8');
  // Refresh retains weapon resources and results, without firing again.
  await page.reload();await page.click('[data-tab="combat"]');await page.click('#combatActionsBtn');await page.click('[data-command="weapons"]');
  assert.equal(await page.$eval('[data-weapon-field="ammoLoaded"]',e=>e.value),'8');
  assert.equal(await page.evaluate(()=>requests.length),0);
  // A second view cannot mutate this plan while the first owns it.
  const second=await browser.newPage();await second.setRequestInterception(true);
  second.on('request',r=>r.url().startsWith('https://combat.test/')?r.respond({status:200,contentType:'text/html',body:html}):r.abort());
  await second.goto('https://combat.test/');await second.click('[data-tab="combat"]');await second.click('#combatActionsBtn');
  assert.match(await second.$eval('#consoleMessage',e=>e.textContent),/Read-only/);
  await second.click('[data-command="attack"]');await second.click('#consoleAdd');
  assert.equal(await second.$$eval('.console-action',e=>e.length),5);
  await second.close();
  // Exceptional actions use full pool minus wounds, with a small manual adjustment.
  await page.click('[data-command="attack"]');await page.select('#consoleManeuver','0');await page.click('#consoleAdd');
  await page.click('.console-action:last-child [data-field="exceptional"]');
  await page.$eval('.console-action:last-child [data-field="adjustment"]',e=>{e.value=1;e.dispatchEvent(new Event('change',{bubbles:true}));});
  assert.match(await page.$eval('.console-action:last-child',e=>e.textContent),/Actual dice: 7/);
  assert.equal(await page.$eval('.console-action:last-child [data-field="difficulty"]',e=>e.value),'8');
  await change('.console-action:last-child [data-field="ammoCost"]',1);
  await page.click('.console-action:last-child [data-console-act="execute"]');
  await page.waitForFunction(()=>document.querySelector('.console-action:last-child').textContent.includes('resolved'));
  assert.equal(await page.evaluate(()=>requests.at(-1).pool),7);
  // Damage is tied to the attack and ignores the shared budget and wounds.
  await page.click('.console-action:last-child [data-console-act="damage"]');
  assert.match(await page.$eval('.console-action:last-child',e=>e.textContent),/Actual dice: 4/);
  await page.click('.console-action:last-child [data-console-act="execute"]');
  await page.waitForFunction(()=>document.querySelector('.console-action:last-child').textContent.includes('resolved'));
  assert.equal(await page.evaluate(()=>requests.at(-1).type),'damage');
  // Non-rolled actions cannot shrink the budget.
  const before=await page.$eval('#consoleBudget',e=>e.textContent);
  await page.click('[data-command="note"]');await page.click('#consoleAdd');
  assert.equal(await page.$eval('#consoleBudget',e=>e.textContent),before);
  await page.click('.console-action:last-child [data-console-act="execute"]');
  // Initiative rolls only once and reports the wounded rating.
  await page.click('[data-command="initiative"]');await page.click('#consoleQuick');
  await page.click('.console-action:last-child [data-console-act="execute"]');
  await page.waitForFunction(()=>document.querySelector('.console-action:last-child').textContent.includes('resolved'));
  assert.equal(await page.evaluate(()=>requests.at(-1).type),'initiative');
  assert.equal(await page.evaluate(()=>requests.at(-1).rating),4);
  // Pending actions survive navigation; unknown tickets require reconciliation, not resending.
  await page.click('[data-command="attack"]');await page.click('#consoleQuick');
  await change('.console-action:last-child [data-field="ammoCost"]',1);
  await page.evaluate(()=>window.holdResult=true);
  await page.click('.console-action:last-child [data-console-act="execute"]');
  await page.waitForFunction(()=>document.querySelector('.console-action:last-child').textContent.includes('pending'));
  await page.goto('https://combat.test/other');await page.click('[data-tab="combat"]');await page.click('#combatActionsBtn');
  assert.equal(await page.$$eval('.console-action',els=>els.length),0);
  await page.click('[data-command="weapons"]');
  assert.equal(await page.$eval('[data-weapon-field="ammoLoaded"]',e=>e.value),'');
  await page.goto('https://combat.test/');await page.click('[data-tab="combat"]');await page.click('#combatActionsBtn');
  await page.evaluate(()=>window.forceUncertain=true);
  await page.waitForFunction(()=>document.querySelector('#combatConsole').dataset.owner === 'true');
  await page.click('.console-action:last-child [data-console-act="resume"]');
  await page.waitForFunction(()=>document.querySelector('.console-action:last-child').textContent.includes('uncertain'));
  assert.equal(await page.evaluate(()=>requests.length),0);
  await page.click('.console-action:last-child [data-console-act="not-fired"]');
  await page.click('#consoleExport');
  const exported=await page.$eval('#dataText',e=>JSON.parse(e.value));
  assert.equal(exported.customNote.keep,'unknown field');
  assert.equal(exported.combat.weapons[0].id,'pistol');
  assert.equal(exported.combat.weapons[0].ammoLoaded,7);
  assert.equal(exported.combat.weapons[0].difficulty,6);
  await page.click('#dataDlg button[value="cancel"]');
  await page.setViewport({width:390,height:844});
  assert.ok(await page.$eval('#combatConsole',e=>e.scrollWidth<=e.clientWidth+1));
  assert.deepEqual(errors,[]);
  await page.screenshot({path:'tests/e2e/combat-progress.png',fullPage:true});
  console.log('PASS combat: 7/5 budgets, exact allocations, isolated difficulty, opt-in specialty, ammo consumption and reload');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
