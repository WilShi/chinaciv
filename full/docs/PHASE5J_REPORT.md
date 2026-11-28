# ChinaCiv Phase 5J additive Henan ESA WorldCover report

Date: 2026-11-28
Branch: `full-version`
Verified baseline: `92d49e2612e3e6e02df247a75bde70dee13e457d`
Scope: one bounded batch adding **Henan (410000)** to the preserved Phase 5B Jiangsu/Zhejiang, Phase 5F Anhui/Shanghai, Phase 5G Shandong, Phase 5H Jiangxi and Phase 5I Fujian aggregates. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No subsequent development stage was started.

## Baseline, source assessment and bounded batch

The starting HEAD was exactly `92d49e2612e3e6e02df247a75bde70dee13e457d` (`92d49e2`, Phase 5I). The worktree contained only the approved root `docs/DATA_SOURCES_FULL.md` modification, whose SHA-256 remained `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`. It was not staged, committed or overwritten. `reference/` and root `data/raw/` had zero diff. No other writer or subagent was started. Initial free disk was about 18 GiB on the workspace filesystem and 8.9 GiB on the overlay.

The three frozen official S3 index pages contain 2,651 unique map tiles. Exact Henan-polygon/3°-tile intersection was independently recomputed before production edits. Henan intersects seven tiles: new `N30E111`, `N33E108`, `N33E111`, `N36E111`, plus existing `N30E114`, `N33E114`, `N36E114`. Only the four missing official files were downloaded. No other province was substituted or added.

The combined eight-provincial-unit plan has **23 tiles / 2,081,278,082 selected bytes**. Final cache is **2,081,981,368 bytes**, below the existing 4 GiB hard budget. It contains 27 files: 23 GeoTIFFs, three frozen S3 index XMLs and `manifest.json`; the manifest has 26 source entries. The production 23-tile world build took **948.7 s** and wrote a 1,174 kB `land_cover.json`.

Every selected new URL returned HEAD 200 with the frozen-index content length and byte-range support. ESA data-access and CC BY 4.0 pages returned HTTP 200. The DOI `10.5281/zenodo.7254221` request returned **HTTP 403** in this environment; this is reported rather than replaced with a fake success. Product metadata remains ESA WorldCover 10 m 2021 v200 / algorithm V2.0.0, EPSG:4326/WGS 84, CC BY 4.0. The embedded 11-class metadata and attribution were checked in all four new COGs. Attribution remains **© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium**.

### Newly acquired official bytes

