# ChinaCiv Phase 5N additive Guangxi ESA WorldCover report

Date: 2026-11-28
Task: `chinaciv_phase5n_20261128`
Branch: `full-version`
Verified baseline: `82e87eacd48933ac19870304b883d7578631e6cd`
Scope: one bounded batch adding **Guangxi (450000)** to all preserved Phase 5B/5F/5G/5H/5I/5J/5K/5L/5M aggregates. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No Phase 5O or subsequent development stage was started.

## Baseline, exact source assessment and acquisition

The starting HEAD was exactly `82e87eacd48933ac19870304b883d7578631e6cd` (Phase 5M), with tree `a987e9142b7947bc01b63069e042783c2cf8ce4c`. The worktree contained only the approved root `docs/DATA_SOURCES_FULL.md` modification, SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`. It was not staged, committed or overwritten. Process inspection found no other writer; no subagent was started. `reference/` and root `data/raw/` were not edited.

The three frozen official S3 index pages contain 2,651 unique map tiles. Exact Guangxi-polygon/3°-tile intersection was independently recomputed before production edits. Guangxi intersects seven tiles: new `N21E105`, `N24E102`, `N24E105`, plus cached `N21E108`, `N21E111`, `N24E108`, `N24E111`. The four reused files matched the frozen index, manifest bytes and SHA-256 values. Only the three missing official files were downloaded. No old source was redownloaded or replaced.

The combined twelve-provincial-unit plan has **33 GeoTIFFs / 2,989,896,090 selected bytes**. Final cache is **2,990,604,460 bytes**, below the 4 GiB hard budget. It contains 37 files: 33 GeoTIFFs, three frozen S3 index XMLs and `manifest.json`; the manifest has 36 source entries. Acquisition exited 0 in 104 s. The production 33-tile world build exited 0 after **1,842.2 s** (1,843 s outer elapsed) and wrote a 1,938,324-byte `land_cover.json`, SHA-256 `f59fe8a4c713b9ee276d74b3f84e488dfbead70376c5f8e4be0fbad84ffc7cf3`.

The three new URLs returned HEAD 200 with content lengths exactly matching the frozen index. ESA data-access, CC BY 4.0 and the DOI returned HTTP 200; actual page text contained WorldCover 2021 v200, `Creative Commons Attribution 4.0 International License`, and the DOI resolved to `https://zenodo.org/records/7254221`. An initial literal-only page check looked for `CC BY 4.0`, which the ESA page expresses as the full Creative Commons name/link; that harness failure is retained and the actual licence text/link was verified rather than weakening the source requirement. Embedded EPSG:4326, algorithm V2.0.0, CC-BY 4.0, ESA WorldCover 2021 and Copernicus attribution metadata were checked in every new COG.

### Newly acquired official bytes

