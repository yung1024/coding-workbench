import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code=fs.readFileSync(new URL('../assets/annotations.js',import.meta.url),'utf8');
const coreEnv={};vm.runInNewContext(fs.readFileSync(new URL('../assets/annotation-core.js',import.meta.url),'utf8'),coreEnv);
const functions=code.slice(code.indexOf('  function offer('),code.indexOf('  function refresh('))+
  code.slice(code.indexOf('  function attachSurface('),code.indexOf('  function prepareFrame('));
const clone=value=>JSON.parse(JSON.stringify(value));

function harness(){
  const nodes=new Map(),events=new Map(),timers=new Map(),pending=[],focused=[],messages=[];let serial=0,selection=null,cards=0;
  const listen=(key,fn)=>{if(!events.has(key))events.set(key,new Set());events.get(key).add(fn);};
  const unlisten=(key,fn)=>events.get(key)?.delete(fn);
  function node(tag='div'){
    let html='';const element={tag,value:'',checkedCodes:[],classList:{remove(){},toggle(){}},setAttribute(){},replaceChildren(){},remove(){if(this.id)nodes.delete('#'+this.id);},append(child){if(child.id)nodes.set('#'+child.id,child);},
      addEventListener(){},querySelectorAll(){return (nodes.get('#annotation-linked-options')?.checkedCodes||[]).map(value=>({value}));},
      getBoundingClientRect:()=>({left:0,top:0,width:600,height:800}),focus(){focused.push(this.id);}};
    Object.defineProperty(element,'innerHTML',{get:()=>html,set:value=>{html=value;if(tag==='section'){cards++;for(const [,id] of value.matchAll(/id="([^"]+)"/g)){const child=node();child.id=id;nodes.set('#'+id,child);}}element.checkedCodes=[...value.matchAll(/name="annotation-linked-code" value="([^"]+)" checked/g)].map(match=>match[1]);}});
    return element;
  }
  const root=node();nodes.set('#blind-encoder',root);
  const env={core:coreEnv.BC_ANNOTATION_CORE,surfaces:new Map(),candidate:null,expandedFields:null,drawMode:false,context:()=>({session:'TEST',variable:'A1-G',evidence:'PDF',annotations:[]}),stamp:()=> 'current-page',clear(){},stopDrawing(){},paint(){},$:selector=>nodes.get(selector)||null,
    esc:String,label:()=> 'PDF文字',locationLabel:()=> '物理页1',excerpt:annotation=>annotation.selector.exact,crypto:{randomUUID:()=> 'ann-test-'+(++serial)},
    options:{variables:[{id:'A1-G',title:'测试观测点',options:[{value:'A1-G2',definition:'测试选项'}]}],pending:value=>pending.push(clone(value)),message:value=>messages.push(value)},
    document:{createElement:node,addEventListener:(name,fn)=>listen('document:'+name,fn),removeEventListener:(name,fn)=>unlisten('document:'+name,fn)},
    getSelection:()=>selection,setTimeout:fn=>{timers.set(++serial,fn);return serial;},clearTimeout:id=>timers.delete(id)};
  vm.runInNewContext(functions,env);
  const textNode={},layer={contains:value=>value===textNode};
  const sheet={...node(),querySelector:()=>layer,addEventListener:(name,fn)=>listen('sheet:'+name,fn),removeEventListener:(name,fn)=>unlisten('sheet:'+name,fn)};
  env.attachSurface({element:sheet,width:600,height:800,image:false,transform:[1,0,0,1,0,0],source:{path:'test.pdf',sha256:'a'.repeat(64),page:1,language:'original'}});
  const dispatch=(key,extra={})=>{for(const fn of [...(events.get(key)||[])])fn({button:0,pointerId:1,isPrimary:true,...extra});};
  const flush=()=>{for(const [id,fn] of [...timers]){timers.delete(id);fn();}};
  const select=text=>{selection={rangeCount:1,isCollapsed:!text,toString:()=>text,getRangeAt:()=>({startContainer:textNode,endContainer:textNode,getClientRects:()=>[{left:20,top:30,width:text.length*10,height:16}]})};};
  return {env,dispatch,flush,select,pending,focused,messages,nodes,cards:()=>cards,candidate:()=>clone(env.candidate),
    fields(note){nodes.get('#annotation-note').value=note;nodes.get('#annotation-variable').value='A1-G';nodes.get('#annotation-linked-options').checkedCodes=['A1-G2'];}};
}

test('PDF慢拖只保留原生选区，松开后才显示最终文字，确认卡不抢焦点',()=>{
  const h=harness();h.dispatch('sheet:pointerdown');
  for(const text of ['目','目标','目标与任务\n下一行内容']){h.select(text);h.dispatch('document:selectionchange');h.flush();assert.equal(h.candidate(),null);}
  h.dispatch('sheet:pointerup');h.flush();assert.equal(h.candidate(),null);
  h.dispatch('document:pointerup');h.flush();assert.equal(h.candidate().selector.exact,'目标与任务\n下一行内容');assert.equal(h.pending.length,1);assert.deepEqual(h.focused,[]);
});

test('拖选在页外松开也能完成，其他指针不提前结束当前拖选',()=>{
  const h=harness();h.dispatch('sheet:pointerdown');h.select('页外松开仍保存最终选区');
  h.dispatch('document:pointerup',{pointerId:2});h.dispatch('document:selectionchange');h.flush();assert.equal(h.candidate(),null);
  h.dispatch('document:pointerup');h.flush();assert.equal(h.candidate().selector.exact,'页外松开仍保存最终选区');
});

test('普通单击不建标注，浏览器真实选中的单字、词和整段仍有效',()=>{
  const click=harness();click.dispatch('sheet:pointerdown');click.select('');click.dispatch('document:selectionchange');click.dispatch('document:pointerup');click.flush();assert.equal(click.candidate(),null);
  for(const text of ['字','word','浏览器选中的完整段落']){const h=harness();h.dispatch('sheet:pointerdown');h.select(text);h.dispatch('document:pointerup');h.flush();assert.equal(h.candidate().selector.exact,text);}
});

test('重复选区不重建卡片或备注，主动调整范围时保留归属、关联及备注',()=>{
  const h=harness();h.select('原始选区');h.dispatch('sheet:keyup');h.flush();h.fields('保留我写的判断依据');
  for(const event of ['document:selectionchange','sheet:keyup']){h.dispatch(event);h.flush();}
  assert.equal(h.cards(),1);assert.equal(h.pending.length,1);assert.equal(h.nodes.get('#annotation-note').value,'保留我写的判断依据');
  h.dispatch('sheet:pointerdown');h.select('重新调整后的完整选区');h.dispatch('document:pointerup');h.flush();
  assert.equal(h.candidate().selector.exact,'重新调整后的完整选区');assert.equal(h.nodes.get('#annotation-note').value,'保留我写的判断依据');assert.deepEqual(h.pending.at(-1).annotation.linkedCodes,['A1-G2']);assert.equal(h.pending.at(-1).annotation.variableId,'A1-G');
});

test('编辑现有标注时保持键盘焦点，新的选区不覆盖正在编辑的内容',()=>{
  const h=harness();h.select('已保存摘录');h.dispatch('sheet:keyup');h.flush();
  const saved={...h.candidate(),id:'ann-saved',variableId:'A1-G',linkedCodes:[],note:'旧备注'};delete saved.stamp;h.env.offer(saved);h.fields('尚未保存的编辑');
  assert.equal(h.focused.length,1);h.select('其他摘录');h.dispatch('document:selectionchange');h.flush();assert.equal(h.candidate().id,'ann-saved');assert.equal(h.nodes.get('#annotation-note').value,'尚未保存的编辑');assert.match(h.messages.at(-1),/先保存或取消/);
});

test('指针取消不提交半途选区，卸载后所有选择监听停止',()=>{
  const h=harness();h.dispatch('sheet:pointerdown');h.select('半途选区');h.dispatch('document:selectionchange');h.dispatch('document:pointercancel');h.flush();assert.equal(h.candidate(),null);
  h.env.surfaces.get('default').cleanup();h.dispatch('document:pointerup');h.dispatch('document:selectionchange');h.dispatch('sheet:keyup');h.flush();assert.equal(h.candidate(),null);
});
