# ChinaCiv Phase 6B 性能与移动端工程审查报告

日期：2026-11-30（UTC）

分支：`full-version`

基线 HEAD：`a2e631d9079bc11a547c9aff740df03af02eb44a`

范围仅为审查项 **4 / 5 / 7 / 8 / 11**。本阶段不重做 Phase 1–6A 或 Phase 5T 绘制修复，不启动 Phase 6C/P2，不修改生产 JSON、根 `data/raw/`、`reference/` 或既有 900 帧预告片，不 push、不公开部署、不直接联系用户。

实际实现 commit/tree 和最终干净克隆结果记录在提交后生成的 `outputs/chinaciv/final-frame-recovery/progress/phase6b/phase6b-delivery.json`；其 SHA-256 sidecar 为 `phase6b-delivery.json.sha256`。`075fd88` 的原始失败证据保留在旧输出目录。根 `docs/DATA_SOURCES_FULL.md` 的既有无关修改保留在工作树，未 stage、未 reset，也不属于本阶段提交。

## TDD / systematic-debugging 证据

新增测试先固定旧实现的网络、HTTP、真实移动像素、首帧渐隐和标签边界，再改代码：

- 初始 HTTP RED：`full/tests/test_phase6b_http.py` 在旧实现上 **9 项全部 ERROR**，因为不存在 gzip/ETag handler；日志为 `red/http-red.log`。
- 初始浏览器 RED 与 `a2e631d` 临时归档复验：旧实现存在两份大文件的 EAGER/扩展首屏请求、无 gzip、真实地形像素约 39%、标签越界/城市牌碰撞，且没有固定视口 cue。归档复验日志/报告为 `red/baseline-current-test.log` 与 `red/baseline-current-test.json`。早期归档因 overlay 磁盘耗尽和子目录结构产生的设置错误均不计入产品 RED；最终证据来自完整基线副本。
- 旧首屏 `/data/` 响应头合计 **33,912,230 bytes identity**；当前为 **802,201 bytes gzip**，下降约 **97.63%**。两份大文件不再属于首屏。
- 移动高度从真实像素 **331.325 / 844 = 39.26%** 提升到 **601.512 / 844 = 71.27%**。不是 CSS 假放大：相机 scale 从 `0.08389195` 变为 `0.17035815`，投影和 Canvas 像素同时测量。
- 旧内蒙古全名旋转矩形与北京、青岛城市牌实际相交；当前短名/换位后的城市牌碰撞数为 **0**。台湾完整“台湾省”未消失。

所有最终 GREEN 数据来自 `phase6b-browser-report.json`、`phase6b-http-wire-report.json` 和同目录日志。

## 审查 4 — 首屏懒加载：PASS

### 实现

- `web/js/main.js` 的 `EAGER_DATA` 只保留 `infrastructure / military / wonders / trade`，并修正原先“Small map-layer files”同时涵盖 23 MB 行政文件的不实注释。
- 移除 `ext/layers/adminAreas.js` 安装时的另一处 `admin_areas` 首屏主动请求；仅删除首屏请求并不会造成功能空白。
- Explorer 通过共享 `app.loadData("admin_areas")` 加载；Land 同时按需加载 `land_cover` 与 `admin_areas`；相关 City View 沿用既有 `loadData`；第一次搜索会加载行政几何，并在响应前暂缓 Enter 选择，避免“南京市”被同名城市抢先选择。
- `app.dataStatus` 记录 `loading / ready / unavailable`。Explorer、Land 和搜索均有可见加载/失败状态；预期 503 的隔离 Chromium 测试通过。重复打开共享同一 Promise，不重复传输。
- 南京 `ne-1159151385 / 320100`、宁波 `ne-1159149925 / 330200` 及真实几何路径保留；Explorer 仍为 333 地级 + 2,819 县级 + 23 个真实缺口。

### 默认首屏真实 `/data/` 传输

压缩字节取响应 `Content-Length`，未压缩字节由 Chromium `PerformanceResourceTiming.decodedBodySize` 对账；请求 URL 和完整响应头保存在浏览器 JSON 报告。

