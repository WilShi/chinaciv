# ChinaCiv Phase 5F additive ESA WorldCover report

Date: 2026-11-27
Branch: `full-version`
Verified baseline: `7cdf006448b7387f17cb1393394273fb7df81827`
Scope: one auditable batch adding **Anhui and Shanghai** to the existing Phase 5B Jiangsu/Zhejiang ESA WorldCover 2021 pipeline. This is not national land cover, new county statistics, rail OD, a trailer rerender, deployment or a completed game.

## Batch selection, network, licence and cost assessment

The starting tree had only the approved, uncommitted root `docs/DATA_SOURCES_FULL.md` edit. Its SHA-256 stayed `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`. Phase 5D/5E geometry and all earlier work were retained. Initial free disk was about 25 GiB on the workspace filesystem and 10 GiB on the overlay; memory available was about 11 GiB.

Before downloading, exact province-polygon/3°-tile rectangle intersections were evaluated from the three frozen official S3 index pages. Candidate Anhui/Shanghai uses seven tiles, of which five already existed in the Phase 5B cache. The combined four-province plan therefore requires nine tiles but only **two new downloads / 247,734,748 bytes**, rather than the previously documented roughly 10.42 GiB national candidate set. The resulting cache is **857,954,717 bytes**, well below the existing 4 GiB hard budget. The first production world build took **309.7 s** and wrote a 593 kB `land_cover.json`.

Official S3 HEAD returned HTTP 200 with the indexed content length and byte-range support. The ESA data-access page, CC BY 4.0 page and DOI `10.5281/zenodo.7254221` were also reachable. The product remains **ESA WorldCover 10 m 2021 v200 / algorithm V2.0.0**, EPSG:4326/WGS 84, CC BY 4.0. Embedded TIFF metadata and the published 11-class legend were checked for both new files. Attribution remains **© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium**.

### Newly acquired source bytes

