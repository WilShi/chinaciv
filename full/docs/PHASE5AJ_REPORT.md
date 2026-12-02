# Phase 5AJ — Almanac deep links / history / entry points / generated metadata

日期：2026-12-02。接受的基线为 Phase 5AI `b1a85a2e430afd084814317397ea8fceaa5cfe3a`。本阶段只接入现有主应用 Almanac 九页的 URL/history、真实入口、键盘/焦点/移动滚动和生成元数据核验；没有新增数据页面、统计值或生产 JSON。

## 真实 before 与最小修复

在本地 HTTP、生产 JSON、Chromium `149.0.7827.55` 中，先以真实点击、键盘、Reload、Back/Forward 和 390×844 touch 建立基线。`phase5aj-baseline-browser-report.json` 保存九页名称/顺序、七个真实入口、URL/history、焦点、滚动、console/page/request 结果。

真实复现四项缺陷：

- 打开、切页、关闭只改变 DOM，不产生 Almanac URL key 或 history entry。
- `#page=sources` 不恢复 Sources；未处理的 key 还可能随既有 URL write 消失。
- Almanac 打开时 Back 只改变被覆盖的地图，对话框没有可恢复的 URL 表达。
- 焦点被移到 dialog 外后，原 modal-local Tab handler 无法把焦点拉回。

最小修复：

- `pediaCore.js` 定义显式九页 registry、稳定 ASCII slug、中文显示名和全部既有英文 aliases，并提供 parse/format/hash normalization 与真实 source-file view model。
- `pedia.js` 通过现有 `hash.register("page")` 接入，不增加全局 router 或竞争的 hash listener。用户 open/show/close 复用现有 coalesced push；URL apply 与 alias/invalid cleanup 不同步写新 history。unknown/malformed/duplicate `page` 不打开候选页，只移除该 key。
- 保留现有 nav `data-page` 兼容属性并增加 `data-slug`、唯一 `aria-current=page`。打开或切页只替换 `#pedia-body`，主动显示当前 nav；关闭恢复仍存在的 invoking control，深链没有该控件时回到可见 `#btn-pedia`。
- visible-topmost Tab trap 处理焦点已在 dialog 外的情况；Help 位于上层时 Almanac 不截获其焦点。既有 Phase 5AE Escape 顺序不变。
- City View footer 打开 Yields 前恢复 URL 中仍显式声明的 section，避免为到达 footer 的滚动把 `section=economy` 改写成 `compare`。普通无显式 section 的 City View 行为不改。

## Canonical registry 与真实入口

| 中文页面 | Slug | 保留英文 alias |
|---|---|---|
| 关于本图 | `about` | `About this map` |
| 核心指标 | `yields` | `Yields` |
| 省级区域 | `states` | `States` |
| 地形与网格 | `terrain` | `Terrain` |
| 数据透镜 | `lenses` | `Lenses` |
| 资源与设施 | `resources` | — |
| 物理事件 | `events` | — |
| 高级模块 | `modules` | — |
| 来源 | `sources` | `Sources` |

逐一验证 `#btn-pedia` → About、`#notice-sources` → Sources、province/city quick-panel `[data-pedia]` → Yields、admin quick-panel `[data-sources]` → Sources、City View footer → Yields、Energy Advisor `[data-pedia="Sources"]` → Sources。每次打开增加一个 entry，关闭再增加一个 entry；已有 city/state/mode/Advisor/lens/band/layer/filter/section/at 保持，关闭后焦点回到真实入口。

九页 canonical direct load 和 Reload 均恢复页面、可见焦点与 Taiwan `710000`。Nanjing `ne-1159151385`/`320100` 的 City View Yields 深链与 Ningbo `ne-1159149925`/`330200` Sources 深链分别保持独立身份。20 次 Back/Forward 均恰好一步；连续 open/show/close 与 paired popstate/hashchange 不重复 apply。

## 动态数据与链接

没有建立第二份数值目录。测试直接读取真实 `nation.json`、`lenses.json`、`resources.json`、`sources.json`：

