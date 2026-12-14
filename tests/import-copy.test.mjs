import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../assets/encoder.js',import.meta.url),'utf8');
const fn=source.slice(source.indexOf('  function importToSession('),source.indexOf('  function prepareTransfer('));
const clone=x=>JSON.parse(JSON.stringify(x));
function env(){const result={state:{coderId:'owner',roundId:'NEW'},now:()=> '2026-10-22T00:00:00Z'};vm.runInNewContext(fn,result);return result;}
const original=()=>({schemaVersion:2,coderId:'A',roundId:'R01',records:{P:{codes:['CODE'],status:'completed',humanConfirmedAt:'old',confirmedAt:'old',annotations:[{id:'ann-1',source:{sha256:'old'}}]}},drafts:{Q:{status:'draft',humanConfirmedAt:'old'}},syncInfo:{serverVersion:11}});
test('不同账号或轮次均复制到当前身份，来源和原标注保留，人工状态重置',()=>{
 for(const change of [()=>{},x=>x.coderId='owner',x=>x.roundId='NEW']){
  const input=original();change(input);const before=clone(input),e=env();
  const copied=e.importToSession(clone(input),input);
  assert.equal(copied.coderId,'owner');assert.equal(copied.roundId,'NEW');
  assert.equal(copied.importSource.coderId,input.coderId);assert.equal(copied.importSource.roundId,input.roundId);
  assert.equal(copied.importSource.independentBlindCoding,false);
  assert.equal(copied.records.P.status,'review');assert.equal(copied.records.P.humanConfirmedAt,null);
  assert.equal(copied.records.P.confirmedAt,null);assert.equal(copied.drafts.Q.status,'draft');
  assert.equal(copied.drafts.Q.humanConfirmedAt,null);assert.equal(copied.syncInfo,undefined);
  assert.deepEqual(copied.records.P.annotations,input.records.P.annotations);assert.deepEqual(input,before);
 }
});
test('本人同轮次恢复保留人工确认，旧版原始快照保留来源身份',()=>{
 const e=env(),input=original();input.coderId='owner';input.roundId='NEW';
 assert.deepEqual(e.importToSession(clone(input),input),input);
 const old={schemaVersion:1,coderId:'A',roundId:'R01'},converted={coderId:'owner',roundId:'NEW',legacySnapshot:clone(old),records:{P:{status:'completed'}}};
 const copied=e.importToSession(converted,old);assert.deepEqual(copied.legacySnapshot,old);
 assert.equal(copied.records.P.status,'completed');assert.equal(copied.importSource.coderId,'A');
});
