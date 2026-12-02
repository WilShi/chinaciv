# Phase 5AE — 小地图、完整快捷键帮助与最上层关闭语义

基线：`08fa18f492cfeaff0a517fe34d0c166ef2cdbc0a`。本阶段只处理 `docs/PARITY_CHECKLIST.md` §9 的 **Minimap, keyboard/mouse help and layered close behavior** 行；没有构建、下载或修改任何生产 JSON，没有 push、部署或 Release。

## 真实基线与保留行为

在修改生产代码前，Chromium 149.0.7827.55 基线探针记录于 `full/out/progress/phase5ae/baseline/baseline-probe.log` 和 `baseline-browser-report.json`。结果为 **4/12 PASS**，无控制台或请求错误：

- 原本正确：主图/小地图像素非空；既有小地图拖动可跳转；390×844 手机 toggle 能显示小地图、同步 `aria-pressed` 且无横向溢出。
- 复现缺陷：缩略图高度取整后仍用原始统一比例换算，首页与放大后点击均有纵向偏差；`pointercancel` 后移动会幽灵跳转；第二指会抢占；Help 缺少 `0`、`R` 与手机 toggle；Help 的 Tab 永远回关闭按钮，三个真实链接不可达；Almanac 叠加 share 时 Esc 错关下层 share；手机展开后标签变成英文。
- 既有 Phase 5AD **66/66 + 媒体 7/7** 与 Phase 5Y **68/68 + 媒体 4/4** 也在代码修改前隔离重跑通过，证明分享、透镜与既有像素行为没有被当成本阶段新实现。

后续真实验收还发现按钮聚焦时 `L`/`0`/`+` 会泄漏到全局地图路由，以及 `#map` 实际不可聚焦。两者分别由控件键盘护栏和主地图 `tabindex="0"` 做最小修复。

## 实际修改

- `web/js/ui/minimapCore.js`：纯坐标 helper 按 `getBoundingClientRect()` 的真实宽高换算，钳制到 `[0, world.width] × [0, world.height]`，拒绝隐藏/非有限几何。
- `web/js/ui/minimap.js`：一个 pointer 独占手势；忽略第二指和非左键；`pointerup` 提交释放位置；`pointercancel`、`lostpointercapture` 清理且不再提交；move 前核对捕获所有权，覆盖 Chromium 在 lost 事件前先发 move 的边界。既有当前颜色重建、每帧签名去重与视口矩形绘制保持不变。
- `web/js/app/help.js`：补充 `0`、`R` 和手机小地图按钮，保留双击、双指、小地图等既有说明；关闭按钮和三个真实链接形成正向/反向焦点循环，链接可由 Enter 激活，按钮/backdrop/Esc 均恢复调用者焦点。
- `web/js/main.js`：Almanac 仅次于 Help、先于 search/share/report/lens/map-menu/mode/panel 关闭；保留 search→share→Advisor 的既有顺序；手机 toggle 始终使用中文动作标签。输入控件、按钮、链接、slider、picker、share/report/menu 不再触发无关地图快捷键；`Esc`、`?` 和 Ctrl/Cmd-K 的既定全局行为不变。
- `web/index.html`：主地图成为真实键盘焦点目标，既有 canvas 角色与中文描述不变。
- `tests/phase5ae_minimap.test.mjs`：坐标、缩放矩形、边界 clamp 与无效几何单元测试。
- `tests/phase5ae_acceptance.mjs`：生产 JSON 上的真实 Chromium 验收；没有添加生产调试快捷键。
- `tests/phase5ae_media_audit.mjs`：独立 Chromium 进程读回最终 JPEG 并核对内容状态。
- `package.json` 与根 CI：注册 `test:browser:phase5ae`，单元测试并入 `test:js`，所有 JS/MJS 自动进入 `check:js`。

## 验收覆盖

`phase5ae_acceptance.mjs` 共 **98/98 PASS**：

