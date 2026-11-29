# 元素级批注与类型增强 · Tasks

> 状态：实现完成，待完整构建验证
> 输入：`.specs/element-anchors/spec.md`、`plan.md`

## ✅ T01 数据模型与校验

**文件：** `internal/domain/entities.go`、`internal/service/annotation.go`

- `Anchor.Quote` 改为 `*QuoteSelector`，新增 `ElementSelector` 与 `Selector`。
- `normalizeAnchorType` 接受 `element`。
- `validateAnchor` 按 type 分支：
  - text：quote 非空、exact 1–2000；
  - element：selector 非空、label 1–200、css/tag/fingerprint/src/alt 长度与字符校验；
  - 其他 type：400。
- Create/Update 写 `quote_exact`：text 用 exact，element 用 label。

**验证：** 现有文本测试不回归；新增元素锚点 201/400 用例。

## ✅ T02 kind 列表筛选

**文件：** `internal/store/interfaces.go`、`annotation_repo.go`、`service/annotation.go`、`httpapi/annotation_handlers.go`

- `AnnotationQuery.Kind`；非空且合法时追加 `a.kind = ?`。
- `ListInput.Kind`；`?kind=` 解析、`all`/空视为不筛选、非法 400。
- SDK `client.listAnnotations` 增加 kind 参数。

**验证：** httptest：按 kind 过滤、非法 kind 400、计数不因 kind 改变。

## ✅ T03 capabilities

**文件：** `internal/httpapi/site_handlers.go`、`sdk/src/events.ts`

- 返回 `capabilities.anchorTypes/kinds/attachments`。
- SDK `SiteConfig.capabilities?`；`start()` 计算 `supportsElements`。

**验证：** site-config 测试；旧响应无 capabilities 时 SDK 不启用元素。

## ✅ T04 元素描述与恢复

**文件：** `sdk/src/anchor.ts`

- `isElementAnchor`、`elementFromTarget`、`describeElement`、`elementLabel`、`cssPath`、`fingerprint`。
- `resolveElement` 打分恢复；`resolveElementAnnotations`。
- `highlightAnnotations` 跳过元素锚点。
- `sortByDocumentOrder` 支持元素目标与 orphan 排序。

**验证：** 单测：css 命中、fingerprint 命中、src/alt 兜底、删除后 orphan、重排后恢复。

## ✅ T05 覆盖层

**文件：** `sdk/src/ui/overlay.ts`、`styles.css`、`ui.ts`

- 轮廓 + pin；`data-action="focus"`；active 状态。
- rAF 合并 scroll capture / resize / ResizeObserver。
- `sync` 增删 DOM；`focus(id)` 返回目标元素。

**验证：** jsdom 单测 pin 数量、focus 回调、隐藏不可见元素。

## ✅ T06 点击创建与重锚

**文件：** `sdk/src/index.ts`、`ui/toolbar.ts`、`ui/ui.ts`

- 新状态 `savedElement`、`elementTargets`。
- click 优先级：UI → mark → 重锚 → 文本选区 → 元素。
- 工具条元素文案；composer 引用 label。
- 提交按元素/文本分支；元素重锚复用 `applyRelocationAnchor`。
- 页面切换清理 savedElement。

**验证：** 单测/手测：点击 figure 创建；有选区不触发；链接内不触发。

## ✅ T07 深链接与导航

**文件：** `sdk/src/index.ts`、`ui/ui.ts`

- `focus(id)` 元素分支：滚动目标元素、高亮 pin、闪烁轮廓。
- `j/k` 对元素批注生效。
- 页面加载后的 pending deep link 正确聚焦元素。

**验证：** 单测 deeplink 现有用例；手测元素深链接。

## ✅ T08 kind 高亮与筛选 UI

**文件：** `sdk/src/state.ts`、`ui/drawer.ts`、`ui/ui.ts`、`index.ts`、`styles.css`、`i18n.ts`

- 高亮 `<mark data-kind>` + 颜色。
- 抽屉 kind 下拉；`state.kindFilter`；请求参数。
- 元素/文本均生效；清空为全部。

**验证：** 单测筛选状态；手测颜色与请求。

## ✅ T09 代码批注补齐

**文件：** `sdk/src/ui/drawer.ts`、`i18n.ts`、`anchor.test.ts`、`index.ts`

- 代码批注复制按钮「复制代码」。
- 混合/跨块选区提示（2s 节流）。
- 补 CRLF/Tab/重复片段/末尾无换行测试。

**验证：** Vitest 全绿。

## ✅ T10 审核后台

**文件：** `admin/src/api/types.ts`、`views/ModerationView.vue`、`styles/index.css`

- `Annotation.kind`、`AnnotationBrief.kind`。
- 列表与详情显示 kind 徽章；父批注摘要同样展示。

**验证：** `admin` typecheck/build（若依赖可安装）。

## ✅ T11 文档与回归

- 更新 API、概念、Playground、SDK README。
- 运行 SDK typecheck/test/build；运行 admin typecheck（可用时）。
- Go 工具链不可用时记录未验证项。

## 后续

- tags、proposedText/diff、附件、region、站点级开关。

## 验证记录

- SDK：`npm run typecheck` 通过；`npm test -- --run` 14 个文件 / 58 个用例通过（含元素锚点、覆盖层、工具条、CRLF、重复片段、src/alt 变化恢复）；`npm run build` 与 `npm run verify` 通过。
- 元素锚点：同一 `figure` 在图注/位置变化后可通过 css + fingerprint + src/alt 恢复；删除目标后进入 orphan。
- 覆盖层：jsdom 验证虚框/图钉、pin 点击、视口外隐藏与销毁。
- kind：`?kind=` 服务端过滤、`data-kind` 高亮、抽屉下拉与审核后台徽章已接通。
- Go：本机无 Go 工具链，`go test ./...` 未执行；需在 Go 环境补跑。
- Admin：`npm run typecheck`、`npm test`（8 用例）、`npm run build` 均通过。
