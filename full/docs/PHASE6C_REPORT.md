# ChinaCiv Phase 6C P2 打磨报告

日期：2026-11-30（UTC）
分支：`full-version`
基线 HEAD：`b258038feff1f4f58bb1870dd37b7cf2bff1cd49`
状态：**`complete_with_external_pending`**

范围是审查 **12 / 13 / 14 / 16** 的本地实现与验证，以及审查 **15** 的仓库体积/外部发布边界评估。Phase 6A/6B 没有重做；既有 900 帧预告片没有重渲染。未 push、未公开部署、未创建 Release、未转 submodule、未改变仓库可见性，也未直接联系用户。

实际实现 commit/tree 由提交后生成的外部清单 `outputs/chinaciv/progress/phase6c/phase6c-delivery.json` 及其 SHA-256 sidecar 固定。根 `docs/DATA_SOURCES_FULL.md` 的既有无关修改始终保留在工作树，未 stage、未 reset，也不属于本阶段提交。

## TDD / systematic-debugging

新增测试先于生产修改，并保留了真实 RED：

- `test_phase6c.py` 初次为版本串、根许可/NOTICE、共享入口与离线 fixture **5 FAIL + 1 ERROR**；缺失文件是共享入口测试的预期 RED。日志：`red/static-red.log`。
- 原实现的桌面世界边界 RGB 跳变超过阈值；修订后的探针在基线 worktree 仍为 **1/2**，明确因真实边界失败，而不是因为测试设置错误。日志：`red/browser-baseline-refined.log`、`red/browser-baseline-unique-view.log`。
- 移动全图 Canvas 在旧实现左右边界分别为 **8.871681 / 6.061947**， RED 证据为 `red/mobile-seam-before-metrics.json` 与 `red/mobile-baseline.log`。
- 根 LICENSE/NOTICE、共享离线/浏览器入口和兼容包装完成后，P2 静态/fixture 为 **6/6 PASS**。共享化后的真实 Phase 5S 为 **71/71 PASS**，不是仅用 fixture 冒充浏览器回归。
- 初次 Phase6A/HTTP9 回归遭遇 `/tmp` ENOSPC；这些 operational ERROR 日志保留。没有改测试绕过，而是用 workspace `TMPDIR` 重跑，最终分别为 **6/6 / 9/9 PASS**。

## 审查 12 — 世界矩形边界 / 海面接缝：PASS

### 根因

海面纹理在 `drawWater()` 中先画，`drawEdgeFog()` 后画；`OCEAN_BG` 仍保持 `#0d2a47`，没有改地图几何。旧雾层存在三个相互叠加的问题：

1. 外部由四个 `alpha=0.92` 大矩形绘制，外角会重复叠色；边带也由水平/垂直矩形重叠，形成直角块。
2. 外部与边带起点都不是完全不透明，矩形两侧残留的底色不同。
3. 在低缩放移动 Canvas 上，260 km 雾带只有约 15 px。外海路径和边带 `fillRect` 在世界边界各只有部分像素覆盖率，两次覆盖相乘后仍残留约 18% 原海色；逐操作日志显示边界像素从 `[50,111,152] → [43,95,132] → [28,59,88]`，而非连续雾色。

### 最小修复

仅修改 `web/js/render/map.js` 的 `drawEdgeFog()`：

- 外海改为单个 even-odd 路径，只填一次；外海与边带端点为相同不透明雾色。
- 四边不再互相覆盖角区；四角使用径向衰减。
- 透明度采用 smoothstep 近似，降低低缩放首像素导数。
- 边带/角区仅向外多画 **2 CSS px** 以覆盖抗锯齿接缝；这是绘制覆盖，不改变任何世界坐标、polygon、网格、台湾/南海几何或统计值。

### 最终真实 before/after 像素

单位为 RGB 三通道绝对差之和；数值越低越连续。桌面截图使用同一个 Phase6C 专用真实相机视图，before/after 均从同一生产渲染路径采集，避免重发 Phase6B 默认桌面旧图。

| 探针 | before | after |
|---|---:|---:|
| 桌面实际世界左边界 x=169.287 | **4.372727** | **0.816667** |
| 桌面实际世界右边界 x=1207.525 | **3.601515** | **0.095455** |
| 移动 390×844 世界左边界 x=41.238 | **8.871681** | **0.876106** |
| 移动 390×844 世界右边界 x=348.762 | **6.061947** | **0.092920** |
| 移动左边界全高度辅助指标 | 5.802597 | 2.127273 |
| 移动右边界全高度辅助指标 | 4.225974 | 1.431169 |

