# ChinaCiv Phase 5R additive Guizhou ESA WorldCover report

Date: 2026-11-28
Task: `chinaciv_phase5r_20261128`
Branch: `full-version`
Verified baseline: `ba0caaf562a37e6bf848ee971a1f2b97a20cccbe`
Scope: one bounded batch adding **Guizhou (520000)** to every preserved Phase 5B/5F–5Q aggregate. This is not national land cover, county-statistical ingestion, rail OD, a trailer rerender, deployment or a completed game. No Phase 5S or subsequent stage was started.

## Baseline, full Guizhou geometry and source audit

The starting HEAD was `ba0caaf562a37e6bf848ee971a1f2b97a20cccbe`, tree `3c36c2ef69f9d612f4827f8129d4bf54bbb2277b`. The only pre-existing worktree modification was root `docs/DATA_SOURCES_FULL.md`, SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`; it was never staged, committed or overwritten. No other writer or development subagent was started. Root `data/raw/` and `reference/` were not edited.

Guizhou's DataV source geometry is a MultiPolygon with **3 polygons, 3 rings and 664 vertices**, bounds 103.601461–109.597015 E / 24.617953–29.218037 N. All geometry was retained; nothing was cropped for download convenience. Exact per-polygon theoretical-grid intersection gives **6 tiles**. All are present in the frozen **2,651-tile official S3 inventory** and all six were already cached: `N24E102`, `N24E105`, `N24E108`, `N27E102`, `N27E105`, `N27E108`. There are **no Guizhou unpublished theoretical tiles, no new downloads and no geometry-driven no-data gaps**. Hainan's previous three unpublished tiles and 14 associated polygons remain explicit no-data.

The combined sixteen-provincial-unit plan remains **54 GeoTIFFs / 4,184,751,903 selected bytes**. Final cache is **4,185,470,937 bytes**, below 4 GiB by 109,496,359 bytes. It contains 58 files: 54 GeoTIFFs, three index XMLs and `manifest.json`; the manifest has 57 source entries. The conservative projection including 1 MiB manifest growth was **4,186,519,513 bytes**, leaving 108,447,783 bytes; actual free disk was 14,890,987,520 bytes. New downloaded bytes were **0**. Every prior cache file and manifest entry remained byte/semantically identical.

All six reused objects returned HEAD 200 with exact frozen-index lengths. ESA data-access, CC BY 4.0 and DOI pages returned 200. Every reused COG passed 36000×36000 dimensions, 1024px blocks, uint8/single-band DEFLATE, no-data 0, EPSG:4326/WGS84, V2.0.0, CC-BY 4.0, ESA WorldCover 2021 and Copernicus attribution checks. Offline source processing exited 0 in 72.2 s.

### Reused official bytes; no new acquisition timestamps were invented

| File | Frozen/current bytes | Independently verified SHA-256 |
|---|---:|---|
| `ESA_WorldCover_10m_2021_v200_N24E102_Map.tif` | 146,160,980 | `09c171b15458ec11c467428a978458b49f7003714d31d6bdc7aae0e6b3d465f9` |
| `ESA_WorldCover_10m_2021_v200_N24E105_Map.tif` | 133,251,843 | `b2d6769e182af28eb1b790f8584b6f856677042d598131ea74c55886b0b86f48` |
| `ESA_WorldCover_10m_2021_v200_N24E108_Map.tif` | 98,380,842 | `c8bc926e71d619269f0528a360dba3bcabac2b353e9e750ffa91e6e75841bd19` |
| `ESA_WorldCover_10m_2021_v200_N27E102_Map.tif` | 119,425,887 | `c4ace3d034a41739ed872fc20a35fef791086bea5c0169a8226ea12732745c20` |
| `ESA_WorldCover_10m_2021_v200_N27E105_Map.tif` | 143,402,968 | `d2d2cb358b348eb540abda1b133de6b31192b6f845fc301c7e18821431a7091e` |
| `ESA_WorldCover_10m_2021_v200_N27E108_Map.tif` | 104,585,846 | `117231962600d1ee37e22317218fdace56f2c40c98c2ac87de22d95cea4d07fa` |

Each request/final URL remains `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/<filename>`. Product, licence, DOI and attribution remain ESA WorldCover 2021 v200, CC BY 4.0, `https://doi.org/10.5281/zenodo.7254221`, and `© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium`.

## Production build and per-tile reconciliation

The direct `python3 -m pipeline build world --force` exited 0 after **2945.5 s** (2945 s outer elapsed). Downstream builders exited 0 in 57 s. `land_cover.json` is 2,679,993 bytes, SHA-256 `6283f3fcb5703399f25466db5b7f50927aed93799066a05294c86547a38bfa60`.