| File | Exact request and final URL | Retrieved UTC | Bytes | SHA-256 |
|---|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N27E114_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N27E114_Map.tif` | 2026-11-27T22:52:10+00:00 | 114,368,904 | `69d46093251324a1b6e90b4f31411de94a9023cfde407f69776dd0daef0a95ee` |
| `ESA_WorldCover_10m_2021_v200_N30E114_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N30E114_Map.tif` | 2026-11-27T22:52:21+00:00 | 133,365,844 | `75377b6fec2dde3ad3bcea6e1c3c67af2f6ca50443bee23f1ac8e268c699d6c3` |

The cache has **13 files**: nine GeoTIFFs, three frozen S3 index XMLs and `manifest.json`; the manifest has 12 source entries (nine tiles plus three indexes). Manifest SHA-256 is `12d6e35d1b408a98dbce983311c1a4b15d9b51aa25d6e9842860ff2f34e86b4b`. Raw GeoTIFFs remain local-only under the existing gitignore; exact URLs/hashes and derived data are committed.

All nine tile contributions were recomputed. `N27E114` contributed 36,445 clipped samples and `N30E114` 892,756. The other per-tile matched-sample counts are: `N27E117` 1,008,613; `N27E120` 944,499; `N30E117` 2,073,600; `N30E120` 1,088,269; `N33E114` 469,660; `N33E117` 1,141,661; `N33E120` 185,850. Their original SHA-256 values remain, respectively: `53f6bd53…6f3dbf`, `300d4337…f7f66`, `2ecba0b3…7426`, `f3859c80…c814`, `5d3f1c50…7f5f`, `942dd097…0007`, `adf847a8…43e`. Full hashes are in `land_cover.json`, `sources.json` and the cache manifest.

## Actual coverage and additive batch semantics

The production rule is unchanged: source pixel centres whose global 10 m raster row and column indices are divisible by 25, nominally 250 m spacing, clipped by exact province polygons and assigned to the existing 25 km hex grid. Equal sample-count shares are an approximate area proxy, not geodesic polygon area, a full 10 m census or administrative-city area. DataV GCJ-02 technical geometry is still used directly with ESA WGS84; the offset is not silently corrected.

| Measure | Phase 5B baseline batch | Phase 5F Anhui/Shanghai batch | Combined actual scope |
|---|---:|---:|---:|
| Province polygons | Jiangsu, Zhejiang | Anhui, Shanghai | Shanghai, Jiangsu, Zhejiang, Anhui |
| Exact intersecting tiles | 7 | 7 (5 reused + 2 new) | 9 |
| Covered cells | 192 | 134 | **282** |
| Valid samples | 4,588,441 | 3,252,912 | **7,841,353** |
| Matched samples | 4,588,441 | 3,252,912 | **7,841,353** |
| No-data samples / no-data-only cells | 0 / 0 | 0 / 0 | **0 / 0** |

Forty-four cells receive samples from both batches. Consequently total covered cells grow by **90**, not by 134. Total land/water covered cells are **248/34**; **14,358** other grid cells remain null. Province-owned covered-cell counts are Shanghai 4, Jiangsu 62, Zhejiang 66 and Anhui 84; other covered cells are water/unowned or have a different same-cell province owner. These counts are not province area claims.

`land_cover.json` is version 2 / `partial_phase_5f`. `batches.phase5b_jiangsu_zhejiang` retains every original cell aggregate. Its canonical cell-map SHA-256 is exactly `557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468`. `batches.phase5f_anhui_shanghai` stores the new province contribution. For every one of the 14,640 grid positions, tests recompute total class counts and matched/no-data accounting as the exact sum of the two batches. Measured class zero remains distinct from null/outside coverage; source class 0 is excluded from valid denominators. Pasture and forest subtypes are not invented, and permanent water class 80 does not replace ETOPO/Natural Earth semantics.

Combined class-sample totals are: tree 2,984,358; shrub 5,878; grass 358,029; cropland 2,977,743; built-up 809,374; bare/sparse 105,202; snow/ice 0; permanent water 573,527; herbaceous wetland 27,242; mangroves 0; moss/lichen 0. Zeros are actual sampled class counts inside this scope, not substitutes for missing coverage.

## UI and protected interactions

- Land advisor now reports actual four-province scope, per-province cell counts, both batches, the two new tile hashes and the net 90-cell/3,252,912-sample expansion. The same 11 classes and real tree-share lens remain.
- City View uses current scoped wording and exact source aggregates for Shanghai, Hefei, Nanjing and Ningbo. Outside coverage stays null.
- The Almanac reads the eager `world.land_cover.coverage` summary, so lazy optional-data initialization cannot crash startup. Source bibliography still has 22 entries and all exact URLs/hashes.
- English `Shanghai` retains the pre-existing same-name **province** search behavior; Chinese `上海` opens the city used for this batch's City View check. Hefei and the protected Nanjing/Ningbo English city searches remain verified. No search-ranking rewrite was made in this stage.

| City | Stable ID / reviewed adcode | Cell | Valid samples | Tree share |
|---|---|---:|---:|---:|
| Shanghai | `ne-1159151605` / `310000` | 8885 | 34,908 | 0.13323593 |
| Hefei | `ne-1159149793` / `340100` | 8753 | 35,660 | 0.20504767 |
| Nanjing | `ne-1159151385` / `320100` | 8635 | **35,721** | **0.36692702** |
| Ningbo | `ne-1159149925` / `330200` | 9373 | **34,859** | **0.56349865** |

All four cells are independently recomputed from source pixels in focused Python tests. Nanjing/Ningbo IDs, adcodes, cells, values, Chinese/English search, map framing and City View paths did not regress. Admin coverage remains **333/333 prefectures and 2,819/2,842 counties**, with 23 real gaps and 3,152 emitted features. `world.county=-1`, `world.counties=[]` and statistical `counties.json=[]` remain. Ningbo–Zhoushan port throughput remains a separate 1,377,090,000-tonne record with coordinates/x/y/cell/province null and zero port glyphs; the Ningbo city point is not used as the port. Trade/rail OD remains `empty_phase_1` with no routes/zones. The 900-frame trailer remains 9,251,746 bytes with SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c` and was not rerendered.

## Observed verification

Commands ran from `full/`. Counts below are from this Phase 5F working tree, not inherited reports.

