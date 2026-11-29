# 可访问性与内容批注 E2E Plan

## 架构概览

- **可批注元素枚举**：`anchor.ts` 新增纯函数，复用鼠标路径的 `elementFromTarget` 规则，返回去重后的 DOM 顺序列表。
- **焦点框**：新增 `ui/element-focus.ts`，Shadow DOM 内 fixed 图层，rAF 跟随滚动/resize/尺寸变化。
- **键盘状态机**：`index.ts` 维护元素导航状态；文档 keydown 处理 `e`、方向键、Enter、Esc；与现有快捷键、弹窗、抽屉、输入框互斥。
- **播报**：复用 `AnnotationUI.announce`（现有 aria-live）。
- **E2E**：新增 `sdk/e2e/code-element.mjs`，复用 `playwright-core` 与本机 Chrome；示例页补充代码块与图注图片。

## 核心数据结构

```ts
// anchor.ts
export function annotatableElements(scope: HTMLElement): HTMLElement[]

// index.ts
private elementNavTargets: HTMLElement[] = []
private elementNavIndex = -1
private elementNavActive = false

// ui/element-focus.ts
export class ElementFocusRing {
  constructor(parent: ParentNode)
  show(el: HTMLElement): void
  hide(): void
  destroy(): void
}
```

## 模块设计

### anchor.ts

- `annotatableElements(scope)`：`querySelectorAll(ELEMENT_SELECTOR)` → `elementFromTarget` 归一化（img 在图内归到 figure）→ 去重 → 保持 DOM 顺序。
- 不在此处过滤尺寸；调用方决定是否跳过不可见元素。

### ui/element-focus.ts

- 图层 `.annot-element-focus`，`position: fixed`、`pointer-events: none`，z-index 低于 pin。
- `show(el)` 记录目标并 `schedule()`；`layout()` 用 `getBoundingClientRect` 写 transform/尺寸；元素断开或视口外时隐藏。
- 监听 window scroll（capture）与 resize；`ResizeObserver.observe(el)`（可用时）。
- `destroy()` 清理监听、定时器与节点。

### ui/ui.ts

- 构造 `ElementFocusRing(this.host.root)`。
- 暴露 `showElementFocus(el)`、`hideElementFocus()`；`destroy()` 释放。
- `isTypingTarget` 判定留在 index（同时覆盖 Shadow DOM 内输入框）。

### index.ts

- `onKeydown` 扩展：
  - 弹窗、抽屉、账号面板打开或输入中 → 不处理；
  - 导航中：Esc 退出、方向键移动、Enter 批注；
  - 非导航：`e` 进入（需 `supportsElements()`）。
- `startElementNav`：枚举可见目标；为空提示；否则索引 0、显示焦点框、滚动到中央、播报。
- `moveElementNav(delta)`：循环移动，更新焦点框与播报。
- `annotateElementNavTarget`：未登录开账号面板；否则保存 `savedElement`/`selectedQuote`，退出导航并打开编辑器。
- `stopElementNav`：隐藏焦点框、清空状态。
- `onPointerUp`、`setPage`、`destroy`、站点能力关闭时清空导航。
- 播报文案：`元素批注 i/n · label · 方向键切换，Enter 批注，Esc 退出`。

### i18n / styles

- 新增 `elementNavLabel`、`elementNavHint`、`elementNavEmpty`。
- `.annot-element-focus` 样式（accent 边框 + 半透明底）；`.annot-overlay-pin:focus-visible` 外描边。

### 示例页与 E2E

- `examples/plain-html/index.html` 增加 `pre > code` 与 `figure > img(data URI) + figcaption`，保持现有段落。
- `sdk/e2e/code-element.mjs`：
  1. 登录并等待 SDK ready；
  2. 在 `pre code` 内选中文本 → 工具条 → 发布 → `pre mark` 出现；刷新仍恢复；
  3. 按 `e`，断言焦点框出现且 aria-live 文案包含元素提示；方向键切换到 figure；Enter 打开编辑器并发布；pin 出现；刷新 pin 仍存在；
  4. 通过 API 创建不可恢复的元素锚点；打开抽屉点「重新定位」→ 点击 figure → pin/高亮恢复，API 锚点更新；
  5. 全部步骤打印并最终 `CODE/ELEMENT E2E PASS`。
- `package.json` 增加 `e2e:code-element`；README 增加运行说明。

## 模块交互

```text
keydown e → index.startElementNav → annotatableElements → ui.showElementFocus + announce
Arrow → ensureVisible + show + announce
Enter → savedElement + composer
Esc / pointerup / setPage → stopElementNav
E2E → 页面 + 服务 + Chrome
```

## 技术决策

| 决策点 | 选择 | 理由 |
| --- | --- | --- |
| 入口快捷键 | 单独 `e` | 与 `/`、`j`、`k` 一致，非输入态触发；不占用方向键 |
| 元素枚举 | 复用 elementFromTarget | 保证键盘与鼠标可批注范围一致 |
| 焦点呈现 | 独立 fixed 图层 | 不修改宿主 DOM，不受布局影响 |
| 播报 | 现有 aria-live | 不引入新无障碍基础设施 |
| E2E 运行 | 本机按需，不进 CI | 需要 Chrome 与服务/示例页，保持 CI 快速 |
| 元素重锚定 | 复用现有重定位流程 | 已有 orphan UI 与 API 分支 |

## 文件组织

```text
sdk/src/anchor.ts                 + annotatableElements
sdk/src/anchor.test.ts            + 枚举用例
sdk/src/index.ts                  + 键盘元素导航
sdk/src/i18n.ts                   + 导航文案
sdk/src/ui/element-focus.ts       + 焦点框
sdk/src/ui/ui.ts                  + 焦点框接线
sdk/src/ui/styles.css             + 焦点框与 pin 焦点样式
sdk/e2e/code-element.mjs          + 新 E2E
sdk/e2e/README.md                 + 运行说明
sdk/package.json                  + e2e:code-element
examples/plain-html/index.html    + 代码块与 figure
sdk/README.md                     + 快捷键说明
website/.../playground.md         + 键盘说明
```

## 测试方案

- `anchor.test.ts`：枚举去重（figure/img）、排除链接、DOM 顺序。
- E2E：代码批注、键盘元素批注、元素重锚定（本机 Chrome + 临时服务 + 示例页）。
- 回归：Go/Admin 保持全绿；SDK typecheck/test/build/verify。

## 自检

- F1–F5 → index/element-focus/anchor/i18n；F6 → E2E 脚本；F7 → README/Playground。
- N1–N4 由实现约束与脚本检查覆盖；AC1–AC7 对应上述验证。
