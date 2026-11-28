# ChinaCiv Phase 5M additive Guangdong ESA WorldCover report

Date: 2026-11-28
Branch: `full-version`
Verified baseline: `6b2f0811eb7bbf56f0bd885a5dbbc89bf6a2b31c`
Scope: one bounded batch adding **Guangdong (440000)** to the preserved Phase 5B Jiangsu/Zhejiang, Phase 5F Anhui/Shanghai, Phase 5G Shandong, Phase 5H Jiangxi, Phase 5I Fujian, Phase 5J Henan, Phase 5K Hubei and Phase 5L Hunan aggregates. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No subsequent development stage was started.

## Baseline, source assessment and bounded batch

The starting HEAD was exactly `6b2f0811eb7bbf56f0bd885a5dbbc89bf6a2b31c` (Phase 5L). The worktree contained only the approved root `docs/DATA_SOURCES_FULL.md` modification, whose SHA-256 remained `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`. It was not staged, committed or overwritten. `reference/` and root `data/raw/` were not edited. Process inspection found no other ChinaCiv writer; no other writer or subagent was started.

The three frozen official S3 index pages contain 2,651 unique map tiles. Exact Guangdong-polygon/3°-tile intersection was independently recomputed before production edits. Guangdong intersects eight tiles: new `N18E108`, `N18E114`, `N21E108`, `N21E111`, plus cached `N21E114`, `N21E117`, `N24E111` and `N24E114`. The four cached files matched the frozen index, manifest byte counts and SHA-256 values and passed COG/licence parsing. Only the four missing official files were downloaded. No old source was redownloaded or replaced.

The combined eleven-provincial-unit plan has **30 GeoTIFFs / 2,607,509,136 selected bytes**. Final cache is **2,608,215,979 bytes**, below the 4 GiB hard budget. It contains 34 files: 30 GeoTIFFs, three frozen S3 index XMLs and `manifest.json`; the manifest has 33 source entries. The production 30-tile world build took **1,478.6 s** with exit code 0 and wrote a 1,720,407-byte `land_cover.json` with SHA-256 `cb64c220acebbe061de8fe61c055d6d84fa4e14b9c2945752af5886c4753b85c`.

The four new URLs returned HEAD 200 with the frozen-index content lengths and byte-range support. ESA data-access, CC BY 4.0 and the DOI all returned HTTP 200; page text contained the expected product/year and `Attribution 4.0 International`, and the DOI resolved to `https://zenodo.org/records/7254221`. Product metadata remains ESA WorldCover 10 m 2021 v200 / algorithm V2.0.0, EPSG:4326/WGS 84, CC BY 4.0. Embedded class metadata and attribution were checked in every new COG.

### Newly acquired official bytes

