# 编码通用工作台

一套开箱即用的**编码通用工作台**：把「材料 → 阅读 → 标注 → 按规则选码 → 保存与导出」整条流程放到本地浏览器里完成。**不依赖任何服务器，不含任何真实课题数据。**

「编码」指按一套事先定义好的指标与代码，对材料做系统化观察和判断；「通用」指指标、材料、案例都可以替换，程序本身不绑定任何具体课题。模板自带一个可运行的示例案例 `DEMO-01`（2 份虚构示例材料、2 个领域、4 个变量，覆盖单选、多选、`0`/`X` 特殊码与判断理由）和一个空白模板 `platforms/_template/`。

---

## 功能介绍

### 1. 阅读与标注
- 支持本地 HTML、PDF、图片材料；阅读区和编码区并排，材料随观测点自动切换。
- HTML 正文可**划选文字**，PDF/图片可**拖框选区**；确认卡可填写备注、选择归属观测点与关联代码。
- 标注只记录来源片段、位置和本人备注，不自动变成最终编码结果。
- 阅读位置、缩放、语言/显示选择在切换观测点后自动恢复。

### 2. 编码与判断
- 按自定义量规（领域 → 指标 → 变量）组织观测点，目录可搜索、可按本人状态筛选。
- 支持**单选、多选**；`0`（结构性不适用）与 `X`（无法判断）为互斥特殊码，不会互相替代。
- 每个变量可填写判断理由、引用定位、适用范围与待核问题；均可留空。
- 「本轮检查」汇总未开始/草稿/待复核/已完成，并支持整指标 NA 待复核意见。

### 3. 本地保存与导出
- 记录按 `平台 + 编码者 + 轮次 + 量规版本` 隔离，自动存入浏览器 LocalStorage，刷新后恢复。
- **备份导出**生成完整 JSON（含标注、引用、固定阅读位置）；**导出 Excel 结果**生成主表与说明两表，便于核对整理。
- 换设备或清理浏览器前导出 JSON 即可迁移；Excel 用于阅读，完整恢复以 JSON 为准。

### 4. 定制与分发
- 改 `data/manual.js`、`data/manual-labels.js`、`rules/handbook.html` 即可换成自己的指标与规则。
- 复制 `platforms/DEMO-01/` 或用 `scripts/create-platform.mjs` 新建案例，登记到 `platforms/catalog.js`。
- `scripts/validate-platform.mjs` 校验配置一致性；`scripts/build-platform.mjs` 生成不含任何个人结果的单案例离线包，便于分发盲编任务。
- 全程纯静态：启动脚本用 `python3 -m http.server` 起本地服务，无后端、无同步服务、无网络报错。

---

## 1 分钟快速体验

### macOS
双击 `启动工作台.command`，浏览器会自动打开 <http://127.0.0.1:8768/>。关闭时回到终端按 `Ctrl + C`。

### Windows
双击 `启动工作台.bat`，浏览器会自动打开 <http://127.0.0.1:8768/>。关闭时回到命令行按 `Ctrl + C`。

### 任意平台（手动启动）
在本目录执行：

```sh
python3 -m http.server 8768 --bind 127.0.0.1
```

然后打开 <http://127.0.0.1:8768/>。

> 也可以直接双击 `index.html` 离线打开；本地静态服务只是为了让浏览器更稳定地读取材料与手册。

### 体验流程

1. 点右上角「编码者 / 轮次」，填一个编码者标识（如 `C01`）和轮次（如 `R01`），开始本轮。
2. 左侧目录选一个观测点（如 `V1`）。中间自动打开对应示例材料。
3. 在材料正文上**划选一段文字**（或图片上拖框），按确认卡保存标注；可填写备注与关联选项。
4. 右侧按手册定义选择代码（单选或多选），可填写判断理由；点「保存编码」或「保存并下一项」。
5. 顶部「备份导出」下载 JSON；「本轮检查 → 导出 Excel 结果」下载 XLSX。刷新或重开页面后，用同一编码者/轮次可恢复本机记录。

---

## 目录结构

```text
index.html                  入口页面
启动工作台.command/.bat      一键本地静态服务（Mac / Windows）
AGENTS.md                   维护规范
data/
  manual.js                 示例量规（BC_MANUAL）
  manual-labels.js          变量短名称（BC_MANUAL_LABELS）
rules/
  handbook.html             示例编码手册（弹窗 + 独立打开）
  handbook-source.txt       手册纯文本对应物
platforms/
  catalog.js                平台目录（默认 DEMO-01）
  DEMO-01/                  可运行示例案例（配置 + 5 份数据 + 2 份材料）
  _template/config.js       空白平台模板
assets/                     共用程序
scripts/                    校验、建平台、打包、生成标注副件
tests/                      单元与校验测试
trial-viewers/              由示例材料生成的无脚本标注阅读副件
```

---

## 改成自己的课题

只需修改 2–3 类文件，程序本身不用动。

### 第 1 步：替换量规与手册

- 编辑 `data/manual.js`：填写自己的 `domains`、`indicators`、`variables` 与 `globalRules` 等。变量 ID 自行命名（如 `Q1`），`type` 含 `多选` 才会显示为复选框；特殊码用 `special: '0'` / `special: 'X'`。
- 编辑 `data/manual-labels.js`：让每个变量 ID 都有短名称。
- 编辑 `rules/handbook.html`：页面顶部的 `data-manual-version` 要与 `manual.js` 的 `version` 一致；每个变量一个 `id="variable-<变量ID>"` 的锚点，供弹窗定位。

