# ChinaCiv · 中华方略图

**文明风格的中国真实数据战略地图：从全国地理与行政区划，到统计、资源、交通、土地覆盖和城市细节。**

当前加载生命周期验收基线：**Phase 5AL · 真实 optional 404/null/500/坏 JSON/网络失败、共享 Promise 终态、scoped degradation、核心 fatal 与四图独立复核的限定 Chromium 验收**

当前打包验收基线：**Phase 5AK + Phase 5AL recovery · 自包含 npm manifests、外部解压源码显式 prefix 测试、deterministic ZIP、真实 Help 下载与四图独立媒体审计的限定 Chromium 验收**

当前 Almanac 验收基线：**Phase 5BB + Phase 5AY + Phase 5AW + Phase 5AP + Phase 5AN + Phase 5AM + Phase 5AJ · 生产派生核心指标、851 条 USGS 物理事件、真实交通设施/机场/港口与七类资源目录、既有地图联动、20 透镜/10 group、34 省目录及九页 deep links/history 的限定 Chromium 验收**

当前 Art Gallery 验收基线：**Phase 5AQ + Phase 5AI · 98 canonical/35 alias 图标、安全 fallback、完整 SVG/Canvas/DPR 矩阵及真实 renderer 生命周期的限定 Chromium 验收**

当前 Explorer 验收基线：**Phase 5BA + Phase 5AX + Phase 5AU + Phase 5AR · 真实字段过滤、列配置、null-last 排序、搜索、分页、版本化恢复、当前全集安全 CSV 下载及全结果数值 X/Y/大小/颜色散点图的限定 Chromium 验收**

当前 City View Compare 验收基线：**Phase 5AS · NE 人口规模与 NBS 2024 行政区两组独立口径、null、peer 与 URL/history 的限定 Chromium 验收**

当前 City View Districts 验收基线：**Phase 5AV · 审核行政区 GDP/医师/本专科生、正确单位、null/0 与无行业数据边界的限定 Chromium 验收**

当前 City View Citizens 验收基线：**Phase 5BC · 真实省级普查年龄/教育/户口登记地、全国对照、精确表格、原生披露及键盘/触控类别审查的限定 Chromium 验收**

当前中国报告验收基线：**Phase 5AZ · 2020 普查人口、2024(r) 百万 CNY GDP、NBS 2024 三次产业就业、同口径排行榜及失业/科技/文化诚实 null 的限定 Chromium 验收**

当前渲染诊断验收基线：**Phase 5AT · 真实 cache/RAF/warm-up/sprite 快照、DPR-only 修复、idle 与有限动画的限定 Chromium 验收**

当前 DPR2/紧凑布局验收基线：**Phase 5AH · 真实 DPR2、720×450/512×384 等效布局代理、中文系统字体回退与 Share PNG 的限定 Chromium 验收**

当前移动/键盘/减弱动态验收基线：**Phase 5AG · 限定全国/quick、Energy、南京 City View/Landcover 与现有菜单的 Chromium 移动、键盘和 reduced-motion 修复**

当前深链/历史验收基线：**Phase 5AF · 现有 lens/place/Advisor/City View/layer/band/filter 深链、Back/Forward 与 flight reload**

当前城市交互验收基线：**Phase 5AO + Phase 5Z · City View 精确网格资源与地图双向联动、进入/退出、深链、相机/资源恢复与移动 sheet**

透镜交互验收基线：**Phase 5Y · 现有 20 透镜注册表、格式化、picker/recents 与年份语义**

当前土地覆盖验收基线：**Phase 5W · 山西土地覆盖及扩展缓存**

文档更新：**2026-12-03**

技术形态：**静态 Web 应用 · Canvas · 原生 ES Modules · 离线可运行 · 无 API Key**

> **项目定位：这是真实数据可视化和策略地图界面，不是已经完成的《文明》回合制游戏。**
>
> 当前没有完整的回合、战争、外交、科技树、资源生产或胜利条件。已实现功能与未完成事项均在下方明确列出。

---

## 快速预览

### 全国地图

![ChinaCiv 最终全国地图与中英文城市搜索](docs/media/showcase/01-national-search.jpg)

### 2 分 38 秒中文长介绍视频

最终长介绍视频已在本地完成：**158.000 秒、1920×1080、30 fps、4,740 帧**，包含真实连续操作、中文字幕、原创合成音轨和 AAC-LC 立体声。它与上方 20 张最终截图均采集自同一产品提交 `3cf113e66a8ec4422b512343e272d47b43592529`；后续提交只加入媒体、工具和文档。

- H.264 High/yuv420p + 48 kHz AAC-LC；独立媒体验收 **64/64 PASS**
- 完整音视频解码零错误、无黑帧、Fast Start；实测 −16.12 LUFS / −4.52 dBTP
- MP4：39,167,440 bytes；SHA-256 `96140bfc802ae37407ddcb7de832cd23944dff0d7532314bfa0dedeeb4bc3bda`
- [视频制作、章节、真实操作及完整验收报告](full/docs/FINAL_SHOWCASE_VIDEO.md) · [机器可读 manifest](docs/media/showcase/final-video-manifest.json)

本地交付路径为 `outputs/chinaciv/final-showcase/video/chinaciv-final-showcase-1080p.mp4`（在本工作区的绝对路径见报告）。大文件未塞进 Git 历史。目标私有 Release 为 `chinaciv-final-showcase-v1`，但当前环境到 `api.github.com` 的 TLS 连接失败，**上传、Asset API 回读及正式 Release 链接仍待完成，尚不能视为已远程交付**。

### 30 秒完整预告片

[![ChinaCiv 预告片动态预览](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-preview.gif)](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-trailer-1080p.mp4)

**[▶ 打开 / 下载 1080p 完整预告片](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-trailer-1080p.mp4)**

MP4 与 GIF 的规范入口是私有 Release **`chinaciv-media-v1`**，访问需要 `WilShi/chinaciv` 授权。授权检出中可从仓库根目录恢复并核验本地副本：

```bash
# 私有 Release 需要认证时，先在环境中设置 CHINACIV_RELEASE_TOKEN；
# 也支持 GITHUB_TOKEN / GH_TOKEN，不要把令牌写进命令行或文档。
python3 scripts/restore_media.py
```

脚本只使用 Python 标准库，逐字节核验固定大小与 SHA-256 后才原子替换；有效文件已存在时直接成功且不联网。现有不匹配文件会被拒绝覆盖，只有人工确认后才使用 `--force`。恢复完成后，媒体检查和离线验收不再需要访问 Release；可通过 `CHINACIV_TRAILER_MP4` 显式指定预告片路径。

- 1920 × 1080，30 fps，900 帧，30.000 秒
- H.264 视频 + 48 kHz 立体声 AAC，原创合成音轨
- 完整解码无错误，Fast Start，16/16 媒体验收通过
- 实测响度 −15.64 LUFS，真峰值 −1.43 dBTP
- GIF 是完整预告片第 3–11 秒的低分辨率预览，不替代原始 MP4

### 最终功能截图

以下精选画面与其余图片共同构成 **20 张 quality=90 最终 JPEG**，均由产品提交 `3cf113e66a8ec4422b512343e272d47b43592529` 的真实本地应用、生产 JSON 和 Chromium 操作生成；后续媒体提交只增加展示文件与文档，不改动产品界面。完整集合包含桌面、390×844 移动、City View、Explorer、Almanac、报告、分享下载、艺术画廊与性能诊断。

| City View 真实对比 | Explorer 真实数值散点 |
|---|---|
| ![City View 城市规模与官方指标对比](docs/media/showcase/07-city-compare.jpg) | ![Explorer 真实 X/Y、大小与颜色编码散点图](docs/media/showcase/11-explorer-scatter.jpg) |
| **390×844 移动导航** | **WorldCover 有效覆盖与来源** |
| ![390×844 移动端导航与真实行政几何](docs/media/showcase/18-mobile-navigation.jpg) | ![ESA WorldCover 有效覆盖、类别读数与许可](docs/media/showcase/03-worldcover-valid.jpg) |

