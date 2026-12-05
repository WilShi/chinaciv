# ChinaCiv public-release orchestration runbook

## Purpose and current status

This runbook defines a **static, testable publication sequence** for `WilShi/chinaciv`; it does not execute that sequence. The repository's current public-redistribution inventory remains **BLOCK**, the exact final integrated HEAD still requires revalidation, and GitHub network/authentication/scopes, remote CI, Release upload/readback and anonymous access remain pending. Exact-V2.1 user content/visual approval is a separate recorded gate, not third-party permission or evidence of a created Release.

The machine plan is deliberately not ready while any right is `BLOCK`/`REVIEW` or any verification is `PENDING`. It performs **No network or external mutation**: no push, Release creation/upload, visibility change, branch-protection update, deployment, publisher contact or CI bypass.

Related evidence and boundaries:

- [Public open-source status](../../docs/OPEN_SOURCE.md)
- [Release media status](../../docs/RELEASE_MEDIA.md)
- [Six-asset local preflight](PUBLIC_RELEASE_ASSETS.md)
- [Public data and media rights inventory](PUBLIC_DATA_RIGHTS.md)
- [Release restore verification](PUBLIC_RELEASE_ASSETS.md#verification-and-remaining-operations)

## Generate the static plan

Run from a clean checkout with Python 3. The generator uses only the standard library and reads the real `.github/workflows/ci.yml`, the public rights report and a held `local-release-plan.json` produced by the existing asset preflight.

```bash
python3 scripts/plan_github_publication.py \
  --repository . \
  --asset-plan "<local-release-plan.json>" \
  --output "<output-dir>/generated-plan.json"
```

The output must be new; existing files and symlink outputs are refused. The generated JSON contains input SHA-256 values, not author paths or credentials. It records the candidate source HEAD but leaves `finalIntegratedHead=null` until the actual final HEAD is audited. Deterministic generation is not a local test, remote CI, rights-clearance or Release result.

Run focused regression checks with:

```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest tests.test_github_publication_plan -v
git diff --check
```

## Gates before any external write

1. **Exact V2.1 approval:** confirm the approved master/preview SHA-256 pair and its content/visual-only scope. Old or subsequently changed media need their own review.
2. **Final HEAD and local acceptance:** rebuild the six assets at the actual final integrated HEAD; repeat full-history/current-tree credential, rights and large-file checks; run full-input Python, JS, syntax, HTTP, contracts, root MVP, direct Chromium and media acceptance. Do not rewrite history to hide findings.
3. **Third-party rights:** resolve every `BLOCK` and `REVIEW` item for original inputs, derivatives, Git history, screenshots and video. These classifications are project evidence decisions, not legal advice. DataV is not an approved standard map; source publication and public map deployment remain separate decisions.
4. **Protected working-tree boundary:** preserve the original unstaged `docs/DATA_SOURCES_FULL.md` modification and required SHA-256. Never stage, reset, stash or overwrite it for publication. Production JSON/raw/cache/reference changes require an explicit data task.
5. **Read-only GitHub preflight:** after rights clearance and final local verification, freshly verify connectivity, authenticated identity, `WilShi/chinaciv`, private visibility, default branch `main`, remote refs, push permission, and classic PAT `repo` plus `workflow` scopes. TLS failure before HTTP is a network blocker, not proof that a scope or permission is missing. Never delete or weaken CI to bypass workflow permission.

## Ordered publication sequence

The generated `steps` array is the authoritative dependency graph. Every step has `dependsOn`, `mutationClass`, `externalMutation`, `status` and concrete verification requirements. A static plan never marks a step completed.

| Order | Step ID | Required result |
|---:|---|---|
| 1 | `final-head-reaudit` | Rebuild/reaudit assets and complete all local product, history and media gates at the final HEAD. |
| 2 | `rights-clearance` | Explicitly resolve all third-party source, derivative, history and embedded-media holds. |
| 3 | `github-readonly-preflight` | Verify target/ref/private state, credentials/scopes and push grant without external writes. |
| 4 | `nonforce-push-full-version-to-main` | While still private, non-force push `full-version:main`; read back remote `main` and require the audited final HEAD. |
| 5 | `remote-ci-verification` | Observe the pushed commit's actual GitHub Actions run and require every job derived from the workflow: currently `python`, `node`, `browser`. Local green results do not substitute. |
| 6 | `create-release-and-upload-six-assets` | Create `chinaciv-final-showcase-v1` at that verified commit and upload exactly the six stable assets. Exclude preview, video-only, WAV and raw operational evidence. |
| 7 | `release-asset-api-readback-and-full-decode` | Use the Release Asset API to download all six assets and compare exact bytes/SHA-256 with final-HEAD regeneration; fully decode the downloaded master MP4 audio/video using FFmpeg `-xerror`. |
| 8 | `public-visibility-and-issues` | Only after all preceding gates pass, make the repository public, enable issues, and set accurate description/topics. Do not deploy the map automatically. |
| 9 | `main-pr-review-and-branch-protection` | Require PRs, at least one approving human review and the actual `python`/`node`/`browser` checks; forbid force-push and branch deletion while keeping external contributions usable. |
| 10 | `anonymous-public-verification` | Without credentials, verify the repository, public clone, README images, Release/downloads, all six byte/SHA identities and Actions; confirm external PRs still require maintainer approval before merge. |

## Release and asset contract

The target is `https://github.com/WilShi/chinaciv/releases/tag/chinaciv-final-showcase-v1`. The six names are stable:

1. `chinaciv-final-showcase-1080p.mp4`
2. `chinaciv-final-showcase.zh-CN.srt`
3. `chinaciv-final-showcase.zh-CN.ass`
4. `chinaciv-final-showcase-verification.json`
5. `chinaciv-final-showcase-manifest.json`
6. `chinaciv-final-showcase-source.zip`

The static generator checks that the held local plan contains exactly these assets and a six-row pending Release Asset API checklist with matching byte/SHA-256 identities. It also requires a pending post-upload full-decode operation for the master. These checks validate planning metadata only; they do not hash or decode the upload and never turn a local dry run into a Release.

## Branch protection and outside contributors

Apply protection only after the remote checks really exist on the pushed final commit. The machine plan's `branchProtectionPlan` requires:

```json
{
  "branch": "main",
  "requirePullRequest": true,
  "requiredApprovingReviewCount": 1,
  "requiredChecks": ["python", "node", "browser"],
  "allowForcePushes": false,
  "allowDeletions": false
}
```

The generator derives `requiredChecks` from runnable jobs in the current workflow and fails if any of `python`, `node` or `browser` disappears or if push/pull-request CI triggers are absent. A newly added runnable job is included rather than silently omitted. Always use the check names actually produced by GitHub when configuring protection.

The final anonymous audit must confirm the public repository and Release are genuinely reachable, clone/download contents match, README media links work, Actions are green, and an outside PR cannot merge without maintainer review and required checks. An API write response alone is not proof of publication.

## Failure handling

Preserve raw logs and exit codes. Do not loop TLS, 401, 429 or 5xx retries, replay completed builds, weaken assertions, delete CI, rewrite history or publish around a rights blocker. If a deterministic plan/harness defect appears, add an exact regression test and repair only the scoped generator/test; product, data, media and remote results remain separate evidence.