| File | Exact request/final URL | Retrieved UTC | Bytes | SHA-256 |
|---|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N21E105_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N21E105_Map.tif` | 2026-11-28T13:46:19+00:00 | 102,974,131 | `321baa319d64788b726b3bb808da9d987ff5e0c927dbf9bba0a5d4be15b36f92` |
| `ESA_WorldCover_10m_2021_v200_N24E102_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N24E102_Map.tif` | 2026-11-28T13:46:40+00:00 | 146,160,980 | `09c171b15458ec11c467428a978458b49f7003714d31d6bdc7aae0e6b3d465f9` |
| `ESA_WorldCover_10m_2021_v200_N24E105_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N24E105_Map.tif` | 2026-11-28T13:47:01+00:00 | 133,251,843 | `b2d6769e182af28eb1b790f8584b6f856677042d598131ea74c55886b0b86f48` |

Request and final URL are identical for each file. The post-fetch comparison confirms all 30 old TIFFs and three old XMLs are byte-identical; only the intended three source files and manifest provenance entries were added.

### Guangxi per-tile matched-sample reconciliation

For reused tiles, the Guangxi contribution is current total minus frozen Phase 5M total. New tiles have zero old contribution. Counts sum exactly to the Guangxi matched total.

| Tile | Phase 5M matched | Current matched | Guangxi contribution |
|---|---:|---:|---:|
| `N21E105` | 0 (not cached) | 880,748 | **880,748** |
| `N24E102` | 0 (not cached) | 30,787 | **30,787** |
| `N24E105` | 0 (not cached) | 702,218 | **702,218** |
| `N21E108` | 277,470 | 1,824,698 | **1,547,228** |
| `N21E111` | 1,355,615 | 1,499,191 | **143,576** |
| `N24E108` | 320,188 | 1,597,302 | **1,277,114** |
| `N24E111` | 1,806,599 | 2,073,600 | **267,001** |

They sum exactly to **4,848,672 matched and valid samples**. Guangxi has **zero no-data samples and zero no-data-only cells**. Current per-tile totals reconcile to all current matched samples.

## Actual coverage and ten-batch reconciliation

The sampling rule is unchanged: source pixel centres whose global 10 m row/column indices are divisible by 25, nominally 250 m spacing, clipped by exact province polygons and assigned to the existing 25 km grid. Equal sample-count shares are an approximate area proxy, not geodesic polygon area, a full 10 m census or administrative-city area. DataV GCJ-02 technical geometry remains directly aligned with ESA WGS84; the offset caveat is not hidden.

| Measure | 5B batch | 5F batch | 5G batch | 5H batch | 5I batch | 5J batch | 5K batch | 5L batch | 5M batch | **5N Guangxi batch** | Current combined scope |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Valid cells in batch | 192 | 134 | 135 | 138 | 106 | 137 | 155 | 173 | 159 | **191** | **1,251** |
| Valid samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | 2,590,293 | 3,718,862 | 4,047,096 | 4,465,959 | 3,687,944 | **4,848,672** | **38,367,980** |
| Matched samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | 2,590,293 | 3,718,862 | 4,047,096 | 4,465,959 | 3,690,814 | **4,848,672** | **38,370,850** |
| No-data / no-data-only cells | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 2,870 / 2 | **0 / 0** | **2,870 / 2** |

Thirty-four Guangxi valid cells overlap the Phase 5M combined scope, so total covered cells grow by **157**, not 191. Current land/water covered cells are **1,152/99**; **13,389** other cells have no valid sample and retain null cover/pct. Province-owned covered-cell counts are Shanghai 4, Jiangsu 62, Zhejiang 66, Anhui 84, Fujian 75, Guangdong 111, Guangxi 148, Henan 101, Hubei 118, Hunan 132, Jiangxi 101 and Shandong 100. These are grid ownership/coverage counts, not provincial area estimates.

`land_cover.json` is version 10 / `partial_phase_5n`. Every historical batch cell-map hash remains exact: 5B `557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468`, 5F `d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71`, 5G `8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8`, 5H `65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c`, 5I `ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915`, 5J `1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71`, 5K `9788a3a9954163de5a0e5415c4c9aee7bf6be204c5dee84245eba1a28df7eb2c`, 5L `238bdb854064a67af10bb148dbf49ac82de03212bb0ec512b5c1faf21c46a953`, and 5M `ce328271b8e17dfe5bc4b61b9f0f8a8d510c2848cdb78cd1fdf589aa05af36b6`. The 1,094-cell Phase 5M combined baseline remains `52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870`. Guangxi batch cell-map SHA-256 is `6a641214f60a276af6fa73f47656434a7c4d78f4b6342eae7e23a1a830baf43f`; current total cell-map SHA-256 is `ca346a461a4d1703906dccb5a453f00aa805b5a6ec3c254a1f39b3c904ec4d7a`.

Every one of 14,640 total-grid positions was checked: each current total cell is the exact sum of the ten batch class-count maps; matched/no-data arrays and world cover/pct also reconcile. Source class 0 remains excluded from valid denominators. Existing no-data-only cells **12657** (849) and **12780** (2,021) retain real matched/no-data counts with null valid/cover/pct. An entirely unmatched cell has null matched/no-data. Pasture and forest subtypes remain unavailable; permanent water 80 does not replace ETOPO/Natural Earth semantics.

Current class-sample totals are tree 20,392,337; shrub 15,169; grass 2,751,372; cropland 10,582,196; built-up 2,578,492; bare/sparse 412,306; snow/ice 0; permanent water 1,535,603; herbaceous wetland 98,124; mangroves 2,381; moss/lichen 0. The Guangxi contribution is tree 3,651,686; shrub 26; grass 410,917; cropland 558,658; built-up 125,014; bare/sparse 26,126; snow/ice 0; permanent water 74,899; wetland 163; mangroves 1,183; moss/lichen 0.

## UI, search, Explorer, city anchors and protected records

- Land advisor reports current twelve-provincial-unit totals, all twelve province-owned coverage rows, the three new tile hashes and exact net 157-cell/4,848,672-valid-sample growth from Phase 5M. It retains the Phase 5M historical 30 tiles/1,094 cells/33,519,308 valid samples and all twenty previous city rows while adding Nanning, Hechi and Liuzhou. The real tree-share and relief lenses remain functional.
- City View uses current scoped wording and exact current cell aggregates. Nanning, Hechi, Liuzhou, protected Nanjing and protected Ningbo are exercised at desktop and 390×844 with Chinese/English search, map framing, land-cover detail and overflow checks. Urumqi remains an explicit uncovered-null City View case, not zero.
- Almanac startup uses eager current coverage; the Phase 5M historical paragraph is fixed at 30 tiles/1,094 cells/33,519,308 samples, while Phase 5N reports current totals and the three Guangxi anchors.
- Nanning uses existing real Natural Earth ID `ne-1159151323` and reviewed administrative-city join `450100`. Hechi `ne-1159139657` and Liuzhou `ne-1159146879` retain `official_city=null`; no unreviewed join was invented. Admin geometry and Natural Earth point semantics remain separate.
- Explorer separately filters real Nanning `450100`, Hechi `451200` and Liuzhou `450200` prefectures, clicks their real geometry and verifies selection/framing. County searches verify `450102`→`450100`→`450000`, `451202`→`451200`→`450000` and `450202`→`450200`→`450000`.

| City | Stable ID / reviewed adcode | Cell | Valid samples | Tree share |
|---|---|---:|---:|---:|
| Nanning | `ne-1159151323` / `450100` | 12273 | **32,832** | **0.5693226** |
| Hechi | `ne-1159139657` / no reviewed admin-city join | 11540 | **33,341** | **0.79496715** |
| Liuzhou | `ne-1159146879` / no reviewed admin-city join | 11665 | **33,239** | **0.57080538** |
| Nanjing | `ne-1159151385` / `320100` | 8635 | 35,721 | 0.36692702 |
| Ningbo | `ne-1159149925` / `330200` | 9373 | 34,859 | 0.56349865 |

All three Guangxi cells are independently recomputed from source pixels in focused Python; their total and Guangxi-batch counts are identical. Admin coverage remains **333/333 prefectures and 2,819/2,842 counties**, 23 real gaps and 3,152 features. `world.county=-1`, `world.counties=[]` and statistical `counties.json=[]` remain unchanged. Ningbo–Zhoushan remains a separate 1,377,090,000-tonne record with coordinates/x/y/cell/province null and zero port glyphs; the Ningbo city point is not used as its location. Rail OD/trade remains `empty_phase_1` with no routes/zones. The 900-frame trailer remains 9,251,746 bytes with SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`; it was not rerendered.

