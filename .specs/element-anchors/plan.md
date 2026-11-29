# 元素级批注与类型增强 · Plan

> 状态：实现完成（Go 与手测待补）
> 输入：`.specs/element-anchors/spec.md`
> 原则：沿用 Phase 1 的模块边界；元素锚点不改变数据库结构；旧客户端安全降级。

## 1. 架构概览

```text
SDK
 index.ts
  ├─ selection（文本/代码，Phase 1）
  ├─ element picker（点击元素）── anchor.ts: describeElement / resolveElement
  ├─ rehighlight
  │    ├─ highlightAnnotations（文本/代码 mark）
  │    └─ resolveElementAnnotations（元素 → Map<id, Element>）
  └─ UI
       ├─ ElementOverlay（轮廓 + pin）
       ├─ Toolbar（文本/元素共用）
       └─ Drawer（kind 筛选、复制代码、label）

Go
 domain.Anchor{ Type, Quote?, Selector?, Code? }
 service.validateAnchor（按 type 分支）
 store: anchor_json 原样存取，quote_exact = 文本 exact 或元素 label
 httpapi: site-config capabilities、annotations list ?kind=
```

## 2. 数据结构

### Go

```go
type ElementSelector struct {
    CSS         string `json:"css,omitempty"`
    Tag         string `json:"tag,omitempty"`
    Fingerprint string `json:"fingerprint,omitempty"`
    Src         string `json:"src,omitempty"`
    Alt         string `json:"alt,omitempty"`
    Label       string `json:"label,omitempty"`
}

type Anchor struct {
    Type     string           `json:"type,omitempty"`
    Quote    *QuoteSelector   `json:"quote,omitempty"`
    Position *TextPosition    `json:"position,omitempty"`
    Section  string           `json:"section,omitempty"`
    Code     *CodeContext     `json:"code,omitempty"`
    Selector *ElementSelector `json:"selector,omitempty"`
}
```

`Quote` 改为指针，元素锚点不输出 `quote`。所有 `anchor.Quote.Type` 访问需判空。

### TypeScript

```ts
export type TextAnchor = {
  type?: 'text'
  quote: QuoteSelector
  position?: { start: number; end: number }
  section?: string
  code?: CodeContext
}

export type ElementSelector = {
  css: string
  tag: string
  fingerprint: string
  src?: string
  alt?: string
  label: string
}

export type ElementAnchor = {
  type: 'element'
  selector: ElementSelector
  section?: string
}

export type Anchor = TextAnchor | ElementAnchor
```

所有读取 `anchor.quote` 的位置先判断 `anchor.type === 'element'` 或 `'selector' in anchor`。

### capabilities

```ts
export type Capabilities = {
  anchorTypes?: Array<'text' | 'element'>
  kinds?: AnnotationKind[]
  attachments?: boolean
}
```

## 3. 模块设计

### 3.1 anchor.ts

- `ELEMENT_SELECTOR = 'img, figure, table, pre, .mermaid, .katex'`
- `isElementAnchor(anchor)` 类型守卫。
- `elementFromTarget(target, scope): HTMLElement | null`
  - `closest(ELEMENT_SELECTOR)`，限制在 scope 内；
  - 排除 `a`、`.zhupi-host`、`script/style`；
  - 排除 `figure` 内的 `pre`？不排除：点击内层 pre 优先批注代码块，符合直觉。
- `describeElement(el, scope): ElementAnchor`
  - `label`：`elementLabel(el)`；
  - `fingerprint`：FNV-1a(`tag\nsrc\nalt\nlabel\nnormalizedText`);
  - `css`：`cssPath(el, scope)`；
  - `section`：复用 `findSection`（改为接受 Element）。
- `elementLabel(el)`：按 tag 取 caption/alt/首行/可见文本；纯内容，不含 locale 兜底。
- `resolveElement(scope, selector)`：按 spec F2 打分。
- `resolveElementAnnotations(scope, list, onOrphan): Map<number, HTMLElement>`。
- `highlightAnnotations`：遇到元素锚点直接跳过（不 orphan）。
- `sortByDocumentOrder(scope, list, elementTargets)`：文本按 mark 顺序，元素按 DOM 顺序，orphan 最后。

