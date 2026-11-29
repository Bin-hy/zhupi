# 扩展批注内容类型 · Tasks

> 状态：Phase 1 已实现（SDK typecheck/test/build 通过；Go 侧本机无工具链，未编译未运行）
> 输入：`.specs/annotation-content-types/spec.md`、`.specs/annotation-content-types/plan.md`
> 说明：Phase 2/3 仅列方向，不进入本轮任务编号。

## Phase 1 文件清单

### 后端（修改 / 新增）

| 文件 | 改动 |
|---|---|
| `internal/domain/enums.go` | 新增 `AnnotationKind` 与 `Valid()` |
| `internal/domain/entities.go` | `Anchor.Type`、`CodeContext`、`Annotation.Kind` |
| `internal/store/migrations/0004_annotation_kind.sql` | 新增 `kind` 列 |
| `internal/store/annotation_repo.go` | 读写 `kind`，新增 `UpdateAnnotationKind` |
| `internal/store/interfaces.go` | 接口增加 `UpdateAnnotationKind` |
| `internal/service/annotation.go` | kind 默认/校验/更新；anchor type/code 校验 |
| `internal/httpapi/annotation_handlers.go` | 创建与 PATCH 接受 `kind` |
| `internal/service/annotation_test.go` 等 | 补充校验与更新测试 |

### SDK

| 文件 | 改动 |
|---|---|
| `sdk/src/events.ts` | `AnchorType`、`CodeContext`、`AnnotationKind`、`Annotation.kind` |
| `sdk/src/client.ts` | `CreateAnnotationInput.kind` |
| `sdk/src/anchor.ts` | 移除 `pre` 排除、`classifySelection`、代码上下文、块内定位、代码高亮样式 |
| `sdk/src/index.ts` | 选区分类、`submitAnnotation(text, kind)`、`describeSelection` 空值处理 |
| `sdk/src/ui/composer.ts` | 类型选择器 |
| `sdk/src/ui/ui.ts` | `onSubmit(text, kind)` |
| `sdk/src/ui/drawer.ts` | kind 徽章、代码语言/行号 |
| `sdk/src/ui/styles.css` | kind 选择器与徽章、`.annot-code` |
| `sdk/src/utils/rich.ts` | 围栏代码块 |
| `sdk/src/i18n.ts` | kind / 代码文案 |
| `sdk/src/anchor.test.ts` | 代码选区/锚点/恢复测试 |
| `sdk/src/utils/rich.test.ts` | 围栏代码测试 |

### 文档

| 文件 | 改动 |
|---|---|
| `website/src/content/docs/playground.md` | 删除「代码块故意排除」，改为代码批注说明 |
| `website/src/content/docs/getting-started/concepts.md` | 补充 anchor.type/code、kind |
| `website/src/content/docs/api/annotations.md` | 补充 kind 字段与代码锚点示例 |
| `sdk/README.md` | 代码批注与类型说明 |

---

## T01 领域模型

**文件：** `internal/domain/enums.go`、`entities.go`
**依赖：** 无
**步骤：**
1. 新增 `AnnotationKind` 常量与 `Valid()`。
2. `Anchor` 增加 `Type string`、`Code *CodeContext`。
3. `Annotation` 增加 `Kind AnnotationKind`。
4. `CodeContext` 字段与 JSON tag 按 plan 定义。

**验证：** `go build ./...`（或 CI）。

## T02 迁移与仓储

**文件：** `internal/store/migrations/0004_annotation_kind.sql`、`annotation_repo.go`、`interfaces.go`
**依赖：** T01
**步骤：**
1. 新增迁移，`kind` 默认 `note`。
2. `annotationSelect`、`scanAnnotationRow`、`CreateAnnotation` 增加 `kind`。
3. 新增 `UpdateAnnotationKind`，站点/ID 不匹配返回 `ErrNotFound`。
4. 接口同步。

**验证：** 迁移后旧数据 kind=`note`；创建/读取/更新 kind 正确。

## T03 服务层校验

**文件：** `internal/service/annotation.go`
**依赖：** T01、T02
**步骤：**
1. `CreateAnnotationInput.Kind`；空值默认 `note`，非法值返回 `validation_error`。
2. `UpdateAnnotationInput.Kind *domain.AnnotationKind`；与 status/anchor 至少一项。
3. `validateAnchor` 校验 type：
   - `""` 归一化为 `text`；
   - 仅接受 `text`，其他返回 `validation_error`；
   - `code` 的 `blockIndex >= 0`、`lineStart/lineEnd >= 0`、`language` ≤ 32、`blockHash` 长度/字符合法。
4. 更新时同步 kind。

