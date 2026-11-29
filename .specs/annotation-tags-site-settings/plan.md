# 批注标签与站点级开关 Plan

## 架构概览

在现有「站点配置 → SDK 能力声明 → 批注创建/列表」链路上做增量扩展，不引入新服务。

- **站点配置**：`sites` 表增加启用类型、元素批注开关、预设标签；`SiteService` 负责归一化与校验；管理后台站点表单负责编辑。
- **批注标签**：`annotations.tags_json` 保存标签数组；`AnnotationService` 按站点预设校验；`Store` 用 SQLite JSON1 做单标签筛选。
- **能力声明**：`site-config` 的 `capabilities` 改为读取站点配置（kinds / anchorTypes / tags），SDK 据此裁剪编辑器与筛选入口。
- **服务端约束**：创建/更新时拒绝禁用类型与禁用元素锚点；历史数据不受影响。

## 核心数据结构

### Go

```go
type Site struct {
    // ...现有字段
    EnabledKinds       []AnnotationKind `json:"enabledKinds"`
    ElementAnnotations bool             `json:"elementAnnotations"`
    PresetTags         []string         `json:"presetTags"`
}

type Annotation struct {
    // ...现有字段
    Tags []string `json:"tags"`
}

type CreateSiteInput struct {
    // ...现有字段
    EnabledKinds       []AnnotationKind
    ElementAnnotations *bool
    PresetTags         []string
}

type UpdateSiteInput struct {
    // ...现有字段
    EnabledKinds       *[]AnnotationKind
    ElementAnnotations *bool
    PresetTags         *[]string
}

type CreateAnnotationInput struct {
    // ...现有字段
    Tags []string
}

type UpdateAnnotationInput struct {
    // ...现有字段
    Tags *[]string
}

type ListInput struct {
    // ...现有字段
    Tag string
}

type AnnotationQuery struct {
    // ...现有字段
    Tag string
}
```

### TypeScript

```ts
export type Capabilities = {
  anchorTypes?: AnchorType[]
  kinds?: AnnotationKind[]
  tags?: string[]
  attachments?: boolean
}

export type Annotation = {
  // ...现有字段
  tags?: string[]
}

export type SDKState = {
  // ...现有字段
  tagFilter: string
}
```

### 数据库（迁移 0005）

```sql
ALTER TABLE sites ADD COLUMN enabled_kinds TEXT NOT NULL DEFAULT '["note","question","suggestion","correction","praise"]';
ALTER TABLE sites ADD COLUMN element_annotations INTEGER NOT NULL DEFAULT 1;
ALTER TABLE sites ADD COLUMN preset_tags TEXT NOT NULL DEFAULT '[]';
ALTER TABLE annotations ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';
```

## 模块设计

### SiteService（`internal/service/site.go`）

**职责：** 校验并归一化站点配置。

- `CreateSiteInput` 新增可选字段；创建时缺省为五类全开、元素开启、无预设标签。
- `UpdateSiteInput` 用指针区分「未传」与「传空」；仅对非 nil 字段更新。
- 归一化规则：
  - `EnabledKinds`：按 note/question/suggestion/correction/praise 规范顺序去重；为空或含非法值报 400。
  - `PresetTags`：trim、去重、每个 1–20 字、最多 30 个；空数组表示关闭标签。
- 未配置（历史/测试零值）时由服务端辅助函数回退为五类全开、元素开启。

### SiteStore（`internal/store/site_repo.go`）

- `siteColumns` 增加三列；`scanSite` 反序列化 JSON 与布尔位。
- `CreateSite` / `UpdateSite` 写入三列；空值写入默认 JSON。
- 解析失败视为内部错误，不静默吞掉。

### AnnotationService（`internal/service/annotation.go`）

**职责：** 按站点配置校验批注，并处理标签筛选参数。

- `Create`：kind 必须在站点启用集合内；元素锚点在站点关闭元素批注时返回 400；标签按站点预设校验。
- `Update` 签名改为接收 `domain.Site`；kind/anchor/tags 分别按站点配置校验。
- `Resolve` 透传站点配置。
- `ListPage`：`tag` 参数 trim 后 1–20 字，否则 400；未知但合法标签返回空结果（不做预设成员校验）。
- 标签校验：最多 5 个、每个 1–20 字、去重后与预设逐项匹配；重复项直接 400。

### AnnotationStore（`internal/store/annotation_repo.go`）

- `annotationSelect` 增加 `a.tags_json`；扫描后反序列化为 `[]string`，空值为 `[]`。
- 插入写入 `tags_json`；新增 `UpdateAnnotationTags` 并加入 `AnnotationRepo`。
- `ListAnnotations` 增加标签条件：
  ```sql
  EXISTS (SELECT 1 FROM json_each(a.tags_json) WHERE json_each.value = ?)
  ```
- 审核父批注摘要 `AnnotationBrief` 增加 `Tags`。

### HTTP API（`internal/httpapi`）

- `site-config` 的 `capabilities`：
  - `kinds` = 生效的启用类型；
  - `anchorTypes` 元素开启时为 `["text","element"]`，否则 `["text"]`；
  - `tags` = 预设标签；
  - `attachments` 仍为 false。
- 创建/更新批注接受 `tags`；列表接受 `tag`。
- 管理员站点创建/更新沿用 JSON 字段 `enabledKinds` / `elementAnnotations` / `presetTags`。

### 管理后台（`admin/src`）

- `api/types.ts`：`Site`、`Annotation`、`AnnotationBrief` 增加新字段；站点输入增加可选配置。
- `SiteFormDialog.vue`：
  - 类型多选（至少一个，提交前校验）；
  - 元素批注开关；
  - 预设标签多选可创建（`el-select` allow-create），前端限制 20 字与 30 个；
  - 创建与编辑都提交这三项。
