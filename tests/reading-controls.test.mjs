import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const context={window:{BC_CONTEXT:{webSources:{entries:{}}}}};
vm.runInNewContext(fs.readFileSync(new URL('../assets/web-reader.js',import.meta.url),'utf8'),context);
const reader=context.window.BC_WEB_READER;

test('材料数量内嵌到选择框，按当前列表计数且保留原选择和添加入口',()=>{
  const source=fs.readFileSync(new URL('../assets/encoder.js',import.meta.url),'utf8');
  const start=source.indexOf('  function renderReader() {');
  const fn=source.slice(start,source.indexOf("  root.addEventListener('click', ev => {",start));
  const materials=Object.fromEntries(['A','B','C'].map(id=>[id,{id,title:'材料'+id}]));
  for(const [current,ids,count] of [['A',['A','B'],2],['C',['A','B'],3],['',['A','B'],2],['',[],0]]){
    const nodes={},unmount=()=>{};
    const env={variable:'POINT',evidence:current,V:()=>({indicator:'I'}),I:()=>({}),M:{variables:[{id:'POINT',indicator:'I'}]},title:()=>'',badge:()=>'',workStatus:()=>'',esc:String,candidates:()=>ids.map(evidenceId=>({evidenceId})),E:id=>materials[id],R:{},$:s=>nodes[s]||=(s==='#evidence-choice'?{value:current}:{}),$$:()=>[],renderAsset(){},clearReaderTools(){},jumpToPoint(){},switchEvidence:id=>env.switched=id,addMaterial:()=>env.added=true,window:{BC_PDF_READER:{unmount},BC_WEB_READER:{unmount},BC_ARCHIVE_READER:{unmount},BC_ANNOTATIONS:{reset(){}}}};
    vm.runInNewContext(fn+'renderReader();',env);
    const html=nodes['#evidence-picker'].innerHTML;
    assert.match(html,/<span class="bc-evidence-select"><select id="evidence-choice"[^>]*aria-describedby="evidence-count"/);
    assert.match(html,new RegExp(`id="evidence-count" class="bc-evidence-count" aria-label="本菜单共${count}份材料">${count}</span></span></span>`));
    assert.equal((html.match(/<option/g)||[]).length,count+2+(current?0:1));
    nodes['#evidence-choice'].value='B';nodes['#evidence-choice'].onchange();assert.equal(env.switched,'B');
    nodes['#evidence-choice'].value='__add__';nodes['#evidence-choice'].onchange();assert.equal(env.added,true);assert.equal(nodes['#evidence-choice'].value,current);
  }
});

test('显示数量与菜单可选形式一致，包含补充版本且不重复计算语言或在线来源',()=>{
  const env={URL,window:{BC_CONTEXT:{webSources:{entries:{}}}}};
  vm.runInNewContext(fs.readFileSync(new URL('../assets/web-reader.js',import.meta.url),'utf8'),env);
  const web=env.window.BC_WEB_READER;
  const pdf={id:'PDF',type:'PDF',translation:{},pdfTranslation:{},url:'https://example.org/original'};
  const archive={id:'WEB',type:'HTML',archive:{},translation:{},supplementFiles:[{id:'FILE',title:'补充PDF',type:'PDF'}]};
  env.window.BC_CONTEXT.batch={evidence:[archive]};
  for(const [e,mode,count] of [[{type:'图片'},'retained',1],[{type:'链接',url:pdf.url},'retained',1],[pdf,'retained',2],[pdf,'pdf-pair',2],[archive,'archive',4],[archive,'bilingual',4],[{...archive,activeFile:'FILE',type:'PDF'},'retained',4]]){
    const html=web.navigation(e,mode);
    assert.match(html,new RegExp(`class="bc-display-count" aria-label="${count}种显示形式"[^>]*>${count}</span>`));
    assert.equal((html.match(/data-reader-(?:mode|file)=/g)||[]).length,count);
    assert.match(html,/<summary[^>]*><span class="bc-display-label">[^<]*<\/span><span aria-hidden="true">▾<\/span><span class="bc-display-count"[^>]*>\d+<\/span><\/summary>/);
  }
});

