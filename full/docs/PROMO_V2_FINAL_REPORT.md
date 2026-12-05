# ChinaCiv 宣传视频 V2.1 本地验收报告

## 当前状态

- 产品素材基线：`38cfd1845eb67cf492777e11f3e16d30ed302f72`（`full-version`）。
- 主视频与 20 张最终 JPEG 均由这一产品检查点重新采集；后续文档和验收脚本提交不改变产品界面。
- 43 条中文字幕及 26 张中间／结尾关键帧已逐条、逐帧审查通过。
- **已获得文博对当前 V2.1 版本的最终内容与视觉确认（2026-12-05T06:55:00Z）。该确认不适用于旧版，也不替代第三方权利或其他发布门槛。未上传 Release、未 push、未改变仓库可见性。**
- 用户确认证据：`outputs/chinaciv/parallel/integration/final-public/v2-final-delivery-7350e03/user-approval.json`。

## 本轮实际修复

- 能源与资源顾问不再显示阶段编号、原始 `value=null`、内部 JSON 文件名或原始字段说明。
- 资源详情的省份简称映射为自然中文名称，例如 Three Gorges Dam 显示“湖北省”。
- 中间帧 DOM／Canvas 文本采样改为在执行跨中点操作之前进行，避免先关闭顾问再采样而漏掉视频实际画面。
- 新增能源顾问和资源记录的真实 Chromium 文案审查；资源记录同时断言中文省份名。
- 截图和视频的预期文案随有意文案变更精确更新，未删除场景或放宽产品断言。

## 视频证据

- 主文件：`outputs/chinaciv/promo-v2-final/chinaciv-promo-v2-final-1080p.mp4`
- SHA-256：`c449f81c0d23630b0e6b0cb1eae7b348e6b777ea372048550d6a72580acfbd05`
- 44,213,062 bytes；158.000 秒；1920×1080；30 fps；4,740 帧；H.264 High / yuv420p；AAC-LC 48 kHz 双声道。
- 飞书预览：`outputs/chinaciv/promo-v2-final/chinaciv-promo-v2-final-preview-1080p.mp4`
- 预览 SHA-256：`902e8dce829cc5584a2ebfbdd36d97be710211ca9f3f2cc3a9422884d8fd0d4d`
- 预览 11,979,423 bytes（约 11.42 MiB），完整时间线、完整解码、faststart。
- 独立媒体验收 78/78：主文件与预览完整解码、精确帧数、音轨、字幕同步、黑帧、重复帧、场景画面／地图对账、CSV 与分享 PNG、响度和真峰值均通过。
- 内容验收：43/43 字幕，39/39 DOM 与 Canvas 文本快照，27 条禁用文案规则零命中。
- 视觉验收：26/26 关键帧通过；证据为 `outputs/chinaciv/parallel/integration/final-public/v2-final-media-38cfd18/visual-review.json`。

## 截图与组合回归

- `docs/media/showcase/`：20 张 quality=90 JPEG，5,689,247 bytes；每张来自同一产品检查点。
- 独立 Chromium 图片审计 211/211：解码、非空、差异性、关键文本区域、像素／UI／地图哈希、零控制台及请求错误、逐场景复现通过。
- 组合 JavaScript 270/270，另含 MP4 测试；语法 283/283；HTTP 129/129；数据契约 16 PASS / 0 WARN / 0 SKIP / 0 FAIL；根测试 31/31。
- 直接公开文案浏览器审查 16 个状态、27 条规则通过。
- `docs/DATA_SOURCES_FULL.md` 始终保持未暂存，SHA-256 为 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`；生产 JSON 未修改。

## 验收路径与保留项

- 最终媒体证据：`outputs/chinaciv/parallel/integration/final-public/v2-final-media-38cfd18/`
- 初次文案漏检和两次验收脚本问题的日志、退出码及中间产物均保留，没有作为成功结果复用。
- 曾发生一次内容报告尚未生成即启动独立媒体验证的编排错误；修正顺序后独立验证完整通过，原始失败日志保留。
- 用户视频确认已经获得；GitHub 外部写入仍须完成第三方权利清理、最终 HEAD/完整测试、网络与凭据范围、远程 CI 和资产回读。已知 TLS 与发布权利审查事项不因本地媒体或用户内容确认通过而消失。
