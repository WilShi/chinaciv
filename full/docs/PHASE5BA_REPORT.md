# Phase 5BA — Explorer 全结果散点图的真实大小与颜色编码

## 范围与基线

- 基线：`481635a655cf29d088dac30de25d9cb3f470b6a2`；分支：`parallel/phase5ba`。开始时 HEAD、分支和干净状态均符合任务。
- 所有验收输出隔离到 `CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5ba/out`。
- 只修改 `explorerChart.js` 与必要的 `advisors.css`，新增 `phase5ba_*` 测试和本报告；`china.js` 的既有挂载及 `selectRow` 回调已足够，无需改动。
- 未改 `explorerCore.js`、`explorerExport.js`、生产 JSON、City View、Almanac、renderer、package/CI/README；未下载数据或浏览器、未安装依赖、未 push/deploy。

## 未修改 before

在产品修改前，以真实 Chromium `149.0.7827.55` 执行 `phase5ba_before.mjs`，**8/8** 通过，无 JPEG：

- 5AX 已有 X/Y/linear-log 控件，明确没有 size/colour 控件；默认省级 34 条结果、31 点、3 个真实 null 排除。
- X/Y/scale 均实际改变 Canvas 像素；城市 log 为 80 条结果、78 点，明确排除两个真实 `scalerank=0`。
- 键盘激活上海点复用真实城市选择，原值 `0 / 5392700` 与稳定 ID `ne-1159151605` 保持不变。
- 上海 CSV 为 471 bytes，SHA-256 `cb3208a949b535151d592cebea6e5a1809a41957d75618582045fb61160d010b`；localStorage v1 仍只有 `level/query/columns/filter/sort/page`，advisor hash 没有 Explorer 图表参数。
- 报告中的“5AX 8/40”只引用历史 5AX before/after 证据语义，不冒充 Phase5BA 断言数。

证据：`out/progress/phase5ba/phase5ba-before-report.json`、`phase5ba-before-shanghai.csv`。

### Clean-checkout 可复现修复

已审查提交 `3a3f29ed581816b7f681d5e93d1aea2f45624d8d` 的集成审查发现，全新输出目录缺少上述 before 文件时，after 会在断言前退出。修复不重新运行或伪造 before，而是把两份真实字节原样固定为：

| Fixture | 字节 | SHA-256 |
| --- | ---: | --- |
| `full/tests/fixtures/phase5ba-before-report.json` | 4,156 | `7167141bb307c97cf2da209366954e57ab67cdfd9c1358d197774724667d63d3` |
| `full/tests/fixtures/phase5ba-before-shanghai.csv` | 471 | `cb3208a949b535151d592cebea6e5a1809a41957d75618582045fb61160d010b` |

`phase5ba_acceptance.mjs` 与 `phase5ba_media_audit.mjs` 采用 5AX 的 `authenticBaseline` 模式：优先读取当前输出；只在 `ENOENT` 时从固定 fixture 复制字节到当前输出，其他错误继续抛出，已有证据始终优先。首个 after 断言严格核验两个 SHA-256、原始 baseline、before 8/8、CSV 471 字节及 UTF-8 BOM；后续 CSV 逐字节比较和全部 46 个 after 门槛不变，独立媒体审计另核验 before/after 哈希契约。

使用事先不存在、没有预复制 before 文件的 `CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5ba/clean-checkout-repair-out` 完整复跑，Chromium **46/46**、独立媒体 **2/2** 通过。新输出中的两份 before 与 fixtures 逐字节一致，两张 JPEG 的 SHA-256 也与下表一致；原始 `out/progress/phase5ba/` before 证据未被改写。

## 实现

- 纯 `buildExplorerChartModel` 新增 `size` / `colour` 选项；两者只接受当前层级 schema 的真实 `number` 字段，非法字段回退 `none`。输入仍是当前过滤、搜索和稳定排序的全部结果，分页与可见列不参与。
- 每个可绘制点保留稳定 `row.id`、原始 X/Y、原始 size/colour、来源顺序及缺失标志；字段的单位、来源、年份和 scope 进入现有元数据区。
- 大小采用线性面积映射：有限值域映射到半径 3–7.2 CSS px，半径平方随归一化原值线性变化；`none` 保留原 2.4 px 点径。真实 0 和负数可直接参与，单点/全同值使用中点面积。
- 颜色使用明确的五站连续色带 `#313695 → #74add1 → #ffffbf → #f46d43 → #a50026`，提供 min/mid/max 图例。大小与颜色都只有 linear，不继承 X/Y 的 log，也不使用绝对值或伪偏移。
- X/Y 不可绘制记录仍按 5AX 排除。编码缺失只作用于已通过 X/Y 规则的点：null、NaN、±Infinity 不变成 0，不删除点，分别报告 null 与其他非有限计数。大小缺失使用虚线轮廓和默认点径；颜色缺失使用灰色斜线；全空编码明确不生成伪造值域。
- 仍只有一个有界 Canvas，没有逐点 DOM。固定图例节点只在编码开启时创建；字段下拉在关闭时保留当前项，聚焦/按下或结果集变化时恢复完整真实字段列表，旧 5AX 县级 `<45` 静态节点回归继续通过。
- 现有一个 Canvas Tab 入口、方向键/Home/End/Enter/空格、hover/focus/activate 与 `selectRow` 均保留。当前点说明增加 size/colour 原值、单位和缺失状态。
- 新图表设置不进入 5AR storage v1、advisor hash 或 CSV。

