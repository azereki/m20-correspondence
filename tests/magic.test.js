const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('sheet/engine.html','utf8').split('/* MAGIC_MODEL_START */')[1].split('/* MAGIC_MODEL_END */')[0];
const m = vm.runInNewContext(src + '; MagicModel');
test('2e classifications use selected Sphere ranks', () => {
 for (const [type,base] of [['coincidental',5],['vulgar',6],['witnessed',7]]) assert.equal(m.difficulty({Forces:2,Life:1},type,[],0).base,base);
});
test('modifier cap, floor and limited Quintessence benefit are visible', () => {
 const r=m.difficulty({Life:1},'coincidental',[{value:-2}],3);
 assert.equal(r.rawModifier,-5); assert.equal(r.modifier,-3); assert.equal(r.calculated,3); assert.equal(r.qBenefit,0); assert.equal(r.limited,true);
 assert.equal(m.difficulty({Life:5},'witnessed',[{value:3}],0).calculated,13);
 assert.equal(m.difficulty({Life:2},'vulgar',[],1).qBenefit,1);
});
test('raw botch remains distinct from an automatic-success adjustment', () => {
 const r=m.rawOutcome([1,2],6); assert.equal(r.outcome,'botch'); assert.equal(r.successes,0);
 assert.equal(m.rawOutcome([1,6],6).outcome,'failure');
 assert.equal(m.rawOutcome([1,1,6],6).outcome,'botch');
});
test('Mage 2e successes suggest zero coincidental or one vulgar Paradox', () => {
 for (const [category,amount] of [['coincidental',0],['vulgar',1],['witnessed',1]]) {
  assert.equal(m.paradox(category,3,'success').amount,amount);
  assert.equal(m.paradox(category,3,'success',{ritualRolls:4}).amount,amount);
 }
});
test('Mage 2e botches apply the casting classification and actual ritual rolls', () => {
 for (const [category,base] of [['coincidental',3],['vulgar',4],['witnessed',8]]) {
  assert.equal(m.paradox(category,3,'botch').amount,base);
  assert.equal(m.paradox(category,3,'botch',{ritualRolls:1}).extra,0);
  const ritual=m.paradox(category,3,'botch',{ritualRolls:3});
  assert.equal(ritual.base,base);
  assert.equal(ritual.extra,2);
  assert.equal(ritual.amount,base+2);
 }
});
test('ordinary failures and mitigated botches require a Storyteller amount', () => {
 assert.equal(m.paradox('vulgar',3,'failure',{ritualRolls:3}),null);
 assert.equal(m.paradox('witnessed',3,'botch',{ritualRolls:3,mitigated:true}),null);
});
