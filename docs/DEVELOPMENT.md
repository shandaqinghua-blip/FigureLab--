# FigureLab 墨衡 · 开发文档

| 项目 | 内容 |
| --- | --- |
| 项目名称 | FigureLab 墨衡 |
| 项目定位 | 可离线运行的轻量级科研矢量绘图与示意图工作台 |
| 代码仓库 | <https://github.com/shandaqinghua-blip/FigureLab--> |
| 技术形态 | 纯原生 HTML5 + CSS3 + ES JavaScript，零前端框架、零构建、零 npm 依赖 |
| 运行环境 | 现代桌面浏览器（离线功能）；Node.js 22+（本地服务、绘图 Agent、自动化测试） |
| 文档版本 | v1.0 |
| 更新日期 | 2026-12-06 |

---

## 1. 项目概述

### 1.1 背景

科研人员在实验报告、论文插图、组会汇报和学术海报中反复遇到同一类问题：绘图工具（Illustrator、Visio、Origin）价格高、体量大、学习曲线陡；在线工具依赖网络、数据外流风险高；而现有开源方案大多只覆盖"画图"或"画图表"中的一端，做一张完整的论文图版往往要在三四个软件之间来回搬运。

FigureLab 墨衡的目标是用一个**单机、离线、零依赖**的网页工作台，把"矢量绘图 + 数据图表 + 实验装置示意 + 论文多图排版 + 出版前检查"收进同一张画布。

### 1.2 目标用户

- 需要快速产出论文插图、实验示意与组会图版的研究生与本科生；
- 需要统一图表风格与物理尺寸（85 mm 单栏 / 180 mm 双栏）的课题组；
- 网络受限或数据不能外传的实验环境。

### 1.3 设计原则

1. **离线优先**：双击 `index.html` 即可使用全部绘图、模板、导出功能，不依赖任何服务器。
2. **零依赖**：不引入框架、不打包、不 `npm install`，任何人都能直接阅读和修改源码。
3. **数据不出本机**：CSV 原始数据、图片、文字内容默认只留在本地；仅在用户主动启用绘图 Agent 时才发送指令与几何摘要。
4. **可复现**：工程文件与导出件都可无损回读，避免"交稿后再也改不动"。
5. **出版导向**：一切尺寸以毫米为单位，字号、线宽按目标期刊要求换算后校验。

---

## 2. 需求分析

### 2.1 功能需求

| 编号 | 模块 | 需求描述 | 实现文件 |
| --- | --- | --- | --- |
| F1 | 基础矢量绘图 | 直线、箭头、矩形、椭圆、自由画笔、文本框；选择、移动、八向缩放、旋转、复制粘贴、删除、80 步撤销重做 | `engine.js` |
| F2 | 图层系统 | 新建、重命名、排序、显隐、锁定、删除，按名称/文本/类型搜索定位 | `engine.js`、`app.js` |
| F3 | 画布与工程管理 | 自定义画布尺寸与成图宽度、毫米标尺、双尺度网格、吸附参考线、本地草稿暂存、工程保存/打开 | `app.js`、`engine.js` |
| F4 | 科研模板库 | 3 大类 / 7 细分分类共 50 套模板，缩略图预览、按比例新建或插入 | `templates-*.js`、`template-library.js` |
| F5 | 数据图表 | CSV/TSV 解析，7 种绘制方式，自动刻度投影，轴标签与配色 | `science.js` |
| F6 | 重复观测统计 | 同 X 分组计算均值、样本标准差（n−1）、均值标准误，n=1 不伪造误差线 | `science.js` |
| F7 | 本地图片 | PNG/JPEG/WebP 导入、魔数签名校验、contain/cover 适配、内嵌进工程与 SVG | `local-image.js`、`app.js` |
| F8 | 终稿检查 | 按成图宽度换算物理字号/线宽，排查字号过小、线宽过细、越界、轴名缺失 | `science.js` |
| F9 | 灰度校样 | 快捷键 `G` 切换灰度预览，检查黑白印刷可读性 | `app.js` |
| F10 | 多格式导出 | 工程 JSON、三种 SVG 出口、150/300/600 DPI PNG（写入 pHYs） | `export-archive.js` |
| F11 | 对话辅助绘图 | 自然语言生成图元，预览确认后整批写入独立图层 | `agent-chat.js`、`agent-plan.js`、`agent-server.mjs` |
| F12 | 白日/黑夜主题 | 顶栏滑条切换，暗色下画板保持纸面原色，偏好本地记忆 | `app.js`、`style.css` |

