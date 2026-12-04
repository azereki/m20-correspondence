const assert=require('node:assert/strict'),fs=require('node:fs'),puppeteer=require('puppeteer-core');
const c=JSON.parse(fs.readFileSync('sheet/characters/sample.json')),html=fs.readFileSync('sheet/engine.html','utf8').replace('__CHARACTER__',JSON.stringify(c));
(async()=>{const browser=await puppeteer.launch({executablePath:process.env.CHROME});try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setViewport({width:390,height:844});
 await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith('https://mobile.test/')?r.respond({contentType:'text/html',body:html}):r.abort());
 await page.evaluateOnNewDocument(()=>{addEventListener('message',e=>{const d=e.data;if(d?.source!=='correspondence:sheet')return;const reply=x=>postMessage({source:'correspondence:ext',type:'response',id:d.id,...x},'*');if(d.type==='hello')postMessage({source:'correspondence:ext',type:'hello',version:'0.6.0',features:['mage2']},'*');if(d.type==='status')reply({ok:true,connected:true,enabled:true});if(d.type==='rollStart'){localStorage.setItem('req',JSON.stringify(d.request));reply({ok:true,rollId:d.request.attemptId,tab:1});}if(d.type==='rollResult'){const req=JSON.parse(localStorage.getItem('req'));reply({ok:true,state:'done',result:{dice:[8,8],meta:req,outcome:'success',text:'success'}});}});});
 await page.goto('https://mobile.test/');await page.$eval('#magicBtn',e=>e.click());await page.waitForFunction(()=>document.querySelector('#magicContent [data-sphere-dot]'));
 for (const edition of ['20th','35th','tarot','awakened']) for (const mode of ['light','dark']) {
  await page.evaluate((ed,m)=>{document.querySelector('#themes [data-set="edition"] [data-v="'+ed+'"]').click();document.querySelector('#themes [data-set="mode"] [data-v="'+m+'"]').click();},edition,mode);
  assert.equal(await page.$eval('#magicConsole',e=>e.scrollWidth>e.clientWidth+1),false,edition+' '+mode);
  await page.$eval('[data-sphere-dot="Life"][data-rank="4"]',e=>e.click());
  assert.equal(await page.$eval('[data-sphere-dot="Life"][data-rank="4"]',e=>e.classList.contains('selected')&&!e.classList.contains('known')&&getComputedStyle(e,'::before').outlineStyle==='solid'),true,edition+' '+mode);
  await page.$eval('[data-sphere-dot="Life"][data-rank="4"]',e=>e.click());
 }
 await page.$eval('[data-sphere-dot="Life"][data-rank="2"]',e=>e.click());
 await page.type('[data-magic="name"]','Mobile effect');await page.click('#magicRoll');
 await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: resolved'),{timeout:5000});
 const overflow=await page.$eval('#magicConsole',e=>e.scrollWidth>e.clientWidth+1);assert.equal(overflow,false);assert.deepEqual(errors,[]);console.log('PASS narrow-screen Magic controls and one-click roll');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
