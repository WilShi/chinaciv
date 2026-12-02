# Phase 5AI — China Art Gallery / real-renderer / determinism audit

日期：2026-12-02。基线为 Phase 5AH `c52d7012d785c5c5ab9fb5ba2200784cf4d4f072` 加 recovery `e13e9624f1c985ce2e866b0d17d1886de6c0b06c`。本阶段只修改开发画廊及其测试/登记/文档；没有修改主应用、`render/**`、`icons.js`、地图几何或生产 JSON。

## 范围与真实 before/after

在本地 HTTP、生产 JSON、Chromium `149.0.7827.55` 中，以桌面 DPR1 和真实 `deviceScaleFactor: 2` 的 390×844 移动上下文打开 `/dev/art.html`。`out/progress/phase5ai/phase5ai-baseline-report.json` 保存 browser/version、实际 DPR、九区/48 个 canvas 的 CSS/backing 尺寸、像素统计和 SHA-256、控件/导航、错误与请求记录。

真实基线复现：

- 页面可见/可访问文案包含 Interstate `I-1`、FAA hub 等美国分类；canvas 还绘制美国真实地点名。合成 fixture 没有逐区、持续、可编程的中国项目身份声明。
- 一次性 Water fault injection 使 Water section 完全缺失，只在 `main` 末尾留下英文全局错误；其余八区完成。
- 后续真实键盘回归复现九个锚点虽然改变 hash，却丢失链接焦点并把 heading 放在 sticky header 下。红色证据保留在 `phase5ai-navigation-red-report.json`。

最小修复：

- 除 Banners 外，八区持续显示并通过 `data-synthetic`、ARIA 和 canvas 标签声明 **“合成样例 / 非真实地点 / 不进入生产数据”**。美国真实地点改为明确虚构的中文/中性标签；`great_lakes` 和机场 L/M/S/N/null 只标为 painter 分支，并明确“非中国分级”。
- Banners 只使用真实 `data/cities.json` / `data/nation.json` 记录。删除伪造的 `-nogrowth` ID，改用真实 null-growth 城市；页面列出真实 ID、名称和展示分支，包括 `ne-1159151595 / 北京`。
- 每个 section 记录 renderer manifest、预期 specimen/canvas 数和完成状态。失败时在该区显示中文 `role=alert` 与“重试本区”按钮；重试不复制 section，也不重绘健康区。
- 锚点保留键盘焦点、更新 hash，并按实际 header 高度留出滚动间距。命名 `.scroll` 容器可聚焦并响应真实横向键盘输入；document 无横向溢出。
- 保留全部既有 specimens，并新增 alias canvas 补齐 35 个 aliases；取消 motif 过滤，覆盖全部 29 个 `WONDER_MOTIFS`。最终为 49 个 canvas。相同初始状态下，25 个既有 canvas 与基线逐像素哈希一致；其余变化对应标签、补充 motifs/aliases 等本阶段 fixture 变化。

## Manifest 与覆盖

| Section | 真实 renderer / factory | 预期覆盖 | Canvas |
|---|---|---|---:|
| `terrain` | `world.js`; `render/art/terrain.js drawTerrainGlyphs` | 12 covers × 6 relief/forest rows × 4 LOD | 4 |
| `scene` | `render/map.js drawStatic` | coast/ocean/lake/3 rivers/2 synthetic regions/4 cities × 4 LOD | 4 |
| `cities` | `render/art/city.js` | 5 population classes + capital × 4 LOD | 4 |
| `water` | `render/art/water.js` | 4 water classes + land + 4 river ranks × 4 LOD | 4 |
| `layers` | `ext/layers/layers.js`; `drawStatic` | roads/rail/ports/airports/forts/range/wonders/4 trade modes × 4 LOD | 4 |
| `sites` | `sites.js`; `improvements.js`; `SITE_RULES` | 15 fort variants、全部 29 motifs、15 port/airport/marker variants、4 plaques | 13 |
| `citizens` | `people.js drawCitizen/citizenSVG` | 全部 28 kinds / 5 rows、4 sizes、5 variants/dim/disk、SVG | 10 |
| `icons` | `icons.js drawIcon` | 98 canonical IDs + 35 aliases + value pips | 3 |
| `banners` | `render/banners.js drawBanners` | 7 个真实生产城市记录 × 3 zoom states | 3 |