### 2.2 非功能需求

| 类别 | 指标 |
| --- | --- |
| 离线可用 | 断网状态下除 Agent 对话外全部功能可用 |
| 依赖 | 前端 0 个第三方库；服务端只用 Node.js 内置模块 |
| 启动成本 | 打开页面 ≤ 1 s（本地文件），无需安装 |
| 数据规模 | 单图表 ≤ 10,000 行、≤ 8 个 Y 系列、CSV 文本 ≤ 200 万字符 |
| 文件规模 | 单张内嵌图片 ≤ 5 MiB、≤ 4,800 万像素；图版内嵌图片合计 ≤ 18 MiB；可回读 SVG ≤ 24 MiB |
| 兼容性 | Windows Edge / Chrome / Chromium 验证通过；核心逻辑不依赖 Chromium 私有 API |
| 安全性 | 严格 CSP、静态资源白名单、外部 SVG 只读结构化元数据 |

---

## 3. 系统架构

### 3.1 分层结构

```
┌──────────────────────────────────────────────────────────────┐
│ 界面层    index.html · style.css · extra.css ·               │
│          agent.css · template-library.css                    │
├──────────────────────────────────────────────────────────────┤
│ 控制层    app.js（菜单/快捷键/面板装配）                       │
│          dialogs.js（原生 dialog 封装）                       │
│          local-image.js（图片签名校验）                        │
├───────────────┬───────────────────┬──────────────────────────┤
│ 引擎层        │ 科研计算层         │ 模板层                    │
│ engine.js     │ science.js        │ template-library.js      │
│ Editor 类     │ 解析/统计/渲染     │ templates-charts.js      │
│               │                   │ templates-methods.js     │
│               │                   │ templates-layouts.js     │
├───────────────┴───────────────────┴──────────────────────────┤
│ 归档层    export-archive.js（SVG/PNG 出入口）                  │
├──────────────────────────────────────────────────────────────┤
│ Agent 层  agent-chat.js · agent-plan.js ·                     │
│          agent-server.mjs · agent-providers.mjs               │
└──────────────────────────────────────────────────────────────┘
```

### 3.2 加载顺序与依赖

`index.html` 底部按以下顺序同步加载（第 184–185 行），顺序即依赖关系：

```
science.js → demo.js → engine.js → export-archive.js → dialogs.js →
agent-plan.js → agent-chat.js → local-image.js →
templates-charts.js → templates-methods.js → templates-layouts.js →
template-library.js → app.js
```

关键约束：

- `engine.js` 渲染 `chart` 对象时调用 `window.Science`，因此 `science.js` 必须在前；
- `template-library.js` 读取 `window.FigureChartTemplates` 等三个全局表，必须排在三个 `templates-*.js` 之后；
- `app.js` 负责装配全部模块，放最后。

所有模块使用 IIFE + 显式全局导出，不使用 ES Module，目的是保证 `file://` 直接打开时不被 CORS 限制。

### 3.3 全局命名空间

| 全局对象 | 来源 | 用途 |
| --- | --- | --- |
| `window.Editor` | `engine.js` | 矢量编辑引擎类 |
| `window.Science` | `science.js` | CSV 解析、图表准备/渲染、终稿检查 |
| `window.FigureArchive` | `export-archive.js` | SVG/PNG 导出与回读 |
| `window.FigureDialogs` | `dialogs.js` | 弹窗构件库 |
| `window.FigureLocalImage` | `local-image.js` | 图片读取与校验 |
| `window.FigureTemplateLibrary` | `template-library.js` | 模板预览、新建、插入 |
| `window.FigureChartTemplates` / `FigureMethodTemplates` / `FigureLayoutTemplates` | `templates-*.js` | 模板配方注册表 |
| `globalThis.AgentPlan` | `agent-plan.js` | 图元计划校验器（Node 测试环境亦可加载） |

---

## 4. 模块设计

### 4.1 engine.js —— 矢量编辑引擎

**职责**：对象与图层的唯一事实来源，负责坐标变换、命中检测、绘制、渲染与 SVG 序列化。

**核心类**：`class Editor`

