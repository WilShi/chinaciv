# ChinaCiv 公开文档专项验收

## 范围

本批次只重组公开项目首页、社区协作文档、Issue/PR 模板和聚焦自动检查，不修改应用、生产 JSON、来源缓存、参考树、CI 或 Release 配置。公开源码协作与公开地图部署保持分离；最终视频链接是主流程待验证目标，不是本批次上传记录。

## 交付内容

- 根 `README.md`：公开定位、CI/license/issues/PR 徽章、最终视频目标、真实展示图片、功能、数据边界、公开 clone、运行/测试/恢复、贡献与许可入口。
- `CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、`SECURITY.md`：fork/branch/test/PR、社区行为、私密安全报告。
- `docs/DEVELOPMENT.md`、`docs/TESTING.md`、`docs/DATA_GOVERNANCE.md`、`docs/OPEN_SOURCE.md`：开发与诊断、测试语义、数据权利、发布检查和历史验收索引。
- `.github/PULL_REQUEST_TEMPLATE.md` 与三个 Issue forms：验证证据、数据元数据和安全边界。
- `tests/test_public_docs.py`：标准库 unittest，随根 MVP discovery 执行。

## 自动检查覆盖

公开文档测试验证：

- 首屏公开定位、四类徽章、最终 Release tag/asset 和待上传状态；
- 全国几何、20 透镜、WorldCover、City View Resources/Compare/Citizens、Explorer、Almanac、Advisors、分享与移动功能；
- 公开 clone、静态 HTTP、`INPUT_MISSING`、媒体/上游恢复和大型来源不入 Git；
- fork、focused 测试、真实浏览器、维护者审查与 CI 合并门槛；
- MIT/USACIV 署名、第三方数据权利、DataV 非标准地图和公开部署边界；
- 数据 PR 的来源、年份、单位、许可、SHA-256、`null` 和确定性重建；
- 首页图片来自现有 20 张 JPEG 的真实子集，开发画廊/性能诊断只留在开发文档；
- 公开文档中的本地 Markdown 链接与图片目标存在；
- Issue forms、PR 模板、私密安全入口、无虚构邮箱、无内部工作区路径和常见凭据模式。

本地链接检查不发出网络请求，因此不证明 GitHub 匿名访问、Actions 状态、Release 存在或资产可下载。

## 验证记录

基线为 `054799f4b1d8580273912c8cccf5be566e9fe941`，开始时已在指定隔离工作分支核对 HEAD 与 status，且工作区干净。Node.js `v24.21.0` 下锁定的 Playwright 可由 `require("playwright")` 解析；Python 为 `3.11.2`。本批没有 UI 改动，因此未运行完整浏览器 lanes。

| 检查 | 最终结果 |
|---|---|
| `python3 -m unittest tests.test_public_docs -v` | **15/15 PASS** |
| `python3 -m unittest discover -s tests -v` | **30/30 PASS**，包含原根 MVP 15 项和公开文档 15 项 |
| `python3 tests/http_smoke.py` | **8/8 HTTP 200 PASS**，临时服务器已停止 |
| `full/: python3 -m pipeline check` | **12 PASS / 0 WARN / 7 SKIP / 0 FAIL** |
| `git diff --check` | **PASS**，无空白错误 |

7 个 SKIP 均为干净检出中明确披露的 `INPUT_MISSING`：NBS/普查缓存、WorldCover TIFF 和相关 ignored interim 不可用；没有将其计为完整来源验收，也没有生成替代输入。核心生产 JSON、20 透镜、城市/市民、资源、设施、灾害与土地覆盖契约仍实际通过。

公开文档 focused 首次运行为 13/15，两项分别指出贡献指南缺少连续的“不得伪造数据”表述、数据治理缺少明确的“确定性重建”标签；补足文档后重新运行为 15/15，未删除或放宽断言。随后根 discovery 再次实际执行全部 30 项。Markdown 检查实际解析公开文档中的 100+ 本地链接/图片目标并确认存在，同时验证 20 张可用 showcase JPEG 中首页只引用真实子集。

未运行完整离线来源重建、全部历史浏览器 lanes 或远程 Actions；这些不属于本批文档改动的已验证范围。输出日志由主交付流程保存在指定公开文档输出目录。

## 发布前仍需主流程完成

1. 确认目标仓库公开可见性、匿名 clone、默认分支和 Issues/PRs 设置。
2. 检查真实 GitHub Actions runs 与徽章，确认本批根 MVP/文档测试在远程通过。
3. 在 GitHub 渲染页面验证 Issue forms、PR 模板、相对链接、图片和私密安全入口。
4. 创建或核验 `chinaciv-final-showcase-v1`，上传 `chinaciv-final-showcase-1080p.mp4`，执行 Asset API 回读、匿名下载、SHA-256 和完整解码。
5. 验证既有媒体与 USACIV 源码 Release 的访问策略及两个恢复脚本。
6. 公开生产部署前另行完成合规标准地图、适用中国地图审核和第三方数据/媒体权利检查。

本批次不执行 push、可见性变更、Release 创建/上传或部署。
