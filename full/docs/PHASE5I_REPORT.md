# ChinaCiv Phase 5I additive Fujian ESA WorldCover report

Date: 2026-11-28
Branch: `full-version`
Verified baseline: `ded82f16d738b4900069c4133cb5e4038ec42c85`
Scope: one bounded batch adding **Fujian (350000)** to the preserved Phase 5B Jiangsu/Zhejiang, Phase 5F Anhui/Shanghai, Phase 5G Shandong and Phase 5H Jiangxi aggregates. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No Phase 5J or other development stage was started.

## Baseline, source assessment and bounded batch

The starting HEAD was exactly `ded82f16d738b4900069c4133cb5e4038ec42c85`. The worktree contained only the approved root `docs/DATA_SOURCES_FULL.md` modification, whose SHA-256 remained `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`. `reference/` and root `data/raw/` had zero diff. No other build/writer or relevant process was active. Phase 5H delivery evidence was independently read: commit and protected document matched, Chromium was 72/72, offline audit passed and delivery validation was 57/57. Initial free disk was about 24 GiB on the workspace filesystem and 9.2 GiB on the overlay.

The three frozen official S3 index pages contain 2,651 unique map tiles. Exact Fujian-polygon/3°-tile intersection was recomputed against the current 15-tile cache. Fujian intersects eight tiles: new `N21E114`, `N21E117`, `N24E117`, `N24E120`, plus existing `N24E114`, `N27E114`, `N27E117`, `N27E120`. Phase 5H had already acquired `N24E114`, so only four missing official files were downloaded. No other province was substituted or added.

The combined seven-province plan has **19 tiles / 1,598,376,654 selected bytes**. Final cache is **1,599,077,904 bytes**, below the existing 4 GiB hard budget. It contains 23 files: 19 GeoTIFFs, three frozen S3 index XMLs and `manifest.json`; the manifest has 22 source entries. The production seven-province world build took **732.3 s** and wrote a 1,027 kB `land_cover.json`.

Every selected new URL returned HEAD 200 with the frozen-index content length and byte-range support. ESA data-access, CC BY 4.0 and DOI `10.5281/zenodo.7254221` pages were reachable. Product metadata remains ESA WorldCover 10 m 2021 v200 / algorithm V2.0.0, EPSG:4326/WGS 84, CC BY 4.0. The embedded 11-class metadata and attribution were checked in all four new COGs. Attribution remains **© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium**.

### Newly acquired official bytes