- 桌面首页和多个 zoom 下点击/拖动，释放点精确映射，四角/界外 clamp，DPR1 视口矩形；另有明确限定范围的 DPR2 backing-store、视口与点击检查。
- 地形→GDP 的主图与小地图最终像素同时变化；透镜和缩放后视口 stroke 与 `cam.view()` 完全一致。
- pointerup/cancel/lostcapture、第二指、真实 touchCancel 与取消后的幽灵移动。
- Help 的所有键盘/鼠标条目实际执行：arrows、WASD、keyup/blur、`+`/`-`/`0`、`?`、`/`、Ctrl-K、Meta-K、L/Shift-L、R、滚轮、主图拖动、双击、双指 pinch、小地图点击/拖动。
- 输入框、按钮、slider、picker、share/report 的按键隔离；按钮 Enter 保持原生单次激活。
- Help/share/Almanac、Almanac/share、Almanac/lens、Almanac/map-menu、search→share→Advisor、独立 report、City View mode 与城市 panel 的逐次 Escape、焦点和 URL 状态。
- 390×844 的真实触摸 toggle、中文 ARIA、触摸拖动、无横向溢出；手机 Help 可滚动、链接可达并恢复焦点。
- 台湾 `710000`、南京 `ne-1159151385`/`320100`、宁波 `ne-1159149925`/`330200`、`100000_JD` 与 14,640 个既有网格保持原位。

## 完整回归

所有最终日志位于 `full/out/progress/phase5ae/final/`，历史跟踪报告和截图未被写入。

| 检查 | 结果 |
| --- | --- |
| `npm run test:js` | **85/85 PASS**，既有 MP4 组件测试同时通过 |
| `npm run check:js` | **172/172 PASS** |
| `npm run test:http` | **111/111 HTTP 200**，非空且有效 |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| 根 `python3 -m unittest discover -s tests -v` | **15/15 PASS** |
| `npm run test:browser:phase5ae` | **98/98 Chromium + 4/4 独立媒体审计** |
| 共享 `npm run test:browser:phase5ac` | **250/250 Chromium + 4/4 媒体** |
| `npm run test:browser:phase5y` | **68/68 Chromium + 4/4 媒体** |
| `npm run test:browser:phase5ad` | **66/66 Chromium + 7/7 媒体** |
| `npm run test:browser:phase5ab`（共享键盘/search 路径） | **53/53 Chromium + 4/4 媒体** |

所有浏览器上下文均为零 console/page error、零必需请求失败。没有循环重试 429/5xx，也没有调用不可用的额外图片模型。

## 最终 JPEG 与独立审计

四图均在全部 98 项浏览器断言通过后写入 `full/out/progress/phase5ae/`，quality=90；独立进程重新 decode，核对尺寸、非空/非均匀、SHA-256、最终 UI/main-map/minimap 状态及四图不可互换。**4/4 PASS**。

| 文件 | 尺寸 | SHA-256 |
| --- | --- | --- |
| `phase5ae-desktop-help.jpg` | 1440×900 | `d49021e8392d7160ce32124253cd91abf203c4a2514bc2edf01fe441ab68b248` |
| `phase5ae-desktop-lens-minimap.jpg` | 1440×900 | `3be5ae6a2d1b57edcb16c09f84f52d9466b738a6892e49ba310548af9270b508` |
| `phase5ae-mobile-minimap.jpg` | 390×844 | `494a176ddec9b94c3d81a99102c8d2e7c0c3b307a37a2f86d8ff526fdaf82db5` |
| `phase5ae-desktop-layered-close.jpg` | 1440×900 | `6c16335364d92b342642868eb1c84a5f3643f424d1f3230acc1b955d34ddec52` |

详细读回数据见 `phase5ae-media-audit.json`。JPEG、日志和 `full/out/` 均不提交。

## 保护项与剩余范围

