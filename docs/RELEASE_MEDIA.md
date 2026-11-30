# ChinaCiv release-media and reference-tree boundary review

Date: 2026-11-30 UTC
Phase: 6C P2, review item 15
Status: **local measurement complete; every external/mutating migration action is PENDING**

This is an evaluation only. No file was deleted or moved, no submodule was created, no Release was created, no history was rewritten, no repository visibility was changed, and nothing was pushed. `reference/`, `docs/media/`, the README gallery, the offline application and the accepted 900-frame trailer remain in place.

## Reproduce the measurements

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

## Recommended migration sequence — all PENDING

### 1. Upstream reference checkout → pinned private submodule

After confirming the exact upstream repository/commit and that its tree, attribution and third-party data terms match the frozen snapshot, move `reference/usaciv-full` to a **private, commit-pinned submodule** or a separately archived private source repository. Record the pinned commit, tree ID `388bd29761e12e9c7287f2ff909a40e8e757f0c2`, upstream MIT license and data exclusions in `NOTICE`. A submodule is appropriate for source that needs independent history; it is not appropriate as a substitute for data/map rights review.

Verification gate: compare a fresh submodule checkout recursively with the frozen tree (including dotfiles), retain the upstream `LICENSE`, run local offline/static tests, and document that clone instructions use the authorized private source. Do not point at an unverified branch head.

### 2. Duplicate source ZIP → checksummed Release asset

Move `reference/usaciv-source.zip` to an authorized private Release named by an immutable source version, with the SHA-256 above and a small manifest containing upstream URL/commit, byte count and rights notes. Add a standard-library retrieval/verification helper before removing the tracked file. A Release is preferable to a submodule for this already-zipped archival artifact.

### 3. MP4 + GIF → media Release; keep small JPEG gallery in Git initially

Move only the 9,251,746-byte MP4 and 2,715,150-byte GIF to a versioned `chinaciv-media` Release with a SHA-256 manifest. Keep the 20 JPEG/manifest entries in Git for the first migration so README/GALLERY previews and offline browsing remain simple. Update the two playback links only after the uploaded assets are downloaded again and their hashes/decoded streams match the accepted media. Preserve `CHINACIV_TRAILER_MP4` and document a verified local media restore path so `verify_trailer.py` and offline reproduction do not silently lose coverage.

If executed later, this combination would remove **34,182,240 bytes (32.60 MiB)** from the HEAD working tree while leaving **5,158,843 bytes** of gallery files. This is a projection, not a completed reduction.

### 4. History and visibility must be separate decisions

`git rm`, adding a gitlink or uploading Releases **does not remove old blobs from existing history**. It reduces a future shallow/HEAD checkout and working tree, but an ordinary full clone can still retrieve the original 39.34 MB of blobs. Actual `.git` shrinkage would require separately authorized history rewriting and coordinated clones, or a new repository; neither is part of this phase. Never describe a Release upload as history cleanup.

## Why all execution remains pending

1. The remote has not received synchronization/migration authorization for Phase 6C; this phase explicitly forbids push and external mutation.
2. `WilShi/chinaciv` remains private. Creating public Releases, changing visibility or exposing source/media would be a separate publication decision.
3. Public map compliance is unfinished: DataV geometry is technical-demo data, not approved standard-map evidence. Source/media redistribution rights also remain source-specific as stated in `NOTICE`.
4. README/GALLERY and offline media verification currently depend on these local paths. Links and restoration tooling must be changed and validated atomically in the later authorized migration, not broken now.

Therefore item 15 is **evaluated locally with external operations pending**, not “published” or “migrated.”
