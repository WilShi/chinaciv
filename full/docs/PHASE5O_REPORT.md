# ChinaCiv Phase 5O additive Hainan ESA WorldCover report

Date: 2026-11-28
Task: `chinaciv_phase5o_20261128`
Branch: `full-version`
Verified baseline: `a059805dcd335385ce00734a80ba5bdd616c9215`
Scope: one bounded batch adding **Hainan (460000)** to every preserved Phase 5B/5F/5G/5H/5I/5J/5K/5L/5M/5N aggregate. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No Phase 5P or subsequent stage was started.

## Baseline, full Hainan/Sansha geometry and source audit

The starting HEAD was `a059805dcd335385ce00734a80ba5bdd616c9215`, tree `eb1f2815d039b8c4ad47a2d09310fd1a916776bb`. The only pre-existing worktree modification was root `docs/DATA_SOURCES_FULL.md`, SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`; it was never staged, committed or overwritten. No other writer or subagent was started. Root `data/raw/` and `reference/` were not edited.

Hainan's source geometry is a MultiPolygon with **133 polygons, 133 rings and 848 vertices**, spanning the main island and Sansha-related islands/reefs. All 133 polygons were retained. No southern/eastern geometry was cropped to reduce downloads. Exact theoretical global-grid intersection gives **13 tiles**. Ten are present in the frozen 2,651-tile official S3 inventory: nine newly cached files plus reused `N18E108`.

Three theoretical tiles are absent from the official inventory and returned verified HEAD 404: `N06E108` (polygon indices 22, 44, 63, 70, 74), `N12E114` (103), and `N15E114` (54, 69, 78, 80, 92, 95, 118, 127). These 14 polygons remain explicit no-data. They were not replaced with another province, fabricated with zero-filled rasters or counted as land-cover coverage. The initial full-MultiPolygon/per-polygon cross-check exposed these unpublished tiles before any download; `phase5o-preflight-initial-unmapped.log` and `phase5o-geometry-audit.json` preserve that audit.

The combined thirteen-provincial-unit plan has **42 GeoTIFFs / 3,023,774,467 selected bytes**. Final cache is **3,024,487,400 bytes**, below 4 GiB. It contains 46 files: 42 GeoTIFFs, three index XMLs and `manifest.json`; the manifest has 45 source entries. Acquisition exited 0 in 77 s. All 33 old TIFFs and three old XMLs remained byte-identical. The three unpublished tiles are absent from both cache and manifest.

Nine published new objects returned HEAD 200 with exact frozen-index lengths. ESA data-access, CC BY 4.0 and DOI pages returned 200 with the expected product and licence text. Every new COG passed dimensions, uint8/DEFLATE layout, no-data 0, EPSG:4326, algorithm V2.0.0, CC-BY 4.0, ESA WorldCover 2021 and Copernicus attribution checks.

### Newly acquired official bytes

| File | Retrieved UTC | Bytes | SHA-256 |
|---|---:|---:|---|
| `ESA_WorldCover_10m_2021_v200_N03E111_Map.tif` | 2026-11-28T15:32:08+00:00 | 5,529,253 | `d979845236dcb0574527a1db1fda03be17ec8ea1a94f18b7d4fced5538d23ab2` |
| `ESA_WorldCover_10m_2021_v200_N06E111_Map.tif` | 2026-11-28T15:32:10+00:00 | 2,298,862 | `8aab42ec5b70e67558081bb702b9f3977d0899e9d9fad18909f2988c01f05430` |
| `ESA_WorldCover_10m_2021_v200_N06E114_Map.tif` | 2026-11-28T15:32:14+00:00 | 5,451,260 | `73c892801376ec5fc7e3452505ad665990fbc1e2a1c57c7bf2e41a7fe1224127` |
| `ESA_WorldCover_10m_2021_v200_N09E111_Map.tif` | 2026-11-28T15:32:17+00:00 | 2,088,798 | `2b76f693ca9d8560b1cf33cc2f7d92ffe9d7ac918e10d19bfe500c6ae3bc08cc` |
| `ESA_WorldCover_10m_2021_v200_N09E114_Map.tif` | 2026-11-28T15:32:19+00:00 | 2,560,868 | `e7b9435c87413ecbcc53e368adda7a2ba17ff40698f461487b6c8e09266f4fae` |
| `ESA_WorldCover_10m_2021_v200_N09E117_Map.tif` | 2026-11-28T15:32:23+00:00 | 7,312,318 | `010093a608ee7ca21a9f6f4b16bef00fba5eff8fc7fb219640b690ac7bab34cc` |
| `ESA_WorldCover_10m_2021_v200_N15E111_Map.tif` | 2026-11-28T15:32:26+00:00 | 2,259,838 | `2f111a0d4df25c4cafa27e0e3858a364ad35a79cbb9cf0294588405bd464bfa6` |
| `ESA_WorldCover_10m_2021_v200_N15E117_Map.tif` | 2026-11-28T15:32:30+00:00 | 4,352,224 | `41cdb810571ebe3f8aacb02b350dcad112c70e806e75eb4fe218572bde530962` |
| `ESA_WorldCover_10m_2021_v200_N18E111_Map.tif` | 2026-11-28T15:32:32+00:00 | 2,024,956 | `7530f38c58ce90ac6efde05c9b15dc3fe1fef2115f4333d24ab32599c550f77f` |

Each request URL and final URL is `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/<filename>`; exact values and UTC are in the acquisition JSON and manifest.

## Production build and per-tile reconciliation

The direct `python3 -m pipeline build world --force` exited 0 after **1,707.3 s** (1,708 s outer elapsed). Downstream builders exited 0 in 52 s without rebuilding world. `land_cover.json` is 1,995,628 bytes, SHA-256 `477aadfc56de2bb4f4594eef662519a651de8704abadf57e9d85f7882fc5101e`.

For reused `N18E108`, Hainan contribution is current 846,462 minus Phase 5N 113,804 = **732,658**. New `N15E111` contributes **8,590** and new `N18E111` **5,251**. The other seven new published tiles contribute **0** clipped samples; those zeros are not coverage. Contributions sum exactly to **746,499 matched samples**, comprising **739,955 valid + 6,544 no-data**.

| Tile | Current matched | Hainan contribution |
|---|---:|---:|
| `N03E111`, `N06E111`, `N06E114`, `N09E111`, `N09E114`, `N09E117`, `N15E117` | 0 | **0** |
| `N15E111` | 8,590 | **8,590** |
| `N18E111` | 5,251 | **5,251** |
| `N18E108` (reused) | 846,462 | **732,658** |

## Actual coverage and eleven-batch reconciliation

The unchanged sampling rule selects source pixel centres at global row/column indices divisible by 25 (nominal 250 m), clips with the complete province polygons and assigns samples to the existing 25 km hexes. Equal sample-count shares are an approximate area proxy, not legal/administrative area or a full 10 m census. DataV GCJ-02/ESA WGS84 alignment caveats remain explicit.

| Measure | Hainan batch | Current combined scope |
|---|---:|---:|
| Valid cells | **43** | **1,294** |
| Valid samples | **739,955** | **39,107,935** |
| Matched samples | **746,499** | **39,117,349** |
| No-data | **6,544** | **9,414** |
| No-data-only cells | **8** | **10** |

No valid Hainan cell overlaps the Phase 5N valid-cell set, so net growth is exactly **43**. Current covered land/water cells are **1,175/119**; Hainan owns 23 covered cells under the existing grid-owner rule. The other **13,346 cells remain null**. Hainan batch cell-map SHA-256 is `4e895ab7100d16137422695cce454e5ef4806aa72379ba5805c3c2e520dd5a3c`; current total is `ec896a41bc4351f5e688d8934e5ec35668cfadb37bf7d5044c9f5174389ecc22`.

All ten historical batch cell maps and every historical combined hash through Phase 5N remain exact. The Phase 5N baseline is 33 tiles/1,251 cells/38,367,980 valid samples, SHA-256 `ca346a461a4d1703906dccb5a453f00aa805b5a6ec3c254a1f39b3c904ec4d7a`. All 14,640 current grid positions were recomputed as the exact sum of eleven batch class-count maps; matched/no-data and world cover/pct arrays reconcile per cell.

Hainan's eight no-data-only cells are 13382 (648), 13507 (1,765), 14233 (128), 14234 (448), 14479 (821), 14602 (1,648), 14605 (31), 14606 (96). Together with previous cells 12657 (849) and 12780 (2,021), they retain real matched/no-data counts with null valid/cover/pct. No ocean or no-data-only cell was converted to a measured class zero.

Current class totals are tree 20,918,778; shrub 15,180; grass 2,790,871; cropland 10,647,056; built-up 2,601,314; bare/sparse 417,514; snow/ice 0; permanent water 1,615,009; wetland 99,030; mangroves 3,183; moss/lichen 0. Hainan contributes tree 526,441; shrub 11; grass 39,499; cropland 64,860; built-up 22,822; bare/sparse 5,208; permanent water 79,406; wetland 906; mangroves 802; snow/ice and moss/lichen 0.

## UI, city/admin anchors and protected records

- Land advisor shows thirteen province rows, 24 Natural Earth city-anchor rows, nine new tile hashes and current no-data/null semantics. A separate Hainan admin table distinguishes Sanya's real administrative representative cell from Sansha's no-cell state.
- Haikou uses existing Natural Earth `ne-1159146977` and reviewed admin-city join `460100`: cell **13254**, **23,981** valid samples, tree **0.50231433**.
- Sanya uses only existing admin area `460200`, representative cell **13862**, **27,304** valid samples, tree **0.60727367**. No Natural Earth point or admin-city join was invented. Both anchors independently recompute from Hainan source pixels.
- Explorer verifies `460106`→`460100`→`460000` and `460204`→`460200`→`460000`, with real selection/framing and current desktop/mobile interactions.
- Sansha `460300` remains `cell=null`, `representative_point_source=datav_point_no_cell`, 599 source vertices and `land_cover=null`. Offshore samples elsewhere in the batch do not create a Sansha city or representative cell.
- Nanjing and Ningbo retain their stable IDs/adcodes/cells/samples/tree shares, Chinese/English search, map framing, City View and mobile acceptance. Ningbo–Zhoushan port coordinates/x/y/cell/province remain null with zero glyphs. Trade remains `empty_phase_1` with no routes/zones.
- Admin coverage remains 333/333 prefectures, 2,819/2,842 counties, 23 gaps and 3,152 features; statistical/world county arrays remain empty. The 900-frame trailer remains 9,251,746 bytes, SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`.

