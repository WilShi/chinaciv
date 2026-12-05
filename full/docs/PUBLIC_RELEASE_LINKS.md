# ChinaCiv public-release guide cross-link review

## Scope and current status

Baseline: `d90e75419e345cb71773165c4e45022cc5cfd1c1` on `parallel/public-release-links`; the worktree was clean before editing.

This batch is limited to `docs/OPEN_SOURCE.md`, `docs/RELEASE_MEDIA.md`, `tests/test_public_docs.py`, and this report. Both current documents now link to [PUBLIC_RELEASE_ASSETS.md](PUBLIC_RELEASE_ASSETS.md) and describe it as a local six-asset dry-run/preflight. A successful local preflight is not a created Release, an approved upload, or publication approval.

At the batch baseline, the V2.1 preview had been delivered but confirmation was pending. Post-baseline update: 文博 approved the exact V2.1 content and visual presentation at 2026-12-05T06:55:00Z, so the approval-aware preflight uses `userApproved=true`; this does not cover old media or clear third-party rights. DataV/source-cache redistribution rights and the exact final-HEAD reaudit remain release gates. Remote repository state, connectivity, scopes, CI, Release availability, upload/readback, and anonymous access remain unverified or pending as applicable. DataV is not an approved standard map; public map deployment remains separately gated.

## Regression coverage

`tests/test_public_docs.py` now requires both current documents to link the asset guide with local-preflight wording. The asset guide and this report are included in the existing public-document local-link, internal-path, and common-secret checks. Focused assertions retain the guide's explicit approval hold and no-external-mutation boundary without banning legitimate historical private-at-the-time evidence.

## Verification

| Check | Result |
|---|---|
| `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest tests.test_public_docs -v` | 25/25 PASS |
| `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest tests.test_public_release_assets -v` | 18/18 PASS |
| `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test*.py' -v` | 58/58 PASS |
| `git diff --check` | PASS |

Local link checks make no network requests. No browser rerun was performed for this documentation-only batch. Local test results do not establish remote Actions, Release, download, visibility, or authentication state.

## Remaining external gates

1. Clear DataV geometry and official/secondary source-cache redistribution rights, including inherited media obligations.
2. Rebuild and reaudit the source archive, current tree, full history, and final assets at the actual final integrated HEAD.
3. After rights clearance, verify the target repository/ref, token scopes, remote CI, and authorized publication sequence.
4. Verify every Release Asset API readback, the uploaded master's full decode, anonymous access, and the maintainer-audited external pull-request flow before announcing publication.

This batch does not access the network, run a browser, send media or messages, push, create or upload a Release, change visibility, deploy, or authorize any external mutation.
