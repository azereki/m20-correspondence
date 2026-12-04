const assert=require('node:assert/strict'),fs=require('node:fs'),puppeteer=require('puppeteer-core');
const base=JSON.parse(fs.readFileSync('sheet/characters/sample.json')),engine=fs.readFileSync('sheet/engine.html','utf8');
(async()=>{const browser=await puppeteer.launch({executablePath:process.env.CHROME});try{
 async function open(path='/') {const p=await browser.newPage();await p.setRequestInterception(true);p.on('request',r=>{if(!r.url().startsWith('https://views.test/'))return r.abort();const c=path==='/other'?{...base,id:'other',name:'Other',spheres:{}}:base;return r.respond({contentType:'text/html',body:engine.replace('__CHARACTER__',JSON.stringify(c))});});await p.goto('https://views.test'+path);await p.$eval('#magicBtn',e=>e.click());return p;}
 const a=await open(),b=await open();await a.waitForFunction(()=>document.querySelector('#magicContent [data-sphere-dot]'),{polling:250});await b.waitForFunction(()=>document.querySelector('#magicContent').textContent.includes('Read-only'),{polling:250});
 await a.$eval('[data-magic="name"]',e=>{e.value='First mage';e.dispatchEvent(new Event('change',{bubbles:true}));});await b.waitForFunction(()=>document.querySelector('[data-magic="name"]')?.value==='First mage',{polling:250});
 const other=await open('/other');assert.equal(await other.$eval('[data-magic="name"]',e=>e.value),''); assert.equal(await other.$$eval('[data-sphere-dot]',e=>e.length),45);await other.close();
 await a.close();await b.waitForFunction(()=>!document.querySelector('#magicContent').textContent.includes('Read-only'),{polling:250});
 await b.$eval('[data-magic="name"]',e=>{e.value='After handoff';e.dispatchEvent(new Event('change',{bubbles:true}));});
 const saved=await b.evaluate(id=>JSON.parse(localStorage.getItem('correspondence:'+id+':magic-console:v1')),base.id);assert.equal(saved.name,'After handoff');
 console.log('PASS Magic character isolation, read-only second view and lock handoff');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
