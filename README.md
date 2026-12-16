# ChinaCiv · 中华方略图

**一张能探索真实中国、也能亲自开局经营的文明风格战略地图。**

ChinaCiv 既是真实数据可视化与探索工具，也是一个可选的轻量回合制策略游戏（见[游戏设计](docs/GAME_DESIGN.md)）。你可以查看真实省、市、县和统计指标，也可以在相同地图上建设城市、研究科技、经营外交、探索迷雾并争夺胜利。地图、城市、地形与资源来自真实数据；游戏中的生产力、战斗力、科技点等均为**游戏推演数值，非统计数据**。不进入游戏模式时，所有数据可视化功能与原来完全一致。它**不是完整的回合制游戏**，而是以轻量、可上手、可验证的策略体验为目标，不复刻《文明》的全部系统。

公开源码、无需账号或 API Key，欢迎通过 Issues 和 Pull Requests 参与。

[![CI](https://github.com/WilShi/chinaciv/actions/workflows/ci.yml/badge.svg)](https://github.com/WilShi/chinaciv/actions/workflows/ci.yml)
[![MIT code license](https://img.shields.io/badge/code%20license-MIT-green.svg)](LICENSE)
[![GitHub issues](https://img.shields.io/github/issues/WilShi/chinaciv)](https://github.com/WilShi/chinaciv/issues)
[![GitHub pull requests](https://img.shields.io/github/issues-pr/WilShi/chinaciv)](https://github.com/WilShi/chinaciv/pulls)

## 为什么值得打开

- **真实世界，不是背景贴图。** 34 个省级要素、333 个地级单位、2,819 个已核验县级要素，以及真实城市、地形、土地覆盖与统计指标共同构成地图。
- **同一张地图，三种体验。** 既能做数据探索、图表分析和来源追溯，也能直接开局经营，或沿「文明长卷」学习历史、人物与诗歌。
- **本地就能运行。** 不需要账号、后端服务、API Key 或前端构建；存档可自动保存，也能导出为 JSON 带走。
- **交互和规则都经得起检查。** 路径与胜率预览、确定性规则引擎、键盘和触屏支持、减少动态效果、真实浏览器与长期对局测试。

## 观看与预览

### Game Mode v2 · 真实玩法演示

<video src="https://github.com/user-attachments/assets/af770964-e3c7-4abf-ac67-ba2deb307cfc" controls width="100%" aria-label="Game Mode v2 真实玩法视频"></video>

**122 秒实机玩法演示：** 选势力、迷雾探索、路径与成本、建筑科技、贸易同盟、战斗胜率与攻击、存档导出、移动端触屏；28 条烧录中文字幕，无旁白。

- [下载高清 MP4](https://github.com/WilShi/chinaciv/releases/download/chinaciv-game-v2-demo-v1/game-v2-demo.mp4) · [Release `chinaciv-game-v2-demo-v1`](https://github.com/WilShi/chinaciv/releases/tag/chinaciv-game-v2-demo-v1) · [分镜、构造边界与媒体验证](docs/GAME_DEMO.md)
- 高清原片 16,082,135 bytes，SHA-256 `0e9ad6a1af2239c669299d9a2dc6e8eecbce7f7820146d87fb3ead4f3a03cc98`；Release 回读与匿名下载一致。

<details>
<summary><b>查看 Game Mode v2 实机截图</b>（迷雾、建筑、战斗、移动端）</summary>

| 战争迷雾与探索 | 城市建筑与生产 |
|---|---|
| ![Game Mode v2 战争迷雾与可见城市](docs/media/game/v2-fog.jpg) | ![Game Mode v2 城市建筑与生产](docs/media/game/v2-building.jpg) |
| **真实战斗与占领反馈** | **390×844 触屏操作** |
| ![Game Mode v2 战斗与占领](docs/media/game/v2-combat.jpg) | ![Game Mode v2 移动端](docs/media/game/v2-mobile.jpg) |

[进入完整游戏画廊与多浏览器验收拼图](docs/GALLERY.md#game-mode-v2--真实玩法与验收)
</details>

### 全项目展示 · 158 秒中文解说

<video src="https://github.com/user-attachments/assets/c6006c7d-d2ce-4f59-8a4a-70ca2bfd8c40" controls width="100%" aria-label="ChinaCiv 158 秒中文展示视频"></video>

**158 秒中文展示视频 V2.1（已发布，含烧录字幕）：** 上方可直接播放，43 条解说字幕显示在画面上。13 章真实操作录屏，带你看遍全国地图、数据透镜、土地覆盖、资源地图、City View、Explorer 图表、数据典籍、顾问报告、分享与移动端。

- [下载 1080p 成片 `chinaciv-final-showcase-1080p.mp4`](https://github.com/WilShi/chinaciv/releases/download/chinaciv-final-showcase-v1/chinaciv-final-showcase-1080p.mp4) · [Release `chinaciv-final-showcase-v1`](https://github.com/WilShi/chinaciv/releases/tag/chinaciv-final-showcase-v1)
- 成片通过 78 项独立媒体检查、Asset API 字节/SHA-256 回读与匿名下载核验；制作与验收记录见 [V2.1 最终验收报告](full/docs/PROMO_V2_FINAL_REPORT.md)。
- 视频中的游戏数值为推演值；该发布不替代第三方权利与地图合规边界。

**30 秒预告片：** [1080p MP4](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-trailer-1080p.mp4)。既有媒体的固定字节数、SHA-256 与恢复方式见下文“重建、媒体与上游源码”。

![ChinaCiv 30 秒预告片动态预览](https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-preview.gif)

![ChinaCiv 全国地图与中英文城市搜索](docs/media/showcase/01-national-search.jpg)

| City View 真实指标对比 | Explorer 全结果数值散点图 |
|---|---|
| ![City View 城市规模与官方指标对比](docs/media/showcase/07-city-compare.jpg) | ![Explorer X/Y、大小与颜色编码散点图](docs/media/showcase/11-explorer-scatter.jpg) |
| **390×844 移动端导航** | **ESA WorldCover 有效覆盖与来源** |
| ![移动端导航与真实行政几何](docs/media/showcase/18-mobile-navigation.jpg) | ![WorldCover 有效覆盖、类别读数与许可](docs/media/showcase/03-worldcover-valid.jpg) |

以上图片来自现有 20 张最终展示 JPEG 的真实子集，均采集自实际本地应用、生产 JSON 与 Chromium 操作，不是概念图。[查看完整截图与视频画廊](docs/GALLERY.md) · [逐图来源、URL、状态与 SHA-256](docs/media/showcase/manifest.json) · [独立截图审计](full/docs/FINAL_SHOWCASE_SCREENSHOTS.md)

## 功能

| 模块 | 已实现能力 |
|---|---|
| 全国几何与导航 | 34 个省级要素及 `100000_JD`，中国 Albers 等积投影、独立南海插图、平移缩放、真实几何框选与 Canvas 点选 |
| 行政区划与搜索 | 333/333 个地级单位、2,819/2,842 个已核验县级要素；省、市、县详情及中英文名称、adcode、稳定 ID 搜索 |
| 数据透镜 | 20 个透镜、10 个分组，覆盖 GDP、人口、收入、就业、年龄、教育、迁移、研发、学生、医疗、图书馆、货运、高程、水深、地形、地震与树木覆盖等 |
| 自然地理与设施 | ETOPO1 高程/水深、Natural Earth 河湖和城市点、概化道路/铁路、WRI 电力设施、MRDS 矿床、OurAirports/CAAC 机场及 USGS 物理事件 |
| 土地覆盖 | ESA WorldCover 2021 的有效类别、覆盖范围、来源与城市/六边形读数；未覆盖区域明确保留 `null` |
| 资源探索 | Energy 等 Advisor 的类型与阈值过滤、真实记录详情、地图联动； mapped records 不冒充全国或城市行政总量 |
| City View | Resources 精确网格记录与地图双向定位；Compare 分离 Natural Earth 人口规模和 NBS 行政区指标；Citizens 展示城市所属省级普查年龄、教育与户口登记地及全国对照 |
| Explorer | 真实字段过滤、列配置、搜索、null-last 排序、分页、版本化状态恢复、全结果数值 X/Y/大小/颜色散点图，以及当前过滤全集的安全 CSV 下载 |
| Almanac 与报告 | 九页深链目录，覆盖核心指标、34 省、20 透镜、资源、交通设施与 USGS 事件；中国报告严格分离统计年份、单位和口径 |
| Advisors | 9 个 Advisor 提供土地、能源、商业、人口等来源感知视图；缺失数据保持不可用或 `null`，不自动生成结论 |
| 分享与下载 | 可恢复地图/透镜/地点/图层的 URL、复制链接、1600×900 PNG 分享图，以及 Explorer CSV 实际下载 |
| 回合制游戏模式 | 顶栏「游戏」进入：31 个省级势力、真实省会、城市与地形为底座；战争迷雾与探索、城市生产、6 种建筑与 2 个全图唯一奇观、人口增长、8 项科技树、7 类单位、领土移动/战斗/攻城/占领、贸易/同盟/限时停战、AI 势力、4 种胜利条件；路径与胜率预览、减少动态效果动画、可选音效、自动保存、JSON 导入导出、日志与结算恢复、键盘/ARIA 与移动端布局。规则引擎为纯函数且可确定性重放，游戏数值为推演值，非统计数据 |
| 文明长卷 | 顶栏「长卷」进入：从夏商周到近现代的时间轴，历史版图与示意、关键事件、人物、诗歌与古籍；儿童简明与成人探究双层说明、22 时代共 604 位有来源人物（可搜索、按领域筛选、人物关系）、11 个典故与 13 个跨时代专题、逐句朗读与行高亮、读音提示、默认关闭的配乐、移动端布局；十类学习游戏（飞花令/诗词接龙/作者作品配对等，答案均附解释与来源，进度仅存本机）、覆盖面板公开各时代收录与争议/示意边界、事件路线与人物行旅及运河丝路示意线、事件过程逐步播放。每项内容附来源、许可与不确定性说明，不伪造精确历史边界 |
| 移动端与键盘 | 390×844 触控布局、横屏/紧凑布局、键盘操作、焦点恢复和 reduced-motion 支持；不代表完整设备或屏幕阅读器矩阵已验收 |

## 数据覆盖与解释边界

| 数据 | 当前真实范围 | 不能怎样解读 |
|---|---|---|
| 行政几何 | 333/333 地级；2,819/2,842 县级，23 个新 adcode 缺口显式保留 | DataV 是技术演示几何，不是获批标准地图；几何存在不代表县级统计已知 |
| 省级经济 | Wikipedia 二手表 2024(r) GDP（百万 CNY）与 NBS 2025 年鉴的 2024 参考年指标分别保留 | 不混用来源，不把出版年当参考年，不自动计算跨年增长或人均结论 |
| 人口与市民背景 | 2020 人口普查；31 个大陆省级单元的年龄、教育、户口登记地及全国对照 | 省级背景不冒充城市或县级观测；香港、澳门、台湾相关缺失值不是 0 |
| Natural Earth 城市 | 80 个城市点，`pop_max/pop_min` 为估计，定义和年份不一 | 不是完整城市名录或官方现时人口；NE 点与行政区连接分别展示 |
| 土地覆盖 | WorldCover 2021，21 个省级范围、64 tiles、2,284 个覆盖网格、71,950,435 个有效样本 | 不是全国覆盖；250 m 规则是面积代理采样，不是完整 10 m 土地普查 |
| 高校与港口 | 143 所双一流高校明确匹配、4 所未映射；23 个沿海港口 2024 吞吐量及全国控制值 | 高校点是城市中心示意而非校园坐标；港口坐标未审核前为 `null` |
| 铁路货运 OD | 空数据状态 | 未独立核验时不生成路线、吨位或 OD 对 |

**`null` 不是 `0`。** 缺失、未覆盖、未审核、未映射和不适用均保留为 `null` 或明确的 empty/unavailable 状态。真实 0 仍会显示为 0。六边形行政归属采用中心点近似，不能用于精确行政面积计算。完整来源、年份、单位、估计语义和限制见 [数据治理](docs/DATA_GOVERNANCE.md)、[来源说明](docs/DATA_SOURCES_FULL.md) 与 [数据契约](full/docs/DATA_CONTRACTS.md)。

## 快速开始

### 运行已生成的静态应用

只需 Python 3.11+ 和现代浏览器；运行已生成应用不需要 npm、API Key、框架、外部服务或前端构建步骤。

```bash
git clone https://github.com/WilShi/chinaciv.git
cd chinaciv/full
python3 -m pipeline serve --port 8765
```

打开 <http://127.0.0.1:8765>。不要通过 `file://` 打开，浏览器会限制 ES Modules 与 `fetch`。生产 JSON 已随源码提供，因此不重建大型来源缓存也能启动。

常用快捷键：`/` 搜索，`+` / `-` 缩放，`0` 重置，`?` 查看来源与方法，`Esc` 关闭详情或对话框。触屏支持拖动和双指缩放。

想直接上手玩：点击顶栏的 **「游戏」** 按钮，选择一个省级势力即可开始一局回合制策略对局；不进入游戏模式时，所有数据可视化功能照常使用。

### 玩家上手：前五回合怎么玩

1. **选势力、认首都。** 31 个大陆省级势力可选，开局有首都、一名开拓者和一名民兵。星标是首都，圆圈是城市，盾牌是单位。
2. **移动与探索。** 点击单位查看高亮格；桌面悬停会显示路径、地形和移动力成本，触屏第一次点选预览、第二次确认。黑雾之外是未探索区域，移动后会揭示新地格。
3. **建城与经营。** 开拓者可在距离其他城市至少 3 格的己方领地建城。城市可生产单位或建筑，粮仓加食物、市场加金币、工坊加产能、藏书阁加科技点；生产可暂停，产能不会丢失。
4. **研究与发展。** 在「科技」页选择农业等科技，在「单位」页用工人开发地格。兵力不是满血固定值，当前 HP 会影响实际战斗力。
5. **外交与战斗。** 先签贸易再结盟可共享视野；战争满 3 回合可限时停战，满足条件可永久议和。攻击前可查看双方战力和精确胜率，结束后在「日志」查看结果。
6. **保存与胜利。** 每次操作自动保存，「导出」下载 JSON，「导入」恢复。征服、科技、经济或回合结算均可获胜；失去全部城市会立即失败。

| 操作 | 桌面 | 触屏 |
|---|---|---|
| 选择下一个未行动单位 | `N` 或单位列表 | 单位列表 |
| 结束回合 | `E` 或「结束回合」 | 「结束回合」 |
| 切换城市/单位/科技/外交/日志 | 页签或 `←` / `→` | 页签 |
| 移动/攻击预览 | 悬停后点击 | 第一次点选预览，第二次确认 |
| 缩放 | `+` / `-`、双击或滚轮 | 双指缩放 |

### 文明长卷：怎样学习历史与诗歌

1. 点击顶栏 **「长卷」**，沿时间轴选择时代；顶部全局搜索可跨时代查找人物、事件、作品和地点，支持类型/时代筛选、别名、键盘选择与未收录提示。文库已收录《诗经》305 篇、《唐诗三百首》320 首、宋词 42 篇和古文史书名篇 12 篇，支持简体检索传统篇名。
2. 点击搜索结果即可进入对应详情并联动地图；也可以继续按时代浏览关键事件、人物、代表文献或考古成果。
3. 在 **「简明阅读」** 与 **「探究阅读」** 之间切换：儿童可以从人物和故事入门，成人可以继续查看制度、因果、史料和不同意见。人物页支持姓名/身份/贡献搜索和领域筛选，共收录 259 位核心人物。
4. 点击事件或人物，地图会定位相关地点；历史地图旁会说明来源、许可和“约”“示意”“名义区划”等边界。
5. 在 **「作品」** 或 **「文库」** 中阅读诗文原文与版本说明，点击 **「朗读全文」** 后逐句高亮，可暂停、继续或停止。读音提示只作用于合成语音副本，不改动原文，也不宣称古音复原。
6. 在 **「来源」** 中打开原始链接，查看史料、图片和许可。配乐默认关闭，可在底部主动开启。

### 安装开发依赖并测试

完整数据处理与浏览器开发需要 Python 开发依赖、Node.js 24 和 npm；Node Playwright 版本由 `full/package-lock.json` 锁定。

```bash
cd full
python3 -m pip install -e '.[dev]'
npm ci --include=dev
npx playwright install chromium
npm run test:js
npm run test:http
```

从仓库根目录运行 MVP 与公开文档检查：

```bash
python3 -m unittest discover -s tests -v
python3 -m unittest tests.test_public_docs -v
```

浏览器测试会启动真实 Chromium，而不是只检查模块能否导入。测试矩阵、INPUT_MISSING 语义与更多 focused 命令见 [测试文档](docs/TESTING.md)。CI 徽章读取 GitHub Actions 的实际状态，本地通过记录不冒充远程结果。

### 开发者上手：从修改一行代码到提交 PR

项目使用**原生 ES Modules + Canvas + Python 数据处理管线**，没有前端框架和打包步骤。修改 `full/web/js` 后刷新本地页面即可验证；生产 JSON 已随仓库提供，只有处理来源数据时才需要完整缓存。

#### 代码地图

```text
full/
├── web/js/
│   ├── game/               # 无 DOM 的规则引擎：世界、查询、行动、迷雾、建筑、外交、预览
│   ├── ext/game/           # 游戏 mode、地图 overlay、面板、动画与音效
│   ├── app/                # 扩展 API、URL 状态、模式管理
│   └── main.js             # 应用入口与地图输入
├── pipeline/               # 真实来源处理与确定性构建
└── tests/
    ├── game/               # 引擎、真实数据、完整战役和性能矩阵
    └── game_acceptance.mjs # 真实浏览器用户操作
```

规则层和界面层分离：

- `world.js`：真实数据初始化、省会、单位与科技定义。
- `queries.js`：产出、移动、建造、战斗和胜负查询，保持只读。
- `actions.js`：`apply(state, action)` 返回 `{ state, events, error }`，不修改输入状态。
- `visibility.js` / `buildings.js` / `cooperation.js` / `preview.js`：迷雾、建筑、合作外交和预览。
- `ext/game/index.js`：将引擎接入 dock、地图交互、键盘和存档。

#### 用几行代码验证一个规则

```js
import { newGame } from "./web/js/game/world.js";
import { apply } from "./web/js/game/actions.js";

let state = newGame(world, cities, states, { playerState: 0, seed: 42 });
const result = apply(state, { type: "endTurn" });
if (result.error) throw new Error(result.error);
state = result.state;
console.log(state.turn, state.factions[state.player].gold, result.events);
```

同一个存档、操作序列和随机种子会得到相同结果，因此规则测试不需要启动浏览器。

#### 添加一种建筑

在 `full/web/js/game/buildings.js` 注册定义即可接入现有生产与结算管线：

```js
{
  id: "irrigation", name: "灌溉渠", kind: "building",
  cost: 90, tech: "agriculture", coastal: false, unique: false,
  yields: { food: 2 },
  description: "每回合为所在城市提供 +2 食物。",
}
```

随后为该建筑补充：科技/重复建造/全图唯一性测试、实际产出测试，以及城市面板中的生产与建成验收。若是全图唯一奇观，设 `kind: "wonder"` 和 `unique: true`；引擎会处理同回合竞争。

#### 添加单位、科技或界面能力

- 单位：在 `world.js` 的 `UNIT_TYPES` 定义成本、维护、HP、移动力、地形和科技前置，并补移动、生产、战斗与生成地形测试。
- 科技：在 `TECHS` 和 `TECH_ORDER` 注册，补充前置、完成效果和确定性测试。
- 界面：通过 `app.registerMode`、`app.registerOverlay`、`app.ui.dock/addTopButton` 和 `app.on("mapclick"/"hover")` 扩展，不需要修改数据可视化模式的内部状态。

#### 改完以后怎么验证

```bash
# 规则、真实数据与长期对局
npm run test:unit:game

# 核心用户操作、迷雾、预览、存档、触屏
npm run test:browser:game

# 文明长卷：史料、逐时代内容与朗读
npm run test:browser:history

# 全部 JS 与 HTTP 回归
npm run test:js
npm run test:http

# 从仓库根目录运行公开契约
cd ..
python3 -m unittest discover -s tests -v
```

建议采用“先写一个会失败的测试 → 实现 → 跑相关测试 → 跑全套回归”的方式。PR 中说明改动范围、实际执行命令与结果；数据改动还必须给出来源、年份、单位、许可和 `null` 语义。更详细的开发环境见 [开发文档](docs/DEVELOPMENT.md)，游戏规则契约见 [GAME_DESIGN.md](docs/GAME_DESIGN.md)。

## 重建、媒体与上游源码

已有完整来源缓存时，可在 `full/` 中确定性离线重建：

```bash
python3 -m pipeline all --offline
python3 -m pipeline check
```

干净检出没有 ignored interim、大型 WorldCover TIFF 或官方来源 JPG 时，相关检查会以明确的 `INPUT_MISSING` 原因跳过；这不是完整数据验收，也不应被改写成通过。核心生产 JSON 的结构、数值、单位或语义错误仍然是失败。

完整 MP4/GIF 与冻结 USACIV 源码 ZIP 不直接存入 Git。对应 Release 可访问时，从仓库根目录恢复并核验：

```bash
python3 scripts/restore_media.py
python3 scripts/restore_upstream_source.py
```

脚本验证固定字节数、SHA-256、ZIP CRC 和冻结文件树；若资产仍需授权，可通过环境变量提供令牌，切勿把令牌写入命令行、Issue 或文档。最终展示视频已发布在 Release `chinaciv-final-showcase-v1`，可匿名下载。

**大型原始 WorldCover GeoTIFF、官方 NBS/普查来源 JPG、OCR 工具和本地构建产物不随 Git 分发。** 入库的是可运行生产 JSON、审核转录、来源元数据、清单与哈希；这些内容也不因代码采用 MIT 就自动获得 MIT 或 CC0 授权。缓存层级、环境变量、在线首次获取与离线重建见 [开发文档](docs/DEVELOPMENT.md)。

## 参与贡献

1. Fork 仓库并建立 focused feature branch。
2. 阅读 [贡献指南](CONTRIBUTING.md) 与 [行为准则](CODE_OF_CONDUCT.md)。
3. 运行与改动对应的单元、HTTP、数据和真实浏览器测试；保留实际命令和结果。
4. 提交 Pull Request，完整填写影响范围、验证证据及数据/许可边界。
5. 维护者审查通过且 CI 通过后才会合并；提交 PR 不等于自动合入。

- [报告功能缺陷](https://github.com/WilShi/chinaciv/issues/new?template=bug_report.yml)
- [提出功能建议](https://github.com/WilShi/chinaciv/issues/new?template=feature_request.yml)
- [报告数据或来源问题](https://github.com/WilShi/chinaciv/issues/new?template=data_issue.yml)
- [安全报告指引](SECURITY.md)：不要公开凭据、令牌、个人数据或未修复漏洞细节。

数据 PR 必须提供来源、参考年份、单位、许可/使用条款、输入哈希、`null` 语义和确定性重建方法。不得伪造数据、坐标、来源、测试结果或审查状态。

## 文档与历史记录

- [开发环境与项目结构](docs/DEVELOPMENT.md)
- [测试与浏览器验收](docs/TESTING.md)
- [数据治理与数据 PR 要求](docs/DATA_GOVERNANCE.md)
- [开源协作、发布检查与历史验收索引](docs/OPEN_SOURCE.md)
- [完整技术说明](full/README.md)
- [完整截图与视频画廊](docs/GALLERY.md)
- [文明长卷：史料、内容与扩展指南](docs/HISTORY.md)
- [22 时代核心人物群与人数验收](docs/HISTORY_PEOPLE.md)
- [回合制游戏模式设计](docs/GAME_DESIGN.md) · [v1 审查](docs/GAME_REVIEW.md) · [v2 全部功能交付与验证](docs/GAME_V2_REVIEW.md) · [用户视角验收记录](docs/GAME_USER_ACCEPTANCE.md)
- [公开发布决定与执行记录](docs/OPEN_SOURCE.md)
- [公开文档专项验收](full/docs/PUBLIC_DOCS_REPORT.md)

`PHASE*_REPORT.md` 是各阶段的历史快照，记录当时的范围、测试与限制，不应继续堆叠为首页“当前状态”。跨阶段当前说明以本 README 和最新报告为准；本地验收不冒充远程 CI、公开上传或公开部署。

## 后续路线

- 补齐或继续解释 23 个县级新 adcode 的真实来源缺口，不强行拼接行政区。
- 增加有明确年份和来源的全国县级人口、经济、面积等统计。
- 扩展 WorldCover 覆盖，同时保留未覆盖区域的 `null`。
- 只有在出现可独立核验的新方法时才继续铁路货运 OD。
- 持续扩大真实浏览器、设备、无障碍与确定性验收范围。
- 回合制游戏模式后续：更多场景与地图、更多单位与建筑、更丰富的 AI 个性与模组支持；已实现的迷雾、建筑、外交、预览、动画和音效见 [Game Mode v2 交付记录](docs/GAME_V2_REVIEW.md)。
- 公开生产部署前更换或核验合规标准地图，并完成适用的中国地图审核。

## 仓库结构

```text
chinaciv/
├── README.md              # 公开项目入口
├── CONTRIBUTING.md        # fork、测试与 PR 流程
├── docs/                  # 画廊、来源及公开协作文档
├── full/
│   ├── web/               # 静态应用、Canvas 与生成 JSON
│   ├── pipeline/          # 来源处理、审核与确定性构建
│   ├── tests/             # Python、JS、HTTP、Chromium 与媒体测试
│   ├── docs/              # 数据契约及历史阶段验收
│   └── data/              # 缓存、审核转录与派生数据；大型源文件不入库
├── pipeline/              # 早期根 MVP 数据管道
├── web/                   # 早期独立 MVP，保留用于回归
└── tests/                 # 根 MVP 与公开文档检查
```

## 许可、数据权利与地图合规

ChinaCiv 新增代码采用 [MIT License](LICENSE)。项目改编自 Andrej Karpathy 的 [USACIV](https://karpathy.ai/usaciv)，上游 MIT 许可与署名保留在 [full/LICENSE](full/LICENSE)；其他声明见 [NOTICE](NOTICE)。

**MIT 只覆盖适用代码，不自动再授权数据、几何、NBS/普查图片、截图、视频或其他第三方内容。** Natural Earth、NBS/中国统计出版社、ESA WorldCover/Copernicus、WRI、USGS、OurAirports、CAAC、DataV/阿里云及二手表整理者各自权利与条款仍然适用。WorldCover 等 CC BY 数据需要保留其要求的署名。

逐项证据、派生产物影响和发布前所需行动见[公开数据与媒体权利清单](full/docs/PUBLIC_DATA_RIGHTS.md)。该清单当前整体仍为 **BLOCK**，作为历史证据不改写；本地技术验收或文博对视频的确认都不会自动解除第三方权利限制。2026-12-06 所有者已记录[公开发布决定](docs/OWNER_PUBLICATION_CLEARANCE.md)：源码仓库按原样公开，第三方权利风险由所有者承担并在此披露；展示视频已发布于 Release `chinaciv-final-showcase-v1`。

**公开源码与公开地图部署是两个决定。** DataV 几何仅用于技术演示，不是获批标准地图。公开生产部署仍需使用适用的合规标准地图、完成适用的中国地图审核，并逐项满足数据与媒体条款。本项目不代表任何游戏发行商、数据发布机构或政府机关的隶属、认可或背书。

---

**ChinaCiv 的核心原则：能验证的才展示，缺失的保持未知，阶段完成不等于整个项目完成。**