```js
const editor = new Editor(svgElement, (ed, reason) => { /* 变更回调 */ });
```

**主要接口**

| 方法 | 说明 |
| --- | --- |
| `load(raw)` / `setDocument(patch)` | 载入或修改工程文档 |
| `add(raw)` | 添加单个对象 |
| `showShapePreview(shapes)` / `previewShapes(shapes, w, h)` | 预览层绘制，不写入文档 |
| `addShapesInLayer(shapes, name)` | 批量写入新图层（模板插入、Agent 采用） |
| `update(patch)` / `remove()` | 修改或删除选中对象 |
| `copy()` / `paste()` / `duplicate()` | 剪贴板与副本 |
| `addLayer` / `updateLayer` / `moveLayer` / `removeLayer` / `setActiveLayer` | 图层管理 |
| `reorder(delta)` / `bringForward()` / `sendBackward()` | 对象层级 |
| `align(mode)` | 画板对齐 |
| `undo()` / `redo()` | 撤销重做（快照栈，上限 80） |
| `exportSVG({ metadata, pixelSize })` | 序列化为 SVG 字符串 |

**坐标约定**

- 文档单位为无量纲画布单位（u），原点在左上，Y 轴向下；
- 角度单位统一为角度制（degree），绕对象中心旋转；
- 物理尺寸由 `doc.widthMM / doc.width` 换算，即 1 u 对应的毫米数。

**对象类型白名单**：`rect`、`ellipse`、`line`、`arrow`、`path`、`text`、`chart`、`image`。载入工程时逐字段校验（数值范围、颜色格式、路径节点数 ≤ 50,000），非法字段直接拒绝并给出中文提示，避免恶意或损坏的工程文件进入渲染流程。

### 4.2 science.js —— 科研计算与图表渲染

**导出**：`window.Science = { parseCSV, validateChart, prepareChart, renderChart, preflight, defaultCSV }`

| 函数 | 说明 |
| --- | --- |
| `parseCSV(source)` | RFC 风格的 CSV/TSV 解析，支持引号包裹与 `""` 转义，自动识别 BOM 与分隔符 |
| `validateChart(spec)` | 校验数据规模、数值合法性，错误信息精确到行列 |
| `prepareChart(spec)` | 计算数值范围、刻度、分组统计量 |
| `renderChart(spec, ...)` | 生成原生 SVG 图元（轴、网格、曲线、误差线、图例） |
| `preflight(doc, opts)` | 终稿检查，返回可定位的问题列表 |

**绘制方式**（`plotModes`）：`line`、`points`、`bars`、`stack`、`area`、`sd`、`sem`。

### 4.3 export-archive.js —— 归档与导出边界

**导出**：`window.FigureArchive = { visibleCharts, svgBlob, readProjectSVG, readChartsSVG, rasterDimensions, pngBlob }`

三种 SVG 出口用同一套渲染结果，只在是否附加 `<metadata>` 上不同：

| 出口 | metadata id | 内容 |
| --- | --- | --- |
| 仅导出图形 | 无 | 纯可见矢量内容 + 毫米尺寸 |
| 附带图表源数据 | `figurelab-source-data` | 可见图表的 `name/csv/xLabel/yLabel/colors/sourceName/plotMode` 白名单字段 |
| 附带完整工程 | `figurelab-project` | 完整 document（图层、对象、内嵌图片） |

回读时只接受根节点直属的 `<metadata>` 纯文本，拒绝 DTD 声明，外部 SVG 中的图形与脚本不会被加载。

### 4.4 template-library.js + templates-*.js —— 50 套模板

- `templates-charts.js`、`templates-methods.js`、`templates-layouts.js` 分别导出图表类、装置/流程类、排版/信息图类模板配方；
- 每套模板是一个函数 `build()`，返回对象数组，不使用图片资源，全部由原生图元构成；
- `template-library.js` 提供 `create()`（缩略图预览）、`project()`（打开为新图版）、`insert()`（插入当前画布，等比缩放至画布的 86% 并居中，仅缩放几何量，字号、线宽按比例同步）。

### 4.5 app.js —— 应用装配与控制

承担菜单、快捷键、属性面板、图层面板、标尺、草稿暂存、主题切换等全部 UI 逻辑，是唯一持有 `Editor` 实例的模块。

