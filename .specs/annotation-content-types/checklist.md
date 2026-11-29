# 扩展批注内容类型 · Checklist

> 状态：Phase 1 已实现；SDK 已验证，Go 侧因本机无工具链未验证
> 输入：`.specs/annotation-content-types/spec.md`、`plan.md`、`task.md`
> 原则：优先用命令与行为验证；本机缺少工具链时明确标注「未验证」。

## A. 构建与静态检查

- [ ] `gofmt -l .` 无输出（未验证：本机无 Go）
- [ ] `go vet ./...` 通过（未验证：本机无 Go）
- [ ] `go test ./...` 通过（未验证：本机无 Go；已新增 Go 测试）
- [x] `cd sdk && npm run typecheck` 通过
- [x] `cd sdk && npm test` 通过（12 个文件 / 49 个用例）
- [x] `cd sdk && npm run build` 产出 ESM/IIFE

## B. 数据库迁移

> 后端行为已有 `TestAnnotationKindAndCodeAnchor` 覆盖，但本机无 Go 环境，未实际运行。

- [ ] 全新数据库迁移到 `0004` 后 `annotations.kind` 存在且默认 `note`（未运行）
- [ ] 旧数据库升级后历史批注 `kind = note`（未运行）
- [ ] 创建批注写入指定 kind（测试已写，未运行）
- [ ] PATCH 可更新 kind（测试已写，未运行）
- [ ] 非法 kind 返回 400（测试已写，未运行）
- [ ] 跨站点 PATCH kind 返回 404（沿用 `TestUpdateAnnotationAnchor` 的跨站点用例；kind 专项未补）

## C. 代码批注

- [ ] 同一 `<pre>` 内选中多行可弹出批注工具条（DOM 层已支持，未做浏览器手测）
- [x] 跨两个 `<pre>` 的选区不显示工具条（`classifySelection` 单测）
- [x] 正文跨入/跨出 `<pre>` 的选区不显示工具条（单测）
- [ ] 代码选区允许单字符（非空白）（`currentRange` 逻辑，未单测）
- [x] 生成的 anchor 含 `type: "text"` 与 `code.blockIndex/language/lineStart/lineEnd/blockHash`
- [x] `code` 的 quote 在块内生成，prefix/suffix 不跨块
- [x] 刷新后同一代码块内高亮恢复
- [ ] 代码块整体替换后标记 orphan（逻辑上有 hash→下标→null，未单测）
- [x] 仅其他行变化时，原行仍能恢复（按块内 quote 匹配）
- [ ] `pre mark.annot-mark` 无 padding / 圆角 / 阴影，横向滚动正常（样式已写，未浏览器手测）
- [ ] 抽屉引用区显示 `ts · L12–L18` 或「代码」（未浏览器手测）

## D. 批注类型

- [x] 编辑器默认 `note`
- [x] 可选择 question/suggestion/correction/praise
- [x] 键盘可切换类型，`aria-checked` 正确
- [x] 创建请求包含 kind（代码路径已接；HTTP 往返测试未运行）
- [ ] 抽屉卡片显示类型徽章（实现完成，未浏览器手测）
- [x] 未知/缺失 kind 按 note 展示（`setKind` / drawer 回退）
- [ ] 旧服务端忽略 kind 时创建仍成功（按协议应成功，未联调）

## E. 围栏代码

- [x] ```ts 围栏渲染为 `<pre class="annot-code"><code>` 
- [x] 围栏内 `**bold**`、`` `code` ``、`<script>` 不被解释
- [x] 语言标签只保留允许字符
- [x] 未闭合围栏按普通文本展示
- [ ] 围栏代码在抽屉内横向滚动，不撑破布局（样式已写，未浏览器手测）
- [x] 行内代码/链接/粗体/删除线/换行行为不变（原有用例通过）

## F. 兼容性

- [x] 旧 `anchor_json`（无 `type`）正常高亮
- [x] 旧 `anchor_json`（无 `code`）正常高亮
- [ ] 旧 SDK 读取新批注不崩溃（协议上多字段可忽略，未联调）
- [ ] 新 SDK 连接旧服务端时普通批注正常（未联调）
- [ ] 新 SDK 连接旧服务端时 kind 丢失但不报错（未联调）

## G. 回归

- [ ] 文本批注创建/高亮/刷新恢复
- [ ] orphan 重定位
- [ ] 回复、解决、删除
- [ ] 审核队列与筛选项计数
- [ ] 深链接定位
- [ ] 搜索（含代码片段 quote_exact）
- [ ] 文档中不再出现「代码块是故意排除的」
