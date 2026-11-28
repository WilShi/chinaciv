# ChinaCiv Phase 5K additive Hubei ESA WorldCover report

Date: 2026-11-28
Branch: `full-version`
Verified baseline: `6a146387d8eebb26ef30abe3effa996742d12f5a`
Scope: one bounded batch adding **Hubei (420000)** to the preserved Phase 5B Jiangsu/Zhejiang, Phase 5F Anhui/Shanghai, Phase 5G Shandong, Phase 5H Jiangxi, Phase 5I Fujian and Phase 5J Henan aggregates, plus a local contrast correction for the two Land-advisor lens buttons. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No subsequent development stage was started.

## Baseline, source assessment and bounded batch

The starting HEAD was exactly `6a146387d8eebb26ef30abe3effa996742d12f5a` (`6a14638`, Phase 5J). The worktree contained only the approved root `docs/DATA_SOURCES_FULL.md` modification, whose SHA-256 remained `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`. It was not staged, committed or overwritten. `reference/` and root `data/raw/` had zero diff. No other writer or subagent was started. Initial free disk was about 21.8 GB on the workspace filesystem and 9.17 GB on the overlay, enough for the bounded 183,911,634-byte addition.

The three frozen official S3 index pages contain 2,651 unique map tiles. Exact Hubei-polygon/3°-tile intersection was independently recomputed before production edits. Hubei intersects eight tiles: new `N27E108`, `N30E108`, plus existing `N27E111`, `N27E114`, `N30E111`, `N30E114`, `N33E108`, `N33E111`. Only the two missing official files were downloaded. No other province was substituted or added.

The combined nine-provincial-unit plan has **25 GeoTIFFs / 2,265,189,716 selected bytes**. Final cache is **2,265,894,019 bytes**, below the existing 4 GiB hard budget. It contains 29 files: 25 GeoTIFFs, three frozen S3 index XMLs and `manifest.json`; the manifest has 28 source entries. The production 25-tile world build took **1,161.6 s** and wrote a 1,345 kB `land_cover.json`.

Every selected new URL returned HEAD 200 with the frozen-index content length and byte-range support. ESA data-access, CC BY 4.0 and the DOI all returned HTTP 200 in this Phase 5K preflight; the DOI resolved to `https://zenodo.org/records/7254221`. This differs from Phase 5J's environment-specific 403 and is recorded as observed, not rewritten historically. Product metadata remains ESA WorldCover 10 m 2021 v200 / algorithm V2.0.0, EPSG:4326/WGS 84, CC BY 4.0. The embedded 11-class metadata and attribution were checked in both new COGs. Attribution remains **© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium**.

The first preflight log line labelled `COMBINED_TILES 28` mistakenly counted three XML index files in addition to the 25 GeoTIFFs. The byte total was already the correct 25-TiF sum. The log retains an explicit correction and `phase5k-preflight.json` stores only the corrected 25-filename `combined_tiles`; no source bytes or coverage results were changed by this label correction.

### Newly acquired official bytes