**验证：** service 单测：默认值、非法 kind、非法 anchor type/code、PATCH kind 权限。

## T04 HTTP 字段

**文件：** `internal/httpapi/annotation_handlers.go`
**依赖：** T03
**步骤：**
1. `createAnnotationRequest` 增加 `Kind string`。
2. `patchAnnotationRequest` 增加 `Kind *string`，转换为 domain 类型。
3. 创建/更新请求透传。

**验证：** httptest：POST/PATCH kind 往返；非法 kind 400。

## T05 SDK 类型与客户端

**文件：** `sdk/src/events.ts`、`client.ts`
**依赖：** 无
**步骤：**
1. 增加 `AnchorType`、`CodeContext`、`AnnotationKind`。
2. `Anchor` 增加 `type?`、`code?`；`Annotation` 增加 `kind?`。
3. `CreateAnnotationInput` 增加 `kind?`。

**验证：** `npm run typecheck`。

## T06 选区分类与锚点

**文件：** `sdk/src/anchor.ts`
**依赖：** T05
**步骤：**
1. `EXCLUDE_SELECTOR` 移除 `pre`。
2. 新增 `SelectionTarget`、`classifySelection`。
3. `describeSelection` 返回 `Anchor | null`，代码锚点生成 `code` 上下文与块内 quote。
4. `highlightAnnotations` 按 `anchor.code` 选择 root，块哈希/下标/逐块回退。
5. 增加 FNV-1a、语言提取、行号计算辅助。
6. `injectMarkStyles` 增加 `pre/code mark` 覆盖。

**验证：** Vitest：单块允许、跨块拒绝、混合拒绝、行号/哈希、刷新恢复、旧 anchor 无 type。

## T07 编排接入

**文件：** `sdk/src/index.ts`
**依赖：** T06
**步骤：**
1. `currentRange()` 使用 `classifySelection`；代码选区允许 1 字符。
2. `submitAnnotation(text, kind)`：`describeSelection` 为空时报错；创建请求带 kind。
3. 重定位同样处理 `describeSelection` 空值。
4. 工具条逻辑不变。

**验证：** 单测/mock：代码选区创建传 kind/code；空锚点提示错误。

## T08 类型选择器与徽章

**文件：** `sdk/src/ui/composer.ts`、`ui.ts`、`drawer.ts`、`styles.css`、`i18n.ts`
**依赖：** T05、T07
**步骤：**
1. Composer 增加 `kind-row` 与 `kind()`；键盘/aria。
2. `UIHandlers.onSubmit(text, kind)`；两处提交路径更新。
3. Drawer 增加 kind 徽章与代码语言/行号。
4. 样式与 i18n 补齐。

**验证：** jsdom 单测：默认 note、切换 kind、提交携带；drawer 未知 kind 回退 note。

## T09 围栏代码

**文件：** `sdk/src/utils/rich.ts`、`ui/styles.css`、`utils/rich.test.ts`
**依赖：** 无
**步骤：**
1. 先提取围栏并转义，再走行内规则。
2. 语言白名单，未闭合围栏按文本。
3. `.annot-code` 样式。

**验证：** Vitest：围栏内容不解释 Markdown/HTML；语言 class 合法；未闭合回退。

## T10 文档与回归

**文件：** 文档四件套
**依赖：** T01–T09
**步骤：**
1. 更新 playground / concepts / api / SDK README。
2. 运行可用的构建/测试命令并记录结果。
3. 若本机缺少 Go 工具链，记录未验证项。

**验证：** 文档无「代码块故意排除」表述；已有测试用例不回归。

### T10 验证记录（2026-11-29）

- `cd sdk && npm run typecheck`：通过
- `cd sdk && npm test`：通过，12 个测试文件 / 49 个用例
- `cd sdk && npm run build`：通过，产出 `dist/zhupi.esm.js`、`dist/zhupi.js`
- Go：本机未安装 Go 工具链，`go build/vet/test` 均未执行；已补
  `TestAnnotationKindAndCodeAnchor`（默认 kind、代码锚点往返、PATCH kind、非法 kind、
  非法 anchor type、非法行号区间），需在有 Go 的环境运行确认。
- 额外修复：`dom-anchor-text-position` 在引用恰好结束于 root 文本末尾时会抛错
  （单行代码块常见），SDK 通过临时哨兵节点重试并收回 end，已由代码块测试覆盖。

---

## Phase 2 / 3（不在本轮）

- 元素锚点 + 覆盖层 + 元素批注模式；
- 建议修订 diff；
- 标签、kind 服务端筛选；
- 图片上传 / region 选择 / 通知。
