# Phase 5AU–5AW 三路并行开发主线集成验收

## 范围与提交

本批以 `a7b9cf9b776585c4eb354c49574a82b92acb4a2e` 为共同基线，三个独立 Kimi Code worktree 各只有一个 writer。主线逐一核对真实 exitcode、diff、局部提交、生产数据边界与测试证据后依次 cherry-pick；worker 自述不作为验收依据。

| 阶段 | worker / 原提交 | 主线提交 | 范围 |
|---|---|---|---|
| 5AU Explorer CSV | `chinaciv-phase5au` / `6b2a67ac07b5505da2ad75656bedee15b44d1d4d` | `446f39f` | 当前过滤/搜索/排序/可见列的全集安全 CSV 下载 |
| 5AV City View Districts | `chinaciv-phase5av` / `4cc0baeb677eeadf6d74cd146a2eec8561d67fac` | `be084c3` | 审核行政区指标、正确单位、完整状态与无行业数据边界 |
| 5AW Almanac infrastructure | `chinaciv-phase5aw` / `72a5e443495db30f657e4c3159f93d75a767ddc7` | `90d91dc` | 真实交通设施目录、共享 loader 与既有地图 layer 联动 |

三个 worker exitcode 均为 0，结束时 worktree 均干净且各只有一个局部提交。integrator 另统一注册 5AR–5AW 的 package/CI 命令，更新根/full README、PARITY、DATA_CONTRACTS 和本报告。没有 push、公开部署、新 Release、可见性变更、历史重写或 submodule。