| File | Exact request/final URL | Retrieved UTC | Bytes | SHA-256 |
|---|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N27E108_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N27E108_Map.tif` | 2026-11-28T09:24:39+00:00 | 104,585,846 | `117231962600d1ee37e22317218fdace56f2c40c98c2ac87de22d95cea4d07fa` |
| `ESA_WorldCover_10m_2021_v200_N30E108_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N30E108_Map.tif` | 2026-11-28T09:24:50+00:00 | 79,325,788 | `673f25109b986a7bf0ce2ec51e0de7ead9141d94c7dccf4a3bbee8cb6bb82ee2` |

Raw GeoTIFFs remain local-only under the existing gitignore; exact URLs, final URLs, retrieval times, bytes, hashes and derived aggregates are committed. Manifest SHA-256 is `1fa611f7ea834a9595dfd55ddf8b190cba96fedaed1a4343414e45ba4485bc38`. No old source file was redownloaded or replaced; all 23 old GeoTIFFs and three old index files were independently compared with the Phase 5K baseline hashes.

Hubei adds these real matched-sample contributions by tile, derived as current total minus the frozen Phase 5J total for reused tiles and directly from current totals for the two new tiles:

| Tile | Phase 5J matched samples | Current matched samples | Hubei contribution |
|---|---:|---:|---:|
| `N27E108` | 0 (not cached) | 192,819 | **192,819** |
| `N27E111` | 63,575 | 288,647 | **225,072** |
| `N27E114` | 1,821,562 | 2,046,635 | **225,073** |
| `N30E108` | 0 (not cached) | 972,230 | **972,230** |
| `N30E111` | 377,322 | 2,070,949 | **1,693,627** |
| `N30E114` | 1,406,042 | 2,073,600 | **667,558** |
| `N33E108` | 97,517 | 160,466 | **62,949** |
| `N33E111` | 1,555,322 | 1,563,090 | **7,768** |

They sum exactly to **4,047,096**, the independently aggregated Hubei batch matched/valid total. Current per-tile totals reconcile to all current matched samples. New tiles are not described as containing only Hubei nationally; they simply have zero contribution from the prior scoped provinces.

## Actual coverage and seven-batch reconciliation

The sampling rule is unchanged: source pixel centres whose global 10 m row/column indices are divisible by 25, nominally 250 m spacing, clipped by exact province polygons and assigned to the existing 25 km grid. Equal sample-count shares are an approximate area proxy, not geodesic polygon area, a full 10 m census or administrative-city area. DataV GCJ-02 technical geometry is still directly aligned with ESA WGS84 without hiding the datum/offset caveat.

| Measure | 5B batch | 5F batch | 5G batch | 5H batch | 5I batch | 5J batch | **5K Hubei batch** | Current combined scope |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Covered cells in batch | 192 | 134 | 135 | 138 | 106 | 137 | **155** | **829** |
| Valid samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | 2,590,293 | 3,718,862 | **4,047,096** | **25,365,405** |
| Matched samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | 2,590,293 | 3,718,862 | **4,047,096** | **25,365,405** |
| No-data / no-data-only cells | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** | **0 / 0** |

Thirty-three Hubei cells overlap the Phase 5J combined scope, so total covered cells grow by **122**, not 155. Current land/water covered cells are **766/63**; **13,811** other cells remain null. Province-owned covered-cell counts are Shanghai 4, Jiangsu 62, Zhejiang 66, Anhui 84, Fujian 75, Henan 101, Hubei 118, Jiangxi 101 and Shandong 100. These are grid ownership/coverage counts, not provincial area estimates.

`land_cover.json` is version 7 / `partial_phase_5k`. The following historical controls all recompute exactly:

- `batches.phase5b_jiangsu_zhejiang`: 192 cells, 4,588,441 valid samples; canonical cell-map SHA-256 `557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468`.
- `batches.phase5f_anhui_shanghai`: 134 cells, 3,252,912 valid samples; canonical cell-map SHA-256 `d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71`. The 282-cell 5F combined state is `e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468`.
- `batches.phase5g_shandong`: 135 cells, 3,651,571 valid samples; SHA-256 `8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8`. The 401-cell 5G state is `d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a`.
- `batches.phase5h_jiangxi`: 138 cells, 3,516,230 valid samples; SHA-256 `65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c`. The 524-cell 5H state is `83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400`.
- `batches.phase5i_fujian`: 106 cells, 2,590,293 valid samples; SHA-256 `ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915`. The 602-cell 5I state is `96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16`.
- `batches.phase5j_henan`: 137 cells, 3,718,862 valid samples; SHA-256 `1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71`. The 707-cell Phase 5J total is `670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c`.
- `batches.phase5k_hubei`: the new 155-cell contribution; canonical cell-map SHA-256 `9788a3a9954163de5a0e5415c4c9aee7bf6be204c5dee84245eba1a28df7eb2c`. Current total cell-map SHA-256 is `f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7`. Every one of 14,640 total-grid positions was checked: each current total cell is the exact sum of the seven batch class-count maps; matched/no-data arrays also reconcile per cell.

Measured class zero remains distinct from null/outside coverage. Source class 0 is excluded from valid denominators; an unmatched cell is null, while a matched cell with no no-data has numeric `no_data_samples=0`. Pasture and forest subtypes remain unavailable; permanent water class 80 does not replace ETOPO/Natural Earth semantics.

Current class-sample totals are tree 11,132,084; shrub 15,080; grass 1,711,794; cropland 8,902,499; built-up 2,042,638; bare/sparse 304,394; snow/ice 0; permanent water 1,169,067; herbaceous wetland 87,789; mangroves 60; moss/lichen 0. The Hubei contribution is tree 2,346,907; shrub 6; grass 242,352; cropland 1,100,569; built-up 148,515; bare/sparse 38,366; snow/ice 0; permanent water 162,622; wetland 7,759; mangroves 0; moss/lichen 0.

## UI, search, Explorer and protected records

- Land advisor reports current nine-provincial-unit totals, all nine province-owned coverage rows, both new Hubei tile hashes and exact net 122-cell/4,047,096-sample growth from Phase 5J. It retains twelve previous city-anchor rows, adds Wuhan/Xiantao and retains the real tree-share lens.
- The two Land-advisor lens buttons now use the existing `adv-lensbtn` class instead of unstyled low-contrast native buttons. No unrelated UI was redesigned. Real desktop and mobile Chromium computed `rgb(236,208,142)` text over `linear-gradient(rgb(58,80,104),rgb(34,50,68))`; measured contrast ratios at the two endpoints are **5.53:1 and 8.70:1** for each button. Both lenses activate their real map state and neither desktop nor 390 px mobile has horizontal overflow.
- City View uses the current scoped wording and exact cell aggregates for all fourteen desktop anchors. Wuhan, protected Nanjing and protected Ningbo also run at 390×844 without horizontal overflow.
- Almanac startup continues to use eager `world.land_cover.coverage`; the Phase 5J historical paragraph is fixed at 23 tiles/707 cells/21,318,309 samples, while the Phase 5K paragraph uses current totals and records the Yichang/Xiantao evidence distinction.
- Wuhan has the real existing Natural Earth ID `ne-1159151367` and reviewed administrative-city join `420100`. **Yichang is absent from the selected real `cities.json` data**, so no Natural Earth ID or administrative-city join `420500` is invented. The second source-pixel anchor is real Xiantao `ne-1159146997`, with no reviewed admin-city join.
- Wuhan, Xiantao and all previous Natural Earth city English/Chinese searches, real map framing and City View details are exercised in Chromium. Shanghai retains its existing same-name English province path.
- Explorer separately filters to real Wuhan prefecture `420100` and Yichang prefecture `420500`, clicks each row and verifies the selected geometry/map path. County searches verify `420102`→`420100`→`420000` and `420502`→`420500`→`420000`; an existing administrative geometry is not confused with a Natural Earth city record.

| City | Stable ID / reviewed adcode | Cell | Valid samples | Tree share |
|---|---|---:|---:|---:|
| Wuhan | `ne-1159151367` / `420100` | 9357 | **35,139** | **0.20757563** |
| Xiantao | `ne-1159146997` / no reviewed admin-city join | 9477 | **35,039** | **0.13316590** |
| Nanjing | `ne-1159151385` / `320100` | 8635 | **35,721** | **0.36692702** |
| Ningbo | `ne-1159149925` / `330200` | 9373 | **34,859** | **0.56349865** |

Both Hubei cells are independently recomputed from source pixels in focused Python; the previous twelve city recomputation tests remain green. Admin coverage remains **333/333 prefectures and 2,819/2,842 counties**, 23 real gaps and 3,152 features. `world.county=-1`, `world.counties=[]` and statistical `counties.json=[]` remain unchanged. Ningbo–Zhoushan remains a separate 1,377,090,000-tonne record with coordinates/x/y/cell/province null and zero port glyphs. Rail OD/trade remains `empty_phase_1` with no routes/zones. The 900-frame trailer remains 9,251,746 bytes with SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`; it was not rerendered.

