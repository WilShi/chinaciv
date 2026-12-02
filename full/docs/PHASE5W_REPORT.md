# ChinaCiv Phase 5W additive Shanxi ESA WorldCover report

Date: 2026-12-02
Verified baseline: `a82e05eadb3c388ad5037c870930485a28cf9ca4`
Scope: add **Shanxi (140000)** to the preserved Phase 5B/5F–5V aggregates using the existing full-geometry 250 m source-pixel rule. This is not national land cover, a Phase 5T/6A–6C rerun, an old-media render, a public deployment or a completed game.

## Protected inputs and exact official-index plan

The starting HEAD and protected root `docs/DATA_SOURCES_FULL.md` SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07` were verified before any edit. The pre-existing document modification was not staged, reset or overwritten. Root `data/raw/` and `reference/usaciv-full/` were not edited. The restored source ZIP, preview GIF and trailer MP4 remain intentionally ignored. No subagent, push, remote deployment or concurrent development writer was used.

The independently frozen preacquisition plan is `out/progress/phase5w-exact-plan-preacquisition.json`, SHA-256 `6eeda164b17568ea05c6839391f020780984c00e4412d58a81661e50502c782a`. It uses the complete original Shanxi feature from `data/raw/china_provinces.geojson` (582,522 bytes, SHA-256 `99adfeded5223848bbe37a0a12f8023e11ee12161c7800521c27db42fdeac275`) and the three frozen official S3 pages. Their byte counts and SHA-256 values are:

| Index page | Bytes | SHA-256 |
|---|---:|---|
| `s3_v200_2021_map_index.xml` | 260,114 | `2a6c4d6c7cc8ab39473ca3e05e0567e0c9b980edbc5d09bd480ba054b53e5f28` |
| `s3_v200_2021_map_index_page_02.xml` | 260,202 | `9f162f28d8f361c0a425dfd80380f0231a59360de3bee5548dbf998f2ed3ff7d` |
| `s3_v200_2021_map_index_page_03.xml` | 169,300 | `d7955c715a78d29b4f2c261babf6da6adca34f247434abb8e0df96198d4215b4` |

The index contains **2,651 unique published tiles**. Independent polygon/rectangle intersection iterated the theoretical 3° grid against the complete original geometry, not a bounding-box selection. Shanxi retains **1 MultiPolygon member / 1 ring / 468 vertices**. Exactly seven theoretical tiles intersect, all seven are published, and the theoretical-but-unpublished list is explicitly empty. No polygon was cropped or replaced.

Every request/final URL is `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/<filename>`.

| Full tile filename | Official index bytes | Existing tier | Action |
|---|---:|---|---|
| `ESA_WorldCover_10m_2021_v200_N33E108_Map.tif` | 105,069,065 | primary | verified reuse |
| `ESA_WorldCover_10m_2021_v200_N33E111_Map.tif` | 130,476,058 | primary | verified reuse |
| `ESA_WorldCover_10m_2021_v200_N36E108_Map.tif` | 125,186,941 | absent | new extension download |
| `ESA_WorldCover_10m_2021_v200_N36E111_Map.tif` | 123,519,860 | primary | verified reuse |
| `ESA_WorldCover_10m_2021_v200_N36E114_Map.tif` | 104,201,679 | primary | verified reuse |
| `ESA_WorldCover_10m_2021_v200_N39E111_Map.tif` | 85,843,217 | extension | verified reuse |
| `ESA_WorldCover_10m_2021_v200_N39E114_Map.tif` | 108,133,854 | extension | verified reuse |

The source fetcher performed HEAD before the new body download and required HTTP 200, the identical final URL and official Content-Length 125,186,941. The retrieved object is:

| New file | Actual bytes | Actual SHA-256 | Retrieved UTC |
|---|---:|---|---|
| `ESA_WorldCover_10m_2021_v200_N36E108_Map.tif` | 125,186,941 | `dced9fe500a2c0575a859857a25119ffe64bf8da2321cefc96c02b8144759fe3` | 2026-12-01T23:24:00+00:00 |

The other six objects were not redownloaded. An offline fetch with all network I/O blocked passed. The new COG has 36000×36000 uint8 single-band DEFLATE blocks of 1024 px, no-data 0, EPSG:4326/WGS84, algorithm V2.0.0, CC-BY 4.0 and embedded ESA/Copernicus attribution. Fixed direct reads at `(row,col)=(0,0),(12000,9600),(15000,18000),(20000,16000),(35975,35975)` returned **30/30/30/30/30**.

## Two-tier cache contract

The exact Phase 5W plan has **64 selected TIFFs / 5,056,633,165 selected bytes**. All historical exact-selection assertions remain installed, plus the Phase 5V combined 63-tile assertion and the Shanxi seven-tile assertion.

| Tier | Contents | Selected TIFF bytes | Actual bytes | Budget |
|---|---|---:|---:|---:|
| Primary | 54 TIFFs + three index XMLs + manifest = **58 files** | **4,184,751,903** | **4,185,470,937** | 4 GiB, unchanged |
| Extension | four Yunnan + two Beijing + three Tianjin/Hebei + one new Shanxi TIFF + 5,086-byte manifest = **11 files** | **871,881,262** | **871,886,348** | 1 GiB |
| Combined | **64 selected TIFFs** across two manifests | **5,056,633,165** | **5,057,357,285** | 5 GiB fixed total |

The preacquisition projected totals include an explicit **1 MiB manifest-growth reserve**: primary 4,185,470,937 projected bytes with 109,496,359 bytes headroom; extension 872,929,838 projected bytes with 200,811,986 bytes headroom; combined 5,058,400,775 projected bytes with 310,308,345 bytes headroom. Actual post-download bytes are lower than that conservative projection. Raw TIFFs remain local-only and never enter Git. Browser JSON contains logical tiers and relocatable rebuild metadata, never the host absolute path.

## Production implementation

Phase 5W uses the explicit additive contribution map `batches.phase5w_shanxi`; the eighteen Phase 5B/5F–5V maps are separately retained. The source-level `phase_5w_batch` retains the exact Phase 5V 2,188-cell baseline hash `f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb`, the seven-tile batch scope, full-geometry counts and empty unpublished-tile list. Tests freeze the canonical SHA-256 of every complete historical batch object as well as every historical cell map and all 63 old TIFF contents. Shared-grid cells are checked as exact class-count/matched/no-data sums, not rewritten historical batches. Cells without valid source samples remain null.

The UI uses queried existing records: `ne-1159151365` (Taiyuan, reviewed 140100, cell 6668), `ne-1159146991` (Datong, no invented join, cell 5937), Xiaodian 140105→140100→140000 and Pingcheng 140213→140200→140000. Nanjing/Ningbo IDs, Taiwan 710000 null cover, South China Sea geometry and Sansha null representative cell remain protected.

The shared fixture registry contains the explicit **17-stage** Phase 5F–5S/5U/5V/5W set and **1,596 registered browser assertions**. Phase 5W registers 74 real-Chromium assertions and four final-frame JPEG captures. The browser and offline compatibility entries are `phase5w_acceptance.mjs`, `phase5w_offline_audit.py`, unified `--phase 5w`, and `phase5w_media_audit.mjs`.

## Completed pre-aggregate verification

- Final historical + Phase 5W source-plan/COG sweep: **41/41 PASS in 807.966 s**, exit 0 (`out/progress/phase5w-source-tests-final.log`). An initial sweep found one stale Phase 5S current extension-file-count assertion (10 rather than 11); it was corrected, verified independently and the complete sweep was rerun cleanly.
- Shared browser/offline fixtures: **17/17 stages**, **1,596 registered assertions**, zero fixture builds. Phase 5W has 28 stage check-call sites and 74 runtime assertions.
- JavaScript: **14/14 unit tests** and **142/142 syntax checks** PASS.
- Root MVP: **15/15 PASS**, including its independent two-build determinism test.
- Core storage/geometry/grid/China protection tests: **26/26 PASS**. Adjacent required-city/port/defence/media/upstream-release tests: **25/25 PASS**.
- Static HTTP smoke: **105/105 requests** PASS; it is rerun against final production JSON below.
- Clean Phase 5W source gates: **3/3 explicit `INPUT_MISSING` skips** with empty cache/interim/output roots.
- Independent Phase 5V-to-5W protected-input comparison: all cache **504/504**, primary **58/58**, reference **192/192**, reviewed **108/108**, root raw **4/4**, root document and trailer identical. All nine old extension TIFFs are unchanged; only `N36E108` and the extension manifest differ as planned.

## Measured production coverage and additive reconciliation

`python3 -m pipeline build world --force` exited 0 in **4,480.6 s**; downstream `python3 -m pipeline build` exited 0 in **60.277 s**. The initial 300 s wrapper attempt was reconciled as terminated with an empty log before the successful no-timeout build was started; no healthy build was restarted. The initial production contract returned **16 PASS / 0 WARN / 0 SKIP / 0 FAIL**.

| Measure | Shanxi batch | Current combined scope |
|---|---:|---:|
| Valid cells | **127** | **2,284** |
| Valid samples | **3,687,551** | **71,950,435** |
| Matched samples | **3,687,551** | **71,959,849** |
| No-data samples | **0** | **9,414** |
| No-data-only cells | **0** | **10** |

The Shanxi batch overlaps Phase 5V at **31 valid cells**, so it adds **96 net-new cells**, exactly `127 - 31`; valid samples add exactly **3,687,551**. Current original-mask land/water coverage is **2,128/156**, and **12,356 of 14,640 cells remain null**. Shanxi owns 96 current covered cells under the unchanged grid-owner rule; batch membership and grid ownership remain distinct concepts.

Matched samples for `N33E108`, `N33E111`, `N36E108`, `N36E111`, `N36E114`, `N39E111`, `N39E114` are respectively **343,817 / 2,072,588 / 255,294 / 2,073,357 / 2,073,600 / 715,923 / 1,956,625**. These are current per-tile contributions from all scoped provinces, not only Shanxi.

The Shanxi cell-map SHA-256 is `1295a7ffd8b5022aa3f6614668584cf56c6a1d8f1986a5846c12555a222aeaa9`; the current 2,284-cell map is `c395dcbf7b64714e89b55e8b46c4d6113bc006032a18fc18bc71dd03e941a0fe`. The Phase 5V combined map independently recombines to the preserved `f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb`. Every grid position is checked as the exact sum of all nineteen batch class-count maps, including matched/no-data and world cover/pct arrays.

Taiyuan `ne-1159151365`/140100/cell 6668 has **38,394 valid samples/tree share 0.29931760**. Datong `ne-1159146991`/no reviewed join/cell 5937 has **39,466/0.02576902**. Cells **6668, 5937, 6300, 6669, 7034, 7400 and 5938** independently recompute from direct source pixels with exact class counts, class cross-tab, matched/no-data, distinct-pixel counts and Shanxi ownership. At shared cell **5938**, the preserved Phase 5V aggregate has **366** valid samples, Shanxi contributes **39,080**, and the merged result is **39,446**, tree share **0.09836232**. The class-count maps also add exactly; this is a real-source overlap, not a historical batch rewrite.

All **18/18 complete historical batch objects**, their cell maps and source-phase metadata, **63/63 old tiles**, all thirteen protected world digests and the protected admin/cities/states/disasters JSON are identical to baseline. Exactly five production JSON files changed: `land_cover.json`, `lenses.json`, `nation.json`, `sources.json`, `world.json`; the other **12/12** are byte-identical. Final `land_cover.json` is **3,396,629 bytes**, SHA-256 `5de6e9cf805d3a26283037191b32c4d5742733d41d86d5e6ed95852edd7e668d` before the offline audit.

## Test evidence before independent offline reconstruction

- Phase 5W focused suite: **10 tests passed + 1 explicit `INPUT_MISSING`** for the not-yet-created offline audit in **143.244 s**. All seven direct-pixel cells, full-grid additive/null checks, tamper failure, old metadata/tile hashes and registration passed. The audit test is rerun after reconstruction.
- Historical/current output suite: **99 tests passed + the same one explicit audit gate**, exit 0 in **271.801 s**. The first run exposed an overbroad mechanical edit to Phase 5H–5Q historical-scope constants; those constants were restored from baseline, one Phase 5S catalog count was corrected, a Phase 5U cumulative-delta expression was fixed, and the complete suite was rerun cleanly.
- Non-land-cover Phase 3/4/5A/5C–5E/6A/6C suite: **67/67 PASS**. Physical/core/tiered-cache/production-tamper suite: **43/43 PASS**. Adjacent contract suite: **25/25 PASS**.
- Clean-input complete discovery: **305 tests, OK; 123 skips**, and every one of the 123 skip reasons begins with `INPUT_MISSING`. No present-but-invalid input was converted into a skip.
- Final JavaScript **14/14 units**, **142/142 syntax files**, **105/105 HTTP requests**, and **17/17 shared fixture stages** pass.

## Real Chromium and final-frame JPEG evidence

The first Chromium run observed **74 successful assertions** but correctly withheld JPEGs because the static inventory was 72. The explicit inventory was corrected to 74 in the stage, registration tests, media audit and documents; the complete browser command was rerun to **74/74 assertions PASS**, Chromium **149.0.7827.55**, **0 console errors / 0 failed requests**. No assertion was removed or relaxed.

Coverage includes Chinese and English Shanxi province search, Chinese and English Taiyuan/Datong city search and selection, real land-cover lens and canvas changes, expanded legend, exact source-class/tree-share map tooltips, Land Advisor totals and tile hash, Xiaodian→Taiyuan→Shanxi and Pingcheng→Datong→Shanxi paths, desktop/mobile City View, protected Nanjing/Ningbo/Beijing records, and desktop/mobile final frames.

All four files use Playwright `type: "jpeg", quality: 90`, four stable canvas reads and two consecutive identical screenshots. JPEGs were written only after all 74 assertions passed. `node tests/phase5w_media_audit.mjs` independently confirms saved hash, final-frame equality, decoded dimensions, nonuniformity and color range: **4/4 PASS**.

| JPEG under `full/out/progress/` | Dimensions | Bytes | SHA-256 |
|---|---:|---:|---|
| `phase5w-shanxi-desktop.jpg` | 1440×900 | 368,449 | `7cedc82052b4a9299187a07375f1cb5e756c93bb636bb49e165eb3ccdcb11c7e` |
| `phase5w-taiyuan-cityview.jpg` | 1440×900 | 315,124 | `bde8b580801ba6481fa751519a70cc896ab15221dc97c8754c28ae65587f56cd` |
| `phase5w-mobile-landcover.jpg` | 390×844 | 127,221 | `658c6363f5690a218e145ff9a9b41dba2e2a2f62d0a8bbb2b17f0ce792be8f2d` |
| `phase5w-mobile-taiyuan.jpg` | 390×844 | 98,027 | `8228e7c66f03782bdb3ceb803cdbd8729ff343b812005f02e04c27d429ce5592` |

These JPEGs, browser reports, logs and TIFFs are not committed.

## Independent offline reconstruction and final acceptance

`python3 tests/phase5w_offline_audit.py` invoked the complete `python3 -m pipeline all --offline` pipeline from **2026-12-02T01:13:04+00:00 to 2026-12-02T02:31:20+00:00**, exit 0. It returned **16 PASS / 0 WARN / 0 FAIL** and `pass=true`. All **40/40 deterministic JSON outputs** — 17 web and 23 interim — were byte-identical before/after. A separate comparison against the saved post-production hashes confirmed **17/17 web JSON byte-identical**, including `land_cover.json` SHA-256 `5de6e9cf805d3a26283037191b32c4d5742733d41d86d5e6ed95852edd7e668d`.

The offline audit found no additions, changes or missing files in any protected group: **all cache 504/504, WorldCover primary 58/58, extension 11/11, reviewed 108/108, reference 192/192, root raw 4/4, root document 1/1 and trailer 1/1**. Audit file SHA-256 is `de200ddb344ddf066b1af7d337e92024b3fa96c63a853be7b690e0992b85bc66`. The independent Phase 5V-to-5W final comparison also passed: every old object is unchanged, with only the new Shanxi TIFF and extension manifest as the allowed extension-tier changes.

Final Phase 5W focused tests are **11/11 PASS in 140.648 s**, including the completed production/offline byte-identity assertion. Final historical/current output tests: **100/100 PASS**. Final `python3 -m pipeline check` again returned **16 PASS / 0 WARN / 0 FAIL**. The read-only `node tests/phase5w_media_audit.mjs` again returned **4/4 JPEG PASS** with the same hashes and final-frame evidence.

Remaining non-claims: only the named **twenty-one provincial units** have this scoped land cover; **12,356 cells remain null**. This is not national land cover, complete county statistics, rail OD, a public map-compliance claim or a completed game. No push, public deployment, Release, old OCR/media render, Phase 5T map-integrity rerun or subsequent phase occurred. Raw TIFFs, restored media, logs and JPEG evidence remain outside the commit.
