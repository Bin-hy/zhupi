# 批注标签与站点级开关 Tasks

## 文件清单

| 操作 | 文件 | 职责 |
| --- | --- | --- |
| 新建 | `internal/store/migrations/0005_site_annotation_settings.sql` | 站点三列 + `annotations.tags_json` |
| 修改 | `internal/domain/entities.go` | Site 配置字段、Annotation.Tags |
| 修改 | `internal/store/site_repo.go` | 站点三列读写 |
| 修改 | `internal/store/annotation_repo.go` | tags 读写与筛选 |
| 修改 | `internal/store/interfaces.go` | 接口与 Query 字段 |
| 修改 | `internal/service/site.go` | 配置归一化与默认值 |
| 修改 | `internal/service/annotation.go` | 站点校验、标签校验、tag 参数 |
| 修改 | `internal/service/moderation.go` | Brief.Tags |
| 修改 | `internal/httpapi/site_handlers.go` | 动态 capabilities |
| 修改 | `internal/httpapi/annotation_handlers.go` | tags/tag 参数 |
| 修改 | `internal/httpapi/server_test.go` | 新增端到端 API 用例 |
| 修改 | `admin/src/api/types.ts` | 新字段与输入类型 |
| 修改 | `admin/src/components/SiteFormDialog.vue` | 类型/元素/标签配置 |
| 修改 | `admin/src/views/ModerationView.vue` | 标签展示 |
| 修改 | `sdk/src/events.ts` | capabilities.tags / Annotation.tags |
| 修改 | `sdk/src/state.ts` | tagFilter |
| 修改 | `sdk/src/client.ts` | tag 参数 / tags |
| 修改 | `sdk/src/index.ts` | 标签筛选、提交、能力下发 |
| 修改 | `sdk/src/ui/ui.ts` | handlers / 能力同步 / tag change |
| 修改 | `sdk/src/ui/composer.ts` | 标签选择、类型裁剪 |
| 修改 | `sdk/src/ui/drawer.ts` | 标签展示与筛选 |
| 修改 | `sdk/src/i18n.ts` | 标签文案 |
| 修改 | `sdk/src/ui/styles.css` | 标签行/下拉样式 |
| 修改 | `sdk/src/ui/composer.test.ts` | 标签与类型裁剪用例 |
| 修改 | `sdk/src/ui/drawer.test.ts` | 标签展示/筛选用例 |
| 修改 | `sdk/src/state.test.ts` | tagFilter 初始值 |
| 修改 | `sdk/src/client.test.ts` | tag 参数 |
| 修改 | `website/.../api/annotations.md` | API 文档 |
| 修改 | `website/.../getting-started/concepts.md` | 概念文档 |
| 修改 | `website/.../playground.md` | 体验说明 |
| 修改 | `sdk/README.md` | SDK 说明 |

## T1 迁移与领域字段

**文件：** `internal/store/migrations/0005_site_annotation_settings.sql`、`internal/domain/entities.go`
**依赖：** 无
**步骤：**
1. 新增迁移：`sites.enabled_kinds`、`sites.element_annotations`、`sites.preset_tags`、`annotations.tags_json`，默认值保持现状。
2. `Site` 增加 `EnabledKinds []AnnotationKind`、`ElementAnnotations bool`、`PresetTags []string`。
3. `Annotation` 增加 `Tags []string`。
**验证：** `go build ./...` 通过；`go test ./internal/store/...` 迁移可用。

## T2 站点仓储

**文件：** `internal/store/site_repo.go`
**依赖：** T1
**步骤：**
1. `siteColumns` 增加三列；`scanSite` 解析 JSON/布尔并回填空数组。
2. `CreateSite`、`UpdateSite` 写入三列（空值写默认 JSON）。
**验证：** `go test ./internal/store/...` 通过。

## T3 批注仓储

**文件：** `internal/store/annotation_repo.go`、`internal/store/interfaces.go`
**依赖：** T1
**步骤：**
1. `annotationSelect` 增加 `a.tags_json`，扫描为 `[]string`。
2. 插入写入 `tags_json`；新增 `UpdateAnnotationTags` 并加入接口。
3. `AnnotationQuery.Tag` 与筛选条件（`json_each`）。
**验证：** `go test ./internal/store/...` 通过。

## T4 站点服务

**文件：** `internal/service/site.go`
**依赖：** T2
**步骤：**
1. 输入结构增加字段；创建默认五类全开、元素开、空标签。
2. 归一化类型（规范顺序、去重、非空）与预设标签（trim、去重、1–20 字、≤30）。
3. 更新时仅应用非 nil 字段。
**验证：** `go test ./internal/service/...` 通过（新增用例见 T7）。

## T5 批注服务