## 真实 after 样本与计数

| 场景 | 实测结果 |
| --- | --- |
| 省级默认 | 34 条、31 点、3 个 X/Y null 排除；size/colour 默认均关闭，恢复 none 后 Canvas 像素与初始一致 |
| 省级人口大小 + GDP 颜色 | 31 个可绘制点均有两种编码；坐标切到 log 后仍为 31 点，编码继续显示 linear 原值 |
| 城市 `scalerank/population` + `official_gdp` 大小 + `official_doctors` 颜色 | 80 条、80 点；大小有值 33、真实 null 47，颜色有值 32、真实 null 48；没有删除这 47/48 个可绘制点 |
| 上海单点 | `ne-1159151605`；X/size=`scalerank=0 等级`，Y/colour=`official_gdp=5392700 百万 CNY`；两种常量图例均明确中点状态 |
| 县级源几何 | 2,819 条、2,819 点；`source_ring_count` 大小和 `source_vertex_count` 颜色均 2,819 有值、0 缺失；表格仍只有 100 行，翻页不改变图表像素 |
| MRDS | 1,053 条记录仍保留；没有 number 字段时 X/Y/scale/size/colour 全部禁用 |
| 浏览器负值/缺失 fixture | 5 个有限 X/Y 点全部保留；size/colour 各有 null 1、NaN/±Infinity 2，真实 `-10/0` 可编码；XSS 形字符串保持惰性 |

桌面与 390×844 均验证真实 Canvas 像素变化、连续图例、缺失视觉、键盘点导航、触控/键盘地图选择、旧表格和 CSV。Phase5BA Chromium **46/46** 通过；console/page error、失败请求、外部请求均为 0。

## 验证命令与结果

以下命令均在 `full/` 下运行，并设置上述 `CHINACIV_OUT`：

| 命令 | 最终结果 |
| --- | --- |
| `node tests/phase5ba_before.mjs` | 未修改 before 8/8；无 size/colour 控件，无 JPEG |
| `node --test tests/phase5ba_explorer_encoding.test.mjs` | focused 9/9 |
| `node tests/phase5ba_acceptance.mjs` | Chromium 46/46；两张 JPEG 全断言后生成 |
| `node tests/phase5ba_media_audit.mjs` | 独立 Chromium 2/2 |
| `npm run check:js` | 265/265 JS/MJS 语法通过 |
| `node --test tests/phase5ba_explorer_encoding.test.mjs tests/phase5ax_explorer_chart.test.mjs tests/phase5ar_explorer.test.mjs tests/phase5au_export.test.mjs` | 35/35 |
| `node --test tests/phase5ax_explorer_chart.test.mjs tests/phase5ar_explorer.test.mjs tests/phase5au_export.test.mjs` | 26/26 |
| `CHINACIV_OUT="$CHINACIV_OUT/regressions" node tests/phase5ax_acceptance.mjs` | 唯一直接旧 Chromium 回归，40/40 |
| `CHINACIV_OUT="$CHINACIV_OUT/regressions" node tests/phase5ax_media_audit.mjs` | 旧 5AX 独立媒体 2/2 |
| `git diff --check` | 通过 |
| `git diff --exit-code -- full/web/data web/data data reference …` | 生产数据与受保护核心文件无差异 |

## Media

Phase5BA 只生成两张 quality-90 JPEG，且只在全部 46 个浏览器断言通过后写入；旧 5AX 回归证据隔离在 `out/regressions/`，不计入这两张：

| 文件（相对 `out/progress/phase5ba/media/`） | 尺寸 | 字节 | SHA-256 |
| --- | --- | ---: | --- |
| `phase5ba-desktop-encoding-cities.jpg` | 1440×900 | 319,730 | `f3f28d49337dc8f0e5af2000107018b8a0a87b4bef2b9785f910ff64dcb0f3b4` |
| `phase5ba-mobile-390-shanghai.jpg` | 390×844 | 97,347 | `9be49be4f52381197fa2e14817b8be406dec6e520117ce801078c7855ee7d4b4` |

独立 Chromium 进程重新解码 JPEG，核对 SHA-256、尺寸、非空像素、颜色方差、双截图证明、最终 UI/图表/地图 hash 和不同图像指纹，**2/2** 通过。报告：`phase5ba-browser-report.json`、`phase5ba-media-audit.json`。

## 明确限制

- 未实现 brush/框选、only-selection/仅显示已选记录、图表导出或图表状态的 URL/localStorage 持久化；既有表格与 CSV 仍是完整数据出口。
- 不提供 size/colour 自身的 log 控件；两者仅 linear，X/Y 才保留既有 linear/log。
- 图点仍不是地理坐标，不表达地图空间分布；重叠点继续依靠稳定 ID 和键盘/悬停说明逐点审计。
- 验收仅限本机 Chromium 149、桌面和 390×844；未冒称非 Chromium、真实屏幕阅读器或完整设备矩阵已验证。