| Check | Actual result |
|---|---|
| Online WorldCover fetch/process | PASS; two new real S3 responses, exact bytes/UTC/URLs/hashes; nine-tile COG/licence/index validation. |
| `python3 -m pipeline build world --force` | PASS in 309.7 s; nine tile sample totals above. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**, plus the two existing NOTE empty contracts. |
| Focused Python: Phase 5A–5F + physical + required cities + ports | **55/55 PASS** in 51.853 s; zero failures/errors/skips. Includes four-city direct source-pixel recomputation and exact baseline-cell digest. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **86/86 PASS**, including focused acceptance and browser smoke modules. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0; component check only, no render. |
| `node tests/phase5f_acceptance.mjs` | **44/44 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Desktop/mobile Chinese and applicable English search, real map framing, City View, land advisor/lens, admin/trade/port guards all pass. |
| Delivery JPEG decode/nonblank/color checks | **7/7 PASS** using PIL actual decode; five 1440×900 desktop and two 390×844 mobile images; quality 90 requested in the passing Chromium capture. |
| Offline rebuild and immutable-input audit | **PASS**, 2026-11-27T23:14:00–23:20:23Z, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 292.6 s and again returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All 13 WorldCover cache files, 4 root raw files, 192 reference files, the root document and trailer were also unchanged. |

The old full 127-test Python and 232-assertion browser suites were not unnecessarily rerun. Phase 5F instead ran the 55 related Python tests and 44 focused real-Chromium assertions. `reference/` and root `data/raw/` have zero diff. No root MVP files were changed.

### Failures found and resolved honestly

1. The first acquisition wrapper used unsupported shell `pipefail` and exited before any request/cache change; rerunning under `bash` succeeded. This did not produce or claim source data.
2. The first contract run failed one new checker assertion because it treated matched-cell `no_data_samples=0` as if it should be null. The production semantics are correct: unmatched is null; matched with no no-data is 0. The checker was fixed and the complete contract rerun is green.
3. The first Chromium attempt exposed a real startup bug in the new Almanac text: it accessed lazy `data.land_cover` before injection. It produced **0 assertions / 0 JPEG**. The text now reads `world.land_cover.coverage`; subsequent startup and interaction checks pass.
4. A later acceptance attempt made the incorrect assumption that English `Shanghai` must select the city rather than the existing same-name province. It stopped at 12/13 and wrote no JPEG. The test now verifies the preserved province behavior and separately verifies the Shanghai Chinese City View plus other English city paths. The final run is the 44/44 result above.

## Delivery JPEGs and evidence

All files are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/` and were written only after all 44 Chromium assertions passed:

- `phase5f-landcover-desktop.jpg` — actual Land advisor, four-province totals and additive batch evidence.
- `phase5f-shanghai-cityview.jpg` and `phase5f-hefei-cityview.jpg` — new source-backed city-anchor land-cover tabs.
- `phase5f-nanjing-cityview.jpg` and `phase5f-ningbo-cityview.jpg` — protected cities with unchanged exact values.
- `phase5f-mobile-shanghai.jpg` and `phase5f-mobile-ningbo.jpg` — 390×844 mobile City View and interaction acceptance.

`phase5f-delivery.json` records full paths, dimensions, byte counts and SHA-256, exact sources/coverage/tests, log paths, protected-file hashes and final worktree state. Other evidence includes acquisition/source/world-build logs, focused Python/JS/HTTP/Chromium logs, JPEG validation JSON and the offline audit JSON.

## Remaining gaps and non-claims

- Only Shanghai/Jiangsu/Zhejiang/Anhui have this verified land-cover scope. No national coverage was zero-filled, inferred or downloaded for appearance's sake; 14,358 grid cells remain null.
- County coverage is still exactly 2,819/2,842; no county geometry/statistics or railway OD was added. DataV remains demonstration geometry, not approved standard-map evidence.
- The unrelated root `docs/DATA_SOURCES_FULL.md` modification remains preserved and uncommitted. `reference/`, root `data/raw/` and the completed trailer were not modified.
- No `git push`, public deployment, external message or subsequent development stage occurred.
