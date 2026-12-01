# ChinaCiv · 截图与视频画廊

本页集中展示 ChinaCiv／中华方略图的真实应用截图、City View、移动端界面和完整预告片。

> 截图均在对应阶段的真实 Chromium 验收中生成。不同图片可能来自不同开发阶段；当前数据覆盖以根目录 [README.md](../README.md) 和最新阶段报告为准。

## 视频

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
