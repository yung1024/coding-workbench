/* 以北京时间展示，不改变记录中的 UTC 原始时间戳。 */
((root)=>{
  'use strict';
  function beijing(value){
    if(!value)return '';
    const time=Date.parse(value);
    return Number.isFinite(time)?new Date(time+8*3600000).toISOString().slice(0,19).replace('T',' '):'';
  }
  root.BC_TIME={beijing,filename:value=>beijing(value).replace(/[-:]/g,'').replace(' ','_')};
})(typeof window!=='undefined'?window:globalThis);
