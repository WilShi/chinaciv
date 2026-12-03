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

## 视频

### 最终中文长介绍视频（158 秒）

本视频是与上方最终截图同一产品 HEAD 的真实操作录屏，不是旧预告片加长或静态幻灯片。十三个章节覆盖全国的导航/搜索、透镜/band、WorldCover 有效值与 null、资源地图、City View Resources/Compare/Citizens、Explorer 过滤/散点/CSV、Almanac、Advisor/报告、分享下载、真实 390×844 移动操作、艺术/性能诊断以及数据和产品边界。

- **158.000 秒 / 4,740 帧 / 30 fps / 1920×1080**
- H.264 High/yuv420p + AAC-LC 48 kHz 立体声；中文字幕与原创章节同步合成音轨
- 独立验收 **64/64 PASS**：完整解码、黑帧、Fast Start、帧差异性、逐章 UI/map 对账、字幕、下载内容与响度均通过
- 4,664 个不同解码帧，最长连续相同帧仅 3 帧；−16.12 LUFS / −4.52 dBTP
- SHA-256：`96140bfc802ae37407ddcb7de832cd23944dff0d7532314bfa0dedeeb4bc3bda`
- [完整制作和验收报告](../full/docs/FINAL_SHOWCASE_VIDEO.md) · [manifest](media/showcase/final-video-manifest.json)

本地 MP4 位于 `outputs/chinaciv/final-showcase/video/chinaciv-final-showcase-1080p.mp4`，未直接提交到 Git 历史。目标私有 Release `chinaciv-final-showcase-v1` 因当前 GitHub API TLS 网络阻塞尚未创建；因此这里没有伪装成可播放的远程链接，Asset API 回读与上传后完整解码也仍待执行。

### 完整 1080p 预告片

[![ChinaCiv 预告片动态预览](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-preview.gif)](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-trailer-1080p.mp4)

**[▶ 播放 / 下载完整 MP4](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-trailer-1080p.mp4)**

以上 MP4/GIF 链接指向私有 Release **`chinaciv-media-v1`**，需要仓库授权。需要本地或离线验收时，从仓库根目录运行：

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
