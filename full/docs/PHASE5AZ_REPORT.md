# Phase 5AZ — 中国 Top-bar 报告的真实口径、排行榜与缺失状态

## 范围与结果

基线为 `8640cfb4beebff0c616a15df24bca8e3504954a5`，分支为 `parallel/phase5az`。仅修改 top-bar/report 及其 focused 测试；未改 Explorer、Almanac、City View、renderer、生产 JSON、raw/cache/reviewed/reference、package/CI/Release。未下载数据或浏览器，未 push/deploy。

最终结果：focused **11/11**、Phase5AZ Chromium **66/66**、独立媒体审计 **2/2**、JS 语法 **251/251**、既有 JS 单元 **205/205**、Phase5Y 回归 **68/68 + 媒体 4/4** 全部通过。Phase5AZ 桌面/移动场景均为 **0 console errors / 0 failed requests**。

## 未修改 before 审计

`tests/phase5az_before.mjs` 在改动应用前使用真实 Chromium 149 和生产 JSON，逐份打开人口、GDP、第一/第二产业、科技、文化、失业报告；记录标题、总数、上下文、breakdown、两类榜单及全部模式、来源、按钮、焦点与 390×844 布局。证据为 `out/progress/phase5az/phase5az-before-report.json`。

| 项目 | 真实 before | 修复后 |
|---|---|---|
| 人口 | 标题/2020 总数健康，但使用 States/Metros，保留无值 Fastest growing 空壳 | 明确 31 个大陆省级单元与 80 个 Natural Earth 点；只保留人口规模榜，说明无兼容增长序列 |
| GDP | `GDP (GDP)` 被送入就业模型，显示 Most workers/Specialisation、空榜及 `95 per 1,000 residents` | 强制 `gold.unit=million_cny`，显示 2024(r) GDP 与 31 省排行榜；无人均、城市或就业榜 |
| 第一/第二产业 | 有真实全国/省级值，但无三次产业 breakdown；显示跨 2020 人口的 per-1,000 和空专业化榜 | 使用 NBS 2024 全国控制与三次产业人数；只排同年、同单位且与 yield 一致的省级人数 |
| 科技/文化 | `null` 仍有 Most workers/Specialisation 空壳 | 显示 `null / 待接入` 和缺失解释，不渲染 breakdown/排行榜 |
| 失业 | `null` 仍有 Highest/Lowest 空壳及不相关 Prosperity 按钮 | 保持 `null / 待接入`，无最高/最低、中位数或“约每 N 人”结论，无 Advisor 按钮 |
| 相关操作 | lens 健康；部分 Advisor 指向土地、能源或美国行业预选择 | 仅保留真实相关中国目标，并标注“相关而非同一指标” |
| 交互/移动 | Tab/Shift-Tab/Esc、焦点恢复、行选择、lens history 和 390×844 无溢出健康 | 保留原 API 与行为，并添加 after 逐项断言 |

Before 还精确确认了省级首行广东省索引 `18` → adcode `440000`，城市首行上海 `ne-1159151605`，均打开现有 `city-panel`；人口 lens 写入既有 `#lens=population`，没有新增第二套选择状态或 URL 参数。

## 模型与真实样本

`web/js/ui/chinaReport.js` 是无 DOM 的中国模型，`yieldReport.js` 保留既有弹层与键盘/选择交互并调用该模型，`topbar.js` 仅中文化报告提示。未改 CSS。

- 人口：`1,410,532,167` 人，2020 普查口径；广东省 `126,012,510` 人为省级第一，上海 Natural Earth `pop_max=14,987,000` 为城市点第一。两者来源、年份与范围不混算，港澳台 null 不排名。
- GDP：`133,760,580` 百万 CNY，2024(r)，为 31 个大陆省级单元合计，不含港澳台。广东省 `14,148,890`、江苏省 `13,669,690` 百万 CNY 分列前二。独立 NBS 年鉴省级合计 `134,031,280` 百万 CNY 只作独立说明，不替换或并入。
- NBS 2024 就业：全国第一/二/三产业分别为 `162,980,000`、`212,750,000`、`358,660,000` 人，全国就业控制值为 `734,390,000` 人（C04-03）。第一产业省级第一为四川 `14,730,000` 人；第二产业前二为广东 `25,880,000`、江苏 `19,450,000` 人。
- 构成比只使用同年全国就业控制值；人数、人年、比例与百万 CNY 不混算。省级就业要求 `employment_2024.counts` 与对应 yield 精确一致；真实 0 可排名，null、非大陆、错误年份/单位及不一致记录不参与。
- lens 仅在 `population`/`gdp` 目标存在且单位匹配时显示。Advisor 目标经真实 Chromium 打开验证：人口→people、GDP→economy、第一/第二产业→people、科技→knowledge、文化→culture；失业无按钮。

