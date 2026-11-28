# ChinaCiv Phase 5P additive Chongqing ESA WorldCover report

Date: 2026-11-28
Task: `chinaciv_phase5p_20261128`
Branch: `full-version`
Verified baseline: `025b42c6d6f2e3216e012c3df5689be03be10f45`
Scope: one bounded batch adding **Chongqing (500000)** to every preserved Phase 5B/5F/5G/5H/5I/5J/5K/5L/5M/5N/5O aggregate. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No Phase 5Q or subsequent stage was started.

## Baseline, full Chongqing geometry and source audit

The starting HEAD was `025b42c6d6f2e3216e012c3df5689be03be10f45`, tree `fc80e4dd110fe2c5cee0ec733b72dba23beffa38`. The only pre-existing worktree modification was root `docs/DATA_SOURCES_FULL.md`, SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`; it was never staged, committed or overwritten. No other writer or development subagent was started. Root `data/raw/` and `reference/` were not edited.

Chongqing's DataV source geometry is a MultiPolygon with **5 polygons, 5 rings and 590 vertices**, bounds 105.296526–110.200019 E / 28.162837–32.201266 N. All polygons/rings/vertices were retained; nothing was cropped to reduce downloads. Exact per-polygon theoretical-grid intersection gives **four tiles**. All four are present in the frozen **2,651-tile official S3 inventory**: two newly cached files (`N27E105`, `N30E105`) and two reused files (`N27E108`, `N30E108`). There are **no Chongqing unpublished theoretical tiles or geometry-driven no-data gaps**. Hainan's previous three unpublished tiles and 14 associated polygons remain explicit no-data and are unchanged.

The combined fourteen-provincial-unit plan has **44 GeoTIFFs / 3,280,722,679 selected bytes**. Final cache is **3,281,436,630 bytes**, below 4 GiB. It contains 48 files: 44 GeoTIFFs, three index XMLs and `manifest.json`; the manifest has 47 source entries. The pre-download conservative projection, including 1 MiB manifest growth, was 3,282,484,188 bytes. Actual free disk before download was 20,995,821,568 bytes. Two new objects total **256,948,212 bytes**. All 42 old TIFFs, three old XMLs and every old manifest entry remained byte/semantically identical.

Both new objects returned HEAD 200 with exact frozen-index lengths. ESA data-access, CC BY 4.0 and DOI pages returned 200 with the expected product and licence text. Every new COG passed 36000×36000 dimensions, 1024px blocks, uint8/single-band DEFLATE, no-data 0, EPSG:4326/WGS84, algorithm V2.0.0, CC-BY 4.0, ESA WorldCover 2021 and Copernicus attribution checks. Offline source processing exited 0 in 55 s.

### Newly acquired official bytes

| File | Retrieved UTC | Bytes | SHA-256 |
|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N27E105_Map.tif` | 2026-11-28T18:49:06+00:00 | 143,402,968 | `d2d2cb358b348eb540abda1b133de6b31192b6f845fc301c7e18821431a7091e` |
| `ESA_WorldCover_10m_2021_v200_N30E105_Map.tif` | 2026-11-28T18:49:26+00:00 | 113,545,244 | `9c0aa8a2af23745510c2d9cedaf6028e8e591262bc988fd8094d2bcdfeb16290` |

Each request URL and final URL is `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/<filename>`; exact values, HEAD evidence and UTC are in the acquisition/network JSON and manifest. The product is ESA WorldCover 2021 v200 under CC BY 4.0, DOI `https://doi.org/10.5281/zenodo.7254221`, with attribution `© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium`.

## Production build and per-tile reconciliation

The direct `python3 -m pipeline build world --force` exited 0 after **1,819.0 s** (1,819 s outer elapsed). Downstream builders exited 0 in 53 s without rebuilding world. `land_cover.json` is 2,084,339 bytes, SHA-256 `a436775ceec3912b1c073b452cfd42a727283e65d318e4401d7e7e1018f8af57`.

Per-tile contribution is computed as current matched samples minus the Phase 5O baseline for the same tile. The four values sum exactly to Chongqing's **1,776,514 matched samples**.

