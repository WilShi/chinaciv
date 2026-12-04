# ChinaCiv 开发指南

本文面向修改应用、数据管道和测试的贡献者。普通用户可直接按根目录 [README](../README.md) 运行已生成应用。

## 技术形态与目录

完整应用是静态 Web 应用：Canvas、原生 ES Modules、生产 JSON，无运行时 API Key 或前端框架。`full/pipeline/` 负责来源处理、审核、规范化与构建；浏览器直接读取 `full/web/data/` 中已提交的生成结果。

```text
full/
├── web/
│   ├── index.html         # 完整应用入口
│   ├── js/                # 地图、状态、City View、Explorer、Almanac 等
│   ├── data/              # 可运行生产 JSON，不应手工编造
│   └── dev/               # 开发画廊、诊断和预告片工具
├── pipeline/              # 构建、来源处理、服务与契约检查
├── tests/                 # Python、Node、HTTP、Chromium、媒体验收
├── data/cache/            # 固定来源快照；大型文件不入 Git
├── data/reviewed/         # 审核转录与 OCR 证据
└── docs/                  # 数据契约和历史阶段报告
```

根目录 `pipeline/`、`web/` 和 `tests/test_pipeline.py` 是早期独立 MVP，保留用于回归。不要把根 MVP 与 `full/` 完整应用的测试数量、覆盖范围或数据文件混为一谈。

## 环境准备

- Python 3.11+：运行与标准库测试。
- Node.js 24 与 npm：锁定的 JavaScript 测试和 Playwright。
- 完整来源处理的可选 Python 依赖由 `full/pyproject.toml` 的 `dev` extra 声明，包括 pandas、lxml 和 Playwright。
- 浏览器验收需要 Chromium；CI 使用 `npx playwright install --with-deps chromium`，已有系统依赖的本地环境可用 `npx playwright install chromium`。

```bash
cd full
python3 -m pip install -e '.[dev]'
npm ci --include=dev
npx playwright install chromium
```

只在已有检出中运行应用时，不需要执行上述安装：

```bash
python3 -m pipeline serve --port 8765
```

打开 <http://127.0.0.1:8765>。服务器应从 `full/` 启动；不要使用 `file://`。

## 构建与检查

```bash
python3 -m pipeline all --offline
python3 -m pipeline check
```

默认选择 80 个 Natural Earth 城市点和标称 25 km 的六边形中心到顶点半径。可在受支持范围内调整：

```bash
python3 -m pipeline all --offline --hex-size 30 --cities 60
```

南京 `ne-1159151385` / adcode `320100` 和宁波 `ne-1159149925` / adcode `330200` 受构建与回归保护，调整城市数量时不能丢失。宁波城市点也不能冒充宁波—舟山港位置。

生产 JSON 由固定输入生成，不要通过手工修改 JSON 来掩盖管道错误。数据改动必须同时保留来源、审核记录、哈希和确定性重建路径，详见 [数据治理](DATA_GOVERNANCE.md)。

### 干净检出与来源缓存

干净检出含有可运行生产 JSON，但没有所有 ignored interim 和大型来源输入。缺少这些输入时，测试会明确报告 `INPUT_MISSING` SKIP；不要生成空文件、假 TIFF 或假 JPG 来消除跳过。

首次需要完整重建时，按管道支持的方式在线获取并核验来源缓存，之后再使用 `--offline`。离线构建不得静默重新下载。官方来源的使用与再分发条款必须单独评估。

### WorldCover 两层缓存

主层位于 `full/data/cache/worldcover_2021`，扩展层默认是仓库同级的 `../chinaciv-external-cache/worldcover_2021`。可用 `CHINACIV_WORLDCOVER_EXTENSION` 指向迁移后的实际 `worldcover_2021` 目录：

```bash
export CHINACIV_WORLDCOVER_EXTENSION=/absolute/path/to/worldcover_2021
python3 -m pipeline process worldcover_2021
python3 -m pipeline all --offline
python3 -m pipeline check
```

