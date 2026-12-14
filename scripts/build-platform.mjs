/* 将一个已配置案例复制为可离线使用的独立包；无需构建依赖。 */
import fs from 'node:fs';
import path from 'node:path';
import {args,loadPlatform,projectRoot,evaluate} from './platform-tools.mjs';
try {
  const options=args(process.argv.slice(2)), root=path.resolve(options.root||projectRoot);
  if(!options.platform||!options.out)throw Error('用法：node scripts/build-platform.mjs --platform DEMO-01 --out /绝对路径/交付目录');
  const out=path.resolve(options.out), selected=loadPlatform(root,options.platform);
  if(selected.config.status!=='ready')throw Error('材料待接入，不能生成可编码交付包');
  if(out===root||root.startsWith(out+path.sep)||out.startsWith(root+path.sep))throw Error('交付目录须在源码仓库之外');
  if(fs.existsSync(out)&&fs.readdirSync(out).length)throw Error('交付目录非空，停止以保护已有文件');
  const docs=['index.html','README.md','PLATFORM_CONFIG.md','AGENTS.md','00_模板制作计划.md','启动工作台.command','启动工作台.bat'];
  const files=[...docs.filter(x=>fs.existsSync(path.join(root,x))),...selected.files];
  const annotationMap=path.join(root,'assets/annotation-sources.js');
  if(fs.existsSync(annotationMap)){
    const {viewers}=evaluate(root,'assets/annotation-sources.js','BC_ANNOTATION_SOURCES');
    for(const [original,derived] of Object.entries(viewers))if(selected.files.includes(original)){
      if(!fs.existsSync(path.join(root,derived)))throw Error('请先运行 node scripts/build-annotation-trial.mjs 生成标注阅读副件');
      files.push(derived);
    }
  }
  function visit(dir){
    if(dir==='assets/trial-previews')return;
    for(const ent of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
      const item=dir+'/'+ent.name;
      if(ent.isDirectory())visit(item);else if(ent.isFile())files.push(item);
    }
  }
  visit('assets');
  for(const file of new Set(files)){
    const target=path.join(out,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,file),target);
  }
  const catalog={defaultPlatform:selected.config.id,entries:[selected.entry]};
  fs.writeFileSync(path.join(out,'platforms/catalog.js'),'window.BC_PLATFORM_CATALOG = '+JSON.stringify(catalog,null,2)+';\n');
  const supplement={format:'bc-supplements',version:1,platformId:selected.config.id,revision:0,items:[]};
  const supplementDir=path.join(out,'platforms',selected.config.id,'supplements');
  fs.mkdirSync(supplementDir,{recursive:true});
  fs.writeFileSync(path.join(supplementDir,'manifest.json'),JSON.stringify(supplement,null,2)+'\n');
  fs.writeFileSync(path.join(supplementDir,'catalog.js'),'window.BC_SUPPLEMENT_MANIFEST='+JSON.stringify(supplement).replace(/</g,'\\u003c')+';\n');
  fs.writeFileSync(path.join(out,'package-info.json'),JSON.stringify({platformId:selected.config.id,title:selected.config.title,configVersion:selected.config.configVersion,taskId:selected.data.batch.taskId,status:'review',entry:'index.html',personalRecordsIncluded:false,appVersion:evaluate(root,'assets/app-version.js','BC_APP').version},null,2)+'\n');
  process.stdout.write(JSON.stringify({platform:selected.config.id,directory:out,files:new Set(files).size+2,entry:path.join(out,'index.html')})+'\n');
} catch(e){process.stderr.write(e.message+'\n');process.exitCode=1;}