- `ModerationView.vue`：批注行、评论父批注、上下文详情展示标签。

### SDK（`sdk/src`）

- `events.ts`：`Capabilities.tags`、`Annotation.tags`。
- `state.ts`：`tagFilter: ''`。
- `client.ts`：列表增加 `tag` 参数；创建输入增加 `tags`。
- `index.ts`：
  - `loadList` 传递 `tagFilter`；新增 `changeTag`；
  - 创建批注提交 `tags`；
  - 页面切换重置 `tagFilter`；
  - 将能力交给 UI（`ui.setCapabilities`）。
- `ui/ui.ts`：
  - 构造与快捷键提交路径传递 `tags`；
  - `setState` 同步把 `capabilities.kinds/tags` 交给 Composer；
  - `onDrawerChange` 处理 `data-role="tag"`。
- `ui/composer.ts`：
  - 新增标签行（复用 `kind-row` 样式），标签按钮 `aria-pressed`，最多选 5 个；
  - `setKinds` 隐藏未启用类型，`open` 时默认第一个启用类型；
  - `setTags` 根据预设重建按钮，空列表隐藏该行；
  - `tags()` 返回按预设顺序排列的已选标签。
- `ui/drawer.ts`：
  - 类型下拉只列启用类型；
  - 新增标签下拉（`data-role="tag"`，全部 + 预设）；
  - 卡片展示标签。
- `i18n.ts`：标签相关文案。
- `styles.css`：标签行与下拉的少量样式（优先复用现有类）。

### 文档

`website` 的 API、概念、Playground 与 `sdk/README.md` 同步站点配置、标签录入/筛选与关闭元素的降级行为。

## 模块交互

```text
管理员表单 → PATCH /admin/sites/{id} → SiteService 归一化 → sites 行
SDK 启动 → GET /site-config → capabilities(kinds/anchorTypes/tags) → Composer/Drawer 裁剪
作者提交 → POST /annotations(tags) → AnnotationService 校验（站点配置）→ annotations.tags_json
读者筛选 → GET /annotations?tag= → Store JSON1 条件 → 列表
```

## 文件组织

```text
internal/domain/entities.go              + Site 配置字段 / Annotation.Tags
internal/store/migrations/0005_*.sql     + 站点三列与 tags_json
internal/store/site_repo.go              + 三列读写
internal/store/annotation_repo.go        + tags 读写 / 标签筛选
internal/store/interfaces.go             + UpdateAnnotationTags / Query.Tag
internal/service/site.go                 + 配置归一化
internal/service/annotation.go           + 站点校验 / 标签校验
internal/service/moderation.go           + Brief.Tags
internal/httpapi/site_handlers.go        + 动态 capabilities
internal/httpapi/annotation_handlers.go  + tags/tag 参数
internal/httpapi/*_test.go               + 覆盖
admin/src/api/types.ts                   + 新字段
admin/src/components/SiteFormDialog.vue  + 配置表单
admin/src/views/ModerationView.vue       + 标签展示
sdk/src/events.ts                        + capabilities.tags / tags
sdk/src/state.ts                         + tagFilter
sdk/src/client.ts                        + tag 参数 / tags
sdk/src/index.ts                         + 标签筛选与提交
sdk/src/ui/ui.ts                         + 能力下发 / 标签 change
sdk/src/ui/composer.ts                   + 标签选择 / 类型裁剪
sdk/src/ui/drawer.ts                     + 标签展示与筛选
sdk/src/i18n.ts / styles.css             + 文案与样式
website/.../api/annotations.md           + 文档
website/.../getting-started/concepts.md  + 文档
website/.../playground.md                + 文档
sdk/README.md                            + 文档
```

## 技术决策

| 决策点 | 选择 | 理由 |
| --- | --- | --- |
| 标签存储 | `annotations.tags_json` + SQLite JSON1 查询 | 与 anchor 的 JSON 存储一致，避免新建关联表与多查询 |
| 站点配置存储 | `sites` 三列 | 配置天然属于站点，读取站点时一次取全 |
| 更新语义 | 新字段用指针，未传即不改 | 兼容旧管理端与部分更新 |
| 标签筛选 | 单标签、SQL 条件 | 满足验收，避免多选组合复杂度 |
| 未知标签 | 返回空结果而非 400 | 筛选是读操作，预设移除后仍可从旧链接筛选（空） |
| 禁用类型/元素 | 只限制新建与更新，不隐藏历史数据 | 避免数据“消失”，符合兼容要求 |
| 标签校验 | 拒绝重复/非预设/超量，不静默过滤 | 行为可预期，错误可反馈 |
| JSON1 兼容 | modernc sqlite 内置支持 | 已在依赖中，测试直接覆盖 |

## 测试方案

- Go：站点配置默认值与归一化、动态 capabilities、标签创建/更新/筛选、禁用类型与元素拒绝、迁移后旧站点默认值。
- SDK：Composer 类型裁剪与标签上限、Drawer 标签展示/筛选、state/client 参数、现有用例回归。
- Admin：`vue-tsc` 与现有单测；表单逻辑通过类型检查与构建验证。
- 文档：grep 校验新增字段与参数出现。

## 自检

- F1→SiteService/SiteFormDialog；F2→site-config/SDK 能力；F3→AnnotationService/Store/Composer；F4→ListPage/Store/Drawer；F5→Drawer/Moderation；F6→Create/Update；F7→文档。
- N1–N5 分别由迁移默认值、纯文本展示、SQL 条件、三类测试覆盖。
