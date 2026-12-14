/* Platform-scoped persistence and backup identity, shared by the browser and checks. */
((root) => {
  'use strict';
  function create(config, batch, manual) {
    const s = config.storage;
    const keyFor = (coder, round, prefix = s.prefix, task = batch.taskId) => prefix + encodeURIComponent(coder) + '.' + encodeURIComponent(round) + '.' + task + '.' + manual.version;
    return {
      format:s.format, activeKey:s.prefix + 'active',
      keyFor:(coder, round) => keyFor(coder, round),
      legacyActiveKey:s.legacy ? s.legacy.prefix + 'active' : null,
      legacyKeyFor:(coder, round) => s.legacy ? keyFor(coder, round, s.legacy.prefix, batch.legacyBatchId) : null,
      matches:x => !!x && x.format === s.format && x.objectId === batch.objectId && x.taskId === batch.taskId && x.batchId === batch.id && x.manualVersion === manual.version && x.manualSHA256 === manual.sha256,
      matchesLegacy:x => !!s.legacy && !!x && x.format === s.legacy.format && x.objectId === batch.objectId && x.batchId === batch.legacyBatchId && x.manualVersion === manual.version && x.manualSHA256 === manual.sha256
    };
  }
  root.BC_RECORD_IDENTITY = {create};
})(typeof window !== 'undefined' ? window : globalThis);
