/* 结果导出：主表 + 说明两表；浏览器记录与 JSON 备份不受影响。 */
((root) => {
  'use strict';
  const headers=['领域','指标','观测点编号','观测点名称','编码结果','代码含义','判断理由','适用范围','引用材料','证据位置','标注摘录','标注备注','待核问题','工作状态','人工确认时间'];
  const widths=[18,24,16,28,20,48,48,38,42,44,56,40,44,14,24];
  const states={unstarted:'未开始',draft:'草稿',completed:'已完成',review:'待复核'};
  const languages={original:'原文',zh:'中文',en:'英文',bilingual:'双语选区'};
  const kinds={'web-text':'网页文字','pdf-text':'PDF文字','pdf-region':'PDF区域','image-region':'图片区域'};
  const assessments={unreviewed:'待本人核对',support:'本人认为支持判断',limited:'存在范围限制或不足',irrelevant:'本人认为关联不恰当'};
  const text=value=>value==null?'':String(value);
  const json=value=>JSON.stringify(value);
  // Preserve paragraph separators and never split an emoji's surrogate pair.
  function parts(value) {
    let rest=text(value);const result=[];
    do {
      let end=Math.min(800,rest.length),lines=0;
      for(let n=0;n<end;n++)if(rest[n]==='\n'&&++lines===10){end=n+1;break;}
      if(end<rest.length&&/[\uD800-\uDBFF]/.test(rest[end-1])&&/[\uDC00-\uDFFF]/.test(rest[end]))end--;
      result.push(rest.slice(0,end));rest=rest.slice(end);
    }while(rest);
    return result;
  }
  const lines=(value,width)=>text(value).split('\n').reduce((total,line)=>total+Math.max(1,Math.ceil(Array.from(line).reduce((n,ch)=>n+(ch.codePointAt(0)>255?2:1),0)/width)),0);
  function build(context,state,app,exportedAt) {
    const {config:C,manual:M,batch:B,relations:R,reading:P,display:D,labels:names}=context;
    const materialRevision=(B.materialRevision||B.id)+(context.supplementManifest?.items.length?' / 补充清单r'+context.supplementManifest.revision:'');
    const byId=Object.fromEntries(B.evidence.map(e=>[e.id,e])),details=[];
    function detail(type,point,material,id,field,value) {
      const chunks=parts(value);
      chunks.forEach((chunk,n)=>details.push([type,point,material,id,field,chunk,`${String(n+1).padStart(String(chunks.length).length,'0')}/${chunks.length}`]));
    }
    function mainText(value,point,field,width) {
      const full=text(value);
      if(full.length<=1200&&lines(full,width)<=20)return full;
      const id=point+'/'+field;detail('主表全文',point,'',id,field,full);
      let end=Math.min(180,full.length);if(/[\uD800-\uDBFF]/.test(full[end-1]))end--;
      return full.slice(0,end).split('\n').slice(0,4).join('\n')+'\n〔节选；全文见“说明与追溯”：'+id+'〕';
    }
    const meta=[
      ['平台',C.title],['编码者',state.coderId],['轮次',state.roundId],['导出时间（北京时间）',root.BC_TIME.beijing(exportedAt)],['导出时间（UTC原始值）',exportedAt],['主表时间时区','北京时间（UTC+08:00）'],
      ['手册版本',M.version],['手册日期',M.date],['手册SHA256',M.sha256],['材料批次',B.id],['材料修订',materialRevision],['任务ID',B.taskId],
      ['程序版本',app.version+' · '+app.status],['平台配置版本',C.configVersion],['材料对应版本',R.version],['阅读定位版本',P.version],['展示版本',D.version],
      ['记录版本',state.schemaVersion],['结果导出版本','xlsx-v1']
    ];
    if(state.syncInfo)meta.push(['双端保存状态',state.syncInfo.pending?'含本机待同步更改':'服务器已同步'],['导出内容来源','本机当前记录'],['最新编码更新时间（北京时间）',root.BC_TIME.beijing(state.syncInfo.localUpdatedAt)||'尚无编码记录'],['服务器记录版本',state.syncInfo.serverVersion],['最近服务器保存时间（北京时间）',root.BC_TIME.beijing(state.syncInfo.lastSavedAt)||'尚未同步'],['最近服务器保存时间（UTC原始值）',state.syncInfo.lastSavedAt||'尚未同步']);
    meta.forEach(([field,value])=>detail('版本与身份','','','',field,value));
    [
      ['记录单位','主表一观测点一行，包含全部观测点；多个标注不增加编码记录数。'],
      ['工作状态','未开始＝尚无本人记录；草稿＝尚未确认或保存后又修改；已完成＝本人点击保存编码；待复核＝本人保存为待复核。'],
      ['当前与历史记录','主表采用当前草稿优先于已保存记录；第二表“本人记录”同时保留已保存记录和草稿，不将两者混为一次确认。'],
      ['代码与空白','代码及定义按手册原文导出；未填写留空；0、X及NA不互相替代，不自动赋值。'],
      ['引用与阅读入口','主表只列本人引用或标注材料；预先整理的固定阅读入口仅在第二表登记，不表示本人已引用或证据充分。'],
      ['摘录与语言','摘录保留浏览器实际选区及换行，不自动增加另一语言；机器译文仍为辅助，须对照原件。'],
      ['片段关联','标注归属一个观测点，可关联该点多个选项或留空；关联不代表最终赋码，最终代码只见主表编码结果列。'],
      ['区域标注','图片及PDF区域没有自动文字摘录；主表注明标注类型和页码，原图坐标及来源保存在第二表。'],
      ['长文字','较长主表内容显示明确节选与全文记录编号；第二表按记录编号及分段序号连续保存，顺序拼接即为完整文本。'],
      ['字符显示','XML不支持的控制字符或孤立代理字符显示为可见的\\uXXXX；原始记录JSON保留Unicode转义，可核对原值。普通中英文、emoji及换行保持。'],
      ['指标适用性','整指标NA/AP仅为本人待复核意见，单列于第二表，不写成各变量代码。'],
      ['恢复方式','Excel用于阅读、核对与整理；继续编码及完整恢复请使用JSON备份。'],
      ['历史记录','旧版快照仅在第二表作为历史保留，不替换当前判断。'],['材料范围',B.notice||R.note||'']
    ].forEach(([field,value])=>detail('使用说明','','','',field,value));
    const descriptions=['手册领域编号与名称','手册指标编号与名称','稳定的观测点编号','观测点中文名称','本人当前选择的代码；多选用分号分隔','已选代码对应的手册原文定义','本人填写的判断理由','本人填写的课程、版本、角色或任务范围','本人引用或标注材料的编号与标题','本人引用定位及各标注的原页、章节或区域类型','实际文字摘录；区域标注仅说明类型，不生成摘录','与摘录使用同一标注编号的本人备注','待核问题与材料对应关系疑问，分别注明类别','本人本轮处理状态','本人保存时的确认时间；草稿不产生新的确认时间'];
    headers.forEach((field,n)=>detail('主表字段','','','',field,descriptions[n]));
    const rows=M.variables.map(v=>{
      const record=state.drafts?.[v.id]||state.records?.[v.id],r=record||{},status=state.drafts?.[v.id]?'draft':r.status||'unstarted';
      const refs=r.refs||[],annotations=r.annotations||[];
      const ids=[...new Set([...refs.map(x=>x.evidenceId),...annotations.map(x=>x.evidenceId)])];
      const material=ids.map(id=>(refs.some(x=>x.evidenceId===id)?'':'标注材料：')+id+' '+(byId[id]?.title||'')).join('\n');
      const exportIds=new Map(annotations.map((a,n)=>[a.id,v.id+'-S'+String(n+1).padStart(2,'0')]));
      const annLabel=a=>`〔${a.evidenceId} · ${exportIds.get(a.id)}〕`;
      const locations=[...refs.filter(x=>x.location).map(x=>x.evidenceId+'：'+x.location),...annotations.map(a=>annLabel(a)+(a.source.page?' 原页/视图'+a.source.page+' · ':' ')+(kinds[a.kind]||a.kind))].join('\n');
      const excerpts=annotations.map(a=>annLabel(a)+' '+(languages[a.source.language]||a.source.language)+(a.linkedCodes?.length?' · 关联选项：'+a.linkedCodes.join('；'):'')+'\n'+(a.selector.selectedText||a.selector.exact||'（区域标注，无自动文字摘录）')).join('\n\n');
      const notes=annotations.filter(a=>a.note).map(a=>annLabel(a)+' '+a.note).join('\n\n');
      const issues=[r.question&&'待核问题：'+r.question,r.associationIssue&&'对应关系：'+r.associationIssue].filter(Boolean).join('\n');
      const indicator=M.indicators.find(i=>i.id===v.indicator),domain=M.domains.find(d=>d.id===v.domain);
      const confirmed=r.humanConfirmedAt&&status!=='draft'?new Date(Date.parse(r.humanConfirmedAt)+8*3600000):'';
      const values=[v.domain+' '+domain.title,v.indicator+' '+indicator.title,v.id,names[v.id]||v.title,(r.codes||[]).join('；'),(r.codes||[]).map(code=>code+'：'+v.options.find(o=>o.value===code).definition).join('\n'),r.reason||'',r.roleContext||'',material,locations,excerpts,notes,issues,states[status],confirmed];
      if(record){
        detail('本人记录',v.id,'',v.id,'已保存记录与当前草稿JSON',json({record:state.records?.[v.id]||null,draft:state.drafts?.[v.id]||null}));
        for(const key of ['ET','FA','UR'])detail('辅助编码',v.id,'',v.id,key,(r[key]||[]).map(code=>code+'：'+M.aux[key].find(o=>o.value===code).definition).join('\n'));
        for(const key of ['basisType','scopeType','associationType','zeroCheck','zeroBasis'])if(r[key]!==undefined&&r[key]!=='')detail('补充判断',v.id,'',v.id,({basisType:'判断依据类型',scopeType:'适用范围类型',associationType:'证据对应关系',zeroCheck:'0最低取证确认',zeroBasis:'0核查依据'})[key],typeof r[key]==='boolean'?(r[key]?'本人确认':'未确认'):r[key]);
      }
      for(const ref of refs){
        detail('本人引用',v.id,ref.evidenceId,v.id+'/'+ref.evidenceId,'引用作用',assessments[ref.assessment]||ref.assessment||'待本人核对');
        detail('本人引用',v.id,ref.evidenceId,v.id+'/'+ref.evidenceId,'引用记录JSON',json(ref));
      }
      for(const a of annotations){
        detail('片段标注',v.id,a.evidenceId,a.id,'主表标注编号',exportIds.get(a.id));
        detail('片段标注',v.id,a.evidenceId,a.id,'归属观测点',a.variableId||v.id);
        detail('片段标注',v.id,a.evidenceId,a.id,'关联编码选项（非最终编码）',(a.linkedCodes||[]).map(code=>code+'：'+v.options.find(o=>o.value===code)?.definition).join('\n')||'未关联具体选项');
        detail('片段标注',v.id,a.evidenceId,a.id,'摘录',a.selector.selectedText||a.selector.exact||'（区域标注，无自动文字摘录）');
        detail('片段标注',v.id,a.evidenceId,a.id,'备注',a.note);
        detail('片段标注',v.id,a.evidenceId,a.id,'来源与定位JSON',json(a));
      }
      detail('固定入口（非本人引用）',v.id,'',v.id,'固定阅读位置JSON',json(P.points[v.id]));
      return values.map((value,n)=>n===14?value:mainText(value,v.id,headers[n],widths[n]));
    });
    Object.entries(state.applicability||{}).forEach(([id,value])=>{
      detail('指标适用性',id,'',id,'适用性意见（待复核）',value.value==='NA'?'NA：本人提出整指标结构性不适用':'AP：本人未提出整指标NA');
      detail('指标适用性',id,'',id,'结构理由及依据',value.reason||'');
      detail('指标适用性',id,'',id,'本人待复核意见JSON',json(value));
    });
    B.evidence.forEach(e=>detail('材料来源','',e.id,e.id,'来源登记JSON',json({id:e.id,title:e.title,type:e.type,dates:e.dates,url:e.url,scope:e.scope,role:e.role,limit:e.limit,assets:e.assets,archive:e.archive,translation:e.translation,pdfTranslation:e.pdfTranslation,supplementFiles:e.supplementFiles,supplemental:e.supplemental,importedAt:e.importedAt})));
    if(context.supplementManifest?.items.length)detail('补充材料库','','','supplementManifest','材料清单JSON（原文件需随材料包保留）',json(context.supplementManifest));
    if(state.supplementAssociations)detail('本人补充关联','','','supplementAssociations','本人观测点补充入口JSON（非固定对应）',json(state.supplementAssociations));
    if(state.legacySnapshot)detail('旧版历史保留','','','legacySnapshot','旧版完整快照JSON',json(state.legacySnapshot));
    const mainRows=[[],[C.title+' 人工编码记录'],['平台：'+C.title,'','','','编码者：'+state.coderId,'','','','轮次：'+state.roundId],['手册：'+M.version,'','','','材料：'+materialRevision],['导出：'+root.BC_TIME.beijing(exportedAt)+' 北京时间（UTC+08:00）；确认时间同为北京时间。'+(state.syncInfo?.pending?'含本机待同步更改；':'')+'较长文字及UTC原始时间见“说明与追溯”。'],[]];
    const infoRows=[[],['说明与追溯'],['平台：'+C.title+'；编码者：'+state.coderId+'；轮次：'+state.roundId],['按观测点、材料及记录编号回查；同一记录按分段序号顺序拼接。'],['辅助编码、原始记录、标注定位及历史快照均在本表保留；Excel不替代JSON恢复备份。'],[]];
    return [
      {name:'编码记录',headerRow:7,freezeColumns:4,widths,merges:['A2:O2','A3:D3','E3:H3','I3:O3','A4:D4','E4:O4','A5:O5'],rows:[...mainRows,headers,...rows]},
      {name:'说明与追溯',headerRow:7,freezeColumns:2,widths:[18,18,16,34,30,90,12],merges:['A2:G2','A3:G3','A4:G4','A5:G5'],rows:[...infoRows,['信息类别','观测点/指标','材料编号','记录编号','项目','内容','分段'],...details]}
    ];
  }
  root.BC_RESEARCH_EXPORT=build;
})(typeof window!=='undefined'?window:globalThis);
