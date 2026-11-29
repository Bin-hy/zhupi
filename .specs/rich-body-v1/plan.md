# 富文本与 Markdown 编辑 Plan

## 架构概览

纯前端改造，服务端、数据库与 API 不变。

- **渲染器**：把 `sdk/src/utils/rich.ts` 从“先转义再正则”升级为「行级块解析 + 行内渲染」，保持唯一入口 `renderRichText(raw)`，不引入第三方 Markdown 库。
- **编辑器组件**：新增 `sdk/src/ui/markdown-editor.ts`，给任意 textarea 挂载工具栏、预览与快捷键；工具栏操作直接改写 textarea 文本并派发 `input` 事件。
- **批注编辑器**：`Composer` 使用 MarkdownEditor 包装正文 textarea，保留草稿、字数、类型/标签与发布逻辑。
- **评论编辑器**：`Drawer` 每次渲染后为回复 textarea 挂载 MarkdownEditor；重渲染前销毁旧实例。回复工具栏默认收起，`focus-within` 时展开。
- **样式与文案**：新增 Markdown 块级样式与工具栏文案；渲染容器统一 `.md-body`。

## 核心数据结构

```ts
// rich.ts
export function renderRichText(raw: string): string

// markdown-editor.ts
export type MarkdownAction =
  | 'bold' | 'italic' | 'strike' | 'code' | 'link'
  | 'heading' | 'quote' | 'ul' | 'ol' | 'task'
  | 'fence' | 'table' | 'hr'

export class MarkdownEditor {
  constructor(textarea: HTMLTextAreaElement, container: HTMLElement, options: {
    compact?: boolean
  })
  setMessages(msg: Messages): void
  setDisabled(disabled: boolean): void
  refreshPreview(): void
  destroy(): void
}
```

渲染器内部块类型（不导出）：

```ts
type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'code'; lang: string; code: string }
  | { type: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { type: 'quote'; blocks: Block[] }
  | { type: 'table'; align: Array<'left' | 'center' | 'right' | null>; header: string[]; rows: string[][] }
  | { type: 'hr' }

type ListItem = {
  text: string
  task?: boolean | null   // null = 普通项
  children: ListItem[]
  ordered?: boolean
}
```

## 模块设计

### rich.ts（渲染器）

**职责：** 安全地把原始 Markdown 渲染为白名单 HTML。

**流程：**

1. 归一化：移除 `\u0000`，CRLF/CR 转 LF。
2. 行级解析为 Block：
   - 围栏代码：``` 开头到闭合 ```，未闭合按普通段落处理；语言标识净化。
   - 标题 `#{1,6} `，hr `---/***/___`。
   - 引用 `>`：连续行剥离 `>` 后递归解析。
   - 表格：表头 + 分隔行（`:?---+:?`），按未转义 `|` 拆分，支持 `\|`；对齐写入 class。
   - 列表：`-`/`*`/`+` 与 `1.`/`1)`，缩进按 2 空格一级、最多 3 层；任务项 `[ ]` / `[x]`；同层类型变化时关闭并新开列表；续行并入上一项。
   - 其余为段落，收集到空行或下一个块起始。
3. 行内渲染（每个块文本/单元格）：
   - 先提取行内代码 token；再把图片语法降级为 alt 文本（不生成 `<img>`、不加载）；再提取 `[label](http(s)://…)` 与裸 http(s) URL；转义剩余文本；应用 `**`/`__` 粗体、`*`/`_` 斜体、`~~` 删除线；换行转 `<br>`；还原 token。
   - 链接只允许 http/https；标签与 URL 均转义；`javascript:` 不生成链接。
4. 输出：标题、段落 `<p class="md-p">`、列表 `<ul|ol class="md-list">`、任务项 `<li class="md-task">` + `.md-check`、引用 `<blockquote class="md-quote">`、表格 `<table class="md-table">` 与 `align-*`、代码 `<pre class="annot-code">`、hr `<hr class="md-hr">`。

**安全约束：** 所有文本先转义；只拼接白名单标签；属性来自枚举或 escapeAttr；图片永不生成 `<img>`；无事件属性。

### markdown-editor.ts（编辑器）

**职责：** 为一个 textarea 提供工具栏、预览和快捷键。

- DOM：`<div class="md-toolbar" role="toolbar">` 12 个按钮 + `<button data-md-toggle>`；`<div class="md-preview md-body" hidden>`。
- 插入位置：toolbar 放在 textarea 之前，preview 放在 textarea 之后；回复编辑器外层使用 `.reply-editor` 包裹。
- 操作：
  - 包裹类：bold/italic/strike/code 对选区包裹；无选区插入占位文本并选中。
  - 行级类：heading/quote/ul/ol/task 对选中行加前缀（ol 自动编号，ul/task 可切换）。
  - link：`[选区或“链接文本”](https://)`，选中 URL 占位。
  - fence：选区包进 ``` 围栏；table/hr 插入模板。
  - 全部通过 `setRangeText` 修改并派发 `input`。
- 预览：切换时隐藏 textarea、显示 `renderRichText(value)`；再次切换恢复并聚焦 textarea。输入时若预览打开则同步刷新。
- 快捷键：textarea 内 `Cmd/Ctrl+B`、`I`、`K`、`` ` `` 分别触发 bold/italic/link/code。
- `mousedown` 阻止默认，避免工具栏点击丢失选区。
- `setDisabled` 禁用全部按钮与预览切换。

