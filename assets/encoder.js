/* One offline core for standalone use and the future isolated iframe module. */
(() => {
  'use strict';
  const root = document.getElementById('blind-encoder');
  const {config:C,manual:M,batch:B,relations:R,reading:P,display:D,labels:names} = window.BC_CONTEXT;
  const A = window.BC_APP, identity = window.BC_RECORD_IDENTITY.create({...C,storage:{...C.storage,prefix:C.storage.prefix+'annotation-trial.',legacy:undefined}},B,M);
  const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const V = id => M.variables.find(v => v.id === id), E = id => B.evidence.find(e => e.id === id), I = id => M.indicators.find(i => i.id === id);
  const now = () => new Date().toISOString(), copy = x => JSON.parse(JSON.stringify(x));
  const entryPoint = new URLSearchParams(location.search).get('point');
  const noteOptions = {
    basisType:['材料中的明确文字','页面结构或功能入口','多段材料对照','材料信息尚不充分','其他依据'],
    scopeType:['同一主题或章节','目录或资源入口','公开示例案例','外部服务或工具','其他范围'],
    associationType:['已核对当前对应关系','材料仅作旁证','对应关系需要复核','材料关联不恰当','需要补充原件']
  };
  function noteSelect(name,label,value) {
    return '<label>'+label+'<select name="'+name+'"><option value="">不填写</option>'+noteOptions[name].map(x=>'<option value="'+esc(x)+'" '+(value===x?'selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>';
  }
  function manualBlock(v) {
    const i=I(v.indicator),end=i.notes[0].indexOf('？'),question=end>=0?i.notes[0].slice(0,end+1):i.notes[0];
    return '<p class="bc-form-question">'+esc(question)+'</p><details class="bc-rule-details"><summary>手册定义与判定条件</summary>'+i.notes.map(x=>'<p>'+esc(x)+'</p>').join('')+'</details>';
  }
  const states = {unstarted:'未开始',draft:'草稿',completed:'已完成',review:'待复核'};
  const account=window.BC_SESSION, serverMode=!!window.BC_SERVER?.enabled;
  const activeKey=identity.activeKey+(account?'.account.'+account.uid:''), storageKeyFor=(coder,round)=>identity.keyFor(coder,round)+(account?'.account.'+account.uid:''), legacyKeyFor=identity.legacyKeyFor;
  let cloud=null, cloudStatus=null;
  const localDocument=raw=>{const x=JSON.parse(raw);return serverMode?x.document:x;};
  let state = null, storageKey = null, revision = null, storageOK = true, conflict = false;
  let view = 'coding', variable = M.variables[0].id, evidence = P.points[M.variables[0].id].primary?.evidenceId || null, page = 0, zoom = 100, query = '', filter = 'all';
  let readingLanguage = 'original', readingOnly = false;
  let readerFile = '';
  const currentEvidence=()=>window.BC_MATERIALS?.fileView(E(evidence),readerFile)||E(evidence);
  const defaultReader = e => window.BC_WEB_READER.readingMode(e,readingLanguage);
  let fullImage = true, readerMode = defaultReader(E(evidence)), focusPending = true;
  const archivePositions = {};
  let viewer = {}, pending = null, sourceTransfer = null, transferType = '', lastReaderKey = null;
  let translationTimer = null;
  window.addEventListener('message',event=>{
    const frame=$('#translation-frame');
    if(frame && event.source===frame.contentWindow && event.data?.type==='BC_TRANSLATION_READY' && event.data.evidence===evidence){
      frame.dataset.ready='true';clearTimeout(translationTimer);
      const status=$('#translation-status');if(status)status.hidden=true;
    }
  });
  const badge = status => `<span class="bc-status" data-status="${esc(status)}">${states[status] || esc(status)}</span>`;
  const title = id => `${id} ${names[id] || V(id)?.title || ''}`;
  function toast(msg) { $('#toast').textContent = msg; $('#toast').hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => $('#toast').hidden = true, 4500); }
  function info(html) { $('#info-content').innerHTML = html; $('#info-dialog').showModal(); }
  function fresh(id = variable) { return {variableId:id,indicatorId:V(id).indicator,codes:[],refs:[],annotations:[],roleContext:'',reason:'',question:'',associationIssue:'',ET:[],FA:[],UR:[],zeroCheck:false,zeroBasis:'',basisType:'',scopeType:'',associationType:'',status:'draft',createdAt:now(),updatedAt:now(),humanConfirmedAt:null,relationVersionAtSave:R.version}; }
  function blank(coder, round) { return {format:identity.format,schemaVersion:2,annotationFormatVersion:1,annotationTrial:true,kind:'prearranged-evidence-independent-judgment',workflow:'point-first',prototypeVersion:A.version,taskId:B.taskId,batchId:B.id,relationVersion:R.version,manualVersion:M.version,manualSHA256:M.sha256,objectId:B.objectId,coderId:coder,roundId:round,createdAt:now(),updatedAt:now(),revision:0,records:{},drafts:{},applicability:{},legacySnapshot:null,ui:{}}; }
  function coverageNote() {
    const ready=M.variables.filter(v=>fixedPoint(v.id).primary).length, gaps=M.variables.length-ready;
    const supplements=B.evidence.filter(e=>e.supplemental).length;
    return (B.materialCount-supplements)+'组预置材料'+(supplements?'，'+supplements+'组补充材料':'')+'，'+ready+'变量有固定首读原件，'+gaps+'项尚无固定原文入口；材料不代表平台全量，阅读入口不表示充分。';
  }
  function effective(id = variable) { return state?.drafts[id] || state?.records[id] || fresh(id); }
  function workStatus(id) { return state?.drafts[id] ? 'draft' : state?.records[id]?.status || 'unstarted'; }
  function top() {
    $('#identity').textContent = state ? state.coderId + ' · ' + state.roundId : '尚未开始';
    const done = M.variables.filter(v => workStatus(v.id) === 'completed').length;
    $('#progress').textContent = done + ' / '+M.variables.length+' 变量已完成';
    syncEncodingBar();
    const currentStatus = workStatus(variable);
    $$('#reader-header .bc-status, #coding-form .bc-status').forEach(el => {
      el.dataset.status = currentStatus; el.textContent = states[currentStatus];
    });
  }
  function syncEncodingBar() {
    const n = M.variables.findIndex(v => v.id === variable);
    root.classList.add('bc-encoding'); $('#coding-bar').hidden = false;
    $('#coding-current').textContent = C.shortTitle+' · '+(view==='coding'?title(variable):'本轮检查');
    $('#coding-current').title = $('#coding-current').textContent;
    $('#coding-progress').textContent = M.variables.filter(v => workStatus(v.id) === 'completed').length + '/'+M.variables.length+' 已完成';
    $('#coding-session').textContent = state ? state.coderId + ' · ' + state.roundId : '设置轮次';
    const status = $('#save-status').textContent;
    $('#coding-save-status').textContent = status.startsWith('已暂存 ') ? '已暂存' : status;
    $('#coding-save-status').title = status;
    $('#coding-gap').hidden = !!fixedPoint().primary;
    $('#coding-prev').disabled = n === 0; $('#coding-next').disabled = n === M.variables.length - 1;
    $('#coding-form-toggle').textContent = root.classList.contains('bc-show-manual') ? '查看证据' : '填写编码';
    $('#coding-directory').setAttribute('aria-expanded', String(root.classList.contains('bc-coding-directory-open')));
    ['#coding-directory','#coding-prev','#coding-next','#coding-form-toggle','#coding-gap'].forEach(selector=>{if(view!=='coding')$(selector).hidden=true;else if(selector!=='#coding-gap')$(selector).hidden=false;});
    root.classList.toggle('bc-reading-focus',readingOnly && view==='coding');
    if($('#reader-focus')) {$('#reader-focus').textContent=readingOnly?'返回编码布局':'放大阅读';$('#reader-focus').setAttribute('aria-pressed',String(readingOnly));}
  }
  function save(immediate=false) {
    if (!state || (serverMode&&!cloud?.editable())) return false;
    state.ui = {view,variable,viewer,encoding:true,readingLanguage}; state.updatedAt = now();
    state.activeRelationVersion = R.version; state.activeMaterialRevision = B.materialRevision; state.activePrototypeVersion = A.version; state.platformConfigVersion = C.configVersion;
    if(window.BC_MATERIALS)state.supplementManifest=window.BC_MATERIALS.snapshot();
    if (conflict) { $('#save-status').textContent = '另一页面有更新 · 请先备份并刷新'; return false; }
    try {
      const raw = localStorage.getItem(storageKey);
      if (!serverMode && raw && revision !== null && localDocument(raw).revision !== revision) {
        conflict = true; $('#save-status').textContent = '另一页面有更新 · 请先备份并刷新'; toast('另一页面已修改本轮，本页停止覆盖暂存。请先备份再刷新。'); return false;
      }
      state.revision++;
      if(cloud){const stored=cloud.save(state,immediate);revision=state.revision;storageOK=stored;if(stored)localStorage.setItem(activeKey,storageKey);top();return stored;}
      if(serverMode)return false;
      localStorage.setItem(storageKey, JSON.stringify(state)); revision = state.revision;
      localStorage.setItem(activeKey, storageKey); storageOK = true;
      $('#save-status').textContent = '已暂存 ' + new Date().toLocaleTimeString('zh-CN', {hour:'2-digit',minute:'2-digit',second:'2-digit'}) + ' · 此浏览器';
      top(); return true;
    } catch (e) { storageOK = false; $('#save-status').textContent = '暂存失败 · 请立即导出备份'; toast('暂存失败，当前输入仍在页面内存。请立即导出 JSON。'); top(); return false; }
  }
  function requireSession() { if(serverMode&&(!cloud||!cloud.editable())){toast('当前为只读或恢复中，请点击保存状态核对。');return false;} if (state) return true; $('#session-dialog').showModal(); return false; }
  function chosenSpecial(codes, v = V(variable)) { return v.options.find(o => codes.includes(o.value) && o.special)?.special || ''; }
  function readForm() {
    const f = $('#entry-form'); if (!f || view !== 'coding' || f.dataset.variable !== variable) return null;
    const val = k => f.elements.namedItem(k)?.value || '';
    const before = effective();
    return {...before, relationVersionAtSave:R.version, variableId:variable,indicatorId:V(variable).indicator,codes:$$('[name=code]:checked').map(e => e.value),
      refs:$$('[name=ref]:checked').map(e => ({...before.refs.find(ref => ref.evidenceId === e.value),evidenceId:e.value,location:$(`[data-location="${e.value}"]`).value,roleContext:$(`[data-context="${e.value}"]`).value,assessment:$(`[data-assessment="${e.value}"]`).value})),
      roleContext:val('roleContext'),reason:val('reason'),question:val('question'),associationIssue:val('associationIssue'),
      ET:$$('[name=ET]:checked').map(e => e.value),FA:$$('[name=FA]:checked').map(e => e.value),UR:$$('[name=UR]:checked').map(e => e.value),
      zeroCheck:!!$('[name=zeroCheck]')?.checked,zeroBasis:val('zeroBasis'),basisType:val('basisType'),scopeType:val('scopeType'),associationType:val('associationType'),status:'draft',updatedAt:now(),humanConfirmedAt:null};
  }
  function persistDraft() { const d = readForm(); if (!state || !d) return storageOK; const old = effective(); const fields = ['codes','refs','annotations','roleContext','reason','question','associationIssue','ET','FA','UR','zeroCheck','zeroBasis','basisType','scopeType','associationType']; if (fields.every(k => JSON.stringify(d[k] ?? '') === JSON.stringify(old[k] ?? ''))) return storageOK; const meaningful = d.annotations?.length || d.codes.length || d.refs.length || d.reason || d.roleContext || d.question || d.associationIssue || d.ET.length || d.FA.length || d.UR.length || d.zeroBasis; if (!meaningful && !state.records[variable] && !state.drafts[variable]) return; state.drafts[variable] = d; const stored=save(); renderDirectory(); return stored; }
  function candidates(id = variable) {
    const common = R.indicators[V(id).indicator] || [];
    const extra=(state?.supplementAssociations?.[id]||[]).filter(x=>E(x)).map(evidenceId=>({evidenceId,relationLevel:'supplement'}));
    return [...(R.variables[id] || []), ...common.map(x => ({...x,relationLevel:'indicator'})),...extra].filter((x,i,all) => all.findIndex(y => y.evidenceId === x.evidenceId) === i);
  }
  function fixedPoint(id = variable) { return P.points[id]; }
  function shownAsset(e, index) { return e.activeFile?index:D.entries[e.id]?.aliases[index] ?? index; }
  function shownLabel(e, index) { return (e.activeFile?'':D.entries[e.id]?.labels[index]) || e.assets[index]?.label || '物理页'+(index+1); }
  function displayedTarget(target) {
    if(!target)return null;
    const e=E(target.evidenceId),assetIndex=shownAsset(e,target.assetIndex);
    return {...target,assetIndex,label:D.entries[e.id]?.labels?.[assetIndex]||target.label,region:D.entries[e.id]?.regions?.[assetIndex]||target.region};
  }
  function fixedTarget(id = evidence) {
    if(readerFile&&id===evidence)return null;
    const target=fixedPoint().targets.find(x=>x.evidenceId===id);
    return displayedTarget(target);
  }
  function readingStart(id, force = false) {
    const entry = fixedPoint(id).primary;
    const prior=viewer[id];
    if(!force && prior?.relationVersion===R.version && E(prior.evidenceId))return prior;
    return {evidenceId:entry?.evidenceId || null,page:entry?.pdfPage ? entry.pdfPage-1 : entry?shownAsset(E(entry.evidenceId),entry.assetIndex):0,zoom:100,fullImage:true};
  }
  function rememberViewer() {
    const old=viewer[variable], positions={...(old?.positions || {})};
    const viewport=$('.bc-image-scroll,.bc-pdf-viewport');
    const samePage=$('#reader-content').dataset.evidence===evidence && Number($('#reader-content').dataset.page)===page;
    const scroll=samePage && viewport?{top:viewport.scrollTop,left:viewport.scrollLeft}:positions[evidence]?.page===page?positions[evidence].scroll:null;
    const translationScroll=positions[evidence]?.page===page?positions[evidence].translationScroll:null;
    if(evidence)positions[evidence]={page,zoom,scroll:readerMode==='pdf-zh'?(positions[evidence]?.page===page?positions[evidence].scroll:null):scroll,archive:archivePositions[variable+':'+evidence],readerMode,readerFile,...(translationScroll?{translationScroll}:{})};
    const translated=$('[data-pdf-side="translation"] .bc-pdf-viewport')||(readerMode==='pdf-zh'?viewport:null);
    if(evidence&&samePage&&translated)positions[evidence].translationScroll={top:translated.scrollTop,left:translated.scrollLeft};
    viewer[variable] = {evidenceId:evidence,page,zoom,fullImage,relationVersion:R.version,positions};save();
  }
  function setReading(id, force = false) {
    const x=readingStart(id,force);evidence=x.evidenceId;readerMode=defaultReader(E(evidence));
    readerFile=force?'':viewer[id]?.positions?.[evidence]?.readerFile||'';if(readerFile)readerMode='retained';
    page=Number.isInteger(x.page)?Math.max(0,x.page):0;zoom=Number.isFinite(x.zoom)?Math.max(50,Math.min(800,x.zoom)):100;fullImage=true;
    const position=viewer[id]?.positions?.[evidence]?.archive;
    if(!force && position)archivePositions[id+':'+evidence]=position;
    focusPending=force || x!==viewer[id];
  }
  function switchEvidence(id) {
    if(!E(id))return;
    persistDraft();rememberViewer();
    const prior=viewer[variable]?.positions?.[id];
    evidence=id;readerMode=defaultReader(E(id));
    readerFile=prior?.readerFile||'';if(readerFile)readerMode='retained';
    const target=fixedTarget(id);
    page=Number.isInteger(prior?.page)?prior.page:target?.pdfPage?target.pdfPage-1:shownAsset(E(id),target?.assetIndex || 0);
    zoom=Number.isFinite(prior?.zoom)?Math.max(50,Math.min(800,prior.zoom)):100;fullImage=true;
    if(prior?.archive)archivePositions[variable+':'+id]=prior.archive;
    focusPending=!prior;
    rememberViewer();showEvidence();renderReader();
  }
  function jumpToTarget(target) {
    readerFile='';
    if (!target) { setReading(variable,true); renderReader(); return; }
    evidence=target.evidenceId;readerMode=defaultReader(E(evidence));page=target.pdfPage?target.pdfPage-1:shownAsset(E(evidence),target.assetIndex||0);
    zoom=100;fullImage=true;focusPending=true;rememberViewer();renderReader();
  }
  function jumpToPoint() { jumpToTarget(fixedPoint().primary); }
  function showEvidence() { root.classList.remove('bc-show-manual');syncEncodingBar(); }
  function choose(id) {
    root.classList.remove('bc-coding-directory-open');
    persistDraft(); rememberViewer(); variable = id; view = 'coding'; setReading(id);
    showEvidence(); $('.bc-reader').scrollTop = 0; $('.bc-manual-scroll').scrollTop = 0;
    save(); render();
  }
  function render() {
    window.BC_ANNOTATIONS.reset();
    clearTimeout(translationTimer);
    top(); $('#workspace').hidden = view !== 'coding'; $('#review-panel').hidden = view !== 'review';
    $$('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (view === 'review') { window.BC_ANNOTATIONS.reset(); window.BC_PDF_READER?.unmount(); window.BC_WEB_READER.unmount(); window.BC_ARCHIVE_READER.unmount(); renderReview(); return; }
    renderDirectory(); renderReader(); renderForm();
  }
  function renderDirectory() {
    const matches = v => (filter === 'all' || workStatus(v.id) === filter) && (v.id + ' ' + names[v.id] + ' ' + v.indicator + ' ' + v.title + ' ' + M.domains.find(d => d.id === v.domain).title).toLowerCase().includes(query.toLowerCase());
    $('#directory-list').innerHTML = M.domains.map(d => {
      const vars = M.variables.filter(v => v.domain === d.id && matches(v)); if (!vars.length) return '';
      const indicators = M.indicators.filter(i => vars.some(v => v.indicator === i.id));
      return `<details class="bc-domain" ${query || variable.startsWith(d.id) ? 'open' : ''}><summary>${d.id} ${esc(d.title)}</summary>${indicators.map(i => `<div class="bc-indicator-group"><button class="bc-indicator-button" data-indicator="${i.id}" aria-pressed="${V(variable).indicator === i.id}"><b>${i.id}</b> ${esc(i.title)}</button>${vars.filter(v => v.indicator === i.id).map(v => `<button class="bc-variable-button" data-variable="${v.id}" aria-current="${variable === v.id}"><span><b>${v.id}</b><small>${esc(names[v.id])}</small></span>${badge(workStatus(v.id))}</button>`).join('')}</div>`).join('')}</details>`;
    }).join('') || '<p class="bc-empty">没有匹配的观测点</p>';
    $$('#directory-list [data-variable]').forEach(b => b.onclick = () => choose(b.dataset.variable));
    $$('[data-indicator]').forEach(b => b.onclick = () => choose(M.variables.find(v => v.indicator === b.dataset.indicator).id));
  }
  function renderReader() {
    const v = V(variable), i = I(v.indicator), siblings = M.variables.filter(x => x.indicator === v.indicator);
    $('#reader-header').innerHTML = '<div class="bc-point-head"><h2>'+esc(title(variable))+'</h2>'+badge(workStatus(variable))+(siblings.length>1?'<details class="bc-point-menu"><summary>同指标变量</summary>'+siblings.map(x=>'<button data-sibling="'+x.id+'">'+esc(title(x.id))+'</button>').join('')+'</details>':'')+'</div>';
    $$('[data-sibling]').forEach(b=>b.onclick=()=>choose(b.dataset.sibling));
    const list=candidates();
    const displayed=evidence&&E(evidence)&&!list.some(x=>x.evidenceId===evidence)?[...list,{evidenceId:evidence,relationLevel:'supplement'}]:list;
    $('#evidence-picker').innerHTML='<div class="bc-evidence-bar"><label><span class="bc-control-label">材料</span><span class="bc-evidence-select"><select id="evidence-choice" aria-label="当前证据" aria-describedby="evidence-count" title="'+esc(evidence&&E(evidence)?evidence+' '+E(evidence).title:'选择材料')+'">'+(!evidence?'<option value="" selected>原引用尚未回溯到原件</option>':'')+displayed.map(x=>'<option value="'+x.evidenceId+'" '+(evidence===x.evidenceId?'selected':'')+'>'+esc((E(x.evidenceId).displayId||x.evidenceId)+' '+E(x.evidenceId).title+(x.relationLevel==='supplement'?' · 本人补充':x.relationLevel==='indicator'?' · 指标共用':x.relationBasis==='catalog-candidate'?' · 目录候选':''))+'</option>').join('')+'<option value="__other__">补充查阅其他材料…</option><option value="__add__">＋ 添加证据…</option></select><span class="bc-select-end"><span aria-hidden="true">▾</span><span id="evidence-count" class="bc-evidence-count" aria-label="本菜单共'+displayed.length+'份材料">'+displayed.length+'</span></span></span></label></div>';
    $('#evidence-choice').onchange=()=>{
      const selected=$('#evidence-choice').value;
      if(selected==='__add__'){$('#evidence-choice').value=evidence||'';addMaterial();return;}
      if(selected==='__other__'){$('#evidence-choice').value=evidence||'';info(`<h2>本平台材料库</h2><p>仅用于补充查阅，不自动加入本变量引用；补充材料不改变固定对应。</p>${B.evidence.map(e => `<p><button data-extra="${e.id}">${esc(e.displayId||e.id)} ${esc(e.title)}</button><small> ${esc(e.scope)}</small></p>`).join('')}<p class="bc-muted">请核对课程、年份与材料范围，不从其他课程拼出同一任务链。</p>`);return;}
      if(!E(selected)){jumpToPoint();return;}
      switchEvidence(selected);
    };
    if (evidence && E(evidence)) renderAsset(); else { window.BC_PDF_READER?.unmount(); window.BC_WEB_READER.unmount(); window.BC_ARCHIVE_READER.unmount();window.BC_ANNOTATIONS.reset();clearReaderTools();$('#reader-content').innerHTML = '<div class="bc-canvas bc-empty"><strong>'+esc(variable)+' 原引用尚未回溯到可用原件</strong><p>当前没有可固定打开的原文位置。上方材料仅为目录候选或指标共用，不能视为已补齐本点证据。</p></div>'; }
    if (R.gaps?.[variable]?.length) $('#evidence-picker').insertAdjacentHTML('beforeend', '<details class="bc-reference-gap"><summary>本点材料缺口</summary><p>'+R.gaps[variable].map(esc).join(' ')+'</p></details>');
    $('#context-note').innerHTML = '';
  }
  root.addEventListener('click', ev => {
    const b = ev.target.closest('[data-extra]'); if (!b) return;
    $('#info-dialog').close();switchEvidence(b.dataset.extra);
  });
  function family(e) { return e.contextGroup || '原件材料'; }
  function citeSource(d,e){
    const ref=d.refs.find(x=>x.evidenceId===e.id);if(!ref||!e.assets.length)return;
    ref.sourceFiles||=[];const sources=readerMode==='pdf-zh'?[{...e.pdfTranslation,language:'zh'}]:[{...e.assets[e.type==='PDF'||e.pages?0:page],language:e.language||'original'}];
    if(readerMode==='pdf-pair'&&e.pdfTranslation)sources.push({...e.pdfTranslation,language:'zh'});
    for(const s of sources){const value={path:s.path,sha256:s.sha256||window.BC_ANNOTATIONS.sourceSHA(s.path),language:s.language,page:e.type==='PDF'?page+1:1};if(!ref.sourceFiles.some(x=>JSON.stringify(x)===JSON.stringify(value)))ref.sourceFiles.push(value);}
  }
  function addMaterial(){
    if(!requireSession())return;if($('#annotation-candidate')){toast('请先保存或取消待确认标注。');return;}persistDraft();
    window.BC_MATERIALS.open({evidenceId:evidence,addedBy:state.coderId,onSaved:(id,associate,duplicate)=>{
      if(associate){state.supplementAssociations||={};const ids=state.supplementAssociations[variable]||=[];if(!ids.includes(id))ids.push(id);}
      save();switchEvidence(id);renderForm();toast(duplicate?'已复用已有材料；未自动引用或编码。':'材料已保存到本机平台库；未自动引用或编码。');
    }});
  }
  function sourceStrip(e,relation) {
    const target=fixedTarget(e.id), qualifier=!target?'补充查阅':target.relationLevel==='indicator'?'指标共用':target.relationBasis==='catalog-candidate'?'目录候选':'固定对应';
    const archive=readerMode==='archive'?e.archive:null;
    if(archive?.scope)relation={...relation,scope:archive.scope};
    const pdfFiles=(e.pdfTranslation?'<h3>PDF版本</h3><p><a href="'+esc(e.assets[0].path)+'" target="_blank" rel="noopener">原件 ↗</a> · <a href="'+esc(e.pdfTranslation.path)+'" target="_blank" rel="noopener">中文单语PDF ↗</a>'+(e.pdfTranslation.bilingual?' · <a href="'+esc(e.pdfTranslation.bilingual.path)+'" target="_blank" rel="noopener">交替双语PDF ↗</a>':'')+'</p><p>左右对照使用原文与中文单语版，联动翻页、独立滚动。</p><p>'+esc(e.pdfTranslation.notice)+'</p>':'')+(e.supplementFiles?.length?'<h3>补充来源</h3>'+e.supplementFiles.map(x=>'<p>'+esc(x.title+'；'+(x.capturedDate||'采集日期未登记')+'；'+(x.sourceNote||'来源待补'))+' <a href="'+esc(x.asset?.path||x.url)+'" target="_blank" rel="noopener noreferrer">文件／来源 ↗</a></p>').join(''):'');
    const details='<p>'+esc(e.id+' '+e.title)+'</p><p>材料范围：'+esc(e.scope)+'</p><p>定位：'+esc(target?.locator||relation?.locator||'由本人定位')+'</p>'+(D.entries[e.id]?'<p>展示：'+D.entries[e.id].visible.length+'段；相同正文的'+Object.keys(D.entries[e.id].aliases).length+'段重复留存已隐藏。原留存编号及历史引用保持。</p>':'')+'<p>采集：'+esc(e.dates.length?e.dates.join(' / '):'未登记')+'；角色：'+esc(e.role)+'</p><p>'+esc(e.limit)+'</p><p>'+esc(e.url)+'</p>'+(e.archive?'<p>'+esc(e.archive.notice)+'</p>':'')+pdfFiles+(relation?.relationBasis==='catalog-candidate'?'<p>来自目录候选登记，需本人核查对应关系。</p>':'');
    const version=readerMode==='web'?'实时网页，可能已更新':['zh','pdf-zh'].includes(readerMode)?'中文辅助，待核对':readerMode==='translation-en'?'英文提取文字，排版请核对原件':e.archive && readerMode==='retained'?'历史留存':readerMode==='archive' || readerMode==='bilingual'?'已采材料 · 译文仅作辅助':'已采原件';
    const notice=readerMode==='pdf-pair'?'联动翻页 · 独立滚动 · 译文待核对':readerMode==='web'?'实时网页':readerMode==='translation-en'?'提取文字':['zh','pdf-zh','bilingual'].includes(readerMode)||(readerMode==='archive'&&readingLanguage!=='original')?'译文待核对':'';
    return '<div class="bc-source-header">'+window.BC_WEB_READER.navigation(e,readerMode)+window.BC_WEB_READER.languageControls(e,readerMode,readingLanguage)+'<span id="reader-source-note">'+notice+'</span><div class="bc-reader-commands"><button id="reader-focus" aria-pressed="'+readingOnly+'">'+(readingOnly?'返回编码布局':'放大阅读')+'</button>'+(target?'<button id="locate-current">回到本点位置</button>':'')+'<button id="reader-info">材料信息</button><button id="cite-current">'+(readerMode==='web'?'引用所读网页':'引用当前材料')+'</button>'+(window.BC_WEB_READER.sourceURL(e)?'<button id="cite-online">引用所读原网页</button>':'')+'</div><div id="reader-source-info" hidden><h2>材料信息</h2><strong>'+esc(e.id+' · '+qualifier)+'</strong><p id="reader-version-note">'+esc(version)+'</p>'+details+'</div></div>';
  }
  function clearReaderTools() {
    $('#reader-tools').open=false;$('#reader-tools').hidden=true;
    for(const id of ['reader-options','reader-format-tools','reader-reading-actions','reader-material-tools','reader-source-status','reader-page-tools','annotation-tools'])$('#'+id).replaceChildren();
  }
  function combineReaderTools() {
    const header=$('#reader-content .bc-source-header'), toolbar=$('#reader-content .bc-reader-toolbar, #reader-content .bc-pdf-toolbar');
    if(header)$('#reader-options').append(header);
    if(toolbar){
      $('#reader-format-tools').append(toolbar);
      for(const node of toolbar.querySelectorAll('[data-pdf="prev"],label:has([data-pdf="page"]),[data-pdf="total"],[data-pdf="next"],#asset-prev,#asset-select,#asset-next,#translation-prev,#translation-position,#translation-next,label:has(#archive-state)'))$('#reader-page-tools').append(node);
    }
    for(const id of ['reader-focus','locate-current'])if($('#'+id))$('#reader-reading-actions').append($('#'+id));
    for(const id of ['reader-info','cite-current','cite-online'])if($('#'+id))$('#reader-material-tools').append($('#'+id));
    if($('#reader-source-note'))$('#reader-source-status').append($('#reader-source-note'));
    const details=$('#reader-source-info');
    if(details)for(const note of $$('#reading-toolbar .bc-archive-note, #reading-toolbar .bc-translation-note, #reading-toolbar .bc-language-note'))details.append(note);
    $('#reader-tools').hidden=false;
  }
  function zoomEvidence(action) {
    if(!['in','out','fit'].includes(action) || view!=='coding' || root.classList.contains('bc-show-manual') || $('dialog[open]'))return false;
    if($('#annotation-candidate')){toast('请先保存或取消当前标注，再缩放证据。');return false;}
    const button=$('[data-pdf="'+({in:'larger',out:'smaller',fit:'fit'}[action])+'"]') || $('#'+({in:'zoom-in',out:'zoom-out',fit:'zoom-reset'}[action]));
    if(button&&!button.disabled){button.click();return true;}
    if(!$('#archive-frame,#translation-frame,#local-html-frame'))return false;
    const value=action==='fit'?100:Math.max(50,Math.min(400,zoom+(action==='in'?25:-25)));
    const archiveScale=$('#archive-zoom');
    if(action==='fit'&&archiveScale&&archiveScale.value!=='fit'){
      zoom=100;archiveScale.value='fit';archiveScale.onchange();rememberViewer();return true;
    }
    if(!window.BC_ANNOTATIONS.setZoom(value))return false;
    zoom=value;rememberViewer();toast(action==='fit'?'证据已恢复适宽':'证据缩放 '+zoom+'%');return true;
  }
  function renderAsset(useImages = false) {
    window.BC_ANNOTATIONS.reset();
    clearReaderTools();
    clearTimeout(translationTimer);
    $('#reader-content').dataset.evidence=evidence;$('#reader-content').dataset.page=page;
    const e = currentEvidence(); window.BC_WEB_READER.unmount(); window.BC_ARCHIVE_READER.unmount();
    if(['archive','zh','bilingual','translation-en','pdf-zh','pdf-pair'].includes(readerMode))zoom=Math.max(50,Math.min(400,zoom));
    if(e.type==='链接')renderLinkAsset(e);
    else if (readerMode === 'web') renderWebAsset(e);
    else if (readerMode === 'archive' && e.archive) renderArchiveAsset(e);
    else if (['zh','bilingual','translation-en'].includes(readerMode) && e.translation) renderTranslationAsset(e);
    else if (e.type === 'PDF' && !useImages) renderPDFAsset(e);
    else renderRetainedAsset(e,useImages);
    combineReaderTools();
  }
  function renderRetainedAsset(e,useImages) {
    window.BC_PDF_READER?.unmount();
    const paths = e.pages || e.assets.map(a => a.path);
    page = Math.max(0, Math.min(paths.length - 1, Number.isFinite(page) ? page : 0));
    const indexes=e.pages||e.activeFile?paths.map((_,n)=>n):D.entries[e.id]?.visible||paths.map((_,n)=>n);
    if(!e.pages)page=shownAsset(e,page);
    const position=indexes.indexOf(page);
    const isHTML = paths[page].endsWith('.html');
    // shortcut: 静态HTML只恢复既有章节锚点，需连续段落记忆时接入受控归档阅读器。
    const relation = candidates().find(x => x.evidenceId === e.id);
    const target = fixedTarget(e.id);
    const localAnchor=(target?.assetIndex===page?target.anchor:null)||e.assets[page]?.anchor||'';
    const localSource=paths[page]+'?v='+B.version+'&point='+encodeURIComponent(variable);
    const key = variable + ':' + evidence + ':' + readerFile;
    if (lastReaderKey !== key) { lastReaderKey = key; $('#reader-content').scrollTop = 0; }
    $('#reader-content').innerHTML=sourceStrip(e,relation)+'<div class="bc-reader-toolbar">'+(indexes.length>1?'<button id="asset-prev" '+(position===0?'disabled':'')+' aria-label="上一片段">←</button><select id="asset-select" aria-label="留存片段">'+indexes.map((n,order)=>'<option value="'+n+'" '+(n===page?'selected':'')+'>'+esc((order+1)+' / '+indexes.length+' · '+shownLabel(e,n))+'</option>').join('')+'</select><button id="asset-next" '+(position===indexes.length-1?'disabled':'')+' aria-label="下一片段">→</button>':'')+'<input id="page-input" type="hidden" value="'+(page+1)+'">'+(isHTML?'':'<button id="zoom-out" aria-label="缩小">−</button><span id="image-zoom-label">'+Math.round(zoom)+'%</span><button id="zoom-in" aria-label="放大">＋</button><button id="zoom-reset">适宽</button><button id="zoom-native">原图尺寸</button>')+'<a href="'+e.assets[e.pages?0:page].path+'" target="_blank" rel="noopener">原件 ↗</a></div><div class="bc-canvas"><p class="bc-reading-label">'+esc(e.pages?'物理页'+(page+1):shownLabel(e,page)+' · 原留存视图'+(page+1))+'</p>'+(isHTML?'<iframe id="local-html-frame" title="'+e.id+' 正文全文" sandbox="'+(window.BC_ANNOTATION_SOURCES.viewers[paths[page]]?'allow-scripts':'')+'"></iframe>':'<div class="bc-image-scroll"><div class="bc-image-stage" style="width:'+zoom+'%"><img id="evidence-image" src="'+paths[page]+'" alt="'+e.id+' 完整原图"><div class="bc-image-marker" hidden><span>对应位置</span></div></div></div>')+'</div>';

    bindReaderModes(e);
    if(isHTML){
      const frame=$('#local-html-frame'),path=paths[page];
      frame.src=window.BC_ANNOTATIONS.prepareFrame(frame,{view:'html',path,sha256:window.BC_ANNOTATIONS.sourceSHA(path),language:'original',page:page+1},localSource+(localAnchor?'#'+localAnchor:''));
    }
    const turn = n => { page = e.pages?Math.max(0,Math.min(paths.length-1,n)):shownAsset(e,Math.max(0,Math.min(paths.length-1,n)));focusPending=false;rememberViewer();renderAsset(useImages); };
    if ($('#asset-select')) $('#asset-select').onchange = () => turn(Number($('#asset-select').value));
    if ($('#asset-prev')) $('#asset-prev').onclick = () => turn(indexes[position-1]); if ($('#asset-next')) $('#asset-next').onclick = () => turn(indexes[position+1]);
    $('#page-input').onchange = () => turn(Number($('#page-input').value) - 1);
    if (!isHTML) {
      const image=$('#evidence-image'),supplement=window.BC_MATERIALS?.snapshot().items.find(x=>x.asset?.path===paths[page]);let verified=!supplement;
      const positionImage=()=>{
        if($('#evidence-image')!==image||!image.naturalWidth||!verified)return;
        const region=target?.assetIndex===page?target.region:null,stage=$('.bc-image-stage'),box=$('.bc-image-scroll');
        if(focusPending&&(!box.clientWidth||!box.clientHeight))return;
        if(region){
          const mark=$('.bc-image-marker');
          mark.style.cssText='left:'+100*region[0]/image.naturalWidth+'%;top:'+100*region[1]/image.naturalHeight+'%;width:'+100*region[2]/image.naturalWidth+'%;height:'+100*region[3]/image.naturalHeight+'%';
          mark.hidden=false;
          if(focusPending){
            // Locate the evidence without magnifying and cropping its surrounding context.
            stage.style.width=zoom+'%';
            const scale=image.clientWidth/image.naturalWidth;
            box.scrollLeft=Math.max(0,region[0]*scale-(box.clientWidth-region[2]*scale)/2);
            box.scrollTop=Math.max(0,region[1]*scale-22);
            $('#image-zoom-label').textContent=Math.round(zoom)+'%';rememberViewer();
          }
        }
        if(!focusPending){const saved=viewer[variable]?.positions?.[evidence]?.scroll;if(saved){box.scrollTop=Number(saved.top)||0;box.scrollLeft=Number(saved.left)||0;}}
        focusPending=false;
        window.BC_ANNOTATIONS.attachSurface({element:stage,width:image.naturalWidth,height:image.naturalHeight,image:true,source:{path:paths[page],sha256:window.BC_ANNOTATIONS.sourceSHA(paths[page]),language:e.language||'original',page:page+1}});
      };
      image.onload=positionImage;if(image.complete)positionImage();
      if(supplement)window.BC_MATERIALS.bytes(supplement.id).then(raw=>{if($('#evidence-image')!==image)return;verified=true;const url=URL.createObjectURL(new Blob([raw],{type:supplement.asset.path.endsWith('.png')?'image/png':'image/jpeg'}));image.addEventListener('load',()=>URL.revokeObjectURL(url),{once:true});image.src=url;}).catch(error=>{if($('#evidence-image')===image){image.remove();$('.bc-canvas').textContent=error.message;}});
      $('#zoom-out').onclick = () => { zoom = Math.max(50, zoom - 25); rememberViewer(); renderAsset(useImages); };
      $('#zoom-in').onclick = () => { zoom = Math.min(800, zoom + 25); rememberViewer(); renderAsset(useImages); };
      $('#zoom-reset').onclick = () => { zoom = 100; rememberViewer(); renderAsset(useImages); };
      $('#zoom-native').onclick=()=>{
        const image=$('#evidence-image'),box=$('.bc-image-scroll');
        if(!image.naturalWidth||!box.clientWidth)return;
        zoom=Math.max(50,Math.min(800,image.naturalWidth/box.clientWidth*100));
        rememberViewer();renderAsset(useImages);
      };
      $('#evidence-image').onerror = () => $('.bc-canvas').innerHTML = '<p class="bc-file-error">材料无法打开，请核查目录是否完整复制，并记录具体缺口。此情况不自动赋码。</p>';
    }
    $('#cite-current').onclick = () => {
      if (!requireSession()) return; persistDraft(); const d = copy(effective());
      if (!d.refs.some(x => x.evidenceId === e.id)) d.refs.push({evidenceId:e.id,location:e.pages ? '物理页' + (page + 1) : isHTML ? 'HTML全文（请补章节）' : '留存视图' + (page + 1) + '（请补区域）',roleContext:e.scope,assessment:'unreviewed'});
      citeSource(d,e);d.status = 'draft'; d.updatedAt = now(); state.drafts[variable] = d; save(); renderForm(); renderDirectory(); toast('已引用当前材料，请补具体定位和支持范围。');
    };
  }
  function renderPDFAsset(e) {
    const relation = candidates().find(x => x.evidenceId === e.id);
    const currentVariable = variable;
    const paired=readerMode==='pdf-pair'&&!!e.pdfTranslation,chinese=readerMode==='pdf-zh'&&!!e.pdfTranslation;
    $('#reader-content').innerHTML = `${sourceStrip(e, relation)}<div id="embedded-pdf-reader"></div>`;
    bindReaderModes(e);
    window.BC_PDF_READER[paired?'mountPair':'mount']({host:$('#embedded-pdf-reader'),evidenceId:chinese?e.pdfTranslation.documentId:e.documentId||e.id,label:chinese?'中文译本':'PDF原文',translation:e.pdfTranslation,startPage:page,startZoom:zoom,startScroll:focusPending?null:viewer[variable]?.positions?.[e.id]?.[chinese?'translationScroll':'scroll'],translationScroll:focusPending?null:viewer[variable]?.positions?.[e.id]?.translationScroll,sourcePath:chinese?e.pdfTranslation.path:e.assets[0].path,
      onChange:position => { if (evidence !== e.id || variable !== currentVariable) return; page = position.page; zoom = position.zoom;$('#reader-content').dataset.page=page;rememberViewer(); },
      onAnnotationPage:details => {if(evidence!==e.id || variable!==currentVariable)return;if(!paired)window.BC_ANNOTATIONS.reset();const translated=chinese||details.side==='translation',path=translated?e.pdfTranslation.path:e.assets[0].path;window.BC_ANNOTATIONS.attachSurface({...details,slot:details.side||'default',image:false,source:{path,sha256:window.BC_ANNOTATIONS.sourceSHA(path),language:translated?'zh':e.language||'original',page:details.page}});},
      onFallback:() => {if(e.supplemental||e.activeFile){toast('补充PDF无法读取，请核对原件；已有记录保留。');return;}readerMode='retained';readingLanguage='original';renderAsset(true);if(chinese||paired)toast('译本或对照PDF未能显示，已返回英文原件的页面图片。');}});
    focusPending=false;
    $('#cite-current').onclick = () => {
      if (!requireSession()) return; persistDraft(); const d = copy(effective());
      const location = (chinese?'中文译本PDF物理页':'PDF物理页') + (page + 1) + '（请补章节或段落）';
      const ref = d.refs.find(x => x.evidenceId === e.id);
      if (ref) { if (!ref.location.includes(location)) ref.location = [ref.location, location].filter(Boolean).join('；'); }
      else d.refs.push({evidenceId:e.id,location,roleContext:e.scope,assessment:'unreviewed'});
      citeSource(d,e);d.status = 'draft'; d.updatedAt = now(); state.drafts[variable] = d; save(); renderForm(); renderDirectory(); toast('已引用当前PDF物理页，请补具体段落及支持范围。');
    };
  }
  function renderArchiveAsset(e) {
    window.BC_PDF_READER?.unmount();
    const target=fixedTarget(e.id), key=variable+':'+e.id;
    const position=focusPending?null:archivePositions[key];
    focusPending=false;
    $('#reader-content').innerHTML=sourceStrip(e,candidates().find(x=>x.evidenceId===e.id))+'<div id="embedded-archive-reader"></div>';
    bindReaderModes(e);
    window.BC_ARCHIVE_READER.mount({host:$('#embedded-archive-reader'),evidence:e,startAnchor:target?.archiveAnchor || target?.anchor,startState:target?.archiveState,position,language:readingLanguage==='original'?'en':readingLanguage,
      onPosition:x=>{archivePositions[key]=x;const button=$('#reader-language'),label={en:x.originalLanguage==='original'?'原文':'英文',zh:'中文',bilingual:'双语'};button.disabled=x.translationAvailable===false;button.dataset.language=x.mode==='en'?'original':x.mode;button.textContent=label[x.mode]+(button.disabled?'':' ↻');button.title=button.disabled?'本次留存没有译文；'+(x.languageNote||'保留实际原文'):'当前'+label[x.mode]+'；点击切换为'+{en:'中文',zh:'双语',bilingual:label.en}[x.mode];button.setAttribute('aria-label',button.title);$('#reader-source-note').textContent=x.mode==='en'?(x.languageNote||''):'译文待核对';$('#reader-version-note').textContent=x.mode==='en'?'已采'+label.en+'；'+(x.languageNote||'保留原文'):'已采材料 · 译文仅作辅助';},
      onFallback:reason=>{readerMode='retained';focusPending=true;renderAsset();if(reason)toast(reason);}});
    $('#cite-current').onclick=()=>{
      if(!requireSession())return;
      const reading=window.BC_ARCHIVE_READER.reading();
      if(!reading){toast('归档仍在加载或定位未完成，请显示正文后再引用。');return;}
      persistDraft();const d=copy(effective());
      let ref=d.refs.find(x=>x.evidenceId===e.id);
      if(!ref){ref={evidenceId:e.id,location:'',roleContext:e.archive.scope || e.scope,assessment:'unreviewed'};d.refs.push(ref);}
      ref.archiveReadings ||= [];
      if(ref.archiveReadings.length>=100){toast('此材料已登记100条归档查阅，请先备份并核查重复引用。');return;}
      ref.archiveReadings.push(reading);
      const location='MHTML '+new Date(reading.capturedAt).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})+' · '+(reading.captureStateLabel?reading.captureStateLabel+' · ':'')+reading.location+' · '+(reading.language==='original'?'原文阅读副件':reading.language==='en'?'英文原文阅读副件':reading.language==='zh'?'中文辅助，待核对':'双语辅助，待核对');
      ref.location=[ref.location,location].filter(Boolean).join('；');
      d.status='draft';d.updatedAt=now();state.drafts[variable]=d;save();renderForm();renderDirectory();toast('已登记本人引用的归档版本与段落。');
    };
  }
  function renderTranslationAsset(e) {
    window.BC_PDF_READER?.unmount();
    const target=fixedTarget(e.id), pdf=e.type==='PDF', indexes=pdf?Array.from({length:e.pageCount || e.pages.length},(_,n)=>n):(D.entries[e.id]?.visible || e.assets.map((_,n)=>n));
    page=pdf?Math.max(0,Math.min(indexes.length-1,page)):shownAsset(e,page);
    const position=indexes.indexOf(page), mode=readerMode==='translation-en'?'en':readerMode, sourcePage=pdf?page+1:0;
    const url=e.translation.viewer+'?app='+encodeURIComponent(A.version)+'&evidence='+encodeURIComponent(e.id)+'&mode='+mode+'&embed=1&asset='+page+(pdf?'&page='+sourcePage:'')+((target?.assetIndex===page && target.anchor)?'&anchor='+encodeURIComponent(target.anchor):'');
    const relation=candidates().find(x=>x.evidenceId===e.id);
    $('#reader-content').innerHTML=sourceStrip(e,relation)+'<div class="bc-reader-toolbar bc-translation-toolbar"><button id="translation-prev" '+(position===0?'disabled':'')+' aria-label="译文上一页或片段">←</button><select id="translation-position" aria-label="译文对应原页或片段">'+indexes.map((n,i)=>'<option value="'+n+'" '+(page===n?'selected':'')+'>'+esc(pdf?'原PDF物理页 '+(n+1)+' / '+indexes.length:(i+1)+' / '+indexes.length+' · '+shownLabel(e,n))+'</option>').join('')+'</select><button id="translation-next" '+(position===indexes.length-1?'disabled':'')+' aria-label="译文下一页或片段">→</button><span class="bc-translation-note">译文 / OCR 仅作辅助 · 待核对</span><a href="'+esc((window.BC_ANNOTATION_SOURCES.viewers[e.translation.viewer]||e.translation.viewer)+url.slice(e.translation.viewer.length).replace('&embed=1',''))+'" target="_blank" rel="noopener">展开译文 ↗</a></div><div class="bc-canvas bc-translation-canvas"><p id="translation-status" role="status">正在加载辅助译文… <button id="translation-use-original">显示原始证据</button></p><iframe id="translation-frame" title="'+esc(e.id+' 中文辅助与原文对照')+'" sandbox="allow-scripts allow-popups"></iframe></div>';
    bindReaderModes(e);
    const frame=$('#translation-frame');
    frame.src=window.BC_ANNOTATIONS.prepareFrame(frame,{view:'translation',path:e.translation.viewer,sha256:window.BC_ANNOTATIONS.sourceSHA(e.translation.viewer),language:mode,mode,page:page+1},url);
    const useOriginal=()=>{
      if(!frame.isConnected)return;
      readerMode='retained';focusPending=true;renderAsset();toast('辅助译文暂未显示，已返回原始证据。');
    };
    $('#translation-use-original').onclick=useOriginal;
    frame.onerror=useOriginal;
    translationTimer=setTimeout(()=>{if(frame.dataset.ready!=='true')useOriginal();},6500);
    const turn=n=>{page=n;rememberViewer();renderAsset();};
    $('#translation-position').onchange=ev=>turn(Number(ev.target.value));
    $('#translation-prev').onclick=()=>turn(indexes[position-1]);
    $('#translation-next').onclick=()=>turn(indexes[position+1]);
    $('#cite-current').onclick=()=>{
      if(!requireSession())return;persistDraft();const d=copy(effective());
      const location=pdf?'PDF物理页'+(page+1)+'（辅助译文阅读，请核对原文）':e.type==='HTML'?'已采HTML '+(target?.anchor || '全文')+'（辅助译文阅读，请核对原文）':'留存视图'+(page+1)+'（OCR辅助译文，请核对原图）';
      if(!d.refs.some(x=>x.evidenceId===e.id && x.location===location)){
        const ref=d.refs.find(x=>x.evidenceId===e.id);
        if(ref)ref.location=[ref.location,location].filter(Boolean).join('；');
        else d.refs.push({evidenceId:e.id,location,roleContext:e.scope,assessment:'unreviewed'});
      }
      d.status='draft';d.updatedAt=now();state.drafts[variable]=d;save();renderForm();renderDirectory();toast('引用仍指向原证据与原页码，请核对原文。');
    };
  }
  function bindReaderModes(e) {
    window.BC_ANNOTATIONS.controls();
    if($('#locate-current'))$('#locate-current').onclick=()=>readerMode==='archive'?window.BC_ARCHIVE_READER.locate():jumpToTarget(fixedTarget(e.id));
    $('#reader-focus').onclick=()=>{persistDraft();readingOnly=!readingOnly;root.classList.remove('bc-show-manual');syncEncodingBar();};
    $('#reader-info').onclick=()=>{$('#reader-tools').open=false;info($('#reader-source-info').innerHTML);};
    $('#reader-language').onclick=()=>{
      if($('#reader-language').disabled)return;
      if($('#annotation-candidate')){toast('请先保存或取消待确认标注，再切换语言。');return;}
      persistDraft();rememberViewer();readingLanguage={original:'zh',zh:'bilingual',bilingual:'original'}[$('#reader-language').dataset.language];
      if(readerMode==='archive')window.BC_ARCHIVE_READER.setLanguage(readingLanguage==='original'?'en':readingLanguage);
      else {readerMode=e.pdfTranslation&&['retained','pdf-zh','pdf-pair'].includes(readerMode)?defaultReader(e):{original:'translation-en',zh:'zh',bilingual:'bilingual'}[readingLanguage];focusPending=false;renderAsset();}
      save();
    };
    if($('#cite-online'))$('#cite-online').onclick=()=>{
      if(!requireSession())return;persistDraft();$('#reader-tools').open=false;
      info('<h2>引用本人所读原网页</h2>'+window.BC_WEB_READER.citationForm(e)+'<button id="confirm-online-citation" class="bc-primary">确认引用</button>');
      $('#confirm-online-citation').onclick=()=>{const reading=window.BC_WEB_READER.readCitation(e,$('#info-content'));if(reading&&recordOnlineReading(e,reading))$('#info-dialog').close();};
    };
    window.BC_WEB_READER.bindNavigation(root, mode => {
      readerFile='';
      if(mode==='translation'){mode=e.translation&&e.translation.defaultMode==='bilingual'?'bilingual':'zh';readingLanguage=mode;}
      if(e.pdfTranslation&&mode==='retained')readingLanguage='original';
      persistDraft();rememberViewer();readerMode=mode;
      focusPending=mode==='retained';
      renderAsset();
    });
    root.querySelectorAll('[data-reader-file]').forEach(button=>button.onclick=()=>{
      if($('#annotation-candidate')){toast('请先保存或取消待确认标注。');return;}
      persistDraft();rememberViewer();readerFile=button.dataset.readerFile;readerMode='retained';readingLanguage='original';page=0;zoom=100;focusPending=false;renderAsset();rememberViewer();
    });
  }
  function renderLinkAsset(e){
    window.BC_PDF_READER?.unmount();$('#reader-content').innerHTML=sourceStrip(e,null)+'<section class="bc-link-material"><h2>'+esc(e.title)+'</h2><p>仅登记网页链接，正文尚未留存。请在新窗口阅读后填写实际地址与定位，确认本人已读到正文。</p><p><a href="'+esc(e.url)+'" target="_blank" rel="noopener noreferrer">打开原网页 ↗</a></p>'+window.BC_WEB_READER.citationForm(e)+'</section>';bindReaderModes(e);$('#annotation-tools').replaceChildren();
    $('#cite-current').textContent='引用本人所读网页';$('#cite-current').onclick=()=>{if(!requireSession())return;const reading=window.BC_WEB_READER.readCitation(e,$('#reader-content'));if(reading)recordOnlineReading(e,reading);};
  }
  function renderWebAsset(e) {
    window.BC_PDF_READER?.unmount();
    const relation = candidates().find(x => x.evidenceId === e.id);
    $('#reader-content').innerHTML = `${sourceStrip(e,relation)}<div id="embedded-web-reader"></div>`;
    bindReaderModes(e); window.BC_WEB_READER.mount($('#embedded-web-reader'),e,()=>{readerMode='retained';focusPending=true;renderAsset();});
    $('#cite-current').onclick = () => {
      if (!requireSession()) return;
      const reading = window.BC_WEB_READER.readCitation(e); if (!reading) return;
      recordOnlineReading(e,reading);
    };
  }
  function recordOnlineReading(e,reading) {
      persistDraft(); const d = copy(effective());
      let ref = d.refs.find(x => x.evidenceId === e.id);
      if (!ref) { ref = {evidenceId:e.id,location:'',roleContext:e.scope,assessment:'unreviewed'}; d.refs.push(ref); }
      ref.onlineReadings ||= [];
      if (ref.onlineReadings.length >= 100) { toast('本材料已有100条原网页查阅记录，请先备份并核查重复引用。'); return false; }
      ref.onlineReadings.push(reading);
      const locator = '原网页 ' + reading.location + '（本人查阅 ' + reading.consultedAt.slice(0,10) + '）';
      ref.location = [ref.location,locator].filter(Boolean).join('；');
      d.status = 'draft'; d.humanConfirmedAt = null; d.updatedAt = now(); state.drafts[variable] = d;
      const saved=save(); renderForm(); renderDirectory();if(saved)toast('已另记本人所读网页地址、定位和查阅时间，请核对版本与范围。');return saved;
  }
  function onlineRefNote(ref) {
    return ref?.onlineReadings?.length ? `<p class="bc-online-ref">本人引用原网页 ${ref.onlineReadings.length} 次；实时页面与采集留存分开记录。${ref.onlineReadings.map(x => esc(x.consultedAt.slice(0,10) + ' ' + x.location + ' ' + x.reportedUrl)).join('；')}</p>` : '';
  }
  function renderForm() {
    const v = V(variable), d = effective(), special = chosenSpecial(d.codes, v), listed = candidates().map(x => x.evidenceId);
    const references = [...new Set([...listed, ...d.refs.map(x => x.evidenceId)])];
    const legacy = state?.legacySnapshot?.links?.filter(x => x.variableId === variable) || [];
    const legacyDrafts = Object.values(state?.legacySnapshot?.drafts || {}).filter(x => x.variableId === variable && x.codes?.length);
    const notesOpen=$('.bc-optional-notes')?.open||false;
    $('#coding-form').innerHTML = `<div class="bc-rule-label">${variable} · ${esc(v.type)} · ${badge(workStatus(variable))}</div><div class="bc-form-evidence"><span>${esc(variable+' ↔ '+(fixedPoint().primary?.evidenceId||'原文缺口'))}</span><button id="form-locate-point" class="bc-text-button">查看本点对应证据</button></div>${manualBlock(v)}<div id="annotation-list"></div><form id="entry-form" data-variable="${variable}"><fieldset class="bc-options"><legend>${v.type.includes('多选') ? '多选；0、X 均与其他码互斥' : v.type.includes('阶段') ? '单选；仅最高完整阶段' : '单选；一个主码'} · 未填写不赋值</legend>${v.options.map(o => `<label class="bc-option"><input type="${v.type.includes('多选') ? 'checkbox' : 'radio'}" name="code" value="${o.value}" ${d.codes.includes(o.value) ? 'checked' : ''}><span><b>${o.value}</b>${esc(o.definition)}</span></label>`).join('')}</fieldset><div class="bc-form-actions"><button type="button" data-save="completed" class="bc-primary">保存编码</button><button type="button" id="save-next" class="bc-primary">保存并下一项 →</button><details class="bc-save-more"><summary>其他操作</summary><button type="button" data-save="draft">暂存</button><button type="button" data-save="review">保存待复核</button><button type="button" id="next-point">暂存并下一项</button></details></div><p class="bc-inline-note">选择编码即可保存，补充内容均可留空。</p><details class="bc-optional-notes" ${notesOpen ? 'open' : ''}><summary>备注与引用（可选）</summary><button type="button" id="clear-codes" class="bc-text-button">清空本人本次选择</button><details class="bc-references" ${d.refs.length ? 'open' : ''}><summary>本次引用 ${d.refs.length} 条证据 · 定位与支持范围</summary><p class="bc-inline-note">勾选本人实际引用的材料；待核对、范围受限或关联不当均可说明，不默认视为支持。</p>${references.map(id => { const e = E(id), ref = d.refs.find(x => x.evidenceId === id); return `<div class="bc-reference"><label><input name="ref" type="checkbox" value="${id}" ${ref ? 'checked' : ''}>${id} ${esc(e.title)}</label><div class="bc-ref-fields" ${ref ? '' : 'hidden'}><input data-location="${id}" aria-label="${id} 证据定位" placeholder="物理页、视图、区域或段落" value="${esc(ref?.location || '')}"><input data-context="${id}" aria-label="${id} 范围" placeholder="课程 / 版本 / 角色 / 任务范围" value="${esc(ref?.roleContext || e.scope)}"><select data-assessment="${id}" aria-label="${id} 引用作用">${[['unreviewed','待本人核对'],['support','本人认为支持判断'],['limited','存在范围限制或不足'],['irrelevant','本人认为关联不恰当']].map(([val,label]) => `<option value="${val}" ${(ref?.assessment || 'unreviewed') === val ? 'selected' : ''}>${label}</option>`).join('')}</select>${onlineRefNote(ref)}</div></div>`; }).join('') || '<p class="bc-muted">当前无对应引用。可在阅读区主动查阅其他材料。</p>'}</details><div class="bc-form-fields">${noteSelect('basisType','判断依据类型（可选）',d.basisType)}<label>判断理由 / 客观依据（可选）<textarea name="reason" rows="3" placeholder="原件呈现了什么，为什么符合代码？">${esc(d.reason)}</textarea></label>${noteSelect('scopeType','适用范围类型（可选）',d.scopeType)}<label>适用范围补充（可选）<input name="roleContext" value="${esc(d.roleContext)}" placeholder="课程、版本、角色、学科或同一任务链"></label><label>待核问题（可选）<textarea name="question" rows="2" placeholder="记录材料缺口、权限或尚未查清的条件">${esc(d.question)}</textarea></label>${noteSelect('associationType','证据对应关系（可选）',d.associationType)}<label>对应关系补充（可选）<textarea name="associationIssue" rows="2" placeholder="哪些材料关联不恰当，哪些材料只能作旁证？">${esc(d.associationIssue)}</textarea></label></div><details class="bc-aux"><summary>ET / FA / UR 辅助字段</summary>${['ET','FA','UR'].map(k => `<fieldset><legend>${k === 'ET' ? '证据类型' : k === 'FA' ? '功能归属' : '未知原因'}</legend>${M.aux[k].map(o => `<label><input name="${k}" type="checkbox" value="${o.value}" ${d[k].includes(o.value) ? 'checked' : ''}><span>${o.value} ${esc(o.definition)}${o.note ? '；' + esc(o.note) : ''}</span></label>`).join('')}</fieldset>`).join('')}</details>${special === '0' ? `<div class="bc-special-box"><p>手册提示：0的判断应符合最低取证及否定条件；核查记录可选。</p><label><input name="zeroCheck" type="checkbox" ${d.zeroCheck ? 'checked' : ''}> 本人已完成本变量规定的最低取证</label><textarea name="zeroBasis" placeholder="记录具体核查范围与依据">${esc(d.zeroBasis)}</textarea></div>` : ''}${special === 'X' ? '<div class="bc-special-box">X的判定条件与UR说明见手册；辅助说明可选，未填写或打不开均不自动产生X。</div>' : ''}</details><p id="form-error" class="bc-form-error" role="alert"></p><p class="bc-inline-note">输入自动保存为草稿。已完成仅统计本人明确保存的变量判断。</p></form>${legacy.length || legacyDrafts.length ? `<details class="bc-legacy-notes"><summary>本人旧版的证据关联 / 草稿（未自动成为最终判断）</summary>${[...legacy,...legacyDrafts].map((r,n) => `<article class="bc-record-card"><p>${esc(r.codes.join('；'))} · ${esc(r.reason || '理由未填')}</p><p class="bc-muted">${esc(r.refs.map(x => x.evidenceId + ' ' + x.location).join('；'))}</p><button data-load-legacy="${n}">由本人加载为待复核草稿</button></article>`).join('')}</details>` : ''}`;
    window.BC_ANNOTATIONS.refresh();
    const f = $('#entry-form');
    $('#form-locate-point').onclick=()=>{showEvidence();jumpToPoint();};
    f.oninput = () => { if (!requireSession()) return; persistDraft(); };
    f.onchange = ev => {
      if (!requireSession()) return;
      const el = ev.target;
      if (el.name === 'code') {
        const option = v.options.find(o => o.value === el.value);
        if (el.checked) $$('[name=code]').forEach(x => { const o = v.options.find(o => o.value === x.value); if (x !== el && (option.special || o.special)) x.checked = false; });
        persistDraft(); renderForm();
      } else if (el.name === 'ref') { el.closest('.bc-reference').querySelector('.bc-ref-fields').hidden = !el.checked; persistDraft(); }
    };
    $('#clear-codes').onclick = () => { if (!requireSession()) return; $$('[name=code]').forEach(x => x.checked = false); persistDraft(); renderForm(); };
    $$('[data-save]').forEach(b => b.onclick = () => submit(b.dataset.save));
    $('#save-next').onclick = () => { if (submit('completed')) nextPoint(); };
    $('#next-point').onclick = () => { if (!requireSession()) return; if(persistDraft()!==false)nextPoint(); };
    $$('[data-load-legacy]').forEach(b => b.onclick = () => {
      if (!requireSession()) return; persistDraft(); const old = [...legacy,...legacyDrafts][Number(b.dataset.loadLegacy)];
      state.drafts[variable] = normalizeRecord(old, 'draft'); save(); renderForm(); renderDirectory(); toast('仅加载本人的旧关联为草稿，请重新复核后保存。');
    });
    if(cloudStatus)showCloudStatus(cloudStatus);
  }
  function nextPoint() { choose(M.variables[(M.variables.findIndex(v => v.id === variable) + 1) % M.variables.length].id); }
  function validation(d,status) {
    if(status==='completed'&&!d.codes.length)return '请选择编码后保存；未选择可暂存或标记待复核。';
    return '';
  }
  function submit(status) {
    if (!requireSession()) return false; const d = readForm(), error = validation(d, status);
    if (error) { $('#form-error').textContent = error; return false; }
    d.status = status; d.updatedAt = now(); d.humanConfirmedAt = status === 'completed' ? now() : null;
    state.records[variable] = d; delete state.drafts[variable]; const stored=save(true); renderDirectory(); renderForm(); top();
    if(!stored){toast('尚未确认保存成功，请留在本页重试或导出JSON。');return false;}
    toast(status === 'completed' ? '已保存本人对本变量的判断' : '已保存' + states[status]); return true;
  }
  function recordCard(id,r,isDraft=false) {
    const notes=[r.basisType,r.scopeType,r.associationType].filter(Boolean);
    const refs=r.refs.map(x=>x.evidenceId+' '+x.location+' '+x.roleContext).join('；');
    return '<article class="bc-record-card"><header><strong>'+esc(title(id))+'</strong>'+badge(isDraft?'draft':r.status)+'</header><p>本人选择：'+esc(r.codes.join('；')||'未填写')+'</p>'+(notes.length?'<p class="bc-muted">'+notes.map(esc).join('；')+'</p>':'')+(r.reason?'<p>'+esc(r.reason)+'</p>':'')+(refs?'<p class="bc-muted">'+esc(refs)+'</p>':'')+(r.question?'<p>待核：'+esc(r.question)+'</p>':'')+(r.associationIssue?'<p>关系问题：'+esc(r.associationIssue)+'</p>':'')+'<button data-open-point="'+id+'">返回本变量</button></article>';
  }
  function renderReview() {
    const missing = M.variables.filter(v => workStatus(v.id) === 'unstarted'), drafts = M.variables.filter(v => workStatus(v.id) === 'draft'), reviews = M.variables.filter(v => workStatus(v.id) === 'review');
    $('#review-panel').innerHTML = `<div class="bc-kicker">本人 ${esc(state?.coderId || '尚未开始')} · ${esc(state?.roundId || '')}</div><h2>按变量检查本轮任务</h2><p class="bc-muted">按预先整理的材料对应关系独立判断，所有代码共用本变量的阅读入口。${esc(coverageNote())}</p><div class="bc-summary-grid"><div><strong>${missing.length}</strong><span>未开始变量</span></div><div><strong>${drafts.length}</strong><span>草稿变量</span></div><div><strong>${reviews.length}</strong><span>待复核变量</span></div></div><div class="bc-review-tools"><button id="review-json" class="bc-primary">导出可恢复JSON备份</button><button id="review-xlsx">导出 Excel 结果</button><button id="review-import">导入备份 / 转换旧版</button><button id="review-legacy">查找本人旧版暂存</button><button id="review-undo">恢复导入前版本</button></div><p class="bc-muted">${serverMode?'本人记录即时存浏览器，并同步到服务器；请核对顶部双端保存状态。':'本人编码暂存在此浏览器localStorage，不上传。'}新增材料保存在${serverMode?'服务器材料库':'本机工作台目录'}；JSON包含记录与材料清单，迁移时还须复制整个工作台目录或完整材料包。新旧存储分开，导入须核对后另存。</p><h3>未开始 / 草稿 / 待复核入口</h3><div class="bc-checklist">${[...missing,...drafts,...reviews].map(v => `<button data-open-point="${v.id}">${v.id} ${states[workStatus(v.id)]}</button>`).join('')}</div><h3>本人全部变量记录</h3>${M.variables.filter(v => workStatus(v.id) !== 'unstarted').map(v => recordCard(v.id, effective(v.id), !!state?.drafts[v.id])).join('') || '<p class="bc-muted">尚无填写记录。</p>'}<h3>尚未固定的原文入口</h3><p class="bc-muted">${(R.actualReferenceGaps || []).join('、') || ('本批'+M.variables.length+'项变量均有固定阅读入口；这不表示材料完整或足以赋码')}。指标共用或目录候选不代表此缺口已补齐；缺少材料不解释成0、X或NA。</p><details class="bc-na"><summary>指标适用性意见（NA独立于变量代码）</summary><p class="bc-muted">NA只用于整指标结构性不适用，不用于没有找到或打不开。</p><select id="na-indicator" aria-label="适用性指标">${M.indicators.map(i => `<option value="${i.id}">${i.id} ${esc(i.title)}</option>`).join('')}</select><label><input id="na-check" type="checkbox">本人提出整指标NA意见</label><textarea id="na-reason" placeholder="结构性原因与核查依据 / 原件定位"></textarea><button id="save-na">保存待复核意见</button><div>${Object.entries(state?.applicability || {}).map(([id,a]) => '<p>' + esc(id + ' ' + a.value + ' ' + a.reason) + '</p>').join('')}</div></details>${state?.legacySnapshot ? `<h3>本人旧版记录保留</h3><p class="bc-muted">${state.legacySnapshot.links.length}条证据关联、${Object.keys(state.legacySnapshot.judgments).length}份对象判断、${Object.keys(state.legacySnapshot.drafts).length}份草稿，完整保留在JSON的legacySnapshot。关联不自动生成本版已完成状态。</p><button id="export-legacy">导出未改写的旧版JSON</button>` : ''}`;
    $$('[data-open-point]').forEach(b => b.onclick = () => choose(b.dataset.openPoint));
    $('#review-json').onclick = exportJSON; $('#review-xlsx').onclick = exportXLSX;
    $('#review-import').onclick = () => { if (requireSession()) $('#import-file').click(); };
    $('#review-legacy').onclick = findLegacy; $('#review-undo').onclick = undoImport;
    if ($('#export-legacy')) $('#export-legacy').onclick = () => downloadJSON(state.legacySnapshot, '本人旧版原记录');
    const showNA = () => { const a = state?.applicability[$('#na-indicator').value]; $('#na-check').checked = a?.value === 'NA'; $('#na-reason').value = a?.reason || ''; };
    $('#na-indicator').onchange = showNA; showNA();
    $('#save-na').onclick = () => { if (!requireSession()) return; const id = $('#na-indicator').value, yes = $('#na-check').checked, reason = $('#na-reason').value.trim();
      state.applicability[id] = {indicatorId:id,value:yes ? 'NA' : 'AP',reason,status:'review',updatedAt:now()}; save(); renderReview(); toast('指标适用性意见已保存待复核。'); };
  }
  function download(blob, name) { const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  function downloadJSON(data, stem) { download(new Blob([JSON.stringify(data, null, 2)], {type:'application/json'}), stem + '_' + data.coderId + '_' + data.roundId + '.json'); }
  function exportJSON() { if (!state) {requireSession();return;} persistDraft(); downloadJSON({...state,...(cloud?{syncInfo:cloud.metadata()}:{}),...(window.BC_MATERIALS?{supplementManifest:window.BC_MATERIALS.snapshot()}:{}),annotationFormatVersion:1,annotationTrial:true,displayMapVersion:D.version,displayRules:copy(D.entries),readingMapVersion:P.version,fixedReadings:copy(P.points),exportedAt:now()}, '片段标注_'+C.exports.json); toast('已发起JSON下载，请确认保存位置。'); }
  function exportXLSX() {
    if (!state) {requireSession();return;} persistDraft();
    try {
      const exportedAt=now(), sheets=window.BC_RESEARCH_EXPORT(window.BC_CONTEXT,{...state,...(cloud?{syncInfo:cloud.metadata()}:{} )},A,exportedAt);
      const name=(C.title+'_人工编码记录_'+state.coderId+'_'+state.roundId+'_'+window.BC_TIME.filename(exportedAt)).replace(/[\\/:*?"<>|\x00-\x1F]/g,'_');
      download(window.BC_XLSX(sheets), name+'.xlsx');
      toast('已发起 Excel 结果下载：主表与说明共2表，请确认保存位置。');
    } catch(e) { toast('Excel未能导出：'+e.message+'。当前记录仍保留，请先导出JSON备份。'); }
  }
  function validRecord(r, draft = false) {
    const fail = m => { throw Error(m); }, v = V(r?.variableId);
    if (!v || !Array.isArray(r.codes) || r.codes.some(c => !v.options.some(o => o.value === c)) || new Set(r.codes).size !== r.codes.length) fail('变量或代码无效');
    if (!v.type.includes('多选') && r.codes.length > 1) fail('单选变量包含多个代码');
    if (chosenSpecial(r.codes, v) && r.codes.length > 1) fail('0或X与其他代码冲突');
    if (!Array.isArray(r.refs) || r.refs.some(x => !E(x.evidenceId) || typeof x.location !== 'string' || typeof x.roleContext !== 'string') || new Set(r.refs.map(x => x.evidenceId)).size !== r.refs.length) fail('证据引用不合法');
    if (r.refs.some(x => !window.BC_WEB_READER.validReadings(x.onlineReadings))) fail('原网页查阅记录无效');
    if(r.refs.some(ref=>ref.sourceFiles!==undefined&&(!Array.isArray(ref.sourceFiles)||ref.sourceFiles.length>100||ref.sourceFiles.some(s=>{
      const e=E(ref.evidenceId),file=[...e.assets,...(e.supplementFiles||[]).map(x=>x.asset).filter(Boolean),e.pdfTranslation].filter(Boolean).find(x=>x.path===s.path);
      return !file||!['original','en','zh','bilingual'].includes(s.language)||!Number.isSafeInteger(s.page)||s.page<1||s.page>10000;
    }))))fail('本人引用文件来源无效');
    if (r.refs.some(x => !window.BC_ARCHIVE_READER.validReadings(x.archiveReadings))) fail('MHTML归档查阅记录无效');
    if(!window.BC_ANNOTATIONS.validList(r.annotations) || (r.annotations||[]).some(a=>!E(a.evidenceId) || !annotationBelongsToEvidence(a) || !window.BC_ANNOTATION_CORE.validAssociation(a,v)))fail('片段标注数据无效或材料归属／观测点关联不匹配');
    for (const k of ['reason','roleContext','question','zeroBasis']) if (typeof r[k] !== 'string' || r[k].length > 100000) fail('记录文本字段无效');
    for (const k of ['ET','FA','UR']) if (!Array.isArray(r[k]) || r[k].some(c => !M.aux[k].some(o => o.value === c))) fail('辅助字段无效');
    for(const k of Object.keys(noteOptions))if(r[k]!==undefined&&(typeof r[k]!=='string'||(r[k]&&!noteOptions[k].includes(r[k]))))fail('可选说明选项无效');
    if (!draft && !Object.hasOwn(states, r.status)) fail('记录工作状态无效');
    if (!draft) { const error = validation(r, r.status, {}); if (error) fail(error); }
  }
  function validPerson(x) { if (['coderId','roundId'].some(k=>typeof x?.[k]!=='string'||!x[k].trim()||x[k].length>60)) throw Error('备份的编码者或轮次标识无效'); }
  function validV1(x) {
    if (!identity.matchesLegacy(x) || x.schemaVersion !== 1 || x.kind !== 'human-independent') throw Error('不是此原型旧版的本人备份');
    if (x.batchId !== B.legacyBatchId || x.manualVersion !== M.version || x.manualSHA256 !== M.sha256 || x.objectId !== B.objectId) throw Error('旧版材料或手册指纹不匹配');
    validPerson(x);
    if (!Array.isArray(x.links) || !x.judgments || !x.drafts || !x.evidenceWork || !x.applicability) throw Error('旧版记录结构不完整');
    if (x.links.length > 10000 || Object.keys(x.drafts).length > 10000) throw Error('旧版记录数异常');
    x.links.forEach(r => validRecord(r, true)); Object.values(x.judgments).forEach(r => validRecord(r, true));
    Object.values(x.drafts).forEach(r => { if (r.variableId) validRecord(r, true); });
    return x;
  }
  function validV2(x) {
    const previousMaterials=window.BC_MATERIALS?.snapshot();
    try {
    if (!identity.matches(x) || x.schemaVersion !== 2 || x.kind !== 'prearranged-evidence-independent-judgment' || x.workflow !== 'point-first') throw Error('不是观测点优先格式的本人备份');
    if (x.taskId !== B.taskId || x.batchId !== B.id || ![R.version,...(R.compatibleVersions || [])].includes(x.relationVersion) || x.manualVersion !== M.version || x.manualSHA256 !== M.sha256 || x.objectId !== B.objectId) throw Error('任务、材料、关系版本或手册指纹不匹配');
    if(x.annotationFormatVersion!==undefined&&x.annotationFormatVersion!==1)throw Error('片段标注格式版本不支持');
    validPerson(x); if (!x.records || !x.drafts || !x.applicability) throw Error('记录结构缺失');
    if(x.supplementManifest)window.BC_MATERIALS.restore(x.supplementManifest);
    if(x.supplementAssociations){if(typeof x.supplementAssociations!=='object'||Array.isArray(x.supplementAssociations))throw Error('本人补充关联无效');for(const [id,items] of Object.entries(x.supplementAssociations))if(!V(id)||!Array.isArray(items)||items.length>2000||items.some(x=>!E(x))||new Set(items).size!==items.length)throw Error('本人补充关联无效');}
    for (const [id,r] of Object.entries(x.records)) { if (id !== r.variableId) throw Error('变量主键不匹配'); validRecord(r); }
    for (const [id,r] of Object.entries(x.drafts)) { if (id !== r.variableId) throw Error('草稿主键不匹配'); validRecord(r, true); }
    for (const [id,a] of Object.entries(x.applicability)) {
      if (!I(id) || !['NA','AP'].includes(a.value) || typeof a.reason !== 'string') throw Error('适用性意见无效');
    }
    if (x.legacySnapshot) validV1(x.legacySnapshot); return x;
    }catch(error){if(previousMaterials)window.BC_MATERIALS.replace(previousMaterials);throw error;}
  }
  function normalizeRecord(old, status) {
    return {...fresh(old.variableId),...copy(old),status,associationIssue:old.associationIssue || '',refs:old.refs.map(x => ({...x,assessment:x.assessment || 'unreviewed'})),createdAt:old.createdAt || now(),updatedAt:old.updatedAt || now(),humanConfirmedAt:status === 'completed' ? old.confirmedAt || old.humanConfirmedAt || old.updatedAt : null};
  }
  function convertLegacy(old) {
    const next = copy(state), conflicts = [];
    if (next.legacySnapshot && JSON.stringify(next.legacySnapshot) !== JSON.stringify(old)) { next.legacyArchive ||= []; next.legacyArchive.push(next.legacySnapshot); }
    next.legacySnapshot = copy(old); next.migratedAt = now(); next.migrationSource = {schemaVersion:1,batchId:old.batchId};
    for (const [id,r] of Object.entries(old.judgments)) {
      if (next.records[id] || next.drafts[id]) { conflicts.push(id); continue; }
      const status = old.coderId!==state.coderId || old.roundId!==state.roundId ? 'review' : r.status === 'confirmed' ? 'completed' : r.status === 'review' ? 'review' : 'draft';
      const converted = normalizeRecord(r, status);
      if (validation(converted, status)) { converted.status = 'draft'; converted.humanConfirmedAt = null; }
      next.records[id] = converted;
    }
    const byVariable = {};
    for (const [key,r] of Object.entries(old.drafts)) if (key.startsWith('judgment:') && V(r.variableId) && (r.codes.length || r.reason || r.question || r.refs?.length)) {
      if (!byVariable[r.variableId] || (r.updatedAt || '') > (byVariable[r.variableId].updatedAt || '')) byVariable[r.variableId] = r;
    }
    for (const [id,r] of Object.entries(byVariable)) if (!state.records[id] && !state.drafts[id]) next.drafts[id] = normalizeRecord(r, 'draft');
    for (const [id,a] of Object.entries(old.applicability)) if (!next.applicability[id]) next.applicability[id] = copy(a);
    next.migrationConflicts = [...new Set([...(next.migrationConflicts || []),...conflicts])]; return next;
  }
  function importToSession(x, source) {
    if(source.coderId===state.coderId&&source.roundId===state.roundId)return x;
    const importedAt=now();
    x.importSource={coderId:source.coderId,roundId:source.roundId,schemaVersion:source.schemaVersion,importedAt,method:'copy-to-current-session',independentBlindCoding:false,previous:x.importSource||null};
    x.coderId=state.coderId;x.roundId=state.roundId;x.updatedAt=importedAt;
    delete x.syncInfo;
    if(source.schemaVersion===2)for(const [field,records] of Object.entries({records:x.records,drafts:x.drafts}))for(const record of Object.values(records)){
      record.status=field==='records'?'review':'draft';record.humanConfirmedAt=null;
      if(Object.hasOwn(record,'confirmedAt'))record.confirmedAt=null;
    }
    return x;
  }
  function prepareTransfer(x) {
    sourceTransfer = copy(x);
    if (x.schemaVersion === 1) {
      validV1(x); pending = importToSession(convertLegacy(x),x); transferType = 'migration';
      $('#transfer-title').textContent = '旧版本人记录另存转换';
      $('#transfer-preview').innerHTML = `<p>本人 ${esc(x.coderId)} · ${esc(x.roundId)}</p><p>旧版${x.links.length}条证据关联、${Object.keys(x.judgments).length}份对象判断、${Object.keys(x.drafts).length}份草稿。</p><p>已由本人确认的对象判断保留；证据关联与其草稿完整保留为个人旧记录，不自动生成本版已完成判断。</p>${pending.migrationConflicts?.length ? '<p>本版已有记录的变量优先保留：' + esc(pending.migrationConflicts.join('、')) + '。旧内容完整保留在快照。</p>' : ''}`;
      $('#transfer-note').textContent = '转换写入新存储位置，不修改或删除旧版暂存。当前本版记录也会保留一份转换前备份。';
      $('#transfer-apply').textContent = '确认另存转换'; $('#transfer-download').hidden = false;
    } else {
      const before=window.BC_MATERIALS?.snapshot();try{pending=importToSession(copy(validV2(x)),x);}finally{if(before)window.BC_MATERIALS.replace(before);} transferType = 'import'; $('#transfer-title').textContent = '导入编码备份';
      $('#transfer-preview').innerHTML = `<p>来源：${esc(x.coderId)} · ${esc(x.roundId)} · ${esc(x.taskId)}</p><p>保存到：${esc(state.coderId)} · ${esc(state.roundId)}</p><p>${Object.keys(x.records).length}份变量记录，${Object.keys(x.drafts).length}份自动草稿。</p>${x.coderId!==state.coderId||x.roundId!==state.roundId?'<p>作为当前账号的副本导入，原始来源保留，记录设为待复核。</p>':''}`;
      $('#transfer-note').textContent = '导入会替换当前本人同任务记录，先保留导入前版本，可在本轮检查恢复。'+(pending.supplementManifest?.items.length?' 补充材料的原文件不在JSON中，请同时保留工作台目录或完整材料包；缺件时标注保留，补齐后回查。':'');
      $('#transfer-apply').textContent = '确认恢复本轮'; $('#transfer-download').hidden = true;
    }
    $('#transfer-dialog').showModal();
  }
  function findLegacy() {
    if (!requireSession()) return; persistDraft();
    try { const legacyKey = legacyKeyFor(state.coderId, state.roundId); const raw = legacyKey && localStorage.getItem(legacyKey); if (!raw) { toast('此浏览器未找到本人旧版同轮次暂存，可导入旧版JSON。'); return; } prepareTransfer(JSON.parse(raw)); }
    catch (e) { toast('旧版转换未执行：' + e.message); }
  }
  $('#import-file').onchange = async ev => {
    if (!requireSession()) return;
    try { const file = ev.target.files[0]; if (!file) return; if (file.size > 20000000) throw Error('备份超过20MB，请核查文件'); persistDraft(); prepareTransfer(JSON.parse(await file.text())); }
    catch (e) { toast('导入未执行：' + e.message); } finally { ev.target.value = ''; }
  };
  $('#transfer-cancel').onclick = () => { pending = null; sourceTransfer = null; $('#transfer-dialog').close(); };
  $('#transfer-download').onclick = () => { if (sourceTransfer) downloadJSON(sourceTransfer, '转换前本人原记录'); };
  $('#transfer-apply').onclick = () => {
    if (!pending || conflict) { toast('页面有冲突，先备份并刷新后再转换。'); return; }
    try {
      const currentRaw = localStorage.getItem(storageKey);
      if (currentRaw && localDocument(currentRaw).revision !== revision) throw Error('另一页面更新了本轮，请先备份并刷新');
      localStorage.setItem(storageKey + '.before-import', JSON.stringify(state));
      if(pending.supplementManifest)window.BC_MATERIALS.restore(pending.supplementManifest);
      pending.revision = state.revision; state = pending; pending = null; sourceTransfer = null;
      viewer=state.ui?.viewer||{};variable=V(state.ui?.variable)?state.ui.variable:variable;
      view=state.ui?.view==='review'?'review':'coding';readingLanguage='original';setReading(variable);
      // New storage is written only after a recoverable prior snapshot exists; V1 keys are never touched.
      const stored = save(true); $('#transfer-dialog').close(); render(); toast(stored ? (transferType === 'migration' ? '已另存转换本人旧记录；旧存储和原快照保持。' : '已恢复本轮备份。') : '转换 / 恢复内容仅在页面内存，暂存失败，请立即导出备份。');
    } catch (e) { toast('未执行转换 / 恢复：' + e.message); }
  };
  function undoImport() {
    if (!requireSession()) return;
    try { const raw = localStorage.getItem(storageKey + '.before-import'); if (!raw) { toast('无导入 / 转换前备份。'); return; } const old = validV2(JSON.parse(raw)); if (!confirm('恢复导入或转换前的本版记录？建议先导出当前备份。')) return; old.revision = state.revision; state = old;viewer=state.ui?.viewer||{};variable=V(state.ui?.variable)?state.ui.variable:variable;readingLanguage='original';setReading(variable);save(); render(); }
    catch (e) { toast('恢复前版本未执行：' + e.message); }
  }
  $('#session-button').onclick = () => { $('#coder-input').value = account?.username || state?.coderId || ''; $('#coder-input').readOnly=serverMode; $('#round-input').value = state?.roundId || 'R01'; $('#session-dialog').showModal(); };
  $('#session-cancel').onclick = () => $('#session-dialog').close();
  $('#session-logout').onclick = () => { persistDraft();cloud?.stop();cloud=null; localStorage.removeItem(activeKey); state = null; storageKey = null; revision = null; conflict = false; $('#session-dialog').close(); $('#save-status').textContent = '已退出；个人暂存仍保留'; render(); };
  $('#session-form').onsubmit = async ev => {
    ev.preventDefault(); const coder = account?.username || $('#coder-input').value.trim(), round = $('#round-input').value.trim(); if (!coder || !round) return;
    persistDraft(); if(serverMode){if(!/^[\w.-]{1,60}$/.test(round)){toast('轮次请使用字母、数字、下划线或短横线。');return;}await openCloudRound(round);$('#session-dialog').close();return;} storageKey = storageKeyFor(coder, round); conflict = false;
    try {
      const raw = localStorage.getItem(storageKey); state = blank(coder, round); if (raw) state = validV2(localDocument(raw));
      revision = state.revision; readingLanguage='original'; viewer = state.ui?.viewer || {}; variable = raw && V(state.ui?.variable) ? state.ui.variable : V(entryPoint) ? entryPoint : M.variables[0].id; setReading(variable); view = 'coding';
      save(); $('#session-dialog').close(); render();
      if (!raw && identity.legacyActiveKey && localStorage.getItem(legacyKeyFor(coder, round))) findLegacy(); else toast(raw ? '已恢复本轮个人暂存' : '本轮已开始，所有代码为空。');
    } catch (e) { state = null; revision = null; toast('暂存未安全读取，原数据未删除：' + e.message); }
  };
  $('#platforms-button').hidden = window.BC_PLATFORM_CATALOG.entries.length < 2;
  $('#platforms-button').onclick = () => { persistDraft(); info('<h2>选择编码平台</h2><p>各平台分别保存本人记录；材料待接入的平台暂不开放编码。</p>'+window.BC_PLATFORM_CATALOG.entries.map(x=>'<p><a href="index.html?platform='+encodeURIComponent(x.id)+'">'+esc(x.title)+'</a> · '+(x.status==='ready'?'可编码':'材料待接入')+(x.id===C.id?' · 当前':'')+'</p>').join('')); };
  $('#help-button').onclick = () => info(`<h2>编码与标注</h2><p>材料与显示标签横排，语言按钮显示当前状态，点击按英文、中文、双语循环切换；历史留存与辅助译文在显示方式中，缩放、定位、引用和材料信息在工具中。右侧填写编码，当前手册${esc(M.version)}，本轮共${M.variables.length}个变量。</p><ol><li>从“目录”选择观测点，通过材料与显示下拉切换阅读，用语言按钮循环切换英文、中文、双语；再次查看时恢复已有位置。</li><li>选中文字；PDF直接拖选时，按住只显示浏览器选区，松开后再出现确认卡，不自动抢焦点。调整待确认文字范围保留已填归属、关联和备注。图片／截图直接按住鼠标左键拖出区域；PDF区域和触屏操作先点击阅读栏上的“框选区域”，在确认卡选择归属观测点，默认当前点；关联编码选项可多选或留空，更换点会清空旧勾选。可添加备注，也可选取整段；文字以无边框高亮显示，图片与区域保留框选。</li><li>点击右侧“本点标注”回到原位置；用“编辑标注”修改归属、关联与备注，原选区保持。跨点保存保持阅读位置，关联不修改最终代码；受影响点进入草稿，仍需本人确认。</li><li>填写编码后保存，或“保存并下一项”；在“本轮检查”查看进度和导出。</li></ol><h3>查阅编码手册</h3><p>点击右侧“编码手册”，在大弹窗中直接查看当前观测点的定义和代码；可搜索全册，查全局规则、示例与边界。弹窗右上角可在新标签页打开当前阅读位置，方便分屏对照；关闭弹窗后继续编码。手册查阅不自动赋码。</p><h3>中文、双语和英文</h3><p>打开时默认原文。有配套译文的PDF可点击语言按钮：中文显示单页译本，双语显示左边英文、右边中文，英文返回原件。双语联动翻页与倍率，两边独立滚动。网页中文模式只隐藏已译内容对应的英文，图片及未翻译内容保留原文；没有可用译文时按钮不可用。可在任一侧选文字或框选，标注分别保存实际PDF文件、语言和原页码；两侧不合并为一个选区。材料信息保留中文单语及交替双语PDF链接；窄窗口可用“工具 → 阅读 → 放大阅读”。</p><h3>图片直接框选</h3><p>图片／截图可直接按住左键拖出矩形，松开后出现原标注确认卡；选择观测点、可选关联和备注后保存。滚轮及滚动条继续阅读，Alt／Option滚轮继续缩放；Esc取消拖动或待确认标注。单击及很小的误拖不会创建标注，有未保存标注时请先保存或取消。本轮只新建标注框，不拖动或调整已保存框。</p><h3>证据缩放</h3><p>Windows 按 Alt + =、−、0，Mac 按 Option + =、−、0，分别放大、缩小和恢复适宽；只调整当前证据。鼠标放到证据上，按住Alt或Option滚动滚轮，向上放大、向下缩小；加号的Shift + =组合也支持。普通滚轮继续阅读。输入框中不触发，浏览器原有缩放快捷键保持。标注待确认时，请先保存或取消再缩放。</p><h3>保存与备份</h3><p>${serverMode?'记录按登录账号、任务和轮次即时存浏览器，并自动同步服务器；请核对顶部双端保存状态。自动草稿不计为已完成，仍需本人点击保存编码。断网已打开页面可以继续暂存，恢复联网后续传；跨设备有更新时先保留双方核对。':'记录按本人、轮次和平台保存在当前浏览器。'}换设备、移动目录或清理浏览器前，请导出JSON备份；Excel 结果含主表与说明两表，JSON用于完整恢复。导入前版本可在本轮检查中找回。</p><details><summary>材料范围与来源</summary><p>${esc(coverageNote())} ${esc(R.note)}</p>${(C.notes||[]).map(x=>'<p>'+esc(x)+'</p>').join('')}<p>原文、中文辅助与提取文字分别保留来源和位置，译文须核对原件。显示方式里的原网页入口在新窗口联网打开，本地阅读保留；外站暂不支持片段标注，可从“工具 → 材料 → 引用所读原网页”登记本人实际查阅。原网页引用须本人确认正文、地址与定位。</p></details><p><a href="README.md" target="_blank" rel="noopener">快速开始与定制说明 ↗</a> · <a href="PLATFORM_CONFIG.md" target="_blank" rel="noopener">平台配置说明 ↗</a></p><p class="bc-muted">v${esc(A.version)} · ${esc(A.status)}</p>`);
  $('#rules-button').onclick = () => window.BC_MANUAL_READER.open(C.manualLinks.html,variable,M.version,A.version);
  $('#info-close').onclick = () => $('#info-dialog').close(); $('#export-json').onclick = exportJSON;
  $$('[data-view]').forEach(b => b.onclick = () => { persistDraft();rememberViewer();view=b.dataset.view;root.classList.remove('bc-coding-directory-open');if(view==='coding')setReading(variable);save();render(); });
  $('#directory-search').oninput = () => { query = $('#directory-search').value; renderDirectory(); };
  $('#directory-filter').onchange = () => { filter = $('#directory-filter').value; renderDirectory(); };
  $('#coding-session').onclick = () => $('#session-button').click();
  $('#coding-directory').onclick = () => { root.classList.toggle('bc-coding-directory-open'); syncEncodingBar(); if(root.classList.contains('bc-coding-directory-open')) $('#directory-search').focus(); };
  $('#coding-prev').onclick = () => choose(M.variables[M.variables.findIndex(v => v.id === variable)-1].id);
  $('#coding-next').onclick = () => nextPoint();
  $('#coding-form-toggle').onclick = () => {persistDraft();readingOnly=false;root.classList.toggle('bc-show-manual');syncEncodingBar();};
  $('#coding-width').oninput = () => root.style.setProperty('--handwidth', $('#coding-width').value+'px');
  $$('[data-coding-action]').forEach(b => b.onclick = () => { $('#coding-more').open = false; if(b.dataset.codingAction === 'review') $('[data-view=review]').click(); else $('#'+b.dataset.codingAction).click(); });
  root.addEventListener('keydown', ev => { if(ev.key==='Escape'){const menus=$$('.bc-reading-menu[open]');if(menus.length){menus.forEach(d=>{d.open=false;d.querySelector('summary').focus();});return;}root.classList.remove('bc-coding-directory-open');$('#coding-more').open=false;readingOnly=false;syncEncodingBar();} });
  root.addEventListener('click', ev => {if(!ev.target.closest('.bc-directory,#coding-directory')){root.classList.remove('bc-coding-directory-open');syncEncodingBar();}$$('.bc-reading-menu[open]').forEach(d=>{if(!d.contains(ev.target))d.open=false;});});
  document.addEventListener('keydown',event=>{const action=window.BC_READER_KEYS.action(event);if(action&&zoomEvidence(action))event.preventDefault();});
  $('#reader-content').addEventListener('wheel',event=>window.BC_READER_KEYS.wheel(event,zoomEvidence),{passive:false});
  root.addEventListener('change',event=>{if(event.target.id==='archive-zoom'){zoom=100;rememberViewer();}});
  new ResizeObserver(() => root.style.setProperty('--coding-bar-height', $('#coding-bar').getBoundingClientRect().height + 'px')).observe($('#coding-bar'));
  new MutationObserver(syncEncodingBar).observe($('#save-status'), {childList:true,subtree:true,characterData:true});
  window.addEventListener('storage', ev => { if (!serverMode && ev.key === storageKey && state) { conflict = true; $('#save-status').textContent = '另一页面有更新 · 请先备份并刷新'; } });
  window.addEventListener('beforeunload', ev => { if(state && storageOK && !conflict){persistDraft();rememberViewer();}if (state && (!storageOK || conflict)) { ev.preventDefault(); ev.returnValue = '当前暂存未确认，请先导出备份。'; } });
  function annotationBelongsToEvidence(a){
    return window.BC_ANNOTATION_CORE.belongs(a,E(a.evidenceId),window.BC_ANNOTATION_SOURCES.sources);
  }
  function commitAnnotations(items,added,target=variable){
    if(!requireSession())return false;
    const core=window.BC_ANNOTATION_CORE;
    const sourceItems=target===variable?items:items.filter(x=>x.id!==added?.id);
    if(!V(target)||(!added&&target!==variable)||!core.validList(sourceItems)||sourceItems.some(a=>!core.validAssociation(a,V(variable)))||added&&(!core.valid(added)||!core.validAssociation(added,V(target))||!annotationBelongsToEvidence(added))){toast('标注或观测点关联无效，未写入记录。');return false;}
    persistDraft();
    const current=effective(), destination=effective(target), prior=destination.annotations||[];
    if(target!==variable&&(current.annotations||[]).some(x=>x.id===added.id)&&prior.some(x=>x.id===added.id)){toast('目标观测点已有同编号标注，未覆盖；请先备份并核查。');return false;}
    const targetItems=target===variable?items:[...prior.filter(x=>x.id!==added.id),added];
    if(!core.validList(targetItems)||targetItems.some(a=>!core.validAssociation(a,V(target)))){toast('目标观测点已达200条标注，或关联选项不匹配；当前选区仍保留。');return false;}
    const d=copy(destination);d.annotations=targetItems;
    if(added&&!d.refs.some(x=>x.evidenceId===added.evidenceId))d.refs.push({evidenceId:added.evidenceId,location:added.source.page?'标注位置 '+added.source.page:'本人正文标注',roleContext:E(added.evidenceId).scope,assessment:'unreviewed'});
    d.status='draft';d.humanConfirmedAt=null;d.updatedAt=now();state.drafts[target]=d;
    if(target!==variable&&(current.annotations||[]).some(x=>x.id===added.id))state.drafts[variable]={...copy(current),annotations:current.annotations.filter(x=>x.id!==added.id),status:'draft',humanConfirmedAt:null,updatedAt:now()};
    const saved=save(true);renderForm();renderDirectory();return saved;
  }
  window.BC_ANNOTATIONS.configure({
    pending:value=>{if(!storageKey)return;try{if(value)localStorage.setItem(storageKey+'.pending-annotation',JSON.stringify(value));else localStorage.removeItem(storageKey+'.pending-annotation');}catch{storageOK=false;toast('未确认标注草稿保存失败，请先复制备注或保存标注。');}},
    variables:M.variables,variableTitle:title,
    get:()=>({session:state?state.coderId+' / '+state.roundId:null,variable,evidence,page,zoom,mode:readerMode,language:readingLanguage,annotations:effective().annotations||[]}),
    zoom:zoomEvidence,
    message:toast,
    commit:commitAnnotations,
    navigate:a=>{
      persistDraft();rememberViewer();evidence=a.evidenceId;page=(a.source.page||1)-1;zoom=100;focusPending=false;
      readerFile=E(evidence).supplementFiles?.find(x=>x.asset?.path===a.source.path)?.id||'';
      readerMode=a.kind!=='web-text'||a.source.view==='html'?'retained':a.source.view==='translation'?(a.source.mode==='en'?'translation-en':a.source.mode):'archive';readingLanguage=a.kind==='web-text'&&a.source.view!=='html'?((a.source.mode||a.source.language)==='en'?'original':a.source.mode||'bilingual'):'original';
      if(a.kind!=='web-text'&&E(evidence).pdfTranslation?.path===a.source.path){readerFile='';readerMode='pdf-pair';readingLanguage='bilingual';}
      if(a.kind==='web-text'&&!['html','translation'].includes(a.source.view))archivePositions[variable+':'+evidence]={mode:readingLanguage==='original'?'en':readingLanguage,captureState:a.source.captureState,zoom:'fit',fraction:0};
      rememberViewer();showEvidence();renderReader();save();
    }
  });

  function showCloudStatus(status){
    cloudStatus=status;storageOK=status.localOK;
    const messages={loading:'正在恢复服务器记录',readonly:'本页只读',ready:status.pending?'待同步':'服务器已同步',syncing:'正在同步',offline:'离线待同步',auth:'请重新登录以同步',conflict:'另一设备有更新，需核对',invalid:'服务器拒绝保存，请核对',unavailable:'无法核对服务器，暂为只读'};
    $('#save-status').textContent=status.phase==='loading'?'正在核对双端记录':(status.localOK?'本机已保存 · ':'本机保存失败 · ')+(messages[status.phase]||'待同步');
    $('#coding-save-status').dataset.phase=status.phase;
    $('#coding-save-status').title=status.error||(status.lastSavedAt?'最近成功同步（北京时间）：'+window.BC_TIME.beijing(status.lastSavedAt):'尚未同步');
    if($('#sync-status-text')){
      $('#sync-status-text').textContent=$('#save-status').textContent;
      $('#sync-status-error').textContent=status.error||(status.pending?'最新更改仍待同步，当前导出包含本机内容。':'最新更改已收到服务器保存成功回执。');
      $('#sync-local-time').textContent='最新编码更新（北京时间）：'+(window.BC_TIME.beijing(status.localUpdatedAt)||'尚无编码记录');
      $('#sync-server-time').textContent='服务器版本 '+(status.serverVersion||0)+' · 最近成功同步（北京时间）：'+(window.BC_TIME.beijing(status.lastSavedAt)||'尚未同步');
      $('#sync-conflict-actions').hidden=status.phase!=='conflict';
      $('#sync-retry').disabled=['loading','syncing','readonly'].includes(status.phase);
    }
    if($('#entry-form'))for(const el of $('#entry-form').elements)el.disabled=!cloud?.editable();
  }
  async function openCloudRound(round){
    cloud?.stop();cloud=null;state=blank(account.username,round);storageKey=storageKeyFor(account.username,round);revision=null;conflict=false;
    try{
      const next=window.BC_CLOUD_SYNC.create({key:storageKey,initial:state,uid:account.uid,csrf:account.csrf,validate:validV2,onChange:s=>{if(cloud===next)showCloudStatus(s);}});cloud=next;
      state=await next.open();if(cloud!==next)return;
      revision=state.revision||0;viewer=state.ui?.viewer||{};variable=V(entryPoint)?entryPoint:V(state.ui?.variable)?state.ui.variable:M.variables[0].id;view='coding';readingLanguage='original';setReading(variable);
      localStorage.setItem(activeKey,storageKey);render();if(localStorage.getItem(storageKey+'.pending-annotation'))toast('发现未确认标注草稿，点击顶部保存状态查看摘录与备注。');if(cloudStatus)showCloudStatus(cloudStatus);
    }catch(e){showCloudStatus({phase:'unavailable',localOK:false,error:e.message});toast('原记录未改动，请保留站点数据并重新登录核对。');}
  }
  $('#coding-save-status').onclick=async()=>{
    const pendingRaw=storageKey&&localStorage.getItem(storageKey+'.pending-annotation');
    if(pendingRaw){try{const draft=JSON.parse(pendingRaw);info('<h2>本机未确认标注草稿</h2><p>'+esc(draft.context.variable+' · '+draft.context.evidence)+'</p><p>'+esc(draft.annotation.selector?.selectedText||draft.annotation.selector?.exact||'区域选区')+'</p><p>'+esc(draft.annotation.note||'未填备注')+'</p><p>此草稿尚未成为正式证据。可下载保存选区与备注后，回到对应材料重新确认。</p><button id="pending-json">下载未确认标注草稿</button><button id="pending-dismiss">已处理，移除临时草稿</button>');$('#pending-json').onclick=()=>downloadJSON({...draft,coderId:state.coderId,roundId:state.roundId},'未确认标注草稿');$('#pending-dismiss').onclick=()=>{if(confirm('仅移除这份未确认草稿，正式标注保持？')){localStorage.removeItem(storageKey+'.pending-annotation');$('#info-dialog').close();}};return;}catch{toast('临时草稿无法解析，请保留站点数据。');return;}}
    if(!cloud){toast($('#save-status').textContent);return;}
    info('<section aria-label="双端保存状态"><h2>双端保存状态</h2><p id="sync-status-text"></p><p id="sync-status-error" role="status"></p><p id="sync-local-time"></p><p id="sync-server-time"></p><div class="bc-dialog-actions"><button id="sync-retry">立即重试</button><button id="sync-local-json">导出本机JSON</button><button id="sync-history">下载服务器修订备份</button><a href="'+esc(window.BC_SERVER.loginUrl)+'" target="_blank" rel="noopener">重新登录门户 ↗</a></div><p>重新登录后返回本页重试。同步失败不会覆盖本机内容；Excel和JSON导出使用本机当前记录。</p><div id="sync-conflict-actions" hidden><p>检测到冲突，处理前会保留双方副本；请先导出核对，再决定采用哪一份。</p><button id="sync-remote-json">导出服务器JSON</button><button id="sync-use-server">采用服务器版本</button><button id="sync-use-local">采用本机版本</button></div></section>');
    if(cloudStatus)showCloudStatus(cloudStatus);
    $('#sync-local-json').onclick=exportJSON;
    $('#sync-retry').onclick=async()=>{await retrySync();if(cloudStatus)showCloudStatus(cloudStatus);};
    $('#sync-history').onclick=async()=>{try{downloadJSON({...await cloud.history(),coderId:state.coderId,roundId:state.roundId},'服务器历史修订');}catch(e){toast(e.message);}};
    if($('#sync-remote-json'))$('#sync-remote-json').onclick=()=>downloadJSON(cloud.remote().document||{},'服务器冲突版本');
    for(const [id,choice] of [['sync-use-server','server'],['sync-use-local','local']])if($('#'+id))$('#'+id).onclick=()=>{if(!confirm(choice==='server'?'保留冲突副本后采用服务器版本？':'已核对双方记录，采用本机版本替换服务器当前内容？服务器旧版本仍保留。'))return;if(cloud.resolve(choice)){state=cloud.read();revision=state.revision||0;render();$('#info-dialog').close();}};
  };
  async function retrySync(){const current=cloud,restored=await current?.retry();if(restored&&cloud===current){state=restored;revision=state.revision||0;render();}}
  window.addEventListener('online',retrySync);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')retrySync();else cloud?.flush();});

  window.BC_MATERIALS?.configure({message:toast});
  document.title = C.shortTitle+' · 观测点编码'; $('#app-title').textContent = document.title;
  $('#app-version').textContent = 'v'+A.version+' · '+A.status;
  $('#coding-version').textContent = 'v'+A.version;
  $('#handbook-link').href = C.manualLinks.html; $('#handbook-link').textContent = '编码手册 '+M.version; $('#handbook-link').onclick = event => { event.preventDefault(); $('#rules-button').click(); };
  $('#manual-counts').textContent = M.domains.length+'领域 / '+M.variables.length+'变量';
  $('#session-meta').textContent = '任务 '+B.taskId+'；手册 '+M.version+' · '+M.date+(serverMode?'。登录账号绑定编码者，可恢复本人服务器记录。':'。同一编码者与轮次可恢复本地记录。');
  try {
    const last = localStorage.getItem(activeKey), raw = last && localStorage.getItem(last);
    if (raw && !serverMode) { const data = localDocument(raw); state = blank(data.coderId, data.roundId); state = validV2(data); storageKey = last; revision = state.revision; view = state.ui?.view === 'review' ? 'review' : 'coding'; variable = V(state.ui?.variable) ? state.ui.variable : M.variables[0].id; readingLanguage='original'; viewer = state.ui?.viewer || {}; setReading(variable); $('#save-status').textContent = '已恢复本人本轮暂存'; }
    else if (!serverMode && identity.legacyActiveKey && localStorage.getItem(identity.legacyActiveKey)) $('#save-status').textContent = '旧版暂存保留 · 输入同一代号另存转换';
  } catch (e) { state = null; $('#save-status').textContent = '暂存未读取；原记录未删除，请导入备份'; }
  if(V(entryPoint)){variable=entryPoint;view='coding';setReading(variable);}

  render(); root.dataset.ready = 'true';
  if(serverMode){$('#session-form > p').textContent='登录账号绑定编码者；同一轮次自动核对浏览器与服务器记录。换设备前请确认服务器已同步，也可导出JSON备份。';$('#coder-input').value=account.username;$('#coder-input').readOnly=true;$('.bc-footer span:last-child').textContent='本机即时保存 · 服务器自动同步 · JSON可恢复备份';let round='R01';try{const last=localStorage.getItem(activeKey);if(last){const prior=localDocument(localStorage.getItem(last));if(prior.coderId===account.username)round=prior.roundId;}}catch{}openCloudRound(round);}
})();
