# Phase 5AU 报告 — Explorer 当前真实结果 CSV 导出

基线：`a7b9cf9b776585c4eb354c49574a82b92acb4a2e`。仅使用本机 Chromium `149.0.7827.55`、现有 Playwright 和本地生产 HTTP 服务；未安装依赖、下载浏览器或外部数据，未 push/deploy。

## Before / After

- Before（`phase5au-before-report.json`，15/15）：默认省级 34 行、城市过滤/列/排序、县级第 2/29 页均有真实状态记录；`[data-explorer-export]` 与 CSV 下载按钮均为 0。上海 `scalerank=0`、香港 `gdp=null`、东城区 `110101` 的人口/GDP null 样本保持不变。
- 5AR before 基线：Chromium 41/41、独立 media audit 2/2；报告另存为 `phase5ar-before-browser-report.json` 与 `phase5ar-before-media-audit.json`。
- After：新增一个键盘/触控可达的“下载当前结果 CSV”按钮。每次点击重新使用当前 `selectExplorerRows` 结果，导出当前层级、搜索、过滤、排序和可见列的全部行，不受当前分页限制；空结果禁用按钮并明确显示 0 条。
- CSV 明确以 UTF-8 BOM 开头、CRLF 结尾，使用标准双引号转义。稳定 `row.id` 永远是首列；其余列保持 UI 顺序，表头含中文字段、单位和 schema key。有限数值保持数值文本，null/非法数值为空，真实 0 为 `0`；以可选空白后的 `= + - @` 开头的文本加前导 apostrophe，负数文本与有限负数值分别处理。
- 文件名只接受 `[a-z0-9_-]+` 层级 token；真实 Blob 使用 `text/csv;charset=utf-8`，每个 object URL 均 revoke。重复点击不会增加监听器或改变 localStorage、advisor hash、分页、地图选择/像素。

实现位于 `explorerExport.js` 与 `china.js`；共享 `explorerCore.js`、CSS 和生产数据均未改。

## 真实 Chromium 下载

Phase 5AU after 为 27/27 assertions，四次 download events 均来自 Playwright 下载事件并读取实际文件字节；三份独立结果共逐字段比对 17,843 个单元格。重复县级下载与下列县级文件 SHA-256 相同。

| 证据文件（相对 `progress/phase5au/`） | 行数 | 列（首列及 UI schema key） | SHA-256 |
|---|---:|---|---|
| `downloads/desktop-cities.csv` | 2 | `row.id; name,id,population,scalerank,official_gdp`（6 列） | `8720ef96ff563d69f20663696de10043dc171c4903175acc77b695439bbd0161` |
| `downloads/county-page-two-all-results.csv` | 2,546 | `row.id; name,adcode,province_name,cell,population,gdp`（7 列） | `859c871521f7b6977ac49d8a732a3153a21fabda93a0b676e07e7187a10983a2` |
| `downloads/mobile-390-cities.csv` | 1 | `row.id; name,name_en,province_id,population,scalerank,official_gdp,official_students,official_doctors`（9 列） | `cb3208a949b535151d592cebea6e5a1809a41957d75618582045fb61160d010b` |

县级下载时 UI 在第 2/26 页、DOM 仅 100 行，CSV 却含全部 2,546 行且首行 `659010`、末行 `110101`，顺序与 `adcode` 降序一致。390×844 触控上海下载保留中文和真实 `scalerank=0`，无页面横向溢出。控制台错误、失败请求和外部请求均为 0。

## 最终验证

以下命令均在 `full/`，并设置 `CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5au/out`：

- `node tests/phase5au_before.mjs` — 15/15（应用修改前执行）。
- `node --test tests/phase5au_export.test.mjs tests/phase5ar_explorer.test.mjs` — 16/16。
- `node tests/phase5au_acceptance.mjs` — 27/27；真实下载报告为 `progress/phase5au/phase5au-browser-report.json`。
- `node tests/phase5ar_acceptance.mjs && node tests/phase5ar_media_audit.mjs` — 唯一直接旧浏览器回归，41/41 + 2/2。
- 对 `china.js`、`explorerExport.js`、`phase5au_before.mjs`、`phase5au_export.test.mjs`、`phase5au_acceptance.mjs` 的 `node --check` 全部通过；`npm run check:js` — 236/236。
- `git diff --check` 通过；生产数据路径 `git diff --exit-code` 无差异。六份生产输入 before/after SHA-256 相同：`states=e0633f7e…a613f`、`cities=0d262dd9…c164`、`admin_areas=a0d25d3e…c954`、`resources=70991fdb…880f`、`infrastructure=ed228c0b…3d7f`、`disasters=01319ccc…4815`。
- Phase 5AU 未生成截图。输出目录仅有 Phase 5AR 回归的两张 quality-90 JPEG，并已通过独立 Chromium media audit。

提交范围严格限于：`china.js`、新增 `explorerExport.js`、三份 `phase5au_*` 测试和本报告。

## 限制

本阶段只导出 Explorer 表格真实记录；不导出图表、brush 选择、地图图像或 City View/Almanac，也不改变其交互。公式防护和 CSV 字节已验证，但未启动外部电子表格应用做执行测试；浏览器范围仅本机 Chromium 149。下载是当前状态的静态快照，不会随后续 UI 状态自动更新。