**[查看全部 20 张最终截图](docs/GALLERY.md#最终功能展示20-张)** · [逐图 URL、状态、SHA 与网络取证](docs/media/showcase/manifest.json) · [独立 Chromium 211/211 审计报告](full/docs/FINAL_SHOWCASE_SCREENSHOTS.md)

**更多内容：** [完整截图与视频画廊](docs/GALLERY.md) · [详细技术与数据文档](full/README.md)

---

## 现在已经能做什么

| 模块 | 当前真实能力 |
|---|---|
| 全国底图 | 34 个省级要素及 `100000_JD`，中国 Albers 等积投影，独立南海插图 |
| 行政区划 | **333/333 个地级单位**；**2,819/2,842 个已核验县级要素**，23 个真实缺口显式记录 |
| 地图交互 | 平移、缩放、重置、真实几何框选、Canvas 点选、省/市/县详情与中英文搜索 |
| 城市 | 80 个 Natural Earth 城市点；南京、宁波拥有稳定 ID、构建保护和 City View 回归测试 |
| 数据透镜 | **20 个透镜**，覆盖 GDP、人口、收入、就业、年龄、教育、迁移、研发、学生、医疗、图书馆、货运、高程、水深、地形、地震和树木覆盖等 |
| 自然地理 | ETOPO1 高程/水深、Natural Earth 河湖、概化道路与铁路 |
| 资源与设施 | WRI 电力设施、MRDS 矿床、OurAirports/CAAC 机场与 USGS 地震记录 |
| 官方统计 | NBS 2025 年鉴、2020 人口普查、省级市民背景及经审核的城市连接 |
| 高校奇观 | 143 所双一流高校完成明确名称匹配，4 所保持未映射；点位是城市中心示意，不是校园坐标 |
| 港口与商业 | 23 个沿海港口的 2024 年官方吞吐量及全国控制值；坐标未审核前全部为 `null` |
| 土地覆盖 | ESA WorldCover 2021，当前 **21 个省级范围、64 tiles、2,284 个覆盖网格、71,950,435 个有效样本** |
| 顾问与浏览器 | 9 个 Advisors、Explorer、来源/年份感知详情、Almanac、City View、移动端布局 |
| 美术与影像 | 原创开发美术、城市视图、158 秒中文长介绍视频、30 秒预告片与 20 张同一最终产品 HEAD 的展示 JPEG |
| 离线与复现 | 生成数据随仓库提供；来源缓存、SHA-256、确定性构建、契约与浏览器测试 |

### 南京与宁波的永久保护

- 南京：`ne-1159151385`，adcode `320100`，英文名 `Nanjing`
- 宁波：`ne-1159149925`，adcode `330200`，英文名 `Ningbo`
- 两城均具备构建保留、60 城配置保留、中英文搜索、地图定位/选择和 City View 验收
- **宁波城市点不会冒充“宁波—舟山港”港口位置**；港口坐标未独立审核前继续保持 `null`

---

## 界面截图

以下均为真实应用在对应阶段验收时生成的 JPEG，不是概念图。早期阶段截图用于展示该模块；最新土地覆盖状态以 Phase 5W 报告和本文数字为准，既有 Phase 5R 图是历史验收画面。

### 官方统计与高校奇观

| NBS 官方统计顾问 | 双一流高校奇观 |
|---|---|
| ![NBS 官方统计顾问](docs/media/official-statistics.jpg) | ![双一流高校奇观](docs/media/university-wonders.jpg) |

### 港口商业与全国县级 Explorer

| 沿海港口吞吐量 | 全国县级 Explorer |
|---|---|
| ![沿海港口吞吐量](docs/media/ports-commerce.jpg) | ![全国县级 Explorer](docs/media/county-explorer.jpg) |

### 行政几何与土地覆盖

| 真实行政几何与网格选择 | Phase 5R 土地覆盖 |
|---|---|
| ![真实行政几何与网格选择](docs/media/county-geometry.jpg) | ![Phase 5R 土地覆盖](docs/media/land-cover.jpg) |

### 贵阳 Explorer 与 City View

| 贵阳真实行政路径 | 贵阳城市视图 |
|---|---|
| ![贵阳 Explorer](docs/media/guiyang-explorer.jpg) | ![贵阳 City View](docs/media/guiyang-cityview.jpg) |

### 广州与成都 City View

| 广州 | 成都 |
|---|---|
| ![广州 City View](docs/media/guangzhou-cityview.jpg) | ![成都 City View](docs/media/chengdu-cityview.jpg) |

### 南京与宁波 City View

| 南京 | 宁波 |
|---|---|
| ![南京 City View](docs/media/nanjing-cityview.jpg) | ![宁波 City View](docs/media/ningbo-cityview.jpg) |

### 移动端

| 移动端土地覆盖 · 390×844 | 南京移动端 City View · 390×844 |
|---|---|
| ![移动端土地覆盖](docs/media/mobile-land-cover.jpg) | ![南京移动端 City View](docs/media/mobile-nanjing.jpg) |

<details>
<summary><strong>展开预告片关键帧</strong></summary>

| 开场 | 数据透镜 |
|---|---|
| ![预告片开场](docs/media/trailer-opening.jpg) | ![预告片数据透镜](docs/media/trailer-data.jpg) |

| 顾问与 Explorer | 结束画面 |
|---|---|
| ![预告片顾问与 Explorer](docs/media/trailer-advisors.jpg) | ![预告片结束画面](docs/media/trailer-poster.jpg) |

</details>

---

## 当前数据覆盖：精确边界

| 数据 | 已覆盖 | 未覆盖 / 不能这样解读 |
|---|---|---|
| 地级几何 | 333/333 | 技术演示几何，不是获批标准地图 |
| 县级几何 | 2,819/2,842；3,152 个地级+县级要素；1,111,258 个源顶点 | 23 个新 adcode 缺口；不是 2,842/2,842 |
| 城市点 | 80 个 Natural Earth 记录 | 不是完整城市名录；人口定义和年份不一 |
| 省级统计 | 31 个大陆省级单元的多类官方/普查字段 | 香港、澳门、台湾相关缺失值保持 `null`，不当作 0 |
| 县级社会经济数据 | 尚无全国县级观测 | 行政几何存在不代表人口、GDP、面积或密度已知 |
| 双一流高校 | 143 个明确匹配；4 个明确未映射 | 名单顺序不是排名；城市中心点不是校园位置 |
| 沿海港口 | 23 条港口吞吐量 + 全国控制值 | 无审核坐标；没有贸易额或进出口拆分 |
| ESA 土地覆盖 | 北京、天津、河北、山西、上海、江苏、浙江、安徽、福建、广东、广西、海南、河南、湖北、湖南、江西、山东、重庆、四川、贵州、云南；共 64 tiles / 71,950,435 个有效样本 | 其余区域未覆盖；12,356 个网格仍为 `null`，不是全国土地覆盖 |
| 铁路货运 OD | 空数据状态 | 未通过独立核验，不生成路线、吨位或 OD 对 |

### `null` 不是 `0`

缺失、未覆盖、未审核、未映射和不适用均保留为 `null` 或明确的 empty/unavailable 状态。项目不会把缺失统计数据改写成零，也不会伪造来源、坐标、路线、吨位、产量或行政归属。

---

## 本地运行

### 直接运行已生成的应用

要求 Python 3.11+。浏览器端不需要 npm、框架、API Key 或构建步骤。

**仓库可见性：`WilShi/chinaciv` 保持私有。** 请在已经获得授权的本地检出中运行；匿名访问或 clone 返回 404 是私有限制，不是公开下载入口。是否公开由用户在标准地图与审核风险解决后另行决定，本阶段不执行公开操作。

```bash
cd /path/to/authorized/chinaciv/full
python3 -m pipeline serve --port 8765
```

打开 **http://127.0.0.1:8765**。请不要用 `file://` 直接打开，浏览器会限制 ES Modules 和 `fetch`。

常用快捷键：`/` 搜索，`+` / `-` 缩放，`0` 重置，`?` 查看来源与方法，`Esc` 关闭详情或对话框。触屏支持拖动与双指缩放。

### 从已缓存来源离线重建

```bash
cd full
python3 -m pipeline all --offline
python3 -m pipeline check
```

默认使用 80 个 Natural Earth 城市点、标称 25 km 的六边形中心到顶点半径：

```bash
python3 -m pipeline all --offline --hex-size 30 --cities 60
```

`CHINACIV_RAW`、`CHINACIV_CACHE`、`CHINACIV_INTERIM` 和 `CHINACIV_WEB_DATA` 支持隔离集成构建。验收脚本和预告片工具的派生产物统一写入 `CHINACIV_OUT`，默认是当前工作目录的 `./out/`；仓库根由脚本自身位置推导，不依赖作者机器路径。完整重建方法、OCR 复核工具与缓存规则见 [full/README.md](full/README.md)。

Phase 5W 的 WorldCover 原始栅格分为两层：主层仍在 `full/data/cache/worldcover_2021`，包含 54 个既有 TIFF、3 个索引 XML 和 manifest，共 58 个文件、4,185,470,937 字节，原有 4 GiB 硬预算不变；扩展层默认在仓库同级 `../chinaciv-external-cache/worldcover_2021`，包含云南 4 个、北京 2 个、天津/河北 3 个和山西新增 1 个 TIFF 及独立 manifest，共 11 个文件、871,886,348 字节，其中 selected TIFF 为 871,881,262 字节，独立预算 1 GiB。两层合计 64 个 selected tiles、5,057,357,285 字节，浏览器 JSON 只记录逻辑层和可迁移重建说明，不保存机器绝对路径。

扩展层可用 `CHINACIV_WORLDCOVER_EXTENSION` 覆盖，但变量必须指向实际的 `worldcover_2021` 目录：

```bash
cd full
# 可选：迁移扩展层后设置，默认仓库同级位置无需设置
export CHINACIV_WORLDCOVER_EXTENSION=/absolute/path/to/worldcover_2021
# 只有缺少云南/北京 6 个扩展 COG 时才在线获取；既有主层对象复用
python3 -m pipeline process worldcover_2021
# 之后完全使用本地两层缓存重建与核验
python3 -m pipeline all --offline
python3 -m pipeline check
```

完整命令、清单/哈希约束与隔离变量见 [full/README.md](full/README.md) 和 [Phase 5W 报告](full/docs/PHASE5W_REPORT.md)。

---

## 验收与复现证据

### Phase 5BA–5BC 三路并行开发与联合验收

三个独立 Kimi Code worktree 分别完成 Explorer 全结果散点图的真实大小/颜色编码、Almanac 生产派生核心指标目录和 City View 居民省级普查可访问交互，再由主线逐一审查 exitcode/diff/局部提交、独立预合并复跑、cherry-pick 与组合验收。5BA 保留真实 0/负数/null、缺失视觉、键盘/触控地图选择、5AR 状态与 5AU CSV 字节；5BB 复用 5AZ 统计模型并只提供已有 state/lens/Advisor 入口；5BC 只按真实 `province_id` 展示省级普查，不伪造城市/县级、职业或通勤数据。

| 联合检查 | 主线实测 |
|---|---:|
| 组合 JS / 语法 / HTTP | **267/267 + MP4；275/275；129/129 PASS** |
| full 生产契约 / 根 MVP | **16/16；15/15 PASS** |
| 5BA / 5BB / 5BC | **46/46；93/93；30/30 Chromium** |
| 5AX / 5AY / 5AA 直接回归 | **40/40；82/82；56/56 Chromium** |
| 总计 / 独立媒体 | **347/347 Chromium；14/14 media PASS** |

两条重型浏览器 lane 均 exitcode=0，无需资源隔离恢复。5BA 的真实 before 报告/CSV 已作为精确 SHA 门禁 fixture 纳入干净输出验收；5BC 发现的旧 5AA 固定 wheel 缺陷在未修改基线上复现，并只修正测试输入/等待，改动树与原始基线控制均为 56/56 + 4/4。详见 [5BA](full/docs/PHASE5BA_REPORT.md)、[5BB](full/docs/PHASE5BB_REPORT.md)、[5BC](full/docs/PHASE5BC_REPORT.md) 和 [主线联合验收报告](full/docs/PHASE5BA_5BC_INTEGRATION.md)。本批未改生产 JSON，不冒称 brush、增长/失业/城市行业、完整 Almanac、全国数据、公开地图合规、非 Chromium、完整离线重建或远程 CI 已完成；没有 push 或部署。用户要求的 **20 张最终展示 JPEG 已完成并通过独立审计**；最终长介绍视频、私有 Release 与 Asset API 回读仍单独制作和验收，不在此提前冒称完成。

### Phase 5AX–5AZ 三路并行开发与联合验收

三个独立 Kimi Code worktree 分别完成 Explorer 全结果数值散点图、Almanac 851 条 USGS 物理事件目录和中国 top-bar 报告口径修复，再由主线逐一审查 exitcode/diff/局部提交、独立预合并复跑、cherry-pick 与组合验收。5AX 保留稳定 ID、0/负数/null、linear/log 排除计数、键盘点导航、地图选择、5AR 状态与 5AU CSV 字节契约；5AY 复用共享 disasters loader 和既有 earthquakes 图层，提供真实搜索/筛选/排序/分页；5AZ 严格分离 2024(r) GDP、2020 普查人口与 NBS 2024 就业，不生成跨年份人均、增长、失业或城市行业结论。

| 联合检查 | 主线实测 |
|---|---:|
| 组合 JS / 语法 / HTTP | **239/239 + MP4；261/261；127/127 PASS** |
| full 生产契约 / 根 MVP | **16/16；15/15 PASS** |
| 5AX / 5AY / 5AZ | **40/40；82/82；66/66 Chromium** |
| 5AU / 5AW / 5Y 直接回归 | **27/27；92/92；68/68 Chromium** |
| 总计 / 独立媒体 | **375/375 Chromium；12/12 media PASS** |

两条重型浏览器 lane 均完成，无需隔离恢复。5AX 的干净输出使用基线真实 before 报告与上海 CSV fixture，并强制原 baseline ID 和两份证据的精确 SHA-256；所有 after 功能与 CSV 字节断言仍实际执行。详见 [5AX](full/docs/PHASE5AX_REPORT.md)、[5AY](full/docs/PHASE5AY_REPORT.md)、[5AZ](full/docs/PHASE5AZ_REPORT.md) 和 [主线联合验收报告](full/docs/PHASE5AX_5AZ_INTEGRATION.md)。本批未改生产 JSON，不冒称点大小/颜色、brush、单事件定位、灾害损失/死亡/风险、完整 Almanac、全国数据、公开地图合规、非 Chromium、完整离线重建或远程 CI 已完成；没有 push 或部署。

### Phase 5AU–5AW 三路并行开发与联合验收

三个独立 Kimi Code worktree 分别完成 Explorer 当前全集安全 CSV、City View Districts 审核行政区指标和 Almanac 真实交通设施目录，再由主线逐一审查 exitcode/diff/局部提交、cherry-pick 与组合复跑。5AU 保留稳定 ID、当前过滤/搜索/排序/可见列、null/0 与公式注入防护；5AV 正确区分行政区统计、NE 点和无行业岗位表；5AW 从现有生产数据派生道路、铁路、585 机场/65 CAAC 连接和 23 港口，复用共享 loader 与既有 roads/rail/hubs 图层。

| 联合检查 | 主线实测 |
|---|---:|
| 组合 JS / 语法 / HTTP | **205/205 + MP4；246/246；124/124 PASS** |
| full 生产契约 / 根 MVP | **16/16；15/15 PASS** |
| 5AU / 5AV / 5AW | **27/27；27/27；92/92 Chromium** |
| 5AR / 5AS / 5AP 直接回归 | **41/41；29/29；49/49 Chromium** |
| 总计 / 独立媒体 | **265/265 Chromium；10/10 media PASS** |

首次干净集成输出缺少 5AU before 报告，已保留原始失败并用真实基线证据 fixture + baseline/生产哈希校验修复，未跳过 after 断言。最终两路重型浏览器运行时，5AW/5AR 分别在 66 项和 34 项已通过后出现等待超时；原始日志与 exitcode 保留，未改产品断言或等待门限。随后以单 lane、相同代码/命令和独立输出完整复跑，与 5AS/5AP 一起全部通过。详见 [5AU](full/docs/PHASE5AU_REPORT.md)、[5AV](full/docs/PHASE5AV_REPORT.md)、[5AW](full/docs/PHASE5AW_REPORT.md) 和 [主线联合验收报告](full/docs/PHASE5AU_5AW_INTEGRATION.md)。本批未改生产 JSON，不冒称完整图表/brush、行业 LQ/城区、路线长度/OD、港口坐标、完整 Almanac、全国数据、公开地图合规、非 Chromium、真实屏幕阅读器、完整离线重建或远程 CI 已完成；没有 push 或部署。

### Phase 5AR–5AT 三路并行开发与联合验收

三个独立 Kimi Code worktree 分别完成 Explorer 真实字段操作、City View Compare 两组口径和渲染性能诊断，再由主线逐一审查、cherry-pick 与组合复跑。5AR 保留真实 null 和实体几何，提供过滤、列、排序、搜索、分页及版本化恢复；5AS 将同一 NE 点的 pop_max/pop_min/rank 与审核行政区 2024 GDP/医生/本专科生严格分开，缺失official记录不填0，并支持 compare URL/history；5AT 新增真实性能快照并修复 DPR-only 旧缓存，不引入持续 RAF 或重写 renderer。

| 联合检查 | 主线实测 |
|---|---:|
| 组合 JS / 语法 / HTTP | **178/178 + MP4；232/232；121/121 PASS** |
| full 生产契约 / 根 MVP | **16/16；15/15 PASS** |
| 5AR / 5AS / 5AT | **41/41；29/29；96/96 Chromium** |
| 5AF 隔离直接回归 | **107/107 Chromium** |
| 独立媒体审计 | **5AR 2/2；5AS 2/2；5AF 4/4** |

两路重型浏览器并发时，5AF 在37项已通过后发生一次20秒等待超时；原始失败日志与报告均保留。没有放宽断言或延长门限，随后以隔离输出完整复跑并通过107/107 + 4/4。详见 [5AR](full/docs/PHASE5AR_REPORT.md)、[5AS](full/docs/PHASE5AS_REPORT.md)、[5AT](full/docs/PHASE5AT_REPORT.md) 和 [主线联合验收报告](full/docs/PHASE5AR_5AT_INTEGRATION.md)。本批未改生产 JSON，不冒称完整 Explorer 图表矩阵、Almanac、全国数据、公开地图合规、非 Chromium、真实屏幕阅读器、完整离线重建或远程 CI 已完成；没有 push 或部署。

### Phase 5AO–5AQ 三路并行开发与联合验收

三个独立 Kimi Code worktree 分别完成 City View 资源、Almanac 资源目录和共享图标矩阵，再由主线逐一审查、合并和复跑。5AO 只用生产 footprint/锚点 cell 的精确相交，不把同网格记录冒充城市行政归属；南京 6 条记录可双向定位，深圳空态与不可用状态分离。5AP 从现有 JSON 派生 7 类、1,905 条记录、852 个有限值和 1,053 个 null，提供真实来源、阈值、同单位 mapped-sum 与 Energy 深链。5AQ 对账 98 个 canonical 与 35 个 alias，修复原型链键误判，并验收完整明暗、SVG/Canvas、bare/medallion、14/20/32 px、DPR1/2 矩阵。

| 联合检查 | 主线实测 |
|---|---:|
| 完整 JS / 语法 / HTTP | **156/156；220/220；118/118 PASS** |
| full 生产契约 / 根 MVP | **16/16；15/15 PASS** |
| 5AO / 5AP / 5AQ | **27/27；49/49；75/75 Chromium** |
| 5AA / 5Z / 5AM / 5AN / 5AJ / 5AI 回归 | **56/56；62/62；40/40；50/50；115/115；172/172** |
| 总计 / 独立媒体 | **646/646 Chromium；30/30 media PASS** |

旧 5AA 南京资源空态断言已按 5AO 的真实六条精确网格记录更新，其余故障与移动断言保留。并行高负载下出现的两次失败均保留日志；5AP 隔离全量复跑通过，5AA 更新契约后通过。详见 [5AO](full/docs/PHASE5AO_REPORT.md)、[5AP](full/docs/PHASE5AP_REPORT.md)、[5AQ](full/docs/PHASE5AQ_REPORT.md) 和 [主线联合验收报告](full/docs/PHASE5AO_5AQ_INTEGRATION.md)。本批次未改生产 JSON，不冒称完整 Almanac、全国数据、公开地图合规、非 Chromium、真实屏幕阅读器、完整离线重建或远程 CI 已完成；没有 push 或部署。

### Phase 5AN 限定 Almanac 透镜目录与真实透镜链接验收

真实 before 以未修改代码和 Chromium 149 通过 **15/15** 观察：`page=lenses` 虽有 20 组名称/说明，却没有生产 group 目录或任何透镜操作；GDP、population、relief 深链、band、Back/Forward、焦点与移动滚动基线同时留存。实现只读取既有 `lenses.json` 和 `sources.json`，按 10 个生产 group 顺序列出 20 个唯一透镜，展示真实 description/note/unit/source/scale/domain/category/vintage/scope/higher_is；domain 明确只是着色刻度，null 不填 0，relief 保持四个类别。原生“应用到地图”链接复用 core `lens=<id>`，删除 `page` 与旧 band，保留兼容选择、相机、layers、advisor 和 extension hash，不建立第二套透镜状态。

Focused **8/8**、真实 Chromium **50/50** 与独立 media **4/4** 已通过。GDP、population、relief、含真实 0/null 的 earthquakes 均实测直接加载与 Reload；鼠标、键盘、真实 tooltip、图例刻度/类别、地图/minimap 像素、picker parity、精确 Back/Forward、复杂 hash 和 390×844 全部 20 个可达操作均有断言。四张 quality=90 JPEG 只在全部浏览器断言后写入，并由另一 Chromium 进程 decode、核对 SHA/尺寸/文字/不同 UI，并重放相同 final map/minimap/UI frame。详见 [Phase 5AN 报告](full/docs/PHASE5AN_REPORT.md)。

本项为 **PARTIAL / bounded VERIFIED**：只完成现有数据的透镜目录与链接，不是完整 Almanac、新统计指标或全国数据 Completion。公开地图合规、reference、公开部署、非 Chromium、真实屏幕阅读器、完整设备矩阵与本阶段完整离线重建仍未完成；没有 push 或部署。

### Phase 5AM 限定 Almanac 省级目录与真实链接验收

| 检查 | 实测结果 |
|---|---:|
| 未修改真实 before / focused | **9/9 before；8/8 focused PASS** |
| 真实 Chromium / 独立媒体审计 | **40/40 assertions；4/4 PASS** |
| 全部 JS / 语法 / HTTP | **127/127；200/200；115/115 PASS** |
| 根及 full 生产契约 / 根 MVP | **PASS + 16/16；15/15 PASS** |
| Phase 5AJ/5AF/5AB/5AL/5AC/5AK 独立回归 | **619/619 Chromium；24/24 media；5AK package 7/7 PASS** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

真实 before 证明 `page=states` 只有两段说明，没有 34 条生产记录、表格或省份操作；现有台湾深链、Reload、Back、focus recovery 与移动布局同时留存。实现只读取既有 `states.json`，按原顺序列出 34 个唯一 adcode、中英文名、两个独立 GDP 字段与 2020 人口；31 个大陆单元汇总即时重算，港澳台三项均为 `null / 未覆盖`，`100000_JD` 不进入目录。每行原生链接复用 core `state=<adcode>` 与既有详情，不建立第二套选择状态；江苏、台湾、广东的直接加载/Reload、鼠标/键盘、Back/Forward、复杂 hash 和 390×844 touch 均实测。四张 quality=90 JPEG 只在全部断言后写入，并由另一 Chromium 进程 decode、重放 final UI/frame 且逐字节一致。详见 [Phase 5AM 报告](full/docs/PHASE5AM_REPORT.md)。

本项为 **PARTIAL / bounded VERIFIED**：只完成现有数据的省级目录与链接，不是完整 Almanac 或全国数据 Completion。公开地图合规、reference、公开部署、非 Chromium、真实屏幕阅读器、完整设备矩阵与本阶段完整离线重建仍未完成；没有 push 或部署。

### Phase 5AL 限定可选数据失败生命周期与 scoped degradation 验收

| 检查 | 实测结果 |
|---|---:|
| 未修改真实 API before / focused | **12/12 before；6/6 focused PASS** |
| 真实 Chromium / 独立媒体审计 | **41/41 assertions；4/4 PASS** |
| 全部 JS / 语法 / HTTP | **119/119；196/196；114/114 PASS** |
| 根及 full 生产契约 / 根 MVP | **PASS + 16/16；15/15 PASS** |
| Phase 5AA/5AC/5AF/5AB/5AD/5AK 独立回归 | **585/585 Chromium；27/27 media/PNG audit** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

真实 before 证明生产 `app.loadData` 曾把 500、坏 JSON 和 network abort 吞成 `null/unavailable`，且把合法 `0` 误报为 unavailable；Phase 5AA 旧 500 分支只是测试内 override。最小修复保留 404/200 `null` 的 unavailable 契约，让其他失败以同一个缓存 rejected Promise 进入 `failed`，每个名字仅一次请求、一次终态事件、不自动重试，并保留真实 `0/false/[]/{}`。City View、Advisor、layers、eager 与搜索均实测 scoped degradation；核心 404/坏 JSON 继续显示可操作中文 fatal。四张 quality=90 JPEG 只在全部断言后写入，并由另一 Chromium 进程 decode、重放 final UI/frame 且逐字节一致。详见 [Phase 5AL 报告](full/docs/PHASE5AL_REPORT.md)。

本项为 **PARTIAL / bounded VERIFIED**：只覆盖本地真实 HTTP + Chromium 149 的已列 fault/consumer 范围。全国 WorldCover、公开地图合规、reference、公开部署、非 Chromium、真实屏幕阅读器、完整设备矩阵和本阶段完整离线重建仍未完成；没有 push 或部署。

### Phase 5AK 限定确定性打包、真实下载与解压运行验收

| 检查 | 实测结果 |
|---|---:|
| focused 包完整性/污染/确定性测试 | **7/7 PASS** |
| 真实 Chromium / 独立 JPEG 审计 | **53/53 assertions；4/4 PASS** |
| 外部下载源码 clean-input 检查 | **12 PASS / 26 INPUT_MISSING SKIP / 0 FAIL；focused 7/7；JS 119/119；语法 192/192** |
| 全部 JS/MJS 语法 / HTTP | **196/196；114/114 PASS** |
| 根及 full 生产契约 / 根 MVP | **PASS + 16/16；15/15 PASS** |
| Phase 5AJ/5AE/5AD/5AI/5AC 独立回归 | **701/701 Chromium；23/23 media audit** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

两次全新构建的 outer/source ZIP 逐字节一致；完整 inventory、顺序、固定时间、0644、CRC、危险路径和敏感污染均有自动断言。outer 只解出预期 `chinaciv/` public site，source 含 17 个生产 JSON、真实 `package.json`/`package-lock.json`、运行/重建代码、真实 tests/docs/reviewed 与 dev gallery/trailer 源，不含 raw/cache、官方受限 JPG、WorldCover TIFF、node_modules、out/dist 或已有 ZIP。跟踪的 OG PNG 及真实现有 LICENSE/NOTICE 已进入包内。缺 manifest 的显式-prefix 负向 fixture 即使位于带 `test:js` 的祖先下也会 FAIL。

真实 Chromium 从 outer 的全新 `/nested/chinaciv/` 解压站点验证地图、Sources、City View、lens、Reload/Back/Forward 与 17 个数据请求；从 Help 实际下载 source ZIP，核对 HTTP 200、类型、CRC 和 SHA-256，再仅从该下载解压到仓库外路径并运行 clean-input 检查及另一 HTTP subpath 上的 Art Gallery/Trailer。clean JS 直接断言解根本身的 manifests，并用 `npm --prefix <解压根> run test:js`，实际 **119/119** 且无 Missing script。390×844 下载、Almanac、地图和无水平溢出均通过。四张 quality=90 JPEG 在全部断言后生成并由另一 Chromium 过程审计。旧 Phase 5AK 的 clean JS 曾受 npm 祖先 package 假阳性限制；当前外部解压 recovery 才是自包含证据。详见 [Phase 5AK 报告](full/docs/PHASE5AK_REPORT.md) 与 [Phase 5AL recovery 记录](full/docs/PHASE5AL_REPORT.md#recovery-self-contained-source-archive-and-explicit-npm-root)。

本项为 **PARTIAL / bounded VERIFIED**：只验收本地 deterministic package、非根 subpath、Help 下载和下载源码的现有 dev 页面。canonical 公开绝对 URL、公开部署、公开地图合规、全国 WorldCover、reference、非 Chromium、真实屏幕阅读器与完整设备矩阵仍未签收；没有重新渲染完整 MP4。

### Phase 5AJ 限定 Almanac 深链、历史、入口与生成元数据验收

| 检查 | 实测结果 |
|---|---:|
| focused / 全部 JS | **7/7；113/113** |
| 真实 Chromium / 独立 JPEG 审计 | **115/115 assertions；4/4 PASS** |
| 全部 JS/MJS 语法 / HTTP | **190/190；113/113 PASS** |
| 根及 full 生产契约 / 根 MVP | **PASS + 16/16；15/15 PASS** |
| Phase 5AE/5AF/5AB/5AD/5AC/5Z/5AA 独立回归 | **691/691 Chromium；31/31 media audit** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

真实基线复现 Almanac 打开/切页/关闭没有 URL/history、Sources 深链不恢复、Back 只改变被覆盖地图，以及焦点被移到 dialog 外后 Tab 仍可留在外部。最小修复复用现有 extension hash 注册、push/replace、debounce 与 paired-event 去重，以 `page=about/yields/states/terrain/lenses/resources/events/modules/sources` 表示九页；现有英文 alias 归一，unknown/malformed/duplicate 值安全移除且不污染其他 key。所有真实入口保持 Sources/Yields 语义；City View footer 不再因滚动到入口而改写显式 `section`。22 个来源的全部实际文件、20 个透镜及真实 yield/resource definitions 均由生产 JSON 动态核对。四张 quality=90 JPEG 在全部断言后写入并经另一 Chromium 过程审计。详见 [Phase 5AJ 报告](full/docs/PHASE5AJ_REPORT.md)。

本项仍为 **PARTIAL / bounded VERIFIED**：完整 Almanac 数据丰富页面、完整全国数据、公开地图合规、reference、非 Chromium、真实屏幕阅读器和完整跨浏览器/设备矩阵未签收。Phase 5AJ 当时的 source archive 缺失仅保留为其历史报告记录；当前真实打包下载与解压范围由 Phase 5AK 验收。

### Phase 5AI 限定 Art Gallery 身份、生命周期与像素验收

| 检查 | 实测结果 |
|---|---:|
| 九区真实 Chromium 验收 | **172/172** |
| 四张 quality=90 JPEG 独立审计 | **4/4** |
| focused / 全部 JS | **4/4；106/106** |
| Phase 5AH / 5T / 6B / 6C / 5AC 回归 | **64/64；19+30/49；31/31；7/7；250/250** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

真实基线复现美国地点/分类与合成身份混用，以及 painter 失败时 section 缺失、英文错误脱离对应区的问题；最小修复只涉及 `/dev/art.html` 开发画廊，不重写健康 renderer。现有 specimens 全保留，49 个 canvas 覆盖 98 个 canonical icons + 35 aliases、28 个 citizen kinds、29 个 wonder motifs、城市类别和四档 LOD。八区持续标明 **合成样例 / 非真实地点 / 不进入生产数据**；Banners 使用真实中国生产 ID，包括北京和真实 null-growth 记录。九区键盘导航、控件真实像素变化、横向滚动、中文 section 错误/重试、DPR1/DPR2 backing 和两次 Reload 的 49/49 确定性哈希均通过。四张 JPEG 在全部断言后写入并经另一 Chromium 过程 decode/对应审计。详见 [Phase 5AI 报告](full/docs/PHASE5AI_REPORT.md)。

本项仍为 **PARTIAL**：完整全国数据、公开地图合规、reference、完整 Almanac、非 Chromium、真实屏幕阅读器和完整跨浏览器/设备矩阵未签收。

### Phase 5AH 限定 DPR2、等效紧凑布局与中文字体回退验收

| 检查 | 实测结果 |
|---|---:|
| 新增 compact-layout 单元测试 / 完整 JS 单元 | **3/3；102/102 PASS** |
| 真实 Chromium / 独立 JPEG 审计 | **64/64 assertions；4/4 PASS** |
| 全部 JS/MJS 语法 / HTTP | **182/182；112/112 PASS** |
| 根及 full 生产契约 / 根 MVP | **PASS + 16/16；15/15 PASS** |
| Phase 5Z/5AA/5AB/5AD/5AE/5AF/5AG/5AC 独立回归 | **783/783 Chromium；35/35 media audit** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

真实基线在 **512×384** 复现 quick/City View/Energy 底部 sheet 仅留下 **132.8 CSS px** 可用地图高度的问题；最小修复仅在 480–700 px 宽且高度不超过 500 px 的紧凑横屏保留 240–300 px 侧 dock，修复后 City View/Energy 可用地图为 **272×344**，390×844 手机与 844×390 既有路径不变。真实 `deviceScaleFactor: 2` 覆盖主图/minimap backing、指针/触摸、相机/像素、resize、中文“南京”搜索、City View cell `8635` / `35,721`、Energy wind-only ≥1000 MW 和实际 Share 1600×900 PNG；CDP 确认可见中文使用系统 WenQuanYi Zen Hei 回退。四张 quality=90 JPEG 在 **64/64** 后写入并独立审计。详见 [Phase 5AH 报告](full/docs/PHASE5AH_REPORT.md)。

**720×450 与 512×384 只是 1440×900 与 1024×768 的 effective 200% CSS layout proxy，不是实际 browser zoom。** 本项仍为限定范围；非 Chromium、真实 200% browser zoom、完整 DPR2 矩阵、真实屏幕阅读器、完整 axe/Almanac/所有数据章节、全国 WorldCover、公开地图合规和 reference 对照均未签收。

### Phase 5AG 限定移动、键盘与 reduced-motion 验收

| 检查 | 实测结果 |
|---|---:|
| 新增 Camera 状态测试 / 完整 JS 单元 | **4/4；99/99 PASS** |
| 真实 Chromium / 独立 JPEG 审计 | **92/92 assertions；4/4 PASS** |
| 全部 JS/MJS 语法 / HTTP | **178/178；111/111 PASS** |
| 根及 full 生产契约 / 根 MVP | **PASS + 16/16；15/15 PASS** |
| Phase 5Z/5AA/5AB/5AD/5AE/5AF/5AC 独立回归 | **691/691 Chromium；31/31 media audit** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

真实基线复现并修复了 reduced-motion 相机 flight、City View tab 语义、Energy chart button role 与焦点恢复、Map menu 激活后焦点丢失，以及 844×390 quick panel 与 Energy 同时占位导致可用地图仅约 110 px 的缺陷。390×844 touch、844×390 旋转、桌面键盘、加载前和运行中 reduced-motion 均通过真实操作、CDP accessibility tree + DOM/ARIA、相机和主画布像素检查。四张 quality=90 JPEG 只在 **92/92** 后写入并独立审计。详见 [Phase 5AG 报告](full/docs/PHASE5AG_REPORT.md)。本项仍为限定范围；完整 mobile/accessibility 保持 **PARTIAL**，不冒称非 Chromium、真实屏幕阅读器、完整 axe、全面 DPR2/200% zoom、完整 Almanac/所有数据章节、全国 WorldCover、公开地图合规或 reference 对照完成。

### Phase 5AF 现有功能深链与历史验收

| 检查 | 实测结果 |
|---|---:|
| 新增 focused 状态测试 / 完整 JS 单元 | **10/10；95/95 PASS** |
| 真实 Chromium / 独立 JPEG 审计 | **107/107 assertions；4/4 PASS** |
| 全部 JS/MJS 语法 / HTTP | **175/175；111/111 PASS** |
| 根及 full 生产契约 / 根 MVP | **PASS + 16/16；15/15 PASS** |
| Phase 5Z/5AA/5AD/5AE/5AC 独立回归 | **531/531 Chromium；全部 media audit PASS** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

通过真实 Share 取得链接并在新页面恢复 Terrain/GDP、江苏/南京、全部现有 Advisor、City View/Landcover、layer 组合/all-off、Relief band 与 Energy 类型/MW filter。修复了 band/filter reload 丢失、空 `at` 分量误当 0，以及 Advisor 自动布局/旧相机覆盖显式 URL 相机。Back/Forward、异步旧响应隔离、真实 mid-flight reload、桌面与 390×844 touch 均有断言；四张 quality=90 JPEG 通过独立 decode/hash/content/final-frame 审计。详见 [Phase 5AF 报告](full/docs/PHASE5AF_REPORT.md)。本项只覆盖现有可见功能，不代表完整 Almanac、任意扩展 API、非 Chromium、完整移动/无障碍、全国 WorldCover 或公开地图合规已完成。

### Phase 5Z City View 状态、相机与移动 sheet 验收

| 检查 | 实测结果 |
|---|---:|
| 新增纯状态测试 / 完整 JS 单元 | **13/13；49/49 PASS** |
| 真实 Chromium / 独立 JPEG 审计 | **62/62 assertions；4/4 PASS** |
| 全部 JS/MJS 语法 / HTTP | **152/152；106/106 PASS** |
| 生产契约 / 根 MVP | **16/16；15/15 PASS** |
| Phase 5W 独立回归 | **74/74 Chromium；4/4 media audit** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

实测覆盖地图、搜索、报告、quick panel、深链/reload、Back/Forward、peer/neighbour、Escape/close/outside/province、资源与初始相机恢复、真实 canvas 像素、390×844 触摸和 844×390 旋转。修复了异步安装丢失 `view=city`、显式 `at` 被自动框选覆盖、`pointercancel` 误关闭、中国 sheet 缺少 grip 及中文城市 tooltip 误导。详见 [Phase 5Z 报告](full/docs/PHASE5Z_REPORT.md)。本项不代表 City View 其他数据丰富章节已完成。

### Phase 5Y 现有透镜注册表、recents 与年份语义验收

| 检查 | 实测结果 |
|---|---:|
| 新增 registry/format/recents 单元测试 | **11/11 PASS** |
| 真实 Chromium / 独立 JPEG 审计 | **68/68 assertions；4/4 PASS** |
| 注册表与生产网格 | **20 lenses / 10 groups / 14,640 values each** |
| 错误与请求 | **0 console errors / 0 failed required requests** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

本阶段只核验现有 20 个真实透镜。分类小数不再四舍五入为有效类别，小非零值不再显示成 0；quick/picker/L/Shift-L/URL 共用三项 MRU recents，损坏或不可用存储有确定降级。GDP 2024(r)、人口 2020、NBS 年鉴 2025 与字段参考期 2024 保持分离。详见 [Phase 5Y 报告](full/docs/PHASE5Y_REPORT.md)。新增公共指标、全国县级社会经济数据与全国土地覆盖仍未完成。

### Phase 5X 透镜 band 与分类隔离验收

| 检查 | 实测结果 |
|---|---:|
| 新增 lens-band 单元测试 / 完整 JS 单元 | **11/11；25/25 PASS** |
| 全部 JS/MJS 语法 / HTTP | **145/145；105/105 PASS** |
| 生产契约 / 根 MVP | **16/16；15/15 PASS** |
| Phase 5X 真实 Chromium | **80/80 assertions；0 console errors / 0 failed requests** |
| quality=90 JPEG 独立审计 | **4/4 PASS；桌面数值、桌面分类、390px 触控、Advisor+band** |
| Phase 5W 独立回归 | **74/74 Chromium；4/4 media audit** |
| 生产 JSON / 保护文档 | **17/17 逐字节一致；保护 SHA-256 不变** |

真实缺陷修复、审计矩阵、命令、Chromium 版本、最终像素与 JPEG 哈希详见 [Phase 5X 报告](full/docs/PHASE5X_REPORT.md)。证据保留在未跟踪的 `full/out/progress/phase5x/`；本阶段没有重建 WorldCover、修改生产 JSON、push 或部署。

### Phase 5W 山西当前范围验收

| 检查 | 实测结果 |
|---|---:|
| 生产契约（初始、离线内及最终） | **16 PASS / 0 WARN / 0 FAIL** |
| 历史 + Phase 5W 来源计划与真实栅格 | **41/41 PASS** |
| Phase 5W focused Python | **11/11 PASS** |
| 历史与当前输出契约 | **100/100 PASS** |
| 干净输入完整 discovery | **305 tests；123 个明确 `INPUT_MISSING` skips** |
| JavaScript 单元 / 语法 | **14/14；142/142 PASS** |
| 共享 fixture | **17/17 stages；1,596 个注册断言；0 builds** |
| HTTP 请求 | **105/105 PASS** |
| 真实 Chromium | **74/74 assertions；0 console errors / 0 failed requests** |
| 最终 JPEG 审计 | **4/4 PASS；quality 90；桌面与移动最终帧** |
| 独立完整离线重建 | **40/40 JSON byte-identical；全部保护输入 identical** |

实际山西计数、新 COG hash、重叠合并、城市路径、JPEG 与命令详见 [Phase 5W 报告](full/docs/PHASE5W_REPORT.md)。这些是本阶段 focused 与完整离线验收，不冒充全国土地覆盖或远程 Actions 状态。

### Phase 5V 天津与河北历史范围验收

| 检查 | 实测结果 |
|---|---:|
| 生产契约（初始、离线内及最终） | **16 PASS / 0 WARN / 0 FAIL** |
| 历史 + Phase 5V 来源计划与真实栅格 | **49/49 PASS** |
| Phase 5V focused Python | **9/9 PASS** |
| 历史与当前输出契约 | **104/104 PASS** |
| 物理、核心与分层缓存 | **30/30 PASS** |
| 干净输入完整发现 | **294 tests OK；117 个显式 INPUT_MISSING SKIP；0 FAIL** |
| 根 MVP / JavaScript 单元 / 语法 / HTTP | **15/15、14/14、139/139、105/105 PASS** |
| 真实 Chromium | **71/71 PASS**；0 控制台错误、0 失败请求 |
| quality=90 最终帧 JPEG | **4/4 PASS**，桌面/移动尺寸、hash、非均匀性与最终帧一致 |
| 独立完整离线重建 | **40/40 JSON 逐字节一致**（17 web + 23 interim） |
| 保护输入 | all cache 504、主层 58、扩展层 10、reviewed 108、reference 192、root raw 4、根文档 1、trailer 1 全部 identical |

离线审计时间为 **2026-12-01T21:43:18+00:00–2026-12-01T23:00:37+00:00**，`phase5v-offline-audit.json` 为 `pass=true`，SHA-256 `9dd97249e7b8538a755f885ab9c77bbec05c77cf9275d848a7dbc3eafd45810f`。实际天津/河北计数、三个新 COG hash、重叠合并、城市路径、JPEG 与命令详见 [Phase 5V 报告](full/docs/PHASE5V_REPORT.md)。这些是本阶段 focused 与完整离线验收，不冒充全国土地覆盖或远程 Actions 状态。

### Phase 5S 历史范围验收

| 检查 | 实测结果 |
|---|---:|
| 数据契约（离线审计前及最终短检查） | **16 PASS / 0 WARN / 0 FAIL** |
| Phase 5A–5S + 分层缓存 + 物理数据 + 强制城市 + 港口 focused Python | **150/150 PASS** |
| Phase 5S 来源 + 分层缓存测试 | **11/11 PASS**（其中 layering 9/9） |
| 根 MVP 回归 | **15/15 PASS** |
| JavaScript 单元测试 | **6/6 PASS** |
| JavaScript 语法检查 | **100/100 PASS** |
| HTTP 静态资源与 JSON | **105/105 PASS** |
| 真实 Chromium 范围断言 | **71/71 PASS**，无控制台错误或失败资源 |
| 既有 JPEG 只读解码、尺寸、非空、颜色和 hash | **4/4 PASS**，不改写画面 |
| 离线确定性 | **40/40 JSON 输出逐字节一致**（17 web + 23 interim） |
| 原始缓存、复核数据、参考文件和预告片保护 | web 17、interim 23、all cache 504、主层 58、扩展层 5、reviewed 108、reference 192、root raw 4、根文档 1、trailer 1 全部 identical |

离线审计时间为 **2026-11-30T02:02:46+00:00–2026-11-30T03:39:30+00:00**，退出码 0；`phase5s-offline-audit.json` 为 `pass=true`，SHA-256 `e363b53411af3b063d88a65283659ed2c223e200c48be1826bceed88b24b6ebb`。最终短命令 `python3 -m pipeline check` 的证据保存为 `phase5s-contract-final.log`。

说明：Phase 5S 的 150 项 Python 和 71 项 Chromium 是**该阶段的 focused 范围验收**，不冒充重新执行了所有历史完整套件。此前 Phase 5E 曾完成 127/127 全量 Python 与 232/232 Chromium 验收；每阶段精确日志和限制保存在对应报告中。本轮收尾未重跑长测试、构建或下载。

### Phase 6A：干净 checkout 与完整本地环境分开验收

| 环境 | 实际结果 |
|---|---|
| 无完整输入的干净 checkout：只含 Git 跟踪文件，无 ignored interim、WorldCover TIFF 或 NBS JPG | checker **12 PASS / 0 WARN / 7 SKIP / 0 FAIL**；unittest 共 **233 项，130 项实际通过、103 项带 INPUT_MISSING 原因的 SKIP，0 ERROR / 0 FAIL**；`python -S -m pipeline serve` 真实 HTTP **200** |
| 完整本地开发环境：主缓存 + WorldCover 扩展层 + 23 个 interim | checker **16 PASS / 0 WARN / 0 SKIP / 0 FAIL**；Phase 5A–5S focused **150/150 实际运行通过、0 SKIP**，不与干净 checkout 的 233 项混用 |

干净 checkout 的 SKIP 只表示缺少本地大型缓存或派生输入；生产 JSON 结构、数值、单位、几何、哈希和语义错误仍为 FAIL。23 个 ignored interim（约 74.5 MB）没有盲目入库，NBS JPG 和约 4 GB 主层 TIFF 也未新增到 Git；已跟踪的小型缓存和生产 JSON 继续支撑可独立运行的测试。

CI 定义在 [`.github/workflows/ci.yml`](.github/workflows/ci.yml)，分为 Python、Node 和真实 Chromium 三个 job。远程 Actions 是否运行以仓库实际页面为准；本地等价结果不冒充远程绿色状态。

常用验证命令：

```bash
cd full
python3 -m unittest discover -s tests -v
node --test tests/js_core.test.mjs
python3 tests/http_smoke.py
node tests/browser_smoke.mjs
node web/dev/trailer/mp4.test.js
```

### 主要报告

- [Phase 5BA–5BC：三路并行开发的主线集成与联合验收](full/docs/PHASE5BA_5BC_INTEGRATION.md)
- [Phase 5BA：Explorer 全结果散点图的真实大小与颜色编码](full/docs/PHASE5BA_REPORT.md)
- [Phase 5BB：Almanac 核心指标的真实生产目录](full/docs/PHASE5BB_REPORT.md)
- [Phase 5BC：City View 居民省级普查的可访问真实交互](full/docs/PHASE5BC_REPORT.md)
- [Phase 5AX–5AZ：三路并行开发的主线集成与联合验收](full/docs/PHASE5AX_5AZ_INTEGRATION.md)
- [Phase 5AX：Explorer 全结果真实数值散点图](full/docs/PHASE5AX_REPORT.md)
- [Phase 5AY：Almanac 851 条 USGS 物理事件目录](full/docs/PHASE5AY_REPORT.md)
- [Phase 5AZ：中国 top-bar 报告的真实口径与排行榜](full/docs/PHASE5AZ_REPORT.md)
- [Phase 5AU–5AW：三路并行开发的主线集成与联合验收](full/docs/PHASE5AU_5AW_INTEGRATION.md)
- [Phase 5AU：Explorer 当前全集的安全 CSV 导出](full/docs/PHASE5AU_REPORT.md)
- [Phase 5AV：City View Districts 行政区指标与无行业数据语义](full/docs/PHASE5AV_REPORT.md)
- [Phase 5AW：Almanac 真实交通设施目录与既有地图联动](full/docs/PHASE5AW_REPORT.md)
- [Phase 5AR–5AT：三路并行开发的主线集成与联合验收](full/docs/PHASE5AR_5AT_INTEGRATION.md)
- [Phase 5AR：Explorer 真实字段过滤、列、排序与恢复](full/docs/PHASE5AR_REPORT.md)
- [Phase 5AS：City View Compare 两组真实口径](full/docs/PHASE5AS_REPORT.md)
- [Phase 5AT：静态缓存、idle、有限动画与 DPR 诊断](full/docs/PHASE5AT_REPORT.md)
- [Phase 5AO–5AQ：三路并行开发的主线集成与联合验收](full/docs/PHASE5AO_5AQ_INTEGRATION.md)
- [Phase 5AO：City View 精确网格资源与地图双向定位](full/docs/PHASE5AO_REPORT.md)
- [Phase 5AP：Almanac 真实资源目录与 Energy 联动](full/docs/PHASE5AP_REPORT.md)
- [Phase 5AQ：共享图标完整性、可访问 fallback 与画廊矩阵](full/docs/PHASE5AQ_REPORT.md)
- [Phase 5AN：现有生产透镜的 Almanac 目录与真实地图链接](full/docs/PHASE5AN_REPORT.md)
- [Phase 5AM：现有生产记录的 Almanac 省级目录与真实省份链接](full/docs/PHASE5AM_REPORT.md)
- [Phase 5AL：真实可选数据失败生命周期、scoped degradation 与核心 fatal](full/docs/PHASE5AL_REPORT.md)
- [Phase 5AK：确定性打包、Help 下载、解压 subpath 与源码 dev 页面](full/docs/PHASE5AK_REPORT.md)
- [Phase 5D：全国地级几何](full/docs/PHASE5D_REPORT.md)
- [Phase 5E：全国县级几何与缺口审计](full/docs/PHASE5E_REPORT.md)
- [Phase 5R：贵州土地覆盖历史验收](full/docs/PHASE5R_REPORT.md)
- [Phase 5S：云南土地覆盖与双层缓存历史验收](full/docs/PHASE5S_REPORT.md)
- [Phase 5U：北京土地覆盖与扩展缓存验收](full/docs/PHASE5U_REPORT.md)
- [Phase 5V：天津与河北土地覆盖及扩展缓存验收](full/docs/PHASE5V_REPORT.md)
- [Phase 5W：山西土地覆盖及扩展缓存验收](full/docs/PHASE5W_REPORT.md)
- [Phase 5X：透镜直方图 band、分类隔离与边界验收](full/docs/PHASE5X_REPORT.md)
- [Phase 5AG：限定移动、键盘与 reduced-motion 验收](full/docs/PHASE5AG_REPORT.md)
- [Phase 5AH：限定 DPR2、等效紧凑布局与中文字体回退验收](full/docs/PHASE5AH_REPORT.md)
- [Phase 5AI：限定 Art Gallery 身份、生命周期与像素验收](full/docs/PHASE5AI_REPORT.md)
- [Phase 5AJ：限定 Almanac 深链、历史、入口与生成元数据验收](full/docs/PHASE5AJ_REPORT.md)
- [完整预告片发布与媒体验收](full/docs/TRAILER_RELEASE_REPORT.md)
- [数据契约](full/docs/DATA_CONTRACTS.md)
- [来源、年份与复核说明](docs/DATA_SOURCES_FULL.md)

各 `PHASE*_REPORT.md` 是阶段完成时的历史快照；其中较旧的“当前覆盖”或“尚未上传”等描述不代表仓库今天的状态。跨阶段当前状态以本 README 和最新阶段报告为准。

---

## 尚未完成 / 后续路线

- [ ] 补齐或继续解释 23 个县级新 adcode 的真实来源缺口，不强行拼接到其他行政区
- [ ] 全国县级人口、经济、面积等社会统计数据及明确年份/来源
- [ ] 北京、天津、河北、山西、云南以外其他尚未覆盖省区的 ESA WorldCover 土地覆盖；当前 21 个省级范围不是全国覆盖
- [ ] 铁路货运 OD：只有出现可独立核验的新方法才继续，不重复失败 OCR
- [ ] 最终全量 Python、浏览器、确定性及跨阶段联合验收
- [ ] 若要扩展成真正游戏，再单独设计回合、战争、外交、生产与胜利条件
- [ ] 公开部署前更换/核验合规标准地图，并完成适用的中国地图审核

### 历史阻塞已解决：云南土地覆盖分层缓存

此前只读预检发现，若把云南新增的 334,084,786 字节官方栅格直接加入主缓存，将超过主层 4 GiB 硬预算。Phase 5S 已通过**主层保持不变 + 仓库外扩展层 + 双 manifest/SHA-256 核验**解决这一历史限制；没有裁掉云南几何、删除旧缓存、替换省份或伪造覆盖。云南完整 1 个 polygon、1 个 ring、1,053 个顶点均保留，12 个理论相交 tile 全部有官方发布，其中 4 个新增 COG 位于扩展层、8 个复用主层。

这只解决本地原始栅格重建的分层与预算问题，不代表全国土地覆盖、全国县级统计、铁路 OD 或完整游戏已经完成。原始 TIFF 仍不进入 Git。

---

## 仓库结构

```text
chinaciv/
├── README.md                 # 项目首页、真实状态、媒体与运行入口
├── docs/
│   ├── GALLERY.md            # 完整截图与视频画廊
│   ├── media/                # 验收 JPEG、Release 媒体清单与本地恢复目标
│   └── ...                   # 总体任务、数据来源和早期 MVP 验证
├── full/
│   ├── web/                  # 完整静态应用、Canvas 渲染和生成 JSON
│   ├── pipeline/             # 数据获取、审核、规范化与确定性构建
│   ├── tests/                # Python、JS、HTTP、Chromium 和媒体验证
│   ├── docs/                 # 各阶段报告与数据契约
│   └── data/                 # 缓存、审核转录与派生数据；大型 TIFF 不入库
├── pipeline/                 # 根 MVP 数据管道
├── web/                      # 早期独立 MVP，保留用于回归
└── tests/                    # 根 MVP 测试
```

### 大文件与来源数据

- JPEG 画廊随仓库保存；完整 MP4 与动态 GIF 的规范播放入口为私有 Release `chinaciv-media-v1`，tracked 副本已在 item-15 迁移批次中移除。用 `python3 scripts/restore_media.py` 可恢复并核验本地副本，恢复文件有意保持未跟踪；提交和推送状态见 [RELEASE_MEDIA.md](docs/RELEASE_MEDIA.md)。
- 冻结的上游 `reference/usaciv-source.zip` 已归档到私有 Release `usaciv-source-52b3b2c3cf18`；用 `python3 scripts/restore_upstream_source.py` 可恢复，脚本会核验 SHA-256、ZIP CRC 以及与冻结参考树的 189 文件逐字节一致性。上游 commit 未在归档中提供，因此按内容哈希版本化，不猜测 commit。
- ESA 原始 GeoTIFF 因部分超过 GitHub 100 MB 单文件限制，**不进入 Git**；主层与 `CHINACIV_WORLDCOVER_EXTENSION` 扩展层的清单、索引、SHA-256 和派生统计用于可复现重建，生产 JSON 与来源元数据入库。
- 官方 NBS/普查 JPG 的发布条款另行适用；复核 CSV、OCR 证据和来源哈希保留，不把原始图片当作 CC0 再分发。
- `.ocr-tools/`、本地临时构建产物和交付日志按 `.gitignore` 管理。

---

## 地图与数据合规

DataV 几何仅用于技术演示，**不是获批标准地图证据**。公开生产部署必须使用合规标准地图数据，并完成适用的中国地图审核。六边形归属采用中心点近似，不能据此计算精确行政面积；WorldCover 250 m 规则是面积代理采样，也不是完整 10 m 土地普查。

数据权利归原来源所有，包括 Natural Earth、NBS/中国统计出版社、ESA WorldCover/Copernicus、WRI、USGS、OurAirports、CAAC、DataV/阿里云及公开二手表整理者。应用内会展示来源、年份、单位、口径和限制。

---

## 致谢

视觉和产品思路受 Andrej Karpathy 的 [USACIV](https://karpathy.ai/usaciv) 启发。USACIV 原始架构、代码和美术按 MIT 许可保留署名，见 [full/LICENSE](full/LICENSE)。本项目不代表任何游戏发行商或数据发布机构的隶属、认可或背书。

---

**ChinaCiv 的核心原则：能验证的才展示，缺失的保持未知，阶段完成不等于整个项目完成。**