## Observed verification

| Check | Actual result |
|---|---|
| Full-geometry/index/network preflight | PASS; 133/133 polygons mapped to 13 theoretical tiles, ten published tiles, three verified unpublished no-data tiles, nine HEAD 200 and three HEAD 404 responses. |
| Acquisition/source tests | PASS; nine downloads, exact URL/UTC/bytes/hash/COG/licence, old sources unchanged. Source tests **2/2 PASS** in 19.123 s; one initial stale constant-name error was retained and corrected. |
| World/downstream builds | PASS; world exit 0 in 1,707.3 s, downstream exit 0 in 52 s. |
| Contracts | **16 PASS / 0 WARN / 0 FAIL**. |
| Focused Phase 5A–5O + physical + required cities + ports | **112/112 PASS** in 249.077 s; zero failures/errors/skips. |
| Root MVP / JS unit / JS syntax / HTTP | **15/15**, **6/6**, **97/97**, **105/105** PASS. MP4 component exit 0 without rendering. |
| Real Chromium | **67/67 assertions PASS**, Chromium 149.0.7827.55, zero console errors/failed resources. Initial 6/7 run was a test string mismatch (`样本` vs actual `有效样本`), wrote no JPEG; the assertion was corrected and full acceptance rerun. |
| JPEG validation | **10/10 PASS** with PIL decode/dimensions/nonblank/color/hash checks; six 1440×900 desktop and four 390×844 mobile images, requested quality 90. Minimum lens-button contrast **5.5314767:1**. |
| Offline rebuild and immutable-input audit | **PASS**, 2026-11-28T16:12:41+00:00–2026-11-28T16:44:31+00:00, exit 0; `python3 -m pipeline all --offline` rebuilt WorldCover in 1,714.0 s and returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All **492 cache files** (including 46 WorldCover cache files), 108 reviewed files, four root raw files, 192 reference files, the root document and trailer were unchanged. Wrapper elapsed was 1,910 s; the independent final contract rerun returned **16 PASS / 0 WARN / 0 FAIL**. |

