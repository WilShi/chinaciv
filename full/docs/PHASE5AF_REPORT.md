# Phase 5AF — 现有功能深链与浏览器历史

基线：`f3b59f59d6913c3207b35e519ec734033af95e78`。本阶段只处理 `docs/PARITY_CHECKLIST.md` §9 的现有可见/可操作功能深链与历史范围；没有新增统计数据、游戏系统、公开 origin、social card、Release 或部署，没有修改任何生产 JSON。

## 真实基线审计与 RED

修改生产代码前，在 Chromium **149.0.7827.55** 中通过真实 picker/category、Advisor tab、资源 chips 和 MW range 操作复现，证据保存在未跟踪的 `full/out/progress/phase5af/baseline-red.json`：

- Relief 的“山地”category band 操作后实际为 `[0.5, 0.8333333333333333]`，但 URL 只有 `#lens=relief`；reload 后 `band=null`、category 选中态丢失且主画布改变。
- Energy 的 wind-only、最低 1000 MW 操作后，`resourceFilter={types:{wind},minValue:1000}`，但 URL 只有 `advisor=energy`；reload 后恢复为全部 7 类、0 MW、`resourceFilter=null`，主画布改变。
- 纯函数审计还确认 `at=1,,2` 被 `Number("")` 错当成 0；这与“三个有限数”契约不符。
- 修复后同一探针确认 band/filter 状态恢复，又真实观察到 Advisor 的 dock 自动布局和全国框选覆盖显式 `at`；URL 驱动退出 Advisor 也可能恢复旧相机。两者按 Phase 5Z 已有的 explicit-camera 规则做最小修复，而非重写相机。

原有 `createHashState`、City View 异步安装/section 生命周期、`layers=none`、late key、350 ms debounce 和 push/replace 架构保留。基线没有 console/page error。

## 实际修改

- `web/js/app/urlstate.js`：新增共享的严格 camera 解析以及 lens band parse/format；拒绝空分量、NaN/Infinity camera 和反向/畸形 band，保留有限小数及 band 的开放端点。
- `web/js/ext/cityView/state.js`：复用同一 camera 校验，避免 core 与 City View 对显式相机判断不一致。
- `web/js/main.js`：把当前 lens band 注册为既有 extension-key 机制中的 `band=<low>,<high>`；band 改变走既有 350 ms URL 调度，URL 应用同时恢复 legend/category UI、dim 数据和画布。
- `web/js/ext/advisors/views/energy.js`：Energy 的现有类型/MW 控件注册为 `filter=<types>[@MW]`；支持 `*`、`none`、组合和 0–3000 的 100 MW 步长，拒绝未知类型和畸形阈值。卸载 Advisor 时注销 handler，不在 URL apply 中回写循环。
- `web/js/ext/advisors/index.js`：URL 进入 Advisor 时跳过自动全国框选，并在 dock 布局后恢复显式相机；URL 退出时不再用 pre-Advisor 相机覆盖 `at`/home。真实 UI 打开 Advisor 的原有全国框选和相机恢复保持。
- `tests/phase5af_urlstate.test.mjs`：10 项 focused 纯函数/假时钟/真实 history-stack 测试。
- `tests/phase5af_acceptance.mjs`：真实生产 JSON + Chromium 的独立验收；链接通过现有 Share 复制，不在生产中添加测试入口。
- `tests/phase5af_media_audit.mjs`：独立 Chromium 进程重新 decode 四张最终 JPEG，并核对哈希、最终帧和不可互换内容。
- `package.json` 与根 CI：注册 `test:browser:phase5af`，focused 测试并入 `test:js`，所有 JS/MJS 自动进入 `check:js`。

## 单元与状态契约

`phase5af_urlstate.test.mjs` **10/10 PASS**，完整 `npm run test:js` 为 **95/95 PASS**。覆盖：

- core + extension round-trip、未知 ID、保留 key、重复参数/重复注册、未知 key 写出行为、late register/unregister。
- 南京 `ne-1159151385`/`320100`、宁波 `ne-1159149925`/`330200` 与台湾 `710000` 不混用。
- `layers=none` 与组合、band/category 开放端点、Energy 类型/MW filter 和未知类型。
- 严格有限 `at` 以及跨两个 home-fit scale 的相对 zoom 语义。
- 350 ms 前不写、到期一次写、flush；lens/selection/mode/extension push，camera-only replace。
- Back/Forward 的 core→extension 应用顺序及配对 popstate/hashchange 只应用一次。

## 真实 Chromium 验收

`phase5af_acceptance.mjs` **107/107 PASS**，零意外 console/page error、零必需请求失败、零 unhandled rejection：

