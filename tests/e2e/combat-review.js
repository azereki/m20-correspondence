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
  character.combat.maneuvers=[{name:'Careful shot',roll:'Dexterity + Firearms',difficulty:9,difficultyModifier:1,damage:'5'},{name:'Legacy shot',roll:'Dexterity + Firearms',difficulty:8}];
  let html=fs.readFileSync('sheet/engine.html','utf8').replace('__TITLE__','Test').replace('__CHARACTER__',JSON.stringify(character));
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
     if (window.missOnce) { window.missOnce=false; reply({ok:false,error:'Transient timeout'}); return; }
     if (window.holdResult) { reply({ok:true,state:'pending'}); return; }
     if (window.forceUncertain) { reply({ok:false,error:'Simulated delivery loss'}); return; }
     reply({ok:true,state:'done',result:{successes:3,dice:Array(r.pool).fill(7),text:'Success',outcome:'success',meta:r}});
    }
   });
  });
  const open = async () => { await page.goto('https://combat.test/'); await page.click('[data-tab="combat"]'); await page.click('#combatActionsBtn'); };
  const change=async(selector,value)=>page.$eval(selector,(e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},String(value));
  await open(); await page.click('[data-command="attack"]'); await page.click('#consoleAdd');
  assert.equal(await page.$('.console-action [data-field="adjustment"]'),null);
  await change('[data-field="allocation"]',3);await change('[data-field="ammoCost"]',1);
  await page.evaluate(()=>window.missOnce=true);await page.click('[data-console-act="execute"]');
  await page.waitForFunction(()=>document.querySelector('.console-action').textContent.includes('resolved'));
  assert.equal(await page.evaluate(()=>requests.length),1);
  await page.click('[data-console-act="damage"]');
  assert.equal(await page.$eval('.console-action:last-child [data-field="adjustment"]',e=>e.value),'2');
  assert.match(await page.$eval('.console-action:last-child',e=>e.textContent),/Actual dice: 6/);
  // Publisher edits must survive viewer-local ammunition.
  character.combat.weapons[0].damage='Strength + 2';
  html=fs.readFileSync('sheet/engine.html','utf8').replace('__TITLE__','Updated').replace('__CHARACTER__',JSON.stringify(character));
  await open();await page.click('[data-command="weapons"]');
  assert.equal(await page.$eval('[data-weapon-field="damage"]',e=>e.value),'Strength + 2');
  assert.equal(await page.$eval('[data-weapon-field="ammoLoaded"]',e=>e.value),'5');
  // Explicit edits, unlike snapshots taken while firing, persist over publication.
  await page.click('[data-weapon] summary');
  await page.$eval('[data-weapon-field="name"]',e=>e.value='My pistol');await page.click('[data-save-weapon]');
  await open();await page.click('[data-command="weapons"]');
  assert.equal(await page.$eval('[data-weapon-field="name"]',e=>e.value),'My pistol');
  await page.click('[data-command="attack"]');await page.select('#consoleManeuver','0');await page.click('#consoleQuick');
  assert.equal(await page.$eval('.console-action:last-child [data-field="difficulty"]',e=>e.value),'8');
  await change('.console-action:last-child [data-field="difficulty"]',7);
  assert.equal(await page.$eval('.console-action:last-child [data-field="difficulty"]',e=>e.value),'7');
  const selectNamed = async name => { const value=await page.$$eval('#consoleManeuver option',(els,name)=>els.find(e=>e.textContent===name).value,name); await page.select('#consoleManeuver',value); };
  await selectNamed('Careful shot');await page.click('#consoleQuick');
  assert.equal(await page.$eval('.console-action:last-child [data-field="difficulty"]',e=>e.value),'7');
  await selectNamed('Legacy shot');await page.click('#consoleQuick');
  assert.equal(await page.$eval('.console-action:last-child [data-field="difficulty"]',e=>e.value),'8');
  assert.match(await page.$eval('.console-action:last-child',e=>e.textContent),/legacy maneuver absolute difficulty 8/);
  page.on('dialog',dialog=>dialog.accept());
  await page.click('#consoleNewTurn');
  const snapshot=await page.evaluate(()=>JSON.parse(localStorage.getItem('correspondence:sample-ada-wren:combat-weapons:v1')));
  assert.deepEqual(snapshot.pistol.fields.combatTransactions,[]);
  await page.click('[data-command="reference"]');await page.click('[data-action="8"]');
  assert.equal(await page.$eval('#combatConsole',e=>e.open),false);
  // Same-definition legacy weapons retain distinct identities and counts.
  character.id='paired-legacy';character.combat.weapons=[{name:'Paired pistol',attack:'Dexterity + Firearms',difficulty:6,ammoLoaded:6,ammoReserve:20,ammoCapacity:6},{name:'Paired pistol',attack:'Dexterity + Firearms',difficulty:6,ammoLoaded:6,ammoReserve:20,ammoCapacity:6}];
  html=fs.readFileSync('sheet/engine.html','utf8').replace('__TITLE__','Legacy').replace('__CHARACTER__',JSON.stringify(character));
  await open();await page.click('[data-command="weapons"]');
  const ids=await page.$$eval('[data-weapon]',els=>els.map(e=>e.dataset.weapon));assert.notEqual(ids[0],ids[1]);
  await page.click('[data-weapon]:first-child summary').catch(()=>{});
  await page.$eval('[data-weapon-field="ammoLoaded"]',e=>e.value='2');await page.$eval('[data-save-weapon]',e=>e.click());
  await open();await page.click('[data-command="weapons"]');
  assert.deepEqual(await page.$$eval('[data-weapon]',els=>els.map(e=>e.dataset.weapon)),ids);
  assert.deepEqual(await page.$$eval('[data-weapon-field="ammoLoaded"]',els=>els.map(e=>e.value)),['2','6']);
  assert.deepEqual(errors,[]);
  console.log('PASS review regressions: transient polling, publisher updates, explicit overrides, duplicate legacy identities, damage extras, editable maneuver difficulty, reference dismissal');
 } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
