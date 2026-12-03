# Phase 5AQ 验证报告

## 范围与基线

- 基线：`77cbeb46cd43845d9255b7d6ddf388a76c3b5b13`，分支：`parallel/phase5aq`。
- 工作区：`/home/node/.openclaw/workspace/projects/chinaciv-phase5aq`；未写主工作区。
- 隔离输出：`/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5aq/out`。
- 浏览器：未修改的 Chromium `149.0.7827.55`，使用已安装的 Playwright 1.61.1；未下载浏览器、资产或依赖。
- 初始 tracked 文件无修改；已有未跟踪目录 `full/node_modules` 保留不动。

## 真实 before

### 引用完整性

静态扫描 `web/js/**/*.js`（排除图标注册表自身）和 `web/index.html`，并读取动态 key 所消费的生产 JSON；`c-*` 单独按人物 renderer key 对账，没有误算为共享图标。

- 注册表：98 canonical + 35 aliases = 133 个可绘制 ID。
- 扫描 87 个生产 JS/HTML 文件，88 次带前缀字符串字面量出现。
- 字面量去重：31 canonical、2 alias、28 个人物 renderer key；真正缺失为 0，未解析人物 key 为 0。
- 动态引用共 63 个：55 个直接解析，8 个有明确 fallback，0 个无 fallback 的缺失；直接解析 ID 去重为 40。
- 8 个明确 fallback 是 `l-health` 的 `⚕️`，以及 `g-economy`、`g-cities`、`g-work`、`g-culture`、`g-commerce`、`g-physical`、`g-events` 的 `•`。这些是现有可访问降级路径，不是缺失图标注册。

证据：`phase5aq-reference-audit.json`。

### 修改前 Chromium 画廊

在未修改生产代码的基线画廊上记录：

- 九区、49 canvases，图标区 3 canvases；console error 0，失败请求 0。
- canonical：Canvas medallion 14/20/32 px，bare 仅 32 px。
- alias：Canvas medallion/bare 均仅 32 px。
- 图标区 SVG 为 0，显式 fallback 为 0；没有并排明暗矩阵。
- 额外探针确认未知 ID 的 DOM fallback 有 `role="img"` 和中文 accessible name，`drawIcon` 返回 `false` 且不绘制未知图形。

证据：`phase5aq-before-browser.json`，含三个图标 Canvas 的实际尺寸、非空像素统计和 SHA-256。

## 缺陷与修改

1. **真实生产解析缺陷**：`RAW[id]` / `ALIASES[id]` 会沿原型链查找，`__proto__`、`constructor`、`toString` 等未知键可能被 `hasIcon` 误判为有效并导致后续异常。`icons.js` 改用 `Object.hasOwn`；有效 canonical/alias 的图形数据与绘制路径未改。
2. **before 覆盖缺口**：新增 `web/dev/icon-matrix.js`，由现有真实 `drawIcon()`、`svgIcon()` / `ui/icon.js icon()` 驱动。每项覆盖 dark/light、SVG/Canvas、bare/medallion、14/20/32 px，DPR 使用浏览器实际值。
3. **可访问降级**：未知 ID 使用可见 `?` / `？`、独立 fallback 标签与样式；所有矩阵按钮都有中文 accessible name，内部 SVG 为 decorative。独立 helper 测试同时覆盖带标题 SVG 的 `title` / `aria-label`、decorative `aria-hidden` 和恶意字符串转义。
4. **分页与移动诊断**：默认每页 12 项，可展开全部 134 项（133 + 1 fallback）。桌面四列；移动默认单列、展开两列，SVG 宽矩阵仅在命名、可聚焦的局部区域横向滚动。
5. **验收中修复的画廊问题**：fallback 的 SVG 徽章底色改为随明暗主题变化；分页现在原子替换主 Canvas，避免旧 Canvas 累积；移动列宽修复后，5AI 媒体对应性恢复正常。