| Tile | Phase 5O matched | Current matched | Chongqing contribution |
|---|---:|---:|---:|
| `N27E105` (new) | 0 | 630,033 | **630,033** |
| `N27E108` (reused) | 1,281,903 | 1,608,843 | **326,940** |
| `N30E105` (new) | 0 | 207,948 | **207,948** |
| `N30E108` (reused) | 981,197 | 1,592,790 | **611,593** |
| **Total** | | | **1,776,514** |

## Actual coverage and twelve-batch reconciliation

The unchanged sampling rule selects source pixel centres at global row/column indices divisible by 25 (nominal 250 m), clips with the complete province polygons and assigns samples to the existing 25 km hexes. Equal sample-count shares are an approximate area proxy, not legal/administrative area or a full 10 m census. DataV GCJ-02/ESA WGS84 alignment caveats remain explicit. The existing grid-owner rule is unchanged.

| Measure | Chongqing batch | Current combined scope |
|---|---:|---:|
| Valid cells | **79** | **1,353** |
| Valid samples | **1,776,514** | **40,884,449** |
| Matched samples | **1,776,514** | **40,893,863** |
| No-data | **0** | **9,414** |
| No-data-only cells | **0** | **10** |

Twenty Chongqing valid cells overlap the Phase 5O valid-cell set, so net growth is **79 − 20 = 59**. Current covered land/water cells are **1,234/119**; Chongqing owns 49 covered cells under the existing grid-owner rule. The other **13,287 cells remain null**. Chongqing batch cell-map SHA-256 is `25d918cf4f4a844f9eafd8b29b3881d8a1e2324cd86a6d88bc9ac7fc065fc0cf`; current total is `106a303172fd055861ab9465103c01c092326840461cdce8b1c044f126c1b1e1`.

All eleven historical batch cell maps and every historical combined hash through Phase 5O remain exact. The Phase 5O baseline is 42 tiles/1,294 cells/39,107,935 valid samples, SHA-256 `ec896a41bc4351f5e688d8934e5ec35668cfadb37bf7d5044c9f5174389ecc22`. All 14,640 current grid positions were recomputed as the exact sum of twelve batch class-count maps; matched/no-data and world cover/pct arrays reconcile per cell. The ten previous no-data-only cells retain their real counts and null valid/cover/pct; Chongqing adds no no-data-only cell and no measured-zero substitution.

Current class totals are tree 22,267,284; shrub 15,181; grass 2,881,665; cropland 10,898,476; built-up 2,649,664; bare/sparse 429,239; snow/ice 0; permanent water 1,640,721; wetland 99,036; mangroves 3,183; moss/lichen 0. Chongqing contributes tree 1,348,506; shrub 1; grass 90,794; cropland 251,420; built-up 48,350; bare/sparse 11,725; permanent water 25,712; wetland 6; snow/ice, mangroves and moss/lichen 0.

## UI, city/admin anchors and protected records

