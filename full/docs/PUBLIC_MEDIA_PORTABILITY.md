# ChinaCiv public media tooling portability

## Scope

This local repair starts from fixed baseline `96df2815828b26f44b8d8c5721b3a2c052b61187`. Four final-showcase tools now default to the ignored repository-relative `out/promo-v2-final` directory, derived from each script's location rather than the process working directory. An explicit `CHINACIV_OUT` still takes priority.

The standalone trailer verifier now reports a missing MP4 before importing Pillow. Existing-input FFprobe, FFmpeg and Pillow acceptance checks are unchanged. A standard-library-only regression exercises the missing-input path with site packages disabled.

No media bytes, media manifests, product UI, production JSON, raw/cache/reference data, storyboard content, package configuration or CI configuration were changed. No browser run or media render was performed.

## Preserved clean-clone evidence

The independent clean-clone audit at `d90e75419e345cb71773165c4e45022cc5cfd1c1` ran 312 full-package tests: 176 passed, 134 were explicit input-missing skips and two failed. Those failures were the four author-workspace output defaults and Pillow being imported before the trailer missing-input recovery. The root suite separately ran 55 tests: 53 passed and two errored because the declared pandas dependency was unavailable. Those errors remain dependency limitations, not reasons to skip or weaken data assertions.

The one-time Python and npm dependency installations failed on network/TLS errors. They were not retried. These historical results are evidence for this repair, not a claim that a post-repair full clean clone is green.

## Focused verification

- `tests.test_phase6a` and `tests.test_media_release`: 18 ran, 18 passed, zero failures and zero skips.
- `node --check`: all three changed JavaScript modules passed.
- Python compilation: both changed Python media verifiers passed, with bytecode directed outside the worktree.
- Real `python3 -S` missing-trailer subprocess: expected exit code 1, exact `INPUT_MISSING` JSON status and restore recovery retained, with no traceback or module-import error.
- `git diff --check`: passed.
- Author-workspace path scan: zero matches across 299 Python/JavaScript files under `full/pipeline` and `full/tests`.

The complete post-repair clean-clone suite, npm/browser lanes and combined final integration were not run here. npm and browser verification remain dependency-limited.

## Remaining release gates

This report is not publication approval. Exact-V2.1 user confirmation has since been recorded; it does not clear third-party rights. DataV geometry and source-media redistribution rights clearance and a full re-audit at the actual integrated final HEAD remain required. The authorized integrator must still complete final browser/CI verification and remote repository, ref and credential-scope checks.

After an authorized upload, every Release asset still requires API readback with exact byte and SHA-256 comparison, a second complete decode of the master, and anonymous Release/download verification after publication. No network access, push, Release, deployment, visibility change or external message was performed for this repair.
