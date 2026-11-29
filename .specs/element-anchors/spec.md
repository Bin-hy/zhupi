# 元素级批注与类型增强 · Spec

> 状态：Phase 2 实现完成（Go 与手测待补）
> 关联 issue：`Bin-hy/zhupi#1`《扩展批注内容类型：代码块、图片/表格/图表、富正文与结构化批注》
> 前序：`.specs/annotation-content-types/`（Phase 1：代码块、kind、围栏代码）
> 范围：SDK + Go 服务端 + 管理后台 + 文档

## 背景

Phase 1 已支持文本与单代码块内的行区间批注、`kind` 与围栏代码。但 issue 中价值最高的一类场景仍缺失：

- 图片、`figure`、`table`、Mermaid、KaTeX 没有可选中文本，无法挂批注；
- 代码块只能选中行区间，不能「整块批注」；
- 类型目前只用于展示，不能着色高亮、筛选，审核后台也看不到类型；
- SDK 无法探测服务端是否支持新锚点类型，新旧组合缺少显式降级。

本 spec 在保持「自托管、单实例、轻量、无前端框架运行时」的前提下，补齐元素级锚点，并把 kind 从「能创建」推进到「能着色、能筛选、能审核」。

## 目标

- 点击图片/图注/表格/代码块/图表/公式即可创建批注；刷新、缩放、滚动后轮廓与 pin 位置正确。
- 元素锚点采用多信号（CSS 路径 + tag + fingerprint + src/alt + label），部分信号变化仍可恢复，彻底失配标记 orphan 并支持点击重锚。
- 元素锚点不填充 `anchor.quote.exact`，避免旧 SDK 误把 label 当正文高亮；`quoteExact` 列存人类可读 label，保证列表、搜索、审核兼容。
- `site-config` 暴露 `capabilities`，新 SDK 连旧服务端时自动关闭元素批注。
- kind 支持高亮着色、抽屉筛选、审核队列展示。
- 代码批注补「复制代码」、混合选区提示，并补 CRLF/Tab/重复片段等测试。

## 范围

### 本轮实现

- 元素锚点数据结构与服务端校验：`type=element` + `selector`。
- 元素选择、标记生成（CSS 路径、tag、fingerprint、src、alt、label、section）。
- 元素恢复：多信号打分；失败 orphan。
- Shadow DOM 覆盖层：元素轮廓 + 编号 pin；滚动/resize/rAF 重算；pin 点击聚焦。
- 点击元素创建批注；代码块整块批注。
- 元素批注的重锚定与深链接聚焦。
- `site-config.capabilities`：`anchorTypes`、`kinds`、`attachments`。
- kind 高亮着色、抽屉类型筛选、审核后台类型徽章。
- 代码批注「复制代码」、代码/正文混合选区提示、补充测试。

### 后续（不在本轮）

- `tags`、站点预设标签与标签筛选。
- 建议修订 `proposedText` 与 diff。
- 图片上传/附件表/配额。
- region 区域框选、表情回应、@ 提及与通知、多锚点、PDF/iframe。
- 站点级「启用哪些 kind / 是否开启元素批注」设置项（本轮 capabilities 固定返回全量）。

## 功能需求

### F1 元素选择与锚点生成

- 可批注元素：`img`、`figure`、`table`、`pre`、`.mermaid`、`.katex`，且必须位于 `selectRoot` 内。
- 选择优先级：点击目标向上找最近的上述元素；点击元素内的链接（`a`）不触发，避免抢走导航。
- 已有文本选区时不触发元素批注；点击 `mark.annot-mark` 仍走聚焦批注。
- 标签生成：
  - `figure`：`figcaption` 文本 → 内含 `img.alt` → 「图」；
  - `img`：`alt` → 文件名 → 「图片」；
  - `table`：`caption` → 首行文本 → 「表格」；
  - `pre`：代码语言 + 首行 → 「代码块」；
  - `.mermaid` / `.katex`：可见文本 → 「图表」/「公式」。
- 锚点：
  ```json
  {
    "type": "element",
    "selector": {
      "css": "article > figure:nth-of-type(2)",
      "tag": "figure",
      "fingerprint": "8f3c2a1d",
      "src": "https://…/diagram.png",
      "alt": "架构图",
      "label": "图 2 架构图"
    },
    "section": "二级标题"
  }
  ```
- CSS 路径相对 `selectRoot`，最多 8 层，优先使用唯一 `id`。

### F2 元素恢复与 orphan

- 候选池限定 `selectRoot` 内、同 tag 且非排除节点。
- 打分：CSS 命中 +3（同时校验 tag）、fingerprint +4、src +2、alt +2、label +1。
- 取最高分且 ≥3 的元素；无候选或最高分不足则 orphan。
- 元素被删除、标签与内容同时大改导致失配时进入 orphan，复用现有「重新定位」入口。

