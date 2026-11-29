# Contributors

感谢以下为朱批（zhupi）做出贡献的人。

<!-- contributors:start -->
<p align="center">
<a href="https://github.com/Bin-hy" title="Bin-hy"><img src="https://github.com/Bin-hy.png?size=96" width="48" height="48" alt="Bin-hy"></a>
<a href="https://github.com/qin-net" title="qin-net"><img src="https://github.com/qin-net.png?size=96" width="48" height="48" alt="qin-net"></a>
</p>
<!-- contributors:end -->

头像墙由 `scripts/update-contributors.mjs` 根据 GitHub contributors API 自动更新；下方角色表手动维护。

## 维护者

| 姓名 | GitHub | 主要贡献 |
| --- | --- | --- |
| xtbb's | [@Bin-hy](https://github.com/Bin-hy) | 项目创建与维护；服务端、SDK、管理后台、文档、发布与 CI |

## 贡献者

| 姓名 | GitHub | 主要贡献 |
| --- | --- | --- |
| San Zhang | [@qin-net](https://github.com/qin-net) | 元素级批注、批注类型与代码批注（[#2](https://github.com/Bin-hy/zhupi/pull/2)） |

## 说明

- 名单以合并到 `main` 的提交/PR 为准，只记录对产品、代码、文档、测试或基础设施有实质贡献的人。
- 文档、测试、设计、发布与社区支持同样计入；如需按贡献类型标注，可采用 [All Contributors](https://allcontributors.org/) 规范。
- GitHub 自带统计位于仓库 **Insights → Contributors**，也可通过 API 获取：

```bash
gh api 'repos/Bin-hy/zhupi/contributors?per_page=100' \
  --jq '.[] | [.login, .contributions] | @tsv'
```

- 新增贡献者合并 PR 后，在对应表格追加一行；角色变化时同步调整。

## 上游致谢

朱批的文本锚定与高亮基于以下开源项目：

- [Apache Annotator](https://github.com/apache/incubator-annotator)（`@apache-annotator/dom`，Apache-2.0）
- [dom-anchor-text-quote](https://github.com/tilgovi/dom-anchor-text-quote)（MIT）

详见 [README 的许可与致谢](README.md#许可与致谢)。
