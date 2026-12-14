import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {evaluate,projectRoot} from '../scripts/platform-tools.mjs';
const core=evaluate(projectRoot,'assets/annotation-core.js','BC_ANNOTATION_CORE');
const code=fs.readFileSync(new URL('../assets/annotations.js',import.meta.url),'utf8');
const attach=code.slice(code.indexOf('  function attachSurface('),code.indexOf('  function prepareFrame('));
const stop=code.slice(code.indexOf('  function stopDrawing('),code.indexOf('  function reset('));
const clone=x=>JSON.parse(JSON.stringify(x));
function harness({image=true,bounds={left:100,top:40,width:500,height:1000},session='QA'}={}){
 const offers=[],messages=[],nodes={},children=[],events={},surfaces=new Map();
 const node=()=>({innerHTML:'',className:'',captured:new Set(),classList:{remove(){},add(){},toggle(){}},setAttribute(){},getBoundingClientRect:()=>bounds,setPointerCapture(id){this.captured.add(id);},hasPointerCapture(id){return this.captured.has(id);},releasePointerCapture(id){this.captured.delete(id);this.onlostpointercapture?.({pointerId:id});},remove(){}});
 const env={surfaces,core,drawMode:false,candidate:null,current:{session,variable:'A1-G'},context:()=>env.current,stamp:()=>JSON.stringify(env.current),$:s=>nodes[s]||=(node()),options:{message:m=>messages.push(m)},clear:()=>{env.candidate=null;},paint:()=>children.forEach(x=>x.innerHTML=''),offer:a=>{offers.push(clone(a));env.candidate=a;},document:{createElement:node,addEventListener(){},removeEventListener(){}},getSelection:()=>null,setTimeout,clearTimeout};
 const element={append:x=>children.push(x),addEventListener:(name,fn)=>events[name]=fn,removeEventListener(){}};
 vm.runInNewContext(stop+attach,env);
 env.attachSurface({element,width:1000,height:2000,image,transform:[1,0,0,1,0,0],source:{path:image?'image.png':'doc.pdf',sha256:'a'.repeat(64),language:'original',page:1}});
 const overlay=children[0],event=(x,y,extra={})=>({clientX:x,clientY:y,pointerId:1,pointerType:'mouse',button:0,isPrimary:true,preventDefault(){this.prevented=true;},...extra});
 const drag=(from,to)=>{overlay.onpointerdown(event(...from));overlay.onpointermove(event(...to));overlay.onpointerup(event(...to));};
 return {env,overlay,offers,messages,event,drag,nodes};
}
test('图片无需按钮即可正反向框选，按原图坐标保存并限制到图内',()=>{
 const h=harness();assert.match(h.overlay.className,/is-direct-image/);assert.match(h.nodes['#annotation-tools .bc-ann-hint'].textContent,/直接拖动/);
 h.drag([400,340],[200,140]);assert.deepEqual(h.offers[0].selector.rect,[200,200,400,400]);assert.equal(h.offers[0].kind,'image-region');assert.equal(h.overlay.captured.size,0);
 h.env.candidate=null;h.drag([200,140],[900,2000]);assert.deepEqual(h.offers[1].selector.rect,[200,200,800,1800]);
});
test('图片误点和小幅移动不创建标注，阈值按屏幕像素而非原图像素',()=>{
 const h=harness({bounds:{left:100,top:40,width:100,height:200}});
 h.drag([120,80],[120,80]);h.drag([120,80],[122,82]);assert.equal(h.offers.length,0);
 h.drag([130,80],[135,85]);assert.deepEqual(h.offers[0].selector.rect,[300,400,50,50]);
});
test('未保存表单、未设轮次、右键和非主指针不开始新框选',()=>{
 const h=harness();h.env.candidate={note:'不能丢失的备注'};h.overlay.onpointerdown(h.event(120,80));assert.equal(h.env.candidate.note,'不能丢失的备注');assert.equal(h.overlay.captured.size,0);assert.match(h.messages.at(-1),/先保存或取消/);
 h.env.candidate=null;
 for(const extra of [{button:2},{isPrimary:false}]){h.overlay.onpointerdown(h.event(120,80,extra));assert.equal(h.overlay.captured.size,0);}
 const noSession=harness({session:null});noSession.drag([120,80],[220,180]);assert.equal(noSession.offers.length,0);assert.match(noSession.messages.at(-1),/编码者和轮次/);
});
test('Esc停止、指针取消和丢失捕获均丢弃半框，多指针不串写',()=>{
 for(const cancel of [h=>h.env.stopDrawing(),h=>h.overlay.onpointercancel({pointerId:1}),h=>h.overlay.releasePointerCapture(1)]){
  const h=harness();h.overlay.onpointerdown(h.event(120,80));h.overlay.onpointermove(h.event(220,180));assert.match(h.overlay.innerHTML,/is-candidate/);cancel(h);h.overlay.onpointerup(h.event(220,180));assert.equal(h.offers.length,0);assert.equal(h.overlay.innerHTML,'');assert.equal(h.overlay.captured.size,0);
 }
 const h=harness();h.overlay.onpointerdown(h.event(120,80));h.overlay.onpointerup(h.event(220,180,{pointerId:2}));assert.equal(h.offers.length,0);h.overlay.onpointerup(h.event(220,180));assert.equal(h.offers.length,1);
});
test('默认触摸继续滚动，PDF仍先启用框选，触屏显式框选沿用原入口',()=>{
 const h=harness();const touch=h.event(120,80,{pointerType:'touch'});h.overlay.onpointerdown(touch);assert.equal(h.overlay.captured.size,0);assert.equal(touch.prevented,undefined);
 h.env.drawMode=true;h.overlay.onpointerdown(touch);h.overlay.onpointerup(h.event(220,180,{pointerType:'touch'}));assert.equal(h.offers[0].kind,'image-region');
 const pdf=harness({image:false});assert.doesNotMatch(pdf.overlay.className,/is-direct-image/);pdf.drag([120,80],[220,180]);assert.equal(pdf.offers.length,0);pdf.env.drawMode=true;pdf.drag([120,80],[220,180]);assert.equal(pdf.offers[0].kind,'pdf-region');
});
