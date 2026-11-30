# ChinaCiv Phase 5T 地图完整性与绘制修正报告

日期：2026-11-30（UTC）

分支：`full-version`

核实基线：HEAD `a5e549ba0355ff3baae1c5b40b89a1f7312306b1`，tree `97ad70b87efd6c5658943ab99fffb3f26a974bc6`

## 状态边界

**六项绘制代码修正与本地回归已完成；Phase 5T 整体仍待官方标准地图文件及适用公开审核。** 本次没有取得带审图号的标准地图，`officialMapAcquired=false`，不得把 DataV 技术演示几何、绘制修正或测试通过称为官方合规认证，也不得伪报 Phase 5T 全绿。未 push、未公开部署，未启动 Phase 6B/6C/P2。

实际实现 commit/tree、最终干净克隆结果和交付文件哈希记录在提交后生成的 `outputs/chinaciv/progress/phase5t/phase5t-delivery.json` 与 `phase5t-final-report.md`。既有根文档 `docs/DATA_SOURCES_FULL.md` 的无关修改保留且不属于本阶段提交。

## 先失败后实现的证据

- `red-unit-initial.log` / `red-unit.log`：旧代码没有开放边界切段与 ASCII 缩写判定；增加绿色地形回退要求后，台湾低饱和灰黄像素也按预期失败。最终 RED 为 3/3 失败，退出码 1。
- `red-browser.log` 与 `red-browser-valid.json`：修正探针后，旧版真实 Chromium 默认全国视图实际只有既有 27 个省名，`台湾省`调用为空，退出码 1；控制台和资源错误均为 0。
- 早期 `red-browser-invalid-probe.*` 是探针子类化 `Path2D` 导致的产品外错误，已明确隔离，不作为产品 RED 或验收依据。两套最终探针均拦截原生原型，覆盖可见及 detached Canvas。

## 六项审查逐项结果

### 1. 额外对角线与跨段连接 — PASS

`splitBoundaryRing()` 使用经当前 290 点数据验证的 **200 km** 空隙，不采用错误的 120 km。结果为恰好 10 段，点数依次为 **23、23、23、26、29、23、29、35、41、38**；点顺序和全部显式源端点守恒，无单点伪段。`openBoundaryPath()` 生成 10 次 `moveTo`、280 次 `lineTo`、**0 次 `closePath()`**。源分段自身的重复终点原样保留，但不会再增加闭合操作或把合并 ring 的最后一点连接到第一点。

真实 Canvas 像素测试确认 9 个段间空隙及旧 1625.441 km 首尾对角线的采样中点 alpha 均为 0，10 个预期实段的代表边中点 alpha 均大于 0。

### 2. 虚线误用与可见线宽 — PASS

南海断续线在主图和“南海诸岛”附图均为 **10 条独立实线**，`getLineDash()` 为 `[]`。桌面及 390 px 移动端的实际附图线宽均为 2 CSS px；主图以 `2 / vp.s` 保持相同屏幕宽度。非边界岛礁多边形仍正常闭合和填充，129 个海南 inset rings 未改。

### 3. 默认全国视图缺“台湾省” — PASS

- 台湾按省级单位使用完整文本“台湾省”，不再因低缩放淡入或碰撞被静默丢弃。
- 只有 `/^[A-Z]{2,3}$/` 的 ASCII 邮编才走缩写样式；中文三字名称不再被误判。
- 台湾使用现有 `label_hint=[4443.813978896542,3520.305903814796]`，桌面默认屏幕位置约 `[1084.950,726.383]`；实际 `fillText` 为 13 px、`globalAlpha=1`、填充 alpha 0.92，detached cache 同样被拦截验证。
- 既有 27 个省名全部保留。其他碰撞标签只在必要时尝试自身 `label_hint`、水平方向和不低于 12 px 的回退，不强制移动已可见标签。
- 390×844 默认视图也实际调用 `fillText("台湾省")`。

### 4. 台湾非灰色回退与 null 语义 — PASS

