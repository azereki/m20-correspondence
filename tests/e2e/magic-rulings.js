const assert=require('node:assert/strict'),fs=require('node:fs'),puppeteer=require('puppeteer-core');
const c=JSON.parse(fs.readFileSync('sheet/characters/sample.json'));
const html=fs.readFileSync('sheet/engine.html','utf8').replace('__CHARACTER__',JSON.stringify(c));
(async()=>{const browser=await puppeteer.launch({executablePath:process.env.CHROME});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith('https://rulings.test/')?r.respond({contentType:'text/html',body:html}):r.abort());
 await page.evaluateOnNewDocument(()=>{addEventListener('message',e=>{const d=e.data;if(d?.source!=='correspondence:sheet')return;const reply=x=>postMessage({source:'correspondence:ext',type:'response',id:d.id,...x},'*');if(d.type==='hello')postMessage({source:'correspondence:ext',type:'hello',version:'0.6.0',features:['mage2']},'*');if(d.type==='status')reply({ok:true,connected:true,enabled:true});if(d.type==='rollStart'){localStorage.setItem('req',JSON.stringify(d.request));reply({ok:true,rollId:d.request.attemptId,tab:1});}if(d.type==='rollResult'){const req=JSON.parse(localStorage.getItem('req'));reply({ok:true,state:'done',result:{dice:[8,8],meta:req,outcome:'failure',text:'failure'}});}});});
 const set=(sel,v)=>page.$eval(sel,(e,x)=>{e.value=x;e.dispatchEvent(new Event('change',{bubbles:true}));},v),click=sel=>page.$eval(sel,e=>e.click());
 await page.goto('https://rulings.test/');await click('#magicBtn');await page.waitForFunction(()=>document.querySelector('#magicContent [data-sphere-dot]'));
 await set('[data-magic="name"]','High threshold');await page.$eval('[data-sphere-dot="Life"][data-rank="5"]',e=>e.click());await page.$eval('[data-magic="category"][value="witnessed"]',e=>e.click());await click('#magicAddMod');await set('[data-mod-value="0"]','3');
 assert.match(await page.$eval('#magicCalculation',e=>e.textContent),/difficulty 13/);await click('#magicRoll');assert.match(await page.$eval('#magicMessage',e=>e.textContent),/exceeds/);
 await click('[data-magic="exception"]');await click('#magicRoll');assert.match(await page.$eval('#magicMessage',e=>e.textContent),/difficulty from 3 to 10/);
 await set('[data-magic="actualDifficulty"]','9');await set('[data-magic="successRequirement"]','2');assert.match(await page.$eval('#magicCalculation',e=>e.textContent),/actual difficulty 9.*requirement 2/);
 await click('#magicRoll');await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: resolved'));
 const x=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':magic-console:v1')),c.id);assert.equal(x.attempt.request.difficulty,9);assert.equal(x.attempt.calculation.calculated,13);assert.equal(x.attempt.settings.successRequirement,2);assert.equal(x.attempt.settings.exception,true);
 assert.deepEqual(errors,[]);console.log('PASS Sphere exception and unsupported-difficulty Storyteller ruling');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
