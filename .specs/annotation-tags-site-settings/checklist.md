# 批注标签与站点级开关 Checklist

> 验收时间：2026-11-29；分支 `feat/annotation-tags-site-settings`（基于 `35a7268`）

## 站点配置与能力声明

- [x] 新站点默认五类全开、元素批注开启、无预设标签（证据：`TestSiteAnnotationSettingsAndTags` 默认 capabilities 断言）
- [x] 管理员保存「note+question、关闭元素、预设标签」后 capabilities 立即反映（证据：同一用例 PATCH 后读取 site-config）
- [x] 旧站点升级后默认值保持现状（证据：迁移 0005 的列默认值 + `scanSite` 空值回退）
- [x] 类型集合为空或含非法值时保存返回 400（证据：同一用例空数组与 `bogus` 断言）
- [x] 预设标签超长/超量时拒绝，重复项去重（证据：同一用例 21 字、31 个、重复标签断言）

## 批注标签

- [x] 创建批注可带 0–5 个预设标签并原样返回（证据：同一用例 201 与 tags 断言）
- [x] 非预设标签、重复标签、超过 5 个返回 400（证据：同一用例 unknown/duplicate/too-many 断言）
- [x] 作者可 PATCH 更新标签，空数组清空（证据：同一用例 tags 更新与清空断言）
- [x] 无标签批注返回空数组（证据：同一用例 untagged 断言）
- [x] 审核队列的批注包含标签（证据：同一用例 queue 断言）

## 类型与元素开关

- [x] 站点禁用某类型后，新建/更新为该类型返回 400（证据：同一用例 create suggestion 与 patch suggestion 断言）
- [x] 站点关闭元素批注后，新建/更新元素锚点返回 400（证据：同一用例 create/patch element 断言）
- [x] 已存在的禁用类型批注与元素批注仍正常返回（证据：同一用例关闭后列表仍包含 question 与元素批注）
- [x] SDK 编辑器只显示启用类型，无可用标签时隐藏标签行（证据：`composer.test.ts` 能力裁剪与隐藏断言）

## 标签筛选

- [x] `?tag=` 单选可与 kind、分页组合（证据：同一用例 tag+kind 断言）
- [x] 格式合法但未在预设中的标签返回空列表（证据：同一用例 `tag=nope` 断言）
- [x] 空标签表示不过滤；超长标签返回 400（证据：同一用例 21 字断言）
- [x] 抽屉标签筛选选项与站点预设一致（证据：`drawer.test.ts` 选项断言）
- [x] 预设移除后旧批注标签仍显示，但不再作为筛选项（证据：`drawer.test.ts` legacy 标签断言）

## 兼容与回归

- [x] 新字段为增量：不带 tags 的请求仍成功，响应新增 tags 数组（证据：untagged 用例）
- [x] 现有文本、代码、元素批注与 kind 行为不变（证据：Go 全量测试与 SDK 65 个单测全绿）
- [x] 标签按纯文本展示（证据：`drawer.test.ts` 含 `<b>` 标签不生成元素）

## 编译与测试

- [x] `go vet ./...`、`go test ./...` 通过
- [x] `cd sdk && npm run typecheck && npm test && npm run build && npm run verify` 通过（15 文件 / 65 用例）
- [x] `cd admin && npm run typecheck && npm test && npm run build` 通过（8 用例）
- [x] `gofmt -l .` 无输出

## 端到端场景

- [x] 场景 1：管理员配置标签与关闭元素 → 创建带标签批注 → 按标签筛选 → PATCH 清空（证据：Go HTTP 用例串联）
- [x] 场景 2：关闭类型后编辑器只保留启用类型，历史批注仍返回（证据：Composer 单测 + Go 历史查询断言）
- [x] 场景 3：无预设标签时编辑器不出现标签行，普通批注创建成功（证据：Composer 单测 + untagged 用例）
- [x] 场景 4：`?tag=` 与 `?kind=` 同时使用返回交集（证据：Go HTTP 用例）

> 未做浏览器手测与 Playwright E2E，属下一轮独立 spec（a11y + E2E）。