- 从实际 Share UI 复制完整当前 URL，并在新页面打开 Terrain、GDP、江苏 `320000`、南京、Relief category band、Energy wind-only ≥1000 MW、roads+rail、`layers=none`、City View `section=landcover`。
- 所有 10 个可见 Advisor（energy、economy、people、prosperity、knowledge、land、military、commerce、culture、explorer）逐个由真实 tab 产生链接并在新页面恢复自己的 UI、URL、数据范围和相机。
- Back/Forward 依次还原 lens、quick city、City View、显式 section、Advisor council/Energy 和 layer 状态；若真实逐次 layer 点击超过 debounce，中间 layer entries 也逐步 replay。相机拖动/滚轮不增加 history length。
- 延迟 Energy 模块后切换到 Economy，旧响应不能覆盖新导航或复活旧 filter。
- 在真实 Ningbo selection flight 的 select 事件中用 Share 同一 `hash.flush()` 路径写入目标，并在下一动画帧前 queue 真实 reload；最终相机与 flight destination 一致。settled 后再次 reload 也一致，没有用长 sleep 掩盖竞态。
- 桌面和 390×844 touch 都验证相对 `at`；手机实际触摸进入 City View/section，Back 两次、Forward 两次恢复最终 Landcover，无横向溢出；手机 Map menu 的 7 个 all-off ARIA 状态可读。
- 主画布断言包括 Terrain→GDP 像素变化、band dim 数据、layer 组合/all-off 不同像素、City View/Advisor 非空稳定最终帧；不是只检查 DOM 或 `window.__app`。

## 完整回归

最终日志和报告均隔离在未跟踪的 `full/out/progress/phase5af/`；旧阶段输出写到各自既有 `out/progress/` 目录，未提交。

| 检查 | 结果 |
| --- | --- |
| `npm run test:js` | **95/95 PASS**，MP4 组件测试同时通过 |
| `npm run check:js` | **175/175 PASS** |
| `npm run test:http` | **111/111 HTTP 200**，非空且有效 |
| 根 `python3 -m pipeline check` | **PASS** |
| `full/` 生产 `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| 根 MVP `python3 -m unittest discover -s tests -v` | **15/15 PASS** |
| `npm run test:browser:phase5af` | **107/107 Chromium + 4/4 独立媒体审计** |
| Phase 5Z | **62/62 Chromium + 4/4 媒体** |
| Phase 5AA | **55/55 Chromium + 4/4 媒体** |
| Phase 5AD | **66/66 Chromium + 7/7 媒体** |
| Phase 5AE | **98/98 Chromium + 4/4 媒体** |
| 共享 Phase 5AC | **250/250 Chromium + 4/4 媒体** |

五个指定旧阶段合计 **531/531 Chromium assertions**。search 选择实现未改，因此未额外运行 Phase 5AB；共享 5AC 已覆盖其集成的真实 search 路径。所有上述浏览器命令均以零意外错误通过。

## 四张 quality=90 JPEG

四图均在全部 **107** 项浏览器断言通过后写入 `full/out/progress/phase5af/`。独立媒体审计 **4/4 PASS**：JPEG decode、尺寸、非空/非均匀、SHA-256、最终 UI/map frame、内容语义和四图不可互换全部通过。

| 文件 | 尺寸 | SHA-256 |
| --- | --- | --- |
| `phase5af-desktop-lens-selection.jpg` | 1440×900 | `ee1e32ac61c81b0381a4ad3d8bcdf3adf9fe5b715f946eb4d6978a525319ccd2` |
| `phase5af-desktop-advisor-layers.jpg` | 1440×900 | `ba31e2601729305985ee1ecf9e2ac631997b1c11895b62fd12ece1817d81b160` |
| `phase5af-desktop-cityview-section.jpg` | 1440×900 | `ff80e9bec967cf456ee8988e8be9ef6cbc15e8441ffef61f193e4812a9b176da` |
| `phase5af-mobile-history.jpg` | 390×844 | `a9b4a8a5bc02fca34557c5fdc356b98f7e99e06573551e36e3736cfdd14afaf2` |

详细读回证据见 `phase5af-media-audit.json`。JPEG、日志和 `full/out/` 均不提交。

## 保护项与仍然开放的范围

- `docs/DATA_SOURCES_FULL.md` 的既有未提交修改逐字保留且未暂存；SHA-256 始终为 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`。
- 17 个 `full/web/data/*.json` 对冻结清单逐项一致；未改 raw/cache/reference、生产几何、台湾/南京/宁波 ID、南海、null/zero 或 Release 资产。
- 本阶段只勾选现有可见功能的深链/历史契约。完整 Almanac、任意第三方扩展 API、非 Chromium、完整移动/无障碍、全国 WorldCover、公开地图合规、付费/权利不清数据和 reference 对照仍是独立开放项；没有因此冒称完成。
- 没有 push、公开部署、历史重写、submodule 转换或新 Release。