**文件：** `internal/service/annotation.go`、`internal/service/moderation.go`
**依赖：** T3、T4
**步骤：**
1. 输入增加 tags/tag；`Update`、`Resolve` 接收 `domain.Site`。
2. 创建/更新校验启用类型、元素开关、标签（≤5、1–20 字、去重、属于预设）。
3. `ListPage` 校验 tag 长度并传入仓储。
4. 审核 Brief 增加 Tags。
**验证：** `go test ./internal/service/...` 通过。

## T6 HTTP 层

**文件：** `internal/httpapi/site_handlers.go`、`internal/httpapi/annotation_handlers.go`
**依赖：** T5
**步骤：**
1. `site-config` 的 capabilities 读取站点配置：kinds、anchorTypes、tags。
2. 批注创建/更新解析 tags，列表解析 tag；Update/Resolve 传站点。
**验证：** `go build ./...` 通过。

## T7 Go 测试

**文件：** `internal/httpapi/server_test.go`
**依赖：** T6
**步骤：**
1. 站点测试辅助默认元素开启，避免既有元素用例回归。
2. 新增：默认 capabilities；更新站点后 capabilities 变化；标签创建/筛选；非法标签 400；禁用类型/元素返回 400；`tag=` 非法长度 400。
**验证：** `go test ./...` 全绿。

## T8 管理后台

**文件：** `admin/src/api/types.ts`、`admin/src/components/SiteFormDialog.vue`、`admin/src/views/ModerationView.vue`
**依赖：** T6
**步骤：**
1. 类型增加站点配置、批注标签。
2. 站点表单加入类型多选（至少一个）、元素开关、预设标签（allow-create，前端限长限量）。
3. 审核列表/详情/父批注展示标签。
**验证：** `cd admin && npm run typecheck && npm test` 通过。

## T9 SDK 数据层

**文件：** `sdk/src/events.ts`、`state.ts`、`client.ts`
**依赖：** T6
**步骤：**
1. 类型增加 `Capabilities.tags`、`Annotation.tags`、`tagFilter`。
2. 列表接口增加 tag 参数；创建输入增加 tags。
**验证：** `cd sdk && npm run typecheck` 通过。

## T10 SDK 编排

**文件：** `sdk/src/index.ts`、`sdk/src/ui/ui.ts`、`sdk/src/i18n.ts`
**依赖：** T9
**步骤：**
1. `loadList` 传 tag、新增 `changeTag`、页面切换重置。
2. 提交时携带 tags；UI handlers 增加 `onTagChange` 与 tags 参数。
3. `setState` 把 capabilities 下发给 Composer；渲染时同步标签筛选。
4. 增加标签文案。
**验证：** typecheck 通过。

## T11 Composer 标签与类型裁剪

**文件：** `sdk/src/ui/composer.ts`、`sdk/src/ui/styles.css`
**依赖：** T10
**步骤：**
1. 新增标签行与按钮，最多选 5 个，`aria-pressed`，`open` 时清空。
2. `setKinds` 隐藏未启用类型，`open` 默认第一个可用类型。
3. `setTags` 重建标签按钮，空列表隐藏；`tags()` 返回预设顺序。
**验证：** `npx vitest run src/ui/composer.test.ts` 通过。

## T12 Drawer 标签展示与筛选

**文件：** `sdk/src/ui/drawer.ts`
**依赖：** T10
**步骤：**
1. 类型下拉只列启用类型。
2. 新增标签下拉（全部 + 预设），`data-role="tag"`。
3. 卡片展示标签徽章。
**验证：** `npx vitest run src/ui/drawer.test.ts` 通过。

## T13 SDK 测试

**文件：** `sdk/src/ui/composer.test.ts`、`sdk/src/ui/drawer.test.ts`、`sdk/src/state.test.ts`、`sdk/src/client.test.ts`
**依赖：** T11、T12
**步骤：**
1. Composer：类型裁剪、标签上限、`tags()` 顺序。
2. Drawer：标签展示、筛选选项。
3. state/client：tagFilter 与 tag 参数。
**验证：** `cd sdk && npm test` 全绿。

## T14 文档

**文件：** `website/src/content/docs/api/annotations.md`、`getting-started/concepts.md`、`playground.md`、`sdk/README.md`
**依赖：** T6、T12
**步骤：**
1. 补充 site-config capabilities、站点配置字段、tags 参数与校验。
2. 说明关闭元素/类型的行为与标签筛选。
**验证：** grep 新增字段均命中。

## T15 全量验证与交付

**文件：** 本目录 checklist
**依赖：** T7、T8、T13、T14
**步骤：**
1. 运行 Go、SDK、admin 全量检查。
2. 按 checklist 记录证据。
3. 提交并推送新分支，创建 PR，处理 CI。
**验证：** 三类检查全绿；PR CI 通过。

## 执行顺序

```text
T1 → T2 → T4 → T5 → T6 → T7
  └→ T3 ─┘        ├→ T8
                  └→ T9 → T10 → {T11 → T13, T12 → T13} → T14 → T15
```
