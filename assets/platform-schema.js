/* A material configuration has no saved judgments. It only describes sources and navigation. */
((root) => {
  'use strict';
  const idPattern = /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/;
  function localPath(value) {
    return typeof value === 'string' && !!value && !/[\\?#\u0000-\u001f]/.test(value) && !value.startsWith('/') && !/^[a-z][a-z0-9+.-]*:/i.test(value) && !value.split('/').some(x => x === '..' || x === '.' || !x);
  }
  function validateConfig(c) {
    const errors = [], need = (ok, msg) => { if (!ok) errors.push(msg); };
    need(c?.schemaVersion === 1, '配置版本必须为1');
    need(idPattern.test(c?.id || ''), '平台ID无效');
    need(typeof c?.title === 'string' && !!c.title.trim(), '缺少平台名称');
    need(typeof c?.shortTitle === 'string' && !!c.shortTitle.trim(), '缺少平台短名称');
    need(['ready','materials-pending'].includes(c?.status), '配置状态无效');
    need(typeof c?.configVersion === 'string' && !!c.configVersion, '缺少配置版本');
    need(typeof c?.storage?.prefix === 'string' && /^[A-Za-z0-9_.-]+\.$/.test(c.storage.prefix), '存储前缀无效');
    need(typeof c?.storage?.format === 'string' && !!c.storage.format, '缺少备份格式标识');
    if (c?.storage?.legacy) {
      need(/^[A-Za-z0-9_.-]+\.$/.test(c.storage.legacy.prefix || ''), '旧版存储前缀无效');
      need(!!c.storage.legacy.format, '缺少旧版备份标识');
    }
    for (const [key,path] of Object.entries(c?.files || {})) need(localPath(path), '配置资源路径无效：'+key);
    for (const [key,path] of Object.entries(c?.manualLinks || {})) need(localPath(path), '手册链接路径无效：'+key);
    for (const [id,path] of Object.entries(c?.pdfData || {})) need(idPattern.test(id) && localPath(path), 'PDF数据路径无效：'+id);
    if(c?.launchers!==undefined)need(Array.isArray(c.launchers) && c.launchers.every(localPath),'平台启动入口无效');
    need(typeof c?.exports?.json === 'string' && !!c.exports.json && typeof c?.exports?.xlsx === 'string' && !!c.exports.xlsx, '缺少备份文件名配置');
    if (c?.status === 'ready') for (const key of ['html','original']) need(localPath(c.manualLinks?.[key]), '缺少手册链接：'+key);
    if (c?.status === 'ready') for (const key of ['manual','labels','batch','relations','reading','display','webSources']) need(localPath(c.files?.[key]), '缺少数据文件：'+key);
    return errors;
  }
  function validateBundle(c, data) {
    const errors = validateConfig(c), need = (ok,msg) => { if (!ok) errors.push(msg); };
    if (errors.length || c.status !== 'ready') return errors;
    const {manual:m,batch:b,relations:r,reading:p,display:d,webSources:w} = data;
    need(Array.isArray(m?.variables) && m.variables.length > 0, '手册变量为空');
    need(Array.isArray(b?.evidence) && b.evidence.length > 0, '可用配置的材料清单不能为空');
    need(b?.objectId === c.id, '材料对象与平台ID不一致');
    need(!!b?.taskId && !!b?.id && !!b?.materialRevision, '任务或材料批次标识缺失');
    need(!!r?.version && !!p?.version && !!d?.version, '对应或展示版本缺失');
    need(p?.relationVersion === r?.version, '固定阅读与对应版本不一致');
    if (errors.length) return errors;
    const vars = new Set(m.variables.map(x=>x.id)), ids = new Map();
    need(vars.size === m.variables.length, '手册变量ID重复');
    const domains = new Set(m.domains?.map(x=>x.id)), indicators = new Set(m.indicators?.map(x=>x.id));
    for (const v of m.variables) {
      need(idPattern.test(v.id) && domains.has(v.domain) && indicators.has(v.indicator), '变量归属无效：'+v.id);
      need(Array.isArray(v.options) && v.options.length > 0 && new Set(v.options.map(o=>o.value)).size === v.options.length, '变量代码无效：'+v.id);
    }
    for (const e of b.evidence) {
      need(idPattern.test(e.id) && !ids.has(e.id), '材料ID无效或重复：'+e.id); ids.set(e.id,e);
      need(Array.isArray(e.assets) && (e.assets.length > 0 || (e.supplemental===true&&e.type==='链接')), '材料没有原件：'+e.id);
      need(Array.isArray(e.dates) && typeof e.scope === 'string' && typeof e.title === 'string', '材料基本信息缺失：'+e.id);
      for (const a of e.assets || []) need(localPath(a.path), '原件路径无效：'+e.id);
      for (const path of e.pages || []) need(localPath(path), 'PDF备选路径无效：'+e.id);
      if (e.type === 'PDF') need(localPath(c.pdfData?.[e.id]), '缺少PDF离线字节配置：'+e.id);
      if(e.pdfTranslation){
        const t=e.pdfTranslation,resources=b.translationResources||[];
        need(e.type==='PDF'&&t.status==='review'&&typeof t.version==='string'&&!!t.version,'PDF译文版本无效：'+e.id);
        need(localPath(t.path)&&resources.includes(t.path)&&/^[a-f0-9]{64}$/.test(t.sha256),'PDF译文来源无效：'+e.id);
        need(idPattern.test(t.documentId)&&localPath(c.pdfData?.[t.documentId])&&resources.includes(c.pdfData?.[t.documentId]),'PDF译文离线数据无效：'+e.id);
        need(t.pageCount===e.pageCount&&Number.isSafeInteger(t.pageCount)&&t.pageCount>0,'PDF译文页码不对应：'+e.id);
        if(t.bilingual)need(localPath(t.bilingual.path)&&resources.includes(t.bilingual.path)&&/^[a-f0-9]{64}$/.test(t.bilingual.sha256)&&t.bilingual.pageCount===2*t.pageCount,'交替双语PDF来源无效：'+e.id);
      }
      if(e.translation){
        need(localPath(e.translation.viewer) && b.translationResources?.includes(e.translation.viewer),'辅助译文入口未列入本地资源：'+e.id);
        need(['zh','retained','bilingual'].includes(e.translation.defaultMode) && e.translation.status==='review','辅助译文状态无效：'+e.id);
      }
      if(e.archive){
        const a=e.archive, resources=b.archiveResources || [];
        if(a.originalLanguage!==undefined)need(['en','original'].includes(a.originalLanguage),'归档原文语言无效：'+e.id);
        if(a.translationAvailable!==undefined)need(typeof a.translationAvailable==='boolean','归档译文可用性无效：'+e.id);
        need(a.status==='review' && typeof a.version==='string' && !!a.version,'MHTML归档版本无效：'+e.id);
        need(localPath(a.manifest) && resources.includes(a.manifest),'MHTML清单未列入资源：'+e.id);
        need(Array.isArray(a.anchors) && a.anchors.length>0 && a.anchors.every(x=>/^[A-Za-z][A-Za-z0-9_-]{0,99}$/.test(x.id) && typeof x.label==='string'),'MHTML章节定位无效：'+e.id);
        const checkArchiveVariants=(variants,translated=true)=>{for(const mode of translated?['en','bilingual']:['en']){
          const v=variants?.[mode];
          need(!!v && localPath(v.viewer) && resources.includes(v.viewer) && localPath(v.source) && resources.includes(v.source),'MHTML展示资源缺失：'+e.id+' / '+mode);
          need(!!v && /^[a-f0-9]{64}$/.test(v.sha256) && typeof v.snapshotId==='string' && !!v.snapshotId && !Number.isNaN(Date.parse(v.capturedAt)),'MHTML来源信息无效：'+e.id+' / '+mode);
        }};
        checkArchiveVariants(a.variants,a.translationAvailable!==false);
        if(a.states!==undefined){
          const states=Array.isArray(a.states)?a.states:[];
          need(states.length>0 && new Set(states.map(x=>x.id)).size===states.length,'归档资源状态无效：'+e.id);
          for(const state of states){
            need(/^[A-Za-z][A-Za-z0-9_-]{0,99}$/.test(state.id) && typeof state.label==='string' && !!state.label,'归档资源状态标识无效：'+e.id);
            const anchors=state.anchors || a.anchors;
            need(Array.isArray(anchors) && anchors.length>0 && anchors.every(x=>/^[A-Za-z][A-Za-z0-9_-]{0,99}$/.test(x.id) && typeof x.label==='string'),'归档资源状态章节无效：'+e.id);
            need(Array.isArray(anchors) && anchors.some(x=>x.id===state.defaultAnchor),'归档资源状态默认章节无效：'+e.id);
            if(state.variants)checkArchiveVariants(state.variants,state.translationAvailable!==false);
            if(state.preserveBaseIdentity!==undefined)need(typeof state.preserveBaseIdentity==='boolean','历史归档身份标记无效：'+e.id);
            if(state.preserveBaseIdentity)need(!state.variants&&!state.anchors&&state.id===a.defaultState,'历史归档身份只能复用默认基础留存：'+e.id);
            for(const k of ['method','snapshotIdKind','languageNote','capturedDate'])if(state[k]!==undefined)need(typeof state[k]==='string'&&state[k].length<1000,'归档留存说明无效：'+e.id);
            if(state.originalLanguage!==undefined)need(['en','original'].includes(state.originalLanguage),'归档原文语言无效：'+e.id);
            if(state.translationAvailable!==undefined)need(typeof state.translationAvailable==='boolean','归档译文可用性无效：'+e.id);
          }
          need(states.some(x=>x.id===a.defaultState),'归档默认资源状态不存在：'+e.id);
        }
      }
    }
    for(const path of b.translationResources || [])need(localPath(path),'辅助译文资源路径无效：'+path);
    for(const path of b.archiveResources || [])need(localPath(path),'MHTML资源路径无效：'+path);
    need(b.materialCount === b.evidence.length, '材料组数与清单不一致');
    for (const [id,links] of Object.entries(r.variables || {})) {
      need(vars.has(id), '对应引用未知变量：'+id);
      for (const link of links) need(ids.has(link.evidenceId), '对应引用未知材料：'+id+' / '+link.evidenceId);
    }
    for (const [id,links] of Object.entries(r.indicators || {})) {
      need(indicators.has(id), '对应引用未知指标：'+id);
      for (const link of links) need(ids.has(link.evidenceId), '共用关系引用未知材料：'+link.evidenceId);
    }
    const checkTarget = (t,id) => {
      const e = ids.get(t?.evidenceId);
      need(!!e && Number.isInteger(t?.assetIndex) && t.assetIndex >= 0 && t.assetIndex < (e?.assets.length || 0), '固定原件索引无效：'+id);
      if (t?.pdfPage !== undefined) need(e?.type === 'PDF' && Number.isInteger(t.pdfPage) && t.pdfPage > 0 && (!e.pages || t.pdfPage <= e.pages.length), 'PDF物理页无效：'+id);
      if (t?.region) need(t.region.length === 4 && t.region.every(x=>Number.isFinite(x) && x >= 0) && t.region[2] > 0 && t.region[3] > 0, '原图区域无效：'+id);
      if (t?.archiveAnchor !== undefined) need(e?.archive?.anchors.some(a=>a.id===t.archiveAnchor), '归档固定章节无效：'+id);
      if (t?.archiveState !== undefined) need(e?.archive?.states?.some(s=>s.id===t.archiveState && (s.anchors || e.archive.anchors).some(a=>a.id===t.archiveAnchor)), '归档固定资源状态无效：'+id);
    };
    for (const v of m.variables) {
      const point = p.points?.[v.id]; need(!!point && Array.isArray(point.targets), '缺少变量固定阅读配置：'+v.id);
      if (!point) continue;
      if (point.primary) { checkTarget(point.primary,v.id); need(point.targets.some(t=>t.evidenceId === point.primary.evidenceId), '首读材料未列入本点目标：'+v.id); }
      else need(point.unresolved === true, '没有首读原件时须明确标记缺口：'+v.id);
      for (const target of point.targets || []) checkTarget(target,v.id);
    }
    for (const id of r.actualReferenceGaps || []) need(vars.has(id) && !p.points[id]?.primary, '缺口与首读原件矛盾：'+id);
    for (const [id,entry] of Object.entries(d.entries || {})) {
      const e=ids.get(id), validIndex=n=>Number.isInteger(n) && n >= 0 && n < (e?.assets.length || 0);
      need(!!e && Array.isArray(entry.visible) && entry.visible.length > 0 && entry.visible.every(validIndex) && new Set(entry.visible).size === entry.visible.length, '可见原件索引无效：'+id);
      for (const [from,to] of Object.entries(entry.aliases || {})) need(validIndex(Number(from)) && entry.visible.includes(to) && !entry.visible.includes(Number(from)), '重复隐藏映射无效：'+id);
    }
    for (const [id,source] of Object.entries(w?.entries || {})) {
      need(ids.has(id), '原网页引用未知材料：'+id);
      try { const url=new URL(source.url); need(url.protocol === 'https:' && !url.username && !url.password, '原网页地址无效：'+id); } catch { need(false,'原网页地址无效：'+id); }
    }
    // State belongs to the human coder and must never be shipped in a material bundle.
    for (const key of ['records','drafts','judgments','recommendedCodes','answers']) need(!Object.hasOwn(b,key) && !Object.hasOwn(c,key), '材料配置包含编码结果字段：'+key);
    return errors;
  }
  root.BC_PLATFORM_SCHEMA = {localPath,validateConfig,validateBundle,idPattern};
})(typeof window !== 'undefined' ? window : globalThis);
