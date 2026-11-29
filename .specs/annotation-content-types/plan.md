# 扩展批注内容类型 · Plan

> 状态：草案 v0.1（Phase 1 实施中）
> 输入：`.specs/annotation-content-types/spec.md`
> 目标：在现有「文本锚点 + `<mark>` 高亮」链路上做增量扩展，不引入新运行时依赖。

## 1. 架构概览

保持「可嵌入 SDK + 模块化单体服务」不变。Phase 1 只改锚点与正文的表达能力。

```mermaid
flowchart LR
  subgraph SDK
    SEL[选区捕获/分类] --> ANCHOR[anchor.ts<br/>锚点生成/定位]
    ANCHOR --> MARK["mark.annot-mark"]
    COMPOSER[composer<br/>kind 选择] --> CLIENT
    RICH[rich.ts<br/>围栏代码]
    DRAWER[drawer<br/>kind 徽章/行号]
  end
  CLIENT --> API
  API --> SVC[AnnotationService]
  SVC --> REPO[(SQLite)]
```

**分层规则**

- `anchor.ts` 只负责「选区是否合法、生成锚点、重新定位、高亮/清理」，不碰网络与 UI。
- `index.ts` 只做编排：分类结果决定是否显示工具条，提交时把 `kind` 与锚点交给 client。
- `ui/composer.ts` 只维护类型选择的本地状态，通过回调把 `kind` 交给编排层。
- `ui/drawer.ts` 只读 `Annotation.kind` / `Annotation.anchor.code` 渲染，不做定位。
- 服务端保持 `httpapi → service → store` 分层，`kind` 与 `anchor_json` 同步写入。

## 2. 数据结构

### 2.1 SDK

```ts
export type AnchorType = 'text'          // 'element' 在 Phase 2 引入

export type CodeContext = {
  blockIndex: number                      // pre 在 selectRoot 中的下标
  language?: string                       // 'ts' | 'python' | ...
  lineStart?: number                      // 1-based
  lineEnd?: number                        // 1-based
  blockHash?: string                      // FNV-1a 32bit hex
}

export type Anchor = {
  type?: AnchorType                       // 缺省视为 'text'
  quote: QuoteSelector
  position?: { start: number; end: number }
  section?: string
  code?: CodeContext
}

export type AnnotationKind = 'note' | 'question' | 'suggestion' | 'correction' | 'praise'

export type Annotation = {
  // ...现有字段
  kind?: AnnotationKind                   // 旧服务端可能缺省
}

export type CreateAnnotationInput = {
  pageKey: string
  pageTitle: string
  anchor: Anchor
  content: string
  kind?: AnnotationKind
}
```

### 2.2 服务端

```go
type AnnotationKind string

const (
    KindNote       AnnotationKind = "note"
    KindQuestion   AnnotationKind = "question"
    KindSuggestion AnnotationKind = "suggestion"
    KindCorrection AnnotationKind = "correction"
    KindPraise     AnnotationKind = "praise"
)

func (k AnnotationKind) Valid() bool

type CodeContext struct {
    BlockIndex int    `json:"blockIndex"`
    Language   string `json:"language,omitempty"`
    LineStart  int    `json:"lineStart,omitempty"`
    LineEnd    int    `json:"lineEnd,omitempty"`
    BlockHash  string `json:"blockHash,omitempty"`
}

type Anchor struct {
    Type     string        `json:"type,omitempty"`   // "" | "text"
    Quote    QuoteSelector `json:"quote"`
    Position *TextPosition `json:"position,omitempty"`
    Section  string        `json:"section,omitempty"`
    Code     *CodeContext  `json:"code,omitempty"`
}

type Annotation struct {
    // ...现有字段
    Kind AnnotationKind `json:"kind"`
}
```

### 2.3 数据库

迁移 `0004_annotation_kind.sql`：

```sql
ALTER TABLE annotations ADD COLUMN kind TEXT NOT NULL DEFAULT 'note';
```

- 旧行自动获得 `note`。
- `anchor.type` / `anchor.code` 都在 `anchor_json` 内，不加列。
- `quote_exact` 继续保存选中文本；代码行批注保存选中代码片段（受 1–2000 字限制）。
- 列表关键词搜索继续覆盖 `quote_exact`，代码片段因此可被搜索到。

## 3. 模块设计

### 3.1 选区分类（`sdk/src/anchor.ts`）

新增导出：

```ts
export type SelectionTarget =
  | { kind: 'text' }
  | { kind: 'code'; block: HTMLPreElement; blockIndex: number }

export function classifySelection(range: Range, scope: HTMLElement): SelectionTarget | null
```

规则：

1. 选区必须位于 `scope` 内。
2. 起点/终点各自 `closest('pre')`：
   - 只有一个在 `pre` 内 → `null`（正文与代码混合）；
   - 都在 `pre` 内但不同 → `null`（跨代码块）；
   - 都在同一个 `pre` 内 → 继续校验排除项，返回 `code`。