移动边界中央区断言均 ≤3。桌面固定审查列 x=281 / x=1320 也保留完整 RGB 剖面：它们随相机动会落在陆地、标签或固定 UI 上，不能把所有文字/插图边缘当成海面接缝。当前专用视图的固定列平均边界步长为 0.613636→0.616667 与 4.996970→5.003030；x=1320 的开阔海 y=400–699 区段前后均基本连续，而高差来自上方标签和下方固定 UI。判定接缝使用同帧实际投影世界边界，不用这些正常 UI 色差掩盖或替代修复。

完整数据：`red/seam-before-metrics.json`、`red/mobile-seam-before-metrics.json`、`seam-after-metrics.json`。最终 P2 Chromium **7/7 PASS**。

## 审查 13 — UI 版本串：PASS

`web/index.html` 的顶部固定提示由 `ChinaCiv · Phase 3` 改为 **`ChinaCiv · 中华方略图`**，与根 README 产品标题一致；不再把历史开发阶段当产品版本。数据可视化/非回合制游戏和来源声明保持不变。

`test_notice_uses_product_identity_not_stale_phase` 同时禁止 `ChinaCiv · Phase <n>` 回到该提示，并要求 UI 与 README 使用同一产品名。历史模块说明中准确描述 Phase 3 数据接入范围的文字没有被伪造或批量抹除；本次修的是固定产品版本串。

## 审查 14 — 同构测试去重：PASS

### 结构

- `phase5_landcover_core.mjs`：共享 Chromium/server、懒加载兼容边界、截图成功后才落盘、报告和断言数门槛。
- `phase5_landcover_city.mjs`：共享城市验收，保留 early / unreviewed / reviewed 三种历史 adcode 与英文搜索语义。
- `phase5_landcover_stages/phase5[f-s].mjs`：14 份阶段配置和原有专用数据/几何/Advisor/Explorer/null 断言。
- `phase5_landcover_acceptance.mjs --phase 5s`：统一真实浏览器入口；`--fixture` 只核对注册与覆盖，不启动浏览器。
- `phase5_landcover_offline_audit.py` + `phase5_offline_audit.py`：共享快照、哈希比较、阶段配置与统一入口。`--phase all` 只允许 fixture，防止一次意外运行 14 次长构建。
- 原 `phase5[f-s]_acceptance.mjs` 和 `phase5[f-s]_offline_audit.py` **28 个兼容入口全部保留**，每个仅为薄包装；没有删除测试。

### 覆盖与去重对账

| 指标 | 结果 |
|---|---:|
| 阶段 | 14（5F–5S） |
| 历史真实浏览器报告通过断言合计 | **1,398** |
| 原/当前静态检查调用清单 | **400 / 400** |
| 当前真实重跑 Phase 5S | **71/71 PASS** |
| 其他 13 阶段 | fixture 验证共享注册/配置；未伪称全部真实重跑 |
| 离线 fixture | **14/14 PASS，buildInvocations=0** |
| 浏览器源码 bytes（含新增共享模块） | 306,643 → 257,978，减少 **48,665 / 15.87%** |
| 离线源码 bytes（含新增共享模块） | 49,822 → 10,151，减少 **39,671 / 79.63%** |

共享核心在成功时要求实际断言数等于该阶段历史数，否则拒绝写成功报告/JPEG。最终交付校验还捕获并修复了共享报告路径重复拼接 `phase5` 的兼容性问题；新增路径回归后，真实 Phase 5S 再次以 **71/71 PASS** 写入原 `phase5s-browser-report.json` 路径。未启动任何额外长确定性 build，未重复执行 13 次离线重建。

## 审查 16 — 根 LICENSE + NOTICE：PASS

- 根 `LICENSE` 为 **MIT**，明确适用于 ChinaCiv-specific new code，署名为 `ChinaCiv contributors`。
- `full/LICENSE` 的 Andrej Karpathy / USACIV 上游 MIT 原文保留，SHA-256 仍为 `524ef04febfda81cc092c4b9fa2c7658e4f0e1f97ecec650d372344085012d22`。
- 根 `NOTICE` 明确区分上游代码、项目新增代码、DataV、NBS/China Statistics Press、ESA/Copernicus、WRI、Natural Earth、USGS、OurAirports 及官方表格权利。
- 数据、DataV 几何、NBS 图片、标准地图和媒体没有被冒称 MIT/CC0；DataV 明示不是 approved standard-map data；无游戏发行商、数据机构或官方背书暗示。
- 许可回归检查必需声明和上游许可证 hash，**PASS**。

## 审查 15 — 仓库体积与外部边界：本地评估完成，外部 PENDING

详见根 `docs/RELEASE_MEDIA.md` 与 `release-media-measurements.json`。

