# 源码公开直播只读预检报告（2026-12-06）

## 范围与边界

- 所有者决定：[公开发布所有者决定记录](../../docs/OWNER_PUBLICATION_CLEARANCE.md)（按原样公开源码仓库；视频 Showcase Release 暂缓）。
- 本报告是所有者批准执行路径第 1 步（只读网络预检）的证据摘要。原始 `evidence.json` 与脱敏身份输入保留在执行者工作区 `outputs/chinaciv/publication/source-publication-2026-12-06/github-preflight/`（不在仓库内）。
- 只读执行：未进行 push、Release、visibility、分支保护或部署操作；不绕过、不删除 CI。

## 执行

- 命令：`python3 scripts/github_readonly_preflight.py --identity-file <工作区身份文件> --output-dir <工作区证据目录>`
- 执行时本地 HEAD：`7915d3ebeceee41caafa99102dbeaeb0d6663d1a`
- 开始 / 完成：2026-12-06T15:40:05Z / 2026-12-06T15:40:12Z

## 结果：READY（blockers 为空）

| 检查 | 结果 |
|---|---|
| 匿名 GET github.com | 200 · CONNECTED |
| 匿名 GET api.github.com | 200 · CONNECTED |
| 匿名 GET repos/WilShi/chinaciv | 404 · 公开前私有，符合预期 |
| gh 认证身份 | WilShi（keyring，classic PAT） |
| 认证仓库 API | fullName=WilShi/chinaciv · default=main · visibility=private · permissions.push=true · admin=true |
| X-OAuth-Scopes | repo=SATISFIED · workflow=SATISFIED（user/repo 响应头一致，无冲突） |

## 结论

步骤 1 通过。后续按所有者批准的顺序执行：最终 HEAD 重审计 → 本地测试 → 非 force 推送 → 远程 CI 全绿 → 设公开 → 匿名验收 → 分支保护。权利 gate 以所有者 clearance 记录为证据；第三方许可未清理的事实已在决定记录中如实披露，公开源码不授权公开地图部署。