3. 都不在 `pre` 内：沿用 `selectionAllowed`，并额外拒绝 `cloneContents()` 中包含 `pre` 的选区（正文跨越代码块）。
4. `EXCLUDE_SELECTOR` 移除 `pre`，保留 `svg/.mermaid/.katex/script/style/.zhupi-host`。

`currentRange()` 改为使用 `classifySelection`：

- 文本选区仍要求去空格后 ≥ 2 字符；
- 代码选区允许单个非空白字符（例如 `x`）。

### 3.2 锚点生成（`describeSelection`）

- 文本：`fromRange(scope, range)`，`position` 相对 `scope`。
- 代码：
  - `fromRange(block, range)`，`position` 相对 `block`；
  - `code.blockIndex` 来自 `Array.from(scope.querySelectorAll('pre')).indexOf(block)`；
  - `code.language` 从 `code.language-*` / `lang-*` / `data-language` / `data-lang` 提取并小写；
  - `lineStart/lineEnd` 由 `block.textContent` 中前 `start/end` 个字符的换行数计算；
  - `blockHash` 对 `CRLF→LF` 后的块文本做 FNV-1a 32 位哈希。
- 返回 `Anchor | null`；`null` 表示选区在提交前失效，编排层提示错误。

### 3.3 高亮定位（`highlightAnnotations`）

对每条批注：

1. `quote.exact` 为空 → orphan。
2. 若 `anchor.code` 存在：
   - 计算所有 `pre` 的哈希；
   - 优先选择哈希相等的块；
   - 否则使用 `blockIndex` 指向的块；
   - 否则逐块 `toRange`，取第一个成功结果；
   - 都没有 → orphan。
3. 在选定的 root（块或 `scope`）上调用 `toRange(selector)`。
4. `highlightText(range, 'mark', { class: 'annot-mark', 'data-annotation-id': id })`。
5. 清理时继续调用 annotator 返回的 cleanup，并对 `scope.normalize()`。

排序 `sortByDocumentOrder` 不变（代码块中的多个 `<mark>` 取第一个）。

### 3.4 代码高亮样式（`injectMarkStyles`）

在现有 `mark.annot-mark` 基础上追加：

```css
pre mark.annot-mark,
code mark.annot-mark {
  padding: 0;
  border-radius: 0;
  box-shadow: none;
  background: color-mix(in srgb, <accent> 28%, transparent);
}
```

避免 padding / 圆角破坏等宽排版与横向滚动。

### 3.5 批注类型（kind）

**服务端**

- `domain.AnnotationKind` + `Valid()`。
- `CreateAnnotationInput.Kind`；空值默认 `note`，非法值 400。
- `UpdateAnnotationInput.Kind *domain.AnnotationKind`；与 status/anchor 至少一项。
- 仓储新增 `UpdateAnnotationKind`，并加入 `AnnotationRepo` 接口。
- `annotationSelect` / `insert` / `scan` 增加 `kind`。
- HTTP：`POST /annotations`、`PATCH /annotations/{id}` 接受 `kind`。

**SDK**

- `Composer` 增加 `kind-row`（5 个 `role="radio"` 按钮），`kind()` 读取当前值，`setPending` 时禁用，`open()` 重置为 `note`。
- `UIHandlers.onSubmit(text, kind)`；`AnnotationUI` 构造与 `⌘/Ctrl+Enter` 路径都传 `kind`。
- `submitAnnotation(text, kind)` 把 `kind` 放入 `createAnnotation`。
- `Drawer` 在 `meta` 行插入类型徽章；未知/缺失按 `note`。
- i18n 增加 `kindNote/kindQuestion/kindSuggestion/kindCorrection/kindPraise`。

### 3.6 围栏代码（`renderRichText`）

处理顺序：

