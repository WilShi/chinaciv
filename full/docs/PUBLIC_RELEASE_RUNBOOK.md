# ChinaCiv GitHub 公开发布编排 runbook

## 目的、边界与当前结论

本 runbook 描述 `WilShi/chinaciv` 的**静态、可测试、非执行**发布编排。生成器只读取本地 CI、六资产 dry-run、权利盘点和既有只读预检证据，再写一份本地 JSON；它不包含网络客户端、凭证处理、push、Release、visibility、branch-protection 或部署实现。

当前计划必须为 `status=BLOCKED`、`ready=false`、`readyForExternalMutation=false`：

- 精确 V2.1 内容/视觉确认是独立 **PASS**，只绑定已确认的 master/preview 身份，不清除第三方权利。
- 整个仓库/历史、数据与媒体公开再分发权利仍为 **BLOCK**。权利盘点是项目证据，不是法律意见。
- 实际 integrated final HEAD 的历史、当前树和资产重审计为 **PENDING**。
- 最新 GitHub 只读预检为 **BLOCK**：TLS 未进入 HTTP，认证、仓库身份与 `repo`/`workflow` scopes 未核验；`UNKNOWN` 不等于 `MISSING`。
- 私有推送、远程 CI、Release、六资产 API 回读、上传后完整 decode、公开设置、分支保护、外部 PR 流程和匿名验收均未执行。

不得删除或绕过 CI，不得 force push、改写历史或删除 `main`。共享 README、`.github/workflows/ci.yml`、生产 JSON/raw/cache/reference 和 `docs/DATA_SOURCES_FULL.md` 不属于本 lane 的可写范围。主 worktree 的受保护文档必须保留其未暂存修改和指定 SHA-256，不得 stage/reset/stash/overwrite。

相关证据：

- [公开开源状态](../../docs/OPEN_SOURCE.md)
- [Release 媒体状态](../../docs/RELEASE_MEDIA.md)
- [六资产本地 preflight](PUBLIC_RELEASE_ASSETS.md)
- [公开数据/媒体权利盘点](PUBLIC_DATA_RIGHTS.md)

## 离线生成与 focused tests

在分配的 worktree 根目录运行。`WORKSPACE` 是该 worktree 上两级的工作区；所有输入均只读，`generated-plan.json` 必须不存在，符号链接和覆盖写入会被拒绝。每次执行都要选择一个新的独立输出目录，不得覆盖 fanout 或既有审计证据；执行前替换下面的 `<new-publication-plan-audit>` 占位。

```bash
REPO="$(git rev-parse --show-toplevel)"
cd "$REPO"
WORKSPACE="$(cd "$REPO/../.." && pwd)"
OUT="$WORKSPACE/outputs/chinaciv/publication/final-audits/<new-publication-plan-audit>"
test ! -e "$OUT"

PYTHONDONTWRITEBYTECODE=1 python3 scripts/plan_github_publication.py \
  --workflow .github/workflows/ci.yml \
  --asset-plan "$WORKSPACE/outputs/chinaciv/publication/asset-preflight-main-fc6a39d/local-release-plan.json" \
  --rights-inventory "$WORKSPACE/outputs/chinaciv/publication/rights-inventory-v21-approved-96df281/inventory.json" \
  --github-preflight "$WORKSPACE/outputs/chinaciv/publication/fanout/github-preflight/evidence.json" \
  --output "$OUT/generated-plan.json"

PYTHONDONTWRITEBYTECODE=1 python3 -m unittest -v tests.test_github_publication_plan
git diff --check
```

生成器只使用 Python 标准库。输出是确定性的，不包含当前时间、token、cookie、本地媒体输入路径或“已发布”声明。`inputs` 与 `ci.workflowSha256` 绑定本地证据；哈希绑定不代表相应 gate 已通过。

`ready` 表示包括最终匿名验收在内的全部证据 gate 已为 PASS，不是开始外部变更的授权。`readyForExternalMutation` 在此静态产物中始终为 false。不得手改 `ready` 或删除 `unsatisfiedGates`；应以新的真实证据重新生成并验证计划。

## CI check 名称来源

生成器直接解析实际 `.github/workflows/ci.yml` 的顶层 `jobs`：

