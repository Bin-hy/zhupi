# 修复 PR #2 Review P1 问题 Checklist

> 每项通过运行命令或观察 DOM 行为验证，聚焦可观测结果。
> 验收时间：2026-11-29（PR head `2783a36` + 本目录修复）

## 实现完整性

- [x] 代码批注卡片只渲染一个复制控件（证据：`npx vitest run src/ui/drawer.test.ts`，1 passed）
- [x] 代码卡片复制控件文案为「复制代码」（证据：同一测试断言 `textContent === messages('zh-CN').copyCode`）
- [x] 文本批注卡片仍只有一个「复制引用」控件（证据：同一测试断言文案为 `copyQuote`）
- [x] 元素批注卡片的操作按钮与改动前一致（证据：同一测试的元素卡片无 `copy-code`，仅一个 `copy-quote-text`）
- [x] SDK 源码中不再有 `copy-code` 动作分发（证据：`grep -rn "copy-code" sdk/src` 仅命中 `drawer.test.ts` 断言）
- [x] 相同内容代码块按记录下标恢复（证据：`npx vitest run src/anchor.test.ts`，14 passed，新增用例断言第二段有 `mark`、第一段无 `mark`、`orphans` 为空）
- [x] 唯一哈希命中且下标漂移时仍按哈希恢复（证据：现有用例 `uses the block hash when the block index moves` 通过）
- [x] API 文档不再声称服务端恢复元素（证据：`grep -n "服务端按"` 无输出；`SDK 按` 命中 annotations.md:147）

## 集成

- [x] 卡片按钮动作与分发一致（证据：`ui.ts` 保留 `case 'copy-quote-text'`，typecheck 通过）
- [x] 复制内容语义不变（证据：`git diff --name-only -- sdk/src/index.ts` 为 0，`copyQuoteText` 未改动）
- [x] 未修改服务端、数据库、迁移与公开协议（证据：`git diff --stat` 仅 5 个预期文件 + 新增测试与 spec 目录）

## 编译与测试

- [x] SDK typecheck 通过（证据：`npm run typecheck` 退出码 0）
- [x] SDK 全部单元测试通过（证据：`npm test`：15 文件 / 60 用例全部通过）
- [x] SDK 构建通过（证据：`npm run build`，vite build 成功）
- [x] SDK 包校验通过（证据：`npm run verify`，包内容/消费者安装/类型编译/零运行时依赖全部通过）

## 端到端场景

- [x] 场景 1（重复代码块创建与刷新）：选中第二段全部文本生成锚点并高亮 → `mark` 落在第二段，第一段无高亮，无 orphan（证据：新增 Anchor 用例）
- [x] 场景 2（抽屉混合列表）：代码、文本、元素批注同时渲染 → 每张卡片一个复制入口，代码为「复制代码」，其余为「复制引用」（证据：Drawer 单测）
- [x] 场景 3（块顺序变化）：唯一代码块内容不变但位置移动 → 仍按内容哈希恢复到原块（证据：现有 Anchor 用例）