## Observed verification

Commands ran from `full/` except the explicitly noted root MVP run.

| Check | Actual result |
|---|---|
| Frozen-index batch assessment/network preflight | PASS; exact eight-tile Hubei plan, two HEAD 200 responses, ESA/CC/DOI pages reachable. Initial 28-label XML counting error explicitly corrected to 25 GeoTIFFs. |
| Online fetch/process | PASS; two real downloads, exact bytes/UTC/request/final URLs/hashes, 25-tile COG/licence/index validation. Source-focused tests **2/2 PASS** in 9.314 s. |
| `python3 -m pipeline build world --force` | PASS in 1,161.6 s; actual 25-tile sample counts above. Seven-batch all-14,640-cell reconciliation passed during metric extraction. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**, plus two existing NOTE empty contracts. |
| Focused Phase 5A–5K + physical + required cities + ports | **85/85 PASS** in 112.488 s; zero failures/errors/skips. Includes fourteen distinct historical/current city source-pixel paths and seven-batch per-cell reconciliation. |
| Root MVP from repository root | **15/15 PASS** in 3.916 s. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **93/93 PASS** across all web/development JS including test JS, plus test MJS files. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0; component check only, no render. |
| `node tests/phase5k_acceptance.mjs` | **132/132 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Covers fourteen desktop City Views, Wuhan/Nanjing/Ningbo mobile paths, both Land lenses and contrast, search/framing, Explorer/admin paths, Almanac and trade/port guards. |
| Delivery JPEG decode/nonblank/color checks | **19/19 PASS** using PIL actual decode; fifteen 1440×900 desktop images and four 390×844 mobile images; quality 90 requested in the passing Chromium capture. |
| Offline rebuild and immutable-input audit | **PASS**, 2026-11-28T09:54:30–10:15:01Z, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 1,094.4 s and returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All 29 WorldCover cache files, 4 root raw files, 192 reference files, the root document and trailer were unchanged. |