- 草稿键：`figurelab.local-project.v1`；主题键：`figurelab.theme.v1`；
- 草稿写入 LocalStorage，异常被捕获，损坏的草稿不会阻止打开示例；
- 属性面板以 `setInput` 统一回填，避免编辑态被渲染刷新打断。

### 4.6 agent-* —— 对话辅助绘图

| 文件 | 职责 |
| --- | --- |
| `agent-chat.js` | 对话框 UI、多轮历史、预览与采纳/舍弃 |
| `agent-plan.js` | 图元计划校验：白名单字段、≤ 80 个对象、颜色仅 `#RGB`/`#RRGGBB`/`none` |
| `agent-server.mjs` | 本地 HTTP 服务、静态白名单、请求校验、CSP 响应头 |
| `agent-providers.mjs` | 模型适配：本地 Codex CLI 子进程、OpenAI Responses / Chat Completions 兼容接口 |

**安全边界**：模型只输出结构化 `operations`，不直接操作 DOM；所有图元都经过校验器与 `Editor` 二次复核后才落盘。

---

## 5. 数据结构

### 5.1 工程文档

```json
{
  "version": 1,
  "width": 960,
  "height": 620,
  "widthMM": 180,
  "minFontPt": 6,
  "minLinePt": 0.25,
  "layers": [
    { "id": "layer-1", "name": "图层 1", "visible": true, "locked": false }
  ],
  "objects": []
}
```

### 5.2 对象通用字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 唯一标识，形如 `f-<uuid>` |
| `type` | string | `rect` / `ellipse` / `line` / `arrow` / `path` / `text` / `chart` / `image` |
| `x` `y` `w` `h` | number | 边界框（u） |
| `rotation` | number | 角度制 |
| `fill` `stroke` | string | 纯色、`none` 或 CSS 颜色函数 |
| `strokeWidth` | number | 线宽（u） |
| `opacity` | number | 0–1 |
| `dash` | boolean \| number[] | 虚线样式 |
| `layer` | string | 所属图层 id |
| `name` | string | 对象名称，用于图层搜索 |

专有字段：

- `path`：`points: [[x, y], …]`（相对边界框左上角）、`closed: boolean`；
- `text`：`text`、`fontSize`、`fontFamily`、`fontWeight`、`align`；
- `chart`：`csv`、`plotMode`、`xLabel`、`yLabel`、`colors`、`sourceName`；
- `image`：`dataUrl`（`data:image/(png|jpeg|webp);base64,…`）、`fit: contain|cover`。

### 5.3 单位与换算

| 场景 | 公式 |
| --- | --- |
| 画布单位 → 毫米 | `mm = 1 * widthMM / width` |
| 画布单位 → 印刷点 | `pt = widthMM * 72 / 25.4 / width` |
| PNG 像素 → 物理密度 | `pixelsPerMeter = dpi / 0.0254`，写入 `pHYs` |

---

## 6. 核心算法

### 6.1 CSV / TSV 解析

手写状态机，逐字符扫描，处理引号包裹、`""` 转义、CRLF、BOM，不执行任何公式或脚本。首行作为列名，第一列为数值 X，其余最多 8 列为 Y 系列。

### 6.2 分组统计

同一 X 值归为一组，使用补偿求和（Kahan 风格）计算均值，再求偏差平方和：

```
mean = compensatedSum(x_i) / n
SD   = sqrt( compensatedSum((x_i - mean)^2) / (n - 1) )
SEM  = SD / sqrt(n)
```

`n = 1` 的组只绘制观测点，不绘制误差线，避免伪造精度。

### 6.3 刻度投影

先由数据范围求"漂亮步长"，再向下/向上取整生成首位刻度，保证刻度值落在整数倍步长上，最后映射到绘图区坐标。

### 6.4 变换与命中检测

对象以"边界框 + 旋转角"描述。命中检测把指针坐标逆旋转回对象局部坐标系，再与矩形/椭圆/线段做几何判断；八向手柄在屏幕空间按固定像素尺寸绘制，保证任意缩放下手柄大小一致。

### 6.5 动态吸附

收集画布边缘、中线与其他对象的边界，在阈值内产生吸附位移，并渲染参考线；按住 `Alt` 临时关闭。

### 6.6 终稿检查

```
pt = widthMM * 72 / 25.4 / width
```

逐一换算每个文本对象的字号与每条描边的线宽，低于阈值（默认 6 pt / 0.25 pt）即列入问题清单；同时对旋转后的包围盒做越界判断，并检查图表是否填写坐标轴名称。

