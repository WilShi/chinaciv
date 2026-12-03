# Phase 5AR–5AT 三路并行开发主线集成验收

## 范围与提交

本批以 `d41b9ca0dc0546d40f37f02540b4b7840d554ce6` 为共同基线，三个独立 Kimi Code worktree 各只有一个 writer；主线逐个审查真实 exitcode、diff、报告与提交后依次 cherry-pick，再由 integrator 统一测试入口、README、PARITY 和本报告。

| 阶段 | 独立 worktree / exec | worker 本地提交 | 主线提交 | 边界 |
|---|---|---|---|---|
| 5AR Explorer | `chinaciv-phase5ar` / `calm-pine` | `884bb0632b3e374b9e9b3666da7b52da27409477` | `a3fd06854e8b69c657c47d1f9ccaa19be4805a13` | 真实字段过滤、列、排序、搜索、分页与本地恢复 |
| 5AS City View Compare | `chinaciv-phase5as` / `ember-falcon` | `65b7ba63683278615adae5803ce3b815bc905e49` | `5d2b6f0` | NE size 与 official 行政区两组口径、URL/history、键盘/触控 |
| 5AT render diagnostics | `chinaciv-phase5at` / `clear-coral` | `f47e5693c0013222751ec3435e0ce3019f3ecdd6` | `945ac2c` | 真实性能快照、DPR-only 缓存修复、idle/有限动画诊断 |

worker exitcode 均为 0，worktree 均干净。审查确认没有修改生产 JSON、raw/cache/reviewed/reference、共享 CI/Release，也没有 push、部署、公开仓库或改写历史。根 `docs/DATA_SOURCES_FULL.md` 的既有未暂存修改始终没有 stage/reset/stash/覆盖；集成前后 SHA-256 均为 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`。

## 集成产品结果

- **5AR：** Explorer 按生产 schema 提供真实字段、过滤、列配置、排序、搜索、分页与版本化恢复；null 不填 0，行政几何行可真实框选。图表 encoding/brush 等完整 reference Explorer 能力仍未冒称完成。
- **5AS：** Compare 保留既有 NE peers，明确分离同点 `pop_max/pop_min/rank` 与审核行政区 2024 GDP/医生/本专科生；无 official 记录显示 null/unavailable，不计算跨口径人均值。`compare=size|official` 与 section、peer、Reload/Back/Forward 联动通过。
- **5AT：** 新增脱离内部状态的性能快照，记录 cache/RAF/warm-up/timing/sprite 实际值；修复 DPR-only 改变后下一帧仍复用旧 DPR 缓存的问题。settled idle 不持续 RAF，hidden 不 warm-up，有限动画和 reduced-motion 保持有界，sprite LRU 仍是真实 24M 像素预算。
- `full/package.json` 现在统一注册 5AR/5AS/5AT focused 与 browser 命令，三个 focused 文件也进入 CI 使用的 `test:js`。

## 主线组合检查

所有命令均在集成后的主工作树执行，日志位于 `outputs/chinaciv/parallel/integration/batch2/`。

| 检查 | 实测结果 | 证据 |
|---|---:|---|
| 组合 JavaScript `npm run test:js` | **178/178 Node tests；MP4 test PASS** | `core-final.log` |
| 语法 `npm run check:js` | **232/232 files** | `core-final.log` |
| HTTP `npm run test:http` | **121/121 requests** | `core-final.log` |
| full 数据契约 `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** | `core-final.log` |
| 根 MVP `python3 -m unittest tests.test_pipeline -v` | **15/15** | `core-final.log` |
| 5AR Chromium + 独立 media | **41/41 + 2/2** | `browser-final-explorer-compare.log`、`out/phase5ar/` |
| 5AS Chromium + 独立 media | **29/29 + 2/2** | 同上、`out/phase5as/` |
| 5AT Chromium | **96/96** | `browser-final-performance-history.log`、`out/phase5at/` |
| 5AF 直接 history 回归 + 独立 media | **107/107 + 4/4** | `isolated/phase5af-after5at.log`、`out/phase5af-isolated/` |

组合浏览器验收总计 **273/273 Chromium assertions**，独立媒体审计 **8/8**。Chromium 为 149.0.7827.55；没有意外 console/page error、unhandled rejection 或失败的生产请求。JPEG 均在功能断言后生成并经过独立解码、尺寸、内容和 final-frame 审计。

### 并发失败与隔离复跑

两路重型浏览器并发时，5AT 自身 **96/96** 完成；随后的 5AF 在已完成 **37/37** 断言后，于 Advisor catalog reopen 的 `page.waitForFunction` 20 秒门限超时。原始失败完整保留在 `browser-final-performance-history.log` 和 `out/phase5af/progress/phase5af/phase5af-browser-report.json`，没有放宽产品断言或修改测试等待时间。

随后在不并发其他重型浏览器的情况下，以独立 `CHINACIV_OUT` 完整复跑同一个 `npm run test:browser:phase5af`，全部 **107/107 + 4/4** 通过，日志为 `isolated/phase5af-after5at.log`。这证明最终主线通过既定回归，但不把首次并发超时改写成未发生。

## 明确限制

本批是现有真实数据与渲染生命周期的 bounded 开发，不是完整 USACIV parity、完整 Almanac、全国土地覆盖或完整 Explorer 图表矩阵。没有新增增长、收入、住房、就业、跨口径人均值或城市历史序列。非 Chromium、真实屏幕阅读器、完整设备矩阵、物理窗口管理器后台/多显示器迁移、公开地图合规、公开部署、远程 CI 与完整离线重建仍未签收。

详细实现、before/after 数值与 worker 证据见 [5AR](PHASE5AR_REPORT.md)、[5AS](PHASE5AS_REPORT.md)、[5AT](PHASE5AT_REPORT.md)。本批没有 push、公开部署、新 Release、可见性变更、submodule 或生产数据修改。
