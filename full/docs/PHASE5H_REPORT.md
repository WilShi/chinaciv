# ChinaCiv Phase 5H additive Jiangxi ESA WorldCover report

Date: 2026-11-28
Branch: `full-version`
Verified baseline: `3813b451e321af5c13e65044f2c064d18ad8c281`
Scope: one bounded batch adding **Jiangxi** to the preserved Phase 5B Jiangsu/Zhejiang, Phase 5F Anhui/Shanghai and Phase 5G Shandong aggregates. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No later development stage was started.

## Baseline, source assessment and bounded batch

The starting HEAD was exactly `3813b451e321af5c13e65044f2c064d18ad8c281`. The worktree contained only the approved root `docs/DATA_SOURCES_FULL.md` modification, whose SHA-256 remained `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`. `reference/` and root `data/raw/` had zero diff. No other build/writer or relevant process was active. Initial free disk was about 27 GiB on the workspace filesystem and 9.5 GiB on the overlay.

The three frozen official S3 index pages contain 2,651 unique map tiles. Exact province-polygon/3°-tile intersections were recomputed for every available province feature against the current 12-tile cache, rather than reusing bounding-box candidates. After the Shandong batch, examples of new-cache requirements were Jiangxi 3 tiles/352,973,118 bytes, Fujian 5 tiles/250,547,530 bytes, Henan 4 tiles/482,901,428 bytes, Beijing 2 tiles/221,798,791 bytes and Tianjin 2 new plus 2 reused tiles/221,798,791 new bytes. Small compressed island/special-region candidates did not provide the same continuous, substantive city-anchor batch. **Jiangxi** was selected as the prior contiguous runner-up: three new tiles, three reused tiles, and two independently testable Natural Earth anchors (Nanchang and Ganzhou).

Jiangxi exactly intersects six tiles: new `N24E111`, `N24E114`, `N27E111`, plus existing `N27E114`, `N27E117`, `N30E114`. The combined six-province plan has **15 tiles / 1,450,661,380 selected bytes**. Final cache is **1,451,360,599 bytes**, below the existing 4 GiB hard budget. It contains 19 files: 15 GeoTIFFs, three frozen S3 index XMLs and `manifest.json`; the manifest has 18 source entries. The production six-province world build took **670.3 s** and wrote a 910 kB `land_cover.json`.

Every selected new URL returned HEAD 200 with the frozen-index content length and byte-range support. ESA data-access, CC BY 4.0 and DOI `10.5281/zenodo.7254221` pages were reachable. Product metadata remains ESA WorldCover 10 m 2021 v200 / algorithm V2.0.0, EPSG:4326/WGS 84, CC BY 4.0. The embedded 11-class metadata and attribution were checked in all three new COGs. Attribution remains **© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium**.

### Newly acquired official bytes

