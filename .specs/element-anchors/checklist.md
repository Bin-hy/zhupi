# 元素级批注与类型增强 · Checklist

> 状态：实现完成；自动验证见标注，其余待手测/Go 环境
> 原则：能用命令验证的必须记录结果；缺工具链的明确标注「未验证」。

## A. 构建与静态检查

- [ ] `go vet ./...`（未验证：本机无 Go）
- [ ] `go test ./...`（未验证：本机无 Go；元素/kind 用例已补）
- [x] `cd sdk && npm run typecheck`（通过）
- [x] `cd sdk && npm test`（14 文件 / 58 用例通过）
- [x] `cd sdk && npm run build`（通过；`npm run verify` 包内容/消费者安装/类型通过）
- [x] `cd admin && npm run typecheck`（通过；`npm test` 8 用例、`npm run build` 通过）

## B. 服务端锚点

- [ ] 文本锚点创建/更新行为不变
- [ ] `type=element` + 合法 selector 返回 201 且 `quoteExact=label`
- [ ] 元素锚点响应不含 `quote`
- [ ] 缺 selector / label 为空 / 非法 tag / 非法 fingerprint 返回 400
- [ ] 旧数据 `anchor_json` 无 type 仍按 text
- [ ] 跨站点 PATCH 元素锚点 404

## C. kind 筛选

- [ ] `?kind=suggestion` 只返回该类型
- [ ] `kind=all` 或空返回全部
- [ ] 非法 kind 返回 400
- [ ] kind 筛选与 filter/sort/q/分页组合正常
- [ ] counts 不因 kind 改变

## D. 元素选择与锚点

- [ ] 点击 img/figure/table/pre/.mermaid/.katex 弹出工具条（已实现，待手测）
- [x] 点击链接内元素不触发（单测）
- [ ] 存在文本选区时不触发元素
- [x] label 优先级：figcaption/alt/caption/首行/可见文本（单测覆盖 figure/alt）
- [ ] css 路径相对 selectRoot 且可用
- [ ] fingerprint 不含 locale 兜底词

## E. 恢复与 orphan

- [x] CSS 命中恢复（单测）
- [x] 元素移动（CSS 路径变化）后 fingerprint 恢复（单测）
- [x] src/alt 变化但内容一致仍恢复（单测：css+label 达标）
- [x] 元素删除后 orphan（单测）
- [x] 多候选时选择最高分（单测：decoy 同标签）
- [ ] orphan 可通过点击元素重锚

## F. 覆盖层

- [x] 每个已恢复元素一个轮廓 + pin（jsdom）
- [x] pin 点击聚焦对应批注（jsdom）
- [ ] 滚动 / resize / 抽屉开关后位置正确
- [x] display:none/视口外元素不绘制（jsdom）
- [x] 不修改宿主 DOM、不阻断点击（覆盖层在 Shadow DOM）
- [ ] 深链接滚动到元素并高亮

## G. kind 展示

- [x] mark 带 `data-kind`，五种类型颜色可区分（已实现）
- [x] 抽屉类型下拉可筛选并重置（已实现）
- [x] 代码批注复制按钮为「复制代码」（已实现）
- [x] 审核后台列表/详情展示 kind（已实现，typecheck + test + build 通过）
- [x] 元素批注在抽屉显示 label（服务端 `DisplayText` 写入 `quoteExact`，卡片引用区展示）

## H. 兼容与回归

- [ ] 旧 SDK 读元素批注不误高亮（无 quote → orphan）
- [ ] 旧服务端无 capabilities 时 SDK 不启用元素入口
- [ ] 文本/代码批注创建、高亮、刷新、回复、解决、删除正常
- [ ] 搜索、审核队列计数、深链接正常
- [ ] 混合/跨块选区提示且不重复刷屏

## I. 文档

- [x] API 文档含元素锚点、kind 参数、capabilities
- [x] 概念文档含 anchor 联合类型
- [x] Playground 说明元素批注
- [x] SDK README 更新