每个 manifest 项均在 DPR1/DPR2 验证 section ID、renderer 字符串、canvas 数、实际 CSS/backing 尺寸、非空/非均匀像素和 synthetic/real-record 身份。性能文字与 terrain sprite 统计来自页面实测。无持续动画或 late paint；初始状态和两次独立 Reload art 的 49/49 canvas SHA-256 完全一致，见 `phase5ai-determinism-report.json`。

## 自动验收

最终 packaged 命令：

```bash
cd full
CHINACIV_OUT="$PWD/out" CHINACIV_PHASE5AI_RUN=final-12 npm run test:browser:phase5ai
```

结果：

- `phase5ai_gallery.test.mjs`：**4/4**；完整 `npm run test:js`：**106/106**。
- `phase5ai_acceptance.mjs`：**172/172**。覆盖真实像素、backing、文字、九区导航、三个 toggles、横向滚动、DPR2 touch、两次 Reload、fault isolation/retry、fixture 不进入生产数据，以及 17/17 生产 JSON 逐字节一致。
- `phase5ai_media_audit.mjs`：另一 Chromium 过程 **4/4**。检查 JPEG bytes/SHA-256、物理尺寸、decode、非空/非均匀、final-state/final-frame、具体 synthetic/真实记录文字、DPR/backing、canvas/JPEG 对应及四图不可互换。
- `npm run check:js`：**186/186**；`npm run test:http`：**112/112**。
- 根 MVP unittest：**15/15**；根 `python3 -m pipeline check`：PASS；`full/`：**16 pass / 0 fail**。
- 回归：Phase 5AH **64/64 + 4/4 media**；Phase 5T **19/19 + drawing 30/30（4 JPEG decode）**；Phase 6B **31/31 + final-frame media audit PASS**；Phase 6C **7/7**；共享 Phase 5AC **250/250 + 4/4 media**。
- Phase 6B 原测试仍等待受保护基线中早已不存在的 `partial_phase_5s` 和 17 个省级行；仅把期望更新为基线/当前生产 JSON 的实际 `partial_phase_5w` 和 21 行，未放宽其他检查。

日志和报告都在 `full/out/progress/phase5ai/`；回归输出继续隔离在其 `regressions/` 子目录，不提交。

## 四张 gated quality=90 JPEG

全部 172 项浏览器断言通过后才写入；媒体审计再次独立通过。历史运行目录不覆盖。

| 文件（位于 `full/out/progress/phase5ai/media/final-12/`） | 物理尺寸 | Bytes | SHA-256 |
|---|---:|---:|---|
| `phase5ai-desktop-terrain-landscape-final-12.jpg` | 1440×5135 | 1,336,278 | `7bf4a29c5141143bfc31744859688046a32b4aa8abebfc83265a9f60cf0a90a4` |
| `phase5ai-dpr2-mobile-citizens-icons-final-12.jpg` | 780×16344 | 1,485,526 | `0b59e75ba6e512e4248f15fb9f46a7bfabf9d7f1c18f56aa86127ff1ad87d92f` |
| `phase5ai-layers-sites-final-12.jpg` | 1440×5294 | 1,488,780 | `514e6a1c76cd254c63186e5197cbcf9784a92e1e945bdc02f3c6fd14fc9af2a4` |
| `phase5ai-real-china-banners-final-12.jpg` | 1440×845 | 135,047 | `f5cda569cd3fecc31c05b6c84607fdac9d98e523795f2b1e4c56e00f5f120fa4` |

为避免 Chromium 全页截图的 sticky-header/表面限制，截图状态只隐藏 sticky header 和无关 sections；请求 sections 的 specimens 不隐藏，移动截图仅折叠 tier 底部间距。独立审计将透明 canvas PNG 合成到实际 CSS card 背景后比较；移动 full-page clip 的物理原点偏移由审计测量并记录，未据此放宽内容阈值。各代表 canvas 的平均通道差约 0.98–4.50。

## 保护项与未签收范围

- 17 个生产 JSON 与 `phase5ai-production-json-before.sha256` 逐字节一致。台湾 `710000`、南京 `ne-1159151385`/`320100`、宁波 `ne-1159149925`/`330200`、南海 `100000_JD` 和 null/zero 规则未改。
- 根 `docs/DATA_SOURCES_FULL.md` 是原未提交修改，SHA-256 保持 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`，不纳入本阶段提交。
- 本项仅为 **PARTIAL / bounded VERIFIED**。完整全国数据、公开地图合规、reference 对照、完整 Almanac、非 Chromium、真实屏幕阅读器及完整跨浏览器/设备矩阵仍未完成。没有 push、部署或 Release。