1. 必须存在 `python`、`node`、`browser` job，且 workflow 必须同时监听 `push` 和 `pull_request`。
2. job 有 job-level `name` 时使用该显示名，否则使用 job ID；step 名称绝不能冒充 required-status context。
3. 所有实际 runnable job 都进入 `ci.requiredChecks`，新增 job 不得被静默漏掉；核心三个 job 是额外最低要求。
4. 远程 CI、分支保护和最终 Actions 核验必须复用同一份 `ci.requiredChecks`，不能各自猜名字。

当前真实 CI 产生的必需 check 为 `python`、`node`、`browser`。CI 改动后必须重新观察实际 check 并重新生成计划；不能删 CI 来规避缺失的 `workflow` scope。

## 不可绕过的顺序与 gate 规则

`steps` 是严格线性 DAG：除第一步外，每步 `dependsOn` 必须恰好是上一步骤；每步还必须包含三个全局 gate：`exact-v21-user-approval`、`public-redistribution-rights`、`final-integrated-head-reaudit`。每步记录 `mutationCategory`、`externalMutation`、`requiredGates`、`unsatisfiedGates` 和 `producesGates`，且 `performed=false`。

只有上一依赖已经产生对应证据且全部 `requiredGates=PASS`，该步骤才可由后续获授权执行者考虑执行。任一权利 `BLOCK`/非 PASS、依赖缺失或证据不符都使计划不可 ready。生成器和 focused tests 会拒绝删除全局 gate、跳过前序证据、调换顺序或伪造 ready/status。

只读预检生产器的真实成功状态是 `READY`，不是 `PASS`。生成器只在网络/HTTP、认证身份、精确私有仓库、`main`、authenticated API push grant，以及实测 `repo`/`workflow` scope 字段全部为肯定证据时，才把两个远程输入 gate 映射为内部 `PASS`；`READY` 与任一字段矛盾时保持 `PENDING`，显式 `BLOCK` 仍为 `BLOCK`。精确 V2.1 批准还必须同时在 scope 中声明 `V2.1` 和第三方权利边界，其他版本或泛化批准不能通过。

| 顺序 | Step ID / mutationCategory | 必须留下的结果 |
|---:|---|---|
| 1 | `01-readonly-github-preflight` / `read-only-network` | 有限 GET 重新确认网络/TLS、认证身份、目标 repo、私有状态、默认 `main`、push grant，以及实测 classic PAT `repo` + `workflow`。遇 TLS/401/429/5xx 停止，不循环重试。 |
| 2 | `02-nonforce-push-private-main` / `git-push-non-force` | 仓库仍私有时执行非 force 的 `git push origin full-version:main`；non-fast-forward 即停。远程 HEAD 必须等于审计后的 `{finalHead}`。 |
| 3 | `03-verify-remote-head-and-ci` / `read-only-network` | 对该精确 commit 的 `push` Actions run 和 check runs 回读；所有实际 required checks 必须 completed/success，其他 commit、stale、skipped 或 neutral 结果不算。 |
| 4 | `04-create-release-and-upload-six-assets` / `release-write` | 在 `{finalHead}` 创建非 draft/non-prerelease 的 `chinaciv-final-showcase-v1`，上传恰好六个最终资产；不上传 preview、video-only、WAV 或原始操作证据。 |
| 5 | `05-release-asset-api-readback` / `read-only-network` | 按 tag 读取 Release，经 Release Asset API `Accept: application/octet-stream` 下载全部六项；精确集合、完整字节数和 SHA-256 全部一致。不得用本地源文件或浏览器结果替代。跨 host redirect 不转发凭证。 |
| 6 | `06-full-decode-uploaded-master` / `local-media-validation` | 对步骤 5 的 API-readback MP4（不是本地输入）执行 `ffmpeg -v error -xerror`，完整 map/decode 视频与音频到 EOF；exit 0 且错误输出为空。 |
| 7 | `07-public-visibility-issues-metadata` / `repository-settings-write` | 仅在前面全部通过后设 `visibility=public`、`private=false`、`has_issues=true`，写清晰 description/topics 并 GET 回读。源码公开不授权公开地图部署。 |
| 8 | `08-protect-main` / `branch-protection-write` | 用计划中的 GitHub payload 配置并回读 `main` 保护；只对配置做负向核验，不对 `main` 实际尝试 force-push/deletion。 |
| 9 | `09-verify-external-pr-human-review` / `pull-request-review-write` | 用明确授权的外部测试账号/fork 和有界 PR 验证贡献流程；无人工审核、自审核或 required checks 未绿时不得合并。不得 admin bypass 或临时削弱保护；人工测试 PR 留证据后关闭，不制造空合并。 |
| 10 | `10-final-anonymous-verification` / `anonymous-read-only-network` | 无凭证验证公开 clone、README 全部媒体/链接、Release 和六资产下载、Actions/finalHead；全部通过后才可交付真实 URL。API 写成功不是发布完成证明。 |

