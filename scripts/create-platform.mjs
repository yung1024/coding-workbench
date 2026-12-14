/* Create or prepare one pending platform. Existing ready material configurations are protected. */
import fs from 'node:fs';
import path from 'node:path';
import {args,evaluate,globals,projectRoot} from './platform-tools.mjs';
try {
  const options=args(process.argv.slice(2)), root=path.resolve(options.root||projectRoot), id=options.id;
  const schema=evaluate(root,'assets/platform-schema.js','BC_PLATFORM_SCHEMA');
  if(!schema.idPattern.test(id||''))throw Error('请提供有效的 --id');
  const catalog=evaluate(root,'platforms/catalog.js','BC_PLATFORM_CATALOG');
  const existing=catalog.entries.find(x=>x.id===id), directory=path.join(root,'platforms',id), configFile='platforms/'+id+'/config.js';
  let c=existing?evaluate(root,existing.config,'BC_PLATFORM_CONFIG'):evaluate(root,'platforms/_template/config.js','BC_PLATFORM_CONFIG');
  if(existing&&!options.prepare)throw Error('平台已登记；准备待接入数据请使用 --prepare');
  if(c.status==='ready')throw Error('已有可用平台受到保护，请另建批次后人工维护');
  if(!existing&&!options.title)throw Error('新平台需要 --title');
  if(!existing&&fs.existsSync(directory))throw Error('目标目录已存在，停止以保护文件');
  if(!existing)c={...c,id,title:options.title,shortTitle:options.title,configVersion:id+'-CONFIG-v1',storage:{prefix:'bc.platform.'+id+'.v1.',format:'platform-blind-coding'},exports:{json:options.title+'观测点编码备份',xlsx:options.title+'观测点编码'}};
  if(Object.keys(c.files||{}).length)throw Error('该待接入平台已有数据文件配置，停止以保护内容');
  const manual=evaluate(root,'data/manual.js','BC_MANUAL');
  const data={
    batch:{id:id+'-MATERIAL-v1',version:'1',status:'review',objectId:id,objectTitle:c.title,taskId:id+'-OBS-v1',materialRevision:id+'-MATERIAL-v1',materialCount:0,notice:'材料待整理',evidence:[]},
    relations:{version:id+'-MAP-v1',compatibleVersions:[],mode:'prearranged-evidence-independent-judgment',note:'预先整理中性证据，独立判断；对应不表示充分或推荐代码。',variables:{},indicators:{},entryPoints:{},gaps:{},actualReferenceGaps:[]},
    reading:{version:id+'-READING-v1',relationVersion:id+'-MAP-v1',points:Object.fromEntries(manual.variables.map(v=>[v.id,{unresolved:true,primary:null,targets:[]}]))},
    display:{version:id+'-DISPLAY-v1',retainedAssetCount:0,visibleAssetCount:0,hiddenAssetCount:0,entries:{}},
    webSources:{version:id+'-WEB-v1',entries:{}}
  };
  c.files={manual:'data/manual.js',labels:'data/manual-labels.js',...Object.fromEntries(Object.keys(data).map(key=>[key,'platforms/'+id+'/'+({'batch':'evidence','reading':'reading-map','display':'display-map','webSources':'web-sources'}[key]||key)+'.js']))};
  const errors=schema.validateConfig(c);if(errors.length)throw Error(errors.join('；'));
  const paths=[...Object.keys(data).map(k=>c.files[k])];
  if(paths.some(p=>fs.existsSync(path.join(root,p))))throw Error('目标材料文件已存在，停止以保护内容');
  for(const item of catalog.entries.filter(x=>x.id!==id)){const other=evaluate(root,item.config,'BC_PLATFORM_CONFIG');if(other.storage.prefix===c.storage.prefix)throw Error('存储前缀与其他平台重复');}
  fs.mkdirSync(directory,{recursive:true});
  for(const [key,value] of Object.entries(data))fs.writeFileSync(path.join(root,c.files[key]),'window.'+globals[key]+' = '+JSON.stringify(value,null,2)+';\n');
  fs.writeFileSync(path.join(root,configFile),'window.BC_PLATFORM_CONFIG = '+JSON.stringify(c,null,2)+';\n');
  if(!existing){catalog.entries.push({id,title:c.title,config:configFile,status:'materials-pending'});fs.writeFileSync(path.join(root,'platforms/catalog.js'),'window.BC_PLATFORM_CATALOG = '+JSON.stringify(catalog,null,2)+';\n');}
  process.stdout.write(JSON.stringify({id,config:configFile,status:c.status,message:'空数据已准备，填写实际原件和固定对应并核查后再设为ready。'})+'\n');
} catch(e){process.stderr.write(e.message+'\n');process.exitCode=1;}
