/* Shared selectors and geometry; persisted coordinates never use screen pixels. */
((root) => {
  'use strict';
  const finite = x => typeof x === 'number' && Number.isFinite(x);
  const text = (x, max) => typeof x === 'string' && x.length <= max;
  function quote(full, start, end) {
    return {type:'text',offsetUnit:'utf16-v1',start,end,exact:full.slice(start,end),prefix:full.slice(Math.max(0,start-40),start),suffix:full.slice(end,end+40)};
  }
  function resolve(full, q) {
    if(full.slice(q.start,q.end) === q.exact && full.slice(Math.max(0,q.start-q.prefix.length),q.start) === q.prefix && full.slice(q.end,q.end+q.suffix.length) === q.suffix)return q.start;
    const matches=[]; let at=full.indexOf(q.exact);
    while(at>=0){
      if(full.slice(Math.max(0,at-q.prefix.length),at)===q.prefix && full.slice(at+q.exact.length,at+q.exact.length+q.suffix.length)===q.suffix)matches.push(at);
      at=full.indexOf(q.exact,at+1);
    }
    return matches.length===1?matches[0]:null;
  }
  function box(a,b) {return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])];}
  function transform(p,m) {return [p[0]*m[0]+p[1]*m[2]+m[4],p[0]*m[1]+p[1]*m[3]+m[5]];}
  function inverse(m) {const d=m[0]*m[3]-m[1]*m[2];if(!finite(d)||!d)throw Error('无效页面变换');return [m[3]/d,-m[1]/d,-m[2]/d,m[0]/d,(m[2]*m[5]-m[3]*m[4])/d,(m[1]*m[4]-m[0]*m[5])/d];}
  function quad(rect,m) {const [x,y,w,h]=rect;return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]].flatMap(p=>transform(p,m));}
  function bounds(q,m) {const p=[];for(let n=0;n<8;n+=2)p.push(transform(q.slice(n,n+2),m));const xs=p.map(x=>x[0]),ys=p.map(x=>x[1]);return [Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)];}
  const sameTextSource=(a,b)=>a.path===b.path && (a.captureState||'')===(b.captureState||'') && (a.page||0)===(b.page||0) && (a.view||'archive')===(b.view||'archive');
  function belongs(a,e) {
    if(!e || a.evidenceId!==e.id)return false;
    const file=e.supplementFiles?.find(x=>x.asset?.path===a.source.path);
    if(file)return a.source.language===file.language&&a.source.page>=1&&a.source.page<=file.pageCount&&(file.type==='PDF'?['pdf-text','pdf-region'].includes(a.kind):file.type==='图片'&&a.kind==='image-region');
    const s=a.source,paths=e.pages||e.assets.map(x=>x.path);
    if(a.kind==='web-text'){
      if(s.view==='html')return paths[s.page-1]===s.path && s.path.endsWith('.html');
      if(s.view==='translation')return e.translation?.viewer===s.path && s.page>=1 && s.page<=(e.type==='PDF'?(e.pageCount||e.pages?.length||0):e.assets.length) && ['zh','bilingual','en'].includes(s.mode);
      return [e.archive,...(e.archive?.states||[])].filter(Boolean).some(g=>Object.values(g.variants||{}).some(v=>v.viewer===s.path&&v.snapshotId===s.snapshotId) && (g.id||'')===(s.captureState||''));
    }
    if(a.kind==='image-region')return paths[s.page-1]===s.path;
    if(e.type!=='PDF')return false;
    if(e.pdfTranslation?.path===s.path)return s.language==='zh'&&s.page<=e.pdfTranslation.pageCount;
    return e.assets[0].path===s.path&&s.page<=(e.pageCount||e.pages?.length||0);
  }
  function valid(a) {
    if(!a || a.formatVersion!==1 || !/^ann-[a-z0-9-]{8,100}$/.test(a.id) || !['web-text','pdf-text','pdf-region','image-region'].includes(a.kind))return false;
    if(!text(a.evidenceId,100)||!text(a.note,2000)||!text(a.createdAt,40)||Number.isNaN(Date.parse(a.createdAt))||!text(a.updatedAt,40)||Number.isNaN(Date.parse(a.updatedAt)))return false;
    if(a.variableId!==undefined && (typeof a.variableId!=='string'||!/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(a.variableId)))return false;
    if(a.linkedCodes!==undefined && (!Array.isArray(a.linkedCodes)||a.linkedCodes.length>200||a.linkedCodes.some(x=>typeof x!=='string'||!/^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(x))||new Set(a.linkedCodes).size!==a.linkedCodes.length))return false;
    const s=a.source,q=a.selector;
    if(!s || !text(s.path,1000) || (s.sha256!==undefined&&!text(s.sha256,200)) || !['original','en','zh','bilingual'].includes(s.language) || !text(s.captureState||'',100) || !text(s.snapshotId||'',200) || !q)return false;
    if(s.view!==undefined && (a.kind!=='web-text' || !['archive','html','translation'].includes(s.view)))return false;
    if(s.mode!==undefined && !['zh','bilingual','en'].includes(s.mode))return false;
    if(s.page!==undefined && (!Number.isSafeInteger(s.page)||s.page<1||s.page>10000))return false;
    if(['html','translation'].includes(s.view) && (!Number.isSafeInteger(s.page) || !['zh','en','bilingual'].includes(s.language)))return false;
    if(s.view==='translation' && !['zh','bilingual','en'].includes(s.mode))return false;
    if(a.kind==='web-text' && !((q.textStream===undefined&&q.selectedText===undefined)||(q.textStream==='dom-v1'&&text(q.selectedText,10000)&&q.selectedText.trim())))return false;
    if(a.kind==='web-text' && ['html','translation'].includes(s.view) && s.language==='bilingual' && q.textStream!=='dom-v1')return false;
    if(a.kind==='web-text')return q.type==='text' && q.offsetUnit==='utf16-v1' && Number.isSafeInteger(q.start) && q.start>=0 && Number.isSafeInteger(q.end) && q.end>q.start && q.end-q.start<=10000 && text(q.exact,10000) && q.exact.length===q.end-q.start && text(q.prefix,40) && text(q.suffix,40);
    if(!Number.isSafeInteger(s.page)||s.page<1||s.page>10000 || !finite(q.width)||!finite(q.height)||q.width<=0||q.height<=0||q.width>1000000||q.height>1000000)return false;
    if(a.kind==='image-region')return q.type==='rect' && Array.isArray(q.rect) && q.rect.length===4 && q.rect.every(finite) && q.rect[0]>=0 && q.rect[1]>=0 && q.rect[2]>0 && q.rect[3]>0 && q.rect[0]+q.rect[2]<=q.width+1 && q.rect[1]+q.rect[3]<=q.height+1;
    return q.type==='pdf-quads' && Array.isArray(q.quads) && q.quads.length>0 && q.quads.length<=300 && q.quads.every(p=>Array.isArray(p)&&p.length===8&&p.every(x=>finite(x)&&Math.abs(x)<1000000)) && text(q.exact||'',10000);
  }
  function validAssociation(a,v){return !!v && (a.variableId===undefined||a.variableId===v.id) && Array.isArray(a.linkedCodes??[]) && (a.linkedCodes||[]).every(code=>v.options.some(o=>o.value===code));}
  function validList(items) {return items===undefined || (Array.isArray(items)&&items.length<=200&&items.every(valid)&&new Set(items.map(x=>x.id)).size===items.length);}
  root.BC_ANNOTATION_CORE={quote,resolve,box,transform,inverse,quad,bounds,sameTextSource,belongs,valid,validAssociation,validList};
})(typeof window!=='undefined'?window:globalThis);
