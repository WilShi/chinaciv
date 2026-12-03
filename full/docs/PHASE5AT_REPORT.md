# Phase 5AT 性能诊断与有界修复

## 范围与环境

- 基线：`d41b9ca0dc0546d40f37f02540b4b7840d554ce6`，分支 `parallel/phase5at`。
- 实测浏览器：Chromium `149.0.7827.55`，Linux，Node `v24.21.0`，headless。
- 数据：现有生产中国几何，14,640 个网格；代表高密度城市为南京 `ne-1159151385`。没有下载数据、安装依赖或运行 WorldCover。
- 桌面为 1440×900、DPR1/2；移动为 390×844、DPR2、真实 CDP touch 事件。
- before 通过 Playwright route 只把 `main.js` 和 `render/art/sprites.js` 替换为上述基线提交的字节；after 使用本 worktree。两份 JSON 的 `method.testSourceSha256` 相同，证明路线与采样代码一致。
- 完整原始结果：输出目录 `progress/phase5at/phase5at-before-browser-report.json` 与 `phase5at-browser-report.json`。

## 测量方法

同一顺序执行：national settled → 短指针 pan → 8 次 rapid wheel → 南京 scale 2.2 → GDP band `[0.4,0.6]` → roads 图层切换 → DPR2 → DPR1 → City View 进入/退出 → hidden → 普通选中动画 → 普通 City View → Advisor beacon → reduced-motion → 移动触控 pan。

每个操作开始前只清空现有 `app.perf` 样本数组，不改变相机、缓存或绘制行为。下表单位为 ms，格式为 **min / upper-median / max；n**；upper-median 是排序后索引 `floor(n/2)` 的实际样本。它是一次受控路线中的样本分布，不是跨多次运行的基准测试，也不用于宣称达到性能阈值。

RAF、requestIdleCallback 和 interval 由 init script 透明包装计数；像素证据是主图及 minimap PNG 的 SHA-256。Phase5AT 本身不生成 JPEG。

## 实际缺陷与最小修复

### DPR-only 改变后的下一次绘制沿用旧 DPR

before 在 CSS 视口保持 1440×900、CDP 将真实 `devicePixelRatio` 改为 2 后，即使显式 `app.requestDraw()`，仍为：

- cache signature 中 `|1|1440x900`；
- static 样本 0，frame 样本 1，说明只做了一次旧缓存 blit；
- 没有静态缓存失效或 DPR2 backing 重建。

after 对同一路径为 `|2|1440x900`、static 样本 1，主图 backing 为 2880×1800；恢复 DPR1 后，主图与 minimap 哈希都精确等于切换前。

隔离实验还确认，这个 Chromium/CDP 覆盖路径不会派发 `window.resize`、resolution media-query change 或新的 device-pixel ResizeObserver 通知。因此修复分两部分，均复用现有 `resize()`：

1. 监听 resolution media query，处理正常浏览器的 DPR 通知；
2. 每次 `requestDraw()` 前比较真实 `devicePixelRatio` 与渲染器 DPR，不同则同步。

没有增加永久 interval、持续 RAF 或 renderer 重写；settled idle 仍然不请求帧。

### 已验证健康、未重写的路径

- 短 national pan：before/after 都 13 个 frame、0 个 static，cache viewport 不变，主图与 minimap 像素均改变，证明使用 pan blit。
- lens/band、resources、selected city、DPR、CSS view、resource filter、layer visibility 与 layer `sig()` 都在缓存键中；世界 viewport 的 pan/zoom 在完整 cache signature 中。
- 普通选中边框、City View 边框及 Advisor beacon 都在既有有限终点停止；等待结束后 650ms 内 RAF requested/fired 都为 0，像素不变。
- reduced-motion 下选中、City View、beacon 不启动持续动画；City View interval 为 0。
- hidden 测试在真实 Chromium 内覆盖 `document.hidden`/`visibilityState` 并派发真实 `visibilitychange`，触发真实 requestIdleCallback；warm 样本、sprite miss 和 painted 均不增加。headless Chromium 的多页面不会自行变成 hidden，因此这不是物理窗口管理器后台切换测试。
- 非 Chromium 浏览器和物理多显示器迁移未覆盖。

## 实测分布

