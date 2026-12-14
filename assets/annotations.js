/* One parent owns persistence; viewers only report selections. */
(() => {
  'use strict';
  const core=window.BC_ANNOTATION_CORE;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const $=s=>document.querySelector(s), sourceSHA=p=>window.BC_ANNOTATION_SOURCES.sources[p];
  let options,frameInfo=null,candidate=null,undo=null,focus=null,drawMode=false,expandedFields=null;
  const surfaces=new Map();
  const context=()=>options?.get(), list=()=>context()?.annotations||[];
  const stamp=()=>{const c=context();return c?JSON.stringify([c.session,c.variable,c.evidence,c.page,c.mode,c.language]):'';};
  const label=a=>a.kind==='web-text'?(a.source.language==='original'?'原文选区':a.source.language==='bilingual'?'双语选区':a.source.language==='zh'?(a.source.view==='translation'?'中文辅助':'中文选区'):(a.source.view==='translation'?'英文提取文字':'英文原文')):a.kind==='image-region'?'原图区域':(a.kind==='pdf-text'?'PDF文字':'PDF区域')+(a.source.language==='zh'?' · 中文译本':'');
  const locationLabel=a=>a.kind==='web-text'?(a.source.view==='translation'?'辅助网页 · 原页 / 视图 '+a.source.page:a.source.view==='html'?'HTML正文 · 视图 '+a.source.page:'正文片段'):a.kind==='image-region'?'留存视图 '+a.source.page:'物理页 '+a.source.page;
  const excerpt=a=>a.selector.selectedText || a.selector.exact || (a.kind==='image-region'?'已框选一处图片区域':'已框选一处页面区域');
  function clear(){candidate=null;expandedFields=null;getSelection()?.removeAllRanges();$('#annotation-candidate')?.remove();if(frameInfo)frameInfo.frame.contentWindow.postMessage({type:'BC_ANN_CLEAR',token:frameInfo.token},'*');paint();}
  function stopDrawing(){drawMode=false;for(const s of surfaces.values()){s.cancelDrawing?.();s.overlay.classList.remove('is-drawing');}$('#annotation-box')?.setAttribute('aria-pressed','false');if($('#annotation-mode-note'))$('#annotation-mode-note').textContent='';}
  function reset(){clear();stopDrawing();for(const s of surfaces.values())s.cleanup();surfaces.clear();frameInfo=null;}
  function controls(){
    const host=$('#annotation-tools');if(!host)return;
    host.innerHTML='<span class="bc-ann-hint">划选标注</span><button id="annotation-box" type="button" aria-pressed="false" hidden disabled>框选区域</button><span id="annotation-mode-note"></span>';
    const mode=context()?.mode;if(mode==='web')$('#annotation-tools .bc-ann-hint').textContent='此辅助 / 实时视图请切回原文进行标注';
    if($('#reader-content iframe[sandbox=""]'))$('#annotation-tools .bc-ann-hint').textContent='此静态视图暂不支持文字标注，可使用截图或原文 PDF';
    $('#annotation-box').onclick=()=>{if(candidate){options.message('请先保存或取消当前标注，再开始新的框选。');return;}clear();drawMode=!drawMode;for(const s of surfaces.values())s.overlay.classList.toggle('is-drawing',drawMode);$('#annotation-box').setAttribute('aria-pressed',String(drawMode));$('#annotation-mode-note').textContent=drawMode?'拖动框选；Esc 取消':'';};
  }
  function offer(data){
    const c=context();if(!c?.session){options.message('请先设置编码者和轮次，再选取内容。');return;}
    if(candidate&&!data.id&&candidate.stamp===stamp()){
      if(candidate.kind===data.kind&&JSON.stringify(candidate.source)===JSON.stringify(data.source)&&JSON.stringify(candidate.selector)===JSON.stringify(data.selector))return;
      if(candidate.id){options.message('请先保存或取消正在编辑的标注，再选取新内容。');return;}
      expandedFields??={variableId:$('#annotation-variable').value,linkedCodes:[...$('#annotation-candidate').querySelectorAll('[name="annotation-linked-code"]:checked')].map(x=>x.value),note:$('#annotation-note').value};
    }
    candidate={...data,...expandedFields,stamp:stamp()};expandedFields=null;
    const id=data.id||'ann-'+crypto.randomUUID(), createdAt=data.createdAt||new Date().toISOString();
    $('#annotation-candidate')?.remove();
    const panel=document.createElement('section');panel.id='annotation-candidate';panel.className='bc-ann-candidate';panel.setAttribute('aria-label',data.id?'编辑片段标注':'确认片段标注');
    const variables=options.variables||[], pointTitle=v=>options.variableTitle?.(v.id)||v.id+' '+v.title;
    panel.innerHTML='<div><strong>'+(data.id?'编辑标注':'确认标注')+'</strong><span>'+esc(label(data))+' · '+esc(locationLabel(data))+'</span></div><p class="bc-ann-excerpt">'+esc(excerpt(data))+'</p><label>归属观测点<select id="annotation-variable">'+variables.map(v=>'<option value="'+esc(v.id)+'">'+esc(pointTitle(v))+'</option>').join('')+'</select></label><fieldset class="bc-ann-association"><legend>关联编码选项（可选，可多选）</legend><div id="annotation-linked-options" class="bc-ann-association-options"></div><small>只记录片段关联，不修改最终编码；不选也可保存。</small></fieldset><label>备注（可选）<textarea id="annotation-note" maxlength="2000" rows="2" placeholder="说明这段内容与所选观测点的关系"></textarea></label><p id="annotation-error" role="alert" hidden></p><div class="bc-ann-candidate-actions">'+(!data.id&&data.kind==='web-text'?'<button id="annotation-expand">选取整段</button>':'')+'<button id="annotation-cancel">取消</button><button id="annotation-save" class="bc-primary">保存标注</button></div>';
    $('#blind-encoder').append(panel);
    const picker=$('#annotation-variable'), note=$('#annotation-note');
    picker.value=candidate.variableId||c.variable;note.value=candidate.note||'';
    const renderOptions=codes=>{$('#annotation-linked-options').innerHTML=(variables.find(v=>v.id===picker.value)?.options||[]).map(o=>'<label><input type="checkbox" name="annotation-linked-code" value="'+esc(o.value)+'" '+(codes.includes(o.value)?'checked':'')+'><span><b>'+esc(o.value)+'</b> '+esc(o.definition)+'</span></label>').join('');};
    const linkedCodes=()=>[...panel.querySelectorAll('[name="annotation-linked-code"]:checked')].map(x=>x.value);
    renderOptions(candidate.linkedCodes||[]);picker.onchange=()=>{renderOptions([]);$('#annotation-error').hidden=true;};
    if($('#annotation-expand'))$('#annotation-expand').onclick=()=>{expandedFields={variableId:picker.value,linkedCodes:linkedCodes(),note:note.value};frameInfo?.frame.contentWindow.postMessage({type:'BC_ANN_EXPAND',token:frameInfo.token},'*');};
    $('#annotation-cancel').onclick=()=>{options.pending?.(null);clear();stopDrawing();};
    $('#annotation-save').onclick=()=>{
      if(!candidate||candidate.stamp!==stamp()){clear();options.message('阅读位置已变化，请重新选取。');return;}
      const time=new Date().toISOString(),a={...candidate,id,formatVersion:1,evidenceId:candidate.evidenceId||c.evidence,variableId:picker.value,linkedCodes:linkedCodes(),note:note.value.trim(),createdAt,updatedAt:time};delete a.stamp;
      if(!core.valid(a)||!core.validAssociation(a,variables.find(v=>v.id===a.variableId))){$('#annotation-error').textContent='标注或关联选项无效，请核对所选观测点。';$('#annotation-error').hidden=false;return;}
      const items=list().some(x=>x.id===a.id)?list().map(x=>x.id===a.id?a:x):[...list(),a];
      const saved=options.commit(items,a,a.variableId);
      if(saved){options.pending?.(null);focus=a.id;clear();refresh();options.message('标注已保存到 '+pointTitle(variables.find(v=>v.id===a.variableId)));}
      else{$('#annotation-error').textContent='标注尚未确认保存，请查看提示并备份当前记录。';$('#annotation-error').hidden=false;}
    };
    const remember=()=>options.pending?.({annotation:{...candidate,variableId:picker.value,linkedCodes:linkedCodes(),note:note.value},context:{variable:c.variable,evidence:c.evidence,page:c.page,mode:c.mode,language:c.language}});
    panel.addEventListener('input',remember);panel.addEventListener('change',remember);remember();
    paint();if(data.id)picker.focus({preventScroll:true});
  }
  function refresh(){
    const host=$('#annotation-list');if(!host)return;
    const items=list();
    host.innerHTML='<details open class="bc-ann-list"><summary>本点标注 <b>'+items.length+'</b><span>本人 · 本轮</span></summary>'+(items.length?items.map((a,i)=>'<article class="bc-ann-card" data-annotation-id="'+esc(a.id)+'"><button class="bc-ann-open" data-ann-open="'+esc(a.id)+'"><span><b>'+String(i+1).padStart(2,'0')+'</b> '+esc(a.evidenceId)+' · '+esc(locationLabel(a))+' · '+esc(label(a))+'</span>'+((a.kind==='web-text'&&a.source.view!=='html'&&a.source.language!=='en'&&context()?.language==='original')?'<small>点击返回标注的语言版本</small>':'')+'<p>'+esc(excerpt(a).slice(0,150))+'</p>'+(a.linkedCodes?.length?'<small class="bc-ann-linked">关联选项：'+a.linkedCodes.map(esc).join('；')+'</small>':'')+(a.note?'<small>'+esc(a.note)+'</small>':'')+'</button><div><button data-ann-edit="'+esc(a.id)+'">编辑标注</button><button data-ann-delete="'+esc(a.id)+'">删除</button></div></article>').join(''):'<p class="bc-ann-empty">选中文字或框选区域，保存后在这里回查。</p>')+(undo&&undo.session===context()?.session&&undo.variable===context()?.variable?'<button id="annotation-undo">撤销上次删除</button>':'')+'</details>';
    host.querySelectorAll('[data-ann-open]').forEach(b=>b.onclick=()=>{const a=list().find(x=>x.id===b.dataset.annOpen);if(!a)return;clear();focus=a.id;options.navigate(a);});
    host.querySelectorAll('[data-ann-delete]').forEach(b=>b.onclick=()=>{const c=context();undo={session:c.session,variable:c.variable,annotation:list().find(x=>x.id===b.dataset.annDelete)};options.commit(list().filter(x=>x.id!==b.dataset.annDelete));clear();refresh();});
    host.querySelectorAll('[data-ann-edit]').forEach(b=>b.onclick=()=>{const a=list().find(x=>x.id===b.dataset.annEdit);if(a)offer(a);});
    if($('#annotation-undo'))$('#annotation-undo').onclick=()=>{if(list().length>=200)return;const a=undo.annotation;undo=null;options.commit([...list(),a],a);refresh();};
    paint();
  }
  function paint(){
    if(frameInfo?.ready && !candidate){
      const f=frameInfo;
      f.frame.contentWindow.postMessage({type:'BC_ANN_RENDER',token:f.token,items:list().filter(a=>a.kind==='web-text'&&a.evidenceId===context()?.evidence&&core.sameTextSource(a.source,f.source)),focus},'*');
    }
    for(const s of surfaces.values()){
      s.overlay.replaceChildren();
      s.textOverlay?.replaceChildren();
      const items=list().filter(a=>a.kind!=='web-text'&&a.id!==candidate?.id&&a.source.path===s.source.path&&a.source.page===s.source.page);
      for(const a of [...items,...(candidate&&candidate.kind!=='web-text'&&candidate.source.path===s.source.path&&candidate.source.page===s.source.page?[candidate]:[])]){
        const rects=a.kind==='image-region'?[a.selector.rect]:a.selector.quads.map(q=>core.bounds(q,s.transform));
        for(const rect of rects){
          const marker=document.createElement('div');marker.className='bc-ann-region'+(a.kind==='pdf-text'?' is-text':'')+(a.id===focus?' is-active':'')+(!a.id?' is-candidate':'');
          const [x,y,w,h]=rect;marker.style.cssText='left:'+100*x/s.width+'%;top:'+100*y/s.height+'%;width:'+100*w/s.width+'%;height:'+100*h/s.height+'%';
          marker.setAttribute('aria-hidden','true');(a.kind==='pdf-text'?s.textOverlay:s.overlay).append(marker);
          if(a.id===focus&&s.pendingFocus){marker.scrollIntoView({block:'center',inline:'nearest'});s.pendingFocus=false;}
        }
      }
    }
  }
  function attachSurface({element,width,height,source,transform,image,slot='default'}){
    surfaces.get(slot)?.cleanup();if(slot==='default')clear();stopDrawing();
    const overlay=document.createElement('div');overlay.className='bc-ann-overlay'+(image?' is-direct-image':'');element.append(overlay);
    const textOverlay=image?null:document.createElement('div');
    if(textOverlay){textOverlay.className='bc-ann-text-overlay';textOverlay.setAttribute('aria-hidden','true');element.append(textOverlay);}
    const surface={element,overlay,textOverlay,width,height,source,transform,image,pendingFocus:true};surfaces.set(slot,surface);
    const c=context(),sessionStamp=stamp();
    let start=null,screenStart=null,pointer=null;
    const local=e=>{const r=overlay.getBoundingClientRect();return [Math.max(0,Math.min(width,(e.clientX-r.left)/r.width*width)),Math.max(0,Math.min(height,(e.clientY-r.top)/r.height*height))];};
    surface.cancelDrawing=()=>{const active=!!start,id=pointer;start=null;screenStart=null;pointer=null;if(id!==null&&overlay.hasPointerCapture(id))overlay.releasePointerCapture(id);if(active)paint();};
    overlay.onpointerdown=e=>{
      if((!drawMode&&(!image||e.pointerType==='touch'))||e.button!==0||e.isPrimary===false||start||sessionStamp!==stamp())return;
      if(candidate){options.message('请先保存或取消当前标注，再开始新的框选。');return;}
      if(!context()?.session){options.message('请先设置编码者和轮次，再框选。');return;}
      e.preventDefault();overlay.setPointerCapture(e.pointerId);pointer=e.pointerId;start=local(e);screenStart=[e.clientX,e.clientY];clear();
    };
    overlay.onpointermove=e=>{
      if(!start||e.pointerId!==pointer)return;
      const [x,y,w,h]=core.box(start,local(e));
      overlay.innerHTML='<div class="bc-ann-region is-candidate" style="left:'+100*x/width+'%;top:'+100*y/height+'%;width:'+100*w/width+'%;height:'+100*h/height+'%"></div>';
    };
    overlay.onpointerup=e=>{
      if(!start||e.pointerId!==pointer)return;
      const rect=core.box(start,local(e)),small=image?(Math.abs(e.clientX-screenStart[0])<4||Math.abs(e.clientY-screenStart[1])<4):(rect[2]<3||rect[3]<3);
      stopDrawing();
      if(sessionStamp!==stamp()||small||rect[2]<=0||rect[3]<=0){paint();return;}
      offer({kind:image?'image-region':'pdf-region',source,selector:image?{type:'rect',rect,width,height}:{type:'pdf-quads',quads:[core.quad(rect,core.inverse(transform))],width,height,exact:''}});
    };
    overlay.onpointercancel=e=>{if(e.pointerId===pointer)surface.cancelDrawing();};
    overlay.onlostpointercapture=e=>{if(e.pointerId===pointer)surface.cancelDrawing();};
    const textSelection=()=>{
      if(image||drawMode||sessionStamp!==stamp())return;
      const selection=getSelection();if(!selection?.rangeCount||selection.isCollapsed)return;
      if(selection.rangeCount!==1){options.message('请使用一个连续文字选区。');return;}
      const range=selection.getRangeAt(0),layer=element.querySelector('.textLayer');
      if(!layer?.contains(range.startContainer)||!layer.contains(range.endContainer)){if(layer?.contains(range.startContainer)||layer?.contains(range.endContainer))options.message('请在同一PDF页内选取；两侧PDF需分别保存标注。');return;}
      const exact=selection.toString();if(!exact.trim()||exact.length>10000)return;
      const sheet=element.getBoundingClientRect();
      const quads=[...range.getClientRects()].filter(r=>r.width>1&&r.height>1).map(r=>core.quad([(r.left-sheet.left)*width/sheet.width,(r.top-sheet.top)*height/sheet.height,r.width*width/sheet.width,r.height*height/sheet.height],core.inverse(transform)));
      if(quads.length&&quads.length<=300)offer({kind:'pdf-text',source,selector:{type:'pdf-quads',quads,width,height,exact}});
    };
    let selectionTimer,selectionPointer=null;
    // Native text selection must finish before a confirmation card can take part in the interaction.
    const queueSelection=()=>{clearTimeout(selectionTimer);if(selectionPointer===null)selectionTimer=setTimeout(textSelection,0);};
    const beginSelection=e=>{if(e.button===0&&e.isPrimary!==false&&!drawMode){selectionPointer=e.pointerId;clearTimeout(selectionTimer);}};
    const endSelection=e=>{if(e.pointerId!==selectionPointer)return;selectionPointer=null;queueSelection();};
    const cancelSelection=e=>{if(e.pointerId!==selectionPointer)return;selectionPointer=null;clearTimeout(selectionTimer);};
    element.addEventListener('pointerup',queueSelection);element.addEventListener('keyup',queueSelection);
    if(!image){element.addEventListener('pointerdown',beginSelection);document.addEventListener('pointerup',endSelection);document.addEventListener('pointercancel',cancelSelection);document.addEventListener('selectionchange',queueSelection);}
    surface.cleanup=()=>{surface.cancelDrawing();clearTimeout(selectionTimer);element.removeEventListener('pointerup',queueSelection);element.removeEventListener('keyup',queueSelection);element.removeEventListener('pointerdown',beginSelection);document.removeEventListener('pointerup',endSelection);document.removeEventListener('pointercancel',cancelSelection);document.removeEventListener('selectionchange',queueSelection);overlay.remove();textOverlay?.remove();};
    if($('#annotation-box')){$('#annotation-box').hidden=false;$('#annotation-box').disabled=false;$('#annotation-box').title=image?'鼠标可直接拖动图片；触屏可先点击此按钮框选':'点击后拖动框选区域';}
    const hint=$('#annotation-tools .bc-ann-hint');if(hint){hint.textContent=image?'图片可直接拖动框选':'划选标注';hint.classList.toggle('is-image-hint',image);}
    paint();
  }
  function prepareFrame(frame,source,url){
    reset();const target=window.BC_ANNOTATION_SOURCES.viewers[source.path];if(!target)return url;
    const token=crypto.randomUUID();frameInfo={frame,source,token,ready:false,stamp:stamp()};
    const u=new URL(url,location.href),search=u.searchParams;search.set('annotationToken',token);
    return target+'?'+search+u.hash;
  }
  addEventListener('message',event=>{
    const f=frameInfo,d=event.data;
    if(!f||event.source!==f.frame.contentWindow||!d||d.token!==f.token||f.stamp!==stamp())return;
    if(d.type==='BC_ANN_READY'){f.ready=true;if($('#annotation-tools .bc-ann-hint'))$('#annotation-tools .bc-ann-hint').textContent='划选标注';f.frame.contentWindow.postMessage({type:'BC_ANN_INIT',token:f.token,zoom:Math.max(50,Math.min(400,context()?.zoom||100))},'*');paint();}
    if(d.type==='BC_ANN_ZOOM_REQUEST'&&f.ready&&['in','out','fit'].includes(d.action))options.zoom?.(d.action);
    if(d.type==='BC_ANN_SELECTED'){
      const a={id:'ann-00000000',formatVersion:1,kind:'web-text',evidenceId:context().evidence,source:{...f.source,language:d.language},selector:d.selector,note:'',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
      if(core.valid(a))offer({kind:a.kind,source:a.source,selector:a.selector});
    }
    if(d.type==='BC_ANN_CANCEL')clear();
    if(d.type==='BC_ANN_RESULT'&&typeof d.message==='string')options.message(d.message.slice(0,300));
  });
  addEventListener('keydown',e=>{if(e.key==='Escape'){clear();stopDrawing();}});
  function setZoom(zoom){
    if(!frameInfo?.ready || !Number.isFinite(zoom) || zoom<50 || zoom>400)return false;
    clear();frameInfo.frame.contentWindow.postMessage({type:'BC_ANN_ZOOM',token:frameInfo.token,zoom},'*');return true;
  }
  window.BC_ANNOTATIONS={configure:x=>{options=x;},reset,controls,refresh,prepareFrame,attachSurface,sourceSHA,setZoom,focus:id=>{focus=id;},validList:core.validList};
})();
