/* Runs inside a controlled derived viewer, never inside an original capture. */
(() => {
  'use strict';
  const core=window.BC_ANNOTATION_CORE, params=new URLSearchParams(location.search);
  let config=null, candidate=null, active=null, selectionTimer, readerZoom=null;
  const scope=()=>document.querySelector('main,article') || document.body;
  const ignored=node=>!!node.parentElement.closest('script,style,template,noscript,button,select,textarea,input,[data-annotation-ui],.provenance');
  function chinese(node){
    if(node.parentElement.closest('.immersive-translate-target-wrapper,[data-annotation-language="zh"],.zh,.chinese'))return true;
    return /^zh(?:-|$)/i.test(node.parentElement.closest('[lang]')?.getAttribute('lang')||'en');
  }
  function visible(node){
    if(['hidden','collapse'].includes(getComputedStyle(node.parentElement).visibility))return false;
    for(let el=node.parentElement;el;el=el.parentElement)if(getComputedStyle(el).display==='none')return false;
    return true;
  }
  function selectedLanguage(node,value){
    if(!window.BC_ARCHIVE_META)return chinese(node)?'zh':'en';
    if(node.parentElement.closest('.immersive-translate-target-wrapper,[data-annotation-language="zh"],.zh,.chinese')||/[\u3400-\u9fff]/.test(value))return 'zh';
    return /^(en|zh)(-|$)/i.test(document.documentElement.lang)?'en':'original';
  }
  function stream(language) {
    const walker=document.createTreeWalker(scope(),NodeFilter.SHOW_TEXT),nodes=[];let full='',node;
    while((node=walker.nextNode())){
      if(ignored(node))continue;
      // Old annotations retain their original language-specific offsets.
      if(language==='all'?!visible(node):(language==='zh')!==chinese(node))continue;
      nodes.push({node,start:full.length});full+=node.data;
    }
    return {full,nodes};
  }
  function rangeAt(nodes,start,end) {
    const first=nodes.find(x=>start>=x.start&&start<x.start+x.node.length),last=nodes.find(x=>end>x.start&&end<=x.start+x.node.length);
    if(!first||!last)return null;
    const r=document.createRange();r.setStart(first.node,start-first.start);r.setEnd(last.node,end-last.start);return r;
  }
  const send=(type,data={})=>parent.postMessage({type,token:params.get('annotationToken'),...data},'*');
  function applyZoom() {
    if(readerZoom===null || !document.body)return;
    const body=document.body, prior=Number.parseFloat(body.style.zoom)||1, top=scrollY, left=scrollX;
    let base;
    if(window.BC_ARCHIVE_META){
      const width=Number.parseFloat(body.style.width)||innerWidth;
      base=params.get('zoom')==='native'?1:Math.min(1,innerWidth/width);
    }else{
      body.style.zoom='1';
      base=Math.min(1,innerWidth/Math.max(innerWidth,body.scrollWidth,document.documentElement.scrollWidth));
    }
    const scale=base*readerZoom/100;
    body.style.zoom=String(scale);
    scrollTo(left*scale/prior,top*scale/prior);
  }
  function paint(items,focus) {
    if(!CSS.highlights){send('BC_ANN_RESULT',{message:'此浏览器不支持文字高亮，请使用较新浏览器。'});return;}
    const ranges=[],selected=[],streams=new Map();
    for(const item of items){
      const language=item.selector.textStream==='dom-v1'?'all':item.source.language;
      if(!streams.has(language))streams.set(language,stream(language));
      const {full,nodes}=streams.get(language);if(!nodes.length)continue;
      const at=core.resolve(full,item.selector);
      const r=at===null?null:rangeAt(nodes,at,at+item.selector.exact.length);
      if(r){ranges.push(r);if(item.id===focus){selected.push(r);r.startContainer.parentElement.scrollIntoView({block:'center'});}}
      else if(item.id===focus)send('BC_ANN_RESULT',{message:'当前显示未找到完整选区，请返回保存时的阅读版本或重新定位；标注仍保留。'});
    }
    CSS.highlights.set('bc-annotations',new Highlight(...ranges));CSS.highlights.set('bc-active-annotation',new Highlight(...selected));
  }
  function cancelSelection(message){
    candidate=null;active=null;CSS.highlights?.delete('bc-candidate');send('BC_ANN_CANCEL');
    if(message)send('BC_ANN_RESULT',{message});
  }
  function captureSelection(clearCollapsed=false){
    if(!config)return;
    const selection=getSelection();
    if(!selection?.rangeCount||selection.isCollapsed){if(clearCollapsed&&candidate)cancelSelection();return;}
    if(selection.rangeCount!==1){cancelSelection('请使用一个连续文字选区，可以跨过中英文内容。');return;}
    const range=selection.getRangeAt(0),parent=scope(),selectedText=selection.toString();
    if(!parent.contains(range.startContainer)||!parent.contains(range.endContainer)){cancelSelection('请在正文内选取内容。');return;}
    const {full,nodes}=stream('all'),languages=new Set();let start,end,firstNode,lastNode;
    for(const item of nodes){
      if(!range.intersectsNode(item.node))continue;
      const from=item.node===range.startContainer?range.startOffset:0,to=item.node===range.endContainer?range.endOffset:item.node.length;
      if(to<=from)continue;
      if(start===undefined){start=item.start+from;firstNode=item.node;}
      end=item.start+to;lastNode=item.node;
      if(item.node.data.slice(from,to).trim())languages.add(selectedLanguage(item.node,item.node.data.slice(from,to)));
    }
    if(start===undefined||end<=start||!selectedText.trim()){if(candidate)cancelSelection();return;}
    if(end-start>10000||selectedText.length>10000){cancelSelection('单条标注最多10000字，请缩小选区。');return;}
    const language=languages.size>1?'bilingual':languages.has('zh')?'zh':languages.has('original')?'original':'en';
    const selector={...core.quote(full,start,end),textStream:'dom-v1',selectedText};
    active={range:range.cloneRange(),first:firstNode,last:lastNode};
    if(CSS.highlights)CSS.highlights.set('bc-candidate',new Highlight(active.range));
    if(candidate&&candidate.language===language&&candidate.selector.start===start&&candidate.selector.end===end&&candidate.selector.exact===selector.exact&&candidate.selector.selectedText===selectedText)return;
    candidate={selector,language};send('BC_ANN_SELECTED',candidate);
  }
  function queueSelection(clearCollapsed=false,delay=70){clearTimeout(selectionTimer);selectionTimer=setTimeout(()=>captureSelection(clearCollapsed),delay);}
  document.addEventListener('selectionchange',()=>queueSelection());
  document.addEventListener('pointerup',()=>queueSelection(true,0));
  document.addEventListener('keyup',()=>queueSelection(false,0));
  document.addEventListener('keydown',event=>{
    const action=window.BC_READER_KEYS?.action(event);
    if(config&&action){event.preventDefault();send('BC_ANN_ZOOM_REQUEST',{action});return;}
    if(event.key==='Escape'){clearTimeout(selectionTimer);getSelection()?.removeAllRanges();cancelSelection();}
  });
  document.addEventListener('wheel',event=>{if(config)window.BC_READER_KEYS?.wheel(event,action=>send('BC_ANN_ZOOM_REQUEST',{action}));},{passive:false});
  addEventListener('resize',()=>{if(readerZoom!==null)requestAnimationFrame(applyZoom);});
  addEventListener('message',event=>{
    const d=event.data;
    if(event.source!==parent||!d||d.token!==params.get('annotationToken'))return;
    if(d.type==='BC_ANN_INIT'){config=d;if(Number.isFinite(d.zoom)&&d.zoom>=50&&d.zoom<=400){readerZoom=d.zoom;applyZoom();}}
    if(d.type==='BC_ANN_ZOOM'&&config&&Number.isFinite(d.zoom)&&d.zoom>=50&&d.zoom<=400){readerZoom=d.zoom;applyZoom();}
    if(d.type==='BC_ANN_EXPAND'&&candidate&&active){
      const block=node=>(node.nodeType===1?node:node.parentElement).closest('.immersive-translate-target-wrapper,p,li,td,th,pre,h1,h2,h3,h4,h5,h6,blockquote')||(node.nodeType===1?node:node.parentElement);
      const first=block(active.first),last=block(active.last),range=document.createRange();
      if(!scope().contains(first)||!scope().contains(last))return;
      range.setStartBefore(first);range.setEndAfter(last);
      const selection=getSelection();selection.removeAllRanges();selection.addRange(range);captureSelection();
    }
    if(d.type==='BC_ANN_RENDER'||d.type==='BC_ANN_CLEAR'){
      clearTimeout(selectionTimer);candidate=null;active=null;getSelection()?.removeAllRanges();CSS.highlights?.delete('bc-candidate');
      if(d.type==='BC_ANN_RENDER'){applyZoom();paint(d.items||[],d.focus);}
    }
  });
  document.addEventListener('DOMContentLoaded',()=>{
    if(window.BC_ARCHIVE_META&&params.get('displayLanguage')==='zh'){
      const nodes=new Set();
      for(const wrapper of document.querySelectorAll('.immersive-translate-target-wrapper')){
        if(wrapper.firstElementChild?.tagName==='BR')wrapper.firstElementChild.style.setProperty('display','none','important');
        const walker=document.createTreeWalker(wrapper.parentElement,NodeFilter.SHOW_TEXT);let node;
        while((node=walker.nextNode()))if(node.data.trim()&&!node.parentElement.closest('.immersive-translate-target-wrapper'))nodes.add(node);
      }
      for(const node of nodes){const hidden=document.createElement('span');hidden.hidden=true;hidden.style.setProperty('display','none','important');hidden.setAttribute('data-bc-hidden-original','');node.replaceWith(hidden);hidden.append(node);}
    }
    send('BC_ANN_READY');
  },{once:true});
})();
