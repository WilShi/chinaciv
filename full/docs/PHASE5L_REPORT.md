# ChinaCiv Phase 5L additive Hunan ESA WorldCover report

Date: 2026-11-28
Branch: `full-version`
Verified baseline: `9884af78f4df0c6d8236daddb1c8fafd8663f8da`
Scope: one bounded batch adding **Hunan (430000)** to the preserved Phase 5B Jiangsu/Zhejiang, Phase 5F Anhui/Shanghai, Phase 5G Shandong, Phase 5H Jiangxi, Phase 5I Fujian, Phase 5J Henan and Phase 5K Hubei aggregates. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No subsequent development stage was started.

## Baseline, source assessment and bounded batch

The starting HEAD was exactly `9884af78f4df0c6d8236daddb1c8fafd8663f8da` (Phase 5K), whose parent is `6a146387d8eebb26ef30abe3effa996742d12f5a`. The worktree contained only the approved root `docs/DATA_SOURCES_FULL.md` modification, whose SHA-256 remained `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`. It was not staged, committed or overwritten. `reference/` and root `data/raw/` were not edited. No other writer or subagent was started.

The three frozen official S3 index pages contain 2,651 unique map tiles. Exact Hunan-polygon/3°-tile intersection was independently recomputed before production edits. Hunan intersects eight tiles: new `N24E108`, plus cached `N24E111`, `N24E114`, `N27E108`, `N27E111`, `N27E114`, `N30E108` and `N30E111`. Seven cached files matched the frozen index, manifest byte counts and SHA-256 values and passed COG/licence parsing. Only the one missing official file was downloaded. No old source was redownloaded or replaced.

The combined ten-provincial-unit plan has **26 GeoTIFFs / 2,363,570,558 selected bytes**. Final cache is **2,364,275,369 bytes**, below the 4 GiB hard budget. It contains 30 files: 26 GeoTIFFs, three frozen S3 index XMLs and `manifest.json`; the manifest has 29 source entries. The production 26-tile world build took **1,335.8 s** and wrote a 1,538,785-byte `land_cover.json` with SHA-256 `763d471f695ac6ff2cda398fc3215be035d1cb967a99dffd6a115b1cf64eeb30`.

The selected new URL returned HEAD 200 with the frozen-index content length and byte-range support. ESA data-access, CC BY 4.0 and the DOI all returned HTTP 200; the DOI resolved to `https://zenodo.org/records/7254221`. Product metadata remains ESA WorldCover 10 m 2021 v200 / algorithm V2.0.0, EPSG:4326/WGS 84, CC BY 4.0. Embedded class metadata and attribution were checked in the new COG.

### Newly acquired official bytes