- Sources 的 22 个 title 与每个实际 file 的可见 file/request URL/final URL/bytes/SHA-256/retrieved/content-type/provenance/reused-cache 语义逐项对应；初始缓存的 retrieved null 可见为 `null / 未记录`。
- Lenses 的 20 个 name/description/note、全部真实 yield definitions 与 resource types 均由当前 JSON 核对。
- 所有 Almanac anchors 都有非空真实 URL、`target=_blank` 和 `rel=noopener`，并与 sources.json 对应。代表 product/request/final URL 通过真实点击在本地 capture listener 中拦截；没有请求外网或宣称远端可用。
- `web/chinaciv-source.zip` 缺失，记录为独立阻塞；没有伪称 source archive 下载成功，也未扩展成 source-package 阶段。

## 自动验收

从 `full/` 运行：

```bash
npm run test:unit:phase5aj
CHINACIV_OUT="$PWD/out" npm run test:browser:phase5aj
npm run test:js
npm run check:js
npm run test:http
python3 -m pipeline check
cd .. && python3 -m pipeline check && python3 -m unittest discover -s tests -v
```

结果：

- focused unit：**7/7**；完整 JS：**113/113**，MP4 component exit 0。
- Phase 5AJ Chromium：**115/115**，零意外 console/page error、零失败 required request。
- 独立 media audit：**4/4**，在另一 Chromium 过程 decode。
- 语法：**190/190**；HTTP：**113/113**。
- 根 pipeline：PASS；full pipeline：**16 pass / 0 warn / 0 skip / 0 fail**；根 MVP：**15/15**。
- 独立回归：Phase 5AE **98/98 + 4/4 media**、5AF **107/107 + 4/4**、5AB **53/53 + 4/4**、5AD **66/66 + 7/7**、共享 5AC **250/250 + 4/4**，以及 City View 5Z **62/62 + 4/4**、5AA **55/55 + 4/4**；合计 **691/691 Chromium、31/31 media**。

报告、before/final/history/entry-point 日志均在 `full/out/progress/phase5aj/`；回归输出隔离在其 `regressions*` 子目录，不提交。

## 四张 gated quality=90 JPEG

全部 115 项浏览器断言通过后才写入；另一 Chromium 过程复核 bytes/SHA-256、物理尺寸、非空/非均匀像素、可见具体文字、final-state/final-frame/UI 对应与四图不可互换。

| 文件（位于 `full/out/progress/phase5aj/`） | 物理尺寸 | Bytes | SHA-256 |
|---|---:|---:|---|
| `phase5aj-desktop-sources.jpg` | 1440×900 | 241,818 | `847db807050b17db47385c953fafea2ea6c4785ee1f15ae8b07d5c38d1502f73` |
| `phase5aj-desktop-lenses.jpg` | 1440×900 | 175,655 | `1ebb8cd058a3df67c33607e8fcd7f72f15fe9b08952acb32add6352570351aaa` |
| `phase5aj-mobile-resources.jpg` | 390×844 | 112,888 | `6e28f831bb3427dc661395046339857013c712198762fb1f547ab592752cb05f` |
| `phase5aj-cityview-yields-history.jpg` | 1440×900 | 174,748 | `12cc85a5b35271ef58f77922754b25c014665f04768eb77d9d30b69a4220faa7` |

## 保护项与未签收范围

- 17 个生产 JSON 与 `phase5aj-production-json-before.sha256` 逐字节一致。台湾、南京、宁波、南海 `100000_JD`、已有 null/zero 与来源语义未改。
- 根 `docs/DATA_SOURCES_FULL.md` 的原未提交修改保持原样且不 stage，SHA-256 固定为 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`。
- 没有修改 raw/cache/reference、Release 资产、地图几何或公开合规状态；没有 push、部署、Release 或外部消息。
- 本项仅为 **PARTIAL / bounded VERIFIED**。完整 Almanac 数据丰富页面、source package、完整全国数据、公开地图合规、reference、非 Chromium、真实屏幕阅读器和完整跨浏览器/设备矩阵仍未完成。
