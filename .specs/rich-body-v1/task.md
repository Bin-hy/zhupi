# 富文本与 Markdown 编辑 Tasks

## 文件清单

| 操作 | 文件 | 职责 |
| --- | --- | --- |
| 修改 | `sdk/src/utils/rich.ts` | 块解析、行内渲染、安全策略 |
| 修改 | `sdk/src/utils/rich.test.ts` | 全语法与 XSS 测试 |
| 新建 | `sdk/src/ui/markdown-editor.ts` | 工具栏、预览、快捷键 |
| 新建 | `sdk/src/ui/markdown-editor.test.ts` | 编辑器单测 |
| 修改 | `sdk/src/ui/composer.ts` | 接入 MarkdownEditor |
| 修改 | `sdk/src/ui/composer.test.ts` | 批注编辑器集成用例 |
| 修改 | `sdk/src/ui/drawer.ts` | 回复区包装与挂载编辑器 |
| 修改 | `sdk/src/ui/drawer.test.ts` | 回复工具栏用例 |
| 修改 | `sdk/src/ui/ui.ts` | `reply-to` 后同步 input |
| 修改 | `sdk/src/ui/styles.css` | 工具栏、预览与 Markdown 块样式 |
| 修改 | `sdk/src/i18n.ts` | 工具栏/预览文案 |
| 修改 | `website/src/content/docs/api/annotations.md` | 内容语法说明 |
| 修改 | `website/src/content/docs/getting-started/concepts.md` | Markdown 概念 |
| 修改 | `website/src/content/docs/playground.md` | 体验说明 |
| 修改 | `sdk/README.md` | SDK 说明 |

## T1 渲染器骨架

**文件：** `sdk/src/utils/rich.ts`
**依赖：** 无
**步骤：**
1. 保留 `renderRichText(raw)` 导出；增加归一化（去 `\u0000`、CRLF→LF）。
2. 建立行数组与块解析入口 `parseBlocks`，先只处理空行分隔的普通段落（输出 `<p class="md-p">`）。
3. 保留 `escapeHtml/escapeAttr` 使用，确保文本安全。
**验证：** `cd sdk && npm run typecheck`；临时用例确认 `<script>` 被转义。

## T2 标题、段落与分隔线

**文件：** `sdk/src/utils/rich.ts`
**依赖：** T1
**步骤：**
1. 识别 `#{1,6} ` 标题，去除尾部 `#`，输出 `<hN>`。
2. 识别 `---` / `***` / `___`（可含空格）输出 `<hr class="md-hr">`。
3. 段落收集到空行或下一个块，行间保留 `<br>`。
**验证：** `npx vitest run src/utils/rich.test.ts` 中新增标题/段落/hr 用例通过。

## T3 列表与任务列表

**文件：** `sdk/src/utils/rich.ts`
**依赖：** T2
**步骤：**
1. 识别 `-`/`*`/`+` 与 `1.`/`1)` 列表，按 2 空格缩进构建最多 3 层嵌套。
2. 同层类型变化时关闭并新开列表；有序列表保留起始编号。
3. 识别 `- [ ]` / `- [x]` 任务项，输出 `.md-task` 与 `.md-check`。
4. 非标记且缩进更深的行并入上一项，行间 `<br>`。
**验证：** 渲染器用例覆盖嵌套、任务、混合类型与续行。

## T4 引用与围栏代码