| File | Exact request/final URL | Retrieved UTC | Bytes | SHA-256 |
|---|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N24E108_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N24E108_Map.tif` | 2026-11-28T10:32:30+00:00 | 98,380,842 | `c8bc926e71d619269f0528a360dba3bcabac2b353e9e750ffa91e6e75841bd19` |

The first post-fetch comparison counted the expected `manifest.json` provenance append as an old-file change. The corrected audit excludes only that intended manifest update and confirms every old TIFF/XML byte is identical. This harness correction is recorded in `phase5l-acquisition.json`; it did not alter any source or coverage result.

Hunan adds these real matched-sample contributions by tile, derived as current total minus the frozen Phase 5K total for reused tiles and directly from current totals for the new tile:

| Tile | Phase 5K matched samples | Current matched samples | Hunan contribution |
|---|---:|---:|---:|
| `N24E108` | 0 (not cached) | 320,188 | **320,188** |
| `N24E111` | 16,117 | 1,237,936 | **1,221,819** |
| `N24E114` | 1,524,802 | 1,536,130 | **11,328** |
| `N27E108` | 192,819 | 1,281,903 | **1,089,084** |
| `N27E111` | 288,647 | 2,073,600 | **1,784,953** |
| `N27E114` | 2,046,635 | 2,073,600 | **26,965** |
| `N30E108` | 972,230 | 981,197 | **8,967** |
| `N30E111` | 2,070,949 | 2,073,604 | **2,655** |

They sum exactly to **4,465,959**, the independently aggregated Hunan batch matched/valid total. Current per-tile totals reconcile to all current matched samples.

## Actual coverage and eight-batch reconciliation

The sampling rule is unchanged: source pixel centres whose global 10 m row/column indices are divisible by 25, nominally 250 m spacing, clipped by exact province polygons and assigned to the existing 25 km grid. Equal sample-count shares are an approximate area proxy, not geodesic polygon area, a full 10 m census or administrative-city area. DataV GCJ-02 technical geometry is still directly aligned with ESA WGS84 without hiding the datum/offset caveat.

| Measure | 5B batch | 5F batch | 5G batch | 5H batch | 5I batch | 5J batch | 5K batch | **5L Hunan batch** | Current combined scope |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Covered cells in batch | 192 | 134 | 135 | 138 | 106 | 137 | 155 | **173** | **966** |
| Valid samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | 2,590,293 | 3,718,862 | 4,047,096 | **4,465,959** | **29,831,364** |
| Matched samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | 2,590,293 | 3,718,862 | 4,047,096 | **4,465,959** | **29,831,364** |
| No-data / no-data-only cells | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** | **0 / 0** |

Thirty-six Hunan cells overlap the Phase 5K combined scope, so total covered cells grow by **137**, not 173. Current land/water covered cells are **903/63**; **13,674** other cells remain null. Province-owned covered-cell counts are Shanghai 4, Jiangsu 62, Zhejiang 66, Anhui 84, Fujian 75, Henan 101, Hubei 118, Hunan 132, Jiangxi 101 and Shandong 100. These are grid ownership/coverage counts, not provincial area estimates.

`land_cover.json` is version 8 / `partial_phase_5l`. Historical controls all recompute exactly:

- `batches.phase5b_jiangsu_zhejiang`: 192 cells, 4,588,441 samples; cell-map SHA-256 `557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468`.
- `batches.phase5f_anhui_shanghai`: 134 cells, 3,252,912 samples; `d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71`. The 282-cell 5F combined state is `e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468`.
- `batches.phase5g_shandong`: 135 cells, 3,651,571 samples; `8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8`. The 401-cell state is `d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a`.
- `batches.phase5h_jiangxi`: 138 cells, 3,516,230 samples; `65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c`. The 524-cell state is `83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400`.
- `batches.phase5i_fujian`: 106 cells, 2,590,293 samples; `ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915`. The 602-cell state is `96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16`.
- `batches.phase5j_henan`: 137 cells, 3,718,862 samples; `1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71`. The 707-cell state is `670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c`.
- `batches.phase5k_hubei`: 155 cells, 4,047,096 samples; `9788a3a9954163de5a0e5415c4c9aee7bf6be204c5dee84245eba1a28df7eb2c`. The 829-cell Phase 5K state is `f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7`.
- `batches.phase5l_hunan`: the new 173-cell contribution; cell-map SHA-256 `238bdb854064a67af10bb148dbf49ac82de03212bb0ec512b5c1faf21c46a953`. Current total cell-map SHA-256 is `d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a`. Every one of 14,640 total-grid positions was checked: each current total cell is the exact sum of the eight batch class-count maps; matched/no-data arrays also reconcile per cell.

Measured class zero remains distinct from null/outside coverage. Source class 0 is excluded from valid denominators; an unmatched cell is null, while a matched cell with no no-data has numeric `no_data_samples=0`. Pasture and forest subtypes remain unavailable; permanent water class 80 does not replace ETOPO/Natural Earth semantics.

Current class-sample totals are tree 14,213,513; shrub 15,087; grass 2,033,326; cropland 9,665,751; built-up 2,202,595; bare/sparse 333,971; snow/ice 0; permanent water 1,270,938; herbaceous wetland 96,123; mangroves 60; moss/lichen 0. The Hunan contribution is tree 3,081,429; shrub 7; grass 321,532; cropland 763,252; built-up 159,957; bare/sparse 29,577; snow/ice 0; permanent water 101,871; wetland 8,334; mangroves 0; moss/lichen 0.

## UI, search, Explorer and protected records

- Land advisor reports current ten-provincial-unit totals, all ten province-owned coverage rows, the new Hunan tile hash and exact net 137-cell/4,465,959-sample growth from Phase 5K. It retains all fourteen previous city-anchor rows and adds Changsha, Xiangtan and Changde. The real tree-share lens and relief lens remain functional.
- The two Land-advisor lens buttons retain the Phase 5K `adv-lensbtn` high-contrast treatment. Real desktop and mobile Chromium measured endpoint ratios **5.5314767:1 and 8.6952029:1** for each button. Neither desktop nor 390 px mobile has horizontal overflow.
- City View uses current scoped wording and exact cell aggregates for all seventeen desktop anchors. Changsha, Wuhan, protected Nanjing and protected Ningbo also run at 390×844 with Chinese/English search, map framing, City View and no horizontal overflow.
- Almanac startup uses eager `world.land_cover.coverage`; the Phase 5K historical paragraph is fixed at 25 tiles/829 cells/25,365,405 samples, while the Phase 5L paragraph reports current totals and the three Hunan anchors.
- Changsha uses real existing Natural Earth ID `ne-1159151369` and reviewed administrative-city join `430100`. Xiangtan `ne-1159140809` and Changde `ne-1159147011` are also existing real city records; no unreviewed administrative-city join was invented for either. Wuhan/Xiantao and every earlier anchor remain present.
- Explorer separately filters real Changsha prefecture `430100`, clicks its geometry and verifies selection/framing. County search verifies `430102`→`430100`→`430000`. Previous Wuhan/Yichang administrative and county paths remain covered.

| City | Stable ID / reviewed adcode | Cell | Valid samples | Tree share |
|---|---|---:|---:|---:|
| Changsha | `ne-1159151369` / `430100` | 10208 | **34,373** | **0.46693626** |
| Xiangtan | `ne-1159140809` / no reviewed admin-city join | 10331 | **34,250** | **0.46788322** |
| Changde | `ne-1159147011` / no reviewed admin-city join | 9961 | **34,620** | **0.51016753** |
| Wuhan | `ne-1159151367` / `420100` | 9357 | 35,139 | 0.20757563 |
| Xiantao | `ne-1159146997` / no reviewed admin-city join | 9477 | 35,039 | 0.13316590 |
| Nanjing | `ne-1159151385` / `320100` | 8635 | 35,721 | 0.36692702 |
| Ningbo | `ne-1159149925` / `330200` | 9373 | 34,859 | 0.56349865 |

All three Hunan cells are independently recomputed from source pixels in focused Python; previous city recomputation tests remain green. Admin coverage remains **333/333 prefectures and 2,819/2,842 counties**, 23 real gaps and 3,152 features. `world.county=-1`, `world.counties=[]` and statistical `counties.json=[]` remain unchanged. Ningbo–Zhoushan remains a separate 1,377,090,000-tonne record with coordinates/x/y/cell/province null and zero port glyphs; the Ningbo city point is not used as its location. Rail OD/trade remains `empty_phase_1` with no routes/zones. The 900-frame trailer remains 9,251,746 bytes with SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`; it was not rerendered.

