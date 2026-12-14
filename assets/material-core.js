/* Shared manifest validation for the browser, backups and portable packaging. */
((root)=>{
  'use strict';
  const clone=x=>JSON.parse(JSON.stringify(x));
  const empty=id=>({format:'bc-supplements',version:1,platformId:id,revision:0,items:[]});
  const https=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!/[\u0000-\u0020]/.test(value);}catch{return false;}};
  function validate(m,platform,base){
    const fail=message=>{throw Error('补充材料：'+message);};
    if(!m||m.format!=='bc-supplements'||m.version!==1||m.platformId!==platform||!Number.isSafeInteger(m.revision)||m.revision<0||!Array.isArray(m.items)||m.items.length>2000)fail('清单格式或平台不匹配');
    const ids=new Set(),parents=new Map(base.map(e=>[e.id,e]));
    const limits={title:200,url:2000,sourceNote:1000,capturedDate:10,scope:2000,accessRole:300,originalName:250};
    for(const x of m.items){
      if(!x||!/^S-[a-f0-9]{32}$/.test(x.id)||ids.has(x.id)||parents.has(x.id))fail('材料ID重复或无效');ids.add(x.id);
      for(const [key,max] of Object.entries(limits))if(typeof x[key]!=='string'||x[key].length>max||x[key].includes('\0'))fail('字段无效：'+key);
      if(x.addedBy!==undefined&&(typeof x.addedBy!=='string'||x.addedBy.length>60))fail('添加者登记无效');
      if(!x.title.trim()||!['PDF','图片','链接'].includes(x.type)||!['original','en','zh','bilingual'].includes(x.language)||!['original','translation','bilingual','attachment'].includes(x.purpose)||typeof x.parentId!=='string'||typeof x.aligned!=='boolean'||!Number.isFinite(Date.parse(x.importedAt))||!/^[A-Za-z0-9-]{8,60}$/.test(x.requestId))fail('材料信息缺失');
      if(x.url&&!https(x.url))fail('网页地址无效');
      if(x.capturedDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(x.capturedDate)||!Number.isFinite(Date.parse(x.capturedDate+'T00:00:00Z'))||new Date(x.capturedDate+'T00:00:00Z').toISOString().slice(0,10)!==x.capturedDate))fail('采集日期无效');
      for(const key of ['records','drafts','codes','reason','annotations','refs','recommendedCodes','answers'])if(Object.hasOwn(x,key))fail('共用清单包含个人判断');
      if(x.type==='链接'){if(!https(x.url)||x.asset||x.dataScript||x.pageCount!==0||x.aligned)fail('链接信息无效');}
      else{
        const prefix='platforms/'+platform+'/supplements/'+x.id;
        if(!x.asset||!['.pdf','.png','.jpg'].some(ext=>x.asset.path===prefix+ext)||x.dataScript!==prefix+'.data.js'||!/^[a-f0-9]{64}$/.test(x.asset.sha256)||!Number.isSafeInteger(x.size)||x.size<=0||x.size>25*1024*1024||!Number.isSafeInteger(x.pageCount)||x.pageCount<1||x.pageCount>10000)fail('文件来源无效');
        if((x.type==='PDF')!==x.asset.path.endsWith('.pdf')||(x.type==='图片'&&x.pageCount!==1))fail('类型与文件不匹配');
      }
      if(!x.parentId)parents.set(x.id,x);
    }
    for(const x of m.items){
      const parent=parents.get(x.parentId);
      if(x.parentId&&!parent)fail('所属材料不存在');
      if(x.aligned&&(!parent||parent.type!=='PDF'||x.type!=='PDF'||x.language!=='zh'||x.purpose!=='translation'||parent.pageCount!==x.pageCount))fail('译本页码未对应');
    }
    return m;
  }
  function files(m){return m.items.flatMap(x=>x.asset?[x.asset.path,x.dataScript]:[]);}
  function apply(context,m){
    validate(m,context.config.id,context.batch.evidence);
    const {batch:b,config:c,webSources:w}=context;
    c.pdfData||={};
    for(const x of m.items.filter(x=>!x.parentId))b.evidence.push({id:x.id,title:x.title,type:x.type==='图片'?'截图':x.type,dates:x.capturedDate?[x.capturedDate]:[],url:x.url,scope:x.scope||'范围待补',role:x.accessRole||'访问角色未登记',limit:x.type==='链接'?'仅登记网页链接，未留存正文':(x.sourceNote||'来源待补')+(x.purpose==='translation'?'；译文待核对':''),assets:x.asset?[clone(x.asset)]:[],pageCount:x.pageCount,language:x.language,documentId:x.id,supplemental:true,importedAt:x.importedAt,addedBy:x.addedBy||'未登记'});
    for(const x of m.items){
      const e=b.evidence.find(e=>e.id===(x.parentId||x.id));
      if(!x.parentId)e.displayId='补充'+String(m.items.filter(y=>!y.parentId).findIndex(y=>y.id===x.id)+1).padStart(3,'0');
      if(x.asset){if(x.type==='PDF')c.pdfData[x.id]=x.dataScript;(b.supplementResources||=[]).push(x.asset.path,x.dataScript);}
      if(x.parentId){
        (e.supplementFiles||=[]).push(clone(x));
        if(x.aligned&&!e.pdfTranslation){
          e.pdfTranslation={path:x.asset.path,sha256:x.asset.sha256,documentId:x.id,pageCount:x.pageCount,status:'review',version:'supplement-'+m.revision,notice:'用户补充译文；页序由添加者确认，译文待核对'};
          (b.translationResources||=[]).push(x.asset.path,x.dataScript);
        }
      }else if(x.type==='链接')w.entries[x.id]={url:x.url,embedPolicy:'blocked',restriction:'external-only',addressSource:'用户登记',checkedAt:x.importedAt};
    }
    b.materialCount=b.evidence.length;context.supplementManifest=clone(m);return context;
  }
  function fileView(e,id){
    const f=e.supplementFiles?.find(x=>x.id===id);if(!f)return e;
    return {...e,type:f.type==='图片'?'截图':f.type,title:e.title+' · '+f.title,assets:f.asset?[f.asset]:[],pages:undefined,pageCount:f.pageCount,archive:undefined,translation:undefined,pdfTranslation:undefined,documentId:f.id,language:f.language,url:f.url,activeFile:f.id,dates:f.capturedDate?[f.capturedDate]:[],scope:f.scope||e.scope,role:f.accessRole||'访问角色未登记',importedAt:f.importedAt,addedBy:f.addedBy||'未登记',limit:f.sourceNote||'补充版本，来源待补'};
  }
  root.BC_MATERIAL_CORE={empty,validate,apply,files,fileView,https};
})(typeof window!=='undefined'?window:globalThis);
