# Phase 5AR 验证报告

## 范围与实现

基线为 `d41b9ca0dc0546d40f37f02540b4b7840d554ce6`，分支为 `parallel/phase5ar`。改动只涉及中国 Advisor 的 Explorer、其纯模型 helper 和 Phase5AR 测试；未改生产 JSON、其他 Advisor view、共享 package/CI/README、几何或统计数据。

- `full/web/js/ext/advisors/explorerCore.js` 从现有 `states`、`cities`、`admin_areas` 及已加载的可选文档构造纯模型。每个字段显式记录中文名、文本/数值类型、单位、来源、年份和适用范围。
- `full/web/js/ext/advisors/china.js` 提供层级、中英文/别名/ID 搜索、列增删、类型化过滤、稳定排序、null-last、每页 100 行的可访问原生表格，以及版本化 localStorage 恢复。
- 数值操作支持 `> >= < <= = !=`；文本支持 `= != contains`。空值、非法数值和类型不匹配均显示错误，不会静默变成“无过滤”。null 不满足字段比较，也不会变成 0。
- 搜索复用 `normalizeSearch` 的 NFKC、大小写、空白和标点规范化。文本与数值字段使用独立操作和比较逻辑。
- 列顺序固定为生产 schema 顺序；相同排序值保留原记录顺序。升序和降序都把 null 放在末尾。
- 点击名称复用真实省级选择、城市选择或 `adminAreas.select` 几何框选/高亮。其他点位记录沿用现有地图飞行与 highlight。
- localStorage 包含版本、层级/记录数/字段类型 schema 和受校验状态。损坏 JSON、错误版本或数据 schema 变化会清除；合法但失效的字段、过滤、排序会修复。查询文本只作为字符串处理，不注入 HTML。
- 未新增 URL 参数；继续使用已有 `advisor`/`at` 注册机制，Explorer 控件状态只存入 localStorage。

## 真实字段与记录数

| 层级 | 记录数 | 字段数 | 字段 key |
| --- | ---: | ---: | --- |
| states | 34 | 22 | `name`, `name_en`, `abbr`, `adcode`, `population`, `gdp`, `nbs_gdp`, `year_end_population`, `employment_total`, `primary_share`, `secondary_share`, `tertiary_share`, `income`, `age60`, `college`, `migration`, `rd_exp`, `rd_people`, `students`, `health`, `libraries`, `freight` |
| cities | 80 | 14 | `name`, `name_en`, `id`, `full`, `province_id`, `place_type`, `population`, `population_min`, `scalerank`, `official_name`, `official_adcode`, `official_gdp`, `official_students`, `official_doctors` |
| prefectures | 333 | 17 | `name`, `full`, `adcode`, `level`, `province_name`, `parent_name`, `parent_adcode`, `cell`, `land_km2`, `population`, `gdp`, `density`, `source_polygon_count`, `source_ring_count`, `source_vertex_count`, `crosswalk`, `representative_point_source` |
| counties | 2,819 | 17 | 与 prefectures 相同，值只来自各县级记录 |
| power | 852 | 10 | WRI 名称、燃料、所有者、容量、年份和发电量等已加载字段 |
| deposits | 1,053 | 9 | MRDS 名称/ID、状态、地点类型、矿床类型、商品和规模类别 |
| airports | 585 | 13 | OurAirports 标识与 CAAC 2024 已审核连接指标 |
| earthquakes | 851 | 9 | USGS 地点、时间、震级、深度、年份、类型和状态 |

县级的 `population`、`gdp`、`land_km2` 全部保持 null；没有从省份或城市复制。三沙 `460300` 的代表格保持 null。上海 `scalerank=0` 显示为真实 `0`，香港 Wikipedia GDP 等缺失值显示为 `null / 未覆盖`。

## Chromium before

使用未修改的 Playwright Chromium `149.0.7827.55`，通过 `python3 -m pipeline serve` 的真实 localhost HTTP 加载，未修改浏览器二进制、未安装依赖。桌面为 1440×900，移动为 390×844；两者均零 console error、零失败请求。

- 桌面 hash：`#at=1436,2129,-0.02&advisor=explorer`；移动 hash：`#at=2609,5096,0.2&advisor=explorer`（保留现有相机和 Advisor hash）。
- before 主层级：provinces 34 条/20 个数值指标，cities 80/4，prefectures 333/无数值指标，counties 2,819/无数值指标。
- before 可选层级：power 852/2，deposits 1,053/无数值指标，airports 585/4，earthquakes 851/3。
- before 只有最小数值输入，没有比较操作、文本过滤、列增删、显式排序方向、存储恢复或有界分页。
- before 地级一次挂载 333 行、县级一次挂载 2,819 行，其他大表挂载 200 行。移动端同样存在县级 2,819 行 DOM。
- before 两种视口都无页面横向溢出。