| File | Exact request/final URL | Retrieved UTC | Bytes | SHA-256 |
|---|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N24E111_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N24E111_Map.tif` | 2026-11-28T02:31:09+00:00 | 113,490,591 | `b2b2a2fd28e25a2a4d14e249dfb30b11b9bfb7e15d3776a1ac21d5f367df8140` |
| `ESA_WorldCover_10m_2021_v200_N24E114_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N24E114_Map.tif` | 2026-11-28T02:31:33+00:00 | 102,832,256 | `eb90b2776db601bbb063c21db16cc41c65a7c495532b043efaeabe2853203a92` |
| `ESA_WorldCover_10m_2021_v200_N27E111_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N27E111_Map.tif` | 2026-11-28T02:31:48+00:00 | 136,650,271 | `d3880dbd10c409046e966f04664801b69b0de33a1366c65a6ccc5ef026a73bd5` |

Raw GeoTIFFs remain local-only under the existing gitignore; exact URLs, final URLs, retrieval times, bytes, hashes and derived aggregates are committed. Manifest SHA-256 is `a7824fbbbf5f0824063f8a49ee77adf7d46bde07e91d09d781e9fb0e33665f4b`. No old source file was redownloaded or replaced.

New-tile matched-sample contributions are `N24E111` 16,117, `N24E114` 1,115,306 and `N27E111` 63,575. Jiangxi also adds samples to reused tiles: `N27E114` now totals 1,820,124, `N27E117` 1,543,296 and `N30E114` 895,626. Every other per-tile count remains exactly as in Phase 5G. Tile sums reconcile to current matched samples.

## Actual coverage and four-batch reconciliation

The sampling rule is unchanged: source pixel centres whose global 10 m row/column indices are divisible by 25, nominally 250 m spacing, clipped by exact province polygons and assigned to the existing 25 km grid. Equal sample-count shares are an approximate area proxy, not geodesic polygon area, a full 10 m census or administrative-city area. DataV GCJ-02 technical geometry is still directly aligned with ESA WGS84 without hiding the datum/offset caveat.

| Measure | Phase 5B batch | Phase 5F batch | Phase 5G Shandong batch | Phase 5H Jiangxi batch | Current combined scope |
|---|---:|---:|---:|---:|---:|
| Province polygons | Jiangsu, Zhejiang | Anhui, Shanghai | Shandong | Jiangxi | Shanghai, Jiangsu, Zhejiang, Anhui, Jiangxi, Shandong |
| Exact tiles used by batch | 7 | 7 | 6 | 6 | **15** |
| Newly cached tiles | 7 original | 2 | 3 | 3 | 15 total |
| Covered cells in batch | 192 | 134 | 135 | **138** | **524** |
| Valid samples | 4,588,441 | 3,252,912 | 3,651,571 | **3,516,230** | **15,009,154** |
| Matched samples | 4,588,441 | 3,252,912 | 3,651,571 | **3,516,230** | **15,009,154** |
| No-data / no-data-only cells | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** | **0 / 0** |

Fifteen Jiangxi cells overlap the Phase 5G combined scope, so total covered cells grow by **123**, not 138. Current land/water covered cells are **472/52**; **14,116** other cells remain null. Province-owned covered-cell counts are Shanghai 4, Jiangsu 62, Zhejiang 66, Anhui 84, Jiangxi 101 and Shandong 100. These are grid ownership/coverage counts, not provincial area estimates.

`land_cover.json` is version 4 / `partial_phase_5h`. The following historical controls all recompute exactly:

- `batches.phase5b_jiangsu_zhejiang`: 192 cells, 4,588,441 valid samples; canonical cell-map SHA-256 `557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468`.
- `batches.phase5f_anhui_shanghai`: 134 cells, 3,252,912 valid samples; canonical cell-map SHA-256 `d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71`.
- The combined 5B+5F 282-cell Phase 5F state: SHA-256 `e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468`.
- `batches.phase5g_shandong`: 135 cells, 3,651,571 valid samples; canonical cell-map SHA-256 `8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8`.
- The combined 5B+5F+5G 401-cell Phase 5G state: SHA-256 `d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a`.
- `batches.phase5h_jiangxi`: the new 138-cell contribution. Every current total cell is the exact sum of the four batch class-count maps; matched/no-data arrays also reconcile per cell.

Measured class zero remains distinct from null/outside coverage. Source class 0 is excluded from valid denominators; an unmatched cell is null, while a matched cell with no no-data has numeric `no_data_samples=0`. Pasture and forest subtypes remain unavailable; permanent water class 80 does not replace ETOPO/Natural Earth semantics.

Current class-sample totals are tree 5,780,836; shrub 15,060; grass 944,360; cropland 5,670,739; built-up 1,446,312; bare/sparse 205,854; snow/ice 0; permanent water 866,343; herbaceous wetland 79,650; mangroves 0; moss/lichen 0. Zeros are real class counts inside covered cells, never substitutes for uncovered cells.

## UI, search and protected records

- Land advisor reports current six-province totals, all six province-owned coverage rows, the three new Jiangxi tile hashes, and exact net 123-cell/3,516,230-sample growth from Phase 5G. It retains the previous six city-anchor rows, adds Nanchang/Ganzhou and retains the real tree-share lens.
- City View uses the current scoped wording and exact cell aggregates for Nanchang, Ganzhou, Jinan, Qingdao, Shanghai, Hefei, Nanjing and Ningbo. Outside coverage remains null. Ganzhou has no reviewed NBS administrative-city join and the browser test explicitly requires that absence rather than inventing one.
- Almanac startup continues to use eager `world.land_cover.coverage`; Phase 5G historical numbers are fixed at 401 cells/11,492,924 samples rather than dynamically overwritten by 5H, while the Phase 5H paragraph uses current totals.
- English `Shanghai` retains the existing same-name province path. Nanchang, Ganzhou, Jinan, Qingdao, Hefei, Nanjing and Ningbo English city searches, all Chinese city searches, real map framing and City View details are exercised in Chromium.

| City | Stable ID / reviewed adcode | Cell | Valid samples | Tree share |
|---|---|---:|---:|---:|
| Nanchang | `ne-1159151383` / `360100` | 9971 | **34,503** | **0.19804075** |
| Ganzhou | `ne-1159147095` / no reviewed admin-city join | 11068 | **33,608** | **0.6283623** |
| Jinan | `ne-1159151379` / `370100` | 7043 | 37,715 | 0.23887048 |
| Qingdao | `ne-1159149917` / `370200` | 7172 | 16,667 | 0.19613608 |
| Shanghai | `ne-1159151605` / `310000` | 8885 | 34,908 | 0.13323593 |
| Hefei | `ne-1159149793` / `340100` | 8753 | 35,660 | 0.20504767 |
| Nanjing | `ne-1159151385` / `320100` | 8635 | **35,721** | **0.36692702** |
| Ningbo | `ne-1159149925` / `330200` | 9373 | **34,859** | **0.56349865** |

Focused Python independently recomputes Nanchang/Ganzhou source pixels and retains the Phase 5F/5G six-city recomputation tests. Admin coverage remains **333/333 prefectures and 2,819/2,842 counties**, 23 real gaps and 3,152 features. `world.county=-1`, `world.counties=[]` and statistical `counties.json=[]` remain unchanged. Ningbo–Zhoushan remains a separate 1,377,090,000-tonne record with coordinates/x/y/cell/province null and zero port glyphs. Rail OD/trade remains `empty_phase_1` with no routes/zones. The 900-frame trailer remains 9,251,746 bytes with SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`; it was not rerendered.

