const assert=require('node:assert/strict'), fs=require('node:fs'), puppeteer=require('puppeteer-core');
const c=JSON.parse(fs.readFileSync('sheet/characters/sample.json'));
const html=fs.readFileSync('sheet/engine.html','utf8').replace('__CHARACTER__',JSON.stringify(c));
(async()=>{const browser=await puppeteer.launch({executablePath:process.env.CHROME});try {
 const page=await browser.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith('https://ritual.test/')?r.respond({contentType:'text/html',body:html}):r.abort());
 await page.evaluateOnNewDocument(()=>{addEventListener('message',e=>{const d=e.data;if(d?.source!=='correspondence:sheet')return;const reply=x=>postMessage({source:'correspondence:ext',type:'response',id:d.id,...x},'*');
 if(d.type==='hello')postMessage({source:'correspondence:ext',type:'hello',version:'0.6.0',features:['mage2']},'*');if(d.type==='status')reply({ok:true,connected:true,enabled:true});
 if(d.type==='rollStart'){localStorage.setItem('req',JSON.stringify(d.request));reply({ok:true,rollId:d.request.attemptId,tab:1});}
 if(d.type==='rollResult'){const req=JSON.parse(localStorage.getItem('req'));reply({ok:true,state:'done',result:{dice:JSON.parse(localStorage.getItem('faces')||'[8,8]'),meta:req,outcome:'success',text:'success'}});}
 });});
 const set=async(sel,v)=>page.$eval(sel,(e,x)=>{e.value=x;e.dispatchEvent(new Event('change',{bubbles:true}));},v);
 const click=async(sel)=>page.$eval(sel,e=>e.click()); const text=async()=>page.$eval('#magicContent',e=>e.textContent);
 await page.goto('https://ritual.test/');await click('#magicBtn');await page.waitForFunction(()=>document.querySelector('#magicContent [data-sphere-dot]'));
 await set('[data-magic="name"]','Ritual');await page.$eval('[data-sphere-dot="Life"][data-rank="2"]',e=>e.click());await click('[data-magic="extended"]');
 await set('[data-magic="q"]','1');await set('[data-magic="qDuration"]','carry');await click('[data-magic=\"autoWP\"]');await set('[data-magic="turn"]','turn 1');
 await click('#magicRoll');await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: resolved'));
 let req=await page.evaluate(()=>JSON.parse(localStorage.getItem('req')));assert.equal(req.willpower,false);assert.equal(req.difficulty,4);
 assert.match(await text(),/Accumulated successes: 3/);
 await click('#magicContinue');await click('[data-magic="autoWP"]');await set('[data-magic="turn"]','turn 2');await click('[data-magic="autoWP"]');await page.evaluate(()=>localStorage.setItem('faces','[1,1]'));
 assert.match(await page.$eval('#magicCalculation',e=>e.textContent),/calculated difficulty 4/);
 await click('#magicRoll');await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: botch'));
 await click('#magicMitigate');await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: mitigated'));
 assert.match(await text(),/Accumulated successes: 2/);let ledger=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':roll-resources:v1')),c.id);
 assert.equal(ledger.q,2);assert.equal(ledger.wp,4);
 await page.reload();await click('#magicBtn');assert.match(await text(),/Status: mitigated/);await click('#magicConfirmBotch');await set('[data-magic="paradoxAmount"]','0');await click('#magicParadox');await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('roll:'));await click('#magicAfterMitigation');assert.match(await text(),/calculated difficulty 4/);
 assert.deepEqual(errors,[]);console.log('PASS ritual carry, raw botch, mitigation, spending and refresh');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