### F3 覆盖层

- Shadow DOM 内新增 `position: fixed; inset: 0; pointer-events: none` 的图层。
- 每个已恢复的元素批注绘制外框 + 编号 pin；pin 为可聚焦按钮，点击聚焦批注。
- 使用 `requestAnimationFrame` 节流；监听 window `scroll`（capture）与 `resize`，并在 `selectRoot` 上使用 `ResizeObserver`（可用时）。
- 不包裹、不移动、不修改宿主元素 DOM。
- 抽屉打开、主题切换、页面切换后仍正确；元素不可见（`display:none`）时不绘制。

### F4 重锚定与深链接

- 元素批注 orphan 后点击「重新定位」，提示「点击要批注的图片/表格/代码块/公式」，点击目标元素即提交新锚点。
- 深链接 `#zhupi-<id>`：元素批注滚动到目标元素并高亮 pin；文本批注保持现有 `<mark>` 行为。
- `j` / `k` 导航对元素批注同样生效。

### F5 能力探测与兼容

- `GET /api/v1/site-config` 增加：
  ```json
  {
    "capabilities": {
      "anchorTypes": ["text", "element"],
      "kinds": ["note", "question", "suggestion", "correction", "praise"],
      "attachments": false
    }
  }
  ```
- 新 SDK：
  - `capabilities` 缺失（旧服务端）→ 关闭元素点击识别，文本/代码行为不变；
  - `anchorTypes` 不含 `element` → 同上。
- 元素锚点不写 `quote`；旧 SDK 读到无 `quote` 的批注会标记 orphan，不会误高亮。
- 旧服务端收到元素锚点返回 `400 validation_error`，SDK 因能力探测不会发送。

### F6 kind 增强

- 高亮 `<mark>` 增加 `data-kind`，按类型着色（question/suggestion/correction/praise 各自颜色，note 用主题色）。
- 抽屉增加类型筛选下拉：全部 / 批注 / 疑问 / 建议 / 纠正 / 赞赏。
- `GET /api/v1/annotations` 增加可选 `kind` 参数；非法值返回 400；`all`/空表示不筛选。
- 审核后台批注列表与详情展示类型徽章；评论所属父批注摘要也带类型。

### F7 代码批注补齐

- 代码批注卡片上的复制按钮文案为「复制代码」，复制 `quoteExact`。
- 正文与代码混合、跨两个代码块的选区，提示「请分别批注代码和正文」，同一提示 2 秒内不重复。
- 补测试：CRLF、Tab、重复片段、单个代码块、块下标漂移、行号区间、末尾无换行。

## 非功能需求

- 元素恢复与覆盖层不得引入布局抖动；pin 仅使用 transform/尺寸更新。
- 所有新增样式仍封装在 Shadow DOM；宿主页面只额外获得 `<mark data-kind>` 样式。
- 点击元素不调用 `preventDefault`，不阻断宿主链接、表单或框架事件。
- 兼容 ES2020+；不新增运行时依赖。
- 元素 label 与 `quoteExact` 截断在 200 字以内，避免撑破列表与审核上下文。

## 非目标

- 不实现 tags、建议修订、附件上传、region 框选。
- 不默认拦截链接点击；链接内图片/表格本轮无法直接点选。
- 不做服务端站点级开关；capabilities 固定全量。
- 不修改数据库表结构：元素信息存 `anchor_json`，`quote_exact` 存 label。

## 验收标准

- AC1：点击图片/表格/代码块/图表/公式弹出批注工具条；发布后刷新仍显示轮廓与 pin。
- AC2：元素移动、内容小改后仍能恢复；删除元素后标记 orphan，可点击重锚。
- AC3：缩放、滚动、抽屉开关后 pin 与轮廓位置正确；不修改宿主 DOM。
- AC4：元素批注旧 SDK 不误高亮；新 SDK 连旧服务端不提供元素入口。
- AC5：kind 高亮颜色可区分；抽屉可按 kind 筛选；审核后台可见 kind。
- AC6：代码批注可一键复制代码；混合选区有提示；CRLF/Tab/末尾无换行测试通过。
- AC7：现有文本/代码批注、回复、解决、删除、搜索、审核无回归。

## 开放问题（本轮决策）

1. 元素批注默认开启还是显式模式？→ **默认点击识别，但不拦截链接、不阻止默认行为**；移动端同样依赖 click，不做长按模式。
2. 代码块整块批注？→ **支持**：点击代码块（无文本选区）创建元素批注；选中行区间创建文本锚点。
3. 元素 label 语言？→ 优先使用页面内容（alt/caption/首行）；无内容时用 SDK 当前 locale 的兜底词。
4. `blockHash`/`fingerprint` 算法？→ 继续 FNV-1a 32bit，与 Phase 1 一致，不引入异步 crypto。