根 `docs/DATA_SOURCES_FULL.md` 的既有未暂存修改始终没有 stage/reset/stash/覆盖；每步核验 SHA-256 均为 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`。本批没有修改生产 JSON、raw/cache/reviewed/reference 或统计/几何数据。

## 集成产品结果

- **5AU：** 导出当前层级、过滤、搜索、排序和可见列的全部结果，而非当前分页；首列保留稳定 `row.id`。UTF-8 BOM、CRLF、中文、引号、逗号、嵌入换行、公式注入防护、null/0 和有限负数均有明确契约。真实县级第二页下载包含 **2,546 行**；三份逐字段下载对账共 **17,843 个字段比较**，四次真实下载事件包含重复下载一致性。
- **5AV：** 南京、郑州和东莞分别覆盖完整行政区行、真实 `doctors=null` 和无审核连接行。GDP=百万 CNY、医师=人、本专科生=名学生；loading/unavailable/failed/missing/invalid/ready、真实 0 和字段 null 不混淆。已有行政区行不再被空行业目录误判，不生成 BLS/QCEW 文案、岗位、LQ、strength、diversified 结论、徽章或 plaque。
- **5AW：** 从既有生产 `infrastructure.json` 动态派生 **6,657** 条道路、**1,642** 条铁路、**585** 个机场、**65** 个 CAAC 审核连接和 **23** 个港口名称行。机场支持中文审核名/英文名/IATA/ICAO/稳定 ID 搜索、null-last 排序和有界分页。港口逐行合计与全国控制分离，位置未审核保持 null。只复用 `roads`、`rail`、`hubs` hash，不发明路线长度、货运 OD、港口坐标或 cell→统计归属。
- 5AW 复用 `app.loadData("infrastructure")` 的同一 Promise，具备 loading/ready/unavailable/failed 与 stale-response 防护；地图和 Almanac 只有一次基础设施请求。5AV 保持 Compare、section/history、camera/resource restore 和真实地图像素；5AU 保持 5AR storage、分页、Advisor hash 与选择状态。

## 主线组合核心检查

所有命令均在集成后的主工作树执行，最终日志为 `outputs/chinaciv/parallel/integration/batch3/core-final.log`，exitcode=0。

| 检查 | 最终实测 |
|---|---:|
| `npm run test:js` | **205/205 Node tests**，同一成功命令包含 MP4 组件测试 |
| `npm run check:js` | **246/246 files** |
| `npm run test:http` | **124/124 requests** |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| 根 `python3 -m unittest tests.test_pipeline -v` | **15/15** |

## 真实 Chromium 与独立媒体验收

最终新功能及直接旧回归合计 **265/265 Chromium assertions**，独立媒体审计 **10/10**。浏览器均为真实 Chromium `149.0.7827.55`、本地 HTTP 与未修改生产数据。地图/画面断言包含真实像素；JPEG 均在功能断言后生成并独立解码/审计。

| 套件 | 最终 Chromium | 独立媒体 | 最终证据 |
|---|---:|---:|---|
| Phase 5AU | **27/27** | 无 JPEG；四次真实下载 | `browser-final-new.log`、`browser-final-new-out/progress/phase5au/` |
| Phase 5AV | **27/27** | **2/2** | 同上、`browser-final-new-out/phase5av-*` |
| Phase 5AW | **92/92** | **2/2** | `isolated/phase5aw.log`、`isolated/phase5aw-out/` |
| Phase 5AR 直接旧回归 | **41/41** | **2/2** | `isolated/phase5ar.log`、`isolated/phase5ar-out/` |
| Phase 5AS 直接旧回归 | **29/29** | **2/2** | `isolated/phase5as.log`、`isolated/phase5as-out/` |
| Phase 5AP 直接旧回归 | **49/49** | **2/2** | `isolated/phase5ap.log`、`isolated/phase5ap-out/` |

机器汇总及各报告实际 schema 的 pass/passed/assertions/browserPass 复核见 `integration/batch3/evidence.json`。

## 保留的失败与恢复证据

### 干净集成输出的 5AU before 证据路径

首次主线 `test:browser:phase5au` 在浏览器启动前退出：新的 `CHINACIV_OUT` 没有 worker 先生成的 `phase5au-before-report.json`。原始失败完整保留在 `browser-au-av.log` 和对应 exitcode=1，未改写为成功。

integrator 将 worker 在基线 `a7b9cf9` 上用真实 Chromium 149 生成的 before 报告原样保存为 `full/tests/fixtures/phase5au-before-report.json`，SHA-256 `69997e62ae7197a646d1c75522f932aed558625ad30cf0309e72230dcd18b94b`。测试只在输出报告 `ENOENT` 时读取该真实基线证据，并额外要求原 baseline ID 与当前六份相关生产 JSON 哈希全部一致；没有跳过或放宽任何 after 下载断言。相同最终主线随后通过 **27/27**。

### 两路重型浏览器争用与隔离复跑

最终两路并发时，5AU/5AV 完成并通过；5AW 在已完成 **66** 项后于 roads Forward 后的下一次 30 秒 ready 等待超时，5AR 在已完成 **34** 项后于移动 Reload 的 60 秒 selector 等待超时。原始 `browser-final-new.log`、`browser-final-regressions.log` 和 exitcode=1 均保留。没有修改生产代码、产品断言或等待门限。

随后只使用一条浏览器 lane，以相同代码和命令、各自独立输出目录完整复跑 5AW/5AR/5AS/5AP，分别通过 **92/92 + 2/2、41/41 + 2/2、29/29 + 2/2、49/49 + 2/2**，exitcode 全为 0。首次并发失败仍作为资源争用证据保留，不伪称从未发生。

## 明确限制

本批不冒称完整 Explorer 图表/brush、真实行业就业/LQ/城区、完整 Almanac、路线长度/导航、货运 OD、港口坐标、全国土地覆盖、公开地图合规、非 Chromium、真实屏幕阅读器、完整设备矩阵、完整离线重建或远程 GitHub Actions 已完成。CI 已本地注册并核验命令/YAML 文本结构，但本批没有 push，因此没有冒称远程 CI 已运行。

详细实现和样本见 [5AU](PHASE5AU_REPORT.md)、[5AV](PHASE5AV_REPORT.md)、[5AW](PHASE5AW_REPORT.md)。