### composer.ts

- 构造时创建 MarkdownEditor（非 compact），替换现有裸 textarea 的输入/预览职责；count 与 draft 仍由原 input 监听维护。
- `setMessages` 同步工具栏文案；`open` 重置为编辑态与草稿；`setPending` 调用 `setDisabled`。
- `value()/kind()/tags()` 接口不变。

### drawer.ts

- 回复区标记改为：
  ```html
  <div class="reply">
    <div class="reply-editor"><textarea data-reply="…"></textarea></div>
    <button data-action="reply">…</button>
  </div>
  ```
- 新增实例列表；`render()` 写入 body 前 `destroyEditors()`，写入后为每个 `textarea[data-reply]` 创建 compact MarkdownEditor。
- compact 工具栏默认收起，`.reply-editor:focus-within` 展开；预览仍可用。
- 评论正文容器加 `md-body` 类，使用新块级样式。

### ui.ts

- `reply-to` 直接改 textarea 值后派发 `input` 事件，让预览/高度同步。
- 现有 reply 提交、resize、focus 恢复逻辑不变。

### styles.css

- 工具栏/按钮/预览样式；`.reply-editor` flex 列布局。
- `.md-body` 下：h1–h6、p、ul/ol、li、blockquote、hr、table/thead/th/td、任务框、代码块；表格与代码横向滚动；深色主题沿用变量。
- 紧凑模式：`.reply-editor .md-toolbar` 初始收起，`focus-within` 展开。

### i18n

新增 `mdBold/mdItalic/mdStrike/mdCode/mdLink/mdHeading/mdQuote/mdUl/mdOl/mdTask/mdFence/mdTable/mdHr/mdPreview/mdEdit/mdPreviewEmpty`，中英文齐全。

### 文档

`website` API 内容说明、概念、Playground、`sdk/README.md` 更新支持的语法、工具栏/预览与“图片不支持”的边界。

## 模块交互

```text
用户输入 → textarea input → Composer/Reply 监听（草稿、计数、高度）+ MarkdownEditor（预览）
工具栏点击 → apply(action) → setRangeText → input → 同上
预览切换 → renderRichText(textarea.value) → .md-preview
发布 → 原提交逻辑，内容仍为原始 Markdown
Drawer 重渲染 → destroy 旧编辑器 → 挂载新回复编辑器
```

## 文件组织

```text
sdk/src/
├── utils/rich.ts              — 块解析 + 行内渲染
├── utils/rich.test.ts         — 语法与安全测试（重写/扩充）
├── ui/markdown-editor.ts      — 工具栏/预览/快捷键
├── ui/markdown-editor.test.ts — 编辑器单测（新增）
├── ui/composer.ts             — 接入 MarkdownEditor
├── ui/composer.test.ts        — 工具栏/预览集成用例
├── ui/drawer.ts               — 回复区包装与挂载
├── ui/drawer.test.ts          — 回复工具栏用例
├── ui/ui.ts                   — reply-to 触发 input
├── ui/styles.css              — 工具栏与 Markdown 样式
└── i18n.ts                    — 文案
website/.../api/annotations.md — 内容语法说明
website/.../getting-started/concepts.md
website/.../playground.md
sdk/README.md
```

## 技术决策

| 决策点 | 选择 | 理由 |
| --- | --- | --- |
| 渲染实现 | 自写块解析器 | 不引入依赖，保持自托管轻量；现有安全策略可复用 |
| 段落输出 | `<p class="md-p">` | 块级语义清晰；需同步更新现有测试与样式 |
| 图片语法 | 仅输出 alt 文本 | 本轮不支持图片，且禁止外链请求 |
| 列表层级 | 最多 3 层，超出按当前层续行 | 满足技术文档常用场景，避免解析器过度复杂 |
| 表格 | 支持对齐与 `\|` 转义 | 覆盖常见表格；不引入第三方解析 |
| 工具栏范围 | 批注 + 评论 | 保持两处编辑体验一致 |
| 回复工具栏 | 默认收起、focus-within 展开 | 避免每个卡片常驻一排按钮 |
| 预览 | 复用同一渲染器 | 保证预览与最终展示一致 |
| 管理后台 | 继续显示原始 Markdown | 本轮聚焦 SDK，避免复制渲染器 |
| 服务端 | 不改 | Markdown 文本存储与 4000 字限制不变 |

## 测试方案

- 渲染器：标题、段落、换行、三类列表与 3 层嵌套、任务列表、引用、hr、表格对齐与转义、围栏代码、行内格式、链接、裸 URL、图片降级、XSS。
- 编辑器：选区包裹、行前缀、链接模板、表格/围栏插入、预览切换、快捷键、disabled。
- 集成：Composer 工具栏插入后 value/count 正确；Drawer 回复区出现工具栏且可插入；`reply-to` 后预览同步。
- 回归：现有 rich/composer/drawer 测试更新后全部通过；SDK typecheck/build；Go/admin 不受影响但跑全量。
- 文档 grep 校验。

## 自检

- F1/F2 → rich.ts；F3/F4 → markdown-editor.ts；F5 → 无服务端改动；F6 → styles/i18n；F7 → 现有测试与兼容用例；F8 → 文档。
- N1–N5 由无依赖、纯前端、转义测试与全量构建覆盖。