| File | Exact request/final URL | Retrieved UTC | Bytes | SHA-256 |
|---|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N18E108_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N18E108_Map.tif` | 2026-11-28T12:00:15+00:00 | 43,115,466 | `6fceb7876a47898297c9ddc7be7957bfc16382fe85489344addacac5b1b723fb` |
| `ESA_WorldCover_10m_2021_v200_N18E114_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N18E114_Map.tif` | 2026-11-28T12:00:17+00:00 | 2,004,366 | `0b55b9ce8b92fcf34b0b304c27529461a8fb8b664f92c575376113964b607f08` |
| `ESA_WorldCover_10m_2021_v200_N21E108_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N21E108_Map.tif` | 2026-11-28T12:00:31+00:00 | 111,126,504 | `bed57ab256b7943852154d10c7b2153fc96f5b8e6a203b6956e81a81e3a2bcfb` |
| `ESA_WorldCover_10m_2021_v200_N21E111_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N21E111_Map.tif` | 2026-11-28T12:00:43+00:00 | 87,692,242 | `adeea611f361fc82058e964a0f936b8ccb51136defcfb43c4ef36037165e7fd4` |

Request and final URL are identical for each file. The post-fetch comparison confirms all 26 old TIFFs and three old XMLs are byte-identical; only the intended four source files and manifest provenance entries were added.

### Per-tile matched-sample reconciliation

Guangdong contributions are current total minus frozen Phase 5L total for reused tiles and current totals for the four new tiles. Counts include no-data, so they sum to the Guangdong matched total, not only its valid total.

| Tile | Phase 5L matched | Current matched | Guangdong contribution |
|---|---:|---:|---:|
| `N18E108` | 0 (not cached) | 113,804 | **113,804** |
| `N18E114` | 0 (not cached) | 4,117 | **4,117** |
| `N21E108` | 0 (not cached) | 277,470 | **277,470** |
| `N21E111` | 0 (not cached) | 1,355,615 | **1,355,615** |
| `N21E114` | 859 | 825,549 | **824,690** |
| `N21E117` | 58,089 | 67,074 | **8,985** |
| `N24E111` | 1,237,936 | 1,806,599 | **568,663** |
| `N24E114` | 1,536,130 | 2,073,600 | **537,470** |

They sum exactly to **3,690,814 matched samples**, comprising **3,687,944 valid + 2,870 no-data**. Current per-tile totals reconcile to all current matched samples.

## Actual coverage and nine-batch reconciliation

The sampling rule is unchanged: source pixel centres whose global 10 m row/column indices are divisible by 25, nominally 250 m spacing, clipped by exact province polygons and assigned to the existing 25 km grid. Equal sample-count shares are an approximate area proxy, not geodesic polygon area, a full 10 m census or administrative-city area. DataV GCJ-02 technical geometry is still directly aligned with ESA WGS84 without hiding the datum/offset caveat.

| Measure | 5B batch | 5F batch | 5G batch | 5H batch | 5I batch | 5J batch | 5K batch | 5L batch | **5M Guangdong batch** | Current combined scope |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Valid cells in batch | 192 | 134 | 135 | 138 | 106 | 137 | 155 | 173 | **159** | **1,094** |
| Valid samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | 2,590,293 | 3,718,862 | 4,047,096 | 4,465,959 | **3,687,944** | **33,519,308** |
| Matched samples | 4,588,441 | 3,252,912 | 3,651,571 | 3,516,230 | 2,590,293 | 3,718,862 | 4,047,096 | 4,465,959 | **3,690,814** | **33,522,178** |
| No-data / no-data-only cells | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | **2,870 / 2** | **2,870 / 2** |

Thirty-one Guangdong valid cells overlap the Phase 5L combined scope, so total covered cells grow by **128**, not 159. Current land/water covered cells are **1,008/86**; **13,546** other cells have no valid sample and retain null cover/pct. Province-owned covered-cell counts are Shanghai 4, Jiangsu 62, Zhejiang 66, Anhui 84, Fujian 75, Guangdong 111, Henan 101, Hubei 118, Hunan 132, Jiangxi 101 and Shandong 100. These are grid ownership/coverage counts, not provincial area estimates.

`land_cover.json` is version 9 / `partial_phase_5m`. Historical controls all recompute exactly:

- `batches.phase5b_jiangsu_zhejiang`: 192 cells, 4,588,441 samples; cell-map SHA-256 `557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468`.
- `batches.phase5f_anhui_shanghai`: 134 cells, 3,252,912 samples; `d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71`. The 282-cell 5F combined state is `e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468`.
- `batches.phase5g_shandong`: 135 cells, 3,651,571 samples; `8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8`. The 401-cell state is `d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a`.
- `batches.phase5h_jiangxi`: 138 cells, 3,516,230 samples; `65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c`. The 524-cell state is `83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400`.
- `batches.phase5i_fujian`: 106 cells, 2,590,293 samples; `ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915`. The 602-cell state is `96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16`.
- `batches.phase5j_henan`: 137 cells, 3,718,862 samples; `1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71`. The 707-cell state is `670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c`.
- `batches.phase5k_hubei`: 155 cells, 4,047,096 samples; `9788a3a9954163de5a0e5415c4c9aee7bf6be204c5dee84245eba1a28df7eb2c`. The 829-cell state is `f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7`.
- `batches.phase5l_hunan`: 173 cells, 4,465,959 samples; `238bdb854064a67af10bb148dbf49ac82de03212bb0ec512b5c1faf21c46a953`. The 966-cell Phase 5L state is `d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a`.
- `batches.phase5m_guangdong`: the new 159-valid-cell contribution; cell-map SHA-256 `ce328271b8e17dfe5bc4b61b9f0f8a8d510c2848cdb78cd1fdf589aa05af36b6`. Current total cell-map SHA-256 is `52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870`. Every one of 14,640 total-grid positions was checked: each current total cell is the exact sum of the nine batch class-count maps; matched/no-data arrays also reconcile per cell.

Measured class zero remains distinct from null/outside coverage. Source class 0 is excluded from valid denominators. No-data-only cells **12657** (849 matched/no-data) and **12780** (2,021 matched/no-data) have null valid/cover/pct while preserving those real counts. An entirely unmatched cell has null matched/no-data. A covered cell with no no-data has numeric `no_data_samples=0`. Pasture and forest subtypes remain unavailable; permanent water class 80 does not replace ETOPO/Natural Earth semantics.

Current class-sample totals are tree 16,740,651; shrub 15,143; grass 2,340,455; cropland 10,023,538; built-up 2,453,478; bare/sparse 386,180; snow/ice 0; permanent water 1,460,704; herbaceous wetland 97,961; mangroves 1,198; moss/lichen 0. The Guangdong contribution is tree 2,527,138; shrub 56; grass 307,129; cropland 357,787; built-up 250,883; bare/sparse 52,209; snow/ice 0; permanent water 189,766; wetland 1,838; mangroves 1,138; moss/lichen 0.

## UI, search, Explorer and protected records

- Land advisor reports current eleven-provincial-unit totals, all eleven province-owned coverage rows, the four new tile hashes and exact net 128-cell/3,687,944-valid-sample growth from Phase 5L. It retains the Phase 5L historical 26 tiles/966 cells/29,831,364 valid samples and all seventeen previous city-anchor rows while adding Guangzhou, Shenzhen and Zhanjiang. The real tree-share lens and relief lens remain functional.
- The two Land-advisor lens buttons retain the Phase 5K `adv-lensbtn` high-contrast treatment. Desktop and mobile Chromium measure both endpoints; neither desktop nor 390 px mobile has horizontal overflow.
- City View uses current scoped wording and exact cell aggregates for twenty desktop anchors. Guangzhou, Shenzhen, Zhanjiang, Changsha, Wuhan, protected Nanjing and protected Ningbo also run at 390×844 with Chinese/English search, map framing, City View and no horizontal overflow.
- Almanac startup uses eager `world.land_cover.coverage`; the Phase 5L historical paragraph is fixed at 26 tiles/966 cells/29,831,364 samples, while the Phase 5M paragraph reports current totals and the three Guangdong anchors.
- Guangzhou uses real existing Natural Earth ID `ne-1159151331` and reviewed administrative-city join `440100`; Shenzhen uses `ne-1159151215` / `440300`. Zhanjiang `ne-1159149797` remains an existing real Natural Earth point with `official_city=null`; no unreviewed 440800 join was invented. Admin-city geometry and Natural Earth point semantics remain separate.
- Explorer separately filters real Guangzhou `440100`, Shenzhen `440300` and Zhanjiang `440800` prefectures, clicks their real geometry and verifies selection/framing. County searches verify `440104`→`440100`→`440000`, `440305`→`440300`→`440000` and `440802`→`440800`→`440000`. Previous Wuhan/Yichang/Changsha administrative paths remain covered.

| City | Stable ID / reviewed adcode | Cell | Valid samples | Tree share |
|---|---|---:|---:|---:|
| Guangzhou | `ne-1159151331` / `440100` | 12041 | **32,922** | **0.42354657** |
| Shenzhen | `ne-1159151215` / `440300` | 12164 | **32,825** | **0.47405942** |
| Zhanjiang | `ne-1159149797` / no reviewed admin-city join | 12766 | **32,471** | **0.47325306** |
| Changsha | `ne-1159151369` / `430100` | 10208 | 34,373 | 0.46693626 |
| Wuhan | `ne-1159151367` / `420100` | 9357 | 35,139 | 0.20757563 |
| Nanjing | `ne-1159151385` / `320100` | 8635 | 35,721 | 0.36692702 |
| Ningbo | `ne-1159149925` / `330200` | 9373 | 34,859 | 0.56349865 |

All three Guangdong cells are independently recomputed from source pixels in focused Python; previous city recomputation tests remain in the same suite. Admin coverage remains **333/333 prefectures and 2,819/2,842 counties**, 23 real gaps and 3,152 features. `world.county=-1`, `world.counties=[]` and statistical `counties.json=[]` remain unchanged. Ningbo–Zhoushan remains a separate 1,377,090,000-tonne record with coordinates/x/y/cell/province null and zero port glyphs; the Ningbo city point is not used as its location. Rail OD/trade remains `empty_phase_1` with no routes/zones. The 900-frame trailer remains 9,251,746 bytes with SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`; it was not rerendered.

