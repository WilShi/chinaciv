# ChinaCiv 宣传视频 V2 报告

## 交付定位

本次将原先偏开发验收的长视频完整改为用户视角的功能介绍与内容展示。成片共 **158 秒、13 章、43 条简体中文字幕**，以真实产品操作回答“用户能做什么、能看到什么”。保留原创合成音轨，输出 1080p30 主文件和小于 30 MiB 的完整预览。

所有交付均位于：

`/home/node/.openclaw/workspace/outputs/chinaciv/promo-v2/`

未覆盖原 `final-showcase/video/`，未发送预览，未 push、部署或创建 Release。

## 旧内容移除

- 旧 41 条字幕全部替换，不做旧字幕拼接或同义改写。
- 用户可见文案不再包含同一 HEAD、稳定 ID、内部字段、空值编码、线性原值、坐标轴术语、哈希、缓存、像素比率、渲染预算、开发画廊、性能诊断、许可或反复防御性声明。
- `gallery-performance` 不再打开艺术画廊或诊断页，改为在产品地图上切换人口、GDP、地形、土地覆盖与城市人口主题，并进行地图浏览。
- `sources-boundaries` 不再打开来源/边界页，改为全国地图探索与品牌收束。
- 上述两个名称仅作为内部场景 ID 保留，以减少管线改动；显示标题、字幕、操作和画面均为新版用户内容。
- 移动端侧栏改为“移动探索 / 地图 · 搜索 · 城市 / 随时随地 / 发现你的下一站”，不再显示技术验收文字。
- 没有为宣传增加防御性技术字幕。产品自身界面中的来源、年份和指标口径说明保持原样，没有修改生产 UI 或数据。

## 每章新文案

### 1. 从全国地图开始探索

- ChinaCiv 中华方略图
- 拖动、缩放，一张地图尽览全国风貌
- 输入地名，快速找到你关心的城市
- 选择苏州或深圳，开启城市探索

### 2. 切换主题，发现区域差异

- 切换 GDP、人口、地形等主题，发现区域差异
- 拖动数值范围，聚焦你关心的区域
- 点选地形类别，地图与小地图同步呈现

### 3. 土地覆盖，看见绿色分布

- 打开土地顾问，认识森林、农田与水体
- 切换树木覆盖，观察城市周边的绿色分布
- 放大地图，细看土地覆盖与地形变化

### 4. 资源地图，点出更多细节

- 打开资源图层，发现能源与矿产分布
- 按类型筛选，让关注的资源清晰可见
- 点击地图点位，查看资源详情

### 5. 走进城市，多维比较

- 点击城市，查看资源、人口背景与官方指标
- 切换比较维度，认识城市的不同侧面
- 对照人口规模与城市指标，发现更多细节

### 6. 阅读城市人口背景

- 打开城市人口页，阅读第七次人口普查内容
- 展开年龄与教育分组，查看人口结构
- 对照省份与全国，理解人口流动背景

### 7. 用图表发现城市关系

- 多维筛选与散点对照，让数据关系一目了然
- 调整坐标、颜色与点大小，换角度观察城市
- 搜索并筛选，表格与图表同步更新
- 导出 CSV，把感兴趣的发现带走
- 点选城市，让图表发现回到地图

### 8. 图纳阅读，连接地理知识

- 翻开图纳，浏览指标、资源与地理知识
- 检索地震事件，按年份与震级缩小范围
- 浏览资源与设施目录，找到感兴趣的条目
- 按名称查找机场，规划下一次地图探索

### 9. 顾问报告，读懂区域经济

- 打开经济顾问，浏览全国与区域指标
- 进入全国报告，查看 GDP 排行与城市亮点
- 从报告返回顾问，继续切换关注主题

### 10. 保存视角，分享发现

- 复制当前视角链接，邀请朋友一起探索
- 生成分享图，把当前视角分享给朋友
- 带回地图，调整视角后继续探索

### 11. 手机探索，随时出发

- 手机上也能随时探索
- 触控拖动地图，搜索并选择城市
- 打开城市人口页，掌上查看普查内容

### 12. 主题回顾，发现更多视角

- 从人口到经济，换个主题再看中国
- 从地形到土地覆盖，每层都有新发现
- 选择感兴趣的视角，开始你的探索

### 13. ChinaCiv 中华方略图

- 从一座城市，到一片山河
- 每一次点击，都是新的发现
- ChinaCiv 中华方略图 · 换个视角，探索中国

## 实现范围

