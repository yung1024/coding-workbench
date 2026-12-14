/* Read the packaged handbook without replacing the coding page. */
(() => {
  'use strict';
  const dialog=document.getElementById('manual-dialog'), frame=document.getElementById('manual-frame');
  const separate=document.getElementById('manual-separate'), status=document.getElementById('manual-status');
  let page=null, point='', version='';
  // Keep handbook keys away from evidence zoom and unfinished annotation cancellation.
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  document.getElementById('manual-close').onclick=()=>dialog.close();
  window.addEventListener('message',event=>{
    if(!page||event.source!==frame.contentWindow||event.origin!==page.origin||event.data?.version!==version)return;
    if(event.data.type==='bc-manual-close'){dialog.close();return;}
    if(event.data.type!=='bc-manual-position'||typeof event.data.target!=='string'||!/^[a-zA-Z][a-zA-Z0-9-]{0,100}$/.test(event.data.target))return;
    const y=event.data.y;
    if(!Number.isFinite(y)||y<0||y>10000000)return;
    const url=new URL(page.href);url.hash=event.data.target;url.searchParams.set('y',String(Math.round(y)));
    if(typeof event.data.query==='string'&&event.data.query)url.searchParams.set('q',event.data.query.slice(0,1000));
    if(event.data.full===true)url.searchParams.set('full','1');
    if(/^(all|[A-Za-z][A-Za-z0-9_-]{0,20})$/.test(event.data.domain||''))url.searchParams.set('domain',event.data.domain);
    separate.href=url.href;status.hidden=true;
  });
  window.BC_MANUAL_READER={open(url,variable,manualVersion,appVersion){
    const next=new URL(url,location.href);next.searchParams.set('v',appVersion);
    // Changing only the fragment would keep the previous handbook search and collapsed sections.
    next.searchParams.set('point',variable);next.hash='variable-'+variable;
    document.getElementById('manual-title').textContent='编码手册 '+manualVersion;
    document.getElementById('manual-context').textContent='当前观测点 '+variable;
    if(!page||point!==variable||page.pathname!==next.pathname||version!==manualVersion){
      page=next;point=variable;version=manualVersion;separate.href=next.href;status.hidden=false;frame.src=next.href;
    }
    if(!dialog.open)dialog.showModal();
  }};
})();
