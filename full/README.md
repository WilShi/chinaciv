# ChinaCiv / 中华方略图

China adaptation of [USACIV](https://karpathy.ai/usaciv), retaining its MIT-licensed static Canvas/ES-module architecture and attribution. This is a **data visualizer, not a turn-based game**. Production data under `web/data/` contains China data only; USACIV production metrics are not relabelled as China values.

> **Start with the [repository README](../README.md) for the current Phase 5W status, quick start, precise coverage limits, and the embedded screenshot/trailer gallery. The [full media gallery](../docs/GALLERY.md) contains the verified 1080p MP4, animated preview, desktop/mobile UI and City View JPEGs.**

## Run

Python 3.11+ is sufficient to serve the included build. No npm install, API key, framework, runtime external service, or browser build step is required.

```bash
cd full
python3 -m pipeline serve --port 8765
```

Open <http://127.0.0.1:8765>. Do not use `file://`, because the browser blocks module/data loading there.

Current capabilities include:

- 34 provincial features plus `100000_JD`, China Albers projection, a nominal 25 km hex grid and a separate South China Sea inset.
- Real ETOPO1 elevation/relief/water depth, Natural Earth lakes/rivers, generalized roads/rail, WRI power facilities, MRDS deposits, OurAirports/CAAC airports and USGS recorded earthquakes.
- 20 lenses covering geography, physical data, Wikipedia GDP/population, NBS yearbook GDP and 2024 official socioeconomic fields, 2020 census groups, and the scoped ESA WorldCover tree-share lens for Beijing/Tianjin/Hebei/Shanxi/Shanghai/Jiangsu/Zhejiang/Anhui/Fujian/Guangdong/Guangxi/Hainan/Henan/Hubei/Hunan/Jiangxi/Shandong/Chongqing/Sichuan/Guizhou/Yunnan. Phase 5W has 64 tiles, 2,284 covered cells and 71,950,435 valid samples across twenty-one provincial units; 12,356 cells remain null.
- Bilingual province/city search, pan/zoom/reset, clickable records, source/vintage-aware panels, City View, nine Advisors + Explorer, sharing, mobile layout and an Almanac with exact source provenance.
- Official NBS 2025 yearbook and 2020 census data: 31 provincial citizen contexts, 33 reviewed administrative-city joins and 3 explicitly unmapped source rows. Province census context is never relabelled as city/county observations.
- Official 2022 second-round Double First-Class designations: 143 institutions exactly matched to the MOE 2026 ordinary higher-education list and 4 explicitly unmapped names. All displayed points are schematic DataV city/municipality centres, never campus coordinates; designation order is not an R&D, R1, enrollment or commercial ranking.
- Lawful national public defence context: MOF 2025 final national defence expenditure, an approximate national veteran stock from MVA, and national 2020 census active-duty age/education aggregates. No bases, ranges, provincial/city personnel, duty-station geolocation or inferred distributions are emitted.
- NBS 16-25 named coastal-port throughput for 2024: 23 port rows plus the separate national control, with double-verified 万吨 values and exact metric-tonne conversion. Every coordinate/cell/province is explicitly null pending independent location review, so Commerce lists records without inventing map glyphs.
- Phase 5E nationwide county geometry: all **333/333** MCA 2023 prefectures plus **2,819/2,842** verified county-level features, cached through 31 province-level and 329 county-parent responses. Exact adcode/name/level/parent/geometry checks cover 3,152 features and 1,111,258 preserved vertices. Twenty-three new MCA adcodes remain explicit gaps after both parent and independent-adcode 404 audits; 25 old/non-target source records are excluded instead of being relabelled. Thirty province-administered county records retain `source_level=city` with normalized `level=county`. Search, Explorer (all 333 + 2,819 rows), real-geometry selection/framing, direct canvas picking and Nanjing/Ningbo City View links use the same records. National-view LOD draws 333 prefecture outlines; zoomed views draw viewport counties and the selected real geometry. This is not complete 2,842-county coverage or approved standard-map evidence.
- Required-city build guards keep Nanjing (`ne-1159151385` / adcode 320100) and Ningbo (`ne-1159149925` / adcode 330200) present even when the Natural Earth selection size changes, with Chinese/English search and City View acceptance.
- Phase 5AA City View section navigation: the Chinese renderer keeps seven real sections, including `landcover`; accessible sticky navigation, scroll spy, keyboard actions, `section=<id>` load/reload/history links, asynchronous realignment and cancellation use the same lifecycle as the generic six-section renderer. Optional files still enter through the shared `app.loadData` Promise cache on first City View entry, with loading/ready/unavailable/empty/failed states and no stale-city painting. Ordinary City View URLs without `section` retain the Phase 5Z contract.
- Phase 5AB search and entity navigation: pure NFKC/rank/limit/dedup/selection helpers preserve reviewed Chinese/English aliases, adcodes and stable IDs. Real zero and null populations remain distinct, Suzhou/宿州 results expose their existing province/ID disambiguation, pointer/keyboard ARIA stays synchronized, and delayed Enter is cancelled by close or editing. Province/city/admin search still opens the existing quick panel; dedicated 404 and real-touch paths degrade honestly without changing production data.
- Phase 5AD sharing: the existing flushed deep links, Clipboard API→`execCommand` fallback and off-screen renderer are preserved, with tested Tab/Shift-Tab containment, outside/Escape focus restoration, readable ChinaCiv/lens/place filenames and visible render/blob failures. Real 1600×900 downloads cover NBS GDP + resources + highlight in Advisor, Nanjing City View geography, and mobile Nanjing tree-cover; camera/cache/live-frame isolation and snapshot inclusion/exclusion are asserted pixel-for-pixel. Full public social-card metadata and deployment absolute URLs remain a separate unimplemented scope.
- Phase 5J historical land-cover state: the first six batches reconcile to **23 tiles, 707 covered cells and 21,318,309 valid samples**, with canonical cell-map SHA-256 `670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c`.
- Phase 5K historical ESA WorldCover 2021 land-cover state: all six previous batches remain cell-by-cell identical. Hubei adds only two newly cached official tiles and reuses six exact-intersection tiles; its batch contributes **155 cells and 4,047,096 valid samples**. Thirty-three Hubei cells overlap Phase 5J, so the nine-provincial-unit scope grows by **122** to **25 tiles, 829 covered cells and 25,365,405 valid samples**. Wuhan (`ne-1159151367` / reviewed adcode 420100) and the real fallback Xiantao (`ne-1159146997`, no reviewed city join) are independently recomputed from source pixels; Yichang is absent from selected real cities and receives no invented ID/420500 join. Real class shares drive the tree-share lens, Land advisor, City View context and source-backed terrain symbols. The other **13,811 cells remain null**; this is not national land cover. The two Land lens buttons receive only the existing high-contrast `adv-lensbtn` treatment, verified in desktop and mobile Chromium.
- Phase 5L additive ESA WorldCover 2021 land cover: all seven previous batches remain cell-by-cell identical. Hunan adds only one newly cached official tile and reuses seven exact-intersection tiles; its batch contributes **173 cells and 4,465,959 valid samples**. Thirty-six Hunan cells overlap Phase 5K, so the ten-provincial-unit scope grows by **137** to **26 tiles, 966 covered cells and 29,831,364 valid samples**. Changsha (`ne-1159151369` / reviewed adcode 430100), Xiangtan (`ne-1159140809`, no reviewed city join) and Changde (`ne-1159147011`, no reviewed city join) use existing real Natural Earth records and are independently recomputed from source pixels. All previous anchors, including Wuhan/Xiantao and protected Nanjing/Ningbo, remain intact. Real class shares drive the tree-share lens, Land advisor, City View context and source-backed terrain symbols. The other **13,674 cells remain null**; this is not national land cover. The two Land lens buttons retain their high-contrast `adv-lensbtn` treatment, verified at a measured minimum of 5.53:1 in desktop and mobile Chromium.
- Phase 5M additive ESA WorldCover 2021 land cover: all eight previous batches remain cell-by-cell identical. Guangdong adds only four newly cached official tiles and reuses four exact-intersection tiles; its batch contributes **159 valid cells and 3,687,944 valid samples**, plus 3,690,814 matched samples, 2,870 no-data samples and two no-data-only cells. Thirty-one Guangdong valid cells overlap Phase 5L, so the eleven-provincial-unit scope grows by **128** to **30 tiles, 1,094 covered cells and 33,519,308 valid samples** (33,522,178 matched). Guangzhou (`ne-1159151331` / reviewed adcode 440100 / cell 12041 / 32,922 valid / tree 0.42354657), Shenzhen (`ne-1159151215` / 440300 / cell 12164 / 32,825 / tree 0.47405942) and Zhanjiang (`ne-1159149797`, no reviewed admin-city join / cell 12766 / 32,471 / tree 0.47325306) use existing real Natural Earth records and are independently recomputed from source pixels. All previous anchors, including protected Nanjing/Ningbo, remain intact. The other **13,546 cells remain null**; this is not national land cover. The two Land lens buttons retain their high-contrast `adv-lensbtn` treatment.
- Phase 5N additive ESA WorldCover 2021 land cover: all nine previous batches remain cell-by-cell identical. Guangxi adds only three newly cached official tiles and reuses four exact-intersection tiles; its batch contributes **191 valid cells and 4,848,672 valid/matched samples**, with zero no-data. Thirty-four Guangxi valid cells overlap Phase 5M, so the twelve-provincial-unit scope grows by **157** to **33 tiles, 1,251 covered cells and 38,367,980 valid samples** (38,370,850 matched). Nanning (`ne-1159151323` / reviewed adcode 450100 / cell 12273 / 32,832 valid / tree 0.5693226), Hechi (`ne-1159139657`, no reviewed admin-city join / cell 11540 / 33,341 / tree 0.79496715) and Liuzhou (`ne-1159146879`, no reviewed join / cell 11665 / 33,239 / tree 0.57080538) use existing real Natural Earth records and are independently recomputed from source pixels. All previous anchors, including protected Nanjing/Ningbo, remain intact. The other **13,389 cells remain null**; this is not national land cover.
- Phase 5O additive ESA WorldCover 2021 land cover: all ten previous batches remain cell-by-cell identical. Hainan's complete **133-polygon/848-vertex** geometry is retained, including Sansha-related source geometry. Ten published COGs intersect it: nine newly cached tiles and reused `N18E108`; three unpublished theoretical tiles and 14 associated polygons remain no-data, not coverage. The Hainan batch contributes **43 valid cells, 739,955 valid samples, 746,499 matched samples and 6,544 no-data**, with eight no-data-only cells. No valid cell overlaps Phase 5N, so the thirteen-unit scope grows by **43** to **42 tiles, 1,294 cells and 39,107,935 valid samples** (39,117,349 matched). Haikou (`ne-1159146977` / reviewed 460100 / cell 13254 / 23,981 / tree 0.50231433) and Sanya's separate 460200 administrative representative cell 13862 (27,304 / tree 0.60727367) are independently recomputed. Sansha remains cell=null with 599 vertices and land_cover=null. The other **13,346 cells remain null**; this is not national land cover.
- Original development art gallery and a completed China-specific 30-second trailer: **900 frames at 30 fps, 1920×1080 H.264 with stereo AAC**, using the original synthesized soundtrack. The final MP4 and verification evidence were generated under `outputs/chinaciv/trailer/`; see `docs/TRAILER_RELEASE_REPORT.md`. A byte-identical MP4 copy, animated preview and representative keyframes are now versioned under [`../docs/media/`](../docs/media/) and presented in the [repository gallery](../docs/GALLERY.md).

## Rebuild from immutable inputs

The four baseline inputs remain in repository-root `data/raw/` and are never modified. Other source snapshots are immutable, manifest-backed files under `full/data/cache/`.

```bash
python3 -m pipeline all --offline
python3 -m pipeline check
```

The default is 80 Natural Earth places and a nominal 25 km centre-to-vertex hex radius. A build can select 60–100 cities and another positive radius:

```bash
python3 -m pipeline all --offline --hex-size 30 --cities 60
```

Generated browser JSON is committed. Interim JSON is deterministic and ignored by git. `CHINACIV_RAW`, `CHINACIV_CACHE`, `CHINACIV_INTERIM` and `CHINACIV_WEB_DATA` support isolated integration builds. Offline builds verify the existing cache and never redownload it.

Phase 5W WorldCover uses two independently verified tiers. The primary directory stays `data/cache/worldcover_2021`; the extension defaults to repository sibling `../chinaciv-external-cache/worldcover_2021`. `CHINACIV_WORLDCOVER_EXTENSION` optionally overrides it and must name the actual `worldcover_2021` directory. Production JSON stores logical tier metadata, not host absolute paths.

```bash
# Optional relocation override:
export CHINACIV_WORLDCOVER_EXTENSION=/absolute/path/to/worldcover_2021
# Online only if the four new Yunnan extension COGs are absent:
python3 -m pipeline process worldcover_2021
# Then rebuild and verify from both local tiers:
python3 -m pipeline all --offline
python3 -m pipeline check
```

The primary tier has 54 TIFFs + three index XMLs + manifest (58 files, 4,185,470,937 bytes) under its unchanged 4 GiB budget. The extension has ten TIFFs + manifest (eleven files, 871,886,348 bytes; 871,881,262 selected TIFF bytes) under a separate 1 GiB budget. Together they provide 64 selected tiles and 5,057,357,285 actual cache bytes under a fixed 5 GiB total budget.

### What is included in the source package

- Source code, documentation, tests, generated browser JSON, and reviewed transcriptions/OCR evidence under `data/reviewed/`.
- Immutable open-data snapshots already in the working tree may remain in a full source repository but are not required in the deploy bundle.
- Local `.ocr-tools/` (about 495 MB) is ignored by git. Official NBS/census source JPGs are also ignored by git; reviewed CSVs, OCR evidence and SHA-256 manifests are retained instead. ESA WorldCover GeoTIFFs remain in the local verified primary and extension caches and are ignored by git because several exceed GitHub's 100 MB/file limit; both official manifests, source hashes and derived cell statistics are retained.

For a fresh checkout, run the pipeline **online once** so source downloads can be cached and verified, then use `--offline` for deterministic rebuilds. Some official JPG sources have separate publication terms; do not redistribute them as if they were CC0/open data.

### Rebuild OCR evidence (optional, not needed to run the app)

Production loading uses reviewed CSVs, not an OCR runtime. OCR is needed only when regenerating or reviewing official JPG transcriptions:

```bash
python3 -m pip install --target .ocr-tools rapidocr_onnxruntime xlrd
PYTHONPATH=.ocr-tools python3 tests/ocr_nbs_tables.py nbs_yearbook_2025 C03-09.jpg
PYTHONPATH=. python3 tests/review_official_tables.py c03
```

Every production field in the NBS/census path is backed by a review CSV whose values and metadata are checked against the cached source hash, two OCR evidence hashes and the accepted row count. Missing/rejected cells stay `null`.

The Phase 4B MOE/designation transcriptions can also be compared row-by-row with their frozen official XLS/PDF inputs. This optional read-only audit needs `xlrd` in `.ocr-tools` and the host `pdftotext` utility:

```bash
PYTHONPATH=.ocr-tools python3 tests/review_phase4b_sources.py
```

The national active-duty census appendix has its own review generator. It accepts only double-OCR matches whose age/sex and education components reconcile exactly to the published national controls:

```bash
PYTHONPATH=.ocr-tools python3 tests/ocr_nbs_tables.py nbs_census_2020 fu0101.jpg fu0103.jpg
PYTHONPATH=. python3 tests/review_defence_census.py
PYTHONPATH=.ocr-tools python3 tests/ocr_nbs_tables.py nbs_yearbook_2025 C16-25.jpg
PYTHONPATH=. python3 tests/review_ports.py
```

## Verify

```bash
python3 -m unittest discover -s tests -v
npm ci --include=dev
npm run test:js
npm run check:js
npm run test:http
npm run test:browser
npm run test:browser:phase5ac
npm run test:browser:phase5ad
npm run test:browser:phase5x
npm run test:browser:phase5y
npm run test:browser:phase5z
npm run test:browser:phase5aa
npm run test:browser:phase5ab
npm run test:browser:phase5t
npm run test:browser:phase6b
node web/dev/trailer/mp4.test.js
```

For an isolated development install, use `python3 -m pip install -e '.[dev]'`. The `dev` extra contains pandas/lxml for source processing and Playwright for browser tooling; plain `python3 -m pipeline serve` uses only the Python standard library and does not import them. `npm ci --include=dev` installs the locked Node Playwright used by the browser tests, including when the host sets `NODE_ENV=production`. Browser artifacts go to `CHINACIV_OUT` (default `./out/`). The full shared smoke and its independent JPEG audit run with `npm run test:browser:phase5ac`; their reports, PNGs and gated quality-90 JPEGs go to `CHINACIV_OUT/progress/phase5ac/` (default `out/progress/phase5ac/`), leaving the tracked historical report/screenshots untouched. Phase 5AD runs with `npm run test:browser:phase5ad`; its three real download PNGs, four gated quality-90 JPEGs, browser report and independent media audit go to `CHINACIV_OUT/progress/phase5ad/` (default `out/progress/phase5ad/`).

A clean checkout without ignored interims, NBS JPGs or WorldCover TIFFs is expected to report explicit `INPUT_MISSING` skips, not cascade failures. The Phase 6A clean-copy result is **12 PASS / 7 SKIP / 0 FAIL** for `pipeline check`, and **233 unittest items: 130 passed, 103 skipped, 0 errors/failures**. A complete primary+extension development environment instead reports **16 PASS / 0 SKIP / 0 FAIL** and runs the focused Phase 5A–5S suite without input skips. See `docs/PHASE6A_REPORT.md` for final commit-specific evidence.

Phase 6B keeps the same input and null contracts while moving `admin_areas`/`land_cover` behind the shared on-demand loader, adding standard-library gzip/strong-ETag/revalidation, a real portrait cover and viewport-safe mobile labels. The default `/data/` gzip transfer is **802,201 bytes**, and measured 390×844 terrain coverage is **71.27%**. See `docs/PHASE6B_REPORT.md` for the complete request/header/pixel evidence and final verification matrix.

- Phase 5P additive ESA WorldCover 2021 land cover: all eleven previous batches remain cell-by-cell identical. Chongqing's complete **5-polygon/5-ring/590-vertex** geometry maps to four theoretical tiles, all present in the official inventory: two new COGs (`N27E105`, `N30E105`) and two reused tiles (`N27E108`, `N30E108`). The batch contributes **79 valid cells and 1,776,514 valid/matched samples**, with zero no-data. Twenty valid cells overlap Phase 5O, so the fourteen-unit scope grows by **59** to **44 tiles, 1,353 cells and 40,884,449 valid samples** (40,893,863 matched). Chongqing (`ne-1159151327` / reviewed 500000 / cell 9829 / 34,788 valid / tree 0.67580775) and Wanzhou (`ne-1159146887`, no reviewed join / cell 9344 / 34,868 / tree 0.85201331) use existing records and independently recompute from source pixels. Yuzhong 500103 and Wanzhou 500101 retain direct province-parent paths with no invented 500100 prefecture. The other **13,287 cells remain null**; this is not national land cover.

- Phase 5Q additive ESA WorldCover 2021 land cover: all twelve previous batches remain cell-by-cell identical. Sichuan's complete **4-polygon/4-ring/1,187-vertex** geometry maps to 14 theoretical tiles, all officially published: ten newly cached COGs and four reused tiles. The batch contributes **370 valid cells and 10,548,088 valid/matched samples**, with zero no-data. 23 valid cells overlap Phase 5P, so the fifteen-unit scope grows by **347** to **54 tiles, 1,700 cells and 51,432,537 valid samples** (51,441,951 matched). Chengdu (`ne-1159151533` / reviewed 510100 / cell 9457 / 35,126 / tree 0.40081422) plus Nanchong, Luzhou, Neijiang, Suining and Mianyang use existing records and independently recompute from source pixels; no new joins are invented. The other **12,940 cells remain null**; this is not national land cover.

- Phase 5R additive ESA WorldCover 2021 land cover: all thirteen previous batches remain cell-by-cell identical. Guizhou's complete **3-polygon/3-ring/664-vertex** geometry maps to six theoretical tiles, all officially published and already cached; new downloads and cache growth are **0**. The batch contributes **148 valid cells and 3,685,855 valid samples** (3,685,855 matched, 0 no-data). 62 valid cells overlap Phase 5Q, so the sixteen-unit scope grows by **86** to **54 tiles, 1,786 cells and 55,118,392 valid samples** (55,127,806 matched). Guiyang (`ne-1159151325` / reviewed 520100 / cell 10927 / 33,827 valid / tree 0.6396961) uses the existing record and independently recomputes from source pixels. Explorer uses real 520102→520100→520000 and 520302→520300→520000 paths. The other **12,854 cells remain null**; this is not national land cover.
- Phase 5S additive ESA WorldCover 2021 land cover and layered rebuild: all fourteen previous batches remain cell-by-cell identical. Yunnan's complete **1-polygon/1-ring/1,053-vertex** geometry maps to twelve published tiles: four new COGs in the external extension tier and eight reused primary-tier tiles. The batch contributes **308 valid cells and 7,899,001 valid/matched samples** with zero no-data. Sixty-nine cells overlap Phase 5R, so the seventeen-unit scope grows by **239** to **58 tiles, 2,025 covered cells and 63,017,393 valid samples** (63,026,807 matched). Kunming (`ne-1159151371` / reviewed 530100 / cell 11405 / 33,440 valid / tree 0.62852871) uses the existing record and independently recomputes from source pixels. Explorer uses real 530102→530100→530000 and 532901→532900→530000 paths. The other **12,615 cells remain null**; this is not national land cover. The primary 58-file cache remains byte-identical under its unchanged 4 GiB budget; the five-file extension is separately limited to 1 GiB.
- Phase 5U additive ESA WorldCover 2021 Beijing land cover: all fifteen previous batches and all 58 old selected tiles remain exact. Beijing's complete **1-polygon/1-ring/243-vertex** geometry maps only to the two officially published `N39E114`/`N39E117` COGs, both newly stored in the external extension tier. The batch contributes **20 valid cells and 400,133 valid/matched samples** with zero no-data. Eleven cells are Beijing-owned and nine are Hebei-owned under the unchanged grid-owner rule; none overlap the Phase 5S set. The eighteen-unit scope grows to **60 tiles, 2,045 covered cells and 63,417,526 valid samples** (63,426,940 matched). Beijing (`ne-1159151595` / reviewed 110000 / cell 5943 / 38,203 valid / tree 0.21257493) independently recomputes from source pixels. The other **12,595 cells remain null**; this is not national land cover. The primary 58-file cache remains byte-identical and the seven-file extension remains below 1 GiB.
- Phase 5V additive ESA WorldCover 2021 Tianjin/Hebei land cover: all sixteen previous batches and all 60 old selected tiles remain exact. Tianjin retains **2 polygons/2 rings/254 vertices** and four published exact intersections; Hebei retains **4 polygons/4 rings/1,137 vertices** and eight published exact intersections. Their eight-tile union reuses five existing objects and adds only `N39E111`, `N42E114` and `N42E117` (190,810,744 bytes) in the external extension tier. Separate `phase5v_tianjin` and `phase5v_hebei` cell maps make every old/new and Tianjin/Hebei overlap additive and independently auditable. Tianjin contributes **15 cells / 291,424 valid samples** and Hebei **175 cells / 4,553,934 valid samples**. Thirty-four new-scope cells overlap Phase 5U and 13 cells are shared by the two new batches, so the twenty-unit scope grows by **143 net-new cells** to **63 tiles, 2,188 covered cells and 68,262,884 valid samples** (68,272,298 matched); 12,452 cells remain null. Tianjin (`ne-1159151381` / reviewed 120000 / cell 6189 / 38,916 valid / tree 0.03654024) and Shijiazhuang (`ne-1159149907` / reviewed 130100 / cell 6672 / 38,325 valid / tree 0.06645793) use existing records. Heping 120101→120000 and Changan 130102→130100→130000 retain their real paths without invented joins. The primary 58-file cache remains byte-identical; the ten-file extension remains below 1 GiB. This is still scoped, not national, land cover.

- Phase 5W additive ESA WorldCover 2021 Shanxi land cover: all eighteen previous complete batch objects and all 63 old selected tiles remain exact. Shanxi's complete **1-polygon/1-ring/468-vertex** geometry maps to seven published exact intersections. Six objects are reused; only `N36E108` (125,186,941 bytes, SHA-256 `dced9fe500a2c0575a859857a25119ffe64bf8da2321cefc96c02b8144759fe3`) enters the external extension tier. The independent `phase5w_shanxi` contribution map contains **127 cells / 3,687,551 valid samples** (3,687,551 matched, 0 no-data). 31 cells overlap Phase 5V, so the twenty-one-unit scope grows by **96 net-new cells** to **64 tiles, 2,284 covered cells and 71,950,435 valid samples** (71,959,849 matched); 12,356 cells remain null. Taiyuan (`ne-1159151365` / reviewed 140100 / cell 6668 / 38,394 valid / tree 0.29931760) and Datong (`ne-1159146991`, no reviewed join / cell 5937 / 39,466 / tree 0.02576902) use existing records. Xiaodian 140105→140100→140000 and Pingcheng 140213→140200→140000 preserve real paths. The primary 58-file cache is unchanged and the eleven-file extension remains below 1 GiB. This is not national land cover.

Historical Phase 5S verification (see `docs/PHASE5S_REPORT.md` and the Phase 5S delivery manifest for exact logs/hashes):

- Source/cache-layer tests **11/11 PASS** in 58.682 s (two Phase 5S source tests + nine layering tests). Focused Phase 5A–5S + layering + physical + required-city + port Python **150/150 PASS** in 775.459 s, including Kunming source-pixel recomputation, all fourteen historical batch maps and all 14,640 current cells. Root MVP **15/15 PASS** in 5.881 s.
- JavaScript unit **6/6 PASS**; syntax **100/100 PASS**. HTTP **105/105 PASS**. Focused real Chromium **71/71 assertions PASS** in Chromium 149.0.7827.55, zero console errors/failed resources. Four existing quality-90 JPEGs pass **4/4** read-only decode/dimension/nonblank/color/hash checks and were not rewritten during closeout.
- Contracts before offline audit and the final short `python3 -m pipeline check`: **16 PASS / 0 WARN / 0 FAIL** each; the latter is saved as `phase5s-contract-final.log`.
- Offline two-tier rebuild/hash audit: **PASS** (2026-11-30T02:02:46+00:00–2026-11-30T03:39:30+00:00), exit 0; all **40/40 JSON outputs** (17 web + 23 interim) were byte-identical. Web 17, interim 23, all cache 504, primary 58, extension 5, reviewed 108, root raw 4, reference 192, root document 1 and trailer 1 comparisons were all identical. Audit SHA-256: `e363b53411af3b063d88a65283659ed2c223e200c48be1826bceed88b24b6ebb`.
- The 150 Python tests and 71 Chromium assertions are this stage's **focused scope**, not a rerun of every historical full suite. No long test/build/download was rerun during closeout. Trailer, root raw/reference inputs and the unrelated root document edit remain preserved.

Earlier Phase 5R verification (see `docs/PHASE5R_REPORT.md` and the Phase 5R delivery manifest for exact logs/hashes):

- Source tests **2/2 PASS** in 29.644 s. World build exit 0 in **2945.5 s**; downstream exit 0 in 57 s. Contracts **16 PASS / 0 WARN / 0 FAIL**. Focused Phase 5A–5R + physical + required-city + port Python **133/133 PASS** in 445.365 s, including Guiyang source-pixel recomputation, all thirteen historical batch maps and all 14,640 current cells. Root MVP **15/15 PASS** in 4.396 s.
- JavaScript unit **6/6 PASS**; syntax **100/100 PASS**. HTTP **105/105 PASS**. The trailer was not rerendered.
- Focused real Chromium **72/72 assertions PASS** in Chromium 149.0.7827.55, zero console errors/failed resources. Eleven quality-90 JPEGs were written only after all assertions passed; **11/11** PIL checks pass.
- Offline rebuild/hash audit: **PASS** (2026-11-29T00:54:03+00:00–2026-11-29T01:50:15+00:00), exit 0; all **40/40 JSON outputs** were byte-identical. All cache, reviewed, root raw, reference, root document and trailer comparisons were unchanged; independent final contracts returned **16 PASS / 0 WARN / 0 FAIL**.
- The unrelated old full Python and full browser suites were not rerun. Trailer, root raw/reference inputs and the approved root document edit remain preserved.

Earlier Phase 5Q verification (see `docs/PHASE5Q_REPORT.md` and the Phase 5Q delivery manifest for exact logs/hashes):

- Source tests **2/2 PASS** in 27.619 s. World build exit 0 in **2,688.8 s**; downstream exit 0 in 70 s. Contracts **16 PASS / 0 WARN / 0 FAIL**. Focused Phase 5A–5Q + physical + required-city + port Python **126/126 PASS** in 418.849 s, including all six Sichuan city source-pixel recomputations, all twelve historical batch maps and all 14,640 current cells. Root MVP **15/15 PASS** in 3.844 s.
- JavaScript unit **6/6 PASS**; syntax **99/99 PASS**. HTTP **105/105 PASS**. MP4 component passes without rerendering.
- Focused real Chromium **139/139 assertions PASS** in Chromium 149.0.7827.55, zero console errors/failed resources. Twenty-one quality-90 JPEGs were written only after all assertions passed; **21/21** PIL checks pass.
- Offline rebuild/hash audit: **PASS** (2026-11-28T22:14:03+00:00–2026-11-28T23:05:39+00:00), exit 0; WorldCover rebuilt in 2835.2 s and all **40/40 JSON outputs** were byte-identical. All 504 cache files (including 58 WorldCover files), 108 reviewed files, 4 root raw files, 192 reference files, root document and trailer were unchanged; wrapper elapsed 3096 s and independent final contracts returned **16 PASS / 0 WARN / 0 FAIL**.
- The unrelated old full Python and full browser suites were not rerun. Trailer, root raw/reference inputs and the approved root document edit remain preserved.

Earlier Phase 5P verification (see `docs/PHASE5P_REPORT.md` and the Phase 5P delivery manifest for exact logs/hashes):

- Source geometry/hash/preflight tests: **2/2 PASS** in 21.627 s. World build exit 0 in **1,819.0 s**; downstream exit 0 in 53 s. Contracts: **16 PASS / 0 WARN / 0 FAIL**. Focused Phase 5A–5P + physical + required-city + port Python: **119/119 PASS** in 336.964 s, including full Chongqing geometry, Chongqing/Wanzhou source-pixel recomputation, direct-county admin paths, all eleven previous batch maps and all 14,640 current grid positions. Root MVP: **15/15 PASS** in 3.773 s.
- JavaScript unit tests: **6/6 PASS**; syntax **98/98 PASS**. HTTP smoke: **105/105 requests PASS**. MP4 muxer component passes without rerendering the trailer.
- Focused real Chromium/Playwright: **82/82 assertions PASS** in Chromium 149.0.7827.55, zero console errors/failed resources. Coverage includes Chongqing/Wanzhou/Nanjing/Ningbo desktop and mobile, exact English-name search, Yuzhong/Wanzhou direct-county Explorer paths, Sansha no-cell protection, Land lenses and contrast, and null behavior. Thirteen quality-90 JPEGs were written only after all assertions passed; **13/13** PIL decode/nonblank/color checks pass.
- Offline rebuild/hash audit: **PASS** (2026-11-28T19:46:56+00:00–2026-11-28T20:23:31+00:00), exit 0; WorldCover rebuilt in 1,956.6 s and all **40/40 JSON outputs** were byte-identical. All 494 cache files (including 48 WorldCover files), 108 reviewed files, four root raw files, 192 reference files, the root document and trailer were unchanged; wrapper elapsed 2,195 s and the independent final contract rerun returned **16 PASS / 0 WARN / 0 FAIL**.
- The unrelated old full Python and full browser suites were not rerun. The completed trailer, root raw/reference inputs and unrelated root source-document edit remain preserved.

Earlier Phase 5O verification (see `docs/PHASE5O_REPORT.md` and the Phase 5O delivery manifest for exact logs/hashes):

- Contracts: **16 PASS / 0 WARN / 0 FAIL**. Focused Phase 5A–5O + physical + required-city + port Python: **112/112 PASS** in 249.077 s, including full 133-polygon Hainan geometry, Haikou and Sanya source-pixel recomputation, Sansha no-cell protection, all ten previous batch maps and all 14,640 current grid positions. Root MVP: **15/15 PASS** in 4.090 s.
- JavaScript unit tests: **6/6 PASS**; syntax **97/97 PASS**. HTTP smoke: **105/105 requests PASS**. MP4 muxer component passes without rerendering the trailer.
- Focused real Chromium/Playwright: **67/67 assertions PASS** in Chromium 149.0.7827.55, zero console errors/failed resources. Coverage includes Haikou/Nanjing/Ningbo desktop and mobile, Sanya and Sansha Explorer geometry/no-cell semantics, Land lenses and contrast, and null behavior. Ten quality-90 JPEGs were written only after all assertions passed; **10/10** PIL decode/nonblank/color checks pass.
- Offline rebuild/hash audit: **PASS** (2026-11-28T16:12:41+00:00–2026-11-28T16:44:31+00:00), exit 0; WorldCover rebuilt in 1,714.0 s and all **40/40 JSON outputs** were byte-identical. All 492 cache files (including 46 WorldCover files), 108 reviewed files, four root raw files, 192 reference files, the root document and trailer were unchanged; the independent final contract rerun returned **16 PASS / 0 WARN / 0 FAIL**..
- The unrelated old full Python and full browser suites were not rerun. The completed trailer, root raw/reference inputs and unrelated root source-document edit remain preserved.

Earlier Phase 5N verification (see `docs/PHASE5N_REPORT.md` and the Phase 5N delivery manifest for exact logs/hashes):

- Contracts: **16 PASS / 0 WARN / 0 FAIL**. Focused Phase 5A–5N + physical + required-city + port Python: **105/105 PASS** in 218.909 s, including independent Nanning/Hechi/Liuzhou and all historical city source-pixel recomputation, exact preservation of all nine old batch cell maps plus every historical combined state through Phase 5M, and all 14,640 current grid positions. Root MVP: **15/15 PASS** in 4.474 s from the repository root.
- JavaScript unit tests: **6/6 PASS**; syntax **96/96 PASS** across all web/development JS and test JS/MJS. HTTP smoke: **105/105 requests PASS**. The MP4 muxer component test passes without rerendering the trailer.
- Focused real Chromium/Playwright: **96/96 assertions PASS** in Chromium 149.0.7827.55, with zero console errors/failed resources. Coverage includes Nanning/Hechi/Liuzhou/Nanjing/Ningbo desktop and 390×844 mobile paths, real Guangxi Explorer geometry/county paths, both Land lens actions, measured contrast ≥5.53:1, Urumqi null behavior and no horizontal overflow. Twelve fresh quality-90 desktop/mobile JPEGs were written only after all assertions passed; **12/12** decoded successfully with nonblank/color-diversity checks.
- Offline rebuild/hash audit: **PASS** (2026-11-28T14:33:11+00:00–2026-11-28T15:05:48+00:00), exit 0; WorldCover rebuilt in 1,767.9 s and all **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All 483 cache files (including 37 WorldCover cache files), 108 reviewed files, four root raw files, 192 reference files, the preserved root document and trailer were unchanged; the independent final contract rerun returned **16 PASS / 0 WARN / 0 FAIL**..
- The old full Python and full browser suites were not unnecessarily rerun for this bounded batch. The completed trailer, root raw/reference inputs and unrelated root source-document edit remain preserved.

Earlier Phase 5M verification (see `docs/PHASE5M_REPORT.md` and the Phase 5M delivery manifest for exact logs/hashes):

- Contracts: **16 PASS / 0 WARN / 0 FAIL**. Focused Phase 5A–5M + physical + required-city + port Python: **98/98 PASS** in 172.903 s, including independent Guangzhou/Shenzhen/Zhanjiang and all historical city source-pixel recomputation, exact preservation of all eight old batch cell maps plus every historical combined state through Phase 5L, and all 14,640 current grid positions. Root MVP: **15/15 PASS** in 3.691 s from the repository root.
- JavaScript unit tests: **6/6 PASS**; syntax **95/95 PASS** across all web JS (including tests) and test MJS. HTTP smoke: **105/105 requests PASS**. The MP4 muxer component test passes without rerendering the trailer.
- Focused real Chromium/Playwright: **213/213 assertions PASS** in Chromium 149.0.7827.55, with zero console errors/failed resources. Coverage includes twenty desktop City Views, Guangzhou/Shenzhen/Zhanjiang/Changsha/Wuhan/Nanjing/Ningbo mobile paths, real Guangzhou/Shenzhen/Zhanjiang Explorer geometry/county paths, both Land lens actions, measured contrast ≥5.53:1 and no horizontal overflow. Twenty-nine fresh quality-90 desktop/mobile JPEGs were written only after all assertions passed; **29/29** decoded successfully with nonblank/color-diversity checks.
- Offline rebuild/hash audit: **PASS** (2026-11-28T12:45:40+00:00–2026-11-28T13:12:52+00:00), exit 0; WorldCover rebuilt in 1,452.4 s and all **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All 480 cache files (including 34 WorldCover cache files), 108 reviewed files, four root raw files, 192 reference files, the preserved root document and trailer were unchanged; the independent final contract rerun returned **16 PASS / 0 WARN / 0 FAIL**.
- The old full Python and full browser suites were not unnecessarily rerun for this bounded batch. The completed trailer, root raw/reference inputs and unrelated root source-document edit remain preserved.

Earlier Phase 5F verification (see `docs/PHASE5F_REPORT.md` and the Phase 5F delivery manifest for exact logs/hashes):

- Contracts: **16 PASS / 0 WARN / 0 FAIL**; focused Phase 5A–5F + physical + required-city + port Python: **55/55 PASS** in 51.853 s, including independent source-pixel recomputation for Shanghai/Hefei/Nanjing/Ningbo and exact preservation of all 192 Phase 5B cell aggregates.
- Offline rebuild/hash audit: **PASS** (2026-11-27T23:14:00–23:20:23Z), exit 0; all **40/40 JSON outputs** (17 web + 23 interim) were byte-identical before/after. All 13 WorldCover cache files, root raw/reference inputs, the preserved root document and trailer were unchanged; contracts again returned **16 PASS / 0 WARN / 0 FAIL**.
- JavaScript unit tests: **6/6 PASS**; syntax **86/86 PASS**. HTTP smoke: **105/105 requests PASS**. The existing MP4 muxer component test passes without rerendering the trailer.
- Focused real Chromium/Playwright: **44/44 assertions PASS** in Chromium 149.0.7827.55, with zero console errors/failed resources. Seven fresh quality-90 desktop/mobile JPEGs were written only after those assertions passed and all **7/7** decoded successfully with nonblank/color-diversity checks.
- The old full 127-test Python and 232-assertion browser suites were not unnecessarily rerun for this scoped batch. The completed trailer, root raw/reference inputs and the unrelated root source-document edit remain preserved.

Earlier Phase 5E verification (see the Phase 5E report/delivery manifest for that stage's exact final run):

- Full Python: **127/127 tests pass** in 890.668 s, including all 360 admin response hashes, 2,819 county identities, exact 23-code gap and 25-record exclusion inventories, every projected vertex across 3,152 features, WorldCover source/raster recomputation, exact coverage/null semantics, tamper rejection, required-city anchors and a 60-city integration build. The separate root MVP suite also passes **15/15** in 4.156 s. An earlier run found one stale Phase 5B assertion (`43` instead of `2819`); it was corrected and the complete suite was rerun to this clean result rather than mixing runs.
- Deterministic integration: two independent offline builds produce identical SHA-256 hashes for **40 JSON outputs**, with root raw inputs and every cache file unchanged. A fresh `python3 -m pipeline all --offline` also passes **16 PASS / 0 WARN / 0 FAIL** across 22 sources, with all **17/17** browser JSON hashes unchanged by the run.
- JavaScript unit tests: **6/6 pass**; syntax checks cover **83/83** browser/development modules. The trailer MP4 muxer test exits successfully.
- HTTP smoke: **105/105 requests pass** with nonempty valid content, including `land_cover.json`.
- Real Chromium/Playwright: **232/232 assertions pass** in Chromium 149.0.7827.55, with zero console errors and failed resource responses. Coverage includes all 333 prefecture and 2,819 county Explorer rows, new Korla/Beijing Dongcheng/Jiyuan county paths, missing-code empty results, source-to-MCA direct-admin crosswalks, county viewport LOD, direct real-path canvas picking, Nanjing/Ningbo admin-to-City-View links, explicit button contrast/full-viewport/hit-target assertions, scoped land cover, defence, ports, universities, art gallery and trailer preview/soundtrack.
- `python3 -m pipeline package` validates the static site and source archive. Generated `dist/` and `chinaciv.zip` are ignored by git. Raw WorldCover GeoTIFFs and NBS source JPGs are excluded from git to avoid oversized or restricted source redistribution.

Check every JavaScript file:

```bash
find web/js web/dev -name '*.js' ! -name '*.test.js' -print0 | xargs -0 -n1 node --check
```

Package without deploying:

```bash
python3 -m pipeline package
```

## Data meaning and limitations

- **Geometry/projection:** DataV has 34 provincial features plus `100000_JD`. All source rings/vertices are retained. China Albers uses 105°E, origin 35°N and standard parallels 25°N/47°N. Hex ownership is a documented centre-point approximation, not clipped area or an official surveyed boundary.
- **Wikipedia baseline GDP/population:** cached secondary tables supply 2024(r) GDP in million CNY and 2020 census people for 31 mainland units. Hong Kong, Macau and Taiwan remain null. These are not mixed into per-capita values.
- **NBS official fields:** the NBS 2025 yearbook is a separate vintage, not a silent replacement for the Wikipedia series. It includes year-end population, disposable income, employment composition, R&D, students, health technicians, public libraries and freight. Source units are converted explicitly.
- **2020 census:** age, education and migration are province-only, full-count contexts. Rejected or unverified rows, including Tibet's missing fields, remain null. Long-form industry/occupation data are not treated as current total jobs.
- **Cities:** 80 Natural Earth points use `pop_max` with varying definitions/vintages. Reviewed NBS administrative-city indicators are separate joins, including municipal counties, and are not divided by Natural Earth population or converted to employment districts. Nanjing and Ningbo have stable-ID/adcode build guards and a 60-city integration build, preventing silent selection loss.
- **Admin geometry (Phase 5E):** `admin_areas.json` covers **333/333 MCA 2023 prefectures** and **2,819/2,842 county-level features**, with 23 explicit missing codes rather than a fabricated complete claim. The 360 frozen responses contain 3,177 raw records; 25 old/non-target records are excluded. Every projected ring/vertex is checked across 3,152 features and 1,111,258 source vertices. The 30 province-administered county records preserve source `city`, normalized MCA `county`, the raw starred MCA name and a documented name-annotation crosswalk. Direct-municipality counties have a province parent; ordinary counties retain province+prefecture full paths. There are 3,151 representative cells; Sansha alone has `cell=null` with all 599 vertices retained. `world.county` stays `-1`, `world.counties` stays empty and statistical `counties.json` remains empty. Population, GDP, land area/density and feature land cover are null.
- **University wonders:** the official 2022 second-round Double First-Class list has 147 designations. Exactly 143 match a MOE 2026 ordinary institution name; Shanghai Sport University's former name and three military institutions remain explicitly unmapped rather than being forced onto another record. `list_order` preserves school-code order and `rank` is null. Disciplines and the Peking/Tsinghua self-defined flags come from the official PDF. All markers are schematic DataV city/municipality centres, not campus coordinates. R&D, R1 and enrollment are null and unavailable.
- **National defence/census context:** MOF's 2025 national general-public-budget final defence expenditure is 18,106.23 亿元 (1,810,623 million CNY), not a provincial allocation or central-only table. MVA's 39 million veterans is an approximate article figure, not an exact registry/census total. The 2020 census active-duty age/education rows are national published counts at the 2020 standard time, not current personnel. Empty installations/ranges/states/cities do not mean zero.
- **Elevation/hydrography:** ETOPO1 supplies coarse global elevation/depth, not an official Chinese survey or navigational depth. Natural Earth v5.1.2 hydrography is generalized and does not prove direction, discharge or a connected river network.
- **Power/minerals:** selected WRI facilities are mapped records, not a current official operating register. MRDS describes deposits, not mine production. No additive mineral value is inferred.
- **Transport/airports:** Natural Earth roads/rail are generalized lines, not navigation or traffic statistics. CAAC passenger journeys, cargo/mail tonnes and movements are preserved separately; 65 reviewed joins are used and 198 unmatched rows remain explicit.
- **Coastal ports:** NBS 16-25 supplies 23 named-port 2024 throughput rows and a separate national control in 万吨. Names retain printed order, not a ranking. The national control is not a sum of the 23 rows. Throughput is not trade value, foreign/domestic/import/export breakdowns are null, and no coordinates are inferred from port names. `ports_status` is `throughput_only_locations_unavailable`; the map model has zero port glyphs.
- **Earthquakes:** USGS catalogue events are physical records, not disaster declarations, casualties, losses or hazard ratings. Offshore counts, true land zeros and other-water nulls have distinct meanings.
- **Land cover (Phase 5W):** ESA WorldCover 2021 v200 covers only the exact Beijing/Tianjin/Hebei/Shanxi/Shanghai/Jiangsu/Zhejiang/Anhui/Fujian/Guangdong/Guangxi/Hainan/Henan/Hubei/Hunan/Jiangxi/Shandong/Chongqing/Sichuan/Guizhou/Yunnan scope using 64 published polygon-intersecting tiles. All eighteen previous complete per-cell batch objects and all 63 old TIFFs are preserved. Shanxi's complete 1-polygon/1-ring/468-vertex geometry selects seven published tiles; six are reused and only `N36E108` is newly cached in the extension tier. The Shanxi batch hash is `1295a7ffd8b5022aa3f6614668584cf56c6a1d8f1986a5846c12555a222aeaa9` and the current 2,284-cell map is `c395dcbf7b64714e89b55e8b46c4d6113bc006032a18fc18bc71dd03e941a0fe`. Shanxi contributes 127 cells/3,687,551 valid samples; 31 cells overlap Phase 5V, yielding 96 net-new cells. Every current cell is the exact sum of all nineteen batch contributions across 14,640 positions. The 250 m rule samples every 25th source pixel in both raster directions; shares are an area proxy, not legal/administrative area or a full 10 m census. Source 0 is no-data and excluded from denominators; cells without valid samples are null, including no-data-only cells with real matched/no-data counts. WorldCover supplies no forest subtype or pasture. Permanent water 80 does not replace ETOPO depth or Natural Earth lakes.
- **Still unavailable:** the 23 explicitly listed new-adcode county geometries, nationwide county socioeconomic observations, land cover outside the verified Beijing/Tianjin/Hebei/Shanxi/Shanghai/Jiangsu/Zhejiang/Anhui/Fujian/Guangdong/Guangxi/Hainan/Henan/Hubei/Hunan/Jiangxi/Shandong/Chongqing/Sichuan/Guizhou/Yunnan Phase 5W scope, military installations/ranges, freight OD, shale polygons and operating-mine production remain explicit empty states, not zero. Rail-only province OD remains unimplemented. The nationwide county claim is exactly 2,819/2,842, never 2,842/2,842. This remains a data visualizer, not a completed turn-based game.
- **Map compliance:** DataV is technical demonstration geometry, not approved standard-map data. Public production deployment requires approved standard-map data and applicable Chinese map review/compliance.
- **Trailer:** the complete 900-frame H.264/AAC release is generated and independently verified: 30 fps, 30.000 seconds, 1920×1080, full decode without errors, faststart and representative nonblank frames. Browser H.264 is copied into the final file; system FFmpeg supplies AAC because the current Chromium build lacks browser AAC encoding. Loudness is -15.64 LUFS with -1.43 dBTP true peak.

## Credits

USACIV architecture and original code/art: Andrej Karpathy, MIT; see `LICENSE`. China-specific pipeline, data adaptation, labels and caveats are in this directory. DataV/Alibaba Cloud, Natural Earth, NBS/China Statistics Press, WRI, USGS, OurAirports, CAAC and secondary table maintainers retain their respective data rights. No game publisher affiliation or endorsement is implied.

Evidence: `docs/PHASE1_REPORT.md`, `docs/PHASE2_REPORT.md`, `docs/PHASE3_REPORT.md`, `docs/PHASE4A_REPORT.md`, `docs/PHASE4B_REPORT.md`, `docs/PHASE4B_DEFENCE_REPORT.md`, `docs/PHASE4B_PORTS_REPORT.md`, `docs/PHASE5A_REPORT.md`, `docs/PHASE5B_REPORT.md`, `docs/PHASE5C_REPORT.md`, `docs/PHASE5D_REPORT.md`, `docs/PHASE5E_REPORT.md`, `docs/PHASE5F_REPORT.md`, `docs/PHASE5G_REPORT.md`, `docs/PHASE5H_REPORT.md`, `docs/PHASE5I_REPORT.md`, `docs/PHASE5J_REPORT.md`, `docs/PHASE5K_REPORT.md`, `docs/PHASE5L_REPORT.md`, `docs/PHASE5M_REPORT.md`, `docs/PHASE5N_REPORT.md`, `docs/PHASE5O_REPORT.md`, `docs/PHASE5P_REPORT.md`, `docs/PHASE5Q_REPORT.md`, `docs/PHASE5R_REPORT.md`, `docs/PHASE5S_REPORT.md`, `docs/PHASE5X_REPORT.md`, `docs/PHASE5Y_REPORT.md`, `docs/PHASE5Z_REPORT.md`, `docs/PHASE5AA_REPORT.md`, `docs/PHASE5AB_REPORT.md`, `docs/PHASE5AC_REPORT.md`, `docs/TRAILER_RELEASE_REPORT.md`, `docs/browser-report.json`, `docs/DATA_CONTRACTS.md`, and `docs/NBS_GDP_2024_REVIEW.md`.
