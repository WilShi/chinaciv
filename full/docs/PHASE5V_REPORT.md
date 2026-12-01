# ChinaCiv Phase 5V additive Tianjin and Hebei ESA WorldCover report

Date: 2026-12-01
Verified baseline: `cca8522961f60bf7df01a9487fb83ef532add974`
Scope: add **Tianjin (120000)** and **Hebei (130000)** to the preserved Phase 5B/5F–5U aggregates using the existing full-geometry 250 m source-pixel rule. This is not national land cover, a Phase 5T/6A–6C rerun, an old-media render, a public deployment or a completed game.

## Protected inputs and exact official-index plan

The starting HEAD and protected root `docs/DATA_SOURCES_FULL.md` SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07` were verified before any edit. The pre-existing document modification was not staged, reset or overwritten. Root `data/raw/` and `reference/usaciv-full/` were not edited. The restored source ZIP, preview GIF and trailer MP4 remain intentionally ignored. No subagent, push, remote deployment or concurrent development writer was used.

The three frozen official S3 index pages contain **2,651 unique tiles** and exact sizes **260,114 / 260,202 / 169,300 bytes** (689,616 bytes total). The index starts at `https://esa-worldcover.s3.eu-central-1.amazonaws.com/?list-type=2&prefix=v200/2021/map/` and retains its frozen continuation pages. Every TIFF URL is `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/<filename>`.

Independent polygon/rectangle intersection used the complete original DataV MultiPolygons, not bounding-box selection:

| Scope | Polygon / ring / vertex counts | Bounds (WGS84-coordinate values as supplied) | Theoretical and published tiles | Unpublished theoretical tiles |
|---|---|---|---:|---|
| Tianjin 120000 | **2 / 2 / 254** | 116.708034–118.064948 E, 38.556143–40.252627 N | **4 / 4** | **none** |
| Hebei 130000 | **4 / 4 / 1,137** | 113.465113–119.872114 E, 36.052155–42.618470 N | **8 / 8** | **none** |

Tianjin exactly selects `N36E114`, `N36E117`, `N39E114`, `N39E117`. Hebei exactly selects `N36E111`, `N36E114`, `N36E117`, `N39E111`, `N39E114`, `N39E117`, `N42E114`, `N42E117`. The combined batch therefore has eight distinct exact-intersection tiles. No polygon was cropped or replaced and no theoretical tile is missing from the official inventory.

| Full tile filename | Scope | Official index bytes | Tier before Phase 5V | Action |
|---|---|---:|---|---|
| `ESA_WorldCover_10m_2021_v200_N36E111_Map.tif` | Hebei | 123,519,860 | primary | verified reuse |
| `ESA_WorldCover_10m_2021_v200_N36E114_Map.tif` | Tianjin + Hebei | 104,201,679 | primary | verified reuse |
| `ESA_WorldCover_10m_2021_v200_N36E117_Map.tif` | Tianjin + Hebei | 87,380,206 | primary | verified reuse |
| `ESA_WorldCover_10m_2021_v200_N39E111_Map.tif` | Hebei | 85,843,217 | absent | new extension download |
| `ESA_WorldCover_10m_2021_v200_N39E114_Map.tif` | Tianjin + Hebei | 108,133,854 | extension | verified reuse |
| `ESA_WorldCover_10m_2021_v200_N39E117_Map.tif` | Tianjin + Hebei | 113,664,937 | extension | verified reuse |
| `ESA_WorldCover_10m_2021_v200_N42E114_Map.tif` | Hebei | 37,884,850 | absent | new extension download |
| `ESA_WorldCover_10m_2021_v200_N42E117_Map.tif` | Hebei | 67,082,677 | absent | new extension download |

Every request/final URL is the official S3 base plus `v200/2021/map/` and the full filename. The three-page index supplies every byte count above.

