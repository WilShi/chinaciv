# Phase 5AW 报告：Almanac 真实交通设施目录

## 范围与实现

基线为 `a7b9cf9b776585c4eb354c49574a82b92acb4a2e`，分支 `parallel/phase5aw`。只修改既有 Almanac 资源页、其样式与 `main.js` 的一处 loader 注入；新增纯 helper、Phase5AW 测试和本报告。未修改 City View、Advisor/Explorer、renderer、生产 JSON、raw/cache/reviewed/reference、README、PARITY、package/CI/Release。

- `web/js/ui/pediaInfrastructureCatalog.js` 从传入的生产对象动态建立道路、铁路、机场、CAAC 和港口模型，提供检索、null-last 排序、每页最多 100 条且 UI 固定 25 条的分页，以及既有 `layers` hash 链接。
- `web/js/ui/pedia.js` 复用 `app.loadData("infrastructure")` 的同一 Promise；实现 loading、ready、unavailable、failed，按当前页和请求代次防止 stale response 写回。搜索、排序、分页使用事件委托，重绘后恢复控件焦点；焦点陷阱纳入 input/select。
- `web/js/main.js` 仅注入既有 loader。地图扩展与 Almanac 共用一次基础设施请求，不新增 fetch、缓存或数据通道。
- 道路、铁路、机场分别只链接既有 `roads`、`rail`、`hubs` layer/hash；原生链接保留 camera、selection、lens、advisor、band 与扩展参数，激活时以当前 hash 重算，移除 `page`。港口没有地图操作或点位。

## 生产数据对账与真实样本

生产 `infrastructure.json` SHA-256 为 `ed228c0b3555b553ee1ac4b43726e6475ef1bfb9cf79ea117b37cf1eb5bd3d7f`，before/after HTTP 字节一致，Git 对生产数据无差异。

| 项目 | 实际派生结果 |
| --- | --- |
| 道路 | 6,657 条；expressway 1,381，other_road 5,276 |
| 铁路 | 1,642 条；prominent 408，other_rail 1,234 |
| 机场 | 585 个唯一 OurAirports 稳定 ID，全部可按 ID 检索 |
| CAAC | joined=65，source_rows=263，未匹配源行 198；未连接机场 520 |
| 港口 | 23 个名称行，reviewed_locations=0 |

真实浏览器样本：

- 上海/浦东 `ourairports-27223` / PVG / ZSPD：2024 旅客 76,787,039 人次、货邮 3,778,331.004 吨、起降 528,074 架次；保留 join_method、上年值与 CAAC 原百分比，不重算缺失增长。
- 呼伦贝尔/海拉尔对应 OurAirports `ourairports-27190` / HLD / ZBLA 未连接 CAAC；旅客、货邮、起降、年份和变化均为 null，不显示为 0。
- 大连港 `nbs16-25-dalian`：C16-25 / 2024，31,930 万吨，即 319,300,000 公吨；`location_status=unavailable_not_reviewed`，coordinates/cell/x/y 均为 null。
- 23 行合计另列为 810,563 万吨 / 8,105,630,000 公吨；全国发布控制独立为 1,121,779 万吨 / 11,217,790,000 公吨，二者不混用。

道路/铁路保留 `road_classes`、`rail_tiers`、`rules`、vintage 与来源。机场保留 OurAirports 英尺海拔、审核名称和真实指标；港口保留 source_table、year、tons_10k/tons、位置状态和单位换算。

## Before / after 证据

所有证据位于 `/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5aw/out/progress/`。

- 未修改应用的 `phase5aw/phase5aw-before-report.json`：Chromium 149，48/48。Resources 只有 7 类既有资源目录与三段交通说明，没有 PVG、浦东审核记录、港口稳定 ID 或交通操作。记录九页 deep links、逐页 Reload、完整 Back/Forward、焦点恢复及 390×844 移动基线。
- 修改后的 `phase5aw/phase5aw-browser-report.json`：92/92。覆盖真实样本、全部计数、搜索/排序/分页、null/XSS、23 港口、焦点/触控、九页/history、三类地图图层的 Reload/Back/Forward 像素一致性、console/request，以及延迟响应、页面切换、404/500 终态。404/500 是隔离 route 探针，其 Chromium 网络消息单列；正常生产场景零错误、零失败请求。
- `phase5aw/phase5aw-media-audit.json`：独立 Chromium 进程 2/2。仅两张 Phase5AW quality90 JPEG，在全部 92 项断言通过后写入；桌面/移动最终 UI 状态与地图帧 SHA-256 均精确复现，解码尺寸、色彩、方差和内容断言通过。
- 唯一直接旧 Chromium 回归为 `phase5ap/`：49/49，独立 media audit 2/2；既有资源目录、Energy 操作、九页、移动和地图像素未回归。

## 执行命令与结果

在 `full/` 下执行，输出根目录设为上述 `out/`：

```sh
node tests/phase5aw_before.mjs
node --test tests/phase5aw_infrastructure_catalog.test.mjs tests/phase5aj_pedia.test.mjs tests/phase5ap_resource_catalog.test.mjs tests/phase5al_data_loader.test.mjs
node tests/phase5aw_acceptance.mjs
node tests/phase5aw_media_audit.mjs
node tests/phase5ap_acceptance.mjs
node tests/phase5ap_media_audit.mjs
npm run check:js
git diff --check
git diff --exit-code -- ../web web/data ../data ../reference
```

结果依次为 48/48、36/36、92/92、media 2/2、Phase5AP 49/49、media 2/2、JavaScript 237/237；两个 Git 检查均通过。没有下载数据或浏览器、安装依赖、push 或 deploy。

## 明确未覆盖

- 概化道路/铁路没有路线长度、旅行时间、流量、权属或导航含义；未从示意几何推算这些指标。
- 未创建货运 OD、港口坐标/网格/省份、港口 glyph、cell→统计归属或新 URL 契约。
- 浏览器验证仅覆盖已安装的真实 Chromium 149；390×844 为 Chromium 触控移动仿真，不是实体设备。Firefox、WebKit、屏幕阅读器实机和人工无障碍审计未覆盖。
- 异步失败测试使用本地 Playwright route 模拟 404/500；磁盘上的生产数据从未覆盖或修改。