The old full Python and full browser suites were not unnecessarily rerun for this bounded batch. Related Phase 5A–5K tests, root MVP, JS/HTTP and focused real-Chromium acceptance were run instead. No package/deployment was produced. The current model cannot directly inspect image pixels visually; no subjective visual-review claim is made beyond the actual Chromium DOM/canvas/style assertions and PIL decode/statistical checks.

## Delivery JPEGs and logs

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/`, captured with quality 90 and written only after all 132 Chromium assertions passed:

- `phase5k-landcover-desktop.jpg` and `phase5k-mobile-landcover.jpg` — current nine-unit Land advisor, both corrected lens buttons and real tree lens.
- `phase5k-wuhan-cityview.jpg` and `phase5k-xiantao-cityview.jpg` — new Hubei city-anchor land-cover details.
- `phase5k-zhengzhou-cityview.jpg`, `phase5k-luoyang-cityview.jpg`, `phase5k-fuzhou-cityview.jpg`, `phase5k-xiamen-cityview.jpg`, `phase5k-nanchang-cityview.jpg`, `phase5k-ganzhou-cityview.jpg`, `phase5k-jinan-cityview.jpg`, `phase5k-qingdao-cityview.jpg`, `phase5k-shanghai-cityview.jpg`, `phase5k-hefei-cityview.jpg`, `phase5k-nanjing-cityview.jpg`, `phase5k-ningbo-cityview.jpg` — preserved city/protected interactions.
- `phase5k-mobile-wuhan.jpg`, `phase5k-mobile-nanjing.jpg`, `phase5k-mobile-ningbo.jpg` — 390×844 mobile search/City View acceptance.

`phase5k-delivery.json` was generated after the successful offline audit, final contract and one permitted local commit. It records exact commit/parent, sources/hashes, current and batch coverage, test counts, image/log dimensions and SHA-256, protected hashes and final worktree state. Evidence includes preflight/acquisition/process, world/downstream builds, contract, focused/root Python, JS/syntax/HTTP/MP4, Chromium report/log, JPEG validation and offline audit files.

## Remaining gaps and non-claims

- Only Shanghai, Jiangsu, Zhejiang, Anhui, Fujian, Henan, Hubei, Jiangxi and Shandong have this verified land-cover scope. **13,811 cells remain null**. No national coverage was zero-filled, inferred or downloaded for appearance's sake.
- County coverage remains exactly 2,819/2,842 with 23 genuine gaps. No county statistics, rail OD, port coordinates or trailer frames were added. DataV remains technical demonstration geometry, not approved standard-map evidence.
- The unrelated root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted. `reference/`, root `data/raw/` and the completed trailer were not modified.
- No `git push`, public deployment, external message or subsequent development stage occurred.
