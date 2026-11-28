# ChinaCiv Phase 5Q additive Sichuan ESA WorldCover report

Date: 2026-11-28
Task: `chinaciv_phase5q_20261128`
Branch: `full-version`
Verified baseline: `f203ebf2eea0b3a0b0f2e5611747808e95f1dc72`
Scope: one bounded batch adding **Sichuan (510000)** to every preserved Phase 5B/5F–5P aggregate. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No Phase 5R or subsequent stage was started.

## Baseline, full Sichuan geometry and source audit

The starting HEAD was `f203ebf2eea0b3a0b0f2e5611747808e95f1dc72`, tree `eef8fd7a8b7848fc8fc62b31742d073141f530f8`. The only pre-existing worktree modification was root `docs/DATA_SOURCES_FULL.md`, SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`; it was never staged, committed or overwritten. No other writer or development subagent was started. Root `data/raw/` and `reference/` were not edited.

Sichuan's DataV source geometry is a MultiPolygon with **4 polygons, 4 rings and 1,187 vertices**, bounds 97.347829–108.546838 E / 26.045920–34.312923 N. All geometry was retained; nothing was cropped for download convenience. Exact per-polygon theoretical-grid intersection gives **14 tiles**. All are present in the frozen **2,651-tile official S3 inventory**: ten newly cached files and four reused files (`N24E102`, `N27E105`, `N30E105`, `N30E108`). There are **no Sichuan unpublished theoretical tiles or geometry-driven no-data gaps**. Hainan's previous three unpublished tiles and 14 associated polygons remain explicit no-data.

The combined fifteen-provincial-unit plan has **54 GeoTIFFs / 4,184,751,903 selected bytes**. Final cache is **4,185,470,937 bytes**, below 4 GiB by 109,496,359 bytes. It contains 58 files: 54 GeoTIFFs, three index XMLs and `manifest.json`; the manifest has 57 source entries. The pre-download conservative projection including 1 MiB manifest growth was 4,186,514,430 bytes; actual free disk was 21,214,797,824 bytes. Ten new objects total **904,029,224 bytes**. All 44 old TIFFs, three old XMLs and every old manifest entry remained byte/semantically identical.

All ten new objects returned HEAD 200 with exact frozen-index lengths. ESA data-access, CC BY 4.0 and DOI pages returned 200. Every new COG passed 36000×36000 dimensions, 1024px blocks, uint8/single-band DEFLATE, no-data 0, EPSG:4326/WGS84, V2.0.0, CC-BY 4.0, ESA WorldCover 2021 and Copernicus attribution checks. Offline source processing exited 0 in 66.3 s.

### Newly acquired official bytes

| File | Retrieved UTC | Bytes | SHA-256 |
|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N24E099_Map.tif` | 2026-11-28T20:56:53+00:00 | 122,787,872 | `b296fb2218fe1533eb6d693ea249c1d664cef0b7815c49061e83fe5c799452d1` |
| `ESA_WorldCover_10m_2021_v200_N27E096_Map.tif` | 2026-11-28T20:57:08+00:00 | 96,124,189 | `fad67c5665b16eb8eb9a580ed56c226c87b215d97f829f44f4511279981a8ff4` |
| `ESA_WorldCover_10m_2021_v200_N27E099_Map.tif` | 2026-11-28T20:57:22+00:00 | 84,036,195 | `9912c024c9995ec522dee8e742a8d0bec445dad4d96fe36590bf0ebb74470894` |
| `ESA_WorldCover_10m_2021_v200_N27E102_Map.tif` | 2026-11-28T20:57:41+00:00 | 119,425,887 | `c4ace3d034a41739ed872fc20a35fef791086bea5c0169a8226ea12732745c20` |
| `ESA_WorldCover_10m_2021_v200_N30E096_Map.tif` | 2026-11-28T20:57:55+00:00 | 87,758,216 | `6cd23633cbcdf8f7da8c96b7cc2d4912e69a694158f9e41cf0d1d1c9b70a837c` |
| `ESA_WorldCover_10m_2021_v200_N30E099_Map.tif` | 2026-11-28T20:58:06+00:00 | 70,568,090 | `8ac5f32b69a39cdd5304ef33cdd962b4c0b39573f132060c99e0cc204c695605` |
| `ESA_WorldCover_10m_2021_v200_N30E102_Map.tif` | 2026-11-28T20:58:22+00:00 | 103,720,346 | `03b137637b20922f19409e8a1b2a3db65efd83a0f9b782c887f13ed9fc878ff4` |
| `ESA_WorldCover_10m_2021_v200_N33E096_Map.tif` | 2026-11-28T20:58:35+00:00 | 82,459,347 | `08f4ec13a54926fd9bd0d0a0d5c9e1438f1fc127547d07b5646bb1cbaf982da3` |
| `ESA_WorldCover_10m_2021_v200_N33E099_Map.tif` | 2026-11-28T20:58:44+00:00 | 52,475,157 | `6a80a977123eaa7c7ffc1d3edc264aa1a83dd9ca1582a3edeba6d33459dbef63` |
| `ESA_WorldCover_10m_2021_v200_N33E102_Map.tif` | 2026-11-28T20:58:57+00:00 | 84,673,925 | `4d227cf042c5dc94438f24d287a04d7d714bd0a1f8bb0f790f4e4f40bdf2da38` |