### 6.7 PNG 物理密度写入

`canvas.toBlob` 产出 PNG 后，按 PNG 规范在 `IDAT` 前插入 `pHYs` 块（4 字节目标单位 + 4 字节 X 密度 + 4 字节 Y 密度 + 1 字节单位），并重新计算 CRC32（多项式 `0xEDB88320`，大端写入），使 150/300/600 DPI 在 Word、LaTeX、InDesign 中按真实物理尺寸排版。

---

## 7. 接口设计

### 7.1 本地服务路由

| 方法与路径 | 说明 |
| --- | --- |
| `GET /` | 返回 `index.html` |
| `GET /<file>` | 仅返回 `publicFiles` 白名单内的静态资源 |
| `GET /api/agent/status` | 查询当前模型提供方是否可用 |
| `POST /api/agent` | 提交绘图指令，返回结构化图元计划 |

服务只监听 `127.0.0.1`，端口默认 4284，可用环境变量 `FIGURELAB_PORT` 覆盖。响应头附带：

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:; connect-src 'self';
object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'
```

### 7.2 请求与响应

请求体（`application/json`，≤ 128 KiB）：

```json
{
  "message": "画一个双池光学测量示意图",
  "history": [{ "role": "user", "content": "…" }, { "role": "assistant", "content": "…" }],
  "context": { "width": 960, "height": 620, "objects": [] }
}
```

约束：`message` 1–4000 字符；`history` ≤ 8 轮且单条 ≤ 6000 字符；`objects`（几何摘要）≤ 50 项。

响应：`{ reply, operations }`，`operations` 为 ≤ 80 个图元，字段受 `planSchema` 严格约束（可选属性用 `null` 占位，以适配 Responses API 的严格模式）。

### 7.3 错误码

| 状态码 | 场景 |
| --- | --- |
| 400 | JSON 解析失败 / 字段缺失 / 超出长度 |
| 405 | 静态资源收到非 GET/HEAD 请求 |
| 413 | 请求体超过 128 KiB |
| 415 | `Content-Type` 不是 JSON |
| 500 | 模型提供方异常或返回结构非法 |

---

## 8. 安全与隐私

| 风险 | 处置 |
| --- | --- |
| 任意文件读取 | 静态资源白名单 `publicFiles`，路径拼接后只允许命中集合 |
| XSS | 全站 CSP `script-src 'self'`，无内联脚本；文本一律 `textContent` 写入 |
| XXE / 恶意 SVG | 回读时拒绝含 `<!DOCTYPE>` 的文档，只解析根节点直属 `<metadata>` 的纯文本 |
| 恶意工程文件 | 载入时逐字段类型与范围校验，颜色、路径节点数、数值上限均有限制 |
| 伪装图片 | 读取真实二进制头（PNG `89 50 4E 47`、JPEG `FF D8 FF`、WebP `RIFF…WEBP`），与 MIME、扩展名交叉校验 |
| 请求滥用 | 请求体 ≤ 128 KiB，历史 ≤ 8 轮，图元 ≤ 80 个，画布摘要 ≤ 50 项 |
| 数据外泄 | 默认零网络请求；Agent 仅在用户主动开启且显式发送时，才传输指令、最近几轮对话与几何摘要，不含 CSV 与文字内容 |

---

## 9. 测试方案

### 9.1 单元测试（`node:test`）

| 文件 | 覆盖内容 |
| --- | --- |
| `tests/science.test.cjs` | CSV/TSV 解析边界、7 种绘制方式、SD/SEM 数值、n=1 处理、刻度与终稿检查 |
| `tests/agent-plan.test.cjs` | 图元白名单、颜色格式、对象数量上限、非法输入拒绝 |
| `tests/agent-bridge.test.mjs` | 服务路由、请求校验、CSP 头、错误码 |
| `tests/export-archive.mjs` | 三种 SVG 出口的回读一致性、元数据损坏处理、PNG 尺寸计算 |

### 9.2 端到端测试（真实浏览器）

`tests/browser-smoke.mjs` 通过 Chromium DevTools Protocol（原生 `WebSocket`，无第三方驱动）启动真实 Edge/Chrome，覆盖：

- 页面加载与示例渲染；
- 模板画廊筛选、搜索、打开与插入；
- CSV 替换后图表重绘；
- 本地图片导入、内嵌、导出、再回读；
- PNG 导出后的像素与 `pHYs` 校验。

### 9.3 运行方式

```powershell
node --test tests/science.test.cjs tests/agent-plan.test.cjs tests/agent-bridge.test.mjs
node tests/browser-smoke.mjs
```

---

## 10. 部署与运行

| 方式 | 步骤 | 适用场景 |
| --- | --- | --- |
| Windows 一键启动 | 双击 `start.bat`，默认打开 `http://127.0.0.1:4284/` | 日常使用，需要 Agent 与端到端测试 |
| 直接打开 | 双击 `index.html` | 纯离线绘图、模板、导出 |
| 静态服务 | `python -m http.server 8000 --bind 127.0.0.1` | 无 Node 环境但需要 HTTP 协议 |