**文件：** `sdk/src/utils/rich.ts`
**依赖：** T3
**步骤：**
1. 连续 `>` 行剥离一层后递归解析，输出 `<blockquote class="md-quote">`。
2. 围栏代码按行收集到闭合 ```；语言净化后输出 `<pre class="annot-code">`。
3. 未闭合围栏按普通段落展示，不生成 `<pre>`。
**验证：** 引用内列表/代码、未闭合围栏用例通过。

## T5 表格

**文件：** `sdk/src/utils/rich.ts`
**依赖：** T4
**步骤：**
1. 识别表头 + 分隔行（`:?---+:?` 按列），计算 left/center/right。
2. 按未转义 `|` 拆分，支持 `\|`；列数按分隔行补齐/截断。
3. 后续行渲染为 `<tbody>`，单元格内容走行内渲染。
**验证：** 表格对齐、转义管道、列数不一致用例通过。

## T6 行内渲染与安全

**文件：** `sdk/src/utils/rich.ts`
**依赖：** T5
**步骤：**
1. 行内代码优先 token 化；图片语法降级为 alt 文本，不生成 `<img>`。
2. `[label](url)` 只允许 http/https；裸 URL 自动链接；标签/URL 转义。
3. 剩余文本转义后应用 `**`/`__` 粗体、`*`/`_` 斜体、`~~` 删除线；换行转 `<br>`。
4. 确保原始 HTML、`javascript:`、事件属性不会生成可执行内容。
**验证：** XSS/图片/链接/强调用例通过。

## T7 渲染器测试定稿

**文件：** `sdk/src/utils/rich.test.ts`
**依赖：** T6
**步骤：**
1. 保留并更新原有期望（段落现在有 `<p class="md-p">`）。
2. 增加标题、3 层列表、任务、引用、hr、表格、围栏、行内格式、图片降级、XSS 用例。
3. 覆盖“代码块内不解析格式”“未闭合围栏”“表格内转义”。
**验证：** `npx vitest run src/utils/rich.test.ts` 全部通过。

## T8 MarkdownEditor DOM 与工具栏

**文件：** `sdk/src/ui/markdown-editor.ts`
**依赖：** T7
**步骤：**
1. 定义 `MarkdownAction` 与 `MarkdownEditor` 类；构造时在 textarea 前后插入工具栏与预览容器。
2. 工具栏按钮使用 `data-md-action`、`aria-label`、`mousedown` 阻止默认；预览按钮 `data-md-toggle`。
3. 实现 `setMessages`、`setDisabled`、`destroy`。
**验证：** `npm run typecheck` 通过；新增编辑器测试初始化成功。

## T9 工具栏操作与预览

**文件：** `sdk/src/ui/markdown-editor.ts`
**依赖：** T8
**步骤：**
1. 实现包裹（粗体/斜体/删除线/行内代码）、行前缀（标题/引用/无序/有序/任务）、链接、围栏、表格、hr。
2. 全部用 `setRangeText` 修改并派发 `input`，恢复合理选区。
3. 预览切换隐藏/显示 textarea，调用 `renderRichText`；输入时同步。
4. 注册 `Cmd/Ctrl+B/I/K/`` ` 快捷键。
**验证：** 编辑器测试覆盖包裹、行操作、表格、预览切换与快捷键。

## T10 MarkdownEditor 测试

**文件：** `sdk/src/ui/markdown-editor.test.ts`
**依赖：** T9
**步骤：**
1. 构造 ShadowRoot + textarea，验证工具栏按钮数量与 aria-label。
2. 验证选区包裹、行前缀、表格/围栏插入、预览内容、disabled。
**验证：** `npx vitest run src/ui/markdown-editor.test.ts` 通过。

## T11 Composer 接入

**文件：** `sdk/src/ui/composer.ts`
**依赖：** T9
**步骤：**
1. 构造 MarkdownEditor 包装正文 textarea（非 compact）。
2. `setMessages` 同步文案；`setPending` 调 `setDisabled`；`open` 退出预览并聚焦。
3. 保留草稿、字数、Cmd/Ctrl+Enter 发布逻辑。
**验证：** `npm run typecheck`；`npx vitest run src/ui/composer.test.ts` 通过。

## T12 Composer 测试

**文件：** `sdk/src/ui/composer.test.ts`
**依赖：** T11
**步骤：**
1. 增加工具栏存在与文案断言。
2. 选中文本点击粗体后 value 正确；预览显示渲染结果。
**验证：** composer 用例全部通过。

## T13 Drawer 回复编辑器

**文件：** `sdk/src/ui/drawer.ts`
**依赖：** T9
**步骤：**
1. 回复区改为 `.reply-editor` 包裹 textarea。
2. `render()` 前销毁旧编辑器，写入后为每个 `textarea[data-reply]` 创建 compact 编辑器。
3. 评论正文容器增加 `md-body` 类。
**验证：** `npm run typecheck`；drawer 用例通过。

## T14 reply-to 同步

**文件：** `sdk/src/ui/ui.ts`
**依赖：** T13
**步骤：**
1. `reply-to` 改写 textarea 后派发 `input` 事件，触发预览与高度更新。
2. 提交/禁用/focus 恢复逻辑保持不变。
**验证：** drawer 测试覆盖 `reply-to` 后预览更新。

## T15 Drawer 测试

**文件：** `sdk/src/ui/drawer.test.ts`
**依赖：** T14
**步骤：**
1. 渲染带回复的批注，断言 `.reply-editor .md-toolbar` 存在。
2. 点击工具栏按钮后 textarea 内容被修改。
**验证：** `npx vitest run src/ui/drawer.test.ts` 通过。

## T16 样式与 i18n

**文件：** `sdk/src/ui/styles.css`、`sdk/src/i18n.ts`
**依赖：** T11、T13
**步骤：**
1. 添加 `.md-toolbar`、`.md-btn`、`.md-preview`、`.reply-editor` 及 `.md-body` 块级样式；表格/代码横向滚动；明暗主题兼容。
2. 回复工具栏收起与 `focus-within` 展开。
3. 补齐中英文工具栏/预览文案。
**验证：** typecheck；构建后人工检查样式类存在。

## T17 文档

**文件：** `website/.../api/annotations.md`、`concepts.md`、`playground.md`、`sdk/README.md`
**依赖：** T11
**步骤：**
1. 说明支持的 Markdown 语法、工具栏/预览、1–4000 字限制。
2. 明确图片/外链图片不支持，图片语法只显示文本。
3. 更新 Playground 体验说明。
**验证：** grep 标题/表格/预览等关键词命中。

## T18 全量验证与交付

**依赖：** T7、T10、T12、T15、T16、T17
**步骤：**
1. `cd sdk && npm run typecheck && npm test && npm run build && npm run verify`。
2. `go vet ./... && go test ./...`；`cd admin && npm run typecheck && npm test && npm run build`。
3. 更新 checklist 证据；提交分支、创建 PR、处理 CI。
**验证：** 全部命令通过；PR CI 绿。

## 执行顺序

```text
T1 → T2 → T3 → T4 → T5 → T6 → T7
T7 → T8 → T9 → T10
T9 → T11 → T12
T9 → T13 → T14 → T15
T11,T13 → T16
T11 → T17
T7,T10,T12,T15,T16,T17 → T18
```