### 第 2 步：新增自己的案例目录

推荐复制示例后改名：

```sh
cp -R platforms/DEMO-01 platforms/MY-CASE
# 或用脚本生成空白待接入平台
node scripts/create-platform.mjs --id MY-CASE --title "我的案例"
```

然后编辑 `platforms/MY-CASE/` 下的文件：

| 文件 | 作用 |
|---|---|
| `config.js` | 平台身份、存储前缀、文件清单、导出文件名 |
| `evidence.js` | 材料清单（`BC_BATCH`），`materialCount` 必须等于 `evidence.length` |
| `relations.js` | 变量/指标与材料的对应关系（`BC_RELATIONS`） |
| `reading-map.js` | 每个变量的固定首读位置（`BC_READING_MAP`） |
| `display-map.js` | 重复隐藏映射（`BC_DISPLAY_MAP`） |
| `web-sources.js` | 在线来源登记（`BC_WEB_SOURCES`，可为空） |
| `materials/` | 本地材料文件（HTML/PDF/图片） |

最后在 `platforms/catalog.js` 登记新案例，并把 `defaultPlatform` 指向它。

### 第 3 步：校验并生成标注副件

```sh
node scripts/validate-platform.mjs                 # 校验全部已登记平台
node scripts/build-annotation-trial.mjs            # 为本地 HTML 材料生成可标注副件与指纹
```

> HTML 材料需是无脚本的静态正文；生成脚本会为它注入受控的标注脚本并写入 `assets/annotation-sources.js`。PDF 与图片无需此步骤即可框选标注。

详细说明见 [PLATFORM_CONFIG.md](PLATFORM_CONFIG.md)。

---

## 分发盲编与回收

1. **打包成 zip**：把整个模板目录压缩后发给编码员；或在自己机器上生成单案例离线包：
   ```sh
   node scripts/build-platform.mjs --platform DEMO-01 --out /绝对路径/交付目录
   ```
   交付包只包含案例材料与程序，**不含任何人的编码结果**。
2. **隔离存储**：每位编码员填写自己的「编码者 / 轮次」。本机记录按 `平台 + 编码者 + 轮次 + 量规版本` 隔离在同一浏览器里，互不覆盖。
3. **回收**：编码员用「备份导出」发回 JSON；协调者用「本轮检查 → 导入备份」逐份核对后另存。JSON 含记录、标注与引用；Excel 便于阅读核对，但**完整恢复必须用 JSON**。
4. **换设备前**：先导出 JSON，再迁移目录或清理浏览器。个人记录只存在浏览器 LocalStorage，Git 不会保存它们。

---

## 校验与测试

```sh
node scripts/validate-platform.mjs          # 配置一致性校验
node --test tests/*.test.mjs                # 全部 JS 测试
```

启动后在浏览器核对：页面无 404 与控制台报错；`DEMO-01` 四个变量均可切换；两份材料可阅读、可划选标注、可选码、自动保存、JSON/XLSX 导出正常。

---

## 给 Agent 的一键部署提示词

把下面整段复制给任意编码 Agent（CodeBuddy、Claude Code 等），它即可完成拉取、校验、启动和自检。该项目是纯静态本地工具，不需要数据库、后端或云服务。

```text
请一键拉取并部署「编码通用工作台」。

仓库地址：https://github.com/yung1024/coding-workbench.git
目标目录：请自选一个本地目录，例如 ~/Projects/coding-workbench（若已存在则更新，不存在则克隆）。

步骤：
1. 克隆或更新：目标目录不存在就 git clone <仓库地址> <目标目录>；已存在就进入目录执行 git pull。
2. 环境检查：确认本机有 Python 3 和 Node.js；运行 node scripts/validate-platform.mjs，应输出 DEMO-01 校验通过（2 份材料 / 4 个变量）。
3. 运行测试：node --test tests/*.test.mjs，确认全部通过。
4. 启动本地静态服务：python3 -m http.server 8768 --bind 127.0.0.1；若 8768 被占用，换一个空闲端口（如 18768）。
5. 自检：打开 http://127.0.0.1:<端口>/，确认页面标题为「编码通用工作台」、示例材料可加载、DEMO-01 的 V1–V4 可切换、浏览器无 404 和 JS 报错。
6. 汇报：告诉我最终访问地址、实际端口、校验与测试结果，并保持服务运行，工作目录留在 <目标目录>。

注意：不要修改任何配置、示例材料或量规；这是纯静态本地工作台，不需要数据库、后端、云端服务或额外依赖。
```

---

## 设计约定

- 默认纯静态本地运行：`assets/runtime-config.js` 中 `BC_SERVER.enabled = false`，材料加载不会请求任何同步服务。
- 材料配置只描述来源与导航，禁止包含 `records`、`drafts`、`judgments`、`recommendedCodes`、`answers` 等结果字段。
- 固定阅读入口只表示从哪里开始读，不表示证据充分，也不推荐任何代码；`0` 与 `X` 互斥，不用它们代替缺失材料。
- 模板中的机构、产品、版本和日期均为虚构演示内容。

程序版本见 `assets/app-version.js`；示例量规版本见 `data/manual.js`。