| File | Exact request/final URL | Retrieved UTC | Bytes | SHA-256 |
|---|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N21E114_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N21E114_Map.tif` | 2026-11-28T03:46:58+00:00 | 53,611,017 | `7a67580730d8f8195635f584e7e182e61f4c1b279d71db81e3adb9667812aa3b` |
| `ESA_WorldCover_10m_2021_v200_N21E117_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N21E117_Map.tif` | 2026-11-28T03:47:00+00:00 | 5,869,241 | `072533cfdf31cfddf3f4d033fe4b48df36448a5b36dd20f80abd80e2841244fb` |
| `ESA_WorldCover_10m_2021_v200_N24E117_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N24E117_Map.tif` | 2026-11-28T03:47:22+00:00 | 74,403,833 | `99cbc3abd8b76a1bcb81e1e614323506807076dad6799b0727644cbf6a4024c1` |
| `ESA_WorldCover_10m_2021_v200_N24E120_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N24E120_Map.tif` | 2026-11-28T03:47:25+00:00 | 13,831,183 | `730c11c72158595d6fcc9b0fe4a61ff2fb786e17f08a3412542ce7e4de17a3c9` |

Raw GeoTIFFs remain local-only under the existing gitignore; exact URLs, final URLs, retrieval times, bytes, hashes and derived aggregates are committed. Manifest SHA-256 is `e1125250fdb5f398f89ab3232406837e41959517e5f8593bfc3cbdb1a79f332c`. No old source file was redownloaded or replaced.

New-tile matched-sample contributions are `N21E114` 859, `N21E117` 58,089, `N24E117` 1,542,209 and `N24E120` 13,609. Fujian also adds samples to reused tiles: `N24E114` now totals 1,524,802, `N27E114` 1,821,562, `N27E117` 2,073,600 and `N27E120` 978,788. Every other per-tile count remains exactly as in Phase 5H. Tile sums reconcile to current matched samples.

## Actual coverage and five-batch reconciliation

The sampling rule is unchanged: source pixel centres whose global 10 m row/column indices are divisible by 25, nominally 250 m spacing, clipped by exact province polygons and assigned to the existing 25 km grid. Equal sample-count shares are an approximate area proxy, not geodesic polygon area, a full 10 m census or administrative-city area. DataV GCJ-02 technical geometry is still directly aligned with ESA WGS84 without hiding the datum/offset caveat.

| Measure | Phase 5B batch | Phase 5F batch | Phase 5G Shandong batch | Phase 5H Jiangxi batch | Phase 5I Fujian batch | Current combined scope |
|---|---:|---:|---:|---:|---:|---:|
| Covered cells in batch | 192 | 134 | 135 | 138 | **106** | **602** |
| Valid samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | **2,590,293** | **17,599,447** |
| Matched samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | **2,590,293** | **17,599,447** |
| No-data / no-data-only cells | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** | **0 / 0** |

Twenty-eight Fujian cells overlap the Phase 5H combined scope, so total covered cells grow by **78**, not 106. Current land/water covered cells are **539/63**; **14,038** other cells remain null. Province-owned covered-cell counts are Shanghai 4, Jiangsu 62, Zhejiang 66, Anhui 84, Fujian 75, Jiangxi 101 and Shandong 100. These are grid ownership/coverage counts, not provincial area estimates.

`land_cover.json` is version 5 / `partial_phase_5i`. The following historical controls all recompute exactly:

- `batches.phase5b_jiangsu_zhejiang`: 192 cells, 4,588,441 valid samples; canonical cell-map SHA-256 `557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468`.
- `batches.phase5f_anhui_shanghai`: 134 cells, 3,252,912 valid samples; canonical cell-map SHA-256 `d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71`.
- The combined 5B+5F 282-cell Phase 5F state: SHA-256 `e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468`.
- `batches.phase5g_shandong`: 135 cells, 3,651,571 valid samples; canonical cell-map SHA-256 `8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8`.
- The combined 5B+5F+5G 401-cell Phase 5G state: SHA-256 `d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a`.
- `batches.phase5h_jiangxi`: 138 cells, 3,516,230 valid samples; canonical cell-map SHA-256 `65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c`.
- The combined 5B+5F+5G+5H 524-cell Phase 5H state: SHA-256 `83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400`.
- `batches.phase5i_fujian`: the new 106-cell contribution. Every current total cell is the exact sum of the five batch class-count maps; matched/no-data arrays also reconcile per cell. Overlap cells are combined once in current totals while each province's disjoint source contribution remains in its own batch.

Measured class zero remains distinct from null/outside coverage. Source class 0 is excluded from valid denominators; an unmatched cell is null, while a matched cell with no no-data has numeric `no_data_samples=0`. Pasture and forest subtypes remain unavailable; permanent water class 80 does not replace ETOPO/Natural Earth semantics.

Current class-sample totals are tree 7,823,465; shrub 15,063; grass 1,138,069; cropland 5,800,953; built-up 1,551,114; bare/sparse 233,042; snow/ice 0; permanent water 957,918; herbaceous wetland 79,763; mangroves 60; moss/lichen 0. The 60 mangrove samples are real Fujian measurements; zeros in other classes are real class counts inside covered cells, never substitutes for uncovered cells.

## UI, search, Explorer and protected records

- Land advisor reports current seven-province totals, all seven province-owned coverage rows, the four new Fujian tile hashes, and exact net 78-cell/2,590,293-sample growth from Phase 5H. It retains eight previous city-anchor rows, adds Fuzhou/Xiamen and retains the real tree-share lens.
- City View uses the current scoped wording and exact cell aggregates for all ten desktop anchors. Fuzhou and protected Ningbo also run at 390×844 without horizontal overflow.
- Almanac startup continues to use eager `world.land_cover.coverage`; Phase 5H historical numbers are fixed at 524 cells/15,009,154 samples, while the Phase 5I paragraph uses current totals.
- English `Shanghai` retains the existing same-name province path. Fuzhou, Xiamen, Nanchang, Ganzhou, Jinan, Qingdao, Hefei, Nanjing and Ningbo English city searches, all Chinese city searches, real map framing and City View details are exercised in Chromium.
- Explorer filters to the real Fuzhou prefecture `350100`, clicks its row and verifies the same selected geometry/map path. A separate `350102` search verifies county level, parent `350100`, province `350000` and the rendered administrative selection.

| City | Stable ID / reviewed adcode | Cell | Valid samples | Tree share |
|---|---|---:|---:|---:|
| Fuzhou | `ne-1159151329` / `350100` | 10834 | **33,660** | **0.64138444** |
| Xiamen | `ne-1159149129` / `350200` | 11441 | **27,885** | **0.35416891** |
| Nanjing | `ne-1159151385` / `320100` | 8635 | **35,721** | **0.36692702** |
| Ningbo | `ne-1159149925` / `330200` | 9373 | **34,859** | **0.56349865** |

Both Fujian cells are independently recomputed from source pixels in focused Python; the Phase 5F/5G/5H eight-city recomputation tests remain green. Admin coverage remains **333/333 prefectures and 2,819/2,842 counties**, 23 real gaps and 3,152 features. `world.county=-1`, `world.counties=[]` and statistical `counties.json=[]` remain unchanged. Ningbo–Zhoushan remains a separate 1,377,090,000-tonne record with coordinates/x/y/cell/province null and zero port glyphs. Rail OD/trade remains `empty_phase_1` with no routes/zones. The 900-frame trailer remains 9,251,746 bytes with SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`; it was not rerendered.