原始证据：`outputs/chinaciv/parallel/phase5ar/out/phase5ar-before.json`。

## Chromium after 与媒体

Phase5AR 验收共 **41/41** 项通过，Chromium `149.0.7827.55`：

- 实际 UI 逐层验证 34、80、333、2,819 条，以及可选 852、1,053、585、851 条。
- 省级/城市各挂载 34/80 行；地级和县级最多 100 行。县级键盘翻页到第 2/29 页，首行真实变化。
- 验证中文、英文、全角输入、标点、别名、缩写和 adcode 搜索；验证真实 null/0。
- 验证数值过滤、文本 contains、非法/空输入错误、列增删及顺序、升降序 null-last、表头键盘操作。
- 验证合法 Reload 恢复层级、列、查询、过滤、排序；损坏 JSON 清除；存储的 HTML 字符串保持惰性。
- 桌面键盘选择南京 `320100`，真实 renderer 与 canvas 状态均为 `320100`，相机从全国视图进入真实几何，地图 PNG SHA-256 从 `7e7db20f…` 变为 `db63fea6…`。
- 390×844 触控选择东城 `110101`，renderer/canvas 均为 `110101`，地图 PNG SHA-256 从 `50485ba8…` 变为 `1e63d1e9…`。移动分页、列操作、Reload 和无页面横向溢出均通过。
- 全部场景零意外 console/page error，零失败生产请求。

只生成两张 Phase5AR、quality=90 JPEG，且在全部浏览器断言通过后才写入：

| 文件 | 尺寸 | 字节 | SHA-256 |
| --- | --- | ---: | --- |
| `phase5ar-desktop-explorer.jpg` | 1440×900 | 338,953 | `2535d870ddd24ea390811e599f5a58c13fe3685fde5bec3393132e0ccd7c5fbb` |
| `phase5ar-mobile-explorer.jpg` | 390×844 | 100,301 | `f56e4fb8e1fb8036fb3badb63a1f8386804828afe85ad5e6c49b9f2940fa0d5a` |

独立 Chromium 进程的媒体审计 **2/2** 通过：重新读取文件、核对哈希和 capture proof、实际 JPEG decode、尺寸/覆盖范围检查及非空像素/颜色/方差检查均通过。两张图哈希和解码指纹不同。

证据目录：`outputs/chinaciv/parallel/phase5ar/out/progress/phase5ar/`。

## 命令与结果

在 `full/` 下运行，输出根通过 `CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5ar/out` 隔离：

```sh
node --test tests/phase5ar_explorer.test.mjs
# 10/10 pass

node --test tests/phase5ab_search.test.mjs tests/phase5af_urlstate.test.mjs
# 20/20 pass

node --check web/js/ext/advisors/china.js
node --check web/js/ext/advisors/explorerCore.js
node --check tests/phase5ar_explorer.test.mjs
node --check tests/phase5ar_acceptance.mjs
node --check tests/phase5ar_media_audit.mjs
# 全部通过

node tests/phase5ar_acceptance.mjs
node tests/phase5ar_media_audit.mjs
# 41/41；独立媒体 2/2

CHINACIV_OUT="$CHINACIV_OUT/regressions" npm run test:browser:phase5af
# 唯一一个现有 Chromium 风险回归：107/107；既有媒体审计 4/4

git diff --check
git diff --exit-code HEAD -- full/web/data web/data data
# 通过；生产 JSON 无差异
```

未运行全套历史 Chromium。Phase5AF 的既有回归产物单独位于 `out/regressions/progress/phase5af/`，不计入 Phase5AR 的两张媒体。

## 限制

- 使用有界分页而非虚拟表格，每页 100 行；没有一次创建全部县级 DOM。
- Explorer 过滤和列没有新增独立 URL 状态，因此这些控件不各自产生 Back/Forward 条目；已有 Advisor/相机 URL 行为由 Phase5AF 回归确认不变。Reload 恢复由 localStorage 完成。
- Natural Earth 城市人口是不同年份的点估计；审核行政区指标包括市辖县，两者不组合成人均指标。行政区代表格只用于定位/选择，不表示面积、归属或统计覆盖。
- 可选层级只反映实际已加载文档；没有为 Explorer 新下载或补造任何数据。