| File | Exact request/final URL | Retrieved UTC | Bytes | SHA-256 |
|---|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N30E111_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N30E111_Map.tif` | 2026-11-28T06:51:11+00:00 | 123,836,445 | `00454dd4b7cc0705ff9d876b9d37b9001c2bf5a17834692c462450b358abe60e` |
| `ESA_WorldCover_10m_2021_v200_N33E108_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N33E108_Map.tif` | 2026-11-28T06:51:23+00:00 | 105,069,065 | `74d61496fdc6d156c68769ac8f1a18a5c40080da88bfc9a22eba761c2bd8d24a` |
| `ESA_WorldCover_10m_2021_v200_N33E111_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N33E111_Map.tif` | 2026-11-28T06:51:38+00:00 | 130,476,058 | `d70b317b612aaabc4eda86f1a4ef468f93fc7be8b6e9c738ab682f9856ff330c` |
| `ESA_WorldCover_10m_2021_v200_N36E111_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N36E111_Map.tif` | 2026-11-28T06:51:52+00:00 | 123,519,860 | `305f0e3694289c1425cedf6ed19dbe7510358cb75fe40d0b9c9d106883e8443a` |

Raw GeoTIFFs remain local-only under the existing gitignore; exact URLs, final URLs, retrieval times, bytes, hashes and derived aggregates are committed. Manifest SHA-256 is `e27bf1bb87ee347491fb343a222be0928e443b941061f1f591d28e2fa73b39fd`. No old source file was redownloaded or replaced; all nineteen old tile hashes were independently reread and passed.

Henan adds these real matched-sample contributions by tile: `N30E111` 377,322; `N30E114` 510,416; `N33E108` 97,517; `N33E111` 1,555,322; `N33E114` 1,091,826; `N36E111` 23,877; `N36E114` 62,582. They sum exactly to **3,718,862**. Current total counts for the reused tiles are `N30E114` 1,406,042, `N33E114` 2,073,600 and `N36E114` 554,935. Baseline and current per-tile totals were compared directly with the Phase 5I committed JSON; current tile sums reconcile to current matched samples.

## Actual coverage and six-batch reconciliation

The sampling rule is unchanged: source pixel centres whose global 10 m row/column indices are divisible by 25, nominally 250 m spacing, clipped by exact province polygons and assigned to the existing 25 km grid. Equal sample-count shares are an approximate area proxy, not geodesic polygon area, a full 10 m census or administrative-city area. DataV GCJ-02 technical geometry is still directly aligned with ESA WGS84 without hiding the datum/offset caveat.

| Measure | Phase 5B batch | Phase 5F batch | Phase 5G Shandong batch | Phase 5H Jiangxi batch | Phase 5I Fujian batch | Phase 5J Henan batch | Current combined scope |
|---|---:|---:|---:|---:|---:|---:|---:|
| Covered cells in batch | 192 | 134 | 135 | 138 | 106 | **137** | **707** |
| Valid samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | 2,590,293 | **3,718,862** | **21,318,309** |
| Matched samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | 2,590,293 | **3,718,862** | **21,318,309** |
| No-data / no-data-only cells | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** | **0 / 0** |

Thirty-two Henan cells overlap the Phase 5I combined scope, so total covered cells grow by **105**, not 137. Current land/water covered cells are **644/63**; **13,933** other cells remain null. Province-owned covered-cell counts are Shanghai 4, Jiangsu 62, Zhejiang 66, Anhui 84, Fujian 75, Henan 101, Jiangxi 101 and Shandong 100. These are grid ownership/coverage counts, not provincial area estimates.

`land_cover.json` is version 6 / `partial_phase_5j`. The following historical controls all recompute exactly:

- `batches.phase5b_jiangsu_zhejiang`: 192 cells, 4,588,441 valid samples; canonical cell-map SHA-256 `557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468`.
- `batches.phase5f_anhui_shanghai`: 134 cells, 3,252,912 valid samples; canonical cell-map SHA-256 `d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71`.
- The combined 5B+5F 282-cell Phase 5F state: SHA-256 `e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468`.
- `batches.phase5g_shandong`: 135 cells, 3,651,571 valid samples; canonical cell-map SHA-256 `8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8`.
- The combined 5B+5F+5G 401-cell Phase 5G state: SHA-256 `d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a`.
- `batches.phase5h_jiangxi`: 138 cells, 3,516,230 valid samples; canonical cell-map SHA-256 `65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c`.
- The combined 5B+5F+5G+5H 524-cell Phase 5H state: SHA-256 `83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400`.
- `batches.phase5i_fujian`: 106 cells, 2,590,293 valid samples; canonical cell-map SHA-256 `ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915`.
- The combined 5B+5F+5G+5H+5I 602-cell Phase 5I state: SHA-256 `96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16`.
- `batches.phase5j_henan`: the new 137-cell contribution; canonical cell-map SHA-256 `1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71`. Current total cell-map SHA-256 is `670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c`. Every current total cell is the exact sum of the six batch class-count maps; matched/no-data arrays also reconcile per cell.

Measured class zero remains distinct from null/outside coverage. Source class 0 is excluded from valid denominators; an unmatched cell is null, while a matched cell with no no-data has numeric `no_data_samples=0`. Pasture and forest subtypes remain unavailable; permanent water class 80 does not replace ETOPO/Natural Earth semantics.

Current class-sample totals are tree 8,785,177; shrub 15,074; grass 1,469,442; cropland 7,801,930; built-up 1,894,123; bare/sparse 266,028; snow/ice 0; permanent water 1,006,445; herbaceous wetland 80,030; mangroves 60; moss/lichen 0. The Henan contribution is tree 961,712; shrub 11; grass 331,373; cropland 2,000,977; built-up 343,009; bare/sparse 32,986; snow/ice 0; permanent water 48,527; wetland 267; mangroves 0; moss/lichen 0.

## UI, search, Explorer and protected records

- Land advisor reports current eight-provincial-unit totals, all eight province-owned coverage rows, the four new Henan tile hashes, and exact net 105-cell/3,718,862-sample growth from Phase 5I. It retains ten previous city-anchor rows, adds Zhengzhou/Luoyang and retains the real tree-share lens.
- City View uses the current scoped wording and exact cell aggregates for all twelve desktop anchors. Zhengzhou and protected Ningbo also run at 390×844 without horizontal overflow.
- Almanac startup continues to use eager `world.land_cover.coverage`; Phase 5I historical numbers remain fixed at 602 cells/17,599,447 samples, while the Phase 5J paragraph uses current totals.
- Zhengzhou, Luoyang and all previous Natural Earth city English/Chinese searches, real map framing and City View details are exercised in Chromium. Shanghai retains its existing same-name English province path.
- Explorer filters to the real Zhengzhou prefecture `410100`, clicks its row and verifies the same selected geometry/map path. A separate `410102` search verifies county level, parent `410100`, province `410000` and the rendered administrative selection.

| City | Stable ID / reviewed adcode | Cell | Valid samples | Tree share |
|---|---|---:|---:|---:|
| Zhengzhou | `ne-1159151375` / `410100` | 7891 | **36,759** | **0.19733943** |
| Luoyang | `ne-1159147063` / no reviewed admin-city join | 7889 | **36,789** | **0.14218924** |
| Nanjing | `ne-1159151385` / `320100` | 8635 | **35,721** | **0.36692702** |
| Ningbo | `ne-1159149925` / `330200` | 9373 | **34,859** | **0.56349865** |

Both Henan cells are independently recomputed from source pixels in focused Python; the previous ten city recomputation tests remain green. Admin coverage remains **333/333 prefectures and 2,819/2,842 counties**, 23 real gaps and 3,152 features. `world.county=-1`, `world.counties=[]` and statistical `counties.json=[]` remain unchanged. Ningbo–Zhoushan remains a separate 1,377,090,000-tonne record with coordinates/x/y/cell/province null and zero port glyphs. Rail OD/trade remains `empty_phase_1` with no routes/zones. The 900-frame trailer remains 9,251,746 bytes with SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`; it was not rerendered.