test('新链接明确未留存，补充文件只选中自身并保留主材料显示入口',()=>{
  const env={URL,window:{BC_CONTEXT:{webSources:{entries:{}},batch:{evidence:[{id:'ROOT',type:'PDF'}]}}}};
  vm.runInNewContext(fs.readFileSync(new URL('../assets/web-reader.js',import.meta.url),'utf8'),env);
  const web=env.window.BC_WEB_READER,link={id:'LINK',type:'链接',url:'https://example.org/source'};
  assert.match(web.navigation(link,'retained'),/仅登记来源 · 正文未留存/);assert.doesNotMatch(web.navigation(link,'retained'),/采集原图/);
  assert.match(web.languageControls(link,'retained','original'),/正文尚未留存/);
  const file=web.navigation({id:'ROOT',type:'截图',activeFile:'FILE',supplementFiles:[{id:'FILE',title:'图片副件',type:'图片'}]},'retained');
  assert.match(file,/data-reader-mode="retained" aria-pressed="false">原始 PDF/);assert.match(file,/data-reader-file="FILE" aria-pressed="true"/);
});

test('语言偏好按材料能力选择阅读器，归档、PDF和无译文材料分别处理',()=>{
  const archive={archive:{},translation:{}},pdf={type:'PDF',translation:{}};
  assert.equal(reader.readingMode(archive,'bilingual'),'archive');
  assert.equal(reader.readingMode(archive,'original'),'archive');
  assert.equal(reader.readingMode(pdf,'bilingual'),'bilingual');
  assert.equal(reader.readingMode(pdf,'zh'),'zh');
  assert.equal(reader.readingMode(pdf,'original'),'retained');
  assert.equal(reader.readingMode({},'bilingual'),'retained');
});

test('无译文时不提供伪造双语入口，历史版本不误报成当前语言',()=>{
  const raw=reader.languageControls({},'retained','bilingual');
  assert.match(raw,/<button[^>]*disabled/);
  assert.doesNotMatch(raw,/<select/);
  assert.equal((raw.match(/<button/g)||[]).length,1);
  assert.match(raw,/data-language="original"/);
  const historical=reader.languageControls({archive:{},translation:{}},'retained','bilingual');
  assert.match(historical,/当前原件没有可切换的语言版本/);
  assert.match(historical,/<button[^>]*disabled/);
  const translated=reader.languageControls({archive:{}},'archive','bilingual');
  assert.match(translated,/data-language="bilingual"/);
  assert.match(translated,/>双语 ↻<\/button>/);
});

test('打开及恢复记录默认原文，旧语言偏好不自动启用对照',()=>{
  const source=fs.readFileSync(new URL('../assets/encoder.js',import.meta.url),'utf8');
  const initial=source.match(/let readingLanguage = '[^']+', readingOnly = false;/)[0];
  const env={};vm.runInNewContext(initial+'result=readingLanguage;',env);assert.equal(env.result,'original');
  assert.doesNotMatch(source,/readingLanguage\s*=\s*state\.ui\?\.readingLanguage/);
  const archive={archive:{},translation:{}},pdf={type:'PDF',translation:{}};
  assert.equal(reader.readingMode(pdf),'retained');assert.equal(reader.readingMode(archive),'archive');
  const controls=reader.languageControls(archive,'archive','original');
  assert.match(controls,/data-language="original"/);
  assert.match(controls,/>英文 ↻<\/button>/);
  assert.doesNotMatch(controls,/<select/);
});

test('显示菜单完整保留归档、历史原件与辅助版本，联网来源另窗打开',()=>{
  const material={id:'WEB',archive:{},translation:{},type:'HTML'};
  const html=reader.navigation(material,'archive');
  assert.match(html,/data-reader-mode="archive" aria-pressed="true"/);
  assert.match(html,/data-reader-mode="retained"/);
  assert.match(html,/历史留存/);assert.match(html,/旧中文辅助/);
  for(const mode of ['zh','bilingual','translation-en']){
    const auxiliary=reader.navigation(material,mode);
    assert.match(auxiliary,/data-reader-mode="translation" aria-pressed="true"/);
    assert.match(reader.languageControls(material,mode,'original'),new RegExp('data-language="'+(mode==='translation-en'?'original':mode)+'"'));
  }
  const plain=reader.navigation({id:'RAW',type:'PDF'},'retained');
  assert.match(plain,/原始 PDF/);assert.doesNotMatch(plain,/data-reader-mode="translation"/);
});

