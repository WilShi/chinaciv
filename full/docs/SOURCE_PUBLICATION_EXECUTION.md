# ChinaCiv 源码公开发布执行报告（2026-12-06/07）

## 决策与范围

- 所有者决定：[公开发布所有者决定记录](../../docs/OWNER_PUBLICATION_CLEARANCE.md)（2026-12-06T15:36:18Z）：按原样公开源码仓库（所有者 clearance，第三方权利风险由所有者承担并披露）；视频 Showcase Release 暂缓。
- 本报告记录所有者批准路径的执行证据。原始证据保留在执行者工作区 `outputs/chinaciv/publication/source-publication-2026-12-06/`（不在仓库内）。

## 执行序列与证据

1. **只读预检**：READY（2026-12-06T15:40:05Z–15:40:12Z），见[预检报告](SOURCE_PUBLICATION_PREFLIGHT.md)。
2. **最终 HEAD 重审计与整改**：见[重审计与整改报告](SOURCE_PUBLICATION_REAUDIT.md)。设公开前在 `766ef80bcfc5ea1e8d91ba77394517f0b2799808` 复核：PASS（当前树 1,450 文件；历史 2,811 blob / 约 522 MB 全扫描；0 blocking；76 条合成夹具 review 项；34 条过期第三方签名 URL 历史项经逐条复核接受，登记于 [credential-dispositions.json](../../docs/publication/credential-dispositions.json)）。
3. **测试整改提交**：`427add8`（Phase 5Y 过期断言 + 纯 Python 环境 INPUT_MISSING 门控）、`f38bae3`（Phase 5AA 失败文案 + README BLOCK 守卫短语）、`96e7610`（5al/5au/5ag/5aj/5t/6b 过期文案与契约对齐，含 5aj 改为按真实目录模型断言、6b 503 失败态按顾问错误边界断言）、`766ef80`（5AL 捕获内容规格对齐当前故障文案）。
4. **非 force 推送**：`acaa7fb → e69cb0c → 96e7610 → 766ef80`，全部 fast-forward，未改写历史。
5. **远程 CI**：run `47675410975` @ `766ef80` — python / node / browser 三个 required check 全部 success（browser 含全部真实 Chromium lane 与独立 JPEG 审计）。本地 macOS 与 Linux CI 的平台差异（系统字体回退、JPEG 编码器跨进程字节差异、像素饱和度边际）以 CI 为权威；本地结果不冒充远程 CI。
6. **设公开**（2026-12-06T17:1xZ）：`gh repo edit` visibility=public、has_issues=true、description 与 10 个 topics；GET 回读 private=false、visibility=public、default_branch=main。
7. **匿名验收（无凭据）**：
   - `git clone --no-local https://github.com/WilShi/chinaciv.git` 成功，HEAD=`766ef80`。
   - 仓库页、Actions run 页、两个既有 Release 页匿名访问均 200。
   - 31 个 README 媒体与关键文档 raw 目标全部 200（含 20 张 showcase JPEG、LICENSE、NOTICE、权利清单、所有者决定记录）。
   - 4 个 Release 资产匿名下载 URL 全部 200；`restore_media.py` 匿名恢复 trailer（9,251,746 B）与 preview（2,715,150 B）并通过精确 SHA-256；`restore_upstream_source.py` 匿名恢复 usaciv-source.zip（189 文件，SHA-256 `52b3b2c3cf18…`）并通过冻结参考树逐文件校验。
   - 匿名 API 速率限制（60 次/小时）曾在测试中造成临时 403；配额重置后复验通过。这是临时配额，不是权限缺失。
8. **社区文件**：三个 Issue 表单、PR 模板、行为准则、安全政策在位（test_public_docs 验证）；GitHub 私密漏洞报告已由维护者启用（本次执行，GET 回读 enabled=true）。
9. **分支保护**：本报告提交并通过 CI 后，按 runbook 契约配置 main 保护（required checks python/node/browser、strict、1 次人工审核、dismiss stale、last-push approval、enforce_admins、禁止 force push 与删除、conversation resolution），GET 回读核验；不对 main 实际尝试 force push。

## 暂缓事项（所有者决定）

- `chinaciv-final-showcase-v1` 六资产 Release：暂缓；已验收母版不在本执行环境。母版找回或重建并重新验收后，按 runbook 步骤 4–6 补做。现有文档不声称该 Release 已存在。
- 外部账号 PR 人工审核验证（runbook 步骤 9）：待第二账号条件具备后执行；不制造自审核或空合并。
- 公开生产地图部署：仍为 **BLOCK**。DataV 不是获批标准地图；部署需合规输入与适用中国地图审核，与源码公开是两个决定。

## 状态摘要

- 源码仓库：**PUBLIC**（<https://github.com/WilShi/chinaciv>）。
- 权利状态：**OWNER_CLEARED**（所有者风险接受并披露；第三方许可未清理）。
- 视频 Showcase Release：**HELD**。公开地图部署：**BLOCK**。
