# Phase 5AO — City View 同网格真实资源与双向定位

## 范围与实现

基线为 `77cbeb46cd43845d9255b7d6ddf388a76c3b5b13`，工作分支为 `parallel/phase5ao`。全部改动限制在 City View 专用实现、CSS、`phase5ao_*` 测试和本报告；未修改生产 JSON、几何、数值、共享 package/CI/README、主工作区或 Release。

- `cityResources.js` 以城市有效 footprint 与自身锚点 cell 的并集做精确 membership；不采用最近点、province 或 `cbsa` 伪造归属。保留原始 item、id/type/name/source/value/unit/detail/province/cell 和生产 items 原始 index。
- 资源按真实 category（energy、mineral、agri、其他）及 value 降序排列；null 在同 category 内最后，原始 index 提供稳定 tie-break，真实 0 不与 null 混淆。
- 中国模型从上述 helper 构造 `sites` / `siteCells`，现有地图标签、resource highlight 原始索引、相机飞行和 pinned-cell 聚焦机制继续复用；非中国模型仍走原有 `cbsa` 路径。
- Resources 显示 25 km 网格相交边界、逐条生产字段、null 语义及来源。WRI 只按相同 type + MW 给 mapped-subset 小计；MRDS null 不合计，且不称运营矿山或矿山产量。
- 原生 button 支持键盘、鼠标和触控。条目飞行/高亮到真实地图；City View 内真实地图资源命中会按原始对象/id 找回对应条目、进入 Resources、滚动、选中并聚焦。非当前城市资源继续落入原城市/外部点击路径。
- 无精确相交记录与资源数据不可用分别呈现。为空 City View Resources 保留专用最小高度，避免短空态在 dock 底部被现有 scroll spy 改写为 Compare。

生产事实经 helper 复核：61 个城市至少一条同网格记录；南京 `cell=8635` 为 6 条，顺序原始索引 `[1194,1589,1613,387,598,659]`；上海 `cell=8885` 为 2 条。深圳 `ne-1159151215` / `cell=12164` 用作真实无相交记录城市。

## 真实 before / after

所有浏览器验证使用本机未修改 Chromium `149.0.7827.55`、真实本地 HTTP 和生产 JSON。`resources.json` SHA-256 为 `70991fdb7a6ee03b025a0b7e9c77b78d788d9a26bb3a996b3c93878408f4880f`，`cities.json` 为 `0d262dd9dd5bbcc5be0a977ade072c04d9a25079205e695a9fc522981c79c164`；HTTP 响应逐字节等于文件。

Before（应用代码尚未修改）为 6/6 观察断言通过：南京 Resources 是旧空说明，`model.sites=0`、资源按钮为 0；真实地图帧稳定。请求 `section=resources&at=4094,2633,2` 后，旧短空态稳定时实际落到 `section=compare`；核心相机边界把 scale 钳制为 `0.7955692307692308`，x/y 保持 4094/2633。报告保留该实际行为，没有把它写成 Resources 仍激活或 scale=2。地图 SHA-256：`72533c94775a0529b2db4f46e3a66a4fb3dc0cb221f1aad8c4be9b8fc7ec9ce1`。

After 为 27/27 断言通过：南京 6 条真实记录、精确 cell、原始索引、排序、字段、WRI 分组小计、MRDS null、高亮集合均与生产一致；桌面键盘 focus 和 Enter、真实资源图标鼠标点击、Back/Forward、旧 Land cover、深圳空态、数据不可用、teardown、390×844 南京触控及深圳空态全部通过。正常场景无 console/page error 或失败请求。

真实地图 PNG SHA-256 变化（不是只检查 DOM）：

- 桌面键盘 focus：`92fb293f…6303` → `76476870…46a6`，相机不变。
- 桌面 Enter 飞行：`76476870…46a6` → `c39d6b4f…e96`，相机和地图均变化。
- 移动真实 tap：`5e089a82…0796` → `037b8fd9…f9`。移动端已在核心最大 scale，实际飞行为边界内 y 变化，未伪称 scale 继续增大。

不可用分支只用明确标记的内存 fixture `app.data.resources=null`；未 route/改写生产响应或文件。生产中的空态则来自真实深圳精确交集。

## 命令与结果

统一输出通过 `CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5ao/out` 传递；日志位于其上一 phase 目录。

- `node tests/phase5ao_before.mjs`：before 6/6，通过；`phase5ao-before-report.json`。
- `node --test tests/phase5ao_city_resources.test.mjs`：focused 6/6，通过。
- `node tests/phase5ao_acceptance.mjs`：27/27，通过；仅全部断言成功后写出两张 quality=90 JPEG。
- `node tests/phase5ao_media_audit.mjs`：独立 Chromium 进程 decode / 非空 / 尺寸 / hash / 双捕获证据审计 2/2，通过；两图 JPEG、解码像素、地图帧及 UI state 均各自不同。
- `node --test tests/phase5aa_cityview_sections.test.mjs tests/phase5z_cityview_state.test.mjs`：25/25，通过。
- 最终合并运行 `node --test tests/phase5ao_city_resources.test.mjs tests/phase5aa_cityview_sections.test.mjs tests/phase5z_cityview_state.test.mjs`：31/31，通过。
- `node tests/phase5ah_recovery_rotation.mjs`：一个有针对性的现有 City View Chromium recovery/rotation 套件，11/11，通过；不生成 JPEG。
- 对 `china.js`、`index.js`、`mapLayer.js`、`model.js`、`cityResources.js` 及四个 `phase5ao_*.mjs` 测试执行 `node --check`：全部通过。
- `git diff --check` 和 `git diff --exit-code 77cbeb46cd43845d9255b7d6ddf388a76c3b5b13 -- full/web/data`：通过。

未运行完整 `test:js`、全部历史 Chromium 或重型 Python 构建；未下载浏览器/WorldCover、安装依赖、push 或 deploy。Phase 5AA 历史 Chromium 含旧 Resources 空说明断言，因此本阶段使用其指定纯测试及无图片的 5AH recovery/rotation 做针对性回归，不宣称旧浏览器套件全量通过。

## JPEG 证据

- `out/phase5ao-desktop-nanjing-resources.jpg`：1440×900，362448 bytes，quality=90，SHA-256 `8a584cb4374e09abc754c638a7d1a63e27bf48a6826c3ec5f88dbe819c5cff81`。
- `out/phase5ao-mobile-390-resource-map.jpg`：390×844，109188 bytes，quality=90，SHA-256 `68e79e68354007cc6ff7c79f441e61281ba4f892f092ba2d71a7ba7b9ac50633`。

机器可读证据为 `out/phase5ao-browser-report.json`、`out/phase5ao-media-audit.json` 和 `out/phase5ao-before-report.json`。