`process` 只应在缺少对应官方对象时获取；`all --offline` 使用本地两层缓存。当前 64 个 selected tiles 的清单、索引和 SHA-256 用于验证，原始 GeoTIFF 不进入 Git。精确大小、预算和历史范围见 [Phase 5W 报告](../full/docs/PHASE5W_REPORT.md)。

### 隔离路径

- `CHINACIV_RAW`、`CHINACIV_CACHE`、`CHINACIV_INTERIM`、`CHINACIV_WEB_DATA`：隔离集成构建输入与输出。
- `CHINACIV_OUT`：测试、截图和打包产物，默认是当前工作目录的 `./out/`。
- `CHINACIV_TRAILER_MP4`：为既有媒体验收显式选择恢复后的 MP4。

仓库根由脚本自身位置推导，公开代码和文档不应依赖贡献者机器上的绝对工作区路径。

## 恢复媒体与上游源码

从仓库根目录：

```bash
python3 scripts/restore_media.py
python3 scripts/restore_upstream_source.py
```

这些标准库脚本通过固定 Release Asset ID 恢复既有 MP4/GIF 和 USACIV 源码 ZIP，验证字节数、SHA-256、ZIP CRC、上游 LICENSE 和冻结参考树。已有有效文件时不会联网；不匹配文件默认拒绝覆盖，只有人工确认后才使用 `--force`。

如果 Release 资产需要授权，可在环境中设置 `CHINACIV_RELEASE_TOKEN`、`GITHUB_TOKEN` 或 `GH_TOKEN`；不要把令牌作为命令行参数或写入公开材料。恢复命令可用不代表资产已经完成公开上传。最终宣传视频 `chinaciv-final-showcase-1080p.mp4` 的发布目标与验证状态以根 README 和主发布流程为准。

恢复后可运行对应测试：

```bash
python3 -m unittest discover -s full/tests -p 'test_media_release.py' -v
python3 -m unittest discover -s full/tests -p 'test_upstream_source_release.py' -v
```

大型 WorldCover TIFF 和官方 NBS/普查 JPG 不随 Git 分发，也不能通过上述媒体脚本恢复。完整来源重建需要按各来源条款单独取得并核验输入。

## 开发画廊与性能诊断

开发画廊不是生产统计页面。启动本地服务器后打开：

- <http://127.0.0.1:8765/dev/art.html>：检查 canonical/alias 图标、citizen、wonder、城市类别、LOD、SVG/Canvas、明暗主题和 DPR。
- 画廊中的性能区域：查看真实 cache、RAF、warm-up、sprite、绘制计数和有限动画状态。

画廊合成样例不是实际地点，不能进入生产 JSON，也不能用来伪造主应用性能 HUD。相关范围见 [Art Gallery 报告](../full/docs/PHASE5AI_REPORT.md) 与 [性能诊断报告](../full/docs/PHASE5AT_REPORT.md)。

## 修改约定

- 复用现有共享状态、数据 loader、URL/history 和渲染生命周期，不建立平行的选择或请求状态。
- 保持真实 0、`null`、空态、不可用与失败态的区别；可选数据失败不应破坏无关地图模块。
- UI 改动需验证鼠标、键盘、适用触控、直接加载、Reload 和 Back/Forward。
-  Explorer CSV 必须保持当前过滤全集、可见列、稳定 ID、空值和公式注入防护。
- 不把 Natural Earth 点、行政区和六边形空间相交混为同一统计口径。
- 测试输出写入 `CHINACIV_OUT`，不要覆盖已跟踪历史证据。
- 提交前检查 `git diff --check` 和实际变更清单，确保没有缓存、凭据、构建产物或无关文件。

测试命令见 [TESTING.md](TESTING.md)，贡献与审查流程见 [CONTRIBUTING.md](../CONTRIBUTING.md)。
