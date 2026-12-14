/* One import form; material metadata is shared, coding and associations stay personal. */
(()=>{
  'use strict';
  const core=window.BC_MATERIAL_CORE,ctx=window.BC_CONTEXT,clone=x=>JSON.parse(JSON.stringify(x));
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const signature=x=>JSON.stringify(x,(key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value);
  const base=clone(ctx),cache=new Map();let manifest=core.empty(ctx.config.id),token='',options;
  const script=path=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=path;s.onload=resolve;s.onerror=()=>{s.remove();reject(Error('材料附件缺失，请补齐材料包；已有记录仍保留'));};document.head.append(s);});
  function use(m){
    const next=core.apply(clone(base),m);Object.assign(ctx.batch,next.batch);Object.assign(ctx.config,next.config);Object.assign(ctx.webSources,next.webSources);manifest=clone(m);ctx.supplementManifest=manifest;
    for(const x of m.items)if(x.asset&&window.BC_ANNOTATION_SOURCES)window.BC_ANNOTATION_SOURCES.sources[x.asset.path]=x.asset.sha256;
  }
  function restore(m){
    if(!m)return;core.validate(m,ctx.config.id,base.batch.evidence);
    const all=new Map(manifest.items.map(x=>[x.id,x]));
    for(const x of m.items){if(all.has(x.id)&&signature(all.get(x.id))!==signature(x))throw Error('同编号材料版本冲突，导入未执行');all.set(x.id,x);}
    use({...manifest,revision:Math.max(manifest.revision,m.revision),items:[...all.values()]});
  }
  async function init(){
    if(!window.BC_SERVER?.enabled)return; // 纯静态模板：不请求材料服务端点，避免缺后端时的网络报错。
    const response=await fetch('api/materials?platform='+encodeURIComponent(ctx.config.id),{cache:'no-store'});
    if(response.ok){const data=await response.json();token=data.token;use(data.manifest);return;}
    if(response.status!==404)throw Error('补充材料清单读取失败，请核查本机服务');
    const saved=await fetch('platforms/'+ctx.config.id+'/supplements/manifest.json',{cache:'no-store'});
    if(saved.ok)use(await saved.json());else if(saved.status!==404)throw Error('补充材料清单读取失败');
  }
  async function bytes(id){
    const item=manifest.items.find(x=>x.id===id&&x.asset);if(!item)throw Error('未登记该材料文件');
    if(!cache.has(id))cache.set(id,(async()=>{
      await script(item.dataScript);const stored=window.BC_SUPPLEMENT_BYTES?.[id];if(!stored)throw Error('缺少材料字节，请补齐材料包');
      const raw=Uint8Array.from(atob(stored.base64),c=>c.charCodeAt(0));
      const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',raw))].map(x=>x.toString(16).padStart(2,'0')).join('');
      if(hash!==item.asset.sha256)throw Error('原件指纹不一致，保留记录但停止回显；请补齐原版本');return raw;
    })().catch(e=>{cache.delete(id);throw e;}));return new Uint8Array(await cache.get(id));
  }
  async function open({evidenceId,onSaved,addedBy}){
    if(!window.BC_SERVER?.enabled){options.message('纯静态模板不支持在线添加材料；请复制示例案例目录并编辑材料文件。');return;}
    const dialog=document.createElement('dialog');dialog.className='bc-dialog bc-material-dialog';dialog.setAttribute('aria-labelledby','material-title');
    dialog.innerHTML='<form id="material-form"><h2 id="material-title">添加证据</h2><p>加入 '+esc(ctx.config.title)+' 共用材料库；个人关联、标注与编码分别保存。</p><div class="bc-material-fields"><label>添加方式<select name="mode"><option value="new">新建材料</option><option value="append">补充已有材料</option></select></label><label data-parent hidden>已有材料<select name="parentId">'+ctx.batch.evidence.map(e=>'<option value="'+esc(e.id)+'" '+(e.id===evidenceId?'selected':'')+'>'+esc(e.id+' '+e.title)+'</option>').join('')+'</select></label><label>内容类型<select name="input"><option value="file">PDF或图片</option><option value="link">网页链接</option></select></label><label data-file>选择文件<input name="file" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"><small>每次一份，最大25MiB；扫描件可框选，不自动OCR。</small></label><label>标题<input name="title" required maxlength="200"></label><label>来源网址<input name="url" type="url" maxlength="2000" placeholder="https://…；文件可不填"></label><label>来源说明<input name="sourceNote" maxlength="1000" placeholder="官网原件、平台导出、本人截图、用户译文；不明可留待补"></label><label>内容语言<select name="language"><option value="original">原文／未单独登记</option><option value="en">英文</option><option value="zh">中文</option><option value="bilingual">中英双语</option></select></label><label>文件用途<select name="purpose"><option value="original">原件</option><option value="translation">中文单语译文</option><option value="bilingual">交替双语版</option><option value="attachment">其他副件</option></select></label></div><label class="bc-material-check" data-aligned hidden><input type="checkbox" name="aligned">已核对中文单语PDF与原PDF页序相同，启用中英对照<small>须页数一致；原有对照译本保持，新译本仍可独立查看。</small></label><details><summary>补充来源信息（可选）</summary><div class="bc-material-fields"><label>采集／下载日期<input type="date" name="capturedDate"><small>未知留空；与导入时间分开。</small></label><label>课程、版本及范围<textarea name="scope" maxlength="2000" rows="2"></textarea></label><label>实际访问角色<input name="accessRole" maxlength="300"></label></div></details><label class="bc-material-check"><input type="checkbox" name="associate" checked>加入本人当前观测点的补充入口（不自动引用或编码）</label><p id="material-status" role="status"></p><div class="bc-dialog-actions"><button type="button" id="material-cancel">取消</button><button type="submit" class="bc-primary">保存并查看</button></div></form>';
    document.getElementById('blind-encoder').append(dialog);const form=dialog.querySelector('form'),field=n=>form.elements.namedItem(n),status=dialog.querySelector('#material-status');let busy=false,requestId=crypto.randomUUID();
    const close=()=>{if(busy)return;dialog.close();dialog.remove();};dialog.querySelector('#material-cancel').onclick=close;dialog.oncancel=e=>{if(busy)e.preventDefault();};dialog.onclose=()=>{if(!busy)dialog.remove();};
    function update(){const append=field('mode').value==='append',link=field('input').value==='link';dialog.querySelector('[data-parent]').hidden=!append;dialog.querySelector('[data-file]').hidden=link;field('file').required=!link;field('parentId').required=append;field('url').required=link;dialog.querySelector('[data-aligned]').hidden=!(append&&!link&&field('purpose').value==='translation');if(dialog.querySelector('[data-aligned]').hidden)field('aligned').checked=false;}
    ['mode','input','purpose'].forEach(n=>field(n).onchange=update);update();field('purpose').addEventListener('change',()=>{if(field('purpose').value==='translation')field('language').value='zh';});
    field('file').onchange=()=>{const f=field('file').files[0];if(f&&!field('title').value)field('title').value=f.name.replace(/\.[^.]+$/,'').slice(0,200);};
    form.oninput=()=>{requestId=crypto.randomUUID();};
    dialog.showModal();
    form.onsubmit=async event=>{
      event.preventDefault();if(busy)return;busy=true;dialog.setAttribute('aria-busy','true');for(const control of form.elements)control.disabled=true;status.textContent='正在核验并保存，请稍候…';
      try{
        const source=await fetch('api/materials?platform='+encodeURIComponent(ctx.config.id),{cache:'no-store'});if(!source.ok)throw Error('本机服务不支持添加，请重启工作台服务');const current=await source.json();token=current.token;restore(current.manifest);
        const data=Object.fromEntries(['title','url','sourceNote','language','purpose','capturedDate','scope','accessRole'].map(n=>[n,field(n).value.trim()]));
        Object.assign(data,{platformId:ctx.config.id,requestId,addedBy:addedBy||'',parentId:field('mode').value==='append'?field('parentId').value:'',type:'链接',aligned:field('aligned').checked});
        if(field('input').value==='file'){
          const f=field('file').files[0];if(!f||!f.size||f.size>25*1024*1024)throw Error('文件为空或超过25MiB');const raw=new Uint8Array(await f.arrayBuffer());
          if(String.fromCharCode(...raw.slice(0,5))==='%PDF-'){data.type='PDF';data.pageCount=await window.BC_PDF_READER.inspect(raw);}
          else{data.type='图片';const image=await createImageBitmap(new Blob([raw],{type:f.type}));if(!image.width||!image.height)throw Error('图片无法读取');image.close();data.pageCount=1;}
          let encoded='';for(let at=0;at<raw.length;at+=32768)encoded+=String.fromCharCode(...raw.subarray(at,at+32768));data.base64=btoa(encoded);data.originalName=f.name.slice(0,250);
        }else{if(!core.https(data.url))throw Error('请填写有效的HTTPS网址');data.originalName='';}
        const response=await fetch('api/materials',{method:'POST',headers:{'Content-Type':'application/json','X-Material-Token':token},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw Error(result.error||'保存失败');
        restore(result.manifest);const associate=field('associate').checked;busy=false;close();onSaved(result.evidenceId,associate,result.duplicate);
      }catch(error){status.textContent='未确认保存成功：'+error.message+'。输入保留，可重试。';busy=false;dialog.removeAttribute('aria-busy');for(const control of form.elements)control.disabled=false;}
    };
  }
  window.BC_MATERIALS={init,restore,replace:use,bytes,open,configure:x=>{options=x;},snapshot:()=>clone(manifest),fileView:core.fileView,item:id=>manifest.items.find(x=>x.id===id),fingerprints:()=>Object.fromEntries(manifest.items.filter(x=>x.asset).map(x=>[x.asset.path,x.asset.sha256]))};
})();