仅前端地形色对台湾 24 个 `cover=null` 网格添加明确绿色倾向的高程/起伏回退；不是 WorldCover 实测覆盖，也不写回任何数组。模型平均饱和度由旧基线 **0.329237** 提升至 **0.410578**，真实全国 JPEG 对应像素平均为 **0.387986**；24 个样本中 21 个与模型在既定容差内直接匹配，其余受标签/边界等前景影响。

台湾仍可点选，面板标题为“台湾省”，GDP/人口保持 null，并明确显示“台湾省资料暂缺”。香港、澳门及全部 34 省要素保持完整；生产 `world.json`、`states.json` 和其他 JSON 零差异。

### 5. “南海诸岛”附图参照与可读性 — 已实施，不冒充标准地图

- 桌面为 **220×260**，移动端为 **148×196**；避开顶栏且移动端无横向溢出。
- 复用既有海南、台湾、广东、广西、福建真实几何作参照，没有虚构马尼拉、河内或外国海岸。
- 加入 **500 km** 投影比例尺、最小岛礁线宽及亚像素源岛的屏幕可见标记；桌面最小直径 1.5 px，移动端 1.3 px。
- 统一标题为“南海诸岛”，保留并标注钓鱼岛、赤尾屿；台湾岛、海南岛参照及“台湾省资料暂缺”说明实际绘制。
- 附图有独立地图窗口裁切，几何不会溢出压盖家具。没有外国邻区完整几何和官方底图，因此不宣称已经满足标准地图全部四至或审图要求。

### 6. 主图南海绘制与有界平移 — PASS

主图和附图复用同一 `100000_JD` 与 129 个岛礁多边形，不生成第二套数据。相机平移域只扩展到真实几何外框加 100 km；home 仍使用原陆地框，生产 `world.width/height` 不变。主图进入南部区域时附图自动让位，避免固定面板压盖重要岛礁。

真实相机移动后，主图视口内观测到 180 个边界点和 72 个岛礁中心，同一 10 段开放路径继续出现，且有实际非海洋色线像素。独立验收还验证了南向极限位置和附图让位逻辑。

## 验证结果

| 范围 | 实际结果 / 退出码 |
|---|---|
| Phase 5T + 既有 JS Node 测试 | **12/12 PASS**，退出码 0；另含既有 MP4 组件测试入口 |
| JavaScript 语法 | **110/110 PASS**，退出码 0 |
| 完整 Chromium 绘制验收 | **30/30 PASS**，Chromium 149.0.7827.55；桌面 1440×900、移动 390×844；0 console error、0 failed resource；退出码 0 |
| 独立 Chromium 路径/像素验收 | **19/19 PASS**；含 9 个空隙、旧对角线、台湾标签/像素、主图有界平移和移动端；退出码 0 |
| 完整两层缓存 checker | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL**，退出码 0 |
| 全空外部输入 checker | **12 PASS / 0 WARN / 22 SKIP / 0 FAIL**，退出码 0；这是比干净 checkout 更严格的全空缓存测试，不与 7 SKIP 基线混淆 |
| Phase 6A 能力回归 | **6/6 PASS**，含 `python -S` serve HTTP 200；退出码 0 |
| 根 MVP | **15/15 PASS**，退出码 0 |
| 静态 HTTP/JSON | **105/105 HTTP 200** 且内容有效，退出码 0 |
| Phase 5A–5S focused | **150/150 PASS，0 SKIP，779.644 秒**，退出码 0；未退化 |

按要求未重跑完整 233 项 unittest、离线审计或预告片渲染。最终提交后的本地干净克隆只运行改动范围、Phase 6A 和静态/浏览器契约；结果写入外部最终报告。

## 官方来源与公开审核边界

已合法取得并哈希保存两份国务院规范：

