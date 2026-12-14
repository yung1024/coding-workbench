/* 预先整理的中性对应关系：只提供阅读入口，不表示充分或推荐代码。 */
window.BC_RELATIONS = {
  version: 'DEMO-01-MAP-v1',
  compatibleVersions: [],
  mode: 'prearranged-evidence-independent-judgment',
  note: '示例材料与观测点的固定对应；对应只用于定位，不代表证据充分或推荐某个代码。',
  variables: {
    V1: [{ evidenceId: 'DOC-01', relationLevel: 'fixed', locator: '标题与分段结构' }],
    V2: [{ evidenceId: 'DOC-01', relationLevel: 'fixed', locator: '版本与来源说明' }],
    V3: [{ evidenceId: 'DOC-02', relationLevel: 'fixed', locator: '操作步骤段落' }],
    V4: [{ evidenceId: 'DOC-02', relationLevel: 'fixed', locator: '反馈与帮助段落' }]
  },
  indicators: {},
  entryPoints: {},
  gaps: {},
  actualReferenceGaps: []
};