1. 移除 `\u0000`；
2. 用 `/```([^\n`]*)\n([\s\S]*?)```/g` 提取围栏，代码内容 `escapeHtml` 后 stash；
3. 剩余文本 `escapeHtml`；
4. 行内代码 → 链接 → 自动链接 → 粗体/删除线/斜体 → 换行；
5. 还原 stash。

语言标签规范化：`trim().toLowerCase().slice(0, 20)`，只允许 `[a-z0-9+#.-]`，否则忽略。

样式 `.annot-code`：`background: var(--annot-soft)`、`white-space: pre`、`overflow-x: auto`、等宽字体。

### 3.7 文档

- `website/src/content/docs/playground.md`：删除「代码块是故意排除的」段落，改为说明支持代码行批注。
- `website/src/content/docs/getting-started/concepts.md` / `api/annotations.md`：补充 `anchor.type`、`anchor.code`、`kind`。
- `sdk/README.md`：补充代码批注与类型。

## 4. 文件组织

```
internal/
├── domain/
│   ├── entities.go          + Anchor.Type / CodeContext / Annotation.Kind
│   └── enums.go             + AnnotationKind
├── store/
│   ├── migrations/0004_annotation_kind.sql   新增
│   ├── annotation_repo.go   + kind 读写 / UpdateAnnotationKind
│   └── interfaces.go        + UpdateAnnotationKind
├── service/
│   └── annotation.go        + kind 默认/校验/更新
└── httpapi/
    └── annotation_handlers.go  + kind 请求字段

sdk/src/
├── events.ts                + AnchorType/CodeContext/AnnotationKind
├── client.ts                + CreateAnnotationInput.kind
├── anchor.ts                + classifySelection / code context / scoped match
├── index.ts                 + onSubmit(kind) / describeSelection null
├── ui/
│   ├── composer.ts          + kind 选择器
│   ├── drawer.ts            + kind 徽章 / 代码行号
│   └── ui.ts                + onSubmit 签名
├── utils/rich.ts            + 围栏代码
├── i18n.ts                  + kind 文案
└── **/*.test.ts             + 单测

website/src/content/docs/    + 文档更新
```

## 5. 关键流程

### 5.1 代码批注创建

```mermaid
sequenceDiagram
  participant U as 用户
  participant ORCH as index.ts
  participant A as anchor.ts
  participant API

  U->>ORCH: 在 pre 内选中 3 行
  ORCH->>A: classifySelection(range, scope)
  A-->>ORCH: { kind:'code', block, blockIndex }
  ORCH->>U: 显示工具条
  U->>ORCH: 选类型并发布
  ORCH->>A: describeSelection(range, scope)
  A-->>ORCH: anchor{type:'text', quote, code{...}}
  ORCH->>API: POST /annotations {anchor, kind, content}
  API-->>ORCH: Annotation
  ORCH->>A: highlightAnnotations(...)
```

### 5.2 代码批注恢复

```mermaid
flowchart LR
  A[列表返回 anchor.code] --> B{blockHash 命中?}
  B -->|是| C[使用该 pre]
  B -->|否| D{blockIndex 有效?}
  D -->|是| C
  D -->|否| E[逐块 toRange]
  C --> F[块内 toRange]
  E --> F
  F -->|失败| G[orphan]
  F -->|成功| H["highlightText -> mark"]
```

## 6. 技术决策

| 决策点 | 选择 | 理由 |
|---|---|---|
| 代码块定位 | quote 在块内 + blockHash/blockIndex | 避免全文重复片段误匹配；块哈希做快筛 |
| 跨块选择 | 直接拒绝 | 一个 `TextQuoteSelector` 无法表达多块上下文 |
| 行号来源 | `pre.textContent` | 无额外依赖；对 CSS counter 行号准确 |
| 哈希算法 | FNV-1a 32bit | 同步、无依赖、足够做块级消歧 |
| 代码高亮 | 继续 `<mark>` | 复用现有高亮/点击/清理链路 |
| kind 存储 | 独立列 | 可查询、可排序，避免每次解析 JSON |
| kind 筛选 | Phase 1 不做 | 先保证展示与创建，筛选单独评估计数语义 |
| 围栏解析 | 先抽围栏再行内规则 | 保证代码内容不参与 Markdown 解释 |
| 文本末尾定位 | 临时零宽哨兵节点重试 | `dom-anchor-text-position` 在引用结束于 root 文本末尾时抛错，单行代码块常见；重试后把 end 收回真实文本节点 |
| 元素锚点 | Phase 2 | 覆盖层/选择器漂移/移动端风险独立处理 |

## 7. Spec 覆盖检查

| Spec | 实现位置 |
|---|---|
| F1 代码块行批注 | `anchor.ts`（classify/describe/highlight）+ `index.ts` + `drawer.ts` |
| F2 批注类型 | `enums.go`、迁移、repo/service/httpapi、`composer.ts`、`drawer.ts` |
| F3 围栏代码 | `utils/rich.ts` + `styles.css` |
| F4 锚点类型 | `entities.go`、`events.ts`、`validateAnchor` |
| F5 兼容性 | 迁移默认值、可选字段、旧客户端忽略未知字段 |

## 8. 风险与待确认

1. **语法高亮拆分文本节点**：`highlightText` 可能在每行生成多个 `<mark>`；视觉上连续，但 `focus()` 只滚到第一段。Phase 1 接受，文档注明。
2. **行号 gutter**：若站点把行号放进 `pre` 文本，`lineStart` 会偏移；建议文档注明使用 CSS counter 行号。
3. **超长代码选区**：`quote.exact` 仍受 1–2000 字限制，超长选择会创建失败；整块批注随 Phase 2 的元素锚点解决。
4. **空白规范化**：`dom-anchor-text-quote` 对空白的行为需用测试固定；当前设计通过「块内匹配 + blockHash」降低影响。
5. **旧服务端**：新 SDK 的 `kind`/`code` 会被静默忽略；不报错但功能降级，需在文档说明。