Each request/final URL is `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/<filename>`. Product, licence, DOI and attribution remain ESA WorldCover 2021 v200, CC BY 4.0, `https://doi.org/10.5281/zenodo.7254221`, and `© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium`.

## Production build and per-tile reconciliation

The direct `python3 -m pipeline build world --force` exited 0 after **2,688.8 s** (2,689 s outer elapsed). Downstream builders exited 0 in 70 s. `land_cover.json` is 2,530,595 bytes, SHA-256 `589c238d05acf187c7e1719fa32cce53af32af2e183c28641219c097d731f1d9`.

Per-tile contribution is current matched samples minus the Phase 5P baseline for that tile. The 14 values sum exactly to Sichuan's **10,548,088 matched samples**.

| Tile | Phase 5P matched | Current matched | Sichuan contribution |
|---|---:|---:|---:|
| `N24E099` (new) | 0 | 102,681 | **102,681** |
| `N24E102` (reused) | 30,787 | 201,865 | **171,078** |
| `N27E096` (new) | 0 | 38 | **38** |
| `N27E099` (new) | 0 | 1,483,995 | **1,483,995** |
| `N27E102` (new) | 0 | 1,572,075 | **1,572,075** |
| `N27E105` (reused) | 630,033 | 1,041,852 | **411,819** |
| `N30E096` (new) | 0 | 365,810 | **365,810** |
| `N30E099` (new) | 0 | 1,960,657 | **1,960,657** |
| `N30E102` (new) | 0 | 2,025,442 | **2,025,442** |
| `N30E105` (reused) | 207,948 | 1,809,007 | **1,601,059** |
| `N30E108` (reused) | 1,592,790 | 1,674,629 | **81,839** |
| `N33E096` (new) | 0 | 289,787 | **289,787** |
| `N33E099` (new) | 0 | 54,688 | **54,688** |
| `N33E102` (new) | 0 | 427,120 | **427,120** |

## Actual coverage and thirteen-batch reconciliation

The unchanged rule samples source pixel centres at global row/column indices divisible by 25 (nominal 250 m), clips with complete province polygons and assigns samples to existing 25 km hexes. Shares are an approximate area proxy, not legal/administrative area or a full 10 m census. DataV GCJ-02/ESA WGS84 and grid-owner caveats remain explicit.

| Measure | Sichuan batch | Current combined scope |
|---|---:|---:|
| Valid cells | **370** | **1,700** |
| Valid samples | **10,548,088** | **51,432,537** |
| Matched samples | **10,548,088** | **51,441,951** |
| No-data | **0** | **9,414** |
| No-data-only cells | **0** | **10** |

23 Sichuan valid cells overlap the Phase 5P valid-cell set, so net growth is **370 − 23 = 347**. Current covered land/water cells are **1,581/119**; Sichuan owns 306 covered cells under grid-owner semantics. The other **12,940 cells remain null**. Sichuan batch cell-map SHA-256 is `83f166814b9424c5ae7ebd1e831d51f877031527db261a902182239885897c2e`; current total is `f0fa9cc9a43a67940b6d642a65bfd8853569c1b46ee26700a07cae65dd8a7098`.

All twelve historical batch cell maps and every historical combined hash through Phase 5P remain exact. The Phase 5P baseline is 44 tiles/1,353 cells/40,884,449 valid samples, SHA-256 `106a303172fd055861ab9465103c01c092326840461cdce8b1c044f126c1b1e1`. All 14,640 current grid positions recompute as the exact sum of thirteen batch class-count maps; matched/no-data and world cover/pct arrays reconcile per cell. The ten previous no-data-only cells retain real counts and null valid/cover/pct; Sichuan adds no no-data-only cell.

## UI, city/admin anchors and protected records

- Land advisor shows fifteen province rows, 32 existing Natural Earth city-anchor rows, ten new tile hashes and current no-data/null semantics. Sichuan, Chongqing and Hainan admin records remain distinct.
- Explorer verifies **510107→510100→510000** and **510703→510700→510000**, with real selection/framing. Chengdu 510100 and Mianyang 510700 use existing admin representative cells 9457 and 9093; Mianyang's Natural Earth point remains cell 9092.
- All six existing Sichuan Natural Earth anchors independently recompute from source pixels. Only Chengdu has a reviewed admin-city join; no other join or point was invented.