Per-tile contribution is current matched samples minus the Phase 5Q baseline for that tile. The six values sum exactly to Guizhou's **3,685,855 matched samples**.

| Tile | Phase 5Q matched | Current matched | Guizhou contribution |
|---|---:|---:|---:|
| `N24E102` (reused) | 201,865 | 514,386 | **312,521** |
| `N24E105` (reused) | 702,218 | 2,039,742 | **1,337,524** |
| `N24E108` (reused) | 1,597,302 | 2,073,600 | **476,298** |
| `N27E102` (reused) | 1,572,075 | 1,675,166 | **103,091** |
| `N27E105` (reused) | 1,041,852 | 2,033,516 | **991,664** |
| `N27E108` (reused) | 1,608,843 | 2,073,600 | **464,757** |

## Actual coverage and fourteen-batch reconciliation

The unchanged rule samples source pixel centres at global row/column indices divisible by 25 (nominal 250 m), clips with complete province polygons and assigns samples to existing 25 km hexes. Shares are an approximate area proxy, not legal/administrative area or a full 10 m census. DataV GCJ-02/ESA WGS84 and grid-owner caveats remain explicit.

| Measure | Guizhou batch | Current combined scope |
|---|---:|---:|
| Valid cells | **148** | **1,786** |
| Valid samples | **3,685,855** | **55,118,392** |
| Matched samples | **3,685,855** | **55,127,806** |
| No-data | **0** | **9,414** |
| No-data-only cells | **0** | **10** |

62 Guizhou valid cells overlap the Phase 5Q valid-cell set, so net growth is **148 − 62 = 86**. Current covered land/water cells are **1,667/119**; Guizhou owns 106 covered cells under grid-owner semantics. The other **12,854 cells remain null**. Guizhou batch cell-map SHA-256 is `cb3208d20e3ecd72669171f04aeaa91927ab36e2e23bf6f9dd09ad4c143b880c`; current total is `21f2327855848a80e9628afd4595616b5e8f143d227223ce8232ed0be878d4e0`.

All thirteen historical batch cell maps and every historical combined hash through Phase 5Q remain exact. The Phase 5Q baseline is 54 tiles/1,700 cells/51,432,537 valid samples, SHA-256 `f0fa9cc9a43a67940b6d642a65bfd8853569c1b46ee26700a07cae65dd8a7098`. All 14,640 current grid positions recompute as the exact sum of fourteen batch class-count maps; matched/no-data and world cover/pct arrays reconcile per cell. Existing no-data-only cells retain real counts and null valid/cover/pct.

## UI, city/admin anchors and protected records

- Land advisor shows sixteen province rows, 33 existing Natural Earth city-anchor rows, zero new tiles and current no-data/null semantics. Guizhou, Sichuan, Chongqing and Hainan admin records remain distinct.
- Explorer verifies **520102→520100→520000** and **520302→520300→520000**, with real selection/framing. Guiyang 520100 and Zunyi 520300 use existing admin representative cells 10927 and 10439.
- Guizhou has exactly one existing selected Natural Earth anchor: **Guiyang `ne-1159151325`**, reviewed adcode **520100**, cell **10927**, **33,827 valid samples**, tree share **0.6396961**. It independently recomputes from Guizhou source pixels; no additional city point or join was invented.
- Chinese/English search, map hit-testing/click, framing, City View and mobile acceptance cover Guiyang plus protected Nanjing and Ningbo.
- Sansha remains `cell=null`, `representative_point_source=datav_point_no_cell`, 599 vertices and `land_cover=null`. Haikou/Sanya, Chongqing and Sichuan protections are unchanged.
- Nanjing `ne-1159151385`/320100 and Ningbo `ne-1159149925`/330200 retain IDs, cells, samples/tree shares and desktop/mobile interactions. Ningbo–Zhoushan coordinates/x/y/cell/province remain null with zero glyphs. Trade remains `empty_phase_1` with no routes/zones.
- Admin coverage remains 333/333 prefectures, 2,819/2,842 counties, 23 gaps and 3,152 features; statistical/world county arrays remain empty. The trailer remains 9,251,746 bytes, SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`.

## Observed verification

| Check | Actual result |
|---|---|
| Full-geometry/index/network/disk preflight | PASS; 3 polygons mapped to six theoretical tiles, all published and reused; six HEAD 200 checks; 4 GiB and disk checks passed before implementation. |
| Acquisition/source tests | PASS; zero downloads, exact reused URL/bytes/hash/COG/licence; old sources unchanged. Source tests **2/2 PASS** in 29.644 s. |
| World/downstream builds | PASS; world exit 0 in 2945.5 s, downstream exit 0 in 57 s. |
| Contracts | **16 PASS / 0 WARN / 0 FAIL**, initial and final. |
| Focused Phase 5A–5R + physical + required cities + ports | **133/133 PASS** in 445.365 s. |
| Root MVP / JS unit / JS syntax / HTTP | **15/15** in 4.396 s, **6/6**, **100/100**, **105/105** PASS. |
| Real Chromium | **72/72 assertions PASS**, Chromium 149.0.7827.55, zero console errors/failed resources. |
| JPEG validation | **11/11 PASS**, quality 90, PIL decode/dimensions/nonblank/color/hash; seven 1440×900 desktop and four 390×844 mobile images. Minimum lens contrast 5.5314767002832195:1. |
| Offline rebuild and immutable-input audit | PASS, 2026-11-29T00:54:03+00:00–2026-11-29T01:50:15+00:00, exit 0; `python3 -m pipeline all --offline` returned 16 PASS / 0 WARN / 0 FAIL. All **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. all_cache=504 files/identical=True, interim=23 files/identical=True, reference=192 files/identical=True, reviewed=108 files/identical=True, root_document=1 files/identical=True, root_raw=4 files/identical=True, trailer=1 files/identical=True, web=17 files/identical=True, worldcover_cache=58 files/identical=True. |

The unrelated old full Python and full browser suites were not rerun. No package/deployment, external message/image or subsequent stage occurred.

## JPEG and delivery evidence

All images are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/` and were written only after all 72 Chromium assertions passed:

