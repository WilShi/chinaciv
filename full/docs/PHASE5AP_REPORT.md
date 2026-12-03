# Phase 5AP 验证报告

基线：`77cbeb46cd43845d9255b7d6ddf388a76c3b5b13`，分支：`parallel/phase5ap`。所有写入均限该 worktree 与本阶段指定的外部输出目录；未修改生产数据、raw/cache/reviewed/reference、共享 package/CI/README 或保护文档。

## 真实 before

在未修改生产代码时，以本机真实 Chromium `149.0.7827.55` 运行 `tests/phase5ap_before.mjs`，结果 **10/10**：

- `#page=resources` 只有 7 个静态类型定义行；没有记录数、mapped-sum、来源链接或逐类型操作。
- Energy Advisor 已能列出全部 7 类并启用资源层；既有 hash/filter 对 `coal_plant@500`、`gas_plant@500`、`mineral_deposit` 可用。
- 初始 `showResources=true`；没有假设资源层默认关闭。
- 报告：`/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5ap/out/progress/phase5ap/phase5ap-before-report.json`。

## 实现与 after

- `pediaResourceCatalog.js` 纯模型只从生产 `resources.json` 的 types/items 和 `sources.json` 派生，保留 7 类原始顺序与 icon/name/category/description/source/min_value/unit；逐类型计算记录、有限已知值、null、真实 0 和同单位 mapped-sum。
- 任一值为 null、无单位或没有记录时 mapped-sum 为 null；矿床不合计、不填 0。目录明确说明 mapped-subset 不是全国总容量，MRDS 不是运营矿山或产量。
- 每类均提供真实 WRI/USGS 来源链接、许可与口径，以及复用 `#advisor=energy&filter=<type>[@MW]` 的操作；保留复杂 core/extension hash，不另造筛选状态。
- 修复异步 Energy 初次/再次挂载时 350 ms hash 写入抢先移除有效 filter 的竞态。Advisor registry 中的临时 handler 只保留 URL 值，真实 Energy handler 仍独占应用状态。
- 桌面/390×844 移动布局支持键盘、触控、焦点恢复和精确 Back/Forward。长目录暴露了 Almanac 垂直惯性影响水平导航的问题，现将独立正文触控设为非惯性，水平导航不再改变正文滚动位置。

生产 `resources.json` SHA-256：`70991fdb7a6ee03b025a0b7e9c77b78d788d9a26bb3a996b3c93878408f4880f`；Chromium 通过本地 HTTP 验证字节完全一致。

| 类型 | 映射记录 | 有限已知 | null | mapped-sum |
| --- | ---: | ---: | ---: | ---: |
| coal_plant | 670 | 670 | 0 | 894,670 MW |
| gas_plant | 53 | 53 | 0 | 54,291.4 MW |
| hydro | 106 | 106 | 0 | 206,795 MW |
| nuclear | 11 | 11 | 0 | 33,382 MW |
| wind | 2 | 2 | 0 | 6,500 MW |
| solar | 10 | 10 | 0 | 7,321 MW |
| mineral_deposit | 1,053 | 0 | 1,053 | null |
| **合计** | **1,905** | **852** | **1,053** | **不跨类型/单位合计** |

## 最终命令与证据

统一使用：

```sh
export CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5ap/out
```

- `node --check`：`pedia.js`、`pediaResourceCatalog.js`、`advisors/index.js` 及 4 个 Phase5AP 测试脚本全部通过。
- `node --test tests/phase5ap_resource_catalog.test.mjs`：**9/9**。含 tamper、新增记录、null/0、单位隔离、XSS、非法注册表和复杂 hash。
- `node --test tests/phase5aj_pedia.test.mjs tests/phase5an_lens_catalog.test.mjs tests/phase5am_catalog.test.mjs`：**23/23**。
- `node tests/phase5ap_acceptance.mjs`：**49/49**，真实 Chromium `149.0.7827.55`。
  - 9 页 canonical、34 省记录、20 透镜和复杂 hash 保持。
  - coal/gas/mineral direct load、两次 Reload、真实 Advisor chip/文本/MW/filter、鼠标、Enter、触控、非法值回退通过。
  - 三类地图帧不同；放大后的 mineral_deposit 与同相机 `filter=none` 像素不同。
  - coal 鼠标及 gas/mineral 键盘操作均精确恢复 Back/Forward 的 URL、焦点、filter 和地图像素。
  - 390×844 无文档横向溢出，7 个操作均可见、≥44 px、无文字重叠。
  - 零 console/page error，零失败本地生产请求。
  - 报告：`$CHINACIV_OUT/progress/phase5ap/phase5ap-browser-report.json`。
- `node tests/phase5ap_media_audit.mjs`：**2/2**，独立 Chromium 进程，独立 decode/hash/尺寸/非空像素、不同场景、最终 UI/map replay 全部通过。两图 `exactFinalFrame=true`、`contentPass=true`；移动图 replay JPEG 字节也一致，桌面图 replay JPEG 字节不同但双重捕获证明与最终 UI/map 哈希一致，审计总门通过。
- 唯一既有 Chromium 回归：`node tests/phase5aj_acceptance.mjs && node tests/phase5aj_media_audit.mjs`，最终 **115/115 + media 4/4**。
- `git diff --check` 通过；生产 JSON、共享 package/CI/README 和保护文档 diff 为空。

## Phase5AP JPEG（quality=90，仅两张）

- 桌面 1440×900，193,480 bytes：
  `/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5ap/out/progress/phase5ap/phase5ap-desktop-resources.jpg`
  SHA-256：`c5aa7ae5221e65808f7d0b596f14465560c4026be416e4c6f1237fee781b0085`
- 移动 390×844，101,568 bytes：
  `/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5ap/out/progress/phase5ap/phase5ap-mobile-390-resources.jpg`
  SHA-256：`6fedeb8b0247cfb98fc128284182972b06cec1fe7e02b7c7963b3fcc2c15281f`

独立审计：`$CHINACIV_OUT/progress/phase5ap/phase5ap-media-audit.json`。5AJ 的 4 张图属于被要求的既有回归产物，不是 Phase5AP 新增展示媒体。

## 未覆盖范围

- 未新增 province deep-link；既有 Energy 省份选择继续使用其内部状态，本阶段只复用已验证的 type/MW/core/extension hash。
- 来源 URL 验证精确值、可点击性和安全 `target/rel`，点击在本地拦截；未访问外部网络。
- 按任务边界未运行完整 `test:js` 或其他历史 Chromium 套件；只运行了 5AJ 这一套既有 Chromium 回归。