## Observed verification

Commands ran from `full/` except the explicitly noted root MVP run.

| Check | Actual result |
|---|---|
| Frozen-index batch assessment/network preflight | PASS; exact eight-tile Hunan plan, seven cached sources verified, one HEAD 200 response, ESA/CC/DOI pages reachable. |
| Online acquisition/source tests | PASS; one real download, exact bytes/UTC/request/final URL/hash, old TIFF/XML identity and 4 GiB budget. Source-focused tests **2/2 PASS** in 10.755 s. |
| `python3 -m pipeline build world --force` | PASS in 1,335.8 s; actual 26-tile sample counts above. Eight-batch all-14,640-cell reconciliation passed during metric extraction. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**, plus two existing NOTE empty contracts. |
| Focused Phase 5A–5L + physical + required cities + ports | **91/91 PASS** in 159.090 s; zero failures/errors/skips. Includes seventeen distinct historical/current city source-pixel paths and eight-batch per-cell reconciliation. |
| Root MVP from repository root | **15/15 PASS** in 4.588 s. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **94/94 PASS** across all web/development JS including test JS, plus test MJS files. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0; component check only, no render. Existing Node module-type warning is non-failing and unchanged in scope. |
| `node tests/phase5l_acceptance.mjs` | **162/162 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Covers seventeen desktop City Views, Changsha/Wuhan/Nanjing/Ningbo mobile paths, both Land lenses and contrast, search/framing, Explorer/admin paths, Almanac and trade/port guards. |
| Delivery JPEG decode/nonblank/color checks | **23/23 PASS** using PIL actual decode; eighteen 1440×900 desktop images and five 390×844 mobile images; quality 90 requested in the passing Chromium capture. |
| Offline rebuild and immutable-input audit | **PASS**, 2026-11-28T11:14:12+00:00–2026-11-28T11:40:00+00:00, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 1,395.9 s and returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All 30 WorldCover cache files, 4 root raw files, 192 reference files, the root document and trailer were unchanged. |