- `docs/DATA_SOURCES_FULL.md` 的既有未提交修改始终保留且未暂存；SHA-256 为 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`。
- 17 个生产 `full/web/data/*.json` 对冻结清单逐项一致；未改 `data/raw/`、`full/data/`、`reference/usaciv-full/` 或 WorldCover 缓存。
- 本行保持 **PARTIAL**：这里只完成所列 minimap/Help/ layered-close 范围。完整 mobile/accessibility、完整 Almanac 内容、完整 deep-link/history、非 Chromium、全面 DPR2/200% zoom、完整屏幕阅读器、全国 WorldCover、公开地图合规与 reference 对照均未因此勾选完成。DPR2 只有上述聚焦回归，不是完整 DPR2 验收。

## Post-commit recovery — 真实双击时序

独立调度器在提交 `18ac1aa69e65d3e57091c93e7f0ac1932d3a6b4b` 后复现 **61/62**：`mouse.dblclick(760,390,{delay:35})` 没有完成缩放且打开了真实县面板，JPEG gate=false。原失败日志和报告保持原样，未被恢复运行覆盖。

恢复诊断使用未修改生产代码和完整验收的隔离插桩副本，记录真实 pointer/click/dblclick、相机 moving/settled 与面板状态，保存在 `full/out/progress/phase5ae-recovery/diagnostic/`：

- 通过 run1 两次 pointerup 相隔 **74.7 ms**，`0.1988923077 → 0.3977846154`，相机 settled、面板隐藏。
- 失败 run2 两次 pointerup 相隔 **441.2 ms**，超过生产自定义 `DOUBLE_MS=260`，但 Chromium 仍发出原生 `dblclick`。第二次 pointerup 时 `zoomTarget=null`；随后首个单击的延迟定时器打开阿拉善左旗 `152921` 面板并启动 flight，检查点为 `scale=0.2085430825`、`moving=true`。
- 第二个 pointerdown 没有取消首个 pending click。`settle()` 只看相机，首个单击回调可在其观察到 idle 后才执行。这是生产单击/双击事件缺陷，不能用任意 sleep 或放宽阈值掩盖。

### 最小修复与稳定复现断言

`web/js/main.js` 保留快速 pointerup 双击/双指路径，只做两项事件修复：

1. 同位置的下一次 pointerdown 立即取消尚未提交的单击定时器，但保留 `lastTap` 供双击识别。
2. 原生 `dblclick` 在 pointerup 尚未处理时执行相同的 2× 缩放、取消 pending click 并清理 `lastTap`；快速路径已经处理时直接返回，不会缩放两次。

`tests/phase5ae_acceptance.mjs` 的原断言名称、`mouse.dblclick(760,390,{delay:35})`、**>1.8×** 阈值和“不得打开面板”契约全部保留。该断言还记录实际事件，并以真实 `mouse.down/up(clickCount=1/2)` 构造约 **440 ms** 的第二次点击，稳定覆盖原失败；两次都必须收到原生 `dblclick`、实际 2× 缩放、settled 且面板隐藏。没有修改 `settle()`，没有测试专用生产快捷键，断言总数仍为 98。

### 两次完整恢复验收与回归

| 检查 | 结果 |
| --- | --- |
| recovery run1 `npm run test:browser:phase5ae` | **98/98 + 4/4 PASS** |
| recovery run2 `npm run test:browser:phase5ae` | **98/98 + 4/4 PASS** |
| `npm run test:js` | **85/85 PASS**，MP4 组件通过 |
| `npm run check:js` | **172/172 PASS** |
| `npm run test:http` | **111/111 PASS** |
| `python3 -m pipeline check` | **16/16 PASS** |
| 根 MVP unittest | **15/15 PASS** |
| Phase 5AC | **250/250 + 4/4 PASS** |
| Phase 5Y | **68/68 + 4/4 PASS** |
| Phase 5AD | **66/66 + 7/7 PASS** |

恢复输出分别位于 `full/out/progress/phase5ae-recovery/run1/`、`run2/` 和 `final/`。search 实现与路由未改，因此本恢复未额外重跑 Phase 5AB；其在原 Phase 5AE 最终回归中的 **53/53 + 4/4** 记录不变。所有恢复浏览器运行均为零意外 console/page error、零必需请求失败。

### 恢复 JPEG（两次运行逐图哈希一致）

以下为 recovery run2 的 quality=90 JPEG；run1 对应文件 SHA-256 完全相同。独立媒体审计两次均 **4/4 PASS**。

| 文件（均位于 `full/out/progress/phase5ae-recovery/run2/progress/phase5ae/`） | 尺寸 | SHA-256 |
| --- | --- | --- |
| `phase5ae-desktop-help.jpg` | 1440×900 | `8d8617fa7409e956570dc601fdc5b21fe8fdafdc79d1328c6578a7db19510ea7` |
| `phase5ae-desktop-lens-minimap.jpg` | 1440×900 | `3be5ae6a2d1b57edcb16c09f84f52d9466b738a6892e49ba310548af9270b508` |
| `phase5ae-mobile-minimap.jpg` | 390×844 | `494a176ddec9b94c3d81a99102c8d2e7c0c3b307a37a2f86d8ff526fdaf82db5` |
| `phase5ae-desktop-layered-close.jpg` | 1440×900 | `6c16335364d92b342642868eb1c84a5f3643f424d1f3230acc1b955d34ddec52` |

上述 JPEG、日志和诊断均不提交。原阶段的精确 PARTIAL 范围不变。