## Observed verification

Commands ran from `full/` except the explicitly noted root MVP run.

| Check | Actual result |
|---|---|
| Frozen-index batch assessment/network preflight | PASS; exact seven-tile Guangxi plan, four cached sources verified, three HEAD 200 responses, ESA/CC/DOI content reachable and matched. |
| Online acquisition/source tests | PASS; three real downloads, exact bytes/UTC/request/final URL/hash, old TIFF/XML identity and 4 GiB budget. Source tests **2/2 PASS** in 17.872 s. |
| `python3 -m pipeline build world --force` | PASS, exit 0 in 1,842.2 s; actual 33-tile counts above. Ten-batch all-14,640-cell reconciliation passed during metric extraction. |
| Downstream builds | PASS, exit 0 in 57 s; admin/city/citizen/disaster/district/infrastructure/resource/state/lens/military/optional/wonder/catalog outputs completed without rebuilding world. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**, plus two existing NOTE empty contracts. |
| Focused Phase 5A–5N + physical + required cities + ports | **105/105 PASS** in 218.909 s; zero failures/errors/skips. Includes all 23 city anchors, independent Guangxi source-pixel recomputation, ten-batch per-cell reconciliation and protected admin/port/rail semantics. The initial run had one stale Phase 5M physical-status assertion; its 104/105 log is retained, the assertion was corrected and all 105 tests were rerun to this clean result. |
| Root MVP from repository root | **15/15 PASS** in 4.474 s. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **96/96 PASS** across all web/development JS and test JS/MJS; fully rerun after the final production-metric JS edit. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0; component check only, no render. Existing module-type warning is non-failing and unchanged. |
| `node tests/phase5n_acceptance.mjs` | **96/96 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Covers Nanning/Hechi/Liuzhou/Nanjing/Ningbo desktop and mobile Chinese/English search, framing and City View; real Guangxi Explorer/county paths; Land lenses and contrast; Urumqi null behavior; Almanac; and trade/port guards. |
| Delivery JPEG decode/nonblank/color checks | **12/12 PASS** using PIL actual decode, dimensions, nonblank/color and SHA-256 checks; six 1440×900 desktop images and six 390×844 mobile images, quality 90 requested and written only after all 96 Chromium assertions passed. Desktop/mobile minimum measured lens-button endpoint contrast is **5.5314767:1**. |
| Offline rebuild and immutable-input audit | **PASS**, 2026-11-28T14:33:11+00:00–2026-11-28T15:05:48+00:00, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 1,767.9 s and returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All **483 cache files** (including 37 WorldCover cache files), 108 reviewed files, four root raw files, 192 reference files, the root document and trailer were unchanged. The independent final contract rerun also returned **16 PASS / 0 WARN / 0 FAIL**. |

