# Phase 5AX–5AZ 三路并行开发主线集成验收

## 范围与提交

本批以 `8640cfb4beebff0c616a15df24bca8e3504954a5` 为共同基线，三个独立 Kimi Code worktree 各只有一个 writer。主线逐一核对真实 exitcode、源码 diff、局部提交、生产数据边界与测试证据后依次 cherry-pick；worker 自述不作为验收依据。

| 阶段 | worker / 原提交 | 主线提交 | 范围 |
|---|---|---|---|
| 5AX Explorer scatterplot | `chinaciv-phase5ax` / `a938ce0eac22be5261ac0ca998b8f459af1edafa` | `fc3d4dc5b2460a8fd57b1129474589db56e92c67` | 全结果真实数值 X/Y、linear/log、键盘与地图选择 |
| 5AY Almanac Events | `chinaciv-phase5ay` / `b03a267f3703787031160cc4c8553f76d7c72df8` | `4500cb0eee58f47c199c9e4d1808d007416e099c` | 851 条 USGS 记录、共享 loader、既有 earthquakes 图层 |
| 5AZ China reports | `chinaciv-phase5az` / `9164bb9933097353d2593419c8de0c6c11b6b6d5` | `10e35d2da25aceb326755b6b012dcc77d3b766de` | 人口/GDP/NBS 就业的真实单位、范围、排行榜与 null |

三个 worker exitcode 均为 0，结束时 worktree 均干净且各只有一个局部提交。integrator 独立预合并复跑分别为 **26/26**（5AX+5AR+5AU）、**49/49**（5AY+指定旧目录/loader）、**22/22**（5AZ+5Y units），随后统一注册 package/CI，更新根/full README、PARITY、DATA_CONTRACTS 和本报告。没有 push、公开部署、新 Release、可见性变更、历史重写或 submodule。

根 `docs/DATA_SOURCES_FULL.md` 的既有未暂存修改始终没有 stage/reset/stash/覆盖；每步核验 SHA-256 均为 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`。本批没有修改生产 JSON、raw/cache/reviewed/reference 或统计/几何数据。

## 集成产品结果

- **5AX：** 单个有界 Canvas 从当前过滤/搜索/排序的全部结果派生真实数值散点图，不使用当前 100 行分页代替全集。县级 2,819 点可绘制，linear 保留真实 0/负数，log 只接受严格正值并分别报告 0/负数/non-finite 排除。稳定 row.id、字段单位/来源/年份/scope、键盘点导航、既有地图选择、5AR storage、5AU CSV 与 advisor hash 均保留。
- **5AY：** Almanac Events 直接消费未修改 `disasters.json` 的 **851** 条 USGS 记录和真实来源。支持 ID/place/province 搜索、真实年份/震级/深度筛选、稳定 null-last 排序与有界分页；原样保留 UTC、地点、magnitude scale、深度与审核状态。共享 `app.loadData("disasters")` 的同一 Promise，loading/ready/unavailable/failed 与切页防护完整；唯一地图操作复用 `layers=earthquakes`。
- **5AZ：** 中国报告不再把 `million_cny` GDP 送入美国就业模型。2024(r) GDP、2020 普查人口和 NBS 2024 三次产业就业分别处理；人口分清 31 个大陆省级单元与 80 个 Natural Earth `pop_max` 点，GDP/就业只排同口径记录。科技、文化、失业保持 `null / 待接入`，不生成增长、失业极值、城市行业或跨年份人均结论。既有键盘、焦点、行选择、lens 和相关 Advisor 操作保留。

## 主线组合核心检查

所有命令均在集成后的主工作树执行，日志为 `outputs/chinaciv/parallel/integration/batch4/core.log`，exitcode=0。

| 检查 | 最终实测 |
|---|---:|
| `npm run test:js` | **239/239 Node tests**，同一成功命令包含 MP4 组件测试 |
| `npm run check:js` | **261/261 files** |
| `npm run test:http` | **127/127 requests** |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| 根 `python3 -m unittest tests.test_pipeline -v` | **15/15** |

## 真实 Chromium 与独立媒体验收

最终新功能及直接旧回归合计 **375/375 Chromium assertions**，独立媒体审计 **12/12**。浏览器均为真实 Chromium `149.0.7827.55`、本地 HTTP 与未修改生产数据。地图/图表断言包含真实最终像素；JPEG 均在功能断言后生成并独立解码/审计。

| 套件 | 最终 Chromium | 独立媒体 | 输出 |
|---|---:|---:|---|
| Phase 5AX | **40/40** | **2/2** | `browser-5ax/` |
| Phase 5AU 直接旧回归 | **27/27** | 无 JPEG；真实下载 | `browser-5au/` |
| Phase 5AY | **82/82** | **2/2** | `browser-5ay/` |
| Phase 5AW 直接旧回归 | **92/92** | **2/2** | `browser-5aw/` |
| Phase 5AZ | **66/66** | **2/2** | `browser-5az/` |
| Phase 5Y 直接旧回归 | **68/68** | **4/4** | `browser-5y/` |

两条重型浏览器 lane 上限未被突破：lane A 依次运行 5AX→5AU，再运行 5AZ→5Y；lane B 运行 5AY→5AW。三条 lane 日志/exitcode 均为 0，本轮没有出现需要隔离复跑的资源争用失败。各报告实际 schema 的 `pass`/`failed`/`failure`/`results`/`browserPass` 变体由汇总器分别核验，不把缺少某个非通用字段误判为产品失败。机器证据为 `integration/batch4/evidence.json`。

## 干净输出基线证据

5AX after 需要真实 before 报告和上海 CSV 来证明旧状态与下载逐字节保持。worker 在基线 `8640cfb` 上用 Chromium 149 生成的两份原始证据已原样保存为：

- `tests/fixtures/phase5ax-before-report.json`，SHA-256 `6ae3f3f39a213cf4b29f9c3721eaf810120252a1360b5d39a31e9e1d76c5e173`；
- `tests/fixtures/phase5ax-before-shanghai.csv`，SHA-256 `cb3208a949b535151d592cebea6e5a1809a41957d75618582045fb61160d010b`。

干净集成/CI 输出缺少 before 文件时才读取这两份真实基线；after 的首个断言同时要求原 baseline ID、两份证据的精确 SHA-256 和 CSV BOM。所有当前产品、图表、地图、交互及 after CSV 逐字节断言仍实际执行。本次主线使用全新 `CHINACIV_OUT` 通过 5AX **40/40 + 2/2**，未依赖 worker 输出目录。

## 明确限制

本批不冒称 Explorer 点大小/颜色编码、brush/only-selection 或图表导出已完成；不冒称单事件定位、灾害损失/死亡/风险、人口增长、失业率、城市行业、兼容人均 GDP 分母、完整 Almanac、全国土地覆盖、公开地图合规、非 Chromium、真实屏幕阅读器、完整设备矩阵、完整离线重建或远程 GitHub Actions 已完成。CI 已本地注册并实际运行等价命令，但本批没有 push，因此不冒称远程 CI 已运行。

详细实现和样本见 [5AX](PHASE5AX_REPORT.md)、[5AY](PHASE5AY_REPORT.md)、[5AZ](PHASE5AZ_REPORT.md)。