## Observed verification

Commands ran from `full/` except the explicitly noted root MVP run.

| Check | Actual result |
|---|---|
| Frozen-index batch assessment/network preflight | PASS; exact candidate plans, three Jiangxi HEAD 200 responses, licence/product/DOI pages reachable. |
| Online fetch/process | PASS; three real downloads, exact bytes/UTC/request/final URLs/hashes, 15-tile COG/licence/index validation. |
| `python3 -m pipeline build world --force` | PASS in 670.3 s; actual 15-tile sample counts above. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**, plus two existing NOTE empty contracts. |
| Focused Phase 5A–5H + physical + required cities + ports | **67/67 PASS** in 85.618 s; zero failures/errors/skips. Includes eight historical/current city source-pixel paths and four-batch per-cell reconciliation. |
| Root MVP from repository root | **15/15 PASS** in 5.080 s. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **90/90 PASS** across all web/development JS including test JS, plus test MJS files. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0; component check only, no render. |
| `node tests/phase5h_acceptance.mjs` | **72/72 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Covers eight desktop City Views, Nanchang/Ningbo mobile paths, land advisor/lens, search/framing, admin/trade/port guards. |
| Delivery JPEG decode/nonblank/color checks | **11/11 PASS** using PIL actual decode; nine 1440×900 desktop and two 390×844 mobile images; quality 90 requested in the passing Chromium capture. |
| Offline rebuild and immutable-input audit | **PASS**, 2026-11-28T02:56:42–03:09:55Z, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 671.7 s and again returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All 19 WorldCover cache files, 4 root raw files, 192 reference files, the root document and trailer were unchanged. |

The old full Python and full browser suites were not unnecessarily rerun for this bounded batch. Related Phase 5A–5H tests, root MVP, JS/HTTP and focused real-Chromium acceptance were run instead. No package/deployment was produced.

### Issues found and resolved honestly

1. The first acquisition wrapper used unsupported shell `set -o pipefail` under `/usr/bin/sh` and exited before any request or cache change. The final logged acquisition command did not rely on that option and passed.
2. An initial syntax invocation used repository-root paths while targeting `full/tests`; it found no files. Rerunning from `full/` passed. The final syntax count was then broadened to include test JS as well as production JS and test MJS, producing the 90/90 result above.
3. No production raster build, contract, focused Python or final Chromium assertion failed. JPEGs were written only by the passing 72/72 run.

## Delivery JPEGs and logs

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/`, captured with quality 90 and written only after all 72 Chromium assertions passed:

- `phase5h-landcover-desktop.jpg` — current six-province Land advisor and Jiangxi batch evidence.
- `phase5h-nanchang-cityview.jpg` and `phase5h-ganzhou-cityview.jpg` — new Jiangxi city-anchor land-cover details.
- `phase5h-jinan-cityview.jpg`, `phase5h-qingdao-cityview.jpg`, `phase5h-shanghai-cityview.jpg`, `phase5h-hefei-cityview.jpg`, `phase5h-nanjing-cityview.jpg`, `phase5h-ningbo-cityview.jpg` — preserved Phase 5F/5G/protected city interactions.
- `phase5h-mobile-nanchang.jpg` and `phase5h-mobile-ningbo.jpg` — 390×844 mobile search/City View acceptance.

`phase5h-delivery.json` records exact sources/hashes, current and batch coverage, test counts, image dimensions/SHA-256, logs, protected hashes and final worktree state. Evidence includes source assessment/preflight/acquisition/process, world/downstream builds, contract, focused/root Python, JS/syntax/HTTP/MP4, Chromium report/log, JPEG validation and offline audit files.

## Remaining gaps and non-claims

- Only Shanghai, Jiangsu, Zhejiang, Anhui, Jiangxi and Shandong have this verified land-cover scope. **14,116 cells remain null**. No national coverage was zero-filled, inferred or downloaded for appearance's sake.
- County coverage remains exactly 2,819/2,842 with 23 genuine gaps. No county statistics, rail OD, port coordinates or trailer frames were added. DataV remains technical demonstration geometry, not approved standard-map evidence.
- The unrelated root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted. `reference/`, root `data/raw/` and the completed trailer were not modified.
- No `git push`, public deployment, external message or subsequent development stage occurred.
