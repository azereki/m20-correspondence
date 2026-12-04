const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path'),puppeteer=require('puppeteer-core');
const EXT=path.resolve(__dirname,'../..'), BASE='https://azereki.github.io/m20-correspondence/sheets/';
(async()=>{const browser=await puppeteer.launch({executablePath:process.env.CHROME,headless:'new',args:['--no-sandbox','--no-proxy-server','--ignore-certificate-errors','--host-resolver-rules=MAP app.roll20.net 127.0.0.1:8443, MAP azereki.github.io 127.0.0.1:8443',`--disable-extensions-except=${EXT}`,`--load-extension=${EXT}`]});try{
 await browser.waitForTarget(t=>t.type()==='service_worker',{timeout:10000});
 const r20=await browser.newPage();await r20.goto('https://app.roll20.net/editor/');await r20.evaluate(()=>{window.__forced=[6,1,1];window.__posted=[];});
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(BASE);
 const c=JSON.parse(fs.readFileSync('sheet/characters/sample.json'));c.id='magic-e2e';c.arete=3;
 await page.evaluate(c=>localStorage.setItem('correspondence:char:'+c.id,JSON.stringify(c)),c);await page.goto(BASE+'sheet.html?id=magic-e2e');
 await page.waitForFunction(()=>document.querySelector('#link').classList.contains('ok'));await page.$eval('#magicBtn',e=>e.click());
 await page.waitForFunction(()=>document.querySelector('#magicContent [data-sphere-dot]'));
 const set=(sel,v)=>page.$eval(sel,(e,x)=>{e.value=x;e.dispatchEvent(new Event('change',{bubbles:true}));},v);
 await set('[data-magic="name"]','2e botch');await page.$eval('[data-sphere-dot="Life"][data-rank="2"]',e=>e.click());await page.$eval('#magicRoll',e=>e.click()); await r20.bringToFront();
 await page.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Status: botch'),{timeout:30000,polling:250});
 const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('correspondence:magic-e2e:magic-console:v1')));
 assert.deepEqual(stored.attempt.dice,[6,1,1]);assert.equal(stored.attempt.request.difficulty,5);assert.equal(stored.attempt.originalResult.meta.rules,'mage2');
 const posted=await r20.evaluate(()=>window.__posted);assert.ok(posted.some(x=>x.includes('BOTCH')));assert.ok(posted.some(x=>(x.match(/\[\[1d10/g)||[]).length===3));
 assert.deepEqual(errors,[]);console.log('PASS real extension and mock Roll20 preserve 2e botch and individual dice');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