The unrelated old full Python and full browser suites were not rerun. No package/deployment, external message/image or subsequent stage occurred.

## JPEG and delivery evidence

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/` and were written only after all 67 Chromium assertions passed:

- `phase5o-landcover-desktop.jpg`, `phase5o-mobile-landcover.jpg`
- `phase5o-haikou-cityview.jpg`, `phase5o-mobile-haikou.jpg`
- `phase5o-sanya-explorer.jpg`, `phase5o-sansha-explorer.jpg`
- `phase5o-nanjing-cityview.jpg`, `phase5o-mobile-nanjing.jpg`
- `phase5o-ningbo-cityview.jpg`, `phase5o-mobile-ningbo.jpg`

`phase5o-browser-report.json`, browser log, JPEG validation/decode logs, source/build/test logs and offline audit retain exact evidence. `phase5o-delivery.json` and its SHA-256 sidecar are generated only after the offline audit, final contract and one local commit; an independent validator checks exact commit tree, committed bytes, all source/cache hashes, full geometry, coverage, tests, JPEGs and protected inputs.

Remaining non-claims: only the named thirteen provincial units have this scoped land cover; 13,346 cells remain null. County geometry remains 2,819/2,842 with 23 genuine gaps. No national coverage, county statistics, rail OD, port location, Sansha representative cell or trailer frames were added. The root document edit remains preserved and uncommitted.
