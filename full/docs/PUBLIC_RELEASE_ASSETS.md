# ChinaCiv V2.1 public Release asset preflight

## Status and boundary

This is a reproducible **local dry run**, not a Release and not publication approval. Its current status is `held-for-rights-clearance-and-final-head-reaudit`, with `userApproved=true` only for the exact V2.1 master/preview identities approved by 文博 at 2026-12-05T06:55:00Z. That approval does not cover old media or third-party rights. No network, push, Release, repository-visibility or deployment operation is implemented or performed.

The preview MP4, video-only intermediate, original WAV and raw operational evidence are deliberately excluded from the final asset set. A successful local decode does not replace the required post-upload Release Asset API readback and full decode.

## Run locally

Requirements are Python 3, Git, real `ffprobe` and real `ffmpeg`. The Python implementation uses the standard library. Substitute the angle-bracket placeholders before running:

```bash
python3 scripts/prepare_public_release.py \
  --repository . \
  --media-dir "<media-dir>" \
  --output-dir "<output-dir>" \
  --source-head fc6a39de3373a0aa0b95e0336412b755198f5fae
```

- `<media-dir>` contains the accepted V2.1 master, `manifest.json`, `verification.json`, SRT and ASS.
- `<output-dir>` must be new or empty. A nonempty directory, file or symlink is refused. Output is built in a sibling temporary directory and moved into place only after all checks pass; there is no overwrite mode.
- `--source-head` is the explicit commit used for source archive Git blob reads. It is distinct from the media's product checkpoint, `38cfd1845eb67cf492777e11f3e16d30ed302f72`.
- The integrator must rebuild the archive and rerun all audits at the actual integrated final HEAD after accepted tooling commits. The hashes below belong only to the fixed-baseline dry run, which predates the user-approval status update; do not reuse its status-bearing manifest or verification JSON as final assets.

The tool validates the 44,213,062-byte master and SHA-256 `c449f81c0d23630b0e6b0cb1eae7b348e6b777ea372048550d6a72580acfbd05`, then uses `ffprobe -count_frames` to require 158.000 seconds, 1920×1080, 30 fps, 4,740 frames, H.264 High/yuv420p and AAC-LC 48 kHz stereo. FFmpeg must decode the complete audio and video streams with `-xerror` and empty error output. Both subtitle formats must contain the accepted 43 cues.

## Generated layout

`<output-dir>/assets/` is the bounded public/uploadable candidate set. `<output-dir>/local-release-plan.json` is local-only and contains absolute input paths, all six exact asset hashes and the pending readback checklist. `<output-dir>/evidence/` and `<output-dir>/logs/` retain local probe, decode, archive and command evidence. Raw `manifest.json`, `verification.json`, `operations.jsonl` and other source evidence are read-only inputs and are never copied into the public set.

| Final asset name | Bytes | SHA-256 |
|---|---:|---|
| `chinaciv-final-showcase-1080p.mp4` | 44,213,062 | `c449f81c0d23630b0e6b0cb1eae7b348e6b777ea372048550d6a72580acfbd05` |
| `chinaciv-final-showcase.zh-CN.srt` | 3,526 | `c989d56a9e8436547ee6569ad293fefee0b2f8d030ec4c4e1fba614808fd94e8` |
| `chinaciv-final-showcase.zh-CN.ass` | 4,803 | `ab4e8798c8f7e355947cb3fafee31c5d80bb842f25af9e226b0ad85b58bce594` |
| `chinaciv-final-showcase-verification.json` | 3,429 | `d50bfd7a9dcfa55aa66363c2d3873b9da29e847dd5d78f6c164742b4bd72254a` |
| `chinaciv-final-showcase-manifest.json` | 11,149 | `6ea4ff66c896b5c0edbbddf1acc63c85f316b8e9229269dda92917fdfa51d633` |
| `chinaciv-final-showcase-source.zip` | 43,824 | `3dc7fb63b9a61c1af622fe729d2a2616b8fcf4fff1da520d66edce1ed2eafdad` |

The public manifest lists the other five assets; the local plan additionally records the public manifest's own exact size and hash, avoiding an impossible self-referential hash.

## Source archive contract

The dry-run ZIP has 15 sorted, safe relative members: the ten capture, verification, visible-copy and storyboard/score sources identified by the accepted media manifest, plus root `LICENSE`/`NOTICE`, `full/LICENSE`, and the full package manifest/lockfile. It contains no production caches, arbitrary raw data, preview/intermediate media or operational logs.

