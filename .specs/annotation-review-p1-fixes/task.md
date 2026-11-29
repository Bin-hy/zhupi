# 修复 PR #2 Review P1 问题 Tasks

## 文件清单

| 操作 | 文件 | 职责 |
| --- | --- | --- |
| 修改 | `sdk/src/ui/drawer.ts` | 卡片只渲染一个复制控件，按 `code` 切换文案 |
| 修改 | `sdk/src/ui/ui.ts` | 删除 `copy-code` 动作分发 |
| 修改 | `sdk/src/anchor.ts` | `resolveCodeBlock` 处理重复内容块 |
| 新建 | `sdk/src/ui/drawer.test.ts` | 复制控件数量与文案测试 |
| 修改 | `sdk/src/anchor.test.ts` | 追加相同代码块恢复测试 |
| 修改 | `website/src/content/docs/api/annotations.md` | 修正元素恢复主体表述 |

## T1: Drawer 改为单一复制入口

**文件：** `sdk/src/ui/drawer.ts`
**依赖：** 无
**步骤：**
1. 在 `renderAnnotation` 内、构造 actions 模板之前，定义 `copyAction`：代码锚点使用 `data-action="copy-quote-text"` 且文案为 `msg.copyCode`，否则同样动作、文案 `msg.copyQuote`。
2. 删除 actions 中的 `copy-code` 按钮行，把原 `copy-quote-text` 按钮替换为 `${copyAction}`。
3. 确认元素批注与文本批注的可见控件数量未增加。

**验证：** `cd sdk && npm run typecheck` 通过；`grep -n "copy-code" sdk/src/ui/drawer.ts` 无输出。

## T2: 新增 Drawer 复制控件测试

**文件：** `sdk/src/ui/drawer.test.ts`
**依赖：** T1
**步骤：**
1. 用 `document.createElement('div').attachShadow({ mode: 'open' })` 构造 ShadowRoot 并实例化 `Drawer`。
2. 用 `initialState()` + `mergeState` 构造状态，包含一条代码批注（`anchor.code` 非空）、一条文本批注和一条元素批注；批注字段参考 `anchor.test.ts` 的 fixture。
3. 调用 `drawer.render(state, messages('zh-CN'), false)`。
4. 断言代码卡片内 `[data-action="copy-code"], [data-action="copy-quote-text"]` 总数为 1，且文案为 `copyCode`；文本卡片与元素卡片内各只有一个 `copy-quote-text`，文案为 `copyQuote`。
5. `drawer.destroy()`，并在 `afterEach` 清空 `document.body`。

**验证：** `cd sdk && npx vitest run src/ui/drawer.test.ts`，期望全部通过。

## T3: 删除 copy-code 分发

**文件：** `sdk/src/ui/ui.ts`
**依赖：** T1
**步骤：**
1. 删除 `switch` 中的 `case 'copy-code'` 及其 `onCopyQuoteText` 调用。
2. 确认没有其他代码引用该动作。

**验证：** `cd sdk && npm run typecheck` 通过；`grep -rn "copy-code" sdk/src` 只命中 `drawer.test.ts` 的断言。

## T4: 重写重复代码块定位

**文件：** `sdk/src/anchor.ts`
**依赖：** 无
**步骤：**
1. 在 `resolveCodeBlock` 内先把 `code.blockIndex` 保存为局部变量，并用 `preBlocks` 得到块列表；列表为空直接返回 `null`。
2. 有 `blockHash` 时遍历所有块计算哈希，按顺序收集匹配下标。
3. 匹配集合非空时：记录下标在集合内 → 返回该块；记录下标合法但不在集合内 → 返回与记录下标距离最近的匹配块；记录下标不合法 → 返回第一个匹配块。
4. 无哈希或无匹配时，保留原有「下标合法则返回对应块，否则 `null`」逻辑。

**验证：** `cd sdk && npx vitest run src/anchor.test.ts`，现有用例全部通过（尤其 `uses the block hash when the block index moves`）。

## T5: 追加相同代码块恢复测试

**文件：** `sdk/src/anchor.test.ts`
**依赖：** T4
**步骤：**
1. 构造 `<main><pre>same</pre><pre>same</pre></main>`，选中第二个 `pre` 的全部文本。
2. 用 `describeSelection` 生成锚点，断言 `code.blockIndex` 为 1。
3. 调用 `highlightAnnotations`，断言第二个 `pre` 内存在 `mark.annot-mark`，第一个 `pre` 内没有 `mark`，且 `orphans` 为空。
4. 清理 highlight 与 DOM。

**验证：** `cd sdk && npx vitest run src/anchor.test.ts`，新旧用例全部通过。

## T6: 修正 API 文档表述

**文件：** `website/src/content/docs/api/annotations.md`
**依赖：** 无
**步骤：**
1. 将「服务端按 css / fingerprint / src / alt / label 多信号恢复元素」改为「SDK 按 css / fingerprint / src / alt / label 多信号打分恢复目标；服务端只校验并保存锚点」。
2. 保留同段其余关于 `quote` 与 `quoteExact` 的说明。

**验证：** `grep -n "服务端按" website/src/content/docs/api/annotations.md` 无输出；`grep -n "SDK 按" website/src/content/docs/api/annotations.md` 命中新句子。

## T7: 全量验证

**文件：** 无（运行命令）
**依赖：** T2、T3、T5、T6
**步骤：**
1. 运行 SDK 全量检查。
2. 运行文档断言。
3. 确认 `git status` 只包含本轮预期的 6 个文件与本目录 spec 文档。

**验证：** `cd sdk && npm run typecheck && npm test && npm run build && npm run verify` 全部通过；`git status --short` 无意外文件。

## T8: 提交与推送（推送前需确认）

**文件：** 无
**依赖：** T7
**步骤：**
1. 在本目录补齐 `checklist.md` 并完成验收。
2. 在 PR 分支 worktree 提交本轮改动。
3. **推送前向用户确认**：目标为 `qin-net:feat/element-annotations`（PR #2），确认后再推送。

**验证：** `git log --oneline -1` 显示新提交；推送成功后 `gh pr view 2 --json headRefOid` 与本地 HEAD 一致。

## 执行顺序

```text
T1 → T2
T1 → T3
T4 → T5
T6
T2, T3, T5, T6 → T7 → T8
```
