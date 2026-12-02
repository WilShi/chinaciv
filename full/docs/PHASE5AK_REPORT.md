# Phase 5AK — deterministic deploy/source archives and unpacked acceptance

## Current Phase 5AL recovery note

The sections below preserve the original Phase 5AK historical run. Its in-workspace clean-JS PASS had an ancestor-package limitation: the source ZIP omitted `package.json`/`package-lock.json`, so npm could use the author's ancestor `full/package.json`. With external output, the scheduler instead observed the real failure **22/23**, `npm error Missing script: "test:js"`; that was a source-archive self-containment defect, not an optional-data lifecycle failure.

The bounded recovery adds the two real existing npm manifests to `SOURCE_ITEMS` and required source inventory, checks their exact bytes in both deterministic builds, and adds a negative missing-manifest test below a `test:js` ancestor. Package tests now pass **7/7**. Browser acceptance asserts extracted-root manifest/script/lock identity and invokes `npm --prefix <extracted-root> run test:js` with recorded cwd/status/log, rather than relying on ancestor discovery.

The real external browser-downloaded extraction now passes clean pipeline **12 PASS / 26 INPUT_MISSING SKIP / 0 FAIL**, focused package **7/7**, complete JS **119/119 + MP4 component**, and syntax **192/192**, followed by Phase 5AK Chromium **53/53** and independent media **4/4**. Current evidence is under `outputs/chinaciv/autonomous/phase5al-recovery-writer/phase5ak/progress/phase5ak/`; see `PHASE5AL_REPORT.md` for RED references and recovery scope. No dependency version, production JSON, application JS, raw/cache/reference input or public deployment changed.

## Scope and accepted baseline

