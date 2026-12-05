# ChinaCiv public-release documentation remediation

## Scope and finding

Baseline: `d4a6b4cf06c551130d5de05d30dfefa70d47d9c4` on `parallel/public-release-docs`; the worktree was clean before editing.

This batch is limited to `docs/RELEASE_MEDIA.md`, `tests/test_public_docs.py`, and this report. It changes documentation and regression checks only. It does not modify product code, media, production data, source caches, reference trees, package/CI configuration, README, or Gallery.

`docs/RELEASE_MEDIA.md` mixed valid historical migration evidence with obsolete current-private wording. The remediation separates the 2026-11-30/2026-12-01 checkpoint from the current public-release status without rewriting the historical record.

## Current status and preserved history

At the original batch baseline, the current section recorded that the V2.1 preview was delivered and passed local technical/content review, but 文博 confirmation remained pending. Post-baseline update: 文博 approved the exact V2.1 content and visual presentation at 2026-12-05T06:55:00Z; this does not cover old media or third-party rights. No V2.1 push, Release creation, asset upload, or visibility change has occurred. Remote visibility, Release availability, and token scopes have not been freshly verified, and this batch made no GitHub network request.

DataV/source-cache redistribution rights and an exact final-HEAD reaudit remain gates. A public repository with maintainer-audited external pull requests is the authorized post-confirmation goal, not an accomplished fact. DataV is not an approved standard map, and public map deployment remains separately gated. See [OPEN_SOURCE.md](../../docs/OPEN_SOURCE.md) and [GALLERY.md](../../docs/GALLERY.md).

The historical section retains the old Release tags, asset ID `817230118`, media/archive SHA-256 values, frozen-tree ID, private-at-the-time Release Asset API readbacks, decode checks, cold restores, and pending-at-the-time migration state. Those facts do not assert current remote visibility or a standing private policy. Details remain in [RELEASE_MEDIA.md](../../docs/RELEASE_MEDIA.md).

## Regression coverage

`tests/test_public_docs.py` now includes both `docs/RELEASE_MEDIA.md` and this report in public-document secret/path and local-link checks. Focused tests require the current V2.1 confirmation, no-remote-mutation, unverified-remote, rights, final-audit, public-goal, and map-boundary statements. Structural assertions reject unqualified current-private policy while explicitly preserving legitimate historical private-at-the-time evidence and asset identities.

The initial focused run at the unchanged baseline passed **17/17** tests. That baseline public-doc run had no failures; the later source-suite invocation and whitespace failures are listed separately below. Final post-change results are recorded below.

## Verification

| Check | Result |
|---|---|
| Initial `python3 -m unittest tests.test_public_docs -v` | 17/17 PASS |
| Post-change `python3 -m unittest tests.test_public_docs -v` | 22/22 PASS |
| `python3 -m unittest discover -s tests -v` | 37/37 PASS |
| `python3 -m unittest discover -s full/tests -p 'test_media_release.py' -v` | 11/11 PASS |
| Root-directory source-release discovery | Import ERROR: `pipeline.core` unavailable outside `full/`; see corrected rerun |
| `full/`: `python3 -m unittest discover -s tests -p 'test_upstream_source_release.py' -v` | 3 run: 2 PASS, 1 explicit `INPUT_MISSING` SKIP |
| Initial `git diff --check` | 3 trailing-whitespace errors in metadata lines |
| Corrected `git diff --check` | PASS after removing the whitespace |

The first source-release command was run from the repository root and failed during test import, before any test executed, because that suite expects the `full/` package context. No assertion was weakened or skipped to address it. The corrected rerun from `full/` passed its two applicable tests; the retained/restored archive test reported the expected explicit `INPUT_MISSING` skip because the frozen source archive is absent. That skip is not counted as archive verification. The initial whitespace check likewise found three metadata-line errors; those lines were corrected without changing their content before the passing rerun.

Local link checks do not make network requests. No browser rerun was performed or required for this documentation-only batch. Local test results do not establish remote Actions, Release, download, visibility, or authentication state.

## Remaining external gates

1. Resolve DataV geometry and official/secondary source-cache redistribution rights, including inherited media obligations.
2. Reaudit the exact final HEAD and final V2.1 assets, including credentials, privacy, size, rights, hashes, archives, and full decode.
3. Only after rights clearance, recheck GitHub connectivity, target repository/ref, token scopes, and remote CI before the authorized push/Release/public sequence.
4. Verify Release Asset API readbacks, uploaded-media decode, anonymous access, public clone, and the maintainer-audited external PR flow before announcing publication.

This batch does not push, create or upload a Release, change visibility, deploy, send messages, rewrite history, or claim that any external gate has been cleared.
