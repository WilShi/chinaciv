# Phase 5BB — Almanac 核心指标的真实生产目录与相关入口

日期：2026-12-03。基线 `481635a655cf29d088dac30de25d9cb3f470b6a2`，分支 `parallel/phase5bb`。

状态：**VERIFIED（仅限下述本地 Chromium 149 与生产 JSON 范围）**。完整公共数据覆盖、非 Chromium、真实屏幕阅读器和完整设备矩阵仍为 PARTIAL。

## Before：未修改应用的真实 Chromium 证据

在未修改基线上启动真实 `python3 -m pipeline serve`，使用生产 JSON 与 Chromium `149.0.7827.55`，未覆盖响应或修补应用。`tests/phase5bb_before.mjs` 实测 **53/53 PASS**：

- `#page=yields` 只有一张五条静态 yield 定义表；没有人口、失业率、真实总量、有效省级计数、独立合计、排行榜、来源操作或地图/Advisor 操作。
- 页面没有 `1,410,532,167`、`133,760,580`、`162,980,000`、`212,750,000` 等真实值，也没有全国就业控制口径。
- 九页 canonical deep link、Reload、Back/Forward、Almanac 关闭焦点和 390×844 无横向溢出均保留。
- 5AY 已有全部 851 条事件及分页目录；5AP 七类资源、5AW 25 个当前机场与 23 个港口保持。
- 五份相关生产 JSON 经本地 HTTP 逐字节核对。console/page error 与失败必需请求均为 0。

证据：`out/progress/phase5bb/phase5bb-before-report.json`、`out/phase5bb-before.log`。Before 不生成 JPEG。

## After：统一模型与生产派生目录

- `web/js/ui/pediaYieldCatalog.js` 是纯 model/renderer，直接消费当前 `nation.json`、`states.json`、`cities.json`、`lenses.json`、`sources.json` 的记录。浏览器复用主应用已加载的城市原对象引用，不新增请求或第二份城市数据。
- 人口、五个 yield 与失业复用 5AZ `chinaReport.js` 的 `statDefs`、`buildReport`、`fmtStat`；没有另建相互矛盾的中国报告总量、排行榜或 null 模型。
- 每项展示定义、真实值或 `null / 待接入`、年份、原始/显示单位、适用范围、有效省级计数、null/0/非法记录数和独立合计对账。全国人口/GDP 只使用有值大陆省级单元，不含港澳台。
- 人口、GDP、第一/第二产业展示当前生产记录即时计算的前五名、精确值、稳定生产 index 与 adcode。删除、修改记录或控制值会改变结果；合计不一致时停止排行榜，不用硬编码样本兜底。
- 第一/第二产业保留 NBS 2024 全国控制、三次产业人数与同年比例。人数、人年、比例和百万 CNY 不混算。
- 科技、文化、失业没有兼容值，不渲染空排行榜、增长、LQ、极值或城市行业结论。真实 0 与 null 在模型和测试中分离。
- Natural Earth 人口只作为独立城市点摘要：80 个 `pop_max` 点，年份不一，不是官方城市/都市区人口，不与省级人口混算，也不作为人均 GDP 分母。城市行没有新 URL 状态。
- 只复用已有原生入口：省级 `state=<adcode>`、匹配单位的 `lens=population|gdp`、已有 `advisor=people|economy|knowledge|culture`。Advisor 明确标为“相关而非同一指标”；失业没有 Advisor。链接保留兼容 camera、selection、layers、band/filter 和已注册 extension 状态；省份定位按既有 5AM 规则移除不兼容的 city/view/section/at 并重新取景，lens 切换移除旧 band。
- 所有外部来源使用当前 `sources.json` 的真实 HTTP(S) URL、`target=_blank`、`rel=noopener`；不安全协议不输出。目录内 Sources 操作保留 history，并在内容替换后把焦点移到当前导航按钮。
- `pedia-yields.css` 只提供 scoped 卡片、排行、来源、焦点和移动布局。390×844 无页面横向溢出，目录链接为至少 44 px 的原生触控目标。

未修改 Explorer、City View、topbar/yieldReport/chinaReport、renderer、生产 `web/data/**`、raw/cache/reviewed/reference、README、PARITY、DATA_SOURCES_FULL、package、CI 或 Release。

## 真实样本与独立对账

| 指标 | 全国/目录值 | 年份与单位 | 有效大陆省级单元 | 生产前排样本 |
|---|---:|---|---:|---|
| 人口 | 1,410,532,167 | 2020 普查，人 | 31 | 广东 126,012,510；山东 101,527,453 |
| 第一产业就业 | 162,980,000 | 2024 年末，人 | 31 | 四川 14,730,000；河南 12,100,000 |
| 第二产业就业 | 212,750,000 | 2024 年末，人 | 31 | 广东 25,880,000；江苏 19,450,000 |
| GDP | 133,760,580 | 2024(r)，百万 CNY | 31 | 广东 14,148,890；江苏 13,669,690 |
| 科技 | null / 待接入 | 年份待接入，workers | 0 | 不生成 |
| 文化 | null / 待接入 | 年份待接入，workers | 0 | 不生成 |
| 失业率 | null / 待接入 | 年份待接入，rate | 0 | 不生成 |