- `full/web/dev/final-showcase/storyboard.json`：完整新版分镜、43 条字幕和移动端侧栏文案。
- `full/tests/render_final_showcase.mjs`：绑定 `parallel/promo-v2` 与产品基线，改用真实产品场景；输出新目录和文件名；生成主文件、预览、字幕和分镜；恢复时逐场景校验分镜版本，并支持显式重录指定场景。
- `full/tests/test_promo_v2_content.mjs`：逐场景功能检查、27 组禁用文案规则、单行长度与时序检查、全局重叠检查、品牌结尾检查，以及 storyboard／录制结果／ASS／SRT 的逐条一致性检查。
- `full/tests/verify_final_showcase.py`：主文件和预览的完整媒体验收，并将内容验收结果写入最终 manifest。
- 未修改生产 JSON、raw/cache、其他产品模块、根 README/PARITY、CI 或 Release 配置。渲染器同时确认生产 JSON 字节和受保护产品输入无差异。

## 实际执行命令

在 `full/` 下执行：

```bash
export CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/promo-v2
node tests/render_final_showcase.mjs
```

恢复过程使用同一输出目录，并通过 `CHINACIV_FINAL_RESUME_FROM=$CHINACIV_OUT/render-result.json` 复用已接受场景。每次恢复均检查场景标题、功能、时长、画面类型和全部字幕与当前分镜一致。最终为修正首章末尾对账，显式执行了：

```bash
CHINACIV_FINAL_RESUME_FROM=$CHINACIV_OUT/render-result.json \
CHINACIV_FINAL_RECAPTURE=national-search \
node tests/render_final_showcase.mjs
```

最终交付文件上重新执行：

```bash
node --test tests/test_promo_v2_content.mjs
python3 tests/verify_final_showcase.py
npm run check:js
git diff --check
```

结果：

- 内容测试：**1/1 通过**；73 行自定义可见文案、43 条 ASS 与 43 条 SRT 全部一致，重叠为 0，最大字幕显示宽度为 40。
- JavaScript 语法：**280/280 文件通过**。
- 独立媒体验收：**76/76 检查通过**。
- Chromium：真实 `Page.startScreencast` 录屏；桌面 1920×1080，移动端独立 390×844 触控录屏。
- 所有场景均通过源帧覆盖、源帧差异和编码帧数检查；最终 4,740 帧中 4,713 帧不同，最长连续相同帧仅 3 帧（0.1 秒），没有用重复帧凑时长。
- 主文件和预览均完成音视频全程解码，零错误；无黑帧。
- 13 个场景末尾 UI/地图对账全部通过，最大平均 RGB 差值 6.047（阈值 12）；相邻场景均 visibly different。
- 真实 Shanghai CSV 和 1600×900 分享 PNG 下载内容通过检查。
- 完整操作日志、失败修复记录和最终恢复信息保留在输出目录的 `render*.log`、`operations.jsonl` 与 `render-result.json`。

## 最终媒体

### 主文件

`chinaciv-promo-v2-1080p.mp4`

- 44,851,284 字节（42.774 MiB）
- SHA-256：`4367bb5324273f07442ebf335f01c91435e2165a48056578690ca4cf4b609837`
- 158.000 秒，4,740 帧，1920×1080，30/1 fps
- H.264 High / yuv420p，faststart
- AAC-LC，48 kHz，双声道，158.000 秒
- 烧录简体中文字幕；另附 `subtitles.ass` 与 `subtitles.zh-CN.srt`
- 响度：−16.20 LUFS integrated，−3.00 dBTP

### 完整预览

`chinaciv-promo-v2-preview.mp4`

- 6,667,203 字节（6.358 MiB），低于 30 MiB
- SHA-256：`d73efeac0ef274329ed4cbde3814bfa0046d71e6a6fbfbf019f424ea8ebad268`
- 158.016 秒容器时长，4,740 帧，960×540，30/1 fps
- 完整内容、完整字幕和音轨，全程解码通过，faststart
- 仅保存在本地，未发送

### 审查材料

- `storyboard.json`、`manifest.json`
- `content-verification.json`、`content-verification.log`
- `verification.json`、`verification.log`
- `render-result.json`、`operations.jsonl`、`render*.log`
- `verification-frames/`：13 章各 midpoint/end，共 26 张关键帧
- `evidence/scenes/`：13 张最终场景证据
- `evidence/downloads/`：真实 CSV 与分享图
- `work/`：各场景真实源帧、时间戳、拼接清单和分段视频

## 限制与后续审查

- 土地覆盖等内容只展示产品已有范围，字幕没有暗示全国数据已经完成；应用中的年份、来源和口径仍以实际界面为准。
- 移动端为 Chromium 390×844 触控视口录屏，不代表实体手机或多浏览器矩阵测试。
- 自动验收覆盖文案、时序、解码、黑帧、异常空白帧、重复帧、字幕像素、UI/地图对账和下载内容；26 张关键帧已供主流程继续进行人工文案与画面终审。
- 预览未被发送，主流程可在审查后自行决定是否交付。
