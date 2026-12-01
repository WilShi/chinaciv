# ChinaCiv release-media and reference-tree boundary review

Measurement date: 2026-11-30 UTC
Migration update: 2026-12-01 UTC
Phase: 6C P2, review item 15
Status: **private Releases, tracked-file removal and cold-restore verification COMPLETE; push PENDING; reference submodule migration PENDING**

The private Release `chinaciv-media-v1` now exists in `WilShi/chinaciv`. The accepted MP4, derived GIF and `media-manifest.json` were uploaded; downloaded media matched the accepted byte counts and SHA-256 hashes and completed full audio/video or image decode verification. The canonical asset base is:

```text
https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/
```

The README/GALLERY links, source manifests, ignore rules and standard-library restore helpers are part of this migration batch. The tracked MP4/GIF/source-ZIP entries have been removed; real cold restores reproduced their accepted bytes, and restored copies are intentionally ignored by Git. `reference/usaciv-full` is unchanged. The source Release `usaciv-source-52b3b2c3cf18` exactly matches all 189 frozen reference files, and the upstream LICENSE hash is unchanged. No successful push, history rewrite, visibility change or public deployment has been performed, and no map-compliance claim is made.

## Reproduce the pre-migration measurements

From the repository root:

```bash
git ls-tree -r -l HEAD reference/usaciv-full reference/usaciv-source.zip docs/media
git rev-list --objects --all -- reference/usaciv-full
git rev-list --objects --all -- reference/usaciv-source.zip
git rev-list --objects --all -- docs/media
git count-objects -vH
sha256sum reference/usaciv-source.zip \
  docs/media/chinaciv-preview.gif docs/media/chinaciv-trailer-1080p.mp4
```

The machine-readable result, including blob IDs, per-path largest files, historical object counts and hashes, is `outputs/chinaciv/progress/phase6c/release-media-measurements.json` in the local evidence workspace. `git rev-list --objects` also emits trees/commits; the reported blob-only figures below were separated with `git cat-file --batch-check` rather than treating every emitted object as a file.

## Actual size and Git-history impact

| Path | HEAD files | HEAD / working-tree bytes | Historical blob versions | Loose historical blob disk bytes | Introduced in |
|---|---:|---:|---:|---:|---|
| `reference/usaciv-full` | 189 | 14,206,776 (13.55 MiB) | 188 unique blobs | 8,462,403 | `e4dd211bec4f2d61faa7b4824148eafaa2d34014` |
| `reference/usaciv-source.zip` | 1 | 8,008,568 (7.64 MiB) | 1 | 7,996,790 | `e4dd211bec4f2d61faa7b4824148eafaa2d34014` |
| `docs/media` | 22 | 17,125,739 (16.33 MiB) | 22 | 16,377,281 | `3d311fed90c4640f975583ced4899e4b92b78d54` |
| **Total** | **212 path entries** | **39,341,083 (37.52 MiB)** | **211 unique blobs across all three** | **32,836,474 (31.31 MiB)** | one content version per path |

The loose-object figures are actual sizes of the current `.git/objects/xx/…` files, not a prediction of a future packed clone. `git count-objects -vH` at measurement time reported 2,529 loose objects / 242.36 MiB for the entire repository and no packfiles; the much larger whole-repository figure also contains source caches, production JSON and prior versions unrelated to this review. There is no basis for attributing all 242.36 MiB to media.

`reference/usaciv-source.zip` is a single file; its working-tree size is 8,008,568 bytes. It is not absent. The identical HEAD and historical uncompressed totals show that these paths do not currently carry multiple old media revisions. Future edits would add further blob versions.

### Media breakdown and identities