## Observed verification

Commands ran from `full/` except the explicitly noted root MVP run.

| Check | Actual result |
|---|---|
| Frozen-index batch assessment/network preflight | PASS; exact eight-tile Guangdong plan, four cached sources verified, four HEAD 200 responses, ESA/CC/DOI page content reachable and matched. |
| Online acquisition/source tests | PASS; four real downloads, exact bytes/UTC/request/final URL/hash, old TIFF/XML identity and 4 GiB budget. Source-focused tests **2/2 PASS** in 13.152 s. |
| `python3 -m pipeline build world --force` | PASS in 1,478.6 s; actual 30-tile sample counts above. Nine-batch all-14,640-cell reconciliation passed during metric extraction. An initial launcher only failed because `/usr/bin/time` was unavailable; it ran no build. The direct Python recovery exit code was 0 and is recorded separately in the same log. |
| Downstream builds | PASS, exit 0 in 52 s; all admin/city/citizen/disaster/district/infrastructure/resource/state/lens/military/optional/wonder/catalog outputs rebuilt without rebuilding world in that command. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**, plus two existing NOTE empty contracts. The initial run exposed an old checker assumption about no-data-only cells; the checker now preserves their real matched/no-data counts while requiring null valid/cover/pct, and the complete contract rerun passes. |
| Focused Phase 5A–5M + physical + required cities + ports | **98/98 PASS** in 172.903 s; zero failures/errors/skips. Includes twenty distinct historical/current city source-pixel paths, exact Guangdong admin paths, two no-data-only cells and nine-batch per-cell reconciliation. The initial run had two stale test assumptions (current versus historical tile totals and the expanded required-city inventory); both were corrected and all 98 tests were rerun to this clean result. |
| Root MVP from repository root | **15/15 PASS** in 3.691 s. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **95/95 PASS** across all web/development JS including test JS, plus test MJS files. An initial NUL-file-list harness error was retained and corrected; the final full rerun passed after the last JS edit. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0; component check only, no render. Existing Node module-type warning is non-failing and unchanged in scope. |
| `node tests/phase5m_acceptance.mjs` | **213/213 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Covers twenty desktop City Views, Guangzhou/Shenzhen/Zhanjiang/Changsha/Wuhan/Nanjing/Ningbo mobile paths, both Land lenses and contrast, Chinese/English search/framing, Explorer/admin paths, Almanac and trade/port guards. |
| Delivery JPEG decode/nonblank/color checks | **29/29 PASS** using PIL actual decode; twenty-one 1440×900 desktop images and eight 390×844 mobile images; quality 90 requested in the passing Chromium capture. Desktop/mobile minimum measured lens-button endpoint contrast is **5.5314767:1**; the other endpoint is 8.6952029:1. |
| Offline rebuild and immutable-input audit | **PASS**, 2026-11-28T12:45:40+00:00–2026-11-28T13:12:52+00:00, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 1,452.4 s and returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All **480 cache files** (including 34 WorldCover cache files), 108 reviewed files, four root raw files, 192 reference files, the root document and trailer were unchanged. The independent final contract rerun also returned **16 PASS / 0 WARN / 0 FAIL**. |