## Observed verification

Commands ran from `full/` except the explicitly noted root MVP run.

| Check | Actual result |
|---|---|
| Frozen-index batch assessment/network preflight | PASS; exact seven-tile Henan plan, four HEAD 200 responses, ESA/CC pages reachable; DOI 403 recorded honestly. |
| Online fetch/process | PASS; four real downloads, exact bytes/UTC/request/final URLs/hashes, 23-tile COG/licence/index validation. Source-focused tests **2/2 PASS** in 8.719 s. |
| `python3 -m pipeline build world --force` | PASS in 948.7 s; actual 23-tile sample counts above. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**, plus two existing NOTE empty contracts. |
| Focused Phase 5A–5J + physical + required cities + ports | **79/79 PASS** in 126.453 s; zero failures/errors/skips. Includes twelve distinct historical/current city source-pixel paths and six-batch per-cell reconciliation. |
| Root MVP from repository root | **15/15 PASS** in 5.245 s. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **92/92 PASS** across all web/development JS including test JS, plus test MJS files. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0; component check only, no render. |
| `node tests/phase5j_acceptance.mjs` | **101/101 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Covers twelve desktop City Views, Zhengzhou/Ningbo mobile paths, land advisor/lens, search/framing, Explorer/admin paths and trade/port guards. |
| Delivery JPEG decode/nonblank/color checks | **15/15 PASS** using PIL actual decode; thirteen 1440×900 desktop and two 390×844 mobile images; quality 90 requested in the passing Chromium capture. |
| Offline rebuild and immutable-input audit | **PASS**, 2026-11-28T07:14:03–07:32:19Z, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 964.6 s and again returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All 27 WorldCover cache files, 4 root raw files, 192 reference files, the root document and trailer were unchanged. |

The old full Python and full browser suites were not unnecessarily rerun for this bounded batch. Related Phase 5A–5J tests, root MVP, JS/HTTP and focused real-Chromium acceptance were run instead. No package/deployment was produced. No production raster build, contract, focused Python or final Chromium assertion failed; no stale fixture rewrite was needed.

## Delivery JPEGs and logs

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/`, captured with quality 90 and written only after all 101 Chromium assertions passed:

- `phase5j-landcover-desktop.jpg` — current eight-unit Land advisor and Henan batch evidence.
- `phase5j-zhengzhou-cityview.jpg` and `phase5j-luoyang-cityview.jpg` — new Henan city-anchor land-cover details.
- `phase5j-fuzhou-cityview.jpg`, `phase5j-xiamen-cityview.jpg`, `phase5j-nanchang-cityview.jpg`, `phase5j-ganzhou-cityview.jpg`, `phase5j-jinan-cityview.jpg`, `phase5j-qingdao-cityview.jpg`, `phase5j-shanghai-cityview.jpg`, `phase5j-hefei-cityview.jpg`, `phase5j-nanjing-cityview.jpg`, `phase5j-ningbo-cityview.jpg` — preserved city/protected interactions.
- `phase5j-mobile-zhengzhou.jpg` and `phase5j-mobile-ningbo.jpg` — 390×844 mobile search/City View acceptance.

`phase5j-delivery.json` records exact sources/hashes, current and batch coverage, test counts, image dimensions/SHA-256, logs, protected hashes and final worktree state. Evidence includes source preflight/acquisition/process, world/downstream builds, contract, focused/root Python, JS/syntax/HTTP/MP4, Chromium report/log, JPEG validation and offline audit files.

## Remaining gaps and non-claims

- Only Shanghai, Jiangsu, Zhejiang, Anhui, Fujian, Henan, Jiangxi and Shandong have this verified land-cover scope. **13,933 cells remain null**. No national coverage was zero-filled, inferred or downloaded for appearance's sake.
- County coverage remains exactly 2,819/2,842 with 23 genuine gaps. No county statistics, rail OD, port coordinates or trailer frames were added. DataV remains technical demonstration geometry, not approved standard-map evidence.
- The unrelated root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted. `reference/`, root `data/raw/` and the completed trailer were not modified.
- No `git push`, public deployment, external message or subsequent development stage occurred.
