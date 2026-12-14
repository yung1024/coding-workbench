import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=name=>fs.readFileSync(new URL('../assets/'+name,import.meta.url),'utf8');
const keysEnv={window:{}};vm.runInNewContext(read('reader-keys.js'),keysEnv);
const command=keysEnv.window.BC_READER_KEYS.action;
const key=(extra={})=>({altKey:true,code:'Equal',key:'=',target:{closest:()=>null},...extra});

test('Win Alt与Mac Option的实际字符不同，仍按同一物理键位缩放',()=>{
  assert.equal(command(key({key:'='})),'in');
  assert.equal(command(key({key:'≠'})),'in');
  assert.equal(command(key({code:'Minus',key:'–'})),'out');
  assert.equal(command(key({code:'Digit0',key:'º'})),'fit');
  assert.equal(command(key({code:'NumpadAdd'})),'in');
  assert.equal(command(key({code:'NumpadSubtract'})),'out');
  assert.equal(command(key({shiftKey:true,key:'+'})),'in');
});

test('保留浏览器缩放、AltGr及输入法，输入框与可编辑正文不触发',()=>{
  for(const extra of [{altKey:false},{ctrlKey:true},{metaKey:true},{shiftKey:true,code:'Minus'},{isComposing:true},{defaultPrevented:true},{getModifierState:name=>name==='AltGraph'},{code:'KeyA'},{target:{isContentEditable:true}},{target:{closest:()=>({})}}])assert.equal(command(key(extra)),null);
});

test('滚轮仅接收Alt/Option纵向操作，普通滚动与浏览器缩放保持',()=>{
  const wheel=extra=>key({type:'wheel',deltaX:0,deltaY:-100,...extra});
  assert.equal(command(wheel()),'in');assert.equal(command(wheel({deltaY:100})),'out');
  assert.equal(command(wheel({deltaMode:1,deltaY:-3})),'in');
  for(const extra of [{altKey:false},{ctrlKey:true},{metaKey:true},{shiftKey:true},{deltaY:0},{deltaY:NaN},{deltaY:Infinity},{deltaX:200},{target:{closest:()=>({})}},{getModifierState:name=>name==='AltGraph'}])assert.equal(command(wheel(extra)),null);
});

test('连续触控板事件限速，期间仍阻止滚动，普通滚轮不被拦截',()=>{
  const env={window:{}};vm.runInNewContext(read('reader-keys.js'),env);
  const sent=[],prevented=[],wheel=(timeStamp,extra={})=>env.window.BC_READER_KEYS.wheel(key({type:'wheel',deltaY:-2,timeStamp,preventDefault:()=>prevented.push(timeStamp),...extra}),action=>sent.push(action));
  wheel(0);wheel(20);wheel(80);wheel(120,{deltaY:3});
  assert.deepEqual(sent,['in','out']);assert.deepEqual(prevented,[0,20,80,120]);
  wheel(240,{altKey:false});assert.equal(sent.length,2);assert.equal(prevented.length,4);
});

test('缩放复用PDF和原图控件，网页按25%步进并保留原位置',()=>{
  const source=read('encoder.js'),fn=source.slice(source.indexOf('  function zoomEvidence('),source.indexOf('  function renderAsset('));
  const nodes={},sent=[],env={view:'coding',zoom:100,root:{classList:{contains:()=>false}},$:s=>nodes[s],rememberViewer:()=>sent.push('remember'),toast:()=>{},window:{BC_ANNOTATIONS:{setZoom:value=>{sent.push(value);return true;}}}};
  vm.runInNewContext(fn,env);
  nodes['[data-pdf="larger"]']={click:()=>sent.push('pdf')};assert.equal(env.zoomEvidence('in'),true);assert.equal(sent.at(-1),'pdf');
  delete nodes['[data-pdf="larger"]'];nodes['#zoom-out']={click:()=>sent.push('image')};env.zoomEvidence('out');assert.equal(sent.at(-1),'image');
  delete nodes['#zoom-out'];nodes['#archive-frame,#translation-frame,#local-html-frame']={};
  env.zoomEvidence('in');assert.equal(env.zoom,125);assert.equal(sent.at(-2),125);
  env.zoomEvidence('fit');assert.equal(env.zoom,100);
  env.zoom=50;env.zoomEvidence('out');assert.equal(env.zoom,50);
  env.zoom=400;env.zoomEvidence('in');assert.equal(env.zoom,400);
  nodes['#archive-zoom']={value:'native',onchange:()=>sent.push('fit-layout')};env.zoom=175;env.zoomEvidence('fit');assert.equal(env.zoom,100);assert.equal(nodes['#archive-zoom'].value,'fit');assert.ok(sent.includes('fit-layout'));
  nodes['#annotation-candidate']={};const before=sent.length;assert.equal(env.zoomEvidence('in'),false);assert.equal(sent.length,before);
  delete nodes['#annotation-candidate'];nodes['dialog[open]']={};assert.equal(env.zoomEvidence('in'),false);
  delete nodes['dialog[open]'];env.view='review';assert.equal(env.zoomEvidence('in'),false);
});

