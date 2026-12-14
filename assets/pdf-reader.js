/* Embedded PDF.js reader. Rendering data, fonts, and Worker are supplied locally. */
(() => {
  'use strict';
  const scriptBase = new URL('./', document.currentScript.src);
  const rootBase = new URL('../', scriptBase);
  const scripts = new Map(), documents = new Map();
  let enginePromise = null, workerURL = null;
  const active = new Set();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function loadScript(path) {
    const url = new URL(path, rootBase).href;
    if (!scripts.has(url)) scripts.set(url, new Promise((resolve, reject) => {
      const tag = document.createElement('script'); tag.src = url;
      tag.onload = resolve; tag.onerror = () => { tag.remove(); scripts.delete(url); reject(Error('随包资源未能加载，请确认整个目录完整复制。')); };
      document.head.append(tag);
    }));
    return scripts.get(url);
  }
  function decode(base64) { const raw = atob(base64), bytes = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i); return bytes; }
  class OfflineBinaryDataFactory {
    constructor() {}
    async fetch({kind, filename}) {
      const dir = kind === 'cMapUrl' ? 'cmaps/' : kind === 'standardFontDataUrl' ? 'standard_fonts/' : 'wasm/';
      const data = window.BC_PDF_RESOURCES?.[dir + filename];
      if (!data) throw Error('此PDF需要尚未随包提供的字体或解码资源：' + filename);
      return decode(data);
    }
  }
  async function engine() {
    if (!enginePromise) enginePromise = (async () => {
      await loadScript('assets/vendor/pdfjs/pdf.classic.js');
      await Promise.all([loadScript('assets/vendor/pdfjs/worker-source.js'), loadScript('assets/vendor/pdfjs/resources.js')]);
      if (window.pdfjsLib.version !== '6.4.299') throw Error('PDF组件版本不匹配');
      workerURL = URL.createObjectURL(new Blob([window.BC_PDF_WORKER_SOURCE], {type:'text/javascript'}));
      try { window.pdfjsLib.GlobalWorkerOptions.workerPort = new Worker(workerURL); }
      catch (e) {
        // No browser policy is relaxed. The same local parser can run on the main thread.
        const tag = document.createElement('script'); tag.textContent = window.BC_PDF_WORKER_SOURCE; document.head.append(tag);
      }
      return window.pdfjsLib;
    })().catch(e => { enginePromise = null; throw e; });
    return enginePromise;
  }
  const DOC_LOAD_TIMEOUT = 20000;
  function withTimeout(task, ms) {
    let timer = null;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(Error('PDF解析超时')), ms); });
    return Promise.race([task, timeout]).finally(() => clearTimeout(timer));
  }
  async function documentFor(id) {
    if (!documents.has(id)) documents.set(id, (async () => {
      const dataScript = window.BC_CONTEXT.config.pdfData[id];
      if (!window.BC_PLATFORM_SCHEMA.localPath(dataScript)) throw Error('本材料没有配置离线PDF数据');
      const openDocument = async () => {
        let bytes;
        if(window.BC_MATERIALS?.item(id))bytes=await window.BC_MATERIALS.bytes(id);
        else {await loadScript(dataScript);const stored=window.BC_PDF_DATA?.[id];if(!stored)throw Error('本材料尚未准备离线PDF数据');bytes=decode(stored.base64);}
        const lib = await engine();
        // 每份文档使用独立Worker（与inspect一致）；共享端口在部分嵌入环境会卡死。
        const port = new Worker(workerURL);
        const worker = new lib.PDFWorker({port});
        const task = lib.getDocument({data:bytes,worker,useWorkerFetch:false,BinaryDataFactory:OfflineBinaryDataFactory,cMapUrl:'offline:cmaps/',standardFontDataUrl:'offline:standard_fonts/',useWasm:false,isEvalSupported:false,useSystemFonts:true,enableXfa:false,verbosity:0});
        try { return {pdf: await withTimeout(task.promise, DOC_LOAD_TIMEOUT), lib, task, worker, port}; }
        catch (e) { try { task.destroy(); } catch {} try { worker.destroy(); port.terminate(); } catch {} throw e; }
      };
      let opened;
      try { opened = await openDocument(); }
      catch (e) {
        // 嵌入环境的解析Worker可能卡死：整体重建引擎（含全新Worker）后重试一次。
        if (String(e.message).includes('超时')) { enginePromise = null; opened = await openDocument(); }
        else throw e;
      }
      const pdf = opened.pdf, lib = opened.lib;
      return {pdf,lib,searchPages:new Map()};
    })().catch(e => { documents.delete(id); throw e; }));
    return documents.get(id);
  }
  async function inspect(bytes){
    const lib=await engine(),port=new Worker(workerURL),worker=new lib.PDFWorker({port});
    const task=lib.getDocument({worker,data:new Uint8Array(bytes),useWorkerFetch:false,BinaryDataFactory:OfflineBinaryDataFactory,cMapUrl:'offline:cmaps/',standardFontDataUrl:'offline:standard_fonts/',useWasm:false,isEvalSupported:false,enableXfa:false,stopAtErrors:true,verbosity:0});
    try {const pdf=await task.promise;if(pdf.numPages>10000)throw Error('PDF超过10000页，请先拆分材料');for(let n=1;n<=pdf.numPages;n++)await pdf.getPage(n);return pdf.numPages;}finally{try{await task.destroy();}finally{worker.destroy();port.terminate();}}
  }
  function unmount(s) {
    if (!s) { for(const item of [...active])unmount(item); return; }
    if(s.dead)return; s.dead = true; s.ticket++; s.searchTicket++;
    s.renderTask?.cancel(); s.textLayer?.cancel(); s.resizeObserver?.disconnect();
    clearTimeout(s.resizeTimer); document.removeEventListener('fullscreenchange', s.fullscreenHandler); active.delete(s);
  }
  function mount({host,evidenceId,startPage = 0,startZoom = 100,startScroll,sourcePath,onChange,onAnnotationPage,onFallback,alongside=false,label='PDF原文'}) {
    if(!alongside)unmount();
    const s = {host,evidenceId,number:Math.max(1,startPage + 1),zoom:startZoom,rotation:0,ticket:0,searchTicket:0,dead:false,renderTask:null,textLayer:null,searchTerm:'',doc:null,resizeObserver:null}; active.add(s);
    host.innerHTML = `<section class="bc-pdf-shell" aria-label="${esc(evidenceId)} PDF原文阅读"><div class="bc-pdf-toolbar"><span class="bc-pdf-engine">PDF原文</span><button data-pdf="prev" aria-label="PDF上一页">←</button><label>物理页 <input data-pdf="page" type="number" min="1" value="${s.number}" aria-label="PDF物理页"></label><span data-pdf="total">/ …</span><button data-pdf="next" aria-label="PDF下一页">→</button><button data-pdf="smaller" aria-label="PDF缩小">−</button><span data-pdf="zoom">${s.zoom}%</span><button data-pdf="larger" aria-label="PDF放大">＋</button><button data-pdf="fit">适应宽度</button><button data-pdf="rotate">旋转</button><button data-pdf="outline">目录</button><button data-pdf="find-toggle">查找文字</button><button data-pdf="fullscreen">展开阅读</button><a href="${esc(sourcePath)}" target="_blank" rel="noopener">打开原文件 ↗</a></div><div class="bc-pdf-find" hidden><label>全文查找 <input data-pdf="term" type="search" placeholder="输入原文关键词" aria-label="PDF全文查找关键词"></label><button data-pdf="find">查找</button><button data-pdf="clear-search">清除</button><p data-pdf="find-status" role="status"></p><div data-pdf="hits" class="bc-pdf-hits"></div></div><div data-pdf="outline-panel" class="bc-pdf-outline" hidden></div><p class="bc-pdf-status" data-pdf="status" role="status">正在加载本地PDF原文…</p><div class="bc-pdf-viewport"><div class="bc-pdf-sheet"><canvas aria-label="PDF页面画布"></canvas><div class="textLayer" aria-label="可选择的PDF原文"></div></div></div><p class="bc-pdf-note">按原PDF物理页引用；文字可以选择和复制。扫描图片中的文字不自动转为可搜索文本。</p></section>`;
    const controls = Object.fromEntries([...host.querySelectorAll('[data-pdf]')].map(el=>[el.dataset.pdf,el]));
    const q = key => host.querySelector(`[data-pdf="${key}"]`) || controls[key], shell = host.querySelector('.bc-pdf-shell');
    host.querySelector('.bc-pdf-engine').textContent = evidenceId + ' · '+label;
    shell.setAttribute('aria-label',evidenceId+' '+label+'阅读');
    host.querySelector('.textLayer').setAttribute('aria-label','可选择的'+label);
    const readingArea = host.querySelector('.bc-pdf-viewport');
    readingArea.tabIndex = 0; readingArea.setAttribute('aria-label', 'PDF正文，可滚动阅读');
    s.fullscreenHandler = () => { if (!s.dead) q('fullscreen').textContent = document.fullscreenElement === shell ? '退出展开' : '展开阅读'; };
    document.addEventListener('fullscreenchange', s.fullscreenHandler);
    const status = text => { if (!s.dead) q('status').textContent = text; };
    const update = () => { if (!s.pageEditing) q('page').value = s.number; q('zoom').textContent = s.zoom + '%'; if (s.doc) { q('total').textContent = '/ ' + s.doc.pdf.numPages; q('page').max = s.doc.pdf.numPages; q('prev').disabled = s.number === 1; q('next').disabled = s.number === s.doc.pdf.numPages; } onChange?.({page:s.number - 1,zoom:s.zoom}); };
    async function render() {
      const ticket = ++s.ticket; s.renderTask?.cancel(); s.textLayer?.cancel();
      status('正在渲染物理页 ' + s.number + '…'); shell.dataset.ready = 'false';
      try {
        s.doc ||= await documentFor(evidenceId); if (s.dead || ticket !== s.ticket) return;
        s.number = Math.min(s.doc.pdf.numPages, Math.max(1, s.number)); update();
        const page = await s.doc.pdf.getPage(s.number); if (s.dead || ticket !== s.ticket) return;
        const base = page.getViewport({scale:1,rotation:s.rotation});
        const viewportElement = host.querySelector('.bc-pdf-viewport');
        const available = Math.max(240, viewportElement.clientWidth - 30);
        const scale = available / base.width * s.zoom / 100;
        const viewport = page.getViewport({scale,rotation:s.rotation});
        const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(16000000 / (viewport.width * viewport.height)));
        const sheet = host.querySelector('.bc-pdf-sheet'), canvas = sheet.querySelector('canvas');
        sheet.style.width = viewport.width + 'px'; sheet.style.height = viewport.height + 'px';
        sheet.style.setProperty('--scale-factor', String(scale)); sheet.style.setProperty('--total-scale-factor', String(scale));
        canvas.width = Math.floor(viewport.width * ratio); canvas.height = Math.floor(viewport.height * ratio);
        canvas.style.width = viewport.width + 'px'; canvas.style.height = viewport.height + 'px';
        const layer = sheet.querySelector('.textLayer'); layer.replaceChildren();
        s.renderTask = page.render({canvasContext:canvas.getContext('2d'),viewport,transform:ratio === 1 ? null : [ratio,0,0,ratio,0,0]});
        await s.renderTask.promise; if (s.dead || ticket !== s.ticket) return;
        s.textLayer = new s.doc.lib.TextLayer({textContentSource:page.streamTextContent(),container:layer,viewport});
        await s.textLayer.render(); if (s.dead || ticket !== s.ticket) return;
        highlight(); shell.dataset.page = s.number; shell.dataset.ready = 'true'; shell.dataset.engine = 'PDF.js';
        if(startScroll){if(s.number===startPage+1){viewportElement.scrollTop=Number(startScroll.top)||0;viewportElement.scrollLeft=Number(startScroll.left)||0;}startScroll=null;}
        onAnnotationPage?.({element:sheet,width:viewport.width,height:viewport.height,transform:viewport.transform,page:s.number});
        status('物理页 ' + s.number + ' / ' + s.doc.pdf.numPages + ' · '+label+'已加载');
      } catch (e) {
        if (s.dead || ticket !== s.ticket || e.name === 'RenderingCancelledException' || e.name === 'AbortException') return;
        status('PDF原文暂未能渲染：' + e.message);
        const panel = host.querySelector('.bc-pdf-viewport'); panel.innerHTML = '<div class="bc-file-error">可打开原文件核对，或使用已核查的页面图片继续阅读。<button data-pdf="fallback">使用图片备选阅读</button></div>';
        q('fallback').onclick = () => onFallback?.(); shell.dataset.ready = 'error';
      }
    }
    function highlight() { const term = s.searchTerm.trim().toLocaleLowerCase(); host.querySelectorAll('.textLayer span').forEach(el => el.classList.toggle('bc-pdf-match', !!term && el.textContent.toLocaleLowerCase().includes(term))); }
    function go(number) { if (!Number.isFinite(number)) return; s.pageEditing = false; if(document.querySelector('#annotation-candidate')){status('请先保存或取消当前标注，再翻页。');update();return;} s.number = Math.min(s.doc?.pdf.numPages || 100000, Math.max(1, Math.round(number))); update(); render(); host.querySelector('.bc-pdf-viewport').scrollTop = 0; }
    q('prev').onclick = () => go(s.number - 1); q('next').onclick = () => go(s.number + 1);
    q('page').oninput = () => { s.pageEditing = true; };
    q('page').onchange = () => go(Number(q('page').value)); q('page').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(Number(q('page').value)); } };
    const setZoom = n => { s.zoom = Math.max(50, Math.min(400, n)); update(); render(); };
    q('smaller').onclick = () => setZoom(s.zoom - 25); q('larger').onclick = () => setZoom(s.zoom + 25); q('fit').onclick = () => setZoom(100);
    q('rotate').onclick = () => { s.rotation = (s.rotation + 90) % 360; render(); };
    q('fullscreen').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await shell.requestFullscreen(); } catch (e) { status('此环境未开放全屏，可继续内嵌阅读或打开原文件。'); } };
    q('outline').onclick = async () => {
      const panel = q('outline-panel'); panel.hidden = !panel.hidden; if (panel.hidden || panel.dataset.loaded) return;
      try {
        s.doc ||= await documentFor(evidenceId); const outline = await s.doc.pdf.getOutline(); if (s.dead) return;
        panel.dataset.loaded = 'true'; panel.innerHTML = outline?.length ? '<p>原PDF书签目录</p>' : '<p>原PDF未提供书签目录，可通过物理页或全文查找定位。</p>';
        async function append(items, level = 0) {
          for (const item of items || []) {
            const button = document.createElement('button'); button.textContent = item.title; button.style.paddingLeft = (12 + level * 12) + 'px'; panel.append(button);
            button.onclick = async () => { let dest = item.dest; if (typeof dest === 'string') dest = await s.doc.pdf.getDestination(dest); if (dest?.[0]) go(typeof dest[0] === 'object' ? (await s.doc.pdf.getPageIndex(dest[0])) + 1 : dest[0] + 1); };
            await append(item.items, level + 1);
          }
        }
        await append(outline);
      } catch (e) { panel.textContent = '目录读取失败，可按物理页定位。'; }
    };
    q('find-toggle').onclick = () => { host.querySelector('.bc-pdf-find').hidden = !host.querySelector('.bc-pdf-find').hidden; if (!host.querySelector('.bc-pdf-find').hidden) q('term').focus(); };
    async function find() {
      const term = q('term').value.trim(); s.searchTerm = term; const ticket = ++s.searchTicket; q('hits').replaceChildren(); highlight();
      if (!term) { q('find-status').textContent = '请输入原文关键词。'; return; }
      q('find-status').textContent = '正在检索PDF原文…';
      try {
        s.doc ||= await documentFor(evidenceId); const hits = [];
        for (let n = 1; n <= s.doc.pdf.numPages; n++) {
          if (s.dead || ticket !== s.searchTicket) return;
          if (!s.doc.searchPages.has(n)) { const page = await s.doc.pdf.getPage(n), text = await page.getTextContent(); s.doc.searchPages.set(n, text.items.map(x => x.str || '').join('').toLocaleLowerCase()); }
          if (s.doc.searchPages.get(n).includes(term.toLocaleLowerCase())) hits.push(n);
          if (n % 10 === 0) q('find-status').textContent = '已检索 ' + n + ' / ' + s.doc.pdf.numPages + ' 页…';
        }
        if (s.dead || ticket !== s.searchTicket) return;
        q('find-status').textContent = hits.length ? '在 ' + hits.length + ' 个物理页找到“' + term + '”' : '全文未找到此关键词；扫描文字和拆分排版可能无法检索。';
        for (const n of hits) { const button = document.createElement('button'); button.textContent = '第' + n + '页'; button.dataset.pdfHit = n; button.onclick = () => go(n); q('hits').append(button); }
        highlight();
      } catch (e) { if (!s.dead) q('find-status').textContent = '检索未完成，可直接按物理页查阅。'; }
    }
    q('find').onclick = find; q('term').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); find(); } };
    q('clear-search').onclick = () => { s.searchTicket++; s.searchTerm = ''; q('term').value = ''; q('hits').replaceChildren(); q('find-status').textContent = ''; highlight(); };
    s.resizeObserver = new ResizeObserver(() => { if (!s.doc || s.dead) return; clearTimeout(s.resizeTimer); s.resizeTimer = setTimeout(render, 150); }); s.resizeObserver.observe(host.querySelector('.bc-pdf-viewport'));
    render(); return {unmount:()=>unmount(s),go,setZoom,position:()=>({page:s.number-1,zoom:s.zoom})};
  }
  function mountPair({host,evidenceId,translation,startPage=0,startZoom=100,startScroll,translationScroll,sourcePath,onChange,onAnnotationPage,onFallback}){
    unmount();
    host.innerHTML='<section class="bc-pdf-pair" aria-label="中英文PDF左右对照"><div data-pdf-side="original"><h3>英文原件</h3><div class="bc-pdf-side-reader"></div></div><div data-pdf-side="translation"><h3>中文译本 <small>辅助 · 待核对</small></h3><div class="bc-pdf-side-reader"></div></div></section>';
    let left,right;
    const sync=(position,side)=>{
      onChange?.(position);
      const peer=side==='original'?right:left;
      if(peer&&peer.position().page!==position.page)peer.go(position.page+1);
      if(peer&&peer.position().zoom!==position.zoom)peer.setZoom(position.zoom);
    };
    const shared={startPage,startZoom,alongside:true,onFallback};
    left=mount({...shared,host:host.querySelector('[data-pdf-side="original"] .bc-pdf-side-reader'),evidenceId,sourcePath,startScroll,label:'英文原件',onChange:p=>sync(p,'original'),onAnnotationPage:d=>onAnnotationPage?.({...d,side:'original'})});
    right=mount({...shared,host:host.querySelector('[data-pdf-side="translation"] .bc-pdf-side-reader'),evidenceId:translation.documentId,sourcePath:translation.path,startScroll:translationScroll,label:'中文译本',onChange:p=>sync(p,'translation'),onAnnotationPage:d=>onAnnotationPage?.({...d,side:'translation'})});
    return {unmount,go:left.go,setZoom:left.setZoom};
  }
  window.BC_PDF_READER = {mount,mountPair,unmount,inspect};
})();
