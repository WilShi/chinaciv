# Game Mode v2 用户视角验收记录（2026-12-13）

本轮目标是验证真实用户操作、交互和展示效果，而不仅是规则函数。所有场景均启动实际应用与本地 HTTP 服务，通过按钮、下拉框、鼠标、键盘或真实 touch 事件完成。构造存档只用于快速到达后期系统，文档中明确标注，不用它冒充完整自然试玩。

## 覆盖矩阵

| 验收 | 覆盖与结果 | 脚本 |
|---|---|---|
| 核心用户流程 | 74/74：开局、移动、生产、迷雾、路径/战斗预览、存档、键盘、触屏和 DPR2 | `full/tests/game_acceptance.mjs` |
| 全建筑与外交周期 | 11/11 场景、83/83 断言：8 种建筑全部经 UI 建成；贸易 10 次收益并到期、第 11 次无收益；停战到期自动复战；真实占领与正确 toast | `full/tests/game_v2_acceptance.mjs` |
| 多浏览器/设备 | Chromium、Firefox、WebKit × 桌面、390×844 触屏、768×1024 DPR2，9/9 组合、180/180 断言 | `full/tests/game_browser_matrix.mjs` |
| 动画与音频 | 实际 AudioContext 运行；5 种音频均非零且不削波；动画前/中/后帧人工复查 | `full/tests/game_media_acceptance.mjs` |
| WCAG | 势力选择页和城市/单位/科技/外交/日志面板全部通过 axe 扫描 | `full/tests/game_accessibility.mjs` |

## 实际发现并修复的问题

- 占领成功时，旧的城墙掉血 toast 遮蔽了“占领城市成功！”：已修正提示优先级，并新增精确文本断言与截图复查。
- 单位列表按钮继承浅色背景与浅色文字：已修复对比度，axe 复扫通过。
- 底图城市名称和 hover 提示绕过迷雾、可见城市标签重影：已修正 overlay 层级和游戏模式提示边界。
- 触屏第二次确认与双击缩放冲突、战斗预览类型字段覆盖、页签方向键以错误页为基准：均已修复并回归。
- CI 慢环境中将势力选择页误认为对局面板：改为等待真正的对局资源元素，消除时序误判。

## 可查看证据

- [真实游戏截图与来源清单](media/game/manifest.json)
- [战争迷雾](media/game/v2-fog.jpg) · [建筑面板](media/game/v2-building.jpg) · [占领成功](media/game/v2-combat.jpg) · [移动端](media/game/v2-mobile.jpg)
- [全场景与多浏览器验收拼图](media/game/v2-acceptance-matrix.jpg)
- [移动动画关键帧](media/game/v2-animation.jpg)

## 验证边界

- 多浏览器使用 Playwright 浏览器和设备仿真，不是实体手机实验室；Firefox 在 DSH 嵌套沙箱中通过 runner 环境变量禁用其内容/GPU 沙箱，未提升系统权限。
- 音频验证包括实际 AudioContext 状态和渲染波形的 RMS/峰值，不能替代真人试听或主观听感评价。
- axe 与 ARIA/键盘验收不能等同于完整 VoiceOver/NVDA 人工测试。
- 所有通过结论只对应上述可复现场景，不作“任何设备、任何操作都绝对无问题”的声明。