test('跨阅读框快捷键只接受当前副件与令牌，不接收旧消息或未知命令',()=>{
  const events={},sent=[],zooms=[],frame={contentWindow:{postMessage:m=>sent.push(m)}};
  const env={window:{BC_ANNOTATION_CORE:{},BC_ANNOTATION_SOURCES:{sources:{},viewers:{'page.html':'trial/page.html'}}},document:{querySelector:()=>null},URL,location:{href:'http://localhost/index.html'},crypto:{randomUUID:()=> 'new-token'},getSelection:()=>null,addEventListener:(name,fn)=>events[name]=fn};
  vm.runInNewContext(read('annotations.js'),env);
  const api=env.window.BC_ANNOTATIONS;
  api.configure({get:()=>({session:'TEST',variable:'A1-G',evidence:'C009',page:0,mode:'archive',language:'original',zoom:150,annotations:[]}),zoom:a=>zooms.push(a)});
  api.prepareFrame(frame,{path:'page.html'},'page.html');
  const packet=(type,extra={},source=frame.contentWindow)=>events.message({source,data:{type,token:'new-token',...extra}});
  assert.equal(api.setZoom(125),false);
  packet('BC_ANN_READY');assert.equal(sent.find(x=>x.type==='BC_ANN_INIT').zoom,150);
  packet('BC_ANN_ZOOM_REQUEST',{action:'in',token:'old'});packet('BC_ANN_ZOOM_REQUEST',{action:'in'},{});packet('BC_ANN_ZOOM_REQUEST',{action:'unknown'});assert.equal(zooms.length,0);
  packet('BC_ANN_ZOOM_REQUEST',{action:'in'});assert.deepEqual(zooms,['in']);
  assert.equal(api.setZoom(175),true);assert.equal(sent.at(-1).type,'BC_ANN_ZOOM');assert.equal(sent.at(-1).zoom,175);
  assert.equal(api.setZoom(401),false);assert.equal(api.setZoom(NaN),false);
});

test('派生网页缩放保留当前阅读位置，校验范围且不修改原件正文',()=>{
  const events={},sent=[],body={style:{zoom:'0.5',width:'1000px'},scrollWidth:1000},parent={postMessage:m=>sent.push(m)};
  const env={window:{BC_READER_KEYS:keysEnv.window.BC_READER_KEYS,BC_ARCHIVE_META:{},BC_ANNOTATION_CORE:{}},document:{body,documentElement:{scrollWidth:1000},addEventListener:(name,fn)=>events[name]=fn,querySelector:()=>body},URLSearchParams,location:{search:'?annotationToken=current&zoom=fit'},parent,innerWidth:500,scrollY:100,scrollX:0,CSS:{highlights:new Map()},Highlight:class{},getSelection:()=>null,addEventListener:(name,fn)=>events[name]=fn,scrollTo:(x,y)=>{env.scrollX=x;env.scrollY=y;}};
  vm.runInNewContext(read('annotation-text.js'),env);
  const message=data=>events.message({source:parent,data:{token:'current',...data}});
  message({type:'BC_ANN_INIT',zoom:100});assert.equal(body.style.zoom,'0.5');
  message({type:'BC_ANN_ZOOM',zoom:150});assert.equal(body.style.zoom,'0.75');assert.equal(env.scrollY,150);
  message({type:'BC_ANN_ZOOM',zoom:100});assert.equal(body.style.zoom,'0.5');assert.equal(env.scrollY,100);
  message({type:'BC_ANN_ZOOM',zoom:500});assert.equal(body.style.zoom,'0.5');
  message({type:'BC_ANN_ZOOM',zoom:200,token:'old'});assert.equal(body.style.zoom,'0.5');
  let prevented=false;events.keydown(key({key:'≠',preventDefault:()=>{prevented=true;}}));assert.equal(prevented,true);assert.equal(sent.at(-1).type,'BC_ANN_ZOOM_REQUEST');assert.equal(sent.at(-1).action,'in');
  events.wheel(key({type:'wheel',deltaY:100,timeStamp:0,preventDefault:()=>{prevented=true;}}));assert.equal(sent.at(-1).type,'BC_ANN_ZOOM_REQUEST');assert.equal(sent.at(-1).action,'out');
  assert.equal(body.style.width,'1000px');
});
