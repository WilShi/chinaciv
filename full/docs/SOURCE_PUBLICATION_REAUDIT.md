# 源码公开最终 HEAD 重审计与整改报告（2026-12-06）

## 范围

- 所有者决定：[公开发布所有者决定记录](../../docs/OWNER_PUBLICATION_CLEARANCE.md)（按原样公开源码仓库；视频 Showcase Release 暂缓）。
- 本报告记录设公开前的凭据、大文件与历史重审计及整改证据。原始证据 JSON 保留在执行者工作区 `outputs/chinaciv/publication/source-publication-2026-12-06/`（不在仓库内）。

## 审计工具与执行

- 新增 `scripts/audit_publication_head.py`（标准库、只读、脱敏输出）与 `tests/test_publication_head_audit.py`（9 项 focused 测试）。
- 命令：`python3 scripts/audit_publication_head.py --output-dir <工作区证据目录> --head HEAD --dispositions docs/publication/credential-dispositions.json`
- 内容 HEAD：`05a72f8656ebcd5b201e66c45098d710109df88c`
- 覆盖：当前树 1,449 个文件；历史全部 2,799 个 blob（约 521 MB）逐一流式扫描。

## 发现与整改

1. **过期第三方签名下载 URL（当前树 + 历史）**
   - `full/web/data/sources.json`、`full/data/cache/wri_power/manifest.json`、`full/data/cache/worldcover_2021/manifest.json` 含过期 presigned S3 URL（X-Amz-Expires=3600，2026-11/12 取得）与 S3 listing continuation-token。
   - 整改（`193cc59`）：新增 `pipeline/core/provenance.py` 的 `redact_signed_url`，应用于 `catalog.py` 生成器；对三个冻结文件做保持字节格式的脱敏（保留 URL 结构、无害 provenance 参数、哈希与取得时间），凭据参数值替换为 `REDACTED`。
   - 历史中 34 个被取代 blob 不改写（runbook 禁止改写历史）；逐条复核并登记于 [credential-dispositions.json](../../docs/publication/credential-dispositions.json)（精确 object ID、理由、复核人）。全部为过期第三方下载凭据，非所有者凭据，不可再利用。
2. **扫描器误报修正（`167a26a`）**：官方影像按目录级判定（不再误报文件名含 census 的展示截图）；assigned_secret 要求值含数字（排除函数名误报）；合成夹具识别窗口扩大并保留逐条上下文供复核。
3. **测试修复（`427add8` 及后续）**：Phase 5Y GDP 图例过期断言更新为当前产品文案（保留指标年份与来源行分离的断言意图）；Phase 5AA 500 失败文案断言更新为当前产品文案「人口普查数据加载失败」（与 Phase 5BC 约定一致，保留 failed 状态、错误元素与 null 数据断言）；4 个依赖 playwright 的注册测试在纯 Python 环境改为显式 `INPUT_MISSING` SKIP，符合 TESTING.md 干净检出哲学；CI node/browser job 安装依赖后仍真实执行。README 权利段落保留测试要求的「当前整体仍为 **BLOCK**」守卫短语，并链接所有者决定记录。

## 结果

- 状态：**PASS**（0 blocking；76 条合成夹具 review 项；34 条已复核接受的过期签名 URL 历史项）。
- 大文件边界：无 tracked TIFF、无官方 NBS/普查影像、无 node_modules/.venv/__pycache__、无超过 100 MB 文件。
- 权利状态：源码公开 = OWNER_CLEARED（所有者风险接受，第三方许可未清理）；公开生产地图部署 = BLOCK（不变）。

## 本地验收（本执行环境）

- 根测试：125 OK（venv Python 3.13，pandas 3.1.1）。
- full 测试：391 OK（168 项 INPUT_MISSING skip，干净检出输入范围）。
- `pipeline check`：12 pass / 0 fail（7 skip）。
- `test:js`、`check:js`（283/283）、`test:http`（129 请求全 200）：PASS。
- Phase 5Y 真实 Chromium：68/68 断言通过（browser 149.0.7827.55）。
- 远程 CI 以推送后的真实 GitHub Actions runs 为准；本地结果不替代远程 CI。

## 剩余事项

- 视频 Showcase Release：暂缓（所有者决定二）；母版找回或重建并重新验收后补做。
- 外部账号 PR 人工审核验证（runbook 步骤 9）：待第二账号条件具备后执行。
- 最终推送 HEAD 复核：本报告提交后在最终内容 HEAD 重跑审计并在工作区留存证据；其后的记录性提交仅含文档变更。
