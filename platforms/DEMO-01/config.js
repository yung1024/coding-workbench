/* 可运行的示例案例配置：纯本地静态模式，无任何私有后端依赖。 */
window.BC_PLATFORM_CONFIG = {
  schemaVersion: 1,
  id: 'DEMO-01',
  title: '示例工作台',
  shortTitle: '示例案例',
  status: 'ready',
  configVersion: 'DEMO-01-CONFIG-v1',
  storage: {
    prefix: 'bc.platform.DEMO-01.v1.',
    format: 'platform-blind-coding'
  },
  files: {
    manual: 'data/manual.js',
    labels: 'data/manual-labels.js',
    batch: 'platforms/DEMO-01/evidence.js',
    relations: 'platforms/DEMO-01/relations.js',
    reading: 'platforms/DEMO-01/reading-map.js',
    display: 'platforms/DEMO-01/display-map.js',
    webSources: 'platforms/DEMO-01/web-sources.js'
  },
  manualLinks: {
    html: 'rules/handbook.html',
    original: 'rules/handbook-source.txt'
  },
  pdfData: {},
  exports: {
    json: '示例编码备份',
    xlsx: '示例编码结果'
  },
  notes: [
    '本案例的两份材料为模板自带的虚构演示文本，仅用于练习阅读、标注与选码。',
    '记录只保存在当前浏览器，可通过“备份导出”生成 JSON 或在“本轮检查”导出 XLSX。'
  ]
};
