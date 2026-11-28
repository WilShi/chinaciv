# ChinaCiv Phase 5G additive Shandong ESA WorldCover report

Date: 2026-11-28
Branch: `full-version`
Verified baseline: `72f3fcf0bad1c67d1fc1627c202dd021930200d7`
Scope: one bounded batch adding **Shandong** to the preserved Phase 5B Jiangsu/Zhejiang and Phase 5F Anhui/Shanghai aggregates. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game.

## Baseline, source assessment and bounded batch

The starting HEAD was exactly `72f3fcf0bad1c67d1fc1627c202dd021930200d7`. The worktree contained only the approved root `docs/DATA_SOURCES_FULL.md` modification, whose SHA-256 remained `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`. `reference/` and root `data/raw/` had zero diff. No other build/writer was active. Initial free disk was about 28 GiB on the workspace filesystem, with about 11 GiB memory available.

The three frozen official S3 index pages and exact province-polygon/3°-tile intersection were evaluated before downloading. Candidate new-cache requirements included Shandong 3 tiles/240,429,712 bytes, Jiangxi 3 tiles/352,973,118 bytes, Fujian 5 tiles/250,547,530 bytes, Henan 5 tiles/587,103,107 bytes, Hubei 6 tiles/679,943,473 bytes and Hunan 7 tiles/759,102,039 bytes. Shandong and Jiangxi reuse the same number of existing tiles, but Shandong needs 112,543,406 fewer downloaded bytes, so **Shandong** was selected as the bounded batch.

Shandong exactly intersects six tiles: existing `N33E114`, `N33E117`, `N33E120`, plus new `N36E114`, `N36E117`, `N36E120`. The combined five-province plan has **12 tiles / 1,097,688,262 selected bytes**. Final cache is **1,098,385,954 bytes**, below the existing 4 GiB hard budget. The first production five-province world build took **564.0 s** and wrote a 747 kB `land_cover.json`.

Every selected new URL returned HEAD 200 with the frozen-index content length. ESA data-access, CC BY 4.0 and DOI `10.5281/zenodo.7254221` pages were reachable. Product metadata remains ESA WorldCover 10 m 2021 v200 / algorithm V2.0.0, EPSG:4326/WGS 84, CC BY 4.0. Both the embedded 11-class legend and attribution were checked in all three new COGs. Attribution remains **© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium**.

### Newly acquired official bytes

