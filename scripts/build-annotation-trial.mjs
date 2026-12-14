/* Derived trial viewers are generated separately; evidence and old viewers are immutable. */
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {loadPlatform,projectRoot,evaluate} from './platform-tools.mjs';
const root=projectRoot, sha=x=>createHash('sha256').update(x).digest('hex'), map={}, sources={};
const script=['reader-keys.js','annotation-core.js','annotation-text.js'].map(x=>fs.readFileSync(path.join(root,'assets',x),'utf8')).join('\n').replace(/<\/script/gi,'<\\/script');
const style='::highlight(bc-annotations){background:#ffe07d4d}::highlight(bc-active-annotation){background:#ffc05266}::highlight(bc-candidate){background:#b8dfd04d}';
const hash=x=>"'sha256-"+createHash('sha256').update(x).digest('base64')+"'";
function write(viewer,html){
  const output='trial-viewers/'+viewer;
  fs.mkdirSync(path.dirname(path.join(root,output)),{recursive:true});fs.writeFileSync(path.join(root,output),html);map[viewer]=output;
}
function inject(html){
  html=html.replace(/script-src ([^;]+);/,(_,rules)=>'script-src '+rules+' '+hash(script)+';');
  html=html.replace(/style-src ([^;]+);/,(_,rules)=>'style-src '+rules+' '+hash(style)+';');
  return html.replace('</head>','<style>'+style+'</style><script>'+script+'</script></head>');
}
const platforms=evaluate(root,'platforms/catalog.js','BC_PLATFORM_CATALOG').entries.filter(x=>x.status==='ready').map(x=>x.id);
for(const id of platforms){
  const {data}=loadPlatform(root,id);
  for(const e of data.batch.evidence){
    for(const p of [...e.assets.map(x=>x.path),...(e.pages||[]),...(e.pdfTranslation?[e.pdfTranslation.path,e.pdfTranslation.bilingual.path]:[])]){
      const raw=fs.readFileSync(path.join(root,p));sources[p]=sha(raw);
      if(!p.endsWith('.html')||map[p])continue;
      if(e.archive&&[e.archive,...(e.archive.states||[])].some(g=>Object.values(g.variants||{}).some(v=>v.viewer===p)))continue;
      let html=raw.toString('utf8');
      // Only known script-free captures qualify; never run scripts from imported HTML.
      if(/<(?:script|iframe|object|embed|base|form|input|link)\b|\son[a-z]+\s*=|javascript:/i.test(html))throw Error('静态正文含活动内容，需先制作安全副件：'+p);
      html=html.replace(/<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*>/gi,'');
      const policy="default-src 'none'; script-src "+hash(script)+"; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; connect-src 'none'";
      html=html.replace(/<html\b[^>]*>/i,x=>x+'<meta http-equiv="Content-Security-Policy" content="'+policy+'"><style>'+style+'</style><script>'+script+'</script>');
      write(p,html);
    }
    if(e.translation && !map[e.translation.viewer]){
      const p=e.translation.viewer;
      let html=fs.readFileSync(path.join(root,p),'utf8');sources[p]=sha(html);
      // Keep all source text and translations; only the derived renderer gains an English mode.
      // shortcut: 辅助阅读器使用现有固定模板，模板变化时同步更新派生构建并核对三种语言。
      const pattern=/<script>([\s\S]*?)<\/script>/g;
      html=html.replace(pattern,(tag,code)=>{
        if(!code.includes('const data=window.BC_TRANSLATION_DATA'))return tag;
        code=code.replaceAll("mode==='bilingual'?'<p", "mode!=='zh'?'<p");
        code=code.replaceAll("+'<p class=\"chinese\"", "+(mode==='en'?'': '<p class=\"chinese\"")
          .replace("esc(cell.zh)+'</p></div>'", "esc(cell.zh)+'</p>')+'</div>'")
          .replace("esc(text.zh.replace(/\\s*([●•])\\s*/g,'\\n$1 '))+'</p>'", "esc(text.zh.replace(/\\s*([●•])\\s*/g,'\\n$1 '))+'</p>')");
        code=code.replace("' · 中文辅助'","' · 文字辅助'").replace('<option value="retained">原件</option>','<option value="en">英文</option><option value="retained">原件</option>');
        code=code.replace('mode=ev.target.value;render();',"query.set('mode',ev.target.value);location.search=query;");
        code=code.replace("new URL('../../../',location.href)","new URL('../../../../',location.href)");
        code=code.replace("a.href='pdf/'", "a.href=root.href+'"+path.posix.dirname(p)+"/pdf/'");
        return '<script>'+code+'</script>';
      });
      // Updating CSP separately avoids changing a string being processed by replace().
      const beforeScripts=[...fs.readFileSync(path.join(root,p),'utf8').matchAll(pattern)].map(x=>x[1]);
      const afterScripts=[...html.matchAll(pattern)].map(x=>x[1]);
      beforeScripts.forEach((code,n)=>{if(code!==afterScripts[n])html=html.replace(hash(code),hash(afterScripts[n]));});
      html=inject(html).replace("form-action 'none'","form-action 'none'; connect-src 'none'");write(p,html);
    }
    if(e.archive){
      const groups=[e.archive,...(e.archive.states||[])];
      for(const group of groups)for(const v of Object.values(group.variants||{})){
        if(!v.viewer||map[v.viewer])continue;
        let html=fs.readFileSync(path.join(root,v.viewer),'utf8');
        sources[v.viewer]=sha(html);
        write(v.viewer,inject(html));
      }
    }
  }
}
fs.writeFileSync(path.join(root,'assets/annotation-sources.js'),'window.BC_ANNOTATION_SOURCES='+JSON.stringify({viewers:map,sources})+';\n');
console.log(JSON.stringify({trialViewers:Object.keys(map).length,sourceFingerprints:Object.keys(sources).length}));