The unrelated old full Python and full browser suites were not rerun for this bounded batch. Related Phase 5A–5N tests, root MVP, JS/HTTP and focused real-Chromium acceptance are used instead. No package/deployment was produced. Image claims are limited to actual Chromium DOM/canvas/style assertions and PIL decode/statistical checks.

## Delivery evidence and remaining gaps

All 12 images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/`, requested quality 90 and written only after all 96 Chromium assertions passed:

- `phase5n-landcover-desktop.jpg` and `phase5n-mobile-landcover.jpg` — current twelve-unit Land advisor and both high-contrast lens buttons.
- `phase5n-nanning-cityview.jpg`, `phase5n-hechi-cityview.jpg`, `phase5n-liuzhou-cityview.jpg` — new Guangxi city-anchor land-cover details.
- `phase5n-nanjing-cityview.jpg` and `phase5n-ningbo-cityview.jpg` — protected current desktop City View records.
- `phase5n-mobile-nanning.jpg`, `phase5n-mobile-hechi.jpg`, `phase5n-mobile-liuzhou.jpg`, `phase5n-mobile-nanjing.jpg`, `phase5n-mobile-ningbo.jpg` — 390×844 mobile search/City View acceptance.

`phase5n-browser-report.json`, `phase5n-browser.log`, `phase5n-jpeg-validation.json` and `phase5n-jpeg-decode.log` retain exact assertions, browser version, console/resource results, image hashes/dimensions and measured contrast. No image was sent to a user or external channel. Build/test logs and `phase5n-offline-audit.json` retain source and deterministic-rebuild evidence. `phase5n-delivery.json` and its SHA-256 sidecar are generated only after the offline audit, final contract and one permitted local commit; an independent validator checks exact commit tree, committed bytes, sources, coverage, tests, images and protected inputs.

- Only Shanghai, Jiangsu, Zhejiang, Anhui, Fujian, Guangdong, Guangxi, Henan, Hubei, Hunan, Jiangxi and Shandong have this verified land-cover scope. **13,389 cells have no valid sample and remain null**. No national coverage was zero-filled, inferred or downloaded for appearance's sake.
- County coverage remains exactly 2,819/2,842 with 23 genuine gaps. No county statistics, rail OD, port coordinates or trailer frames were added. DataV remains technical demonstration geometry, not approved standard-map evidence.
- The unrelated root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted. `reference/`, root `data/raw/` and the completed trailer were not modified.
- No `git push`, public deployment, external message/image or subsequent development stage occurred.