- MP4: `docs/media/chinaciv-trailer-1080p.mp4`, **9,251,746 bytes (8.82 MiB)**, SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`, Git blob `930946ac1066ebc73db8001c4d9bb861125b150e`. This is the only tracked MP4. It is the accepted 30 fps / 900-frame trailer and was not rerendered.
- GIF: `docs/media/chinaciv-preview.gif`, **2,715,150 bytes (2.59 MiB)**, SHA-256 `c1510053358992536dc6380e604d5342823b04257bc82fb0907e30ce03d54db4`.
- The other 20 `docs/media` entries (JPEG gallery plus manifest) total **5,158,843 bytes (4.92 MiB)**.
- Upstream archive: `reference/usaciv-source.zip`, SHA-256 `52b3b2c3cf189b8ceff2376c48188db7ec88634d6a0f73ae254077ed50306314`, Git blob `deeae45bb1781fbc9159bbf319fd79eac1c560ca`.
- Current `reference/usaciv-full` tree: `388bd29761e12e9c7287f2ff909a40e8e757f0c2`; current `docs/media` tree: `fdddd94680fe690a34d49ec50e148f83d94cb4ca`.

## Migration sequence and current status

### 1. Upstream reference checkout → pinned private submodule — PENDING

After confirming the exact upstream repository/commit and that its tree, attribution and third-party data terms match the frozen snapshot, move `reference/usaciv-full` to a **private, commit-pinned submodule** or a separately archived private source repository. Record the pinned commit, tree ID `388bd29761e12e9c7287f2ff909a40e8e757f0c2`, upstream MIT license and data exclusions in `NOTICE`. A submodule is appropriate for source that needs independent history; it is not appropriate as a substitute for data/map rights review.

Verification gate: compare a fresh submodule checkout recursively with the frozen tree (including dotfiles), retain the upstream `LICENSE`, run local offline/static tests, and document that clone instructions use the authorized private source. Do not point at an unverified branch head.

### 2. Duplicate source ZIP → checksummed Release asset — RELEASE, REMOVAL AND COLD RESTORE COMPLETE; PUSH PENDING

The frozen archive is now in private Release `usaciv-source-52b3b2c3cf18` with `usaciv-source-manifest.json`. The archive and manifest were downloaded again through the Release Asset API; SHA-256, ZIP CRC and all 189 files against `reference/usaciv-full` passed. No upstream Git commit metadata exists in the archive, so the release is honestly versioned by content hash and records `upstreamGitCommit=null`, rather than guessing a commit.

`scripts/restore_upstream_source.py` restores `reference/usaciv-source.zip` through asset ID `817230118`, with exact size/SHA checks and atomic replacement. It then repeats ZIP CRC, upstream LICENSE and frozen-tree verification. Machine-readable provenance is tracked as `docs/usaciv-source-release.json`.

```bash
python3 scripts/restore_upstream_source.py
python3 -m unittest discover -s full/tests -p 'test_upstream_source_release.py' -v
```

The tracked ZIP entry is removed in this migration batch, and a real cold restore passed archive/hash/CRC/189-file verification. Push remains pending; `reference/usaciv-full` itself has not been moved or converted.

### 3. MP4 + GIF → tagged media Release — RELEASE, REMOVAL AND COLD RESTORE COMPLETE; PUSH PENDING

The immutable Release tag is `chinaciv-media-v1`; the 19 JPEG gallery files and source manifest remain in Git. MP4/GIF Release upload and round-trip integrity/full-decode verification are complete. README and GALLERY now use only the canonical tagged asset URLs, never an `untagged-*` URL. `docs/media/source-manifest.json` records the release identity and restore contract without changing the accepted media hashes or JPEG provenance facts.

`scripts/restore_media.py` uses only the Python standard library. It verifies exact expected byte counts and SHA-256 hashes, downloads into a temporary file in the destination directory, and uses `os.replace` only after successful verification. Existing valid files are idempotent success without network access; mismatched files are rejected before download unless `--force` is explicit. `CHINACIV_RELEASE_TOKEN`, `GITHUB_TOKEN` or `GH_TOKEN` can authenticate the private Release. Downloads use stable Release Asset API endpoints because Bearer authentication on private web-download URLs returned 404; cross-origin redirects strip `Authorization`. Tokens are neither command-line arguments nor logged.

From the repository root:

```bash
python3 scripts/restore_media.py
python3 -m unittest discover -s full/tests -p 'test_media_release.py' -v
```

After a successful restore, local playback and offline verification need no Release access. Existing trailer tooling retains `CHINACIV_TRAILER_MP4` for selecting the restored MP4. The 14 historical trailer assertions are separate explicit input gates, so other production assertions still run in a clean checkout. Missing media/source inputs report `INPUT_MISSING`; no zero-byte or fake substitute is used.

**Completed verification:** parent diff review; canonical tag/asset metadata checks; tracked removal; clean-input full unittest **276 tests, 0 ERROR / 0 FAIL, 118 explicit skips**; real cold restore; media tests **11/11**; source tests **3/3**; MP4 full acceptance including 900 frames, complete decode and loudness; GIF complete decode; source ZIP CRC and 189-file tree match. Evidence is under `outputs/chinaciv/progress/phase15/`, including `media-release-result.json`, `source-release-result.json`, `cold-restore-result.json`, and the missing-input/full-unittest logs.

This batch removes **19,975,464 bytes (19.05 MiB)** of MP4+GIF+source-ZIP content from the next committed HEAD while leaving **5,158,843 bytes** of gallery/manifest files in Git. The still-pending reference-tree migration would add **14,206,776 bytes** to that HEAD-only reduction. Neither figure is a Git-history size reduction.

### 4. History and visibility must be separate decisions

`git rm`, adding a gitlink or uploading Releases **does not remove old blobs from existing history**. It reduces a future shallow/HEAD checkout and working tree, but an ordinary full clone can still retrieve the original 39.34 MB of blobs. Actual `.git` shrinkage would require separately authorized history rewriting and coordinated clones, or a new repository; neither is part of this phase. Never describe a Release upload as history cleanup.

## Remaining gates and explicit non-claims

1. Parent review, tracked removal and cold-restore checks are complete. Push needs the existing classic PAT to gain `workflow` scope because the pending commits include `.github/workflows/ci.yml`; no workflow was removed to bypass the restriction.
2. The `reference/usaciv-full` submodule migration remains pending. The source ZIP Release, tracked removal and restoration are complete; no exact upstream commit or submodule target is claimed.
3. `WilShi/chinaciv` and the Release remain private. No anonymous availability, public deployment or repository-visibility change is claimed.
4. No history shrink is claimed. Existing commits and clones retain their historical blobs until a separately authorized history-rewrite/new-repository decision.
5. Public map compliance remains unfinished: DataV geometry is technical-demo data, not approved standard-map evidence. Media migration does not change source/data rights or map-review status.

Therefore item 15 is **Release/local-migration complete with push and reference-submodule work pending**, not publicly deployed, history-shrunk or compliance-cleared.