- Land advisor shows fourteen province rows, 26 Natural Earth city-anchor rows, two new tile hashes, four Chongqing tile contributions and current no-data/null semantics. Separate Chongqing and Hainan admin tables distinguish direct-county representative cells, Sanya and Sansha's no-cell state.
- Chongqing uses existing Natural Earth `ne-1159151327` and reviewed admin-city join `500000`: cell **9829**, **34,788** valid samples, tree **0.67580775**. Wanzhou uses existing `ne-1159146887` with no reviewed join: cell **9344**, **34,868** valid samples, tree **0.85201331**. Both independently recompute from Chongqing source pixels. No Natural Earth point or admin-city join was invented.
- Explorer verifies `500103`→`500000` and `500101`→`500000` as county→direct-municipality paths. No `500100` prefecture is fabricated. Yuzhong and Wanzhou use existing DataV representative cells 9829 and 9344; feature `land_cover` remains null because these are admin features, not county statistics.
- English `Chongqing` exposed a real same-name search-ranking edge: the province's larger population previously outranked the city on a full-text tie. Exact Natural Earth `name_en` now receives highest city priority. Chinese/English search, map framing, City View and mobile were rerun for Chongqing, Wanzhou, Nanjing and Ningbo. The initial failed acceptance wrote no JPEG and is preserved.
- Sansha `460300` remains `cell=null`, `representative_point_source=datav_point_no_cell`, 599 source vertices and `land_cover=null`. Hainan's Haikou/Sanya semantics are unchanged.
- Nanjing and Ningbo retain stable IDs/adcodes/cells/samples/tree shares, Chinese/English search, map framing, City View and mobile acceptance. Ningbo–Zhoushan port coordinates/x/y/cell/province remain null with zero glyphs. Trade remains `empty_phase_1` with no routes/zones.
- Admin coverage remains 333/333 prefectures, 2,819/2,842 counties, 23 gaps and 3,152 features; statistical/world county arrays remain empty. The 900-frame trailer remains 9,251,746 bytes, SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`.

## Observed verification

| Check | Actual result |
|---|---|
| Full-geometry/index/network/disk preflight | PASS; all 5 polygons mapped to four theoretical tiles, all four published; two HEAD 200 new objects; no Chongqing missing tile. 4 GiB and actual disk checks passed before download. |
| Acquisition/source tests | PASS; two downloads, exact URL/UTC/bytes/hash/COG/licence, old sources unchanged. Source tests **2/2 PASS** in 21.627 s. |
| World/downstream builds | PASS; world exit 0 in 1,819.0 s, downstream exit 0 in 53 s. |
| Contracts | **16 PASS / 0 WARN / 0 FAIL**. |
| Focused Phase 5A–5P + physical + required cities + ports | **119/119 PASS** in 336.964 s; zero failures/errors/skips. The initial run had four stale tile-list failures and one test type error; five targeted corrections passed in 95.980 s before the complete clean rerun. |
| Root MVP / JS unit / JS syntax / HTTP | **15/15**, **6/6**, **98/98**, **105/105** PASS. MP4 component exit 0 without rendering. |
| Real Chromium | **82/82 assertions PASS**, Chromium 149.0.7827.55, zero console errors/failed resources. Initial 28/29 run exposed the English Chongqing ranking bug and wrote no JPEG; the fix was followed by a complete clean rerun. |
| JPEG validation | **13/13 PASS** with PIL decode/dimensions/nonblank/color/hash checks; eight 1440×900 desktop and five 390×844 mobile images, requested quality 90. Minimum lens-button contrast **5.5314767:1**. |
| Offline rebuild and immutable-input audit | PASS, 2026-11-28T19:46:56+00:00–2026-11-28T20:23:31+00:00, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 1,956.6 s and returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All **494 cache files** (including 48 WorldCover files), 108 reviewed files, four root raw files, 192 reference files, the root document and trailer were unchanged. Wrapper elapsed was 2,195 s; the independent final contract rerun returned **16 PASS / 0 WARN / 0 FAIL**. |

The unrelated old full Python and full browser suites were not rerun. No package/deployment, external message/image or subsequent stage occurred.

## JPEG and delivery evidence

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/` and were written only after all 82 Chromium assertions passed:

- `phase5p-landcover-desktop.jpg`, `phase5p-mobile-landcover.jpg`
- `phase5p-chongqing-cityview.jpg`, `phase5p-mobile-chongqing.jpg`
- `phase5p-wanzhou-cityview.jpg`, `phase5p-mobile-wanzhou.jpg`
- `phase5p-yuzhong-explorer.jpg`, `phase5p-wanzhou-explorer.jpg`, `phase5p-sansha-explorer.jpg`
- `phase5p-nanjing-cityview.jpg`, `phase5p-mobile-nanjing.jpg`
- `phase5p-ningbo-cityview.jpg`, `phase5p-mobile-ningbo.jpg`

`phase5p-browser-report.json`, browser log, JPEG validation/decode logs, source/build/test logs and offline audit retain exact evidence. `phase5p-delivery.json` and its SHA-256 sidecar are generated only after the offline audit, final contract and one local commit; an independent validator checks exact commit tree, committed bytes, all source/cache hashes, full geometry, coverage, tests, JPEGs and protected inputs.

Remaining non-claims: only the named fourteen provincial units have this scoped land cover; 13,287 cells remain null. County geometry remains 2,819/2,842 with 23 genuine gaps. No national coverage, county statistics, rail OD, port location, Sansha representative cell or trailer frames were added. The root document edit remains preserved and uncommitted.
