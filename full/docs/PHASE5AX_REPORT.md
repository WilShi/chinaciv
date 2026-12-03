# Phase 5AX — Explorer 当前真实结果数值散点图

## 范围与基线

- 基线：`8640cfb4beebff0c616a15df24bca8e3504954a5`；分支：`parallel/phase5ax`；开始时 HEAD、分支及干净状态均符合任务。
- 所有测试输出隔离到 `CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5ax/out`。
- 未下载数据或浏览器，未安装依赖，未 push/deploy。
- `explorerCore.js`、`explorerExport.js` 无需修改；生产数据、City View、Almanac、renderer、package/CI 及其他受保护文件均未改。

## 未修改 before

使用真实 Chromium `149.0.7827.55` 运行 `phase5ax_before.mjs`，8/8 断言通过，无 JPEG：

- Explorer 只有真实表格和既有 CSV 入口；`[data-explorer]` 内没有 SVG、Canvas 或图表节点。
- 默认省级表格 34 行；5AR `chinaciv.explorer.v1` 仍只有 `level/query/columns/filter/sort/page` 六个状态键。
- advisor hash 不含任何 `explorer*` 参数；既有表格记录激活仍选择真实城市。
- 上海查询结果保留 `row.id=ne-1159151605`、`scalerank=0`、`official_gdp=5392700`。
- before CSV 为 471 bytes，SHA-256 `cb3208a949b535151d592cebea6e5a1809a41957d75618582045fb61160d010b`。
- 同一代码还先通过 5AR/5AU 16 个单元测试及 Phase5AU Chromium 27/27 回归，确立状态与下载基线。

证据：`out/progress/phase5ax/phase5ax-before-report.json`、`phase5ax-before-shanghai.csv`。

## 实现

- `web/js/ext/advisors/explorerChart.js`
  - 纯 `buildExplorerChartModel` 内部调用既有 `selectExplorerRows`，使用当前层级、搜索、过滤及稳定排序的全部结果；分页和可见列不进入图表输入。
  - X/Y 只接受当前 schema 的 `number` 字段；非法字段与刻度安全回落。点保留原顺序、`sourceIndex`、稳定 `row.id`、中文名和原始 X/Y 数值。
  - 字段定义继续携带 key/label/unit/source/year/scope；界面提供独立口径说明。
  - linear 保留 0 和负数；null、NaN、±Infinity 不绘制并按轴计数。log 只接受严格大于 0 的成对值，分别报告 X/Y 的 0 与负数排除数，不取绝对值、不加伪偏移。
  - 坐标、显示域、五个刻度及点位置均为有限数；空结果、全缺失、单点、全同值、无数值字段均有明确状态。单点/同值轴的显示域留白不修改原值。
  - 单个有界 Canvas 批量绘制全部点，不创建逐点 DOM。一个 Tab 入口支持方向键、Home/End、Enter/空格；悬停/聚焦说明中文名、稳定 ID、原始 X/Y 与单位。
  - 点激活只调用 `china.js` 既有 `selectRow`；临时导航游标不是第二套地图选择状态。图表设置不进入 5AR localStorage v1 或 advisor hash。
- `web/js/ext/advisors/china.js`：仅接入图表模块、挂载点及既有 `selectRow` 回调；旧表格、CSV、状态持久化路径保持原样。
- `web/css/advisors.css`：仅增加响应式 Canvas、控件、焦点及当前点说明样式。

## 真实 after 样本与排除

- 省级默认 `population / gdp / linear`：全部 34 条，31 个可绘制点，3 条真实 null 排除；首点为安徽 `340000`，原值 `61027171 / 5064670`。
- 县级 `source_polygon_count / source_vertex_count`：全部 2,819 条均为真实点，同时表格仍仅挂载 100 行；切到第 2 页后图表像素、计数及摘要不变。
- 县级默认 `cell / land_km2`：2,819 条结果、0 点，明确报告统计字段全 null，不补造面积或人口。
- MRDS：1,053 条真实记录、没有 number 字段；图表控件安全禁用，表格仍可浏览。
- 城市 `scalerank / population`：linear 80 点并保留两个真实 0；log 78 点，明确显示 `X 0=2、负数=0`，且 Canvas 像素真实变化。
- 上海 `scalerank / official_gdp`：单点 `0 / 5392700`，单位 `等级 / 百万 CNY`，稳定 ID `ne-1159151605`；after CSV 与 before 逐字节相同。
- 浏览器内负值 fixture 进一步验证 log 对 0、负数分别计数；XSS 形名称、字段标签及稳定 ID 均保持惰性文本。

## 验证命令与结果

以下命令均在 `full/`，并设置上述 `CHINACIV_OUT`：

| 命令 | 最终结果 |
| --- | --- |
| `node tests/phase5ax_before.mjs` | before 8/8；无图表、无 JPEG |
| `node --test tests/phase5ax_explorer_chart.test.mjs` | 10/10 |
| `npm run check:js` | 251/251 JS/MJS 语法通过 |
| `node --test tests/phase5ar_explorer.test.mjs tests/phase5au_export.test.mjs` | 16/16 |
| `node tests/phase5ax_acceptance.mjs` | Chromium 40/40 |
| `node tests/phase5ax_media_audit.mjs` | 独立 Chromium 2/2 |
| `node tests/phase5au_acceptance.mjs` | 唯一直接旧 Chromium 回归，27/27；3 份下载逐字段比较 |
| `git diff --check` | 通过 |
| `git diff --exit-code -- full/web/data web/data data` 及受保护核心文件检查 | 通过，生产数据与核心契约文件无差异 |

Chromium 覆盖桌面与 390×844：X/Y/log 像素变化、过滤/搜索/排序/层级/分页同步、键盘与触摸点激活、真实省级和城市地图选择、旧表格/CSV、XSS、有界 DOM、无横向页面溢出。console/page error、失败请求及外部请求均为 0。

## Media

仅生成两张 quality-90 JPEG，且只在全部 40 个浏览器断言通过后写入：

- `out/progress/phase5ax/media/phase5ax-desktop-log-cities.jpg`：1440×900，339980 bytes，SHA-256 `6ffa75b6411bcc33243f12161602067388cada85ed18260d0119d3816b77f682`。
- `out/progress/phase5ax/media/phase5ax-mobile-390-shanghai.jpg`：390×844，97412 bytes，SHA-256 `933cccc598c26f872955ca4898319a542d729879957cc76f33757c4f4e96e083`。

独立媒体进程重新解码 JPEG，验证尺寸、非空白像素、颜色方差、双截图证明、Canvas 可见性、图表/地图 hash、最终状态和不同图像指纹。报告：`phase5ax-browser-report.json`、`phase5ax-media-audit.json`。

## 明确限制

- 不实现点大小编码、颜色编码、brush/框选、only-selection/仅显示已选记录。
- 不表达地图空间分布，不聚合或推断缺失统计，不把图表点位置解释为地理坐标。
- 不新增图表导出、URL 分享状态或跨重载图表设置；既有 CSV 与表格仍是完整数据出口。
- 重叠点仍共享像素；逐点审计依靠当前结果顺序、稳定 ID 及键盘/悬停说明，而非为数千点建立交互 DOM。
