# 可访问性与内容批注 E2E Checklist

> 验收时间：2026-11-29；分支 `feat/annotation-a11y-e2e`（基于 `feat/annotation-tags-site-settings`）

## 键盘元素导航

- [x] 非输入、非弹窗、抽屉关闭时按 `e` 出现焦点框（证据：`e2e:code-element` 步骤 4）
- [x] 方向键循环切换元素并播报序号/标签/提示（证据：步骤 4–5，aria-live 文案包含「元素批注 2/2 · 图 1 系统架构」）
- [x] `Enter` 打开编辑器并成功创建元素批注（证据：步骤 6，pin 出现）
- [x] `Esc` 退出并隐藏焦点框（证据：步骤 3c）
- [x] 输入框/抽屉打开时按 `e` 不触发（证据：步骤 3b）
- [x] 站点关闭元素批注时按 `e` 不进入（证据：步骤 11，拦截 site-config 去掉 element）
- [x] 页面切换、鼠标点击后退出导航（证据：`onPointerUp`/`setPage` 清理；E2E 点击 h1 后仍可重新进入）

## 焦点与播报

- [x] 焦点框不拦截指针且不修改宿主 DOM（证据：独立 Shadow DOM 图层 + `pointer-events: none`；E2E 点击页面正常）
- [x] 滚动/resize 后焦点框位置正确（证据：步骤 5b，resize 后与 figure 包围盒对齐）
- [x] pin 可用 Tab 聚焦且有可读 aria-label（证据：步骤 7 `pin.focus()` 后读取 aria-label）
- [x] 中英文案齐全（证据：i18n 类型检查通过；E2E 中文播报）

## 行为回归

- [x] 鼠标元素点击与文本选区行为不变（证据：代码批注 E2E + 现有 SDK 单测）
- [x] `/`、`j`、`k`、`Esc` 快捷键不回归（证据：抽屉快捷键未改动；E2E 步骤 3b 使用 `/` 聚焦搜索）
- [x] 元素枚举与鼠标可批注范围一致（证据：`anchor.test.ts` 新增 figure/img/链接用例，15 通过）

## 编译与测试

- [x] `go vet ./...`、`go test ./...` 通过
- [x] `cd sdk && npm run typecheck && npm test && npm run build && npm run verify` 通过（15 文件 / 66 用例）
- [x] `cd admin && npm run typecheck && npm test && npm run build` 通过（8 用例）

## 端到端

- [x] 场景 1：代码块内选中文本 → 发布 → `pre mark` 出现 → 刷新恢复（证据：E2E 步骤 2–3）
- [x] 场景 2：`e` → 方向键到 figure → Enter → 发布 → pin 出现 → 刷新恢复（证据：E2E 步骤 4–8）
- [x] 场景 3：API 创建不可恢复元素锚点 → 抽屉重定位 → 点击 figure → pin 恢复且 API 锚点更新（证据：E2E 步骤 9–10）