### 3.2 ElementOverlay

新文件 `sdk/src/ui/overlay.ts`：

```ts
class ElementOverlay {
  readonly el: HTMLDivElement
  constructor(root: ShadowRoot)
  sync(annotations: Annotation[], targets: Map<number, HTMLElement>, activeId: number | null): void
  focus(id: number): HTMLElement | null
  destroy(): void
}
```

- 每个目标一个 `.annot-element-box` + `.annot-element-pin[data-action="focus"][data-id]`。
- 位置：`getBoundingClientRect()` + `translate3d`；尺寸用 width/height。
- `requestAnimationFrame` 合并 scroll/resize/ResizeObserver 回调。
- 元素不可见（width/height 为 0 或 `getClientRects().length === 0`）时隐藏该项。

### 3.3 index.ts

- 新字段：`savedElement: HTMLElement | null`、`elementTargets: Map<number, HTMLElement>`、`supportsElements`。
- `start()`：读取 `config.capabilities`，设置 `supportsElements`。
- `rehighlight()`：分别调用文本/元素恢复，合并 orphan；把 targets 交给 UI。
- `captureSelection()`：选区优先；清空 `savedElement`。
- `onDocumentClick()`：
  1. UI 内点击忽略；
  2. `mark.annot-mark` → focus；
  3. 重锚定模式 → 元素目标直接提交；
  4. 有非空文本选区 → 忽略；
  5. `supportsElements` 且命中元素 → 保存 `savedElement`，展示工具条。
- `onAnnotate()`：`savedRange` 或 `savedElement` 任一存在即可打开 composer。
- `submitAnnotation()`：优先元素锚点，其次文本。
- `focus(id)`：文本用 `<mark>`；元素用 overlay 的 pin/目标元素。
- `applyRelocationAnchor(anchor)`：抽出自 `applyRelocation`，文本与元素共用。

### 3.4 UI

- `Toolbar.show(..., label?)`：元素模式显示「批注此图 / 此表 / 此代码块 / 此元素」。
- `AnnotationUI`：
  - 新增 `setElementTargets(map)`；
  - `setState()` 时同步 overlay；
  - `focusAnnotation(id)`：文本 mark 或 overlay；
  - `contains()` 已覆盖 shadow root 内的 pin；
  - `updateLabels()` 同步筛选文案。
- `Drawer`：
  - 顶部工具行增加 kind 下拉；
  - 代码批注复制按钮用 `copyCode`；
  - 元素批注引用区显示 label（`quoteExact`）与 tag/图标提示（可选）。

### 3.5 服务端

- `domain/entities.go`：`Quote` 指针 + `ElementSelector`。
- `service/annotation.go`：
  - `normalizeAnchorType` 接受 `element`；
  - `validateAnchor` 分支；
  - Create/Update 的 `quoteExact`/`section` 取值兼容指针。
- `httpapi/site_handlers.go`：capabilities。
- `httpapi/annotation_handlers.go` + `service.ListInput` + `store.AnnotationQuery`：`kind` 筛选。
- 审核队列无需改 SQL：`domain.Annotation` 已带 kind 与 anchor。
- `admin/src/api/types.ts` + `ModerationView.vue`：kind 徽章。

### 3.6 文档

- `website/.../api/annotations.md`：元素锚点示例、`kind` 查询参数、capabilities。
- `website/.../getting-started/concepts.md`：anchor 联合类型与元素 selector。
- `website/.../playground.md`：元素批注体验说明。
- `sdk/README.md`：元素批注、capabilities、kind 筛选。

## 4. 文件组织

