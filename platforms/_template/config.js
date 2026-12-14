/* 空白平台模板：用 scripts/create-platform.mjs 填入标识并生成空数据文件。 */
window.BC_PLATFORM_CONFIG = {
  schemaVersion:1,id:'PLATFORM-ID',title:'平台名称',shortTitle:'平台简称',status:'materials-pending',configVersion:'PLATFORM-ID-CONFIG-v1',
  storage:{prefix:'bc.platform.PLATFORM-ID.v1.',format:'platform-blind-coding'},
  files:{},manualLinks:{html:'rules/handbook.html',original:'rules/handbook-source.txt'},pdfData:{},
  exports:{json:'平台观测点编码备份',xlsx:'平台观测点编码'},
  notes:['待接入中性材料、变量对应与固定原文位置；不包含已有编码答案。']
};