| 路径 | HEAD / 工作树 bytes | 历史唯一 blob | 当前松散 blob disk bytes |
|---|---:|---:|---:|
| `reference/usaciv-full` | 14,206,776 | 188 | 8,462,403 |
| `reference/usaciv-source.zip` | 8,008,568 | 1 | 7,996,790 |
| `docs/media` | 17,125,739 | 22 | 16,377,281 |
| **合计** | **39,341,083** | **211（跨路径）** | **32,836,474** |

唯一 MP4 为 9,251,746 bytes，SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`；GIF 为 2,715,150 bytes。三组路径目前各只有一个内容版本，HEAD 与历史 blob 未压缩总量相同。

建议但**未执行**：

1. 核实上游后把 `reference/usaciv-full` 迁为 private、固定 commit 的 submodule，并逐文件对账。
2. 把 ZIP 迁为带 SHA-256/来源/权利清单的授权 Release asset。
3. 第一阶段只把 MP4+GIF 迁到媒体 Release，保留小 JPEG 画廊；下载复核后再原子更新 README/GALLERY 和离线恢复工具。
4. 明确 `git rm`/gitlink/Release 不会清除历史 blob；真正 `.git` 缩小需要另行授权的历史重写或新仓库。

pending 原因：远程未获本阶段同步/迁移授权、仓库仍 private、公开地图与来源再发布合规未完成，且当前 README/离线媒体验证仍依赖本地路径。**没有执行的操作均未写成完成。**

## 最终回归矩阵

| 范围 | 实际结果 |
|---|---|
| 完整 `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| 根 MVP | **15/15 PASS** |
| Phase 6A（含 `python -S` serve） | **6/6 PASS** |
| 全部 JS Node unit + MP4 component | **14/14 unit PASS；component PASS** |
| 全部 JS/MJS 语法 | **133/133 PASS** |
| 静态 HTTP/JSON | **105/105 PASS** |
| Phase 6B wire HTTP | **9/9 PASS** |
| Phase 5T focused + drawing | **19/19 + 30/30 PASS** |
| 共享入口真实 Phase 5S | **71/71 PASS** |
| Phase 6B 网络/懒加载/移动/JPEG | **31/31 PASS** |
| Phase 6B 最终帧 JPEG/report 配对审计 | **PASS，epoch=1，mapBlits=1，无 reasons** |
| 新增 P2 静态/fixture | **6/6 PASS；14 browser configs +14 offline fixtures** |
| 新增 P2 真实 Chromium | **7/7 PASS** |
| 最终三张 JPEG 独立媒体审计 | **3/3 decode/hash/nonblank PASS** |
| 远程 GitHub Actions | **PENDING：未 push，未伪称 remote green** |

## 最终真实 UI JPEG（quality=90）

目录：`outputs/chinaciv/progress/phase6c/`

| 文件 | 尺寸 | bytes | SHA-256 |
|---|---:|---:|---|
| `phase6c-desktop-seam-before.jpg` | 1440×900 | 275,616 | `3fcc0212ac2725acbd4074f40bcd078bdb80b4faf11edd3fafe660c77addc468` |
| `phase6c-desktop-seam-after.jpg` | 1440×900 | 273,757 | `88662a5aa6dad9bb23b0ea2a52f486acfd51f752b6420721cb7ca9e06a46974b` |
| `phase6c-mobile-product.jpg` | 390×844 | 108,972 | `3dfa20d5198992e9dfd9558ab025430f528378a0578a02cef490da62168df20c` |

before 是基线 worktree 的真实 quality-90 截图，只在当前 7/7 全部通过后作为 A/B 证据复制到最终目录；after/mobile 是当前实现全部断言通过后保存。三图均由独立 Chromium 解码，尺寸、签名、唯一颜色数、亮度方差、非空和 SHA-256 均通过；before/after 哈希不同。详见 `media-audit.json`。

## 不变量与交付边界

- `production-json-unchanged.log` 为空：所有 `full/web/data/*.json` 前后 SHA-256 完全一致，生产语义/null 规则未改。
- `protected-files-unchanged.log` 为空：`reference/`、根 `data/raw/`、`docs/media/` 全部前后 hash 一致。
- 南京/宁波 ID/adcode、台湾 24 格 `cover=null`、南海几何、`100000_JD` 十段实线、移动最终合成标签、懒加载、gzip/ETag 均由上述真实回归保护。
- MP4 hash 仍为 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`；未重渲染。
- 未删除/移动任何 reference 或媒体，README 画廊和离线复现未破坏。
- `pushed=false`；remote CI / Release / submodule / public deployment 全为 pending。

因此本地 A 项全部通过，审查 15 仅外部迁移 pending；整体状态是 **`complete_with_external_pending`**，不是“16 项全部完成”。
