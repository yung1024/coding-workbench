import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
const code=fs.readFileSync(new URL('../assets/cloud-sync.js',import.meta.url),'utf8');
const copy=x=>JSON.parse(JSON.stringify(x));
const initial=()=>({taskId:'T',roundId:'R01',coderId:'coder',records:{},drafts:{},revision:0,ui:{}});
function harness({storage=new Map(),server={version:0,document:null},uid='user-1'}={}){
  const timers={setTimeout:()=>1,clearTimeout(){}},env={crypto:{randomUUID},navigator:{locks:{request:(_key,_opts,fn)=>fn({})}},...timers};
  vm.runInNewContext(code,env);const states=[],calls=[],receipts=new Map();let fail=null,changedUser=false,held=null;
  const api=async(path,options={})=>{
    if(path==='api/session')return {uid:changedUser?'other':uid,csrf:'csrf'};
    if(!options.method)return copy(server);
    calls.push(JSON.parse(options.body));if(held)await held;
    const flight=JSON.parse(options.body);
    if(receipts.has(flight.mutationId))return receipts.get(flight.mutationId);
    if(flight.base!==server.version)throw Object.assign(Error('conflict'),{status:412,data:{current:copy(server)}});
    server.version++;server.document=flight.document;server.savedAt='2026-10-21T08:00:00Z';
    const ack={version:server.version,savedAt:server.savedAt,clientRevision:flight.clientRevision,mutationId:flight.mutationId};receipts.set(flight.mutationId,ack);
    if(fail){const e=fail;fail=null;throw e;}return ack;
  };
  const disk={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
  const make=()=>env.BC_CLOUD_SYNC.create({key:'round',initial:initial(),uid,api,storage:disk,timers,validate:doc=>assert.equal(doc.coderId,'coder'),onChange:s=>states.push(copy(s))});
  return {make,states,calls,server,storage,disk,env,setFail:e=>fail=e,setOther:(value=true)=>changedUser=value,hold:()=>{let done;held=new Promise(r=>done=r);return()=>{held=null;done();};}};
}
test('本机先落盘，UI偏好不触发同步，草稿不自动完成',async()=>{
  const h=harness(),c=h.make();await c.open();await c.flush();let doc=c.read();doc.ui.zoom=200;c.save(doc);assert.equal(c.metadata().pending,false);
  doc.drafts.A={reason:'本地草稿',status:'draft'};assert.equal(c.save(doc),true);assert.match(h.storage.get('round'),/本地草稿/);assert.equal(h.server.document.drafts.A,undefined);await c.flush();assert.equal(h.server.document.drafts.A.status,'draft');assert.equal(c.metadata().pending,false);c.stop();
});
test('上传期间继续输入，旧回执不清除新编辑',async()=>{
  const h=harness(),c=h.make();await c.open();await c.flush();const doc=c.read();doc.drafts.A={reason:'第一版'};c.save(doc);const release=h.hold(),sending=c.flush();await new Promise(setImmediate);doc.drafts.A.reason='第二版';c.save(doc);release();await sending;assert.equal(c.metadata().pending,true);assert.equal(h.server.document.drafts.A.reason,'第一版');await c.flush();assert.equal(h.server.document.drafts.A.reason,'第二版');assert.equal(c.metadata().pending,false);c.stop();
});
test('服务器提交但回执丢失，重启按原请求重试，不误判冲突或重复写入',async()=>{
  const h=harness(),c=h.make();await c.open();await c.flush();const doc=c.read();doc.drafts.A={reason:'离线保护'};c.save(doc);h.setFail(Error('lost reply'));await c.flush();const version=h.server.version,mutation=h.calls.at(-1).mutationId;c.stop();const resumed=h.make();await resumed.open();await resumed.flush();assert.equal(h.calls.at(-1).mutationId,mutation);assert.equal(h.server.version,version);assert.equal(resumed.metadata().pending,false);resumed.stop();
});
test('跨设备冲突保留两份，用户明确采用本机后条件写入',async()=>{
  const h=harness(),c=h.make();await c.open();await c.flush();const doc=c.read();doc.drafts.A={reason:'local'};c.save(doc);h.server.version++;h.server.document.drafts.A={reason:'remote'};await c.flush();assert.equal(h.states.at(-1).phase,'conflict');assert.equal(c.read().drafts.A.reason,'local');assert.equal(c.remote().document.drafts.A.reason,'remote');assert.equal(c.resolve('local'),true);assert.ok([...h.storage.keys()].some(k=>k.includes('.conflict.')));await c.flush();assert.equal(h.server.document.drafts.A.reason,'local');c.stop();
});
test('换账号停止上传，本机内容仍保留',async()=>{
  const h=harness(),c=h.make();await c.open();await c.flush();const count=h.calls.length,doc=c.read();doc.drafts.A={reason:'secret'};c.save(doc);h.setOther();await c.flush();assert.equal(h.states.at(-1).phase,'auth');assert.equal(h.calls.length,count);assert.match(h.storage.get('round'),/secret/);c.stop();
});
test('容量不足返回失败；另一个编辑页或缺少锁时只读',async()=>{
  const h=harness(),c=h.make();await c.open();h.disk.setItem=()=>{throw Error('quota');};const doc=c.read();doc.drafts.A={reason:'保留在内存'};assert.equal(c.save(doc),false);assert.equal(c.read().drafts.A.reason,'保留在内存');c.stop();
  for(const locks of [undefined,{request:(_k,_o,fn)=>fn(null)}]){const x=harness();x.env.navigator.locks=locks;const readOnly=x.make();await readOnly.open();assert.equal(readOnly.editable(),false);assert.equal(readOnly.save(initial()),false);readOnly.stop();}
});
test('重新登录后返回服务器恢复文档，避免界面继续显示旧记录',async()=>{
  const h=harness();h.server.version=2;h.server.document=initial();h.server.document.drafts.A={reason:'remote'};h.setOther();const c=h.make();await c.open();assert.equal(h.states.at(-1).phase,'auth');h.setOther(false);const restored=await c.retry();assert.equal(restored.drafts.A.reason,'remote');assert.equal(c.read().drafts.A.reason,'remote');assert.equal(c.metadata().pending,false);c.stop();
});
test('明确采用空服务器版本时清空本机内容且保留原冲突备份',async()=>{
 const h=harness(),c=h.make();await c.open();await c.flush();const doc=c.read();doc.drafts.A={reason:'local'};c.save(doc);h.server.version=0;h.server.document=null;await c.flush();assert.equal(c.resolve('server'),true);assert.equal(c.read().drafts.A,undefined);assert.equal(c.metadata().pending,false);c.stop();
});

test('登录失效保留全部4项新记录，原账号返回后补传并清除旧报错',async()=>{
  const h=harness(),c=h.make();await c.open();await c.flush();h.setOther();
  const doc=c.read();for(let i=0;i<4;i++)doc.records['V'+i]={reason:'人工记录'+i,updatedAt:'2026-10-21T11:32:39.493Z'};
  doc.drafts.V0={reason:'未确认草稿',updatedAt:'2026-10-21T19:33:00+08:00'};
  doc.applicability={D1:{updatedAt:'2026-10-21T11:20:00Z'}};c.save(doc);await c.flush();
  assert.equal(h.states.at(-1).phase,'auth');assert.equal(c.metadata().pending,true);assert.equal(Object.keys(c.read().records).length,4);
  assert.equal(c.metadata().localUpdatedAt,doc.drafts.V0.updatedAt);assert.equal(c.metadata().lastSavedAt,'2026-10-21T08:00:00Z');
  h.setOther(false);await c.retry();assert.equal(h.states.at(-1).error,'');await c.flush();
  assert.equal(c.metadata().pending,false);assert.deepEqual(h.server.document.records,copy(doc.records));assert.deepEqual(h.server.document.drafts,copy(doc.drafts));c.stop();
});
test('上传回执被登录失效截断，重新登录仍重放原请求而不重复写入',async()=>{
  const h=harness(),c=h.make();await c.open();await c.flush();const doc=c.read();doc.drafts.A={reason:'待补传原文'};c.save(doc);
  h.setFail(Object.assign(Error('登录失效'),{status:401}));await c.flush();const version=h.server.version,mutation=h.calls.at(-1).mutationId;
  assert.equal(h.states.at(-1).phase,'auth');assert.equal(c.metadata().pending,true);await c.retry();await c.flush();
  assert.equal(h.calls.at(-1).mutationId,mutation);assert.equal(h.server.version,version);assert.equal(c.metadata().pending,false);c.stop();
});
test('上传期间的重复重试不改变阶段或重复请求',async()=>{
  const h=harness(),c=h.make();await c.open();await c.flush();const doc=c.read();doc.drafts.A={reason:'上传中'};c.save(doc);
  const release=h.hold(),sending=c.flush();await new Promise(setImmediate);const count=h.calls.length;await c.retry();
  assert.equal(h.states.at(-1).phase,'syncing');assert.equal(h.calls.length,count);release();await sending;assert.equal(c.metadata().pending,false);c.stop();
});

function transport(fetch){const env={AbortController,setTimeout,clearTimeout,fetch};vm.runInNewContext(code,env);return env.BC_CLOUD_SYNC;}
test('门户重定向或401明确要求登录，不跟随重定向提交保存内容',async()=>{
  for(const response of [{type:'opaqueredirect',status:0},{status:401}]){
    let sent;const api=transport(async(_path,options)=>{sent=options;return response;});
    await assert.rejects(api.request('api/coding/rounds/T/R',{method:'PUT',body:'个人记录'}),e=>e.status===401&&/重新登录/.test(e.message));
    assert.equal(sent.redirect,'manual');assert.equal(sent.credentials,'same-origin');
  }
});
test('网络失败、服务故障和不完整回执保持可重试，避免显示Load failed',async()=>{
  for(const [fetch,message] of [
    [async()=>{throw TypeError('Load failed');},/无法连接保存服务/],
    [async()=>({ok:false,status:503,headers:new Headers({'Content-Type':'text/html'})}),/HTTP 503/],
    [async()=>({ok:true,status:200,headers:new Headers({'Content-Type':'application/json'}),json:async()=>{throw SyntaxError('truncated');}}),/完整保存回执/]
  ])await assert.rejects(transport(fetch).request('api/session'),e=>e.status!==401&&message.test(e.message)&&/本机记录保留/.test(e.message));
});
test('保存请求超时会中止连接，并保留可重试语义',async()=>{
  let expire,cleared=false;const env={AbortController,setTimeout:(fn,ms)=>{assert.equal(ms,15000);expire=fn;return 1;},clearTimeout:()=>cleared=true,fetch:(_path,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('abort'))))};
  vm.runInNewContext(code,env);const sending=env.BC_CLOUD_SYNC.request('api/session');expire();
  await assert.rejects(sending,e=>!e.status&&/连接超时/.test(e.message)&&/本机记录保留/.test(e.message));assert.equal(cleared,true);
});