- 人口、GDP、第一/第二产业的 31 省独立合计分别与全国总量精确一致；港澳台三条 null 不进入分母或排名。
- 独立 NBS 年鉴 GDP 字段合计为 **134,031,280 百万 CNY**，只作说明，不替换或并入 2024(r) 二手修订序列。
- NBS C04-03 全国就业控制值 **734,390,000 人**；第三产业 **358,660,000 人**。三次产业同年构成比为 **22.19% / 28.97% / 48.84%**。
- 独立 Natural Earth 城市点第一为上海 `ne-1159151605`，`pop_max=14,987,000`；该值不充当官方都市人口或任何人均分母。
- 省份键盘实测广东 `440000` / 稳定 ref `18`，打开真实面板；GDP lens、population lens 和六个相关 Advisor 场景均实际操作并核对目标。

## Focused 与 Chromium 验收

Focused `tests/phase5bb_yield_catalog.test.mjs`：**10/10 PASS**，覆盖：

- 生产精确样本、所有 `statDefs` 分支、独立原始 JSON 重算与动态修改；
- 全国/省级单位、年份、范围、不一致就业记录、非法/负数/重复/缺失记录；
- null/0、空榜禁用、XSS 文本与危险 URL、source 链接；
- state/lens/Advisor/Sources 链接的稳定 ref 与兼容 hash 保留。

最终 Chromium `tests/phase5bb_acceptance.mjs`：**93/93 PASS**。逐项目录和精确值、所有真实来源/地图/Advisor 操作、键盘焦点、state/lens 像素、Reload、Back/Forward、九页 history/focus、851 事件、资源/设施和 390×844 触控均通过。正常场景 **0 console/page errors、0 failed required requests**；生产响应未覆盖。

直接旧 Chromium 只运行 Phase5AY：**82/82 PASS + 独立媒体 2/2 PASS**。其预期 404/500 故障探针单独记录，不计为正常场景错误。

## 命令与结果

从 `full/` 执行；所有浏览器输出使用：

```bash
export CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5bb/out
```

```bash
node tests/phase5bb_before.mjs
node --test tests/phase5bb_yield_catalog.test.mjs
node tests/phase5bb_acceptance.mjs
node tests/phase5bb_media_audit.mjs
npm run check:js
node --test tests/phase5aj_pedia.test.mjs tests/phase5ay_event_catalog.test.mjs tests/phase5az_china_report.test.mjs
CHINACIV_OUT="$CHINACIV_OUT/regression/phase5ay" node tests/phase5ay_acceptance.mjs
CHINACIV_OUT="$CHINACIV_OUT/regression/phase5ay" node tests/phase5ay_media_audit.mjs
```

最终结果：

- Before：**53/53**；focused：**10/10**；最终 focused 与指定旧单元合并：**41/41**。
- Phase5BB Chromium：**93/93**；独立媒体审计：**2/2**。
- JavaScript 语法：**266/266**。
- 指定旧单元单独运行：**31/31**；Phase5AY Chromium：**82/82 + 媒体 2/2**。

## 两张 gated quality-90 JPEG 与独立审计

全部 93 项功能/布局/console/request 断言及内部解码通过后才写出文件。另一 Chromium 进程逐场景重放，核对最终 URL、可见文字、滚动位置、UI hash、地图帧 hash、物理尺寸、非空/非均匀像素、JPEG 签名、SHA-256 和两图区别。跨进程 JPEG 编码字节一致不是通过条件；最终状态与帧必须精确匹配。

| 文件（位于 `$CHINACIV_OUT/progress/phase5bb/`） | 尺寸 | Bytes | SHA-256 |
|---|---:|---:|---|
| `phase5bb-desktop-gdp.jpg` | 1440×900 | 179,046 | `4d5f998cc07bbd5a0e1d5375928397fd7fa05acd37a00cd2f39a629c753849d9` |
| `phase5bb-mobile-390-yields.jpg` | 390×844 | 91,646 | `8dbe09c53270967eb2270372cce6708f9498de742c5e036d956ba1c8556281ba` |

独立审计 `phase5bb-media-audit.json`：**2/2 PASS，replayErrors=0**。

## 数据保护与仍需新公共数据的限制

五份输入 SHA-256 在 before/after 保持一致，生产 `web/data/**` 未改：

- `nation.json`: `e635ff7862f3ee12cfecd21dd0e62121a76c13a04fd9e82bde407d87c1d5db8b`
- `states.json`: `e0633f7e926242049c727e5f26c723f34e2c954980875a3ca7aaab75073a613f`
- `cities.json`: `0d262dd9dd5bbcc5be0a977ade072c04d9a25079205e695a9fc522981c79c164`
- `lenses.json`: `300033eeb2efc70eab83e50d965dc25f6a961c5416587bf0c3eadb70364aa0f0`
- `sources.json`: `ca696f4cbb150d097acccfc912f2f2aab436ea66247ffa4384c69236291247f8`

以下仍需新公共数据，本阶段没有伪造：

- 兼容的人口/GDP 增长序列与增长排名；
- 有明确年份、单位、范围的失业率及省级/城市失业指标；
- 城市行业就业与可比较的专业化/LQ 输入；
- 与 2024 GDP 同年、同范围的兼容人口分母；现有 2020 普查和 Natural Earth `pop_max` 均不能替代。

验证只覆盖已安装 Chromium 149、1440×900 和 390×844；Firefox、WebKit、真实移动设备、DPR/缩放/横屏矩阵及真实屏幕阅读器未验证。未下载数据或浏览器、未安装依赖、未 push/deploy，未声称完整全国数据、公开地图合规或完整 Almanac 已完成。