`start.bat` 会先校验 `node` 版本 ≥ 22，再执行 `node agent-server.mjs --open`；脚本使用 `pushd "%~dp0"` 以保证从任意目录启动都能定位项目根目录。

---

## 11. 开发规范

1. **零构建**：新增模块必须是 IIFE，显式挂到 `globalThis`，不引入 import/export（Node 专用文件除外，使用 `.mjs`）。
2. **单一事实来源**：任何几何状态只存在于 `Editor.doc`，UI 只读取与回填，不另存副本。
3. **错误信息面向用户**：所有 `throw` 使用中文、可执行的提示，禁止抛裸英文异常。
4. **数值校验前置**：外部输入（工程文件、CSV、Agent 计划）必须先校验再进入渲染。
5. **提交信息**：`type: subject`，type 取 `feat` / `fix` / `docs` / `test` / `refactor` / `style`；一次提交只做一件事。
6. **分支策略**：`main` 保护，功能分支 `feat/<name>`，合并前跑完第 9 节全部测试。

---

## 12. 已知限制与后续规划

### 12.1 已知限制

- SVG 文字依赖打开端可用字体，跨平台可能出现替换，投稿前需复核；
- 图表只支持"数值 X + 数值 Y"，不支持分类轴、对数轴与双 Y 轴；
- 无协同编辑与云端同步，工程通过文件传递；
- 草稿只写入 LocalStorage，清除浏览器数据会丢失未保存的工程；
- 绘图 Agent 的质量取决于所接入的模型，离线时仅能预览内置示例。

### 12.2 后续规划

| 优先级 | 方向 |
| --- | --- |
| P0 | 导出 PDF 与 TIFF，覆盖更多期刊投稿格式 |
| P0 | 对数轴、分类轴、双 Y 轴 |
| P1 | 模板自定义保存与团队模板共享 |
| P1 | 多画板（multi-artboard）与跨画板对齐 |
| P2 | 基于 CRDT 的本地协同编辑 |
| P2 | LaTeX 数学公式文本对象 |

---

## 13. 项目团队与分工

团队成员按贡献度排名如下，职责划分与代码模块一一对应。

| 排名 | 姓名 | 主要职责 |
| :---: | --- | --- |
| 1 | 唐家鑫 | 项目负责人。统筹需求分析、版本节奏与提交材料，负责整体架构设计、矢量编辑引擎（`engine.js`）、应用装配与交互控制（`app.js`、`dialogs.js`），主导系统集成联调与终稿验收。 |
| 2 | 鹿顺元 | 负责科研计算层（`science.js`）：CSV/TSV 解析、重复观测的均值/SD/SEM 统计、7 种数据图表渲染、自动刻度投影与终稿检查；承担技术文档撰写与数据口径核对。 |
| 3 | 余屹航 | 负责 50 套科研模板库（`templates-charts.js`、`templates-methods.js`、`templates-layouts.js`、`template-library.js`）与视觉体系（`style.css`、`extra.css`、`agent.css`），含白日/黑夜双主题与模板画廊交互。 |
| 4 | 郭子杰 | 负责本地服务与对话绘图（`agent-server.mjs`、`agent-providers.mjs`、`agent-chat.js`、`agent-plan.js`）、归档导出（`export-archive.js`、`local-image.js`），以及单元测试与浏览器端到端测试。 |

> 说明：模块间通过 `Editor` 文档模型与显式全局命名空间协作，任一共用接口变更需由对应模块负责人与项目负责人共同确认。
