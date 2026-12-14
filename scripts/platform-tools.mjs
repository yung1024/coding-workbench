import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

export const projectRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export const globals={manual:'BC_MANUAL',labels:'BC_MANUAL_LABELS',batch:'BC_BATCH',relations:'BC_RELATIONS',reading:'BC_READING_MAP',display:'BC_DISPLAY_MAP',webSources:'BC_WEB_SOURCES'};
export function evaluate(root, file, key) {
  const context={URL};context.window=context;context.globalThis=context;
  vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),context,{filename:file,timeout:3000});
  if (context[key]===undefined) throw Error(file+' 没有提供 '+key);
  return context[key];
}
export function loadPlatform(root, id) {
  const catalog=evaluate(root,'platforms/catalog.js','BC_PLATFORM_CATALOG');
  const entry=catalog.entries.find(x=>x.id===id);if(!entry)throw Error('平台未登记：'+id);
  const config=evaluate(root,entry.config,'BC_PLATFORM_CONFIG');
  const schema=evaluate(root,'assets/platform-schema.js','BC_PLATFORM_SCHEMA');
  const errors=schema.validateConfig(config);
  if (config.id!==id) errors.push('入口与配置ID不一致');
  if (config.status!==entry.status) errors.push('平台目录与配置状态不一致');
  for (const other of catalog.entries.filter(x=>x.id!==id)) {
    const c=evaluate(root,other.config,'BC_PLATFORM_CONFIG');
    const own=[config.storage?.prefix,config.storage?.legacy?.prefix].filter(Boolean);
    const theirs=[c.storage?.prefix,c.storage?.legacy?.prefix].filter(Boolean);
    if(own.some(x=>theirs.includes(x)))errors.push('平台存储前缀冲突：'+other.id);
  }
  if(errors.length)throw Error(errors.join('；'));
  if(config.status!=='ready'){
    const files=[entry.config,...Object.values(config.files||{})];
    for(const file of files)if(!fs.statSync(path.join(root,file),{throwIfNoEntry:false})?.isFile())throw Error('待接入配置资源缺失：'+file);
    return {entry,config,data:null,files:[...new Set(files)]};
  }
  const data=Object.fromEntries(Object.entries(globals).map(([key,name])=>[key,evaluate(root,config.files[key],name)]));
  const supplementFile='platforms/'+id+'/supplements/manifest.json';
  const supplementPaths=[];
  if(fs.existsSync(path.join(root,supplementFile))){
    const materialCore=evaluate(root,'assets/material-core.js','BC_MATERIAL_CORE');
    const manifest=JSON.parse(fs.readFileSync(path.join(root,supplementFile),'utf8'));
    materialCore.apply({config,...data},manifest);data.supplementManifest=manifest;
    supplementPaths.push(supplementFile,...materialCore.files(manifest));
    for(const item of manifest.items.filter(x=>x.asset)){
      for(const file of [item.asset.path,item.dataScript])if(!fs.lstatSync(path.join(root,file)).isFile())throw Error('补充原件不是普通文件：'+file);
      const raw=fs.readFileSync(path.join(root,item.asset.path));
      if(createHash('sha256').update(raw).digest('hex')!==item.asset.sha256)throw Error('补充原件指纹不一致：'+item.id);
      const script=fs.readFileSync(path.join(root,item.dataScript),'utf8'),prefix='window.BC_SUPPLEMENT_BYTES=window.BC_SUPPLEMENT_BYTES||{};window.BC_SUPPLEMENT_BYTES['+JSON.stringify(item.id)+']=';
      if(!script.startsWith(prefix))throw Error('补充字节封装格式无效：'+item.id);
      const bytes=JSON.parse(script.slice(prefix.length).trim().replace(/;$/,''));
      if(typeof bytes.base64!=='string'||!Buffer.from(bytes.base64,'base64').equals(raw))throw Error('补充字节封装与原件不一致：'+item.id);
    }
  }
  errors.push(...schema.validateBundle(config,data));
  const files=[entry.config,...Object.values(config.files),...Object.values(config.manualLinks),...Object.values(config.pdfData),...(config.launchers || []),...(data.batch.translationResources || []),...(data.batch.archiveResources || []),...data.batch.evidence.flatMap(e=>[...e.assets.map(a=>a.path),...(e.pages||[])]),...supplementPaths];
  for (const file of files) {
    if (!schema.localPath(file))errors.push('资源不是包内路径：'+file);
    else if(!fs.statSync(path.join(root,file),{throwIfNoEntry:false})?.isFile())errors.push('资源文件缺失：'+file);
  }
  if(errors.length)throw Error(errors.join('；'));
  return {entry,config,data,files:[...new Set(files)]};
}
export function args(argv) {
  const result={};for(let n=0;n<argv.length;n++){if(!argv[n].startsWith('--'))throw Error('参数无效：'+argv[n]);const key=argv[n].slice(2);result[key]=argv[n+1]?.startsWith('--')||!argv[n+1]?true:argv[++n];}return result;
}