Members are read from the explicit Git commit rather than the mutable working tree. The builder requires exactly the reviewed ten showcase sources and five support files; adding, removing or substituting a path fails even when the supplied manifest hashes are internally consistent. ZIP timestamps are fixed at 1980-01-01, file modes and compression settings are stable, and every member is read back with CRC verification. Original and archived SHA-256 values are both recorded. Four source files contain an internal default media output path at this baseline; only the exact supplied media-directory string is replaced with `out/promo-v2-final`, and those changed member hashes are explicit. Any other matched POSIX or Windows author path, credential-like value or signed URL fails the build. `CHINACIV_OUT` remains available for selecting a capture output directory.

The subsequent [portability repair](PUBLIC_MEDIA_PORTABILITY.md) replaces those four author-workspace defaults with repository-local defaults. For a post-repair source HEAD, the preflight accepts each of those four members only at its exact reviewed portable blob SHA-256 from `d661bb796e6a7fccdefeecc031b7556feaf25904`; every other source member must still match the accepted media manifest, and arbitrary mismatches fail. Records explicitly distinguish the accepted-media hash, current Git hash and reviewed portable revision. Legacy accepted-media blobs retain only the exact media-directory substitution. Rebuild the source archive from the actual final HEAD and record its real source/member hashes; do not reuse this fixed dry run's substitutions or hashes as final evidence.

## Independent local restore

Run the standard-library restore verifier against a held bundle and a new or empty output directory:

```bash
python3 scripts/verify_public_release_restore.py \
  --bundle "<bundle-dir>" \
  --output-dir "<restore-dir>" \
  --documentation-root . \
  --expected-source-head "<source-head>"
```

The verifier never reads the author input paths in the local plan and performs no network, build, browser or media-decoding operation. It copies and measures all six assets, checks the public and local descriptor inventories, requires the exact V2.1 approval identity and all six pending operations, and rejects any created/uploaded/readback/visibility claim. It also requires the earlier local master identity, probe, subtitle, public-content and complete audio/video decode summaries to be PASS with empty decode error output; this is evidence validation, not a second decode.

The source ZIP inventory must be exactly the reviewed 15 members. Traversal and noncanonical paths, duplicate names, directories, links and other non-regular files, encryption, nonfixed timestamps, CRC failures, and byte or SHA-256 mismatches are rejected before any member is written. Restored files are measured again. Static checks cover literal module, HTML and fetch targets, package/lock identity, JSON parsing and author-machine paths. Protocol-relative URLs are external targets, not application-root routes. Public documentation checks reject author-machine paths and unstable Release URLs; downloads under the final showcase tag must name one of the six allowlisted assets. These checks establish local consistency only, not remote existence or anonymous availability.

## Verification and remaining operations

The real fixed-baseline run passed exact identity, probe, complete local decode, subtitles, source CRC/readback and public path/credential scans. The minimal public summary preserves the existing 78 media checks, 43 subtitle cues, 39 visible-text snapshots and 26/26 keyframes without publishing raw evidence. Current tooling verification requires separate asset-preparation and restore discovery, root test discovery, Python compilation, a real six-asset local restore and `git diff --check`; record the actual counts and HEAD in the accompanying audit report rather than treating earlier counts as final-integrated evidence.

Run the focused and root checks with:

```bash
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_public_release_assets.py' -v
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_public_release_restore.py' -v
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test*.py' -v
python3 -m py_compile scripts/prepare_public_release.py scripts/verify_public_release_restore.py
git diff --check
```

Exact-V2.1 user confirmation is **PASS**. The following remain **PENDING**, not PASS:

1. DataV original/derived geometry and official/secondary source-cache redistribution clearance, including inherited video/screenshot obligations. The category-level evidence, derivative impact and required actions are in [PUBLIC_DATA_RIGHTS.md](PUBLIC_DATA_RIGHTS.md); its overall **BLOCK** is not legal clearance.
2. Source archive rebuild and full-history/current-tree/asset re-audit at the actual final integrated HEAD.
3. Remote repository/ref/scope and final CI verification by the authorized integrator.
4. For every uploaded asset, Release Asset API download and exact byte/SHA-256 comparison; for the master, a second complete decode of that readback.
5. After authorized publication, anonymous Release and download verification.

No successful local step clears these holds or authorizes an external mutation.
