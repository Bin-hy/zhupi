# 修复 PR #2 Review P1 问题 Plan

## 架构概览

本轮只改 SDK 渲染层、SDK 锚点定位函数和一份 API 文档，不触碰服务端、数据库与公开协议。三处改动彼此独立：

- **Drawer**：代码批注卡片只渲染一个复制控件，复用现有 `copy-quote-text` 动作，按锚点是否含 `code` 切换文案；删除 `ui.ts` 中新增的 `copy-code` 分支。
- **Anchor**：重写 `resolveCodeBlock` 的候选选择顺序，在哈希命中多个块时优先记录下标，其次取最近下标。
- **Docs**：修正 `api/annotations.md` 中把恢复行为归给服务端的句子。

## 核心数据结构

本轮不新增类型。沿用：

- `Annotation.anchor.code`（`CodeContext`）：含 `blockIndex`、`blockHash`。
- `Messages.copyCode` / `Messages.copyQuote`：已存在，无需改 i18n。
- `Drawer.render(state, msg, devLogin)`：测试直接以 `initialState()` + `mergeState` 构造状态。

内部辅助函数（不导出）：

- `validBlockIndex(index, length): boolean`：判断下标是否为非负整数且越界，供新逻辑复用。

## 模块设计

### Drawer（`sdk/src/ui/drawer.ts`）

**职责：** 每个批注卡片只暴露一个复制引用/代码的入口。

**改动：** `renderAnnotation` 的 actions 区块原先按 `code` 追加 `copy-code` 按钮，同时保留 `copy-quote-text`。改为：

```ts
const copyAction = code
  ? `<button class="btn" data-action="copy-quote-text" data-id="${a.id}" type="button">${msg.copyCode}</button>`
  : `<button class="btn" data-action="copy-quote-text" data-id="${a.id}" type="button">${msg.copyQuote}</button>`
```

actions 模板里用 `${copyAction}` 替换原来的两个按钮。`copyQuoteText(id)` 复制 `annotation.quoteExact`，代码批注的 `quoteExact` 就是选中片段，无需改复制实现。

**依赖：** `isTextAnchor`（已有）。

### Action 分发（`sdk/src/ui/ui.ts`）

**职责：** 删除本轮新增的 `case 'copy-code'`，因为卡片不再产生该动作；避免保留两套等价处理。

### Anchor（`sdk/src/anchor.ts`）

**职责：** 在重复内容块之间恢复批注时选中创建时的块。

**改动：** `resolveCodeBlock(scope, code)` 的决策顺序调整为：

1. `blocks` 为空 → `null`。
2. `code.blockHash` 非空时，计算所有块哈希，收集匹配下标：
   - 记录下标本身在匹配集合中 → 返回 `blocks[index]`；
   - 记录下标合法但不在匹配集合 → 返回匹配集合中与记录下标距离最近的块；
   - 记录下标不合法 → 返回第一个匹配块（保持现有降级行为）。
3. 无哈希或无匹配 → 记录下标合法则返回对应块，否则 `null`。

唯一哈希命中且下标漂移时，匹配集合只有一个元素，仍优先按哈希恢复，现有测试 `uses the block hash when the block index moves` 语义不变。

**对外接口：** 不变（模块内私有函数）。

### 文档（`website/src/content/docs/api/annotations.md`）

将「服务端按 `css` / `fingerprint` / `src` / `alt` / `label` 多信号恢复元素」改为：

> SDK 按 `css` / `fingerprint` / `src` / `alt` / `label` 多信号打分恢复目标；服务端只校验并保存锚点。

概念文档与 Playground 已正确，不改。

## 模块交互

```text
Drawer.renderAnnotation
  └─ 代码锚点 → 单个 copy-quote-text 按钮（文案「复制代码」）
       └─ ui.ts dispatch → index.copyQuoteText → 复制 quoteExact

highlightAnnotations
  └─ resolveCodeBlock(scope, code)
       ├─ 唯一哈希 → 命中块
       ├─ 多哈希 → 记录下标 / 最近下标
       └─ 无哈希 → 记录下标
```

## 文件组织

```text
sdk/
└── src/
    ├── ui/
    │   ├── drawer.ts          — 复制按钮改为单一入口
    │   ├── ui.ts              — 删除 copy-code 分发
    │   └── drawer.test.ts     — 新增：复制控件数量与文案
    ├── anchor.ts              — resolveCodeBlock 重复块选择
    └── anchor.test.ts         — 追加：相同代码块恢复测试
website/
└── src/content/docs/api/annotations.md — 修正恢复主体表述
```

## 测试方案

- `sdk/src/ui/drawer.test.ts`（新增，jsdom）
  - 构造包含一个代码批注和一个文本批注的 `SDKState`，渲染后：
    - 代码卡片内 `[data-action="copy-code"], [data-action="copy-quote-text"]` 数量为 1；
    - 该按钮文案为 `messages('zh-CN').copyCode`；
    - 文本卡片内只有一个 `copy-quote-text`，文案为 `copyQuote`。
- `sdk/src/anchor.test.ts`（追加）
  - 两个内容相同的 `<pre>`，选中第二个块文本生成锚点，执行 `highlightAnnotations` 后 `mark` 位于第二个 `pre`，第一个块无 `mark`。
  - 现有唯一块、下标漂移用例继续通过。

验证命令：

```bash
cd sdk && npm run typecheck && npm test && npm run build
```

## 技术决策

| 决策点 | 选择 | 理由 |
| --- | --- | --- |
| 复制入口 | 复用 `copy-quote-text`，按 `code` 切换文案 | 只保留一个动作与一条分发路径，避免两个按钮复制同一内容 |
| 重复块恢复 | 哈希命中多个时优先记录下标，其次最近下标 | 内容完全相同的块没有其他可区分信号；最近下标能覆盖小幅重排且结果确定 |
| 测试层级 | Drawer DOM 单测 + Anchor 单测 | 两个 P1 都是纯前端行为，jsdom 足够；不引入 E2E |
| 文档修正 | 只改一句话 | 与 concepts 文档保持一致，不扩大文档改动面 |
| 服务端 | 不改 | 三个问题都不涉及 API、校验或存储 |

## 自检

- F1 归属 Drawer + Action 分发，AC1 由新增 Drawer 测试覆盖。
- F2 归属 Anchor，AC2 由新增 Anchor 测试覆盖。
- F3 归属文档，AC3 通过文档 diff 与 grep 校验。
- N1/N2 无协议、数据库、依赖改动；N3 由 typecheck/test/build 覆盖。
