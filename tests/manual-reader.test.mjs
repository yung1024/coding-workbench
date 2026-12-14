import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read=name=>fs.readFileSync(new URL('../'+name,import.meta.url),'utf8');
const VERSION='TEMPLATE-V1';
function setup(){
  const nodes={
    'manual-dialog':{open:false,handlers:{},addEventListener(name,fn){this.handlers[name]=fn;},showModal(){this.open=true;},close(){this.open=false;}},
    'manual-frame':{contentWindow:{},src:''},'manual-separate':{},'manual-status':{},
    'manual-close':{},'manual-title':{},'manual-context':{}
  },handlers={};
  const window={addEventListener:(name,fn)=>handlers[name]=fn};
  vm.runInNewContext(read('assets/manual-reader.js'),{URL,location:{href:'https://workbench.example/index.html?platform=DEMO-01'},window,document:{getElementById:id=>nodes[id]}});
  return {nodes,open:window.BC_MANUAL_READER.open,message:(data,overrides={})=>handlers.message({source:nodes['manual-frame'].contentWindow,origin:'https://workbench.example',data:{version:VERSION,...data},...overrides})};
}

test('手册按当前点打开；同一点重开保留位置，更换点重新定位',()=>{
  const {nodes,open,message}=setup();
  open('rules/handbook.html','V1',VERSION,'1.0.0');
  assert.equal(nodes['manual-dialog'].open,true);
  assert.equal(new URL(nodes['manual-frame'].src).hash,'#variable-V1');
  assert.equal(new URL(nodes['manual-frame'].src).searchParams.get('point'),'V1');
  assert.equal(nodes['manual-title'].textContent,'编码手册 '+VERSION);
  assert.equal(nodes['manual-status'].hidden,false);
  for(const key of ['Escape','Alt']){
    let stopped=false;nodes['manual-dialog'].handlers.keydown({key,stopPropagation(){stopped=true;}});assert.equal(stopped,true);
  }
  message({type:'bc-manual-position',target:'boundaries',y:1234,query:'来源',full:false,domain:'D1'});
  const separate=nodes['manual-separate'].href,src=nodes['manual-frame'].src;
  const url=new URL(separate);
  assert.equal(url.hash,'#boundaries');assert.equal(url.searchParams.get('y'),'1234');
  assert.equal(url.searchParams.get('q'),'来源');assert.equal(url.searchParams.get('domain'),'D1');
  assert.equal(nodes['manual-status'].hidden,true);
  nodes['manual-close'].onclick();assert.equal(nodes['manual-dialog'].open,false);
  open('rules/handbook.html','V1',VERSION,'1.0.0');
  assert.equal(nodes['manual-frame'].src,src);assert.equal(nodes['manual-separate'].href,separate);
  open('rules/handbook.html','V3',VERSION,'1.0.0');
  assert.equal(new URL(nodes['manual-frame'].src).hash,'#variable-V3');
  assert.notEqual(new URL(nodes['manual-frame'].src).search,new URL(src).search);
  assert.equal(nodes['manual-separate'].href,nodes['manual-frame'].src);
});

test('独立阅读地址保留全文、搜索与滚动状态；外部消息及非法位置不改变入口',()=>{
  const {nodes,open,message}=setup();open('rules/handbook.html','V4',VERSION,'1.0.0');
  message({type:'bc-manual-position',target:'manual',y:800.6,query:'V4',full:true,domain:'all'});
  const link=nodes['manual-separate'].href,url=new URL(link);
  assert.equal(url.searchParams.get('full'),'1');assert.equal(url.searchParams.get('y'),'801');
  const valid={type:'bc-manual-position',target:'rules',y:0};
  for(const [data,overrides] of [[valid,{source:{}}],[valid,{origin:'https://other.example'}],[{...valid,version:'V9'},{}],[{...valid,target:'javascript:alert(1)'},{}],[{...valid,y:Infinity},{}],[{...valid,y:-1},{}]]){
    message(data,overrides);assert.equal(nodes['manual-separate'].href,link);
  }
  message({type:'bc-manual-close'});assert.equal(nodes['manual-dialog'].open,false);
});

test('通用手册覆盖全部示例变量与代码定义，版本与量规一致且无原项目术语',()=>{
  const html=read('rules/handbook.html'),context={window:{}};
  vm.runInNewContext(read('data/manual.js'),context);
  const manual=context.window.BC_MANUAL;
  assert.equal(manual.version,VERSION);
  assert.match(html,new RegExp('data-manual-version="'+VERSION+'"'));
  assert.equal(manual.variables.length,4);
  assert.deepEqual(JSON.parse(JSON.stringify(manual.domains.map(d=>d.id))),['D1','D2']);
  for(const variable of manual.variables){
    assert.ok(html.includes('id="variable-'+variable.id+'"'));
    assert.ok(html.includes(variable.title));
    for(const option of variable.options)assert.ok(html.includes(option.definition),variable.id+' '+option.value);
  }
  for(const panel of ['panel-overview','panel-manual','panel-rules','panel-boundaries','panel-sources'])assert.ok(html.includes('id="'+panel+'"'));
  assert.match(html,/bc-manual-position/);
  assert.match(html,/通用示例编码手册/);
  assert.match(read('index.html'),/id="manual-separate" target="_blank" rel="noopener"/);
  assert.match(read('assets/platform-loader.js'),/'assets\/manual-reader.js','assets\/encoder.js'/);
});
