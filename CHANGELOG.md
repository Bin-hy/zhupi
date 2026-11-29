# Changelog

本项目的所有重要变更都会记录在此文件。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## [0.3.0] - 2026-11-29

### Added

- 代码块批注：可在单个 `<pre>` 内选择行区间，记录语言、行号与块哈希，支持复制代码片段。
- 元素级批注：图片、图注、表格、代码块、Mermaid 与 KaTeX 可整体批注；多信号锚点恢复、orphan 重锚定与编号图钉覆盖层。
- 批注类型（kind）：note / question / suggestion / correction / praise，按类型着色、筛选并在审核后台展示。
- 站点预设标签：管理员配置标签列表，批注最多选择 5 个，列表支持单标签筛选。
- 站点级开关：可启用部分批注类型、关闭元素批注；`site-config` 的 capabilities 动态反映配置。
- 键盘元素导航：按 `e` 进入，方向键切换可批注元素，`Enter` 批注，`Esc` 退出；aria-live 播报与焦点框。
- 管理后台：本地账号密码登录、评论审核工作台重构、审核筛选与待审角标、站点接入指引。
- CLI：完善 OIDC 提供商管理命令。
- 官网：Astro 文档站、Playground 划线批注测试渠道。
- `zhupi-integration` 接入技能。
- E2E：新增 `e2e:code-element`，覆盖代码批注、键盘元素批注与元素重锚定。
- CI：新增 Go 与 admin 检查任务。

### Changed

- `site-config` 的 `capabilities` 由站点配置驱动（`anchorTypes` / `kinds` / `tags`）。
- SDK Composer 与 Drawer 按能力裁剪类型/标签入口；旧服务端缺少字段时回退全量类型。
- 评论面板支持服务端搜索、排序、未读提示、草稿与快捷操作。
- 管理后台登录改为**仅本地账号密码**，访客端仍使用 GitHub/OIDC。
- Docker：`main` 构建 amd64 `edge`，release tag 构建 amd64/arm64 并更新 `latest`。
- 元素覆盖层改为先批量读取布局再写入，减少滚动回流。

### Fixed

- 审核页原文链接与批注正文重复统计。
- 管理后台 OIDC 提供商 ID 与回调地址展示。
- 登录表单回车重复提交。
- 代码批注重复复制按钮、相同内容代码块串位、选区含行尾换行时行号多算一行。
- 元素工具条点击空白不关闭、文本重锚定期间误触发元素批注。
- 评论面板页面切换后残留搜索状态。
- 移除未使用的元素覆盖层清理方法。

### Breaking Changes

- 管理后台不再支持 OIDC 登录，统一使用本地管理员账号（`LOCAL_ADMIN_USERNAME` / `LOCAL_ADMIN_PASSWORD`）。访客批注的 GitHub/OIDC 登录不受影响。
- 0.x 阶段仍可能有 API 演进；本次 SDK 公开 API 仅新增字段，无移除。

### Upgrade

- 升级后会自动执行迁移 `0004`（批注类型）与 `0005`（站点配置与标签）；历史站点默认五类全开、元素批注开启、无预设标签。
- 管理后台升级前请确认已配置本地管理员账号。
- npm 用户：`npm install zhupi-sdk@0.3.0`。