- Accepted starting commit: `d457e6784239c87c446ebc850fbfb2d26778072b` (Phase 5AJ).
- The only pre-existing worktree change was the protected root `docs/DATA_SOURCES_FULL.md`, SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`; it was not edited or staged.
- This is a bounded local package/download/extraction/subpath phase. No push, deployment, Release, visibility change, production JSON edit, raw/cache/reference edit, public origin, or public-map compliance claim is included.

## Current-code before evidence

The untouched commit was copied to a temporary directory and `python3 -m pipeline package` was run twice there. The old 2026-11-27 artifacts in the development tree were not reused.

- Outer builds: 107 entries each, SHA-256 `de7f3b1761da3cbc64d856357c1266f1522210e1a0f1fa9f64b5897bdada30a9`, byte-identical.
- Source builds: 500 entries each, SHA-256 `906272ec9e9b0d9ac0d70a7acd93106c710d7b53739e5df01c2dd49f66232817`, byte-identical.
- Both before archives passed CRC; complete entry inventories, order, timestamps, modes, sizes and CRCs are in `out/progress/phase5ak/before/`.
- The tracked 1440×900 `web/og-image.png` (SHA-256 `d7983f0c9ae25a3e2d2199b3ad62beae592dd57f6d9a0292dc56aeccc89ecdd6`) was absent from both archives. A fresh outer extraction served at `/nested/chinaciv/` returned HTTP 404 and Chromium 149 image decode raised `EncodingError`.
- Public `LICENSE` and `NOTICE` both returned HTTP 404. The public archive intentionally contained no `dev/` entries.
- The baseline nested application itself rendered successfully (34 provinces, three extension groups, 1,408 sampled canvas colours). The baseline Help download already worked: suggested filename `chinaciv-source.zip`, 9,742,046 bytes, SHA-256 equal to the independently built source archive. Thus no source-download defect was invented or claimed; Phase 5AK adds the missing real acceptance around it.

## Bounded changes

- `pipeline/package.py` retains the default command and artifact names while adding `CHINACIV_PACKAGE_OUT` and `package --output-dir` for isolated builds.
- Only `web/og-image.png` is exempted from the existing PNG/JPEG exclusion. Raw/cache/restricted images remain excluded.
- `web/LICENSE` preserves the existing `full/LICENSE` bytes; `web/NOTICE` preserves the existing root `NOTICE` bytes. Almanac About links to both with relative URLs and states that code MIT licensing does not relicense data, geometry or media.
- Archive audit rejects inventory drift, missing required assets, duplicate/unsorted/unsafe paths, non-fixed timestamps, non-0644 modes, CRC failures, dev/raw/cache/build pollution, non-whitelisted images, nested source-tree ZIPs, secret-like names/content and public source-tree absolute paths.
- Phase 5AJ's old missing-source probe now verifies an explicitly supplied current outer ZIP, or clearly reports `PRE_PACKAGE` when running only the development server. Its focus assertions follow the two new real About links. The Phase 5AJ historical report remains unchanged.
- `package.json` and the existing CI workflow register the focused package and real packaged-Chromium commands.

## Package and clean-input acceptance

`tests/test_phase5ak_package.py`: **6/6 PASS**. It builds twice into independent temporary output roots, compares outer and source ZIP bytes, audits complete expected inventories and metadata, compares every entry with current source/site bytes, checks all 17 production JSON files, extracts outer/source independently, and compares the embedded source ZIP with the independent build. Fault tests cover tampered inventory, missing OG/required assets, dangerous/absolute/backslash paths, duplicates, unsorted entries, metadata drift, cache/node_modules/old ZIP/secret/private-key pollution, restricted JPGs and public dev pollution.

The browser acceptance downloads `chinaciv-source.zip` through the real Help link and extracts that downloaded file, not a pre-positioned source ZIP. From that extracted source tree:

- `python3 -m pipeline check`: exit 0; **12 PASS / 0 WARN / 26 explicit INPUT_MISSING SKIP / 0 FAIL**. The skips name excluded raw/cache/interim inputs; none is a converted failure.
- `python3 -m unittest tests.test_phase5ak_package -v`: **6/6 PASS**.
- `npm run test:js` without an installed source-tree `node_modules`: **113/113 PASS**, plus the existing MP4 muxer component command.
- Direct `node --check` over downloaded `web/` and `tests/`: **188/188 PASS**.

## Real Chromium acceptance

`tests/phase5ak_acceptance.mjs`: **52/52 PASS** in Chromium **149.0.7827.55**.

- A newly extracted outer archive is served from a separate root at `/nested/chinaciv/`; the development `web/` directory is not served as public evidence.
- Home, Sources, Nanjing City View Landcover and tree-share lens deep links pass, including Reload and exact Back/Forward restoration. Protected Taiwan, Nanjing `ne-1159151385`/`320100`, Ningbo `ne-1159149925`/`330200`, and `100000_JD` semantics remain present.
- Real canvas pixels, the South China Sea inset, all 17 production JSON requests, relative paths, OG HTTP 200/PNG decode/1440×900/nonuniform pixels, license readability, zero unexpected console/page errors and zero failed required requests are asserted. External source navigation is locally intercepted; no external URL is requested.
- Desktop and 390×844 Help downloads both complete with suggested filename `chinaciv-source.zip`, actual HTTP 200 and `application/zip`, nonempty bytes, valid CRC and SHA-256 exactly equal to the current outer archive's embedded source ZIP.
- The downloaded and extracted source tree is served separately under `/download/chinaciv/web/`. All nine Art Gallery renderer sections complete; light control changes real pixels and Reload restores the same canvas. Trailer reaches its real 900-frame/30 fps ready state, keyboard scrub changes the frame/time, the existing MP4 self-test passes, and a deliberate missing-input response produces a visible isolated error. No full MP4 rerender is claimed.
- Mobile checks cover Help download reachability and actual download, Almanac Sources/About navigation, license links, the map inset and no horizontal overflow.

Four quality=90 JPEGs are written only after all 52 assertions pass. `tests/phase5ak_media_audit.mjs` runs in another Chromium process and passes **4/4** decode/hash/bytes/dimension/nonblank/nonuniform/final-state/final-frame/visible-text/root/archive/distinctness checks. The four SHA/byte fingerprints, decoded-pixel fingerprints, UI states and URLs are all distinct. Paths and final hashes are in untracked `out/progress/phase5ak/phase5ak-media-audit.json`.

## Full required verification and regressions

- `npm run test:js`: **113/113 PASS**; `npm run check:js`: **192/192 PASS**; `npm run test:http`: **113/113 PASS**.
- Full `python3 -m pipeline check`: **16 PASS / 0 WARN / 0 SKIP / 0 FAIL**. Root pipeline check: PASS. Root MVP unittest: **15/15 PASS**.
- Independent isolated regressions: Phase 5AJ **115/115 + 4/4 media**, Phase 5AE **98/98 + 4/4**, Phase 5AD **66/66 + 7/7**, Phase 5AI **172/172 + 4/4**, shared Phase 5AC **250/250 + 4/4**. Total: **701/701 Chromium assertions and 23/23 media-audit assertions**.
- All browser outputs are isolated below `out/progress/phase5ak/`; historical reports and screenshots are not overwritten.
- Final two-build archive hashes, input-preservation comparison and delivery evidence are stored outside Git under `out/progress/phase5ak/`. Generated ZIPs, extraction trees, reports and JPEGs are not committed.

## Explicitly not verified here

Canonical/OG/share absolute public-origin URLs, public deployment, public map approval/compliance, nationwide WorldCover, full reference parity, non-Chromium browsers, real screen readers and a full device/accessibility matrix remain open. The OG asset is packaged and decodable, but no `og:image` absolute metadata or public URL is invented. The source package supports clean-input checks and the included generated app; a complete offline source rebuild still requires the separately obtained documented caches.
