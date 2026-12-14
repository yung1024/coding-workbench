/* Optional live source viewer. Capture files remain the offline default. */
(() => {
  'use strict';
  const sources = window.BC_CONTEXT.webSources;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let timer = null, currentHost = null;
  const source = id => sources?.entries[id];
  const https = value => { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; } };
  function readingMode(e, language = 'original') {
    if(e?.archive)return 'archive';
    if(language==='original')return 'retained';
    if(e?.pdfTranslation)return language==='zh'?'pdf-zh':'pdf-pair';
    return e?.translation?(language==='zh'?'zh':'bilingual'):'retained';
  }
  function languageControls(e, mode, language) {
    const auxiliary=['zh','bilingual','translation-en'].includes(mode), archive=mode==='archive';
    const pdf=!!e.pdfTranslation&&['retained','pdf-zh','pdf-pair'].includes(mode);
    const enabled=archive||auxiliary||pdf, value=archive?language:mode==='zh'||mode==='pdf-zh'?'zh':mode==='bilingual'||mode==='pdf-pair'?'bilingual':'original';
    const labels={original:e.archive?.originalLanguage==='original'?'原文':'英文',zh:'中文',bilingual:'双语'},next={original:'中文',zh:'双语',bilingual:labels.original};
    const hint=!enabled?(e.type==='链接'?'仅链接，正文尚未留存':'当前原件没有可切换的语言版本；如有文字辅助，可从显示菜单进入'):'当前'+labels[value]+'；点击切换为'+next[value]+(pdf?'（中文单页／双语左右对照）':'（译文仅作辅助，未翻译内容保留原文）');
    return `<div class="bc-language-controls"><button id="reader-language" type="button" data-language="${value}" aria-label="${hint}" title="${hint}" ${enabled?'':'disabled'}>${enabled?labels[value]+' ↻':'原文'}</button></div>`;
  }
  function navigation(e, mode) {
    const main=e.activeFile?window.BC_CONTEXT.batch?.evidence.find(x=>x.id===e.id)||e:e;
    const options=[];
    if(main.archive)options.push(['archive','已采网页','本地归档 · 可选取文字']);
    options.push(['retained',main.type==='链接'?'网页链接':main.archive?'历史留存':main.type==='PDF'?'原始 PDF':main.type==='HTML'?'留存正文':'采集原图',main.type==='链接'?'仅登记来源 · 正文未留存':main.type==='PDF'?'原PDF物理页':main.archive?'旧截图或正文 · 保留原范围':'本地原始留存']);
    if(main.translation)options.push(['translation',main.archive?'旧中文辅助':main.pdfTranslation?'旧文字辅助':'文字辅助','中文 / 中英对照 / 英文提取 · 待核对']);
    const active=e.activeFile?'supplement':['pdf-zh','pdf-pair'].includes(mode)?'retained':['zh','bilingual','translation-en'].includes(mode)?'translation':mode;
    const selected=e.activeFile?'补充版本':e.type==='链接'?'网页链接':options.find(x=>x[0]===active)?.[1] || '原网页查阅';
    const url=https(e.activeFile?e.url:source(e.id)?.url||e.url);
    const count=options.length+(e.supplementFiles||[]).length;
    const extra=(e.supplementFiles||[]).map(x=>`<button type="button" data-reader-file="${esc(x.id)}" aria-pressed="${e.activeFile===x.id}">${esc(x.title)}<small>${esc(x.purpose==='translation'?'补充译文 · 待核对':x.type==='链接'?'仅链接 · 未留存':'补充附件')}</small></button>`).join('');
    return `<div class="bc-display-control"><span class="bc-control-label">显示</span><details id="reader-display" class="bc-reading-menu"><summary title="${esc(selected)}"><span class="bc-display-label">${esc(selected)}</span><span aria-hidden="true">▾</span><span class="bc-display-count" aria-label="${count}种显示形式" title="当前材料有${count}种可选显示形式，含补充版本；不重复计入语言切换和在线来源">${count}</span></summary><div class="bc-reading-menu-body bc-display-menu" role="group" aria-label="同一材料的显示方式">${options.map(([value,label,note])=>`<button type="button" data-reader-mode="${value}" aria-pressed="${active===value}">${esc(label)}<small>${esc(note)}</small></button>`).join('')}${extra?'<div class="bc-menu-heading">补充版本</div>'+extra:''}${url?`<div class="bc-menu-heading">在线来源</div><a href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-online-source>打开原网页 ↗<small>联网 · 新窗口，本地阅读保留</small></a>`:''}</div></details></div>`;
  }
  function bindNavigation(root, callback) {
    root.querySelectorAll('[data-reader-mode]').forEach(b => b.onclick = () => callback(b.dataset.readerMode));
    root.querySelectorAll('[data-online-source]').forEach(a => a.onclick = () => { a.closest('details').open=false; });
  }
  function citationForm(e) {
    const url=https(e.activeFile?e.url:source(e.id)?.url||e.url);
    return `<section class="bc-web-citation"><p>仅登记本人实际读到的网页；在线来源与本地留存分别记录。</p><label>本人所读页面地址<input id="web-reported-url" type="url" value="${esc(url)}"></label><label>正文定位<input id="web-location" placeholder="章节、页内题名或段落；若已跳转请更新地址"></label><label class="bc-web-confirm"><input id="web-read-confirm" type="checkbox">本人已读到原网页正文（可通过新窗口）</label><p id="web-citation-error" role="alert"></p></section>`;
  }
  function unmount() {
    clearTimeout(timer); timer = null;
    currentHost?.querySelector('iframe')?.remove(); currentHost = null;
  }
  function mount(host, e, onFallback) {
    unmount(); currentHost = host;
    const s = source(e.id), url = https(s?.url);
    if (!url) { host.textContent = '当前未核实可回溯的原网页地址。请阅读采集留存。'; return; }
    const offline = navigator.onLine === false;
    const blocked = s.embedPolicy === 'blocked';
    const reason = blocked ? (s.restriction==='SAMEORIGIN'?'原站禁止跨站内嵌。':'本次浏览器核查未能稳定显示内嵌正文。')+'本区使用下方留存入口，也可新窗口查看原网页。'
      : offline ? '浏览器当前报告离线，请返回采集留存。联网后可重新加载原网页。'
      : s.accessStatus === 'http-403' ? '地址已回溯；本次普通网络请求返回403。正在尝试浏览器内嵌，仍可能显示拒绝访问或登录提示。'
      : '正在请求原网页；是否可读请以正文为准。';
    host.innerHTML = `<section class="bc-web-reader"><div class="bc-web-intro"><strong>原网页 · 实时内容</strong><p>当前网页可能已更新；请核对课程、版本与访问角色。</p><p class="bc-web-provenance">地址来源：${esc(s.addressSource)} · 核查日期 ${esc(s.checkedAt.slice(0,10))}</p><a class="bc-web-url" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a></div><div class="bc-web-tools"><button id="web-reload">重新加载</button><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">新窗口打开原网页 ↗</a><span id="web-request-time"></span></div><p id="web-display-status" class="bc-web-status" role="status">${esc(reason)}</p><div id="web-frame-host" class="bc-web-frame-host">${blocked || offline ? `<div class="bc-web-unavailable"><strong>${blocked ? (s.restriction==='SAMEORIGIN'?'原网站限制内嵌':'本次内嵌未能稳定显示') : '当前离线'}</strong><p>${esc(reason)}</p></div>` : ''}</div><p class="bc-web-fallback">若正文空白、打不开或提示登录，请使用新窗口或返回采集留存。加载事件不能证明正文已显示；打不开不会自动产生代码。</p><details class="bc-web-citation"><summary>引用本人实际读到的原网页</summary><p>网页内跳转的位置无法由本页自动读取。请填写实际地址与定位，再点击上方“引用本人所读原网页”。</p><label>本人所读页面地址<input id="web-reported-url" type="url" value="${esc(url)}"></label><label>正文定位<input id="web-location" placeholder="章节、页内题名或段落；若已跳转请更新上方地址"></label><label class="bc-web-confirm"><input id="web-read-confirm" type="checkbox">本人已读到原网页正文（可通过新窗口）</label><p id="web-citation-error" role="alert"></p></details></section>`;
    const load = () => {
      clearTimeout(timer); host.querySelector('iframe')?.remove();
      const status = host.querySelector('#web-display-status');
      if (blocked) { status.textContent = reason; return; }
      if (navigator.onLine === false) { status.textContent = '浏览器当前报告离线，采集留存仍可阅读。'; return; }
      host.querySelector('#web-request-time').textContent = '本次请求 ' + new Date().toLocaleString('zh-CN');
      status.textContent = s.accessStatus === 'http-403' ? reason : '正在请求原网页；是否可读请以正文为准。';
      const frame = document.createElement('iframe');
      frame.title = e.id + ' 原网页（实时，非采集版本）';
      frame.sandbox = 'allow-scripts allow-same-origin allow-forms allow-popups';
      frame.referrerPolicy = 'no-referrer'; frame.allow = 'fullscreen';
      frame.src = url;
      frame.onload = () => { clearTimeout(timer); status.textContent = '请核对正文是否正常显示；若空白或受限，请新窗口打开或返回采集留存。'; };
      frame.onerror = () => { clearTimeout(timer); status.textContent = '浏览器报告加载异常，请新窗口打开或返回采集留存。'; };
      host.querySelector('#web-frame-host').replaceChildren(frame);
      timer = setTimeout(() => { if (currentHost === host) status.textContent = '原网页尚未确认可读，可能加载较慢或受到原站限制。可新窗口打开或返回采集留存。'; }, 12000);
    };
    const fallback=document.createElement('button');
    fallback.id='web-use-retained';fallback.className='bc-primary';
    fallback.textContent=e.type==='PDF'?'改用已采原PDF':e.assets.some(a=>a.path.endsWith('.html'))?'改用留存正文':'改用原始截图';
    fallback.onclick=()=>onFallback?.();host.querySelector('.bc-web-tools').prepend(fallback);
    if(s.localPDFStatus==='not-found'){
      const note=document.createElement('p');note.className='bc-web-fallback';
      note.textContent='本地已核留存中未找到本来源的PDF；此入口使用已采原图或正文。';
      host.querySelector('.bc-web-tools').after(note);
    }
    host.querySelector('#web-reload').onclick = load;
    if (!blocked && !offline) load();
  }
  function readCitation(e, host = currentHost) {
    const error = host?.querySelector('#web-citation-error');
    if (!host || !error) return null;
    const location = host.querySelector('#web-location').value.trim();
    const reportedUrl = https(host.querySelector('#web-reported-url').value.trim());
    if (!host.querySelector('#web-read-confirm').checked || !location || !reportedUrl) {
      error.textContent = '请确认本人读到了正文，并填写有效的HTTPS地址和具体定位。'; return null;
    }
    error.textContent = '';
    return {mode:'live-web',entryUrl:https(e.activeFile?e.url:source(e.id)?.url||e.url),reportedUrl,location,consultedAt:new Date().toISOString(),verification:'coder-reported'};
  }
  function validReadings(readings) {
    return readings === undefined || (Array.isArray(readings) && readings.length <= 100 && readings.every(x =>
      x.mode === 'live-web' && https(x.entryUrl) && https(x.reportedUrl) && typeof x.location === 'string' && x.location.trim() && x.location.length <= 100000 &&
      x.verification === 'coder-reported' && typeof x.consultedAt === 'string' && !Number.isNaN(Date.parse(x.consultedAt))));
  }
  window.BC_WEB_READER = {readingMode,languageControls,navigation,bindNavigation,citationForm,sourceURL:e=>https(e.activeFile?e.url:source(e.id)?.url||e.url),mount,unmount,readCitation,validReadings};
})();
