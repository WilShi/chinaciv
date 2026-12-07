# ChinaCiv 开源协作与发布边界

本页说明公开源码协作方式、维护者发布前检查和历史验收索引。它描述目标与流程，不声称仓库可见性、远程 Release 或公开部署已经由本文改变。

**当前发布决定（2026-12-06）：** 所有者已确认按原样公开源码仓库（所有者 clearance，第三方权利风险由所有者承担并披露），视频 Showcase Release 暂缓，见[所有者发布决定记录](OWNER_PUBLICATION_CLEARANCE.md)。该决定不构成第三方权利清理；公开生产地图部署仍为 BLOCK。源码仓库已按该决定设为公开并通过匿名验收，执行证据见[源码公开发布执行报告](../full/docs/SOURCE_PUBLICATION_EXECUTION.md)；视频 Showcase Release 仍为暂缓状态。

## 社区入口

- [Issues](https://github.com/WilShi/chinaciv/issues)：使用功能缺陷、功能建议或数据问题模板。
- [Pull Requests](https://github.com/WilShi/chinaciv/pulls)：fork → feature branch → focused 测试 → 适用时真实 Chromium → PR。
- [贡献指南](../CONTRIBUTING.md)：环境、验证、数据元数据和审查要求。
- [行为准则](../CODE_OF_CONDUCT.md)：尊重、证据导向和私密报告敏感行为事件。
- [安全政策](../SECURITY.md)：GitHub 私密漏洞报告，不公开凭据或未修复漏洞细节。
- [数据治理](DATA_GOVERNANCE.md)：来源、年份、单位、许可、哈希、`null` 与确定性重建。
- [测试指南](TESTING.md)：本地命令、浏览器验收和 `INPUT_MISSING`。

维护者审查通过且所需 CI 通过后才会合并。外部贡献不等于自动合入，也不免除数据、地图或第三方权利审查。

## 最终视频发布（已完成）

- Release：`https://github.com/WilShi/chinaciv/releases/tag/chinaciv-final-showcase-v1`
- Asset：`chinaciv-final-showcase-1080p.mp4`
- 当前成片与验收：[PROMO_V2_FINAL_REPORT.md](../full/docs/PROMO_V2_FINAL_REPORT.md)（2026-12-07 重新渲染、字幕烧录；本地技术与内容审查通过，文博已确认）
- 六资产发布候选预检：[V2.1 六资产本地 dry-run/preflight 指南](../full/docs/PUBLIC_RELEASE_ASSETS.md)。本地检查通过不代表已创建 Release、已批准上传或获得公开发布许可；仍等待文博确认、权利清理和最终 HEAD 重审。
- 旧版制作记录（仅作历史，不是发布候选）：[FINAL_SHOWCASE_VIDEO.md](../full/docs/FINAL_SHOWCASE_VIDEO.md)
- 截图与清单：[GALLERY.md](GALLERY.md) 和 [showcase manifest](media/showcase/manifest.json)

**该 Release 已于 2026-12-07 创建并发布**，六个资产已上传。发布后已完成：Release Asset API 逐资产字节/SHA-256 回读（6/6 一致）、回读成片完整解码（4,740 帧）、六资产匿名下载核验（HTTP 200，哈希一致）。成片 SHA-256：`78b6b13382728c7cf299554950b73b57b1990fdb46b3cee1ebb9771301c24628`。该发布不替代第三方权利与地图合规边界。

## 维护者发布前检查

以下项目只能在主流程中执行和签收：

1. **可见性与入口：**确认公开仓库是预期仓库，clone URL 可匿名访问，默认分支包含本批文档，Issues/PRs 权限符合协作计划。
2. **远程 CI：**检查真实 GitHub Actions runs 与徽章，不用本地结果替代；确认公开文档测试随根 MVP 执行。
3. **社区文件：**在 GitHub 新建 Issue/PR 页面实际验证三个表单、PR 模板、行为准则和安全入口；安全私密报告不可用时应由维护者启用。
4. **最终 Release：**创建或核验 `chinaciv-final-showcase-v1`，上传指定 MP4，回读资产并核验完整媒体；匿名窗口测试下载。
5. **既有恢复资产：**确认 `chinaciv-media-v1` 与 `usaciv-source-52b3b2c3cf18` 的目标访问策略，实际测试 `scripts/restore_media.py` 和 `scripts/restore_upstream_source.py`；如需授权，文档不得暗示匿名可用。
6. **链接与图片：**在渲染后的 GitHub 页面检查徽章、20 张截图画廊、相对链接和 Release 链接。本地链接测试不发出网络请求。
7. **权利与敏感信息：**检查 MIT/USACIV 署名、NOTICE、来源条款、历史与当前文件中的凭据/个人信息；必要时由所有者撤销凭据，不能仅靠删除文件。
8. **大文件边界：**确认大型 WorldCover TIFF、官方 NBS/普查 JPG、本地缓存和测试产物未被加入 Git。
9. **地图部署：**公开源码与公开生产部署分开批准。DataV 不是获批标准地图，部署前仍需合规输入和适用审核。

## 当前技术文档

- [完整技术与重建说明](../full/README.md)
- [数据契约](../full/docs/DATA_CONTRACTS.md)
- [来源、年份与复核说明](DATA_SOURCES_FULL.md)
- [Phase 6A：干净检出与完整本地环境](../full/docs/PHASE6A_REPORT.md)
- [Phase 6B：按需数据、HTTP 与移动验收](../full/docs/PHASE6B_REPORT.md)
- [Phase 6C：产品接缝与交付边界](../full/docs/PHASE6C_REPORT.md)
- [最终 20 张截图独立审计](../full/docs/FINAL_SHOWCASE_SCREENSHOTS.md)
- [V2.1 用户向最终视频制作与本地验收](../full/docs/PROMO_V2_FINAL_REPORT.md)
- [公开数据与媒体权利清单](../full/docs/PUBLIC_DATA_RIGHTS.md)：逐项记录已有证据、派生影响、BLOCK/REVIEW 状态和所需行动；不代表权利已清理。
- [干净检出媒体工具可移植性修复](../full/docs/PUBLIC_MEDIA_PORTABILITY.md)：仓库相对输出默认值、缺失输入恢复顺序及尚未完成的干净环境验收。
- [旧 V1 视频制作记录](../full/docs/FINAL_SHOWCASE_VIDEO.md)
- [公开文档专项验收](../full/docs/PUBLIC_DOCS_REPORT.md)

## 历史验收索引

根 README 不再按阶段堆叠流水账。以下链接保留原始证据和当时限制；历史快照中的“当前”“待上传”“私有”或测试数量不应被解释为今天的公开状态，也不应在旧报告中回填改写。

### 联合集成与近期功能

- [Phase 5BA–5BC 联合验收](../full/docs/PHASE5BA_5BC_INTEGRATION.md)：Explorer 大小/颜色、Almanac 核心指标、City View Citizens。
- [Phase 5AX–5AZ 联合验收](../full/docs/PHASE5AX_5AZ_INTEGRATION.md)：Explorer 散点、USGS 事件、中国报告口径。
- [Phase 5AU–5AW 联合验收](../full/docs/PHASE5AU_5AW_INTEGRATION.md)：CSV、Districts、交通设施目录。
- [Phase 5AR–5AT 联合验收](../full/docs/PHASE5AR_5AT_INTEGRATION.md)：Explorer 字段、City View Compare、性能诊断。
- [Phase 5AO–5AQ 联合验收](../full/docs/PHASE5AO_5AQ_INTEGRATION.md)：City View Resources、资源目录、共享图标。

单项报告：[5BA](../full/docs/PHASE5BA_REPORT.md) · [5BB](../full/docs/PHASE5BB_REPORT.md) · [5BC](../full/docs/PHASE5BC_REPORT.md) · [5AX](../full/docs/PHASE5AX_REPORT.md) · [5AY](../full/docs/PHASE5AY_REPORT.md) · [5AZ](../full/docs/PHASE5AZ_REPORT.md) · [5AU](../full/docs/PHASE5AU_REPORT.md) · [5AV](../full/docs/PHASE5AV_REPORT.md) · [5AW](../full/docs/PHASE5AW_REPORT.md) · [5AR](../full/docs/PHASE5AR_REPORT.md) · [5AS](../full/docs/PHASE5AS_REPORT.md) · [5AT](../full/docs/PHASE5AT_REPORT.md) · [5AO](../full/docs/PHASE5AO_REPORT.md) · [5AP](../full/docs/PHASE5AP_REPORT.md) · [5AQ](../full/docs/PHASE5AQ_REPORT.md)。

### Phase 5AA–5AN

[5AA City View sections](../full/docs/PHASE5AA_REPORT.md) · [5AB 搜索](../full/docs/PHASE5AB_REPORT.md) · [5AC 共享浏览器](../full/docs/PHASE5AC_REPORT.md) · [5AD 分享](../full/docs/PHASE5AD_REPORT.md) · [5AE 小地图/Help](../full/docs/PHASE5AE_REPORT.md) · [5AF 深链](../full/docs/PHASE5AF_REPORT.md) · [5AG 移动/键盘](../full/docs/PHASE5AG_REPORT.md) · [5AH DPR/紧凑布局](../full/docs/PHASE5AH_REPORT.md) · [5AI Art Gallery](../full/docs/PHASE5AI_REPORT.md) · [5AJ Almanac 深链](../full/docs/PHASE5AJ_REPORT.md) · [5AK 打包](../full/docs/PHASE5AK_REPORT.md) · [5AL 数据失败生命周期](../full/docs/PHASE5AL_REPORT.md) · [5AM 省级目录](../full/docs/PHASE5AM_REPORT.md) · [5AN 透镜目录](../full/docs/PHASE5AN_REPORT.md)。

### Phase 5A–5Z 与土地覆盖演进

[5A](../full/docs/PHASE5A_REPORT.md) · [5B](../full/docs/PHASE5B_REPORT.md) · [5C](../full/docs/PHASE5C_REPORT.md) · [5D 地级几何](../full/docs/PHASE5D_REPORT.md) · [5E 县级几何](../full/docs/PHASE5E_REPORT.md) · [5F](../full/docs/PHASE5F_REPORT.md) · [5G](../full/docs/PHASE5G_REPORT.md) · [5H](../full/docs/PHASE5H_REPORT.md) · [5I](../full/docs/PHASE5I_REPORT.md) · [5J](../full/docs/PHASE5J_REPORT.md) · [5K](../full/docs/PHASE5K_REPORT.md) · [5L](../full/docs/PHASE5L_REPORT.md) · [5M](../full/docs/PHASE5M_REPORT.md) · [5N](../full/docs/PHASE5N_REPORT.md) · [5O](../full/docs/PHASE5O_REPORT.md) · [5P](../full/docs/PHASE5P_REPORT.md) · [5Q](../full/docs/PHASE5Q_REPORT.md) · [5R](../full/docs/PHASE5R_REPORT.md) · [5S](../full/docs/PHASE5S_REPORT.md) · [5T](../full/docs/PHASE5T_REPORT.md) · [5U](../full/docs/PHASE5U_REPORT.md) · [5V](../full/docs/PHASE5V_REPORT.md) · [5W](../full/docs/PHASE5W_REPORT.md) · [5X](../full/docs/PHASE5X_REPORT.md) · [5Y](../full/docs/PHASE5Y_REPORT.md) · [5Z](../full/docs/PHASE5Z_REPORT.md)。

### 早期阶段与媒体

[Phase 1](../full/docs/PHASE1_REPORT.md) · [Phase 2](../full/docs/PHASE2_REPORT.md) · [Phase 3](../full/docs/PHASE3_REPORT.md) · [Phase 4A](../full/docs/PHASE4A_REPORT.md) · [Phase 4B](../full/docs/PHASE4B_REPORT.md) · [4B Defence](../full/docs/PHASE4B_DEFENCE_REPORT.md) · [4B Ports](../full/docs/PHASE4B_PORTS_REPORT.md) · [预告片发布与媒体验收](../full/docs/TRAILER_RELEASE_REPORT.md)。

早期宣传视频记录：[内容终审未通过的 V2](../full/docs/PROMO_V2_REPORT.md) · [V1](../full/docs/FINAL_SHOWCASE_VIDEO.md)。它们只保留当时证据，不是当前发布候选或公开操作说明。

完整历史文件也可浏览 [full/docs](../full/docs/)。验收报告中的本地通过结果不等于远程 CI，阶段完成不等于全国数据、完整游戏、公开地图合规或公开部署完成。
