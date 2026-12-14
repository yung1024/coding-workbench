import {args,evaluate,loadPlatform,projectRoot} from './platform-tools.mjs';
try {
  const options=args(process.argv.slice(2)), root=options.root||projectRoot;
  const catalog=evaluate(root,'platforms/catalog.js','BC_PLATFORM_CATALOG');
  if(new Set(catalog.entries.map(x=>x.id)).size!==catalog.entries.length)throw Error('目录平台ID重复');
  const ids=options.platform?[options.platform]:catalog.entries.map(x=>x.id);
  for(const id of ids){const x=loadPlatform(root,id);process.stdout.write(JSON.stringify({id,status:x.config.status,materialGroups:x.data?.batch.evidence.length||0,variables:x.data?.manual.variables.length||0,files:x.files.length})+'\n');}
} catch(e) {process.stderr.write(e.message+'\n');process.exitCode=1;}