| City | Natural Earth ID | Reviewed adcode | Cell | Valid | Tree share |
|---|---|---:|---:|---:|---:|
| Chengdu | `ne-1159151533` | 510100 | 9457 | 35,126 | 0.40081422 |
| Nanchong | `ne-1159149131` | null / no reviewed join | 9461 | 35,135 | 0.53732745 |
| Luzhou | `ne-1159147025` | null / no reviewed join | 10070 | 34,534 | 0.46554121 |
| Neijiang | `ne-1159149133` | null / no reviewed join | 9825 | 34,750 | 0.4385036 |
| Suining | `ne-1159148461` | null / no reviewed join | 9460 | 35,172 | 0.63928693 |
| Mianyang | `ne-1159149899` | null / no reviewed join | 9092 | 35,543 | 0.49767886 |

- Chinese/English search, map framing, City View and mobile acceptance cover all six Sichuan cities plus Nanjing and Ningbo. The Phase 5P exact-English city ranking fix remains installed.
- Sansha remains `cell=null`, `representative_point_source=datav_point_no_cell`, 599 vertices and `land_cover=null`. Haikou/Sanya and Chongqing protections are unchanged.
- Nanjing `ne-1159151385`/320100 and Ningbo `ne-1159149925`/330200 retain IDs, cells, samples/tree shares and desktop/mobile interactions. Ningbo–Zhoushan coordinates/x/y/cell/province remain null with zero glyphs. Trade remains `empty_phase_1` with no routes/zones.
- Admin coverage remains 333/333 prefectures, 2,819/2,842 counties, 23 gaps and 3,152 features; statistical/world county arrays remain empty. The trailer remains 9,251,746 bytes, SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`.

## Observed verification

| Check | Actual result |
|---|---|
| Full-geometry/index/network/disk preflight | PASS; 4 polygons mapped to 14 theoretical tiles, all published; ten HEAD 200 new objects; 4 GiB and disk checks passed before download. |
| Acquisition/source tests | PASS; ten downloads with exact URL/UTC/bytes/hash/COG/licence; old sources unchanged. Source tests **2/2 PASS** in 27.619 s. |
| World/downstream builds | PASS; world exit 0 in 2,688.8 s, downstream exit 0 in 70 s. |
| Contracts | **16 PASS / 0 WARN / 0 FAIL**. |
| Focused Phase 5A–5Q + physical + required cities + ports | **126/126 PASS** in 418.849 s. Initial historical-test adaptation failures were corrected, targeted checks passed, then the complete clean run was executed. |
| Root MVP / JS unit / JS syntax / HTTP | **15/15** in 3.844 s, **6/6**, **99/99**, **105/105** PASS. MP4 component exit 0 without rendering. |
| Real Chromium | **139/139 assertions PASS**, Chromium 149.0.7827.55, zero console errors/failed resources. |
| JPEG validation | **21/21 PASS**, quality 90, PIL decode/dimensions/nonblank/color/hash; twelve 1440×900 desktop and nine 390×844 mobile images. Minimum lens contrast 5.5314767:1. |
| Offline rebuild and immutable-input audit | PASS, 2026-11-28T22:14:03+00:00–2026-11-28T23:05:39+00:00, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 2835.2 s and returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All **504 cache files** (including 58 WorldCover files), 108 reviewed files, 4 root raw files, 192 reference files, the root document and trailer were unchanged. Wrapper elapsed was 3096 s; the independent final contract rerun returned **16 PASS / 0 WARN / 0 FAIL**. |

The unrelated old full Python and full browser suites were not rerun. No package/deployment, external message/image or subsequent stage occurred.

## JPEG and delivery evidence

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/` and were written only after all 139 Chromium assertions passed:

- Desktop/mobile Land: `phase5q-landcover-desktop.jpg`, `phase5q-mobile-landcover.jpg`
- Explorer/protection: `phase5q-chengdu-explorer.jpg`, `phase5q-mianyang-explorer.jpg`, `phase5q-sansha-explorer.jpg`
- Desktop City View: `phase5q-chengdu-cityview.jpg`, `phase5q-nanchong-cityview.jpg`, `phase5q-luzhou-cityview.jpg`, `phase5q-neijiang-cityview.jpg`, `phase5q-suining-cityview.jpg`, `phase5q-mianyang-cityview.jpg`, `phase5q-nanjing-cityview.jpg`, `phase5q-ningbo-cityview.jpg`
- Mobile: `phase5q-mobile-chengdu.jpg`, `phase5q-mobile-nanchong.jpg`, `phase5q-mobile-luzhou.jpg`, `phase5q-mobile-neijiang.jpg`, `phase5q-mobile-suining.jpg`, `phase5q-mobile-mianyang.jpg`, `phase5q-mobile-nanjing.jpg`, `phase5q-mobile-ningbo.jpg`

`phase5q-delivery.json` and its SHA-256 sidecar are generated only after the offline audit, final contract and one local commit; an independent validator reads back exact commit/tree, committed bytes, sources, caches, batches, coverage, tests, JPEGs and protected inputs.

Remaining non-claims: only the named fifteen provincial units have this scoped land cover; 12,940 cells remain null. County geometry remains 2,819/2,842 with 23 genuine gaps. No national coverage, county statistics, rail OD, port location, Sansha representative cell or trailer frames were added. The root document edit remains preserved and uncommitted.