| New file | Official index bytes | Pre-Phase-5V tier | Actual SHA-256 | Retrieved UTC |
|---|---:|---|---|---|
| `ESA_WorldCover_10m_2021_v200_N39E111_Map.tif` | 85,843,217 | absent from both tiers | `55f74da5eb676d03dc53908b51bd93268d472324d83f77b84a6746ee88a09552` | 2026-12-01T20:06:19+00:00 |
| `ESA_WorldCover_10m_2021_v200_N42E114_Map.tif` | 37,884,850 | absent from both tiers | `a1e624e3c1bb96377f830a0ff0680085a52fb69cdbd283aaf8a896f8f548763f` | 2026-12-01T20:06:25+00:00 |
| `ESA_WorldCover_10m_2021_v200_N42E117_Map.tif` | 67,082,677 | absent from both tiers | `b2cfc7c487fd8165fa992751e7f0df733878a92767360b7364cffb1e20a136b0` | 2026-12-01T20:06:32+00:00 |
| **Total new** | **190,810,744** | extension only | three independently hashed official objects | actual manifest timestamps |

The five other batch tiles were already verified: `N36E111`/`N36E114`/`N36E117` resolve to the primary tier and Beijing's `N39E114`/`N39E117` resolve to the extension tier. They were not redownloaded. A baseline-to-new-manifest comparison confirmed **60/60 old tiles retain identical request URL, final URL, retrieval UTC, bytes and SHA-256**. Before each new body download, the source fetcher performed HEAD and required HTTP 200, the identical final URL and the exact official index Content-Length. A later offline fetch with all network I/O blocked passed, confirming that the verified cache needs no further download.

All three new COGs have 36000×36000 uint8 single-band DEFLATE blocks of 1024 px, no-data 0, EPSG:4326/WGS84, algorithm V2.0.0, CC-BY 4.0 and embedded ESA/Copernicus attribution. Fixed direct reads at `(row,col)=(0,0),(12000,9600),(15000,18000),(20000,16000),(35975,35975)` returned **30/30/30/40/30** for `N39E111`, **30/30/30/30/10** for `N42E114`, and **30/10/30/40/40** for `N42E117`.

## Two-tier cache contract

The exact Phase 5V plan has **63 selected TIFFs / 4,931,446,224 selected bytes**. All historical exact-selection assertions remain installed, plus the Phase 5U combined 60-tile assertion, separate Tianjin four-tile and Hebei eight-tile assertions, and their eight-tile union assertion.

| Tier | Contents | Selected TIFF bytes | Actual bytes | Budget |
|---|---|---:|---:|---:|
| Primary | 54 TIFFs + three index XMLs + manifest = **58 files** | **4,184,751,903** | **4,185,470,937** | 4 GiB, unchanged |
| Extension | four Yunnan + two Beijing + three new TIFFs + 4,577-byte manifest = **10 files** | **746,694,321** | **746,698,898** | 1 GiB |
| Combined | **63 selected TIFFs** across two manifests | **4,931,446,224** | **4,932,169,835** | 5 GiB fixed total |

`CHINACIV_WORLDCOVER_EXTENSION` names the actual external `worldcover_2021` directory. Raw TIFFs remain local-only and never enter Git. Browser JSON contains logical tiers and relocatable rebuild metadata, never the host absolute path. The primary directory inventory, manifest SHA-256 and all 60 previous selected TIFF SHA-256 values are independently rechecked by `test_phase5v.py`. Before the Phase 5V world build replaced the baseline, a direct comparison also confirmed **16/16 historical `phase_5*_batch` metadata blocks and 60/60 old tile byte/hash/tier records identical** between Phase 5U production JSON and the new source interim.

## Production implementation

Phase 5V uses two explicit additive contribution maps, `batches.phase5v_tianjin` and `batches.phase5v_hebei`, so shared-grid contributions are separately auditable. The source-level `phase_5v_batch` retains the exact Phase 5U 2,045-cell baseline hash `386043569b6ff79e4e24ae340651964cfb545fa32518c6a8271915d272525c70`, the eight-tile batch scope, per-province exact tile lists, full-geometry counts and empty unpublished-tile lists. Every current cell is the exact sum of all eighteen batch class-count maps; matched/no-data arrays and world cover/pct values follow the same rule. Cells without valid source samples remain null.

The UI uses existing real city IDs `ne-1159151381` (Tianjin, reviewed 120000), `ne-1159149907` (Shijiazhuang, reviewed 130100), `ne-1159147045` (Tangshan, no invented join) and `ne-1159149909` (Handan, no invented join). Heping 120101 retains its direct 120000 parent; Changan 130102 retains 130102→130100→130000. Nanjing/Ningbo IDs, Taiwan 710000 null cover, South China Sea geometry and Sansha null representative cell remain protected.