未修改任何 canonical 图形、`ui/icon.js`、`render/art/sprites.js`、生产 JSON、统计数据、package/CI/README/Release 或其他 renderer。

## 最终验证

所有命令在 `full/` 下运行，环境变量为：

```sh
export CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5aq/out
```

执行及结果：

- `node tests/phase5aq_audit.mjs`：PASS。
- `node --test tests/phase5aq_icons.test.mjs`：6/6 PASS。
- `node --test tests/phase5ai_gallery.test.mjs`：4/4 PASS。
- 涉及 JS 的 `node --check`：全部 PASS（`icons.js`、`ui/icon.js`、`gallery.js`、`icon-matrix.js`、本阶段测试脚本）。
- `CHINACIV_PHASE5AQ_RUN=final node tests/phase5aq_acceptance.mjs`：75/75 PASS。
- `node tests/phase5aq_media_audit.mjs`：2/2 PASS。
- `CHINACIV_PHASE5AI_RUN=phase5aq-regression node tests/phase5ai_acceptance.mjs`：172/172 PASS。
- `node tests/phase5ai_media_audit.mjs`：4/4 PASS。
- `git diff --check`：PASS。

Chromium 逐项验证包括：

- DPR1 和 DPR2 各自 134×12 = 1608 个 Canvas 状态：非空、有界，未知 ID 明确走 fallback。
- DPR1 和 DPR2 各自 133×12 个有效 SVG 状态栅格化非空、路径有界，fallback DOM 语义明确。
- 35 个 alias 在两个 DPR、全部状态的 Canvas/SVG 像素均与 canonical target 一致。
- bare 明暗、Canvas bare/medallion、有效/fallback 的必要像素差异存在。
- sprite key 的 size/scale/medallion/shadow/bg/ring/color/pips 均验证影响输出；1305 个不同 key 超过 1200 LRU 上限后结果仍确定。
- 未知 ID 和 `__proto__` 返回 `false`，不污染已绘制像素。
- 两次独立 Reload art 后 Canvas 与 SVG hash 完全一致。
- 每一分页均保持图标区 3 canvases、全画廊 49 canvases；九区完整，console/request 为零。
- 5AI 的 Water 故障隔离、重试恢复、17 个生产 JSON 字节不变及全部媒体对应性均通过。

详细证据：

- `phase5aq-browser-report.json`
- `phase5aq-determinism-report.json`
- `phase5aq-pixel-audit.json`
- `phase5aq-dom-audit.json`
- `phase5aq-media-audit.json`
- `../phase5ai/phase5ai-browser-report.json`
- `../phase5ai/phase5ai-fault-report.json`
- `../phase5ai/phase5ai-media-audit.json`

## 最终 JPEG（quality=90）

均在全部断言通过后写入，并由另一个 Chromium 进程独立 decode，复核 SHA-256、尺寸、颜色数、方差、范围和非空像素；两张 JPEG 及解码指纹均不同。

1. 完整 134 项 × 12 状态矩阵（DPR1）
   `/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5aq/out/progress/phase5aq/media/final/phase5aq-complete-icon-matrix-final.jpg`
   1440×3996，996215 bytes
   SHA-256：`4482ae4b6332de684db98d195c4b38390d2ae95b667704c15caec6c55a89fefc`
2. DPR2 移动 fallback / dark + SVG 状态
   `/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5aq/out/progress/phase5aq/media/final/phase5aq-dpr2-mobile-fallback-dark-final.jpg`
   780×4138，413194 bytes
   SHA-256：`2e2b4ad5c3a89a8352dc34f41749fdab2ec8249bc3cb1ce6ae196a96a99a6331`

## 限制

- 图标矩阵仍是明确标注的合成 painter 样例，不是地理记录或生产统计；Banners 的真实中国生产记录路径由 5AI 回归继续验证。
- 移动验收仅覆盖现有适用的局部横向滚动，没有新增全页面横向滚动要求。
- 按任务边界未运行完整 `test:js` 或其他历史阶段，未 push/deploy，未生成新 Release。
