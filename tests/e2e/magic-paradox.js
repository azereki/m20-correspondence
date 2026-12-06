const assert=require('node:assert/strict'), fs=require('node:fs'), puppeteer=require('puppeteer-core');
const c=JSON.parse(fs.readFileSync('sheet/characters/sample.json'));c.quintessence=19;c.paradox=0;
const html=fs.readFileSync('sheet/engine.html','utf8').replace('__CHARACTER__',JSON.stringify(c));
(async()=>{const browser=await puppeteer.launch({executablePath:process.env.CHROME});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith('https://paradox.test/')?r.respond({contentType:'text/html',body:html}):r.abort());
 await page.evaluateOnNewDocument(()=>{addEventListener('message',e=>{const d=e.data;if(d?.source!=='correspondence:sheet')return;const reply=x=>postMessage({source:'correspondence:ext',type:'response',id:d.id,...x},'*');
 if(d.type==='hello')postMessage({source:'correspondence:ext',type:'hello',version:'0.6.0',features:['mage2']},'*');if(d.type==='status')reply({ok:true,connected:true,enabled:true});
 if(d.type==='rollStart'){localStorage.setItem('req',JSON.stringify(d.request));reply({ok:true,rollId:d.request.attemptId,tab:1});}
 if(d.type==='rollResult'){const req=JSON.parse(localStorage.getItem('req'));reply({ok:true,state:'done',result:{dice:[8,8],meta:req,outcome:'success',text:'2 successes'}});}
 });});
 const set=(sel,v)=>page.$eval(sel,(e,x)=>{e.value=x;e.dispatchEvent(new Event('change',{bubbles:true}));},v), click=sel=>page.$eval(sel,e=>e.click());
 await page.goto('https://paradox.test/');await click('#magicBtn');await page.waitForFunction(()=>document.querySelector('#magicContent [data-sphere-dot]'));
 await set('[data-magic="name"]','Overflow');await page.$eval('[data-sphere-dot="Life"][data-rank="2"]',e=>e.click());await page.$eval('[data-classification="vulgar"]',e=>e.click());await page.$eval('[data-witnesses]',e=>e.click());await click('#magicRoll');
 await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: resolved'));await click('#magicRelease');
 await set('[data-magic="effectOutcome"]','success');await set('[data-magic="paradoxAmount"]','2');await click('#magicParadox');
 await page.waitForFunction(()=>document.querySelector('#magicMessage').textContent.includes('Track conflict'));
 let ledger=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':roll-resources:v1')),c.id);assert.equal(ledger,null);assert.equal(await page.$eval('#qNumTop',e=>e.textContent),'19');assert.equal(await page.$eval('#pxNum',e=>e.textContent),'0');
 await page.reload();await click('#magicBtn');await page.waitForFunction(()=>document.querySelector('#magicOverflow'));
 await click('#magicOverflow');await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('effect: 2'));
 ledger=await page.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':roll-resources:v1')),c.id);
 assert.equal(ledger.q,19);assert.equal(ledger.px,1);assert.equal(ledger.pxOverflow,1);assert.equal(Object.keys(ledger.paradoxAwards).length,1);
 assert.deepEqual(errors,[]);console.log('PASS pending Paradox survives refresh and explicit overflow preserves Quintessence');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