| 请求路径 | gzip bytes | 解码 bytes |
|---|---:|---:|
| `/data/nation.json` | 3,074 | 6,036 |
| `/data/cities.json` | 15,615 | 151,135 |
| `/data/states.json` | 18,457 | 126,667 |
| `/data/sources.json` | 72,322 | 463,713 |
| `/data/lenses.json` | 75,151 | 1,872,648 |
| `/data/resources.json` | 120,867 | 1,611,740 |
| `/data/world.json` | 310,887 | 2,017,302 |
| `/data/infrastructure.json` | 79,795 | 632,927 |
| `/data/military.json` | 2,214 | 5,690 |
| `/data/wonders.json` | 9,719 | 130,045 |
| `/data/trade.json` | 214 | 228 |
| `/data/disasters.json` | 93,886 | 758,570 |
| **首屏合计** | **802,201** | **7,776,701** |

**802,201 bytes = 0.802 MB（0.765 MiB），严格小于 8 MB。** 首屏没有 `/data/admin_areas.json` 或 `/data/land_cover.json` 请求。

| 后续真实功能请求 | gzip bytes | Resource Timing 解码 bytes | 请求次数 |
|---|---:|---:|---:|
| `/data/admin_areas.json` | 6,027,326 | 23,109,969 | 1（打开 Explorer 后） |
| `/data/land_cover.json` | 486,468 | 3,025,560 | 1（打开 Land 后） |

`encodedBodySize` 与 `Content-Length` 完全一致；南京 City View 土地覆盖、Nanjing/Ningbo 树木覆盖值及 17 省真实范围均通过。

## 审查 5 — gzip / ETag / Cache-Control：PASS

`pipeline/http_server.py` 仅使用 Python 标准库，`pipeline serve` 和 HTTP105 均使用同一个 `ChinaCivHTTPRequestHandler`。

- `.json/.js/.css` 在 `Accept-Encoding` 允许时使用真实 gzip；显式 `gzip;q=0`、identity 或无该请求头不压缩。
- 以当前文件内容的 SHA-256 生成强 ETag。identity 与 gzip 是不同表示，分别为 `"<sha256>"` 与 `"<sha256>-gzip"`；不是弱 `W/` validator。
- `Cache-Control: public, max-age=0, must-revalidate`，JSON/JS/CSS 同时发送 `Vary: Accept-Encoding`。
- If-None-Match 不匹配为 200；匹配标签、逗号列表和 `*` 为 bodyless 304。HEAD 与 GET 的表示、ETag、Content-Encoding 和 Content-Length 一致，HEAD 本身无响应体。
- 同长度内容修改也会改变 ETag，旧 validator 得到 200 与新内容，不依赖 mtime 猜缓存。
- JSON/JS/CSS 的 UTF-8 中文经解压后逐字节一致；Content-Type 含正确 MIME 和 `charset=utf-8`。JPEG、MP4 与实际 `og-image.png` 不错误 gzip、不截断，Content-Length 等于真实二进制长度。
- 真实传输由 `http.client`、urllib 和 `curl --raw` 共同验证；头、状态、压缩前后大小保存于 `phase6b-http-wire-report.json`。

实际样例：CSS GET gzip 为 70 bytes，匹配 HEAD 的 `Content-Length: 70` 且 body=0；匹配 GET/HEAD 均为 304、body=0。生产行政文件的 gzip ETag 为 `a0d25d3e2f7ca8f4b2aa76042e63b81651ec9f3733acc678a156e0d7a48cc954-gzip`，土地覆盖为 `2f253bd30dbdb436d95ed270a97bd1c3acee09122773199fbad609f1ed662381-gzip`。

独立 HTTP **9/9 PASS**；原有静态 **105/105 HTTP 200** 保持。Phase 6A 的 `python -S -m pipeline serve` 无 pandas/lxml/Playwright HTTP 200 和安全关闭保持通过。

## 审查 7 — 390×844 有效地图 ≥70%：PASS

首页不再只按横向 fit 后乘 1.3；`homeView()` 对竖屏使用真实垂直 cover，几何目标为屏高 82%，再以正常相机中心/缩放绘制，保留用户平移、缩放、home 和 URL 相对缩放语义。

最终真实测量方法：读取可见 Canvas `getImageData`，在每个有 owner 的网格中心与当前 terrain RGB 比较（欧氏距离 <55），只统计未被顶栏/底部控件遮挡的 `y=40..H-56` 区域，并同时计算投影陆地高度。