The old full Python and full browser suites were not unnecessarily rerun for this bounded batch. Related Phase 5A–5L tests, root MVP, JS/HTTP and focused real-Chromium acceptance were run instead. No package/deployment was produced. The current model cannot directly inspect image pixels visually; no subjective visual-review claim is made beyond the actual Chromium DOM/canvas/style assertions and PIL decode/statistical checks.

## Delivery JPEGs and logs

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/`, captured with quality 90 and written only after all 162 Chromium assertions passed:

- `phase5l-landcover-desktop.jpg` and `phase5l-mobile-landcover.jpg` — current ten-unit Land advisor and both corrected lens buttons.
- `phase5l-changsha-cityview.jpg`, `phase5l-xiangtan-cityview.jpg`, `phase5l-changde-cityview.jpg` — new Hunan city-anchor land-cover details.
- `phase5l-wuhan-cityview.jpg`, `phase5l-xiantao-cityview.jpg`, `phase5l-zhengzhou-cityview.jpg`, `phase5l-luoyang-cityview.jpg`, `phase5l-fuzhou-cityview.jpg`, `phase5l-xiamen-cityview.jpg`, `phase5l-nanchang-cityview.jpg`, `phase5l-ganzhou-cityview.jpg`, `phase5l-jinan-cityview.jpg`, `phase5l-qingdao-cityview.jpg`, `phase5l-shanghai-cityview.jpg`, `phase5l-hefei-cityview.jpg`, `phase5l-nanjing-cityview.jpg`, `phase5l-ningbo-cityview.jpg` — preserved city/protected interactions.
- `phase5l-mobile-changsha.jpg`, `phase5l-mobile-wuhan.jpg`, `phase5l-mobile-nanjing.jpg`, `phase5l-mobile-ningbo.jpg` — 390×844 mobile search/City View acceptance.

`phase5l-delivery.json` is generated after the successful offline audit, final contract and one permitted local commit. It records exact commit/parent, sources/hashes, current and batch coverage, test counts, image/log dimensions and SHA-256, protected hashes and final worktree state. Evidence includes preflight/acquisition/process, world/downstream builds, contracts, focused/root Python, JS/syntax/HTTP/MP4, Chromium report/log, JPEG validation and offline audit files.

## Remaining gaps and non-claims

- Only Shanghai, Jiangsu, Zhejiang, Anhui, Fujian, Henan, Hubei, Hunan, Jiangxi and Shandong have this verified land-cover scope. **13,674 cells remain null**. No national coverage was zero-filled, inferred or downloaded for appearance's sake.
- County coverage remains exactly 2,819/2,842 with 23 genuine gaps. No county statistics, rail OD, port coordinates or trailer frames were added. DataV remains technical demonstration geometry, not approved standard-map evidence.
- The unrelated root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted. `reference/`, root `data/raw/` and the completed trailer were not modified.
- No `git push`, public deployment, external message or subsequent development stage occurred.
