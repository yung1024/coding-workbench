# 平台配置说明

本文件说明如何为通用编码工作台新增一个案例、配置材料与量规，并通过校验。所有示例均为模板自带的虚构演示内容。

## 1. 总体结构

- `platforms/catalog.js`：`window.BC_PLATFORM_CATALOG`，含 `defaultPlatform` 与 `entries`。模板默认只登记 `DEMO-01`。
- 每个平台一个目录：`platforms/<平台ID>/`，其中 `config.js` 声明身份、文件清单与存储前缀，其余 5 份数据文件描述材料与对应关系。
- `platforms/_template/config.js` 是空白模板；用 `scripts/create-platform.mjs` 生成待接入平台。

## 2. catalog 条目

```js
{ id: 'DEMO-01', title: '示例工作台', config: 'platforms/DEMO-01/config.js', status: 'ready' }
```

`id` 必须由字母开头，仅含字母、数字、下划线、点或连字符，长度不超过 80。`status` 为 `ready`（可编码）或 `materials-pending`（材料待接入）。

## 3. config.js 字段

| 字段 | 要求 |
|---|---|
| `schemaVersion` | 必须为 `1` |
| `id` / `title` / `shortTitle` | 与 catalog 一致；名称非空 |
| `status` | `ready` 或 `materials-pending` |
| `configVersion` | 非空字符串 |
| `storage.prefix` | 以点结尾的包内标识，如 `bc.platform.DEMO-01.v1.`；每个平台必须唯一 |
| `storage.format` | 备份格式标识，如 `platform-blind-coding` |
| `files` | `manual`、`labels`、`batch`、`relations`、`reading`、`display`、`webSources` 七个本地路径 |
| `manualLinks` | `html`（手册页面）与 `original`（纯文本对应物）；`ready` 时必填 |
| `exports` | `json`、`xlsx` 两个导出文件名 |
| `pdfData` / `launchers` | 可选；PDF 离线字节与包内启动入口 |

`ready` 状态的七个数据文件必须真实存在且通过 `validateBundle` 校验。

## 4. 数据文件（无编码结果）

### evidence.js — `BC_BATCH`
- `id`、`version`、`status`、`objectId`（等于平台 ID）、`objectTitle`、`taskId`、`materialRevision` 必填。
- `materialCount` 必须等于 `evidence.length`，`evidence` 非空。
- 每份材料 `evidence[]`：
  - `id` 唯一且符合 ID 规则；`title`、`scope` 为字符串，`dates` 为数组。
  - `assets[]` 至少一项（链接类补充材料除外），每项 `path` 为包内相对路径。
  - PDF 材料需额外的 `pageCount` 与 `config.pdfData` 中的离线字节脚本。
- **禁止**出现 `records`、`drafts`、`judgments`、`recommendedCodes`、`answers`。

### relations.js — `BC_RELATIONS`
- `version` 必填；`variables[变量ID]` 与 `indicators[指标ID]` 中的 `evidenceId` 必须存在于材料清单。
- `actualReferenceGaps` 列出没有固定首读的变量；对应只用于定位，不表示充分或推荐代码。

### reading-map.js — `BC_READING_MAP`
- `version` 必填，`relationVersion` 必须等于 `BC_RELATIONS.version`。
- `points` 必须覆盖量规中的**每一个**变量：有 `primary` 时给出 `{evidenceId, assetIndex}`（可带 `region`、`pdfPage`、`archiveAnchor`），否则标记 `unresolved: true`。
- `primary` 所指材料也必须出现在该点的 `targets` 中。

### display-map.js — `BC_DISPLAY_MAP`
- `version` 必填；`entries[材料ID].visible` 是非空、无重复的原件索引数组。
- `aliases` 用于把重复隐藏片段映射到可见片段；格式 `"原索引": "可见索引"`。

### web-sources.js — `BC_WEB_SOURCES`
- 可为空：`{ version: '...', entries: {} }`。
- 若有条目，URL 必须是无用户名/密码的 `https://` 地址。

## 5. 量规与手册

`data/manual.js`（`BC_MANUAL`）关键字段：

- `version`、`date`、`sha256`、`domains[]`、`indicators[]`、`variables[]`、`globalRules`、`aux`、`exclusions`、`boundaries`、`status`、`history`。
- `variables[].id` 唯一；`domain` / `indicator` 必须引用已定义的领域与指标；`options[]` 的 `value` 不重复。
- `type` 含 `多选` 时呈现复选框；否则为单选。`special: '0'` / `'X'` 会让该码与其他码互斥。
- `indicators[].notes[0]` 建议写成带「？」的问题，编码页会把它显示为题目。
- `aux` 至少提供 `ET`、`FA`、`UR` 三组，每项含 `value` 与 `definition`。

`data/manual-labels.js`（`BC_MANUAL_LABELS`）为每个变量 ID 提供短名称。

`rules/handbook.html` 顶部 `data-manual-version` 应与 `manual.js` 的 `version` 一致；每个变量一个 `id="variable-<变量ID>"` 锚点，并向上层窗口发送 `bc-manual-position` 消息（字段：`version`、`target`、`y`、`query`、`full`、`domain`），弹窗才能定位与生成“新标签页打开”链接。

## 6. 新增平台的操作

```sh
# 生成空白待接入平台（会在 catalog 登记为 materials-pending）
node scripts/create-platform.mjs --id MY-CASE --title "我的案例"

# 填写 platforms/MY-CASE/ 下的数据与材料后校验
node scripts/validate-platform.mjs

# 为本地 HTML 材料生成可标注副件与 SHA-256 指纹
node scripts/build-annotation-trial.mjs

# 生成单案例离线交付包（输出到仓库外）
node scripts/build-platform.mjs --platform MY-CASE --out /绝对路径/交付目录
```

`create-platform.mjs` 会按当前量规为每个变量生成 `unresolved: true` 的阅读点，不预填任何代码。把材料补齐、固定对应整理好之后，再把 `status` 改为 `ready`。

## 7. 存储与导出

- 存储前缀格式 `<prefix><编码者>.<轮次>.<任务ID>.<量规版本>`，每位编码员、每个轮次、每个平台、每个量规版本互不覆盖。
- 本机记录只保存在浏览器 LocalStorage；`备份导出` 生成 JSON，「本轮检查」可导出 XLSX（主表 + 说明两表）。
- `assets/runtime-config.js` 默认 `BC_SERVER.enabled = false`：纯静态模式不请求同步服务。若自行接入服务器，请在自有部署中替换该文件与材料服务端点。
- HTML 材料的片段标注依赖 `trial-viewers/` 中的无脚本副件；修改材料后须重新运行 `build-annotation-trial.mjs`，否则指纹不匹配。