- `phase5r-landcover-desktop.jpg` — 1440×900, 356,975 bytes, SHA-256 `a05dc16a4aade40cfdb044e5c8a2eb5a4f2f8d3ca04c10c2a56e6265d9b17ac8`
- `phase5r-guiyang-explorer.jpg` — 1440×900, 281,891 bytes, SHA-256 `ac7bb4b99c0675a2a2fb34ad15d64e5a2ce8464de4240ef6a8374fbfa123a518`
- `phase5r-zunyi-explorer.jpg` — 1440×900, 287,090 bytes, SHA-256 `999c93d9a7caf06550c9e2c14f2c2192fa9365e3cb2c66569081ef39ccef8255`
- `phase5r-sansha-explorer.jpg` — 1440×900, 204,481 bytes, SHA-256 `33078d95969d43b59237f6282433ba9f20e65c4b015f26c9e5617d998e494289`
- `phase5r-guiyang-cityview.jpg` — 1440×900, 292,783 bytes, SHA-256 `12fc96dc732679d384ada664ba8c57215059a6155018bcf82941db43759f02cd`
- `phase5r-nanjing-cityview.jpg` — 1440×900, 328,877 bytes, SHA-256 `565f387e1acba6f2234e6503e612ae45341819d8395f250f6b7a801b3943f44c`
- `phase5r-ningbo-cityview.jpg` — 1440×900, 279,340 bytes, SHA-256 `ab98d0edac7238e762cebd760148bd5bb609a7a32430ced1c079a07ed307695d`
- `phase5r-mobile-landcover.jpg` — 390×844, 121,006 bytes, SHA-256 `2fe68e8dd3120b4485a143723bec1437a8f1787031deed62233ffa693b392eb3`
- `phase5r-mobile-guiyang.jpg` — 390×844, 95,938 bytes, SHA-256 `96750941fe9a6fc319a69cc8ca0a2dad023bbe771baa44f4aba7663f5b3ba65f`
- `phase5r-mobile-nanjing.jpg` — 390×844, 96,946 bytes, SHA-256 `0973dd9c58a2aecabc8179fc3b3c18d4b723d2a163cd01cf514e7894a6c9d298`
- `phase5r-mobile-ningbo.jpg` — 390×844, 93,123 bytes, SHA-256 `05903733e834c771694901dcf1344154fe3dfea9a5f309997e4a5152f79873b2`

`phase5r-delivery.json` and its SHA-256 sidecar are generated only after the offline audit, final contract and one local commit; an independent validator reads back exact commit/tree, committed bytes, sources, caches, batches, coverage, tests, JPEGs and protected inputs.

Remaining non-claims: only the named sixteen provincial units have this scoped land cover; 12,854 cells remain null. County geometry remains 2,819/2,842 with 23 genuine gaps. No national coverage, county statistics, rail OD, port location, Sansha representative cell or trailer frames were added. The root document edit remains preserved and uncommitted.