| File | Exact request/final URL | Retrieved UTC | Bytes | SHA-256 |
|---|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N36E114_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N36E114_Map.tif` | 2026-11-27T23:57:51+00:00 | 104,201,679 | `504166402d3e171b3ee91b8a938246ab69e2755191ffa2867a28eb5e78953850` |
| `ESA_WorldCover_10m_2021_v200_N36E117_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N36E117_Map.tif` | 2026-11-27T23:57:58+00:00 | 87,380,206 | `d399d6fa767195388143a0bd48f2fd69d830e39d081a6f2524f06d413334c466` |
| `ESA_WorldCover_10m_2021_v200_N36E120_Map.tif` | `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N36E120_Map.tif` | 2026-11-27T23:58:04+00:00 | 48,847,827 | `e20e9438176922e5fc9d9342f4adf8908f0d4c3a02b27376836a552675db31e7` |

The cache now contains **16 files**: 12 GeoTIFFs, three S3 index XMLs and `manifest.json`; the manifest contains 15 source entries. Manifest SHA-256 is `c2788407467da664cea3a3c95d5568deda8ebc9d71bf5bccfe945a9544a3c6f6`. Raw GeoTIFFs remain local-only under the existing gitignore; exact URLs, retrieval times, hashes and derived aggregates are committed.

New-tile matched-sample contributions are `N36E114` 492,353, `N36E117` 1,246,179 and `N36E120` 603,430. Shandong also adds samples to reused tiles: `N33E114` totals 981,774, `N33E117` 1,931,065 and `N33E120` 193,941. Every other per-tile count remains exactly as in Phase 5F. Tile sums reconcile to current matched samples.

## Actual coverage and three-batch reconciliation

The sampling rule is unchanged: source pixel centres whose global 10 m row/column indices are divisible by 25, nominally 250 m spacing, clipped by exact province polygons and assigned to the existing 25 km grid. Equal sample-count shares are an approximate area proxy, not geodesic polygon area, a full 10 m census or administrative-city area. DataV GCJ-02 technical geometry is still directly aligned with ESA WGS84 without hiding the datum/offset caveat.

| Measure | Phase 5B batch | Phase 5F batch | Phase 5G Shandong batch | Current combined scope |
|---|---:|---:|---:|---:|
| Province polygons | Jiangsu, Zhejiang | Anhui, Shanghai | Shandong | Shanghai, Jiangsu, Zhejiang, Anhui, Shandong |
| Exact tiles used by batch | 7 | 7 | 6 | **12** |
| Newly cached tiles | 7 original | 2 | 3 | 12 total |
| Covered cells in batch | 192 | 134 | **135** | **401** |
| Valid samples | 4,588,441 | 3,252,912 | **3,651,571** | **11,492,924** |
| Matched samples | 4,588,441 | 3,252,912 | **3,651,571** | **11,492,924** |
| No-data / no-data-only cells | 0 / 0 | 0 / 0 | **0 / 0** | **0 / 0** |

Sixteen Shandong cells overlap the Phase 5F combined scope, so total covered cells grow by **119**, not 135. Current land/water covered cells are **351/50**; **14,239** other cells remain null. Province-owned covered-cell counts are Shanghai 4, Jiangsu 62, Zhejiang 66, Anhui 84 and Shandong 100. These are grid ownership/coverage counts, not provincial area estimates.

`land_cover.json` is version 3 / `partial_phase_5g`. The following historical controls all recompute exactly:

- `batches.phase5b_jiangsu_zhejiang`: 192 cells, 4,588,441 valid samples; canonical cell-map SHA-256 `557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468`.
- `batches.phase5f_anhui_shanghai`: 134 cells, 3,252,912 valid samples; canonical cell-map SHA-256 `d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71`.
- The combined 5B+5F 282-cell Phase 5F state: SHA-256 `e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468`.
- `batches.phase5g_shandong`: the new 135-cell contribution. Every current total cell is the exact sum of the three batch class-count maps; matched/no-data arrays also reconcile per cell.

Measured class zero remains distinct from null/outside coverage. Source class 0 is excluded from valid denominators; an unmatched cell is null, while a matched cell with no no-data has numeric `no_data_samples=0`. Pasture and forest subtypes remain unavailable; permanent water class 80 does not replace ETOPO/Natural Earth semantics.

Current class-sample totals are tree 3,426,470; shrub 14,943; grass 714,437; cropland 5,052,930; built-up 1,318,271; bare/sparse 171,058; snow/ice 0; permanent water 754,243; herbaceous wetland 40,572; mangroves 0; moss/lichen 0. Zeros are real class counts inside covered cells, never substitutes for uncovered cells.

## UI, search and protected records

- Land advisor reports current five-province totals, all five province-owned coverage rows, the three new Shandong tile hashes, and exact net 119-cell/3,651,571-sample growth from Phase 5F. It retains six city-anchor rows and the real tree-share lens.
- City View uses the current scoped wording and exact cell aggregates for Jinan, Qingdao, Shanghai, Hefei, Nanjing and Ningbo. Outside coverage remains null.
- Almanac startup continues to use eager `world.land_cover.coverage`; Phase 5F historical numbers are frozen rather than dynamically overwritten by 5G, while the Phase 5G paragraph uses current totals.
- English `Shanghai` retains the existing same-name province path. Jinan, Qingdao, Hefei, Nanjing and Ningbo English city searches, all Chinese city searches, real map framing and City View details are exercised in Chromium.

| City | Stable ID / reviewed adcode | Cell | Valid samples | Tree share |
|---|---|---:|---:|---:|
| Jinan | `ne-1159151379` / `370100` | 7043 | **37,715** | **0.23887048** |
| Qingdao | `ne-1159149917` / `370200` | 7172 | **16,667** | **0.19613608** |
| Shanghai | `ne-1159151605` / `310000` | 8885 | 34,908 | 0.13323593 |
| Hefei | `ne-1159149793` / `340100` | 8753 | 35,660 | 0.20504767 |
| Nanjing | `ne-1159151385` / `320100` | 8635 | **35,721** | **0.36692702** |
| Ningbo | `ne-1159149925` / `330200` | 9373 | **34,859** | **0.56349865** |

Focused Python independently recomputes Jinan/Qingdao source pixels and retains the Phase 5F four-city recomputation tests. Admin coverage remains **333/333 prefectures and 2,819/2,842 counties**, 23 real gaps and 3,152 features. `world.county=-1`, `world.counties=[]` and statistical `counties.json=[]` remain unchanged. Ningbo–Zhoushan remains a separate 1,377,090,000-tonne record with coordinates/x/y/cell/province null and zero port glyphs. Rail OD/trade remains `empty_phase_1` with no routes/zones. The 900-frame trailer remains 9,251,746 bytes with SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`; it was not rerendered.

