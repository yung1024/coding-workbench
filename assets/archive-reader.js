/* An archive is prepared at build time; reading needs no fetch, extension, or translation service. */
(() => {
  'use strict';
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let cleanup=null, current=null, loadSequence=0;
  function unmount(){cleanup?.();cleanup=null;current=null;}
  function mount({host,evidence:e,startAnchor,startState,position,language,onPosition,onFallback}){
    unmount();
    const a=e.archive;
    const states=a.states || [], defaultState=startState || a.defaultState || states[0]?.id;
    let captureState=states.some(x=>x.id===position?.captureState)?position.captureState:defaultState;
    const selected=()=>states.find(x=>x.id===captureState);
    const translated=()=>(selected()?.translationAvailable??a.translationAvailable)!==false;
    const originalLanguage=()=>selected()?.originalLanguage||a.originalLanguage||'en';
    const languageNote=()=>selected()?.languageNote||a.languageNote||'';
    const anchors=()=>selected()?.anchors || a.anchors;
    const variants=()=>selected()?.variants || a.variants;
    const variant=()=>variants()[mode==='zh'?'bilingual':mode];
    const initialAnchor=()=>captureState===defaultState?(startAnchor || anchors()[0].id):(selected()?.defaultAnchor || anchors()[0].id);
    let mode=['en','zh'].includes(language || position?.mode)?language || position.mode:'bilingual', anchor=anchors().some(x=>x.id===position?.anchor)?position.anchor:initialAnchor(), fraction=Math.max(0,Math.min(1,Number(position?.fraction)||0)), zoom=position?.zoom==='native'?'native':'fit';
    let timeout, frame, handler, loadId, recoveryReason='', mounted=true;
    const statePicker=states.length?'<label>资源状态 <select id="archive-state" aria-label="归档资源状态">'+states.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.label)+'</option>').join('')+'</select></label>':'';
    host.innerHTML='<section class="bc-archive-shell"><div class="bc-reader-toolbar bc-archive-toolbar">'+statePicker+'<label>缩放 <select id="archive-zoom" aria-label="归档缩放"><option value="fit">适宽</option><option value="native">100%</option></select></label><span class="bc-archive-note">'+esc(a.capturedDate)+' · '+esc(a.shortNotice || '机器翻译，术语待核对')+'</span></div><div class="bc-canvas bc-archive-canvas"><p id="archive-status" role="status">正在加载归档…</p><iframe id="archive-frame" title="'+esc(e.id+' MHTML归档正文')+'" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe></div></section>';
    frame=host.querySelector('#archive-frame');
    const status=host.querySelector('#archive-status'), stateSelect=states.length?host.querySelector('#archive-state'):null, note=host.querySelector('.bc-archive-note');
    function updatePosition(){if(note)note.textContent=(selected()?.capturedDate||a.capturedDate)+' · '+(languageNote()||a.shortNotice||'机器翻译，术语待核对');onPosition?.({mode,anchor,fraction,zoom,translationAvailable:translated(),originalLanguage:originalLanguage(),languageNote:languageNote(),...(states.length?{captureState}:{})});}
    function failed(reason){
      if(!mounted)return;
      clearTimeout(timeout);
      if(mode!=='en'){
        recoveryReason=reason;
        mode='en';load();
      }else{
        onFallback('译文及英文归档未正常显示，已返回本材料历史留存。');
      }
    }
    function load(){
      if(!translated())mode='en';
      clearTimeout(timeout);delete frame.dataset.ready;delete frame.dataset.anchor;status.hidden=false;
      loadId=String(++loadSequence);
      status.textContent=(recoveryReason?'译文暂未显示，正在尝试同一位置的英文原文。':'')+'正在加载'+{en:originalLanguage()==='original'?'原文':'英文',zh:'中文',bilingual:'双语'}[mode]+'归档…';
      const v=variant(), scheduledId=loadId;
      const viewerURL=v.viewer+'?v='+encodeURIComponent(a.version)+'&anchor='+encodeURIComponent(anchor)+'&fraction='+fraction+'&zoom='+zoom+'&loadId='+loadId+'&displayLanguage='+mode;
      frame.src=window.BC_ANNOTATIONS?.prepareFrame(frame,{path:v.viewer,sha256:v.sha256,language:mode,mode,snapshotId:v.snapshotId,captureState:states.length&&!selected()?.preserveBaseIdentity?captureState:''},viewerURL) || viewerURL;
      timeout=setTimeout(()=>{if(mounted && scheduledId===loadId && frame.isConnected && !frame.dataset.ready)failed('正文未在等待时间内就绪');},a.readyTimeoutMs || 12000);
      updatePosition();
    }
    handler=event=>{
      if(!mounted || event.source!==frame.contentWindow || event.data?.evidence!==e.id || event.data.snapshotId!==variant().snapshotId)return;
      if(a.loadIdProtocol && event.data.loadId!==loadId)return;
      if(event.data.type==='BC_ARCHIVE_READY'){
        if(event.data.found!==true || !anchors().some(x=>x.id===event.data.anchor)){failed('归档未找到本次对应段落');return;}
        clearTimeout(timeout);frame.dataset.ready='true';frame.dataset.anchor=event.data.anchor;
        anchor=event.data.anchor;
        status.hidden=!recoveryReason;
        if(recoveryReason)status.textContent='译文暂未显示，现为同一位置的英文原文；可点击语言按钮重试。';
        updatePosition();window.BC_ANNOTATIONS?.refresh();
      }
      if(event.data.type==='BC_ARCHIVE_POSITION' && frame.dataset.ready==='true' && anchors().some(x=>x.id===event.data.anchor)){
        anchor=event.data.anchor;fraction=Math.max(0,Math.min(1,Number(event.data.fraction)||0));updatePosition();
      }
    };
    addEventListener('message',handler);
    if(states.length){
      stateSelect.value=captureState;
      stateSelect.onchange=()=>{if(host.ownerDocument?.querySelector('#annotation-candidate')){stateSelect.value=captureState;status.hidden=false;status.textContent='请先保存或取消待确认标注，再切换留存。';return;}captureState=stateSelect.value;anchor=selected()?.defaultAnchor || anchors()[0].id;fraction=0;recoveryReason='';load();};
    }
    const scale=host.querySelector('#archive-zoom');scale.value=zoom;scale.onchange=()=>{zoom=scale.value;load();};
    frame.onerror=()=>failed('归档加载失败');
    current={setLanguage:value=>{mode=['en','zh'].includes(value)?value:'bilingual';recoveryReason='';load();},locate:()=>{
      captureState=defaultState;anchor=startAnchor || anchors()[0].id;fraction=0;recoveryReason='';
      if(stateSelect)stateSelect.value=captureState;
      load();
    },reading:()=>{
      if(!frame.dataset.ready || !frame.dataset.anchor)return null;
      const v=variant(), state=selected();
      return {mode:'mhtml-archive',language:mode==='en'?originalLanguage():mode,snapshotId:v.snapshotId,sourceSHA256:v.sha256,capturedAt:v.capturedAt,sourceUrl:state?.sourceUrl || a.sourceUrl || e.url,anchor,location:anchors().find(x=>x.id===anchor)?.label || anchor,consultedAt:new Date().toISOString(),...(languageNote()?{languageNote:languageNote()}:{}),...((state?.method||a.method)?{captureMethod:state?.method||a.method,identifierKind:state?.snapshotIdKind||a.snapshotIdKind}:{}),...(mode!=='en' && a.correctionVersion && !state?.variants?{translationCorrectionVersion:a.correctionVersion}:{}),...(v.viewerSHA256?{viewerSHA256:v.viewerSHA256}:{}),...(state?{captureState:state.id,captureStateLabel:state.label}:{})};
    }};
    cleanup=()=>{mounted=false;clearTimeout(timeout);removeEventListener('message',handler);frame.remove();};
    load();
  }
  function validReadings(value){
    return value===undefined || (Array.isArray(value) && value.length<=100 && value.every(x=>{
      let url;try{url=new URL(x.sourceUrl);}catch{return false;}
      return x.mode==='mhtml-archive' && ['original','en','zh','bilingual'].includes(x.language) && url.protocol==='https:' && !url.username && !url.password &&
        typeof x.snapshotId==='string' && x.snapshotId.length>0 && x.snapshotId.length<200 && (x.sourceSHA256===undefined || typeof x.sourceSHA256==='string' && x.sourceSHA256.length<=200) &&
        typeof x.anchor==='string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,99}$/.test(x.anchor) && typeof x.location==='string' && x.location.length<1000 &&
        typeof x.capturedAt==='string' && !Number.isNaN(Date.parse(x.capturedAt)) && typeof x.consultedAt==='string' && !Number.isNaN(Date.parse(x.consultedAt)) &&
        ['captureMethod','identifierKind','translationCorrectionVersion','captureStateLabel','languageNote'].every(k=>x[k]===undefined || (typeof x[k]==='string' && x[k].length<1000)) &&
        (x.captureState===undefined || /^[a-zA-Z][a-zA-Z0-9_-]{0,99}$/.test(x.captureState)) &&
        (x.viewerSHA256===undefined || /^[a-f0-9]{64}$/.test(x.viewerSHA256));
    }));
  }
  window.BC_ARCHIVE_READER={mount,unmount,setLanguage:mode=>current?.setLanguage(mode),locate:()=>current?.locate(),reading:()=>current?.reading() || null,validReadings};
})();
