const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('sheet/engine.html', 'utf8').split('/* COMBAT_MODEL_START */')[1].split('/* COMBAT_MODEL_END */')[0];
const model = vm.runInNewContext(source + '; CombatModel');
const plan = () => [8, 8, 7].map((fullPool, i) => ({ kind: 'attack', fullPool, allocation: [2, 2, 3][i], status: 'ready' }));
test('shared budget applies wounds once and retains over-allocation', () => {
 const actions = plan(); assert.equal(model.budget(actions, 0).suggested, 7);
 const b = model.budget(actions, -2); assert.equal(b.suggested, 5); assert.equal(b.over, 2);
 assert.equal(model.dice(actions[0], -2), 2);
});
test('completed allocations remain; reloads and exceptional actions are excluded', () => {
 const actions = plan(); actions[0].status = 'resolved';
 actions.push({kind:'reload',fullPool:0}, {kind:'attack',exceptional:true,fullPool:1});
 assert.equal(model.budget(actions, 0).allocated, 7); assert.equal(model.budget(actions, 0).suggested, 7);
});
test('exceptional actions apply wounds with adjustment; damage does not', () => {
 assert.equal(model.dice({kind:'attack',exceptional:true,fullPool:8,adjustment:1}, -2), 7);
 assert.equal(model.dice({kind:'damage',fullPool:5}, -2), 5);
});
test('reload respects capacity and reserve without guessing descriptive clip', () => {
 const w = {ammoCapacity:10,ammoLoaded:2,ammoReserve:3}; const r = model.reload(w);
 assert.equal(r.loaded,5); assert.equal(r.reserve,0); assert.equal(w.ammoLoaded,2);
 assert.throws(() => model.reload({clip:'10+1'}));
});
// Exercise the actual job handler with a deterministic roll executor.
const rollSource = fs.readFileSync('src/roll20.js', 'utf8');
function jobsHarness() {
 let listener, rolls = 0;
 const context = {
  document:{hidden:false},
  api:{runtime:{onMessage:{addListener(fn){ listener=fn; }}}},
  enqueue: fn => Promise.resolve().then(fn),
  doRoll: async request => { rolls++; return {text:'result',pool:request.pool}; },
  status:()=>({}), Date, JSON, Error,
 };
 const start=rollSource.indexOf('  var jobs = {}');
 vm.runInNewContext(rollSource.slice(start, rollSource.lastIndexOf('})();')),context);
 return {call(type,request){let response;listener({target:'roll20',type,request},null,r=>response=r);return response;},rolls:()=>rolls};
}
test('identical attempts execute once and completed results can be polled repeatedly', async () => {
 const h=jobsHarness();const request={attemptId:'test-attempt',pool:2};
 const first=h.call('rollStart',request); const second=h.call('rollStart',request);
 assert.equal(first.rollId,second.rollId);
 await new Promise(r=>setImmediate(r));
 assert.equal(h.rolls(),1);
 assert.equal(h.call('rollResult',{rollId:first.rollId}).state,'done');
 assert.equal(h.call('rollResult',{rollId:first.rollId}).state,'done');
 assert.equal(h.call('rollStart',{...request,pool:3}).ok,false);
 assert.equal(h.call('rollStart',{attemptId:'bad/id'}).ok,false);
});

test('schema preserves readable rule examples and explicit maneuver modifiers', () => {
 const schema=JSON.parse(fs.readFileSync('sheet/character.schema.json','utf8'));
 assert.match(schema.definitions.ratingGroup.description,/→/);
 assert.match(schema.properties.experience.properties.log.description,/Forces 1 → 2/);
 assert.equal(schema.properties.combat.properties.maneuvers.items.properties.difficultyModifier.type,'integer');
});