The old full Python and full browser suites were not unnecessarily rerun for this bounded batch. Related Phase 5A–5M tests, root MVP, JS/HTTP and focused real-Chromium acceptance were run instead. No package/deployment was produced. Image claims are limited to actual Chromium DOM/canvas/style assertions and PIL decode/statistical checks.

## Delivery JPEGs and logs

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/`, captured with quality 90 and written only after all 213 Chromium assertions passed:

- `phase5m-landcover-desktop.jpg` and `phase5m-mobile-landcover.jpg` — current eleven-unit Land advisor and both corrected lens buttons.
- `phase5m-guangzhou-cityview.jpg`, `phase5m-shenzhen-cityview.jpg`, `phase5m-zhanjiang-cityview.jpg` — new Guangdong city-anchor land-cover details.
- `phase5m-wuhan-cityview.jpg`, `phase5m-xiantao-cityview.jpg`, `phase5m-zhengzhou-cityview.jpg`, `phase5m-luoyang-cityview.jpg`, `phase5m-fuzhou-cityview.jpg`, `phase5m-xiamen-cityview.jpg`, `phase5m-nanchang-cityview.jpg`, `phase5m-ganzhou-cityview.jpg`, `phase5m-jinan-cityview.jpg`, `phase5m-qingdao-cityview.jpg`, `phase5m-shanghai-cityview.jpg`, `phase5m-hefei-cityview.jpg`, `phase5m-nanjing-cityview.jpg`, `phase5m-ningbo-cityview.jpg`, `phase5m-changsha-cityview.jpg`, `phase5m-xiangtan-cityview.jpg`, `phase5m-changde-cityview.jpg` — every preserved city/protected desktop interaction.
- `phase5m-mobile-guangzhou.jpg`, `phase5m-mobile-shenzhen.jpg`, `phase5m-mobile-zhanjiang.jpg`, `phase5m-mobile-changsha.jpg`, `phase5m-mobile-wuhan.jpg`, `phase5m-mobile-nanjing.jpg`, `phase5m-mobile-ningbo.jpg` — 390×844 mobile search/City View acceptance.

`phase5m-browser-report.json`, `phase5m-browser.log`, `phase5m-jpeg-validation.json` and `phase5m-jpeg-decode.log` retain the exact assertions, browser version, console/resource results, image hashes/dimensions and measured contrast. No image was sent to a user or external channel.

`phase5m-delivery.json` is generated after the successful offline audit, final contract and one permitted local commit. It records exact commit/parent, sources/hashes, current and batch coverage, test counts, image/log dimensions and SHA-256, protected hashes and final worktree state. Evidence includes preflight/acquisition/process, world/downstream builds, contracts, focused/root Python, JS/syntax/HTTP/MP4, Chromium report/log, JPEG validation and offline audit files.

## Remaining gaps and non-claims

- Only Shanghai, Jiangsu, Zhejiang, Anhui, Fujian, Guangdong, Henan, Hubei, Hunan, Jiangxi and Shandong have this verified land-cover scope. **13,546 cells have no valid sample and remain null**. No national coverage was zero-filled, inferred or downloaded for appearance's sake.
- County coverage remains exactly 2,819/2,842 with 23 genuine gaps. No county statistics, rail OD, port coordinates or trailer frames were added. DataV remains technical demonstration geometry, not approved standard-map evidence.
- The unrelated root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted. `reference/`, root `data/raw/` and the completed trailer were not modified.
- No `git push`, public deployment, external message or subsequent development stage occurred.