1. 《公开地图内容表示规范》（自然资规〔2023〕2号）：<https://www.gov.cn/gongbao/content/2023/content_5752310.htm>，HTTP 200，HTML SHA-256 `b5d2e2115289ffa63e7ab4db3a8d32245e12fa504fcdf343dc9159e186809d2d`。
2. 《地图审核管理规定》（2019 修正）：<https://www.gov.cn/zhengce/2019-08/13/content_5711407.htm>，HTTP 200，HTML SHA-256 `65174c70e4784463ce8bd4f572eb987900a757f80ad66d98839e30f96ae3ecf2`。

重点适用条款包括：公开地图内容表示规范二、五、六（三）（五）、七、八、九；审核规定第五、六、七、二十七、三十二条。直接使用带审图号的公益性地图与编辑后公开使用不是同一情形；全国及港澳台地图的审核权限、审图号标注和最终内容一致性仍须遵守。

标准地图文件取得失败：MNR HTTP 418；MNR HTTPS 证书链错误（curl 60）；天地图 HTTPS 连接错误（curl 35）及 HTTP 空响应（curl 52）；OpenClaw fetch 的地址策略阻止；Tavily provider error；Parallel 仅取得服务说明，MNR 下载路由仍为 418。没有下载任何近似替代图，418 阻塞页也没有被冒充地图。**这不否定六项绘制修复，但 Phase 5T 整体仍为官方文件待补状态。**

**需要监控后续请用户**从 <http://bzdt.ch.mnr.gov.cn/> 或官方天地图入口 <https://bzdt.tianditu.gov.cn/> 下载并上传带审图号的中国全图原始 JPG/EPS 等官方文件，同时保留精确下载 URL 和图面审图号。取得后记录文件 SHA-256，再判断直接使用或编辑后公开适用审核。本执行者未直接联系用户；绘制代码先行交付，但 Phase 5T 整体不因此标记完成。

完整尝试清单：`outputs/chinaciv/progress/phase5t/official-map-acquisition.json`。

## JPEG 与视觉复核说明

主要交付仅以下 **4 张真实 Chromium JPEG**，全部在 30/30 断言成功后落盘，经再次解码、非空/多色检查、磁盘 SHA-256 复核：

| 文件（均位于 `outputs/chinaciv/progress/phase5t/`） | 尺寸 | SHA-256 |
|---|---|---|
| `phase5t-national-desktop.jpg` | 1440×900 | `f9eaf11c812cba2fe90bd399e2a933754d12e72ce85fd946477772198fc7adb1` |
| `phase5t-south-china-sea-inset.jpg` | 220×260 | `e78c66c97d3439280ccfdf812eb6e5e94769fa0dd5a9c67732ea365427684cae` |
| `phase5t-main-south-china-sea.jpg` | 1440×900 | `282805097a65c644150112f023fc3ae7e42af023a95f2323ce68716dfc39310a` |
| `phase5t-mobile.jpg` | 390×844 | `0f4e68f949b9ef3b22826a31969535a5e637a6d571f6488734198f6c03a82bd5` |

最终 hash 版本已有 OpenClaw `view_image`（`dashscope-37/qwen3.7-plus`）成功复核记录：默认图“台湾省”可读，其他标签无明显严重碰撞；附图真实参照、岛礁、分离实线和 500 km 比例尺可见；主图南海非空；390×844 移动端无溢出。早期一次多模型调用出现超时/401，最终结论只采用 `visual-review.json` 中与当前磁盘哈希一致的成功记录。该模型复核不是人工或官方审核，线型以 Canvas `dash=[]` 和恰好 10 段路径断言为准。四张图没有直接发给用户；独立脚本的辅助诊断 JPEG 不属于主要交付清单。

## CI 与交付边界

`npm run test:js` 和 `npm run test:browser:phase5t` 已注册；CI browser job 增加 Phase 5T 入口。**远程 GitHub Actions 为 PENDING：未 push，未运行远程 CI。** 本报告中的结果均为本地实际命令结果。实际最终 commit/tree、clean/full 差异、文件哈希及 `pushed=false` 见外部交付清单。
