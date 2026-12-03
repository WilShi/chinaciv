# Phase 5AS — City View Compare 两组真实口径

## 范围与结果

基线为 `d41b9ca0dc0546d40f37f02540b4b7840d554ce6`，分支 `parallel/phase5as`。只修改 City View Compare 及其最小 URL 状态、对应 CSS、`phase5as_*` 测试和本报告；没有修改共享 package/CI/README、主工作树或任何生产数据。

Compare 现在保留当前城市和既有 NE peers 的原顺序，排除 self、重复和无法解析的 ID，并提供两个键盘/触控按钮：

- `size`：同一 Natural Earth 点记录的 `pop_max`、`pop_min`、人口 `rank`，单位分别为人、人、排名。
- `official`：各城市已审核 `official_city` 的 2024 行政区 GDP、执业（助理）医师、普通/职业本专科在校生，单位分别为百万 CNY、人、名学生。
- 当前城市行有明确标识；peer 行可切换城市。缺失记录或字段显示 `null / 不可用` 和 null bar，不写成 0。表格有可访问表头、单位、年份和口径说明。
- `compare=size|official` 与 `section=compare` 一起支持 Reload/Back/Forward。非法 hash 或 localStorage 回退 `size`；peer 切换保留 section 和 set。deferred entry 同时保存 compare，修复了样式加载期间深链参数被移除的竞态。

## 未修改 Chromium before

`phase5as_before.mjs` 在未修改生产代码的基线上用 Chromium 149.0.7827.55 记录南京、深圳、东莞，7/7 断言通过，无截图：

- 原 Compare 只有五个 peer 按钮和 `pop_max`，没有 metric-set 按钮、当前城市行、`pop_min`、rank 或 official 三列。
- 南京原 peers 为贵阳、哈尔滨、乌鲁木齐、河池、漳州；深圳为武汉、天津、广州、重庆、北京；东莞为沈阳、成都、西安、河池、南京。
- 原 peer 切换会移除显式 `section=compare`；Back 可回到原城市的 Compare section。390×844 原布局无页面横向溢出。
- 完整原始观测见输出目录 `phase5as-before-report.json`。

## 真实生产样本 after

以下数值均由生产 `cities.json` 和实际 Chromium DOM 逐字段核对，而不是测试 fixture：

| 城市 | NE pop_max / pop_min / rank | NBS 2024 GDP（百万 CNY） | 医生（人） | 本专科生（名学生） |
| --- | --- | --- | --- | --- |
| 南京 `ne-1159151385` | 3,679,000 / 3,087,010 / 13 | 1,850,100 | 45,824 | 834,347 |
| 深圳 `ne-1159151215` | 7,581,000 / 1,002,592 / 4 | 3,680,200 | 54,295 | 122,842 |
| 东莞 `ne-1159151333` | 4,528,000 / 4,528,000 / 9 | null | null | null |

其他精确核对包括南京 peer 贵阳（3,662,000 / 1,171,633 / 14；577,700 / 28,082 / 478,012）、河池 official 三列全 null，以及东莞 peer 沈阳（902,700 / 41,187 / 460,484）。东莞当前行和河池行各有三个显式 null 文本与三个 null bars。

After Chromium 共 29/29 断言通过，覆盖：

- 三组城市的两组精确生产值、peer 顺序、当前城市标识、无 self/重复、表头/年份/单位。
- 动态重绘后的 peer 操作、set 保留、Reload、连续 Back/Forward、URL camera。
- Enter/Space 与可见焦点、390×844 触控、40 px 控件、长中英文名换行、单元格无重叠和页面无横向溢出。
- 非法存储/hash、旧七 section、南京六条 Resources 行、进入/peer/关闭的真实地图像素及 camera/resource restore。
- 所有上下文均无 console error、unhandled rejection 或失败请求。

0/null 人口、非法 ID、非法 set 只在纯 helper 单元 fixture 中测试；非法 localStorage/hash 只在独立浏览器 fixture 中测试。没有改写生产响应或 JSON。

## 验证命令与证据

在 `full/` 下运行，输出根目录为 `/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5as/out`：

```sh
CHINACIV_OUT=<输出根目录> node tests/phase5as_before.mjs
node --test tests/phase5as_city_compare.test.mjs
CHINACIV_OUT=<输出根目录> node tests/phase5as_acceptance.mjs
CHINACIV_OUT=<输出根目录> node tests/phase5as_media_audit.mjs
node --test tests/phase5aa_cityview_sections.test.mjs tests/phase5z_cityview_state.test.mjs tests/phase5ao_city_resources.test.mjs
node tests/check_js_syntax.mjs
CHINACIV_OUT=<输出根目录>/regression npm run test:browser:phase5z
git diff --check
```

结果：

- before Chromium：7/7。
- focused helper/state：7/7。
- Phase 5AS Chromium：29/29；独立 Chromium media audit：2/2。
- 指定 Phase 5AA + 5Z + 5AO 单测：31/31。
- JS 语法：225/225 文件。
- 唯一相关旧 Chromium 套件 Phase 5Z：62/62；其独立 media audit：4/4。
- `git diff --check` 通过，生产数据路径无 diff。

Phase 5AS 仅在全部功能断言通过后生成两张 quality-90 JPEG：

- `phase5as-desktop-nanjing-official.jpg`，1440×900，南京 official 和真实地图。
- `phase5as-mobile-dongguan-null.jpg`，390×844，东莞三列 null 和真实地图。

独立 media audit 核对 JPEG 尺寸/哈希/内容、不同解码像素、不同地图/UI frame 和独立进程。Phase 5Z 的四张回归临时截图在其审计通过后不保留，以免与本任务两张截图上限混淆；回归 JSON 保留在 `regression/progress/phase5z/`。

生产文件 SHA-256：

- `cities.json`: `0d262dd9dd5bbcc5be0a977ade072c04d9a25079205e695a9fc522981c79c164`
- `resources.json`: `70991fdb7a6ee03b025a0b7e9c77b78d788d9a26bb3a996b3c93878408f4880f`

## 明确限制

没有计算 NE 人口与行政区 GDP 的跨口径人均值，没有补造或推断增长、收入、住房、租金、就业、行业 GDP、城市人口序列或资源总容量。NE 人口年份和聚居地定义仍不一；official 是包括市辖县的 2024 行政区指标，不表示 NE 点或都市区，也不表示 peers 在 official 指标上相近。
