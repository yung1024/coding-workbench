/* Local script loading works for both a copied file:// package and local HTTP preview. */
(async () => {
  'use strict';
  const root = document.getElementById('blind-encoder'), catalog=window.BC_PLATFORM_CATALOG;
  const loadEpoch = String(Date.now());
  const app=window.BC_APP, schema=window.BC_PLATFORM_SCHEMA;
  const script = path => new Promise((resolve,reject) => {
    if (!schema.localPath(path)) return reject(Error('资源路径无效：'+path));
    const tag=document.createElement('script'); tag.src=path+'?app='+encodeURIComponent(app.version)+'&load='+loadEpoch;
    tag.onload=resolve; tag.onerror=()=>reject(Error('资源未能加载：'+path)); document.head.append(tag);
  });
  function showMessage(title, paragraphs, choices = true) {
    document.title=title; root.replaceChildren(); root.className='bc bc-config-message';
    const h=document.createElement('h1');h.textContent=title;root.append(h);
    for (const text of paragraphs) {const p=document.createElement('p');p.textContent=text;root.append(p);}
    if (choices) for (const item of catalog.entries) {
      const a=document.createElement('a');a.href='index.html?platform='+encodeURIComponent(item.id);a.textContent=item.title+(item.status==='ready'?' · 可编码':' · 材料待接入');root.append(a);
    }
  }
  try {
    if (!catalog?.entries?.length) throw Error('缺少平台目录');
    const selected=new URLSearchParams(location.search).get('platform') || catalog.defaultPlatform;
    const entry=catalog.entries.find(x=>x.id===selected);
    if (!entry) {showMessage('未找到平台配置',['请使用下方已登记的平台入口。']);root.dataset.ready='error';return;}
    await script(entry.config);
    const config=window.BC_PLATFORM_CONFIG, configErrors=schema.validateConfig(config);
    if (config?.id!==entry.id) configErrors.push('配置与入口的平台ID不一致');
    if (config?.status!==entry.status) configErrors.push('平台目录与材料配置状态不一致');
    if (configErrors.length) throw Error(configErrors.join('；'));
    if (config.status!=='ready') {
      showMessage(config.title+' · 材料待接入',['该平台已建立独立配置位置，尚未接入编码材料与固定对应。整理完成前暂不开放编码。',...(config.notes||[])]);
      root.dataset.platform=entry.id;root.dataset.ready='pending';return;
    }
    const globals={manual:'BC_MANUAL',labels:'BC_MANUAL_LABELS',batch:'BC_BATCH',relations:'BC_RELATIONS',reading:'BC_READING_MAP',display:'BC_DISPLAY_MAP',webSources:'BC_WEB_SOURCES'};
    // 顺序加载数据脚本：简单静态服务器（python http.server）对并发请求有时会重置连接。
    for(const key of Object.keys(globals)) await script(config.files[key]);
    const data=Object.fromEntries(Object.entries(globals).map(([key,global])=>[key,window[global]]));
    const errors=schema.validateBundle(config,data);if(errors.length) throw Error(errors.join('；'));
    window.BC_CONTEXT={config,...data}; root.dataset.platform=config.id;
    for (const path of ['assets/time-format.js','assets/cloud-sync.js','assets/reader-keys.js','assets/annotation-core.js','assets/annotation-sources.js','assets/material-core.js','assets/materials.js','assets/annotations.js','assets/xlsx.js','assets/research-export.js','assets/pdf-reader.js','assets/web-reader.js','assets/archive-reader.js','assets/manual-reader.js','assets/encoder.js']) {
      await script(path);
      if(path==='assets/cloud-sync.js'&&window.BC_SERVER?.enabled)window.BC_SESSION=await window.BC_CLOUD_SYNC.session();
      if(path==='assets/materials.js'){await window.BC_MATERIALS.init();const errors=schema.validateBundle(config,window.BC_CONTEXT);if(errors.length)throw Error(errors.join('；'));}
    }
  } catch (e) {
    showMessage('平台配置暂时无法使用',[e.message,'请核查材料目录是否完整；已有浏览器记录未被修改。']);root.dataset.ready='error';
  }
})();