| 文件 | 改动 |
|---|---|
| `sdk/src/events.ts` | 锚点联合类型、ElementSelector、Capabilities |
| `sdk/src/anchor.ts` | 元素描述/恢复、排序、文本高亮跳过元素 |
| `sdk/src/index.ts` | 元素点击、能力探测、overlay 同步、重锚、深链接 |
| `sdk/src/client.ts` | list `kind` 参数、SiteConfig capabilities |
| `sdk/src/state.ts` | `kindFilter` |
| `sdk/src/ui/overlay.ts` | 新增 |
| `sdk/src/ui/ui.ts` | overlay 接入、kind 筛选、元素工具条 |
| `sdk/src/ui/drawer.ts` | kind 下拉、复制代码、元素 label |
| `sdk/src/ui/toolbar.ts` | 元素按钮文案 |
| `sdk/src/ui/styles.css` | overlay、kind 着色、筛选行 |
| `sdk/src/i18n.ts` | 元素/筛选用文案 |
| `sdk/src/anchor.test.ts` | 元素描述/恢复/orphan |
| `sdk/src/ui/overlay.test.ts` | 新增：pin/坐标/点击 |
| `internal/domain/entities.go` | `Quote *`、ElementSelector |
| `internal/service/annotation.go` | 元素校验、kind 筛选 |
| `internal/store/interfaces.go` | AnnotationQuery.Kind |
| `internal/store/annotation_repo.go` | kind 条件 |
| `internal/httpapi/site_handlers.go` | capabilities |
| `internal/httpapi/annotation_handlers.go` | kind 查询参数 |
| `internal/httpapi/server_test.go` | 元素锚点与 kind 筛选 |
| `admin/src/api/types.ts`、`ModerationView.vue` | kind 徽章 |
| 文档四件套 | 见 3.6 |

## 5. 关键流程

### 创建元素批注

1. 用户点击 `<figure>`；SDK 确认无文本选区、目标不在链接内、capabilities 支持 element。
2. `describeElement` 生成 selector 与 section；label 写入 `selectedQuote` 供 composer 展示。
3. 发布时 POST `anchor.type=element`。
4. 服务端校验 selector，`quote_exact = label`，`anchor_json` 原样保存。
5. 列表返回后 `resolveElementAnnotations` 恢复，overlay 绘制。

### 恢复与 orphan

1. 候选池 = scope 内同 tag 元素。
2. CSS 命中且 tag 相同 +3；fingerprint +4；src/alt +2；label +1。
3. 最高分 <3 或没有候选 → orphan。
4. orphan 卡片展示「重新定位」；点击后进入元素重锚模式。

### kind 筛选

1. 抽屉下拉选择 kind → `state.kindFilter`。
2. `listAnnotations` 带 `&kind=`；服务端校验后作为 SQL 条件。
3. 计数仍为全局 `counts`（all/mine/resolved/pending），避免改变计数语义。

## 6. 技术决策

| 决策点 | 选择 | 理由 |
|---|---|---|
| 元素信息存储 | `anchor_json` | 无需迁移；服务端只做结构校验 |
| 元素 label | 写入 `quote_exact` | 列表/搜索/审核零改动；旧 SDK 不误高亮 |
| 引用指针化 | `Anchor.Quote *QuoteSelector` | 元素锚点不输出 `quote`，语义清晰 |
| 恢复信号 | 打分制，CSS + fingerprint 为主 | 单一 CSS 路径失败时仍可恢复 |
| 元素点击 | 默认识别、不拦截 | 无 preventDefault；链接内跳过 |
| 覆盖层 | Shadow DOM fixed 图层 | 不污染宿主，复用 host 的 z-index |
| 位置更新 | rAF + scroll capture + resize + ResizeObserver | 控制频率，覆盖常见变化 |
| kind 筛选 | 服务端 SQL 条件 | 与分页、搜索、filter 语义一致 |
| 能力探测 | `site-config.capabilities` | 新旧服务端显式降级 |

## 7. 风险与对策

1. **CSS 路径随布局变化**：fingerprint/src/alt 兜底，失配转 orphan + 手动重锚。
2. **点击与正文选择冲突**：有非空选区时不触发元素；点击 mark 优先聚焦。
3. **覆盖层性能**：只处理当前页已加载元素批注；rAF 合并；不可见元素跳过。
4. **多处 `anchor.quote` 解引用**：Go 指针化后逐处判空；TS 用联合类型 + 类型守卫。
5. **旧 SDK 误高亮**：元素锚点不写 `quote`，旧 SDK 会 orphan 而不是高亮 label。
6. **kind 筛选与计数不一致**：spec 明确计数保持全局，避免引入新计数语义。
7. **元素没有可靠 label**：使用 locale 兜底词；fingerprint 不依赖 locale。