- 匹配网格中心：**2,699**。
- 实际像素 y 范围：`155.269..755.781`。
- 有效像素高度：**601.512 px / 844 = 71.269%**。
- 投影陆地高度：**683.562 px / 844 = 80.991%**。
- 横向 document overflow：无；顶栏、底部透镜和 minimap 控件均在视口内。
- 台湾 24 格 `cover=null`、默认绿色高程回退、南海主图/插图和 290 点边界源数组不变。

必要南向平移/缩放使用真实源点 `(3411.74,4973.4)`：scale `0.170358 → 0.55`，窄视口内有 **114** 个源边界点；插图按既有规则让位为 `data-inset="main"`，不是消失或错误裁切。

## 审查 8 — 顶栏横向滚动可发现性：PASS

固定、非交互的左右渐隐节点位于顶栏 scroller 外部，由既有 overflow watcher 同步更新。首次 update 立即执行，不等待用户 scroll 或后续 rAF；渐隐不增加 scrollWidth。

390 px 首帧证据：

- `scrollLeft=0`，实际内容 overflow 存在；
- 右侧 cue `position:fixed`，矩形 `left=356, right=390, width=34, height=40`，`opacity=1`、`visibility=visible`；
- 在不改变 flex 布局的前提下仅隐藏 cue 做像素 A/B：右缘 34 px 内 **960 个像素**发生可见变化，RGB 通道差合计 **49,794**；固定渐隐另有非交互 `›` continuation 提示。

这同时有真实截图、computed style 和像素断言，不是 DOM 中不可见样式。

## 审查 11 — 手机省份标签边界：PASS

仅在窄屏使用既有渲染器内的边界管理与碰撞候选：

- `新疆维吾尔自治区 → 新疆`、`黑龙江省 → 黑龙江`、`内蒙古自治区 → 内蒙古`；生产名称字段不改。
- 标签先使用实际 Canvas 字体和 letterSpacing `measureText`，再限制在视口安全框；南海插图是实际碰撞区域。
- 内蒙古短名水平化并向西北换位，避开城市牌。台湾仍使用完整“台湾省”和既有 required/source-hint 逻辑，只在窄屏做安全边界限制。

最终实际文本框（`x0,y0,x1,y1`，CSS px）：

| 标签 | 实际边界 | 结果 |
|---|---|---|
| 新疆 | `11.089,293.447 .. 73.289,325.143` | 左侧完整 |
| 黑龙江 | `320.000,266.954 .. 373.000,288.674` | 最终主画布标签板，collision=0 |
| 内蒙古 | `225.230,252.806 .. 321.630,284.502` | 城市牌碰撞 0 |
| 台湾省 | `323.000,743.321 .. 373.000,763.881` | 最终主画布完整标签板，collision=0 |

移动端共观测到 **26 种省份标签**；桌面 Phase 5T 的既有 27 省 + 台湾和 source `label_hint` 断言全部继续通过。

## 最终主画布视觉复核补充

首轮独立视觉/OCR 复核发现：仅验证离屏 `fillText` 会漏掉最终合成遮挡。黑龙江标签框与南海插图区域冲突，台湾标签又与城市标签密集区冲突；该轮图片未交付，也未计为完成。

最终修复仅在竖屏手机将“黑龙江”和“台湾省”放入最终主画布的高对比标签板，使用既有 `label_hint` 作为真实锚点，并避开南海插图、城市区域和彼此；桌面绘制保持原路径。生产名称、地图几何和统计 null 均未修改。右侧渐隐另加非交互 `›` 提示，保留既有固定渐隐和真实像素 A/B 检查。

最终 Chromium 为 **31/31**：探针先清空历史并递增 epoch，再强制完整重绘、等待最终 map blit；只接受本次 epoch 的最终缓存或 final-composite 记录。新疆/内蒙古在最终缓存，黑龙江/台湾省在最终主画布，四者 Canvas raster 匹配率均 ≥0.60，JPEG raster 匹配率均 ≥0.50。旧 hash `9ccf…` 配对审计失败（黑龙江 index=3、最新=116，且无 finalFrame/raster 证明），新 hash `5aae…` 配对通过；证据为 `monitor-075fd88/old-final-frame-audit.json` 与新输出 `final-frame-audit.json`。新增最终合成标签板检查。最终本地 OCR 直接识别到“黑龙江”（x319–375/y266–289，置信度约 0.9993）和“台湾省”（x323–375/y743–763，置信度约 0.9993）；证据为 `phase6b-mobile-final-ocr.json`。新增 JS 回归 `phase6b_visual.test.mjs` 已纳入 `npm run test:js` 和 CI。`phase6b_frame_evidence_audit.mjs` 另在 CI 中拒绝历史文本冒充最终帧，并交叉核对报告、JPEG 哈希和最终标签栅格。

