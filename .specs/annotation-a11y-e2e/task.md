# 可访问性与内容批注 E2E Tasks

## 文件清单

| 操作 | 文件 | 职责 |
| --- | --- | --- |
| 修改 | `sdk/src/anchor.ts` | `annotatableElements` 枚举 |
| 修改 | `sdk/src/anchor.test.ts` | 枚举测试 |
| 新建 | `sdk/src/ui/element-focus.ts` | 焦点框图层 |
| 修改 | `sdk/src/ui/ui.ts` | 焦点框接线 |
| 修改 | `sdk/src/ui/styles.css` | 焦点框与 pin 焦点样式 |
| 修改 | `sdk/src/index.ts` | 键盘导航状态机 |
| 修改 | `sdk/src/i18n.ts` | 导航文案 |
| 修改 | `examples/plain-html/index.html` | 代码块与 figure |
| 新建 | `sdk/e2e/code-element.mjs` | 新 E2E |
| 修改 | `sdk/e2e/README.md` | 运行说明 |
| 修改 | `sdk/package.json` | `e2e:code-element` |
| 修改 | `sdk/README.md`、`website/.../playground.md` | 文档 |

## T1 可批注元素枚举

**文件：** `sdk/src/anchor.ts`、`sdk/src/anchor.test.ts`
**依赖：** 无
**步骤：**
1. 导出 `annotatableElements(scope)`：遍历 `ELEMENT_SELECTOR`，经 `elementFromTarget` 归一化、去重、保持 DOM 顺序。
2. 测试：figure 内 img 只返回 figure；链接内 img 排除；pre/table 顺序稳定。
**验证：** `cd sdk && npx vitest run src/anchor.test.ts`。

## T2 焦点框图层

**文件：** `sdk/src/ui/element-focus.ts`、`sdk/src/ui/styles.css`
**依赖：** 无
**步骤：**
1. 实现 fixed 焦点框，rAF 布局，监听 scroll/resize/ResizeObserver，断开或视口外隐藏。
2. 增加 `.annot-element-focus` 与 `.annot-overlay-pin:focus-visible` 样式。
**验证：** typecheck 通过；样式随构建产出。

## T3 UI 接线与文案

**文件：** `sdk/src/ui/ui.ts`、`sdk/src/i18n.ts`
**依赖：** T2
**步骤：**
1. UI 持有 `ElementFocusRing`，暴露 show/hide，destroy 释放。
2. 新增 `elementNavLabel`、`elementNavHint`、`elementNavEmpty` 中英文案。
**验证：** typecheck 通过。

## T4 键盘导航

**文件：** `sdk/src/index.ts`
**依赖：** T3
**步骤：**
1. 维护导航目标/索引/激活状态；`e` 进入，方向键循环，Enter 批注，Esc 退出。
2. 输入框、弹窗、抽屉、账号面板打开时不触发；站点关闭元素批注时不进入。
3. 鼠标点击、页面切换、destroy 时退出；播报序号/总数/标签/提示。
**验证：** typecheck + 后续 E2E。

## T5 示例页内容

**文件：** `examples/plain-html/index.html`
**依赖：** 无
**步骤：**
1. 增加 `pre > code.language-ts` 多行代码块。
2. 增加 `figure > img(data URI) + figcaption`。
**验证：** 本地静态打开可见。

## T6 E2E 脚本

**文件：** `sdk/e2e/code-element.mjs`、`sdk/e2e/README.md`、`sdk/package.json`
**依赖：** T4、T5
**步骤：**
1. 脚本：登录 → 代码选区批注并刷新恢复 → `e` 进入导航 → 方向键到 figure → Enter 发布 → pin 刷新恢复 → API 制造 orphan → 重定位到 figure 并校验 API。
2. 增加 npm 脚本与 README 命令。
**验证：** 按 README 起服务/示例页后运行 `npm run e2e:code-element` 输出 PASS。

## T7 文档

**文件：** `sdk/README.md`、`website/src/content/docs/playground.md`
**依赖：** T4
**步骤：**
1. 记录 `e` 进入元素导航、方向键/Enter/Esc 行为。
2. Playground 增加键盘体验说明。
**验证：** grep 命中。

## T8 全量验证

**依赖：** T1、T4、T6、T7
**步骤：**
1. Go：`go vet ./... && go test ./...`。
2. SDK：typecheck/test/build/verify。
3. Admin：typecheck/test/build。
4. 起临时服务 + 示例页，运行 `e2e:code-element`。
**验证：** 全部通过。

## T9 交付

**依赖：** T8
**步骤：**
1. 更新 checklist 证据。
2. 提交并推送 `feat/annotation-a11y-e2e`（基于 `feat/annotation-tags-site-settings`）。
3. 创建 PR（base 为 PR #3 分支），处理 CI。

## 执行顺序

```text
T1 ┐
T2 → T3 → T4 → T6 ┐
T5 ───────────────┘
T4 → T7
T1,T4,T6,T7 → T8 → T9
```
