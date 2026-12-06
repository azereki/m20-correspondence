const assert=require('node:assert/strict'),fs=require('node:fs'),puppeteer=require('puppeteer-core');
const c=JSON.parse(fs.readFileSync('sheet/characters/sample.json')),html=fs.readFileSync('sheet/engine.html','utf8').replace('__CHARACTER__',JSON.stringify(c));
(async()=>{const browser=await puppeteer.launch({executablePath:process.env.CHROME});try{
 const page=await browser.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width:390,height:844});
 await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith('https://reset.test/')?r.respond({contentType:'text/html',body:html}):r.abort());
 const click=sel=>page.$eval(sel,e=>e.click()),set=(sel,v)=>page.$eval(sel,(e,v)=>{e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}));},v);
 await page.goto('https://reset.test/');await click('#magicBtn');await page.waitForFunction(()=>document.querySelector('#magicNew'));
 await click('#magicNew');assert.equal(await page.$('#magicResetQuestion'),null);
 await set('[data-magic="description"]','Only description');await page.focus('#magicNew');await page.keyboard.press('Enter');
 assert.equal(await page.$eval('#magicResetQuestion',e=>e.textContent),'Discard this spell setup and start fresh?');await click('#magicResetCancel');assert.equal(await page.$eval('[data-magic="description"]',e=>e.value),'Only description');
 await click('[data-sphere-dot="Life"][data-rank="2"]');await click('[data-classification="vulgar"]');await click('[data-witnesses]');await click('[data-magic="focusEnabled"]');await page.select('[data-magic="focusModifier"]','-1');await click('#magicAddMod');await set('[data-mod-value="0"]','2');await set('[data-magic="q"]','1');await click('[data-magic="extended"]');await set('[data-magic="target"]','3');await set('[data-magic="actualDifficulty"]','8');
 await click('#magicNew');await click('#magicResetAccept');assert.equal(await page.$eval('#magicConsole',e=>e.open),true);assert.equal(await page.$eval('[data-magic="description"]',e=>e.value),'');assert.equal(await page.$eval('[data-sphere-dot="Life"][data-rank="2"]',e=>e.getAttribute('aria-pressed')),'false');
 await page.reload();await click('#magicBtn');const state=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':magic-console:v1')),c.id);assert.equal(state.category,'coincidental');assert.deepEqual(state.ranks,{});assert.equal(state.extended,false);assert.equal(state.modifiers.length,0);assert.equal(state.q,undefined);assert.equal(state.actualDifficulty,undefined);assert.equal(state.focusEnabled,undefined);
 // A fresh counter draft is unchanged; switching modes does not require confirmation.
 await click('#magicCounterMode');await click('#magicNew');assert.equal(await page.$('#magicResetQuestion'),null);
 // An unrelated pending transaction must not block reset.
 await page.evaluate(id=>{const k='correspondence:'+id+':roll-resources:v1';const r=JSON.parse(localStorage.getItem(k)) || {wp:3,q:3,px:0};r.pending={origin:'tray',request:{attemptId:'other',label:'Tray',pool:1,difficulty:6},q:0,wp:1,corrected:{},status:'pending'};localStorage.setItem(k,JSON.stringify(r));},c.id);
 await page.reload();await click('#magicBtn');await click('#magicNew');assert.equal(await page.$('#magicResetQuestion'),null);
 // Loaded legacy flags do not make a draft dirty.
 await page.evaluate(id=>{const k='correspondence:'+id+':magic-console:v1';const m=JSON.parse(localStorage.getItem(k));m.exception=true;localStorage.setItem(k,JSON.stringify(m));},c.id);
 await page.reload();await click('#magicBtn');await click('#magicNew');assert.equal(await page.$('#magicResetQuestion'),null);
 // A continued ritual with rolls warns about archiving, and another edit dismisses the prompt.
 await page.evaluate(id=>{const k='correspondence:'+id+':magic-console:v1';const m=JSON.parse(localStorage.getItem(k));m.rolls=[{id:'prior'}];localStorage.setItem(k,JSON.stringify(m));},c.id);
 await page.reload();await click('#magicBtn');await click('#magicNew');assert.match(await page.$eval('#magicResetQuestion',e=>e.textContent),/Archive/);await set('[data-magic="description"]','Changed');assert.equal(await page.$('#magicResetQuestion'),null);
 await click('#magicNew');await click('#magicClose');await click('#magicBtn');assert.equal(await page.$('#magicResetQuestion'),null);
 assert.equal(await page.$eval('#magicConsole',e=>e.scrollWidth>e.clientWidth+1),false);assert.deepEqual(errors,[]);console.log('PASS fresh reset, cancellation, defaults, keyboard, narrow layout and refresh');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