## Measured production and acceptance results

This section is finalized only from the completed production builds, tests and artifacts.

Completed source/static checks before the production aggregate:

- Final historical+Phase 5V source-plan sweep: **49/49 PASS in 662.720 s** (`out/progress/phase5v-source-tests-final.log`). The first sweep found one stale Phase 5R current-list expression; it was corrected to exact `TILE_FILES` equality and the complete sweep was rerun cleanly.
- Tiered-cache small fixtures: **9/9 PASS**, including tamper, conflicts, relocation and offline misses.
- Shared browser/offline fixture registration: **16/16 stages PASS**, Phase 5V inventory **71 assertions**, zero fixture builds.
- JavaScript: **14/14 unit tests PASS** and **139/139 syntax checks PASS**.
- Root MVP: **15/15 PASS**, including its independent two-build determinism test.

### Actual Tianjin/Hebei and combined coverage

| Measure | Tianjin batch | Hebei batch | Current combined scope |
|---|---:|---:|---:|
| Valid cells | **15** | **175** | **2,188** |
| Valid samples | **291,424** | **4,553,934** | **68,262,884** |
| Matched samples | **291,424** | **4,553,934** | **68,272,298** |
| No-data samples | **0** | **0** | **9,414** |
| No-data-only cells | **0** | **0** | **10** |

The new scopes have **34 valid-cell overlaps with Phase 5U** (Tianjin 3, Hebei 34) and **13 Tianjin/Hebei shared cells**. The union adds **143 net-new cells**, exactly `15 + 175 - 34 - 13`; valid samples add exactly `291,424 + 4,553,934 = 4,845,358`. Current original-mask land/water coverage is **2,032/156**, and **12,452 of 14,640 cells remain null**.

Matched samples for the eight batch tiles `N36E111`, `N36E114`, `N36E117`, `N39E111`, `N39E114`, `N39E117`, `N42E114`, `N42E117` are respectively **164,857 / 2,067,359 / 1,439,240 / 12,447 / 1,835,434 / 1,401,118 / 21,760 / 128,267**. These include real contributions from other scoped provinces where applicable.

The Tianjin batch cell-map SHA-256 is `dee4a86ce245a723ee5c1c663ed5f0117e6928f7d1d826509e8268dd67d5039d`; Hebei is `4c1b73fc15328e1f3e7282ece551187a22d2a1f567924d52c1cc9bcddfb1c0d0`; the current 2,188-cell map is `f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb`. Every grid position is checked as the exact sum of all eighteen batch class-count maps, including matched/no-data and world cover/pct arrays.

Tianjin `ne-1159151381`/120000/cell 6189 has **38,916 valid samples/tree share 0.03654024**. Shijiazhuang `ne-1159149907`/130100/cell 6672 has **38,325/0.06645793**. Tangshan cell 5947 has **39,229/0.04517066** and Handan cell 7160 **37,664/0.08124469**, without invented official joins. Seven cells (6189, 6066, 6672, 5947, 7160, 6549 and cross-owner 5943) independently recompute from direct source pixels with exact class counts, matched/no-data, distinct-pixel counts and cell ownership.

At Beijing cell 5943, the preserved Beijing batch retains **38,203** valid samples and Hebei contributes **1,133** new samples; the merged cell is **39,336**, tree share **0.21057047**. This is an expected real-source overlap, not a historical batch rewrite. Nanjing/Ningbo retain their exact IDs and values. All thirteen baseline world grid/projection/owner/mask/state/geography/hydrology/physical digests are unchanged, Taiwan retains 24 null-cover cells, and the complete `admin_areas`, `cities`, `states` and `disasters` production JSON hashes are unchanged.

### Production commands and test evidence