## 真实 JPEG 交付

三张图均为 Chromium 直接 screenshot、`quality=90`，在 **31/31** 断言全部通过后才保存；随后完成浏览器解码、磁盘 SHA-256 和最终帧 raster 审计。恢复版独立位于 `outputs/chinaciv/final-frame-recovery/progress/phase6b/`，不覆盖旧失败证据。

| 文件 | 尺寸 | bytes | SHA-256 |
|---|---:|---:|---|
| `phase6b-desktop-default.jpg` | 1440×900 | 288,260 | `1d68e9f705c9d36e60f85b788e21a5cac3a9bc7fd548c4b41fc2f6254f52bc47` |
| `phase6b-mobile-first-frame-labels.jpg` | 390×844 | 109,205 | `5aaeafa3be715c372b4c2c78926d84417b12f5854d113d7f00c6965d88a6275b` |
| `phase6b-mobile-south-china-sea.jpg` | 390×844 | 30,415 | `eb26d15321658dac0423f7ce4d87c8752e296bef4c12880ec86006d7f1023bc4` |

## 回归矩阵

| 范围 | 实际结果 |
|---|---|
| Phase 6B Chromium 网络/移动/失败态/JPEG | **31/31 PASS**，0 console error、0 failed resource |
| Phase 6B 真实 HTTP | **9/9 PASS** |
| 全部 JS Node unit + MP4 component | **14/14 unit PASS**，component PASS |
| 全部 JS/MJS 语法 | **114/114 PASS** |
| 原静态 HTTP/JSON | **105/105 PASS** |
| 完整 full pipeline check | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| 根 MVP | **15/15 PASS** |
| Phase 6A | **6/6 PASS**，含 `python -S` serve |
| Phase 5T focused + drawing | **19/19 + 30/30 PASS** |
| Phase 5S | **71/71 PASS**；仅在旧断言前显式 await 新共享懒加载，数据断言原样保留 |
| 可选完整 full Python unittest | **未通过、未计入绿色：`regression-full-python-final2.log` 已明确出现 `test_deterministic_build_and_raw_immutability ... FAIL`。按要求不重启长确定性 build；monitor 精确 SIGTERM 遗留 orphan PID 71730，证据为 `monitor-075fd88/orphan-cleanup.json`。** |
| 075 候选与恢复提交干净副本 | **075 Git-index 候选：check 12 PASS / 7 SKIP / 0 FAIL；242 unittest = 139 PASS + 103 INPUT_MISSING SKIP；Phase6B 当时为28项。恢复版最终提交克隆复核见新 delivery manifest，不回填旧候选为31项。** |

首次完整 Python 尝试在 300 秒工具上限被终止，不计为通过。后续运行修复了 checksum 测试的 extension-tier 路径并提高离线 build hang guard，但最终 optional 日志仍出现明确确定性 build FAIL；本收尾不重跑、不掩饰、不将其写成 PASS。所有中止/失败尝试和 orphan 清理均保留日志。

## 不变量、CI 与发布边界

- `production-json-before.sha256` 与 `production-json-unchanged.log` 证明所有生产 `web/data/*.json` 前后 hash 不变。
- 南京/宁波、台湾 24 格 cover=null 和默认标签/配色、`100000_JD` 十段实线、南海主图/插图、900 帧预告片均保留；预告片未重渲染。
- 新 Phase 6B 浏览器入口已加入 `package.json` 与 CI browser job；远程 GitHub Actions **PENDING**，因为本阶段不 push。
- `pushed=false`，未公开部署，未联系用户。实际 commit/tree、干净克隆路径与退出状态、交付文件 hash 由外部 delivery manifest 最终固定。
