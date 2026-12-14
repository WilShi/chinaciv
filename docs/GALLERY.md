# ChinaCiv · 截图与视频画廊

本页集中展示 ChinaCiv／中华方略图的真实应用截图、City View、移动端界面和视频。

> **最终功能展示**的 20 张 JPEG 均来自同一产品提交 `3cf113e66a8ec4422b512343e272d47b43592529` 的真实本地应用与生产 JSON。后续媒体提交只增加展示文件和文档，不改变产品界面。页面后部的历史阶段截图用于保留模块演进记录，不代表最新界面或数据覆盖。

## 最终功能展示（20 张）

20 张有实际信息差异的 quality=90 JPEG 已完成，独立 Chromium 审计 **211/211 PASS**。每张图的最终 URL/hash、可见关键文本、viewport、尺寸、bytes、SHA-256、UI/map/minimap/Canvas hash 和网络结果见 [manifest.json](media/showcase/manifest.json)；采集、跨进程复验及限制见 [最终截图审计报告](../full/docs/FINAL_SHOWCASE_SCREENSHOTS.md)。

### 全国、透镜、WorldCover 与资源

| 全国导航与中英文搜索 | GDP 透镜与数值 band |
|---|---|
| ![全国导航与中英文搜索](media/showcase/01-national-search.jpg) | ![GDP 透镜与数值 band](media/showcase/02-lens-band.jpg) |
| **WorldCover 有效覆盖与 11 类读数** | **台湾真实 null 覆盖语义** |
| ![WorldCover 有效覆盖与类别读数](media/showcase/03-worldcover-valid.jpg) | ![WorldCover null 与来源说明](media/showcase/04-worldcover-null.jpg) |

![Energy 资源过滤、地图点选与真实来源记录](media/showcase/05-resources-map.jpg)

**Energy 资源过滤与地图联动。**点击真实 Three Gorges Dam 记录，明确 WRI 来源、容量和估计语义。

### City View

| Resources 与行政区资源 | Compare 城市规模和官方指标 |
|---|---|
| ![City View Resources](media/showcase/06-city-resources.jpg) | ![City View Compare](media/showcase/07-city-compare.jpg) |
| **Citizens 省级普查精确披露** | **Citizens 上海真实 null** |
| ![Citizens 省级普查披露](media/showcase/08-city-citizens-census.jpg) | ![Citizens 真实 null](media/showcase/09-city-citizens-null.jpg) |

### Explorer

| 真实过滤、排序与表格 | X/Y、大小与颜色真实数值散点 |
|---|---|
| ![Explorer 过滤排序与表格](media/showcase/10-explorer-filter-table.jpg) | ![Explorer 真实数值散点](media/showcase/11-explorer-scatter.jpg) |

![Explorer 县级全集与实际 CSV 下载](media/showcase/12-explorer-counties-csv.jpg)

**Explorer 县级全集与 CSV。**2,819 条真实县级记录，保留缺失值与实际下载语义。

### Almanac、报告与分享

| Almanac 核心指标 | Almanac USGS 事件目录 |
|---|---|
| ![Almanac 核心指标](media/showcase/13-almanac-yields.jpg) | ![Almanac USGS 事件](media/showcase/14-almanac-events.jpg) |
| **Almanac 资源与设施** | **中国报告与相关 Advisor** |
| ![Almanac 资源与设施](media/showcase/15-almanac-facilities.jpg) | ![中国报告与 Advisor](media/showcase/16-china-report-advisor.jpg) |

![真实分享与 PNG 下载界面](media/showcase/17-share-download.jpg)

**真实分享与下载。**展示当前 URL 状态和实际 PNG 下载，不是概念弹窗。

### 移动、艺术画廊与性能诊断

| 390×844 移动导航 | 真实生产城市 Banners 画廊 |
|---|---|
| ![390×844 移动导航](media/showcase/18-mobile-navigation.jpg) | ![真实城市 Banners 画廊](media/showcase/19-art-gallery.jpg) |