test('在线入口不再触发内嵌模式，引用仍校验本人确认、HTTPS地址和定位',()=>{
  const env={URL,window:{BC_CONTEXT:{webSources:{entries:{WEB:{url:'https://example.org/source'},BAD:{url:'javascript:alert(1)'}}}}}};
  vm.runInNewContext(fs.readFileSync(new URL('../assets/web-reader.js',import.meta.url),'utf8'),env);
  const web=env.window.BC_WEB_READER,material={id:'WEB'};
  const html=web.navigation(material,'retained');
  assert.match(html,/href="https:\/\/example.org\/source" target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(html,/data-reader-mode="web"/);
  assert.doesNotMatch(web.navigation({id:'BAD'},'retained'),/href=/);
  const fields={'#web-reported-url':{value:'https://example.org/actual'},'#web-location':{value:'章节二'},'#web-read-confirm':{checked:false},'#web-citation-error':{textContent:''}};
  const host={querySelector:key=>fields[key]};
  assert.equal(web.readCitation(material,host),null);
  fields['#web-read-confirm'].checked=true;fields['#web-reported-url'].value='http://example.org/actual';
  assert.equal(web.readCitation(material,host),null);
  fields['#web-reported-url'].value='https://example.org/actual';fields['#web-location'].value=' ';
  assert.equal(web.readCitation(material,host),null);
  fields['#web-location'].value='章节二';const reading=web.readCitation(material,host);
  assert.equal(reading.reportedUrl,'https://example.org/actual');assert.equal(reading.location,'章节二');
  assert.equal(web.validReadings([reading]),true);
});

test('实际切换处理保持页码和缩放，旧辅助入口进入中文且语言改变不换来源',()=>{
  const source=fs.readFileSync(new URL('../assets/encoder.js',import.meta.url),'utf8');
  const fn=source.slice(source.indexOf('  function bindReaderModes('),source.indexOf('  function renderWebAsset('));
  const nodes={'#reader-focus':{},'#reader-info':{},'#reader-tools':{},'#reader-language':{disabled:false,dataset:{language:'original'}}};
  const env={readerMode:'archive',readingLanguage:'original',page:8,zoom:125,$:s=>nodes[s],root:{querySelectorAll:()=>[]},persistDraft(){},rememberViewer(){},renderAsset(){env.renders++;nodes['#reader-language'].dataset.language=env.readingLanguage;},save(){},toast:m=>env.message=m,renders:0,defaultReader:e=>reader.readingMode(e,env.readingLanguage),window:{BC_ANNOTATIONS:{controls(){}},BC_WEB_READER:{bindNavigation:(r,cb)=>env.switchMode=cb},BC_ARCHIVE_READER:{setLanguage:x=>{env.archiveLanguage=x;nodes['#reader-language'].dataset.language=x==='en'?'original':x;}}}};
  vm.runInNewContext(fn+'bindReaderModes({archive:{},translation:{}});',env);
  env.switchMode('translation');assert.equal(env.readerMode,'zh');assert.equal(env.page,8);assert.equal(env.zoom,125);
  nodes['#reader-language'].onclick();assert.equal(env.readerMode,'bilingual');assert.equal(env.readingLanguage,'bilingual');
  nodes['#reader-language'].onclick();assert.equal(env.readerMode,'translation-en');assert.equal(env.readingLanguage,'original');
  env.switchMode('translation');assert.equal(env.readerMode,'zh');
  env.switchMode('archive');nodes['#reader-language'].onclick();
  assert.equal(env.readerMode,'archive');assert.equal(env.archiveLanguage,'bilingual');assert.equal(env.page,8);
  nodes['#reader-language'].onclick();assert.equal(env.archiveLanguage,'en');assert.equal(env.zoom,125);
  nodes['#reader-language'].onclick();assert.equal(env.archiveLanguage,'zh');
  nodes['#annotation-candidate']={};nodes['#reader-language'].onclick();assert.equal(env.archiveLanguage,'zh');assert.match(env.message,/先保存或取消/);delete nodes['#annotation-candidate'];
  vm.runInNewContext('bindReaderModes({pdfTranslation:{}});',env);env.readerMode='retained';env.readingLanguage='original';nodes['#reader-language'].dataset.language='original';
  for(const [mode,language] of [['pdf-zh','zh'],['pdf-pair','bilingual'],['retained','original']]){nodes['#reader-language'].onclick();assert.equal(env.readerMode,mode);assert.equal(env.readingLanguage,language);assert.equal(env.page,8);assert.equal(env.zoom,125);}
  nodes['#reader-language'].disabled=true;const count=env.renders;nodes['#reader-language'].onclick();assert.equal(env.renders,count);
});

test('归档异步加载或双语回退后，按钮反映实际显示的语言',()=>{
  const source=fs.readFileSync(new URL('../assets/encoder.js',import.meta.url),'utf8');
  const callback=source.match(/onPosition:x=>(\{archivePositions\[key\]=x;[^\n]+\}),\n/)[1];
  const button={attrs:{},dataset:{},setAttribute(k,v){this.attrs[k]=v;}},note={},version={};
  const env={archivePositions:{},key:'POINT:WEB',$:s=>s==='#reader-language'?button:s==='#reader-source-note'?note:version};
  vm.runInNewContext('onPosition=x=>'+callback,env);
  env.onPosition({mode:'zh',anchor:'same-section'});assert.equal(button.dataset.language,'zh');assert.equal(button.textContent,'中文 ↻');assert.equal(note.textContent,'译文待核对');
  env.onPosition({mode:'bilingual',anchor:'same-section'});assert.equal(button.dataset.language,'bilingual');assert.equal(note.textContent,'译文待核对');
  env.onPosition({mode:'en',anchor:'same-section'});assert.equal(button.dataset.language,'original');assert.equal(button.textContent,'英文 ↻');assert.equal(note.textContent,'');
  assert.equal(env.archivePositions['POINT:WEB'].anchor,'same-section');
});

test('语言标注回查恢复新中文显示，兼容旧英文和双语选区',()=>{
  const source=fs.readFileSync(new URL('../assets/encoder.js',import.meta.url),'utf8');
  const start=source.indexOf('    navigate:a=>{'),fn=source.slice(start,source.indexOf('\n  });',start)).replace('    navigate:','navigate=');
  const env={variable:'POINT',persistDraft(){},rememberViewer(){},E:()=>({}),archivePositions:{},showEvidence(){},renderReader(){},save(){}};
  vm.runInNewContext(fn,env);
  for(const [source,language] of [[{language:'en'},'original'],[{language:'zh'},'bilingual'],[{language:'bilingual'},'bilingual'],[{mode:'zh',language:'zh'},'zh'],[{mode:'bilingual',language:'zh'},'bilingual']]){
    env.navigate({kind:'web-text',evidenceId:'WEB',source:{...source,view:'archive',captureState:'state'}});
    assert.equal(env.readingLanguage,language);assert.equal(env.readerMode,'archive');assert.equal(env.archivePositions[env.variable+':WEB'].mode,language==='original'?'en':language);
  }
});

test('PDF异步控件移动后仍可更新，并保留运行时生成的图片回退按钮',()=>{
  const source=fs.readFileSync(new URL('../assets/pdf-reader.js',import.meta.url),'utf8');
  const start=source.indexOf('    const controls ='),end=source.indexOf("    host.querySelector('.bc-pdf-engine')",start);
  const moved={dataset:{pdf:'page'},value:'1'},fallback={};let renderedFallback=false;
  const env={host:{querySelectorAll:()=>[moved],querySelector:s=>s.includes('fallback')&&renderedFallback?fallback:null}};
  vm.runInNewContext(source.slice(start,end)+'getControl=q;',env);
  assert.equal(env.getControl('page'),moved);renderedFallback=true;assert.equal(env.getControl('fallback'),fallback);
});

test('恢复PDF、网页及原图的位置时，旧双语模式服从本次语言选择',()=>{
  const source=fs.readFileSync(new URL('../assets/encoder.js',import.meta.url),'utf8');
  const fn=source.slice(source.indexOf('  function setReading('),source.indexOf('  function switchEvidence('));
  for(const material of [{id:'PDF',type:'PDF',translation:{}},{id:'WEB',archive:{},translation:{}},{id:'IMAGE'}]){
    const previous={evidenceId:material.id,page:8,zoom:125,positions:{[material.id]:{readerMode:'bilingual',archive:{anchor:'saved-section',captureState:'slides'}}}};
    const env={readingStart:()=>previous,E:()=>material,viewer:{POINT:previous},archivePositions:{},readingLanguage:'original',defaultReader:e=>reader.readingMode(e,env.readingLanguage)};
    vm.runInNewContext(fn+'setReading("POINT");',env);
    assert.equal(env.readerMode,material.archive?'archive':'retained');assert.equal(env.page,8);assert.equal(env.zoom,125);
    assert.equal(env.archivePositions['POINT:'+material.id].anchor,'saved-section');
    env.readingLanguage='bilingual';vm.runInNewContext('setReading("POINT");',env);
    assert.equal(env.readerMode,reader.readingMode(material,'bilingual'));
    assert.equal(env.page,8);assert.equal(env.zoom,125);
  }
});