- `python3 -m pipeline build world --force`: exit 0 in **4,535.5 s**; `python3 -m pipeline build`: downstream exit 0 in **63.163 s**.
- Initial `python3 -m pipeline check`: **16 PASS / 0 WARN / 0 FAIL**. The final total-hash guard was also set to the actual current map and checked by the focused tests.
- Phase 5V focused suite: **9/9 PASS in 140.931 s**. Historical/current output suite: **104/104 PASS in 237.443 s**. Physical/core/tier suite: **30/30 PASS in 31.976 s**.
- Clean-input full discovery: **294 tests, OK; 117 explicit `INPUT_MISSING` skips** in 83.279 s. Two stale Phase 6C shared-registry assertions were corrected to the explicit 16-stage/1,522-assertion inventory and the complete clean-input command was rerun successfully.
- JavaScript **14/14 units**, **139/139 syntax files**, HTTP **105/105 requests**, shared fixture **16/16 stages** all pass.
- Real Chromium **71/71 assertions PASS**, Chromium **149.0.7827.55**, **0 console errors / 0 failed requests**. The first run observed 71 successful assertions but correctly withheld JPEGs because the static inventory was 70; the tooltip helper's two runtime calls were counted, the inventory was corrected, and the complete browser command was rerun to this green result.
- Exactly five production JSON files changed: `land_cover.json`, `lenses.json`, `nation.json`, `sources.json`, `world.json`; the other **12/12** are byte-identical to Phase 5U.

The final `land_cover.json` is **3,259,997 bytes**, SHA-256 `e28cf0d81e7f43875595e48c9ea4445d79752575f190b1ca371ab4c9b48bfbcc` before the offline audit; byte identity is rechecked after that rebuild.

### Final-frame JPEG evidence

All four use Playwright `type: "jpeg", quality: 90`, four stable canvas reads and two consecutive screenshots. The independent read-back audit confirms saved hash, final-frame equality, decoded dimensions, nonuniformity and color range. JPEGs were written only after all 71 browser assertions passed.

| JPEG under `full/out/progress/` | Dimensions | Bytes | SHA-256 |
|---|---:|---:|---|
| `phase5v-tianjin-hebei-desktop.jpg` | 1440×900 | 368,988 | `0a308898ff962db8f26b930fdc7bfe6927aec279109818485fa3e1f521664a1e` |
| `phase5v-tianjin-cityview.jpg` | 1440×900 | 343,700 | `5b15b0ee34678ed29a9361fbf37de17feb09a950c19e3b53fe498c89d70d3948` |
| `phase5v-mobile-landcover.jpg` | 390×844 | 127,160 | `851d1649f4dd033cd7d59bc41009e19143a02072e80762c6c493e72ec057f992` |
| `phase5v-mobile-tianjin.jpg` | 390×844 | 102,061 | `c6cc44c08d50b1b9e4cbfae0f9da1bcb37d6e49544837383fd91d96e14358f0b` |

`phase5v-jpeg-validation.json` records **4/4 PASS**. These JPEGs, logs and TIFFs are not committed.

### Independent offline reconstruction and final protected-input audit

`python3 tests/phase5v_offline_audit.py` invoked the complete `python3 -m pipeline all --offline` pipeline from **2026-12-01T21:43:18+00:00 to 2026-12-01T23:00:37+00:00**, exit 0. It returned **16 PASS / 0 WARN / 0 FAIL** and `pass=true`. All **40/40 deterministic JSON outputs** — 17 web and 23 interim — were byte-identical before/after. An independent comparison against the saved post-production hashes also confirmed **17/17 web JSON byte-identical**, including the final `land_cover.json` SHA-256 `e28cf0d81e7f43875595e48c9ea4445d79752575f190b1ca371ab4c9b48bfbcc`.

The offline audit found no additions, changes or missing files in any protected group: **all cache 504/504, WorldCover primary 58/58, extension 10/10, reviewed 108/108, reference 192/192, root raw 4/4, root document 1/1 and trailer 1/1**. A separate hash comparison against the independent pre-build snapshot confirmed the same eight groups byte-identical. Audit file SHA-256 is `9dd97249e7b8538a755f885ab9c77bbec05c77cf9275d848a7dbc3eafd45810f`.

After the offline build, `python3 -m pipeline check` again returned **16 PASS / 0 WARN / 0 FAIL**, and the read-only `node tests/phase5v_media_audit.mjs` again returned **4/4 JPEG PASS** with the same hashes and final-frame evidence. The protected root document still has SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07` and was not staged.

Remaining non-claims: only the named **twenty provincial units** have this scoped land cover; **12,452 cells remain null**. This is not national land cover, complete county statistics, rail OD, a public map-compliance claim or a completed game. No push, public deployment, Release, old OCR/media render, Phase 5T map-integrity rerun or subsequent phase occurred. Raw TIFFs, restored media, logs and JPEG evidence remain outside the commit.