## Observed verification

Commands ran from `full/` except the explicitly noted root MVP run.

| Check | Actual result |
|---|---|
| Frozen-index batch assessment/network preflight | PASS; exact candidate plans, three Shandong HEAD 200 responses, licence/product/DOI pages reachable. |
| Online fetch/process | PASS; three real downloads, exact bytes/UTC/URLs/hashes, 12-tile COG/licence/index validation. |
| `python3 -m pipeline build world --force` | PASS in 564.0 s; actual 12-tile sample counts above. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**, plus two existing NOTE empty contracts. |
| Focused Phase 5A–5G + physical + required cities + ports | **61/61 PASS** in 67.182 s; zero failures/errors/skips. Includes six historical/current city source-pixel paths and three-batch per-cell reconciliation. |
| Root MVP from repository root | **15/15 PASS** in 3.614 s. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **89/89 PASS** across web/development JS and test MJS files. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0; component check only, no render. |
| `node tests/phase5g_acceptance.mjs` | **59/59 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Covers six desktop City Views, Jinan/Ningbo mobile paths, land advisor/lens, search/framing, admin/trade/port guards. |
| Delivery JPEG decode/nonblank/color checks | **9/9 PASS** using PIL actual decode; seven 1440×900 desktop and two 390×844 mobile images; quality 90 requested in the passing Chromium capture. |
| Offline rebuild and immutable-input audit | **PASS**, 2026-11-28T00:17:29–00:27:27Z, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 495.0 s and again returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All 16 WorldCover cache files, 4 root raw files, 192 reference files, the root document and trailer were unchanged. |

The old full Python and full browser suites were not unnecessarily rerun for this bounded batch. Related Phase 5A–5G tests, root MVP, JS/HTTP and focused real-Chromium acceptance were run instead. No package/deployment was produced.

### Issues found and resolved honestly

1. Two preflight helper invocations failed on shell quoting/module path before any download or cache change. The final standalone assessment with explicit `PYTHONPATH` succeeded and is the retained assessment log.
2. The first 5G contract invocation hit an `UnboundLocalError` because the new combined-5F digest check appeared before the shared aggregation-helper import. The import was moved to the function start, `n` initialization retained, and the complete contract rerun is green. No raster/output value changed.
3. The first root MVP invocation used `full/` as cwd and consequently imported `full/pipeline` instead of root MVP modules, producing one import error. The preserved failure log is `phase5g-root-mvp-wrong-cwd.log`; rerunning from the actual repository root produced the clean 15/15 result above.

## Delivery JPEGs and logs

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/`, captured with quality 90 and written only after all 59 Chromium assertions passed:

- `phase5g-landcover-desktop.jpg` — current five-province Land advisor and Shandong batch evidence.
- `phase5g-jinan-cityview.jpg` and `phase5g-qingdao-cityview.jpg` — new Shandong city-anchor land-cover details.
- `phase5g-shanghai-cityview.jpg`, `phase5g-hefei-cityview.jpg`, `phase5g-nanjing-cityview.jpg`, `phase5g-ningbo-cityview.jpg` — preserved Phase 5F/protected city interactions.
- `phase5g-mobile-jinan.jpg` and `phase5g-mobile-ningbo.jpg` — 390×844 mobile search/City View acceptance.

`phase5g-delivery.json` records exact sources/hashes, current and batch coverage, test counts, image dimensions/SHA-256, logs, protected hashes and final worktree state. Evidence includes source assessment/acquisition/process, world/downstream builds, initial and final contract logs, focused/root Python, JS/syntax/HTTP/MP4, Chromium report/log, JPEG validation and offline audit files.

## Remaining gaps and non-claims

- Only Shanghai/Jiangsu/Zhejiang/Anhui/Shandong have this verified land-cover scope. **14,239 cells remain null**. No national coverage was zero-filled, inferred or downloaded for appearance's sake.
- County coverage remains exactly 2,819/2,842 with 23 genuine gaps. No county statistics, rail OD, port coordinates or trailer frames were added. DataV remains technical demonstration geometry, not approved standard-map evidence.
- The unrelated root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted. `reference/`, root `data/raw/` and the completed trailer were not modified.
- No `git push`, public deployment, external message or subsequent development stage occurred.