| 场景 | before static | after static | before frame | after frame | before warm | after warm |
| --- | --- | --- | --- | --- | --- | --- |
| national short pan blit | —; 0 | —; 0 | 1.8/2.9/13.9; 13 | 1.9/2.6/3.5; 13 | —; 0 | —; 0 |
| rapid wheel zoom | 143.2/413.6/939.3; 8 | 79.1/351.8/400.3; 8 | 2.5/510.1/1056.8; 9 | 1.8/420.2/505.1; 9 | 1.5/15.4/43.7; 19 | 1.0/11.2/21.1; 19 |
| Nanjing dense-city zoom | 429.6; 1 | 193.5; 1 | 2.1/714.3/714.3; 2 | 2.0/406.0/406.0; 2 | 4.5/43.6/78.6; 11 | 4.8/29.7/44.7; 10 |
| GDP band switch | 13.9; 1 | 12.2; 1 | 174.9; 1 | 166.2; 1 | 0.0/0.2/0.7; 12 | 0.1/0.1/0.3; 12 |
| registered layer toggle | 11.5; 1 | 11.3; 1 | 2.1/197.1/197.1; 2 | 1.8/144.5/144.5; 2 | 0.1/0.2/0.5; 12 | 0.1/0.2/0.3; 12 |
| DPR2 switch | —; 0 | 177.0; 1 | 3.2; 1 | 736.3; 1 | —; 0 | 7.1/36.8/53.4; 7 |
| DPR1 restore | —; 0 | 15.6; 1 | 2.4; 1 | 160.0; 1 | —; 0 | 0.1/0.2/0.3; 12 |
| City View enter reduced | 218.8; 1 | 170.0; 1 | 380.4; 1 | 304.0; 1 | 0.3/35.3/82.4; 6 | 17.2/52.4/90.6; 4 |
| City View exit reduced | 9.9; 1 | 9.5; 1 | 158.0; 1 | 148.1; 1 | —; 0 | —; 0 |
| ordinary selected-state | —; 0 | —; 0 | 2.6/5.3/20.7; 3 | 2.5/4.2/4.7; 4 | —; 0 | —; 0 |
| ordinary City View | 40.4/272.2/358.8; 4 | 60.4/273.6/334.0; 4 | 1.9/8.9/477.8; 12 | 1.9/9.3/452.5; 12 | 18.9/35.1/40.5; 3 | 20.7/38.7/44.5; 3 |
| mobile DPR2 touch pan | —; 0 | —; 0 | 3.5/6.4/9.7; 9 | 3.2/8.3/14.5; 9 | —; 0 | —; 0 |

单样本行省略了相同的 min/median/max 中的重复值，只保留该实测值与 n。运行间负载和 warm-up 进度会变化，尤其普通 City View；这些数字只描述本次 distribution，不声称 after 更快。

## Sprite LRU 与只读快照

- 保留当前真实上限：`BUDGET_PX = 24e6`，不是虚构的 1200 条上限。超预算后按 Map recency 淘汰到 80%（19.2M）水位，且至少保留一个 sprite。
- focused 测试用 1M 像素 sprite 复现淘汰：25 个插入后保留 19 个；访问最旧项后再插入 6 个，被刷新项保持 hit，次旧项按 LRU miss；evictions 计数同步。
- `spriteStats()` 新增 `budgetPixels` 和累计 `evictions`，保留原字段。生产路线实际 sprite 数与像素远低于预算。
- `app.performanceSnapshot()` 返回脱离内部状态的副本：cache key/keyParts/viewport、hit/miss/invalidation/render 及 miss reason、RAF、warm-up、有限 timing distribution 和 sprite 统计。
- 修改返回对象不会污染后续快照。所有数值递归检查均为 finite；`raf.fired === cache.hits + cache.misses`。
- 实际 `app.requestDraw()` 无操作是一次 hit、0 static、像素完全相同；`app.invalidate()` 增加一次 invalidation 和 keyed miss、1 static，像素仍完全相同。

## 验证

以下命令均使用隔离的 `CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/parallel/phase5at/out`：

- `node --test tests/phase5at_performance.test.mjs`：5/5 通过。
- before：`CHINACIV_PHASE5AT_LABEL=before CHINACIV_PHASE5AT_PRISTINE=1 node tests/phase5at_acceptance.mjs`：诊断路线完成，84 项检查通过，并记录上述 DPR 缺陷为非致命基线证据。
- after：`node tests/phase5at_acceptance.mjs`：96 项检查通过；0 console/page error，0 failed request。
- 涉及 JS 的 `node --check`：通过。
- 直接回归：`npm run test:browser:phase5af`：107 项浏览器断言及 4 项既有独立媒体审计全部通过；回归媒体位于其自身 `progress/phase5af` 输出目录，Phase5AT 未生成 JPEG。
- `git diff --check` 与生产 JSON byte identity：通过。

完整 JSON 还保存每个场景的 probe counters、sprite stats、cache signatures、像素哈希和全部断言证据。
