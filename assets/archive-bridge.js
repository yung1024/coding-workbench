/* Runs only in a generated, self-contained archive; original site scripts are removed. */
(() => {
  'use strict';
  const meta = window.BC_ARCHIVE_META;
  const anchors = meta.anchors.map(x => ({...x,node:document.getElementById(x.id)})).filter(x=>x.node);
  const send = (type, data={}) => parent.postMessage({type,evidence:meta.evidence,snapshotId:meta.snapshotId,loadId:query.get('loadId'),...data}, '*');
  let located = false, pending = false, userScrolling = false, lastAnchor, lastFraction=0;
  const query=new URLSearchParams(location.search);
  function fitWidth(){
    const body=document.body, root=document.documentElement;
    body.style.zoom='1';body.style.width='';root.style.minWidth='0';
    const natural=Math.max(innerWidth,body.scrollWidth,root.scrollWidth);
    const scale=query.get('zoom')==='native'?1:Math.min(1,innerWidth/natural);
    body.style.width=natural+'px';body.style.zoom=String(scale);
  }
  function locate(anchor, fraction=0) {
    userScrolling=false;
    document.querySelectorAll('.bc-archive-highlight').forEach(x=>x.classList.remove('bc-archive-highlight'));
    const n=anchors.findIndex(x=>x.id===anchor), target=anchors[n];
    if(!target){send('BC_ARCHIVE_READY',{anchor,found:!anchor});return;}
    const y=target.node.getBoundingClientRect().top+scrollY;
    const end=anchors[n+1]?.node.getBoundingClientRect().top+scrollY || document.documentElement.scrollHeight;
    target.node.classList.add('bc-archive-highlight');
    scrollTo(0,Math.max(0,y-18+Math.max(0,Math.min(1,Number(fraction)||0))*(end-y)));
    send('BC_ARCHIVE_READY',{anchor,found:true,images:document.images.length,loadedImages:[...document.images].filter(x=>x.naturalWidth).length});
    located=true;
    lastAnchor=anchor;lastFraction=Number(fraction)||0;
  }
  function position() {
    if(!located || pending || !userScrolling)return;
    pending=true;
    requestAnimationFrame(()=>{
      pending=false;
      let current=anchors[0], next=null;
      for(let n=0;n<anchors.length;n++){
        // A nearby following heading is not the current section until it reaches the top.
        if(anchors[n].node.getBoundingClientRect().top<=20)current=anchors[n];
        else {next=anchors[n];break;}
      }
      // A final short section cannot reach the top when the document has no more scroll.
      if(scrollY+innerHeight>=document.documentElement.scrollHeight-2){
        const visible=anchors.filter(x=>{const y=x.node.getBoundingClientRect().top;return y>=0 && y<innerHeight;});
        if(visible.length){current=visible.at(-1);next=null;}
      }
      // Side-by-side columns can put two different headings on the same row.
      // Preserve the explicitly located section instead of switching to its neighbour.
      const retained=anchors.find(x=>x.id===lastAnchor);
      if(retained && current && Math.abs(retained.node.getBoundingClientRect().top-current.node.getBoundingClientRect().top)<1)current=retained;
      if(!current)return;
      const start=current.node.getBoundingClientRect().top+scrollY;
      const end=next?.node.getBoundingClientRect().top+scrollY || document.documentElement.scrollHeight;
      lastAnchor=current.id;lastFraction=Math.max(0,Math.min(1,(scrollY-start+18)/Math.max(1,end-start)));
      send('BC_ARCHIVE_POSITION',{anchor:lastAnchor,fraction:lastFraction});
    });
  }
  addEventListener('message',event=>{
    if(event.source!==parent || event.data?.type!=='BC_ARCHIVE_LOCATE')return;
    locate(event.data.anchor,event.data.fraction);
  });
  addEventListener('scroll',position,{passive:true});
  const readingInput=()=>{userScrolling=true;};
  addEventListener('wheel',readingInput,{passive:true});
  addEventListener('touchstart',readingInput,{passive:true});
  addEventListener('pointerdown',readingInput,{passive:true});
  addEventListener('keydown',event=>{if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key))readingInput();});
  addEventListener('resize',()=>{fitWidth();if(located)locate(lastAnchor,lastFraction);});
  document.addEventListener('click',event=>{
    const link=event.target.closest('a');
    if(link?.getAttribute('href')?.startsWith('#')){
      const node=document.getElementById(decodeURIComponent(link.getAttribute('href').slice(1)));
      if(node){event.preventDefault();userScrolling=true;node.scrollIntoView({block:'start'});}
    }
  });
  Promise.all([...document.images].map(img=>img.complete?Promise.resolve():new Promise(resolve=>{
    img.addEventListener('load',resolve,{once:true});img.addEventListener('error',resolve,{once:true});
  }))).then(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
    fitWidth();
    locate(query.get('anchor') || meta.anchors[0]?.id,query.get('fraction'));
  })));
})();
