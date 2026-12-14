/* 示例材料清单：只描述来源与位置，不包含任何编码结果。 */
window.BC_BATCH = {
  id: 'DEMO-01-MATERIAL-v1',
  version: '1',
  status: 'review',
  objectId: 'DEMO-01',
  objectTitle: '示例工作台',
  taskId: 'DEMO-01-OBS-v1',
  materialRevision: 'DEMO-01-MATERIAL-v1',
  materialCount: 2,
  notice: '两份轻量本地示例材料，仅用于演示阅读、片段标注与选码流程。',
  evidence: [
    {
      id: 'DOC-01',
      displayId: 'DOC-01',
      title: '示例材料一：产品说明页',
      type: 'HTML',
      scope: '模板演示材料 · 虚构示例',
      dates: ['2026-12-14'],
      role: '演示原件',
      limit: '本材料为演示编写的虚构文本，不代表任何真实机构、产品或项目。',
      url: '',
      language: 'zh',
      assets: [
        { path: 'platforms/DEMO-01/materials/sample-doc-1.html', label: '正文' }
      ]
    },
    {
      id: 'DOC-02',
      displayId: 'DOC-02',
      title: '示例材料二：操作与帮助页',
      type: 'HTML',
      scope: '模板演示材料 · 虚构示例',
      dates: ['2026-12-14'],
      role: '演示原件',
      limit: '本材料为演示编写的虚构文本，不代表任何真实机构、产品或项目。',
      url: '',
      language: 'zh',
      assets: [
        { path: 'platforms/DEMO-01/materials/sample-doc-2.html', label: '正文' }
      ]
    }
  ]
};