## Focused 与真实浏览器覆盖

`tests/phase5az_china_report.test.mjs` 覆盖全部 `statDefs`/`buildReport` 分支、公开 re-export、生产精确样本、独立原始 JSON 排行榜重算、null/0、非法单位/年份/范围/不一致记录、缺失或错误 lens、未知/畸形输入和 XSS 转义，并禁用继承的美国文案与跨口径计算。

`tests/phase5az_acceptance.mjs` 对真实应用逐份打开七份桌面和七份移动报告，操作省/市行、两类 lens 和六个 Advisor 链接，检查 Back/Forward、hash、Tab/Shift-Tab/Esc、箭头 tab、焦点恢复、390×844 无水平溢出及 console/request。四份生产 JSON 通过本地 HTTP 逐字节核对。

两张 JPEG 均为 quality 90，在全部功能断言、连续相同截图、稳定 UI 状态及内部解码通过后才写入；`phase5az_media_audit.mjs` 在独立 Chromium 中重新解码并检查尺寸、像素、哈希、数量和语义：

| 文件 | 尺寸 | SHA-256 |
|---|---:|---|
| `phase5az-desktop-gdp.jpg` | 450×836（1440×900 视口内弹层） | `c48463e7ac959643eb5ac8005c2ca639df536d62a27153c5c0f6dff18b9ee6de` |
| `phase5az-mobile-food.jpg` | 390×740（390×844 视口内弹层） | `8c2b0b140131c0d49b13e21279fbcd10da3945abc1142ead8411cc71885afb99` |

## 命令与证据

从 `full/` 运行，所有输出隔离到任务指定目录：

```bash
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5az/out node tests/phase5az_before.mjs
node --test tests/phase5az_china_report.test.mjs
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5az/out node tests/phase5az_acceptance.mjs
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5az/out node tests/phase5az_media_audit.mjs
npm run check:js
npm run test:js
CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5az/out/regression/phase5y npm run test:browser:phase5y
```

Phase5AZ JSON/JPEG 位于 `out/progress/phase5az/`；旧回归位于 `out/regression/phase5y/progress/phase5y/`。只选择 Phase5Y 作为直接相关旧 Chromium 套件，验证真实 lens 注册、链接、格式、history 与地图路径；未运行其他旧浏览器阶段。

## 保护数据与剩余限制

生产文件保持 byte-identical：

- `nation.json`: `e635ff7862f3ee12cfecd21dd0e62121a76c13a04fd9e82bde407d87c1d5db8b`
- `states.json`: `e0633f7e926242049c727e5f26c723f34e2c954980875a3ca7aaab75073a613f`
- `cities.json`: `0d262dd9dd5bbcc5be0a977ade072c04d9a25079205e695a9fc522981c79c164`
- `lenses.json`: `300033eeb2efc70eab83e50d965dc25f6a961c5416587bf0c3eadb70364aa0f0`

仍需新公共数据的限制不在本阶段伪造：兼容人口增长序列、失业率、城市行业就业，以及与 2024 GDP 同年同范围的兼容人口分母。Natural Earth `pop_max` 不是官方城市/都市区人口，不能充当人均 GDP 分母；现有行政区城市 GDP 不与 Natural Earth 人口拼接。无省级同口径值时不从全国值分摊，无城市就业时不生成城市榜。Firefox/WebKit、横屏、DPR 2、缩放与完整无障碍矩阵未在本阶段声明覆盖。