## 六资产与 final-HEAD 身份

固定基线 dry-run 的稳定资产名称和身份如下。它们用于当前静态计划，**不是**跳过 final-HEAD 重建的理由：

| Asset | Bytes | SHA-256 |
|---|---:|---|
| `chinaciv-final-showcase-1080p.mp4` | 44,213,062 | `c449f81c0d23630b0e6b0cb1eae7b348e6b777ea372048550d6a72580acfbd05` |
| `chinaciv-final-showcase.zh-CN.srt` | 3,526 | `c989d56a9e8436547ee6569ad293fefee0b2f8d030ec4c4e1fba614808fd94e8` |
| `chinaciv-final-showcase.zh-CN.ass` | 4,803 | `ab4e8798c8f7e355947cb3fafee31c5d80bb842f25af9e226b0ad85b58bce594` |
| `chinaciv-final-showcase-verification.json` | 3,429 | `d50bfd7a9dcfa55aa66363c2d3873b9da29e847dd5d78f6c164742b4bd72254a` |
| `chinaciv-final-showcase-manifest.json` | 11,149 | `6ea4ff66c896b5c0edbbddf1acc63c85f316b8e9229269dda92917fdfa51d633` |
| `chinaciv-final-showcase-source.zip` | 43,824 | `3dc7fb63b9a61c1af622fe729d2a2616b8fcf4fff1da520d66edce1ed2eafdad` |

生成器要求输入仍是 `local-dry-run-not-a-release`、保持发布 hold、包含恰好六个有序资产和六个 PENDING API-readback 行，并逐行核对 bytes/SHA-256。它还要求 master 的 post-upload decode 为 PENDING，source archive 明确要求 final-HEAD rebuild。

在实际 integrated final HEAD，必须重建 source archive、更新 status-bearing manifest/verification，重做 history/tree/asset/rights/credential/size/media 审计。若任一资产身份改变，用新的六资产 plan 和权利证据重新生成发布计划；不得沿用旧哈希。`assetContract.sourceHead` 记录资产输入的精确 commit，而 `target.fixedBaseCommit` 只记录本 lane 基线；两者都不能自动充当 `target.finalHead`。

## 分支保护契约

步骤 8 的 payload 是面向 GitHub branch-protection API 的 machine contract，关键点为：

```json
{
  "required_status_checks": {
    "strict": true,
    "contexts": ["python", "node", "browser"]
  },
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": false,
    "required_approving_review_count": 1,
    "require_last_push_approval": true
  },
  "enforce_admins": true,
  "restrictions": null,
  "required_conversation_resolution": true,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "lock_branch": false
}
```

`contexts` 必须以生成时实际 CI 为准；上表只是当前结果。`restrictions=null` 与 `lock_branch=false` 保持正常外部贡献路径，不代表放宽 PR、人工 review 或 CI 要求。配置后必须回读各项设置并验证外部 fork PR 流程。

## 最终匿名验收与停止条件

最终验收使用无凭证的新环境/目录：

- `git clone --no-local https://github.com/WilShi/chinaciv.git` 成功，`origin/main` 和 Release tag 均指向 `{finalHead}`。
- 匿名读取 `main/README.md`，所有公开图片、视频和链接均可达，不依赖本地 workspace、私有地址或签名 URL。
- Release 页面和六个稳定下载 URL 均可匿名访问；再次核对六项完整 bytes/SHA-256。
- 匿名 Actions 证据显示精确 final HEAD 的所有 required checks 成功。
- 外部 PR 仍需至少一位维护者人工批准和绿色 required checks 才能合并。

出现权利 BLOCK/REVIEW、媒体身份或批准范围不符、TLS/401/429/5xx、scope 未核验、non-fast-forward、CI 失败/过期、资产集合/字节/SHA 不符、decode 错误、保护配置不符或匿名验收失败时，立即停止并保留脱敏日志与 exit code。不得循环重试、重跑已占用的 full-input/browser 工作、改写历史、降低断言或绕过 gate。
