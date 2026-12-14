/* 可选的轮次同步模块：默认静态模板不启用；本机记录始终以 LocalStorage 为准。 */
((root)=>{
  'use strict';
  const clone=x=>JSON.parse(JSON.stringify(x));
  function project(doc){const x=clone(doc);for(const k of ['ui','revision','updatedAt','activePrototypeVersion','activeRelationVersion','activeMaterialRevision','platformConfigVersion','syncInfo'])delete x[k];return x;}
  const signature=doc=>JSON.stringify(project(doc));
  async function request(path,options={}){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
    try{
      let response;
      try{response=await fetch(path,{...options,credentials:'same-origin',cache:'no-store',redirect:'manual',signal:controller.signal});}
      catch(e){throw Error(controller.signal.aborted?'连接超时，尚未确认服务器保存；本机记录保留，将自动重试。':'无法连接保存服务，请检查网络；网络正常时请重新登录后重试。本机记录保留。');}
      // Detect a login redirect without following it or forwarding a pending write to the login page.
      if(response.type==='opaqueredirect'||response.status===401)throw Object.assign(Error('服务登录已失效，请重新登录后返回本页重试；本机待同步内容保留。'),{status:401});
      if(!response.headers.get('Content-Type')?.includes('application/json'))throw Object.assign(Error(response.ok?'登录已过期或服务未返回保存回执，请重新登录后重试。':'保存服务暂不可用（HTTP '+response.status+'），本机记录保留。'),{status:response.ok?401:response.status});
      let data;try{data=await response.json();}catch(e){throw Error('服务器未返回完整保存回执，本机记录保留，将按原请求重试。');}
      if(!response.ok)throw Object.assign(Error(data.error||'服务器保存失败'),{status:response.status,data});return data;
    }finally{clearTimeout(timeout);}
  }
  function create({key,initial,validate,onChange=()=>{},api=request,storage=localStorage,csrf='',uid='',timers=root}){
    let box,localOK=true,phase='loading',error='',remote=null,timer=null,maxTimer=null,busy=false,stopped=false,retry=1000,release;
    const path='api/coding/rounds/'+encodeURIComponent(initial.taskId)+'/'+encodeURIComponent(initial.roundId);
    const raw=storage.getItem(key);
    if(raw){box=JSON.parse(raw);if(box.owner!==uid||!box.document||!box.sync)throw Error('本机账号或同步记录无效，请先导出备份');validate(box.document);}
    else box={owner:uid,document:clone(initial),sync:{base:0,generation:0,acked:0,syncedSignature:null,inFlight:null,lastSavedAt:null}};
    const pending=()=>box.sync.generation>box.sync.acked||!!box.sync.inFlight;
    function localUpdatedAt(){
      let latest=null;
      for(const record of [...Object.values(box.document.records||{}),...Object.values(box.document.drafts||{}),...Object.values(box.document.applicability||{})]){
        if(Number.isFinite(Date.parse(record.updatedAt))&&(!latest||Date.parse(record.updatedAt)>Date.parse(latest)))latest=record.updatedAt;
      }
      return latest;
    }
    function notify(){onChange({phase,error,localOK,pending:pending(),localUpdatedAt:localUpdatedAt(),lastSavedAt:box.sync.lastSavedAt,serverVersion:box.sync.base});}
    function persist(){try{storage.setItem(key,JSON.stringify(box));localOK=true;return true;}catch(e){localOK=false;error='浏览器保存失败，请导出JSON';return false;}finally{notify();}}
    function cancel(){timers.clearTimeout(timer);timers.clearTimeout(maxTimer);timer=maxTimer=null;}
    function schedule(immediate=false){
      if(stopped||['conflict','auth','loading','readonly'].includes(phase)||!pending())return;
      timers.clearTimeout(timer);timer=timers.setTimeout(flush,immediate?0:1000);
      if(!maxTimer)maxTimer=timers.setTimeout(flush,5000);
    }
    function save(document,immediate=false){
      if(stopped||phase==='readonly')return false;
      const changed=signature(document)!==signature(box.document);
      if(immediate)box.sync.checkpoint=true;
      box.document=clone(document);if(changed)box.sync.generation++;
      const ok=persist();if(changed||pending())schedule(immediate);return ok;
    }
    async function refreshIdentity(){const session=await api('api/session');if(session.uid!==uid)throw Object.assign(Error('当前登录账号已变化，请回到原账号'),{status:401});csrf=session.csrf;return session;}
    async function flush(){
      cancel();if(busy||stopped||['loading','readonly','conflict','auth'].includes(phase)||!pending())return;
      busy=true;phase='syncing';notify();
      try{
        await refreshIdentity();
        if(!box.sync.inFlight)box.sync.inFlight={mutationId:crypto.randomUUID(),clientRevision:box.sync.generation,base:box.sync.base,checkpoint:!!box.sync.checkpoint,document:project(box.document)};
        const flight=clone(box.sync.inFlight);persist();
        const result=await api(path,{method:'PUT',headers:{'Content-Type':'application/json','X-Code-CSRF':csrf,'If-Match':'"'+flight.base+'"'},body:JSON.stringify(flight)});
        if(stopped)return;
        if(result.mutationId!==flight.mutationId||result.clientRevision!==flight.clientRevision||!Number.isSafeInteger(result.version))throw Error('服务器确认信息不匹配');
        box.sync.base=result.version;box.sync.acked=flight.clientRevision;box.sync.syncedSignature=signature(flight.document);box.sync.inFlight=null;box.sync.checkpoint=box.sync.generation>flight.clientRevision&&!!box.sync.checkpoint;box.sync.lastSavedAt=result.savedAt;
        phase='ready';error='';retry=1000;persist();
      }catch(e){
        if(stopped)return;
        error=e.message;
        if(e.status===412){phase='conflict';remote=e.data.current;persist();}
        else if(e.status===401||e.status===403){phase='auth';notify();}
        else if(e.status===400||e.status===413||e.status===422){box.sync.inFlight=null;phase='invalid';persist();}
        else{phase='offline';notify();timer=timers.setTimeout(flush,retry);retry=Math.min(retry*2,60000);}
      }finally{busy=false;if(phase==='ready'&&pending())schedule(true);}
    }
    async function reconcile(){
      phase='loading';notify();
      try{
        await refreshIdentity();const server=await api(path);if(stopped)return;
        if(server.document)validate(server.document);
        if(box.sync.inFlight){phase='ready';schedule(true);}
        else if(pending()){
          if(server.version!==box.sync.base){phase='conflict';remote=server;}
          else{phase='ready';schedule(true);}
        }else if(server.document){
          box.document={...clone(server.document),ui:box.document.ui||{},revision:box.document.revision||0};
          box.sync.base=server.version;box.sync.syncedSignature=signature(box.document);box.sync.lastSavedAt=server.savedAt;phase='ready';
        }else if(box.sync.base){phase='conflict';remote=server;}
        else{phase='ready';if(signature(box.document)!==box.sync.syncedSignature){box.sync.generation++;schedule(true);}}
        error='';persist();
      }catch(e){error=e.message;phase=e.status===401||e.status===403?'auth':'unavailable';notify();}
      return clone(box.document);
    }
    async function open(){
      if(!root.navigator?.locks){phase='readonly';error='此浏览器缺少安全多页编辑能力，请使用新版Chrome或Edge';notify();return clone(box.document);}
      const acquired=await new Promise(resolve=>root.navigator.locks.request(key,{ifAvailable:true},lock=>{
        if(!lock){resolve(false);return;}
        resolve(true);return new Promise(done=>{release=done;});
      }));
      if(!acquired){phase='readonly';error='同一轮已在另一标签页编辑，本页只读';notify();return clone(box.document);}
      return reconcile();
    }
    async function retryNow(){if(stopped||busy||['readonly','loading'].includes(phase))return;if(phase==='auth'||phase==='unavailable'){return await reconcile();}else if(phase!=='conflict'){phase='ready';await flush();}}
    function resolve(choice){
      if(phase!=='conflict'||!remote)return false;
      try{storage.setItem(key+'.conflict.'+Date.now(),JSON.stringify({local:box,server:remote}));}catch(e){error='冲突备份失败，请先导出两份JSON';notify();return false;}
      if(choice==='server'){const selected=remote.document||initial;validate(selected);box.document={...clone(selected),ui:box.document.ui||{},revision:box.document.revision||0};}
      box.sync.base=remote.version;box.sync.inFlight=null;
      if(choice==='server'){box.sync.acked=box.sync.generation;box.sync.syncedSignature=signature(box.document);}
      else{box.sync.generation++;box.sync.checkpoint=true;}
      phase='ready';remote=null;error='';const ok=persist();if(ok)schedule(true);return ok;
    }
    return {open,save,flush,retry:retryNow,resolve,read:()=>clone(box.document),remote:()=>clone(remote),metadata:()=>({serverVersion:box.sync.base,localUpdatedAt:localUpdatedAt(),lastSavedAt:box.sync.lastSavedAt,pending:pending(),storage:'browser-and-server'}),editable:()=>!stopped&&!['loading','readonly','unavailable'].includes(phase),stop:()=>{stopped=true;cancel();release?.();},history:()=>api(path+'?history=1')};
  }
  root.BC_CLOUD_SYNC={create,project,request,session:()=>request('api/session')};
})(typeof window!=='undefined'?window:globalThis);