![真实艺术画廊渲染性能诊断](media/showcase/20-performance-diagnostics.jpg)

**性能诊断。**来自现有 `dev/art.html` 的真实 `Rendered` 状态和实测绘制信息，不虚构主应用 HUD。

---

## Game Mode v2 · 真实玩法与验收

以下画面来自实际游戏操作，不是概念图或静态幻灯片。规则与流程由对应测试脚本验证；图片的视口、来源场景、字节数和 SHA-256 见 [图片清单](media/game/manifest.json)。

| 战争迷雾与探索 | 城市建筑与生产 |
|---|---|
| ![战争迷雾与可见城市](media/game/v2-fog.jpg) | ![大运河建成后的城市面板](media/game/v2-building.jpg) |
| **战斗、占领与成功提示** | **移动动画关键帧** |
| ![战斗预览、占领与成功提示](media/game/v2-combat.jpg) | ![移动动画关键帧](media/game/v2-animation.jpg) |

| 390×844 触屏操作 | 全场景与多浏览器验收 |
|---|---|
| ![390×844 触屏与二次确认](media/game/v2-mobile.jpg) | ![全场景与多浏览器验收拼图](media/game/v2-acceptance-matrix.jpg) |

- 8 种建筑/奇观均在真实 Chromium 中通过城市生产下拉框与「结束回合」建成；贸易完整执行 10 次收益并到期，停战倒计时结束自动复战。
- Chromium、Firefox、WebKit 均通过桌面、390×844 触屏和紧凑 DPR2 场景，共 9/9 组合、180/180 断言。
- 验收脚本：[全系统 UI 场景](../full/tests/game_v2_acceptance.mjs) · [多浏览器矩阵](../full/tests/game_browser_matrix.mjs) · [动画与音频](../full/tests/game_media_acceptance.mjs) · [WCAG 扫描](../full/tests/game_accessibility.mjs)
- 动画使用真实帧验证；音频使用非零、低于削波阈值的渲染数据验证，不把这些技术检查冒充真人试听或实体设备验收。

---

## 文明长卷 · 历史与文学

「长卷」把历史地图、事件、人物、原文与来源放在同一学习界面中。儿童可读简明说明，成人可查看探究背景与争议；诗歌支持逐句朗读和行高亮。

| 唐代历史地图与来源面板 | 移动端诗歌与来源 |
|---|---|
| ![文明长卷·唐代与来源面板](media/history/tang-scroll.jpg) | ![文明长卷·移动端诗歌与来源](media/history/mobile-scroll.jpg) |

- 历史地图来源与许可：[742 年唐图署名](../full/web/assets/history/ATTRIBUTION.md)。示意图不用于精确行政归属或面积计算。
- 史料与扩展指南：[HISTORY.md](HISTORY.md)；核心人物群与人数验收：[HISTORY_PEOPLE.md](HISTORY_PEOPLE.md)；图片哈希见[清单](media/history/manifest.json)。

![唐代20位核心人物与领域筛选](media/history/people-directory.jpg)

![全局历史搜索与结果导航](media/history/global-search.jpg)

![唐诗三百首文库与异文校记](media/history/tang300-library.jpg)

---

## 视频

### Game Mode v2 真实玩法演示（122 秒）

<video src="https://github.com/user-attachments/assets/af770964-e3c7-4abf-ac67-ba2deb307cfc" controls width="100%" aria-label="Game Mode v2 真实玩法视频"></video>

