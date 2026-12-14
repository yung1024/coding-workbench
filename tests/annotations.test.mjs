import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
const env={};vm.runInNewContext(fs.readFileSync(new URL('../assets/annotation-core.js',import.meta.url),'utf8'),env);
const c=env.BC_ANNOTATION_CORE, plain=x=>JSON.parse(JSON.stringify(x));
const base=()=>({id:'ann-01234567-abcd',formatVersion:1,kind:'web-text',evidenceId:'C007',source:{path:'page.html',sha256:'a'.repeat(64),language:'zh',captureState:''},selector:plain(c.quote('甲 中文😀 内容 乙',2,9)),note:'',createdAt:'2026-10-18T00:00:00Z',updatedAt:'2026-10-18T00:00:00Z'});
test('试验实际调用使用独立存储空间，不读取正式或旧轮次身份',()=>{
  const config={storage:{prefix:'bc.platform.DEMO-01.v1.',format:'platform-blind-coding',legacy:{prefix:'old.'}}};let passed;
  const stop=Error('已读取存储配置');
  const sandbox={document:{getElementById:()=>({})},window:{BC_CONTEXT:{config},BC_RECORD_IDENTITY:{create:value=>{passed=value;throw stop;}}}};
  assert.throws(()=>vm.runInNewContext(fs.readFileSync(new URL('../assets/encoder.js',import.meta.url),'utf8'),sandbox),error=>error===stop);
  assert.equal(passed.storage.prefix,'bc.platform.DEMO-01.v1.annotation-trial.');assert.equal(passed.storage.legacy,undefined);
  assert.equal(config.storage.prefix,'bc.platform.DEMO-01.v1.');assert.equal(config.storage.legacy.prefix,'old.');
});
test('中文、emoji 与重复片段按上下文定位，明确采用 UTF-16 偏移',()=>{
  const full='甲 中文😀 内容 乙',q=c.quote(full,2,9);assert.equal(q.exact,'中文😀 内容');assert.equal(c.resolve(full,q),2);
  assert.equal(c.resolve('新增'+full,q),4);
  assert.equal(c.resolve(full+full,q),2); // Original verified position still wins.
  const ambiguous={...q,start:999,end:1006};assert.equal(c.resolve(full+full,ambiguous),null);
  assert.equal(c.resolve('原文已替换',q),null);
});
test('图片区域使用原图坐标，反向拖动得到相同矩形',()=>{
  assert.deepEqual(plain(c.box([400,600],[100,200])),[100,200,300,400]);
  const a=base();a.kind='image-region';a.source.page=1;a.selector={type:'rect',rect:[100,200,300,400],width:1200,height:3000};assert.equal(c.valid(a),true);
  a.selector.rect[2]=1300;assert.equal(c.valid(a),false);
});
test('PDF 原坐标在缩放、旋转及有偏移的页面视口中往返一致',()=>{
  for(const m of [[2,0,0,-2,14,1684],[0,1.5,1.5,0,-40,20],[-1,0,0,1,595,-80],[0,-3,-3,0,2400,1800]]){
    const rect=[50,100,200,60],q=c.quad(rect,c.inverse(m));
    c.bounds(q,m).forEach((x,i)=>assert.ok(Math.abs(x-rect[i])<1e-7));
  }
  assert.throws(()=>c.inverse([0,0,0,0,0,0]));
});
test('旧记录缺少标注仍可读，损坏字段和超量标注被拒绝',()=>{
  assert.equal(c.validList(undefined),true);assert.equal(c.validList([base()]),true);
  for(const mutate of [a=>a.source.sha256={},a=>a.selector.start=-1,a=>a.selector.prefix='x'.repeat(41),a=>a.selector.end=Infinity,a=>a.note='x'.repeat(2001),a=>a.kind='script',a=>a.createdAt='bad']){
    const a=base();mutate(a);assert.equal(c.valid(a),false);
  }
  assert.equal(c.validList([base(),base()]),false);assert.equal(c.validList(Array(201).fill(base())),false);
});
test('PDF文字与区域导入拒绝 NaN、无穷大和过量坐标',()=>{
  const a=base();a.kind='pdf-text';a.source.page=9;a.selector={type:'pdf-quads',width:595,height:842,exact:'目标',quads:[[10,20,40,20,40,50,10,50]]};assert.equal(c.valid(a),true);
  a.selector.quads[0][0]=NaN;assert.equal(c.valid(a),false);
  a.selector.quads=Array(301).fill([0,0,1,0,1,1,0,1]);assert.equal(c.valid(a),false);
});
test('全部平台标注阅读副件单独生成，原展示件保持且脚本满足 CSP 哈希',()=>{
  const context={window:{}};vm.runInNewContext(fs.readFileSync(new URL('../assets/annotation-sources.js',import.meta.url),'utf8'),context);
  const {viewers,sources}=context.window.BC_ANNOTATION_SOURCES;
  assert.equal(Object.keys(viewers).length,2);
  for(const [original,derived] of Object.entries(viewers)){
    const raw=fs.readFileSync(new URL('../'+original,import.meta.url));assert.equal(createHash('sha256').update(raw).digest('hex'),sources[original]);
    const html=fs.readFileSync(new URL('../'+derived,import.meta.url),'utf8');
    const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);assert.ok(scripts.length>=1);
    scripts.forEach(code=>assert.doesNotThrow(()=>new vm.Script(code)));
    for(const script of scripts)assert.ok(html.includes("'sha256-"+createHash('sha256').update(script).digest('base64')+"'"));
    assert.match(html,/connect-src 'none'/);assert.doesNotMatch(html,/<script[^>]+src=/);
  }
});
test('辅助网页按材料与原页隔离，中文和英文显示方式不改变材料身份',()=>{
  const a=base();a.source={path:'translations.html',sha256:'a'.repeat(64),view:'translation',language:'zh',page:9,mode:'zh'};
  const e={id:'C007',type:'PDF',pageCount:18,assets:[{path:'source.pdf'}],translation:{viewer:'translations.html'}};
  assert.equal(c.valid(a),true);assert.equal(c.belongs(a,e,{'translations.html':a.source.sha256}),true);
  assert.equal(c.sameTextSource(a.source,{...a.source,language:'en',mode:'en'}),true);
  assert.equal(c.sameTextSource(a.source,{...a.source,page:10}),false);
  assert.equal(c.sameTextSource(a.source,{...a.source,sha256:'old'}),true);
  assert.equal(c.belongs({...a,source:{...a.source,sha256:'old'}},e,{}),true);
  for(const change of [s=>s.page=19,s=>s.path='other.html',s=>s.mode='web']){
    const b=plain(a);change(b.source);assert.equal(c.belongs(b,e,{'translations.html':a.source.sha256}),false);
  }
  a.source.page=0;assert.equal(c.valid(a),false);
});
test('共用辅助阅读器只回显当前材料当前页，并拒绝旧加载消息',()=>{
  const source={path:'translations.html',sha256:'a'.repeat(64),view:'translation',language:'zh',page:9,mode:'zh'},a={...base(),source};
  const items=[a,{...a,id:'ann-other-material',evidenceId:'C011'},{...a,id:'ann-other-page',source:{...source,page:10}}],sent=[],events={};
  const frame={contentWindow:{postMessage:m=>sent.push(m)}},sandbox={window:{BC_ANNOTATION_CORE:c,BC_ANNOTATION_SOURCES:{viewers:{'translations.html':'trial.html'},sources:{}}},document:{querySelector:()=>null},URL,location:{href:'http://127.0.0.1/index.html'},crypto:{randomUUID:()=>String(sent.length)},getSelection:()=>null,addEventListener:(name,fn)=>events[name]=fn};
  vm.runInNewContext(fs.readFileSync(new URL('../assets/annotations.js',import.meta.url),'utf8'),sandbox);
  const api=sandbox.window.BC_ANNOTATIONS;api.configure({get:()=>({session:'TEST',variable:'A4-T',evidence:'C007',page:8,mode:'zh',language:'bilingual',annotations:items})});
  const url=api.prepareFrame(frame,source,'translations.html?page=9#section'),token=new URL(url,'http://127.0.0.1/').searchParams.get('annotationToken');assert.match(url,/#section$/);
  events.message({source:frame.contentWindow,data:{type:'BC_ANN_READY',token:'stale'}});assert.equal(sent.length,0);
  events.message({source:frame.contentWindow,data:{type:'BC_ANN_READY',token}});
  assert.deepEqual(plain(sent.find(x=>x.type==='BC_ANN_RENDER').items.map(x=>x.id)),[a.id]);
});
test('原生中文与英文 HTML 保留页序与语言，拒绝跨材料归属和未知网页类型',()=>{
  const a=base();a.source={path:'native.html',sha256:'b'.repeat(64),view:'html',language:'zh',page:1};
  const e={id:'C007',type:'HTML',assets:[{path:'native.html'}]};
  assert.equal(c.valid(a),true);assert.equal(c.belongs(a,e,{'native.html':a.source.sha256}),true);
  assert.equal(c.belongs(a,{...e,id:'OTHER'},{'native.html':a.source.sha256}),false);
  a.source.view='remote';assert.equal(c.valid(a),false);
});
function textHarness(languages){
  const sent=[],events={},timers=new Map(),highlights=new Map();let timerId=0,selectionRange,collapsed=false;
  const parent={postMessage:x=>sent.push(x)},nodes=[],blocks=[];
  const scope={parentElement:null,contains:n=>n===scope||nodes.includes(n)||blocks.includes(n)};
  for(const lang of languages){
    const element={parentElement:scope,hidden:false,contains:n=>n===node,scrollIntoView(){},getAttribute:()=>lang,closest:selector=>selector==='[lang]'?element:selector.startsWith('.immersive-translate-target-wrapper,')?null:selector.startsWith('script,')?null:element};
    const node={nodeType:3,data:lang==='zh-CN'?'中文段落😀':'English paragraph',parentElement:element};node.length=node.data.length;nodes.push(node);blocks.push(element);
  }
  function parts(r){
    const first=r.startContainer===scope?r.startOffset:nodes.indexOf(r.startContainer),last=r.endContainer===scope?r.endOffset-1:nodes.indexOf(r.endContainer);
    return nodes.flatMap((node,i)=>i<first||i>last?[]:[{node,start:r.startContainer===node?r.startOffset:0,end:r.endContainer===node?r.endOffset:node.length}]);
  }
  function range(){return {startContainer:nodes[0],startOffset:0,endContainer:nodes[0],endOffset:nodes[0].length,intersectsNode(node){return parts(this).some(p=>p.node===node&&p.end>p.start);},cloneRange(){return Object.assign(range(),this);},setStart(node,offset){this.startContainer=node;this.startOffset=offset;},setEnd(node,offset){this.endContainer=node;this.endOffset=offset;},setStartBefore(element){this.setStart(scope,blocks.indexOf(element));},setEndAfter(element){this.setEnd(scope,blocks.indexOf(element)+1);}};}
  selectionRange=range();
  const selection={rangeCount:1,get isCollapsed(){return collapsed;},getRangeAt:()=>selectionRange,toString:()=>parts(selectionRange).filter(p=>!p.node.parentElement.hidden).map(p=>p.node.data.slice(p.start,p.end)).join('\n'),removeAllRanges:()=>{collapsed=true;},addRange:r=>{selectionRange=r;collapsed=false;}};
  const doc={querySelector:()=>scope,createRange:range,createTreeWalker:()=>{let i=0;return {nextNode:()=>nodes[i++]};},addEventListener:(name,fn)=>events[name]=fn};
  const sandbox={window:{BC_ANNOTATION_CORE:c},URLSearchParams,location:{search:'?annotationToken=trial'},document:doc,NodeFilter:{SHOW_TEXT:4},CSS:{highlights},Highlight:class {constructor(...ranges){this.ranges=ranges;}},parent,setTimeout:fn=>{timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id),getSelection:()=>selection,getComputedStyle:el=>({display:el.hidden?'none':'block',visibility:'visible'}),addEventListener:(name,fn)=>events[name]=fn};
  vm.runInNewContext(fs.readFileSync(new URL('../assets/annotation-text.js',import.meta.url),'utf8'),sandbox);
  const message=data=>events.message({source:parent,data:{token:'trial',...data}});message({type:'BC_ANN_INIT'});
  return {nodes,blocks,scope,sent,events,highlights,message,select:(first,last=first,{start=0,end=nodes[last].length,elements=false}={})=>{selectionRange=range();selectionRange.setStart(elements?scope:nodes[first],elements?first:start);selectionRange.setEnd(elements?scope:nodes[last],elements?last+1:end);collapsed=false;},flush:()=>{for(const [id,fn] of [...timers]){timers.delete(id);fn();}},selected:()=>sent.filter(x=>x.type==='BC_ANN_SELECTED').at(-1),selection};
}
test('连续选区可以跨中英文，浏览器摘录和段落换行完整保留',()=>{
  const h=textHarness(['en','zh-CN','en']);h.select(0,2);h.events.pointerup({clientX:2,clientY:2});h.flush();
  const a=h.selected();assert.equal(a.language,'bilingual');assert.equal(a.selector.textStream,'dom-v1');
  assert.equal(a.selector.exact,h.nodes.map(n=>n.data).join(''));assert.equal(a.selector.selectedText,h.nodes.map(n=>n.data).join('\n'));
  const item=base();item.source={...item.source,language:'bilingual',view:'html',page:1};item.selector=plain(a.selector);assert.equal(c.valid(item),true);
  h.message({type:'BC_ANN_RENDER',items:[item],focus:item.id});const r=h.highlights.get('bc-annotations').ranges[0];assert.equal(r.startContainer,h.nodes[0]);assert.equal(r.endContainer,h.nodes[2]);
});
test('以浏览器最终整段选区为准，元素边界和selectionchange不沿用两字摘录',()=>{
  const h=textHarness(['zh-CN']);h.select(0,0,{end:2});h.events.pointerup({clientX:2,clientY:2});
  h.select(0,0,{elements:true});h.events.selectionchange();h.flush();
  assert.equal(h.selected().selector.exact,h.nodes[0].data);assert.equal(h.selected().selector.selectedText,h.selection.toString());
  h.message({type:'BC_ANN_EXPAND'});assert.equal(h.selected().selector.exact,h.nodes[0].data);
  h.select(0,0,{start:2,end:4});h.events.selectionchange();h.flush();assert.equal(h.selected().selector.exact,'段落');
});
test('选取整段同步真实浏览器选区，不只画出更大的高亮',()=>{
  const h=textHarness(['zh-CN']);h.select(0,0,{end:2});h.events.pointerup();h.flush();h.message({type:'BC_ANN_EXPAND'});
  assert.equal(h.selection.toString(),h.nodes[0].data);assert.equal(h.selected().selector.selectedText,h.selection.toString());assert.equal(h.selected().selector.exact,h.nodes[0].data);
});
test('新选区跳过隐藏译文，旧语言偏移标注仍能回显',()=>{
  const h=textHarness(['en','zh-CN','en']);h.blocks[1].hidden=true;h.select(0,2);h.events.pointerup();h.flush();assert.equal(h.selected().language,'en');assert.equal(h.selected().selector.exact,h.nodes[0].data+h.nodes[2].data);
  const old=base();old.source.language='zh';old.selector=plain(c.quote(h.nodes[1].data,0,h.nodes[1].length));h.message({type:'BC_ANN_RENDER',items:[old]});assert.equal(h.highlights.get('bc-annotations').ranges[0].startContainer,h.nodes[1]);
});
test('导入拒绝未知文字流、过长摘录和缺少浏览器摘录的混合选区',()=>{
  const a=base();a.source={...a.source,view:'translation',page:1,mode:'bilingual',language:'bilingual'};a.selector={...a.selector,textStream:'dom-v1',selectedText:'中文与English\n浏览器完整摘录'};assert.equal(c.valid(a),true);
  for(const mutate of [x=>x.selector.textStream='unknown',x=>x.selector.selectedText='x'.repeat(10001),x=>delete x.selector.selectedText,x=>{delete x.selector.selectedText;delete x.selector.textStream;}]){const b=plain(a);mutate(b);assert.equal(c.valid(b),false);}
});

test('PDF文字与待保存选区进入高亮层，图片和PDF区域仍进入原框选层',()=>{
  const source=fs.readFileSync(new URL('../assets/annotations.js',import.meta.url),'utf8');
  const paint=source.slice(source.indexOf('  function paint(){'),source.indexOf('  function attachSurface('));
  const layer=()=>({items:[],replaceChildren(){this.items=[];},append(x){this.items.push(x);}});
  const pdf={source:{path:'doc.pdf',sha256:'a',page:1},overlay:layer(),textOverlay:layer(),width:100,height:100,transform:[1,0,0,1,0,0]};
  const image={source:{path:'image.png',sha256:'b',page:1},overlay:layer(),textOverlay:null,width:100,height:100};
  const text={id:'text',kind:'pdf-text',source:pdf.source,selector:{quads:[[10,20,80,20,80,32,10,32]]}};
  const region={...text,id:'region',kind:'pdf-region'};
  const picture={id:'picture',kind:'image-region',source:image.source,selector:{rect:[5,10,25,30]}};
  const env={frameInfo:null,candidate:{...text,id:undefined},focus:'text',surfaces:new Map([['pdf',pdf],['image',image]]),list:()=>[text,region,picture],core:c,document:{createElement:()=>({style:{},setAttribute(){}})}};
  vm.runInNewContext(paint+'paint();',env);
  assert.equal(pdf.textOverlay.items.length,2);assert.match(pdf.textOverlay.items[0].className,/is-text is-active/);assert.match(pdf.textOverlay.items[1].className,/is-text is-candidate/);
  assert.equal(pdf.overlay.items.length,1);assert.doesNotMatch(pdf.overlay.items[0].className,/is-text/);
  assert.equal(image.overlay.items.length,1);assert.doesNotMatch(image.overlay.items[0].className,/is-text/);
  assert.equal(pdf.textOverlay.items[0].style.cssText,'left:10%;top:20%;width:70%;height:12%');
  env.candidate=text;env.paint();assert.equal(pdf.textOverlay.items.length,1);assert.equal(pdf.overlay.items.length,1);
});
