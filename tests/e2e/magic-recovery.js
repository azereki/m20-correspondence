const assert=require('node:assert/strict'),fs=require('node:fs'),puppeteer=require('puppeteer-core');
const c=JSON.parse(fs.readFileSync('sheet/characters/sample.json'));
const html=fs.readFileSync('sheet/engine.html','utf8').replace('__CHARACTER__',JSON.stringify(c));
(async()=>{const browser=await puppeteer.launch({executablePath:process.env.CHROME});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept(d.type()==='prompt'?'8,8':undefined));
 await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith('https://recover.test/')?r.respond({contentType:'text/html',body:html}):r.abort());
 await page.evaluateOnNewDocument(()=>{addEventListener('message',e=>{const d=e.data;if(d?.source!=='correspondence:sheet')return;const reply=x=>postMessage({source:'correspondence:ext',type:'response',id:d.id,...x},'*');
 if(d.type==='hello')postMessage({source:'correspondence:ext',type:'hello',version:'0.6.0',features:['mage2']},'*');if(d.type==='status')reply({ok:true,connected:true,enabled:true});
 if(d.type==='rollStart'){localStorage.setItem('count',String(Number(localStorage.getItem('count'))+1));reply({ok:false,error:'Lost acknowledgement'});}
 });});
 const set=(sel,v)=>page.$eval(sel,(e,x)=>{e.value=x;e.dispatchEvent(new Event('change',{bubbles:true}));},v), click=sel=>page.$eval(sel,e=>e.click());
 await page.goto('https://recover.test/');await click('#magicBtn');await page.waitForFunction(()=>document.querySelector('#magicContent [data-sphere-dot]'));
 await set('[data-magic="name"]','Uncertain');await page.$eval('[data-sphere-dot="Life"][data-rank="2"]',e=>e.click());await set('[data-magic="q"]','1');
 await page.$eval('#magicRoll',e=>{e.click();e.click();});await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: uncertain'));
 await click('#magicNew');assert.match(await page.$eval('#magicMessage',e=>e.textContent),/Resolve the pending or unresolved/);assert.match(await page.$eval('#magicContent',e=>e.textContent),/Status: uncertain/);
 let ledger=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':roll-resources:v1')),c.id);assert.equal(ledger.q,3);assert.equal(await page.evaluate(()=>localStorage.getItem('count')),'1');
 await page.reload();await click('#magicBtn');await page.waitForFunction(()=>document.querySelector('#magicManual'));
 assert.equal(await page.evaluate(()=>localStorage.getItem('count')),'1');await click('#magicManual');
 await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: resolved'));
 ledger=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':roll-resources:v1')),c.id);assert.equal(ledger.q,2);assert.equal(ledger.pending,null);
 await page.reload();await click('#magicBtn');assert.equal(await page.evaluate(()=>localStorage.getItem('count')),'1');assert.match(await page.$eval('#magicContent',e=>e.textContent),/Status: resolved/);
 await click('#magicNew');await click('#magicResetAccept');const reset=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':magic-console:v1')),c.id);assert.equal(reset.status,'draft');assert.equal(reset.archives.length,1);assert.equal(reset.archives[0].name,'Uncertain');
 ledger=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':roll-resources:v1')),c.id);assert.equal(ledger.q,2);await page.reload();await click('#magicBtn');assert.match(await page.$eval('#magicContent',e=>e.textContent),/Earlier castings/);
 assert.deepEqual(errors,[]);console.log('PASS uncertain delivery, duplicate submission prevention and manual reconciliation');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