- 1440×810、30 fps、28 条烧录中文字幕，无旁白；展示选势力、迷雾探索、路径/成本、建筑科技、贸易同盟、战斗、存档和移动端触屏。
- 城市与科技段为真实操作加速播放；外交国库与战斗站位使用明确标注的构造存档，不预设战斗胜负。
- 52/52 媒体与操作断言、完整解码通过；高清原片 16,082,135 bytes，SHA-256 `0e9ad6a1af2239c669299d9a2dc6e8eecbce7f7820146d87fb3ead4f3a03cc98`。
- [高清 MP4 下载](https://github.com/WilShi/chinaciv/releases/download/chinaciv-game-v2-demo-v1/game-v2-demo.mp4) · [Release `chinaciv-game-v2-demo-v1`](https://github.com/WilShi/chinaciv/releases/tag/chinaciv-game-v2-demo-v1) · [分镜与制作验证](GAME_DEMO.md)
- Release Asset API 回读为 4 个资产且非 draft；匿名下载高清原片字节数与 SHA-256 完全一致，内联附件以 `video/mp4` 提供。

### 中文长介绍视频 V2.1（已发布，本地验收与所有者确认均通过）

V2.1 的十三个章节覆盖全国导航/搜索、主题透镜、土地覆盖、资源地图、City View 比较与人口背景、Explorer 筛选/散点/CSV、Almanac、Advisor/报告、分享下载、390×844 移动探索、主题回顾与品牌收束。实际产品 UI 的内部话术已清理，视频与 20 张展示 JPEG 均从同一产品检查点重新采集。

- **158.000 秒 / 4,740 帧 / 30 fps / 1920×1080**
- H.264 High/yuv420p + AAC-LC 48 kHz 立体声；43 条简体中文字幕与原创章节同步合成音轨
- 独立媒体验收 **78/78 PASS**：主文件与预览完整解码、黑帧、Fast Start、帧差异性、逐章 UI/map 对账、字幕、下载内容与响度均通过
- 内容审查：43/43 条字幕、39/39 组 DOM/Canvas 文案快照及 26/26 张最终 MP4 关键帧通过
- 输出响度 −16.2 LUFS / −3.0 dBFS 真峰值；主文件 43,177,323 bytes；SHA-256 `78b6b13382728c7cf299554950b73b57b1990fdb46b3cee1ebb9771301c24628`
- [V2.1 最终本地验收报告](../full/docs/PROMO_V2_FINAL_REPORT.md) · [当前媒体与审查清单](media/showcase/final-video-manifest.json) · [旧 V1 历史记录](../full/docs/FINAL_SHOWCASE_VIDEO.md)

V2.1 成片已作为公开 Release 发布：[`chinaciv-final-showcase-v1`](https://github.com/WilShi/chinaciv/releases/tag/chinaciv-final-showcase-v1)，主资产 `chinaciv-final-showcase-1080p.mp4`（可直接匿名下载）。发布前已完成独立媒体验收、Release Asset API 字节/SHA-256 回读、回读成片完整解码与匿名下载核验；成片于 2026-12-07 由仓库内渲染管线重新渲染（原母版已不在可用环境），并由所有者确认内容与视觉。该发布不替代第三方权利和地图合规边界。

早期 V2 因真实 UI 仍含内部开发话术而未通过内容终审，仅作为返工历史保留，不是发布候选；参见 [V2 历史制作报告](../full/docs/PROMO_V2_REPORT.md)。

### 完整 1080p 预告片

[![ChinaCiv 预告片动态预览](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-preview.gif)](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-trailer-1080p.mp4)

**[▶ 播放 / 下载完整 MP4](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-trailer-1080p.mp4)**

以上 MP4/GIF 链接指向早期预告片 Release **`chinaciv-media-v1`**；其当前远程可见性尚未重新核验，公开流程完成后只保留匿名验证通过的访问说明。需要本地或离线验收时，从仓库根目录运行：

```bash
# 需要认证时，在环境中设置 CHINACIV_RELEASE_TOKEN
# （也支持 GITHUB_TOKEN / GH_TOKEN），不要把令牌放进命令行。
python3 scripts/restore_media.py
```

恢复目标是 `docs/media/` 下的同名文件。脚本核验精确字节数与 SHA-256，使用同目录临时文件和原子替换；有效副本已存在时不会联网，不匹配的现有副本只有显式 `--force` 才可替换。恢复后可完全离线播放这些本地文件，并通过 `CHINACIV_TRAILER_MP4` 将现有媒体验收工具指向恢复后的 MP4。

- 30.000 秒 / 900 帧 / 30 fps
- 1920×1080 / H.264 / AAC-LC 192 kbit/s / 48 kHz 立体声
- 16/16 独立媒体检查通过，完整音视频解码无错误
- 原始 MP4 SHA-256：`14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`
- [完整媒体验收报告](../full/docs/TRAILER_RELEASE_REPORT.md)

## 历史阶段截图

以下图片在对应阶段的真实 Chromium 验收中生成，保留作模块演进记录；当前数据覆盖以根目录 [README.md](../README.md)、上方最终展示和最新阶段报告为准。

## 全国地图与统计

![全国地图与地级行政区](media/nationwide-map.jpg)

**全国地图与地级行政区。**来源阶段：Phase 5D。

![NBS 官方统计顾问](media/official-statistics.jpg)

**NBS 官方统计顾问。**来源阶段：Phase 4A。

## 高校与港口

![双一流高校奇观](media/university-wonders.jpg)

**双一流高校奇观。**143 个明确名称匹配；点位是城市中心示意，不是校园坐标。来源阶段：Phase 4B。

![沿海港口吞吐量](media/ports-commerce.jpg)

**沿海港口吞吐量。**23 条港口记录及全国控制值；港口坐标未审核，不生成地图标记。来源阶段：Phase 4B。

## 全国行政区划

![全国县级 Explorer](media/county-explorer.jpg)

**全国县级 Explorer。**来源阶段：Phase 5E。

![真实行政几何与网格选择](media/county-geometry.jpg)

**真实行政几何与网格选择。**来源阶段：Phase 5E。

![贵阳 Explorer](media/guiyang-explorer.jpg)

**贵阳 Explorer 与真实行政路径。**来源阶段：Phase 5R。

## ESA WorldCover 土地覆盖

![Phase 5R 土地覆盖](media/land-cover.jpg)

**Phase 5R 当前土地覆盖。**16 个省级范围、1,786 个覆盖网格、55,118,392 个有效样本；其余网格保持 `null`。

## City View

![广州 City View](media/guangzhou-cityview.jpg)

**广州。**来源阶段：Phase 5M。

![成都 City View](media/chengdu-cityview.jpg)

**成都。**来源阶段：Phase 5Q。

![贵阳 City View](media/guiyang-cityview.jpg)

**贵阳。**来源阶段：Phase 5R。

![南京 City View](media/nanjing-cityview.jpg)

**南京。**稳定 ID `ne-1159151385`，adcode `320100`。来源阶段：Phase 5R。

![宁波 City View](media/ningbo-cityview.jpg)

**宁波。**稳定 ID `ne-1159149925`，adcode `330200`。来源阶段：Phase 5R。

## 移动端

| 土地覆盖 | 南京 City View |
|---|---|
| ![移动端土地覆盖](media/mobile-land-cover.jpg) | ![南京移动端 City View](media/mobile-nanjing.jpg) |

两张截图均使用 390×844 视口，来源阶段：Phase 5R。

## 预告片关键帧

![预告片第 0 帧](media/trailer-opening.jpg)

**第 0 帧：开场。**

![预告片第 450 帧](media/trailer-data.jpg)

**第 450 帧：数据透镜。**

![预告片第 765 帧](media/trailer-advisors.jpg)

**第 765 帧：Advisors 与 Explorer。**

![预告片第 899 帧](media/trailer-poster.jpg)

**第 899 帧：结束画面。**

## 媒体来源与完整性

- JPEG 均从已验收的开发交付目录复制，未重新压缩。
- MP4 是已验收完整预告片的逐字节副本，规范下载入口为上述 tagged Release；本地恢复由脚本再次核验大小和 SHA-256。
- GIF 只由上述 MP4 的第 3–11 秒派生，640×360、10 fps；没有重新渲染应用或替换画面。
- 文件大小、SHA-256、开发工作区来源及 MP4/GIF Release 恢复元数据见 [source-manifest.json](media/source-manifest.json)。
- 图片中的数据、来源和限制以应用内来源面板、阶段报告及数据契约解释为准。