## Observed verification

Commands ran from `full/` except the explicitly noted root MVP run.

| Check | Actual result |
|---|---|
| Frozen-index batch assessment/network preflight | PASS; exact eight-tile Fujian plan, four HEAD 200 responses, licence/product/DOI pages reachable. |
| Online fetch/process | PASS; four real downloads, exact bytes/UTC/request/final URLs/hashes, 19-tile COG/licence/index validation. |
| `python3 -m pipeline build world --force` | PASS in 732.3 s; actual 19-tile sample counts above. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**, plus two existing NOTE empty contracts. |
| Focused Phase 5A–5I + physical + required cities + ports | **73/73 PASS** in 86.078 s; zero failures/errors/skips after the documented stale-fixture correction. Includes ten distinct historical/current city source-pixel paths and five-batch per-cell reconciliation. |
| Root MVP from repository root | **15/15 PASS** in 3.976 s. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **91/91 PASS** across all web/development JS including test JS, plus test MJS files. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0; component check only, no render. |
| `node tests/phase5i_acceptance.mjs` | **88/88 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Covers ten desktop City Views, Fuzhou/Ningbo mobile paths, land advisor/lens, search/framing, Explorer/admin paths and trade/port guards. |
| Delivery JPEG decode/nonblank/color checks | **13/13 PASS** using PIL actual decode; eleven 1440×900 desktop and two 390×844 mobile images; quality 90 requested in the passing Chromium capture. |
| Offline rebuild and immutable-input audit | **PASS**, 2026-11-28T04:14:36–04:28:54Z, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 736.8 s and again returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All 23 WorldCover cache files, 4 root raw files, 192 reference files, the root document and trailer were unchanged. |

The old full Python and full browser suites were not unnecessarily rerun for this bounded batch. Related Phase 5A–5I tests, root MVP, JS/HTTP and focused real-Chromium acceptance were run instead. No package/deployment was produced.

### Issues found and resolved honestly

1. The first focused Python run produced **73 run / 1 failure / 0 errors**: old `test_phase5g.py` still asserted the Phase 5H current `version=4`. It failed before any value mismatch; all actual five-batch/current-output checks passed. The historical test was updated to recognize Phase 5I and the Fujian contribution, and the complete 73-test suite was rerun to the clean 86.078 s result above. The failure log is preserved as `phase5i-python-first-stale-phase5g.log`.
2. No production raster build, contract or final Chromium assertion failed. JPEGs were written only by the passing 88/88 run.

## Delivery JPEGs and logs

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/`, captured with quality 90 and written only after all 88 Chromium assertions passed:

- `phase5i-landcover-desktop.jpg` — current seven-province Land advisor and Fujian batch evidence.
- `phase5i-fuzhou-cityview.jpg` and `phase5i-xiamen-cityview.jpg` — new Fujian city-anchor land-cover details.
- `phase5i-nanchang-cityview.jpg`, `phase5i-ganzhou-cityview.jpg`, `phase5i-jinan-cityview.jpg`, `phase5i-qingdao-cityview.jpg`, `phase5i-shanghai-cityview.jpg`, `phase5i-hefei-cityview.jpg`, `phase5i-nanjing-cityview.jpg`, `phase5i-ningbo-cityview.jpg` — preserved city/protected interactions.
- `phase5i-mobile-fuzhou.jpg` and `phase5i-mobile-ningbo.jpg` — 390×844 mobile search/City View acceptance.

`phase5i-delivery.json` records exact sources/hashes, current and batch coverage, test counts, image dimensions/SHA-256, logs, protected hashes and final worktree state. Evidence includes source preflight/acquisition/process, world/downstream builds, contract, focused/root Python, JS/syntax/HTTP/MP4, Chromium report/log, JPEG validation and offline audit files.

## Remaining gaps and non-claims

- Only Shanghai, Jiangsu, Zhejiang, Anhui, Fujian, Jiangxi and Shandong have this verified land-cover scope. **14,038 cells remain null**. No national coverage was zero-filled, inferred or downloaded for appearance's sake.
- County coverage remains exactly 2,819/2,842 with 23 genuine gaps. No county statistics, rail OD, port coordinates or trailer frames were added. DataV remains technical demonstration geometry, not approved standard-map evidence.
- The unrelated root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted. `reference/`, root `data/raw/` and the completed trailer were not modified.
- No `git push`, public deployment, external message or subsequent development stage occurred.
