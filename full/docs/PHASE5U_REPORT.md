# ChinaCiv Phase 5U additive Beijing ESA WorldCover report

Date: 2026-12-01
Branch: `full-version`
Verified baseline: `f4fac864ddffe34e9a6a56a2cecd82b4b479bd07`
Scope: add **Beijing (110000)** to the preserved Phase 5B/5F–5S aggregates using the existing full-geometry 250 m source-pixel rule. This is not national land cover, a Phase 5T/6A–6C rerun, an old-media render, a public deployment or a completed game.

## Baseline and protected inputs

The starting HEAD was exactly `f4fac864ddffe34e9a6a56a2cecd82b4b479bd07`. The pre-existing root `docs/DATA_SOURCES_FULL.md` modification had SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`; it was never staged, reset or overwritten. Root `data/raw/` and `reference/usaciv-full/` were not edited. The restored source ZIP, preview GIF and trailer MP4 remained intentionally ignored and were not committed. No subagent, push, remote deployment or concurrent development writer was used. Kimi Code remained the sole implementation writer; the scheduler's independent closeout made the one test-only exact-manifest correction described below.

The primary WorldCover directory was snapshotted before acquisition: **58 files / 4,185,470,937 bytes**. The independent after-download comparison found every file byte-identical. The two Beijing TIFFs were absent from both tiers before acquisition and were never written to the primary tier or Git.

An earlier CLI session closed at its two-hour limit and its world-build child disappeared after logging `N36E114`. Recovery confirmed no running writer and no partial 5U production JSON: `world.json` and `land_cover.json` were still valid Phase 5S documents, while the source interim and both cache tiers were complete. The interrupted log was retained. The final production build was rerun from the beginning after the exact-list nonintersection optimization described below; no cached TIFF was redownloaded and the healthy 32-test historical source suite was not repeated.

## Official inventory and full Beijing geometry

The three frozen official S3 index pages contain **2,651 unique tiles** and have exact sizes **260,114 / 260,202 / 169,300 bytes**. The original DataV Beijing feature is a MultiPolygon with **1 polygon, 1 ring and 243 vertices**, bounds 115.426264–117.514914 E / 39.442597–41.059394 N. No geometry was cropped or replaced.

Independent polygon/rectangle intersection selected exactly:

| File | Official index bytes | Actual SHA-256 | Retrieved UTC |
|---|---:|---|---|
| `ESA_WorldCover_10m_2021_v200_N39E114_Map.tif` | 108,133,854 | `1abcb25bdbc0030eb2656dfba9881a333e0535f88a6d5ecee719c9ac476ea9ea` | 2026-12-01T14:41:20+00:00 |
| `ESA_WorldCover_10m_2021_v200_N39E117_Map.tif` | 113,664,937 | `a42457b72757c64ea3aae8f36f41b3f6b541bcad6caa0ed0b624a31a64719267` | 2026-12-01T14:41:46+00:00 |
| **Total** | **221,798,791** | two independently hashed official objects | actual manifest timestamps |

Every request/final URL is `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/<filename>`. Independent HEAD preflight returned 200, the same final URL and the exact index Content-Length for both objects. The actual bodies hash to the values above. Both COGs have 36000×36000 uint8 single-band DEFLATE blocks of 1024 px, no-data 0, EPSG:4326/WGS84, algorithm V2.0.0, CC-BY 4.0 and embedded ESA/Copernicus attribution. Fixed direct reads at five coordinates per tile also match the source test.

The product remains ESA WorldCover 2021 v200, CC BY 4.0, DOI `https://doi.org/10.5281/zenodo.7254221`, with attribution `© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium`.

## Two-tier cache and exact plan

The Phase 5U plan has **60 selected TIFFs / 4,740,635,480 selected bytes**. Exact-selection assertions for every Phase 5B/5F–5S scope remain installed, plus the Phase 5S combined 58-tile assertion and the Beijing two-tile assertion.

| Tier | Contents | Selected TIFF bytes | Actual bytes | Budget |
|---|---|---:|---:|---:|
| Primary | 54 TIFFs + three index XMLs + manifest = 58 files | 4,184,751,903 | 4,185,470,937 | 4 GiB, unchanged |
| Extension | four Yunnan TIFFs + two Beijing TIFFs + 3,053-byte manifest = 7 files | 555,883,577 | 555,886,630 | 1 GiB |
| Combined | 60 selected TIFFs across two manifests | 4,740,635,480 | 4,741,357,567 | 5 GiB fixed total |

`CHINACIV_WORLDCOVER_EXTENSION` names the actual external `worldcover_2021` directory. Browser JSON contains only logical tier and relocatable rebuild metadata, never the host absolute path. Raw TIFFs remain local-only. Source metadata retains the official URLs, actual retrieval UTC, byte counts, hashes and logical tiers.

## Actual Beijing and combined coverage

The production algorithm retains the complete province polygon, samples global source row/column indices divisible by 25 and assigns each sample to the existing 25 km hex. It does not crop samples to the grid owner's province. Shares are approximate area proxies, not legal area, geodesic polygon area or a full 10 m census. For each tile, the builder skips only provinces whose frozen exact-intersection batch tile list does not contain that tile; intersecting geometry and sampling are unchanged. The optimized Beijing batch was recomputed and compared field-by-field with the pre-optimization batch, with identical cells, counts and metadata.

| Measure | Beijing batch | Current combined scope |
|---|---:|---:|
| Valid cells | **20** | **2,045** |
| Valid samples | **400,133** | **63,417,526** |
| Matched samples | **400,133** | **63,426,940** |
| No-data samples | **0** | **9,414** |
| No-data-only cells | **0** | **10** |

The two tiles contribute **354,772** and **45,361** matched samples respectively. Eleven Beijing batch cells are owned by Beijing and nine by Hebei under the unchanged grid-owner rule. No batch cell overlaps the Phase 5S set, so net growth is 20 and every one of the 2,025 previous non-null cell records remains exact. Current original-mask land/water coverage is **1,896/149**; the other **12,595 of 14,640 cells remain null**.

The Phase 5S baseline hash remains `0ecbe8a9e82dfa45cb2b28596034ee7ef1f3b2b1ca8a21ef9e723421e22a8069`. The actual Beijing batch cell-map SHA-256 is `5ce62bbfd354f40bf057d44968ab3fbd5f63bc7a85fc941336ec18ce313bc647`; the combined cell-map SHA-256 is `386043569b6ff79e4e24ae340651964cfb545fa32518c6a8271915d272525c70`. Every current grid position is checked as the exact sum of sixteen batch class-count maps, including matched/no-data arrays and world cover/pct values.

Beijing uses existing Natural Earth **`ne-1159151595`**, reviewed join **110000**, cell **5943**, **38,203 valid samples** and tree share **0.21257493**. Six Beijing-owned cells (5943, 5821, 5820, 5698, 5699 and 5700) independently recompute from direct source pixels with exact class counts, matched/no-data and cell ownership. Dongcheng 110101 and Haidian 110108 retain existing representative cells 5821 and 5820 and direct parent 110000; no prefecture, city point or join is invented.

Nanjing `ne-1159151385`/320100 and Ningbo `ne-1159149925`/330200 retain their IDs and source values. Taiwan 710000 retains null cover, South China Sea geometry remains present, Sansha retains `cell=null`/`land_cover=null`, and all historical batch metadata remains intact. County coverage stays 333/333 prefectures and 2,819/2,842 counties with 23 gaps; trade and county-statistical empty states are unchanged.

## Verification and JPEG evidence

This section is finalized from the actual completed commands and artifacts; no result is inferred from the source plan alone.

The final `land_cover.json` is **3,054,755 bytes**, SHA-256 `88698ffa7a193b96e1f673b80823475f7bb18d9754fea9cf96f5baf69735ad0a`. The full world build exited 0 in **3,956.3 s**; downstream builders and the initial contract check exited 0. The contract result is **16 PASS / 0 WARN / 0 FAIL**.

| Check | Actual result |
|---|---|
| Historical Phase 5B–5S source plans | **32/32 PASS** in 416.029 s; retained successful result, not repeated during recovery. |
| Phase 5U source/output/registration | **9/9 PASS** in 68.458 s. |
| Historical output contracts | **94/94 PASS** in 199.307 s, without rerunning the 32 historical source tests. |
| Physical/required-city/port/core/shared audits | **33/33 PASS** in 34.228 s. |
| Clean full-input discovery with missing cache tiers | **285 tests, OK; 67 explicit `INPUT_MISSING` skips** in 141.775 s. A fixture-isolation error was corrected to use the test's temporary primary manifest and the complete command was rerun successfully. |
| Root MVP | **15/15 PASS**. |
| JavaScript | **14/14 unit tests PASS; 136/136 syntax checks PASS; 105/105 HTTP requests PASS**. |
| Real Chromium | **53/53 assertions PASS**, Chromium 149.0.7827.55, zero console errors and zero failed resources. |
| JPEG audits | **4/4 Chromium read-back PASS and 4/4 independent PIL decode/hash/nonuniformity PASS**. |
| Offline deterministic rebuild | **PASS**, 2026-12-01T18:28:15+00:00–2026-12-01T19:38:03+00:00, exit 0; WorldCover processing 97.7 s, world rebuild 3,869.9 s. Audit SHA-256 `f9a2773ff63f9717a57dab38b85f694b31a1b7b778cf09cbeb0ebeed6caa37e7`. |

The focused commands included `python3 -m pipeline build world --force`, `python3 -m pipeline build`, `python3 -m pipeline check`, `PYTHONPATH=.:tests python3 -m unittest -v tests/test_phase5u.py`, the historical `-k OutputTest` selection, clean-cache `python3 -m unittest discover -s tests -v`, `npm run test:js`, `npm run check:js`, `npm run test:http`, and `npm run test:browser`. No Phase 5T browser suite, Phase 6A–6C suite, old media render or unrelated long suite was run.

The browser stage really searched and selected Beijing in Chinese and English, exercised Haidian's county-to-Beijing path, opened Land Advisor, activated the tree lens, expanded the desktop legend, checked the source tooltip, and opened desktop/mobile City View. Nanjing and Ningbo interactions and exact values were also retained. Final-frame capture waits for the camera and four stable canvas reads before two screenshots. All four final pairs were byte-identical (zero changed channels); JPEGs were written only after every assertion passed.

| JPEG under `full/out/progress/` | Dimensions | Bytes | SHA-256 |
|---|---:|---:|---|
| `phase5u-beijing-desktop.jpg` | 1440×900 | 366,936 | `b47c106bddb15de47afea7d37b8f94c13d346ccf9f575b285a95d878d379f470` |
| `phase5u-beijing-cityview.jpg` | 1440×900 | 354,003 | `dcd30d3324cef2a19de3189664e39bff915eb2915066bd8de17005162ea4a07c` |
| `phase5u-mobile-landcover.jpg` | 390×844 | 124,238 | `c606b85f6aa1bbdd99baed3e626b3df3a424efc0a695207b1341a0bc195cc5a8` |
| `phase5u-mobile-beijing.jpg` | 390×844 | 104,121 | `817d9c64693f7098377bf9502bdf0699fd2d061435cb7c3629f6817d0a141ddd` |

All four use Playwright `type: "jpeg", quality: 90`. `phase5u-jpeg-validation.json` verifies the saved hashes, decoded dimensions, nonuniform pixels and final-frame evidence; `phase5u-pil-jpeg-audit.json` independently reads the same files with PIL. These output files, logs and TIFFs are not committed.

The second complete build ran through `python3 tests/phase5u_offline_audit.py`, which invokes `python3 -m pipeline all --offline`. It returned **16 PASS / 0 WARN / 0 FAIL** and `pass=true`. All **40/40 deterministic JSON outputs** — 17 web and 23 interim — were byte-identical before/after. The immutable-input comparisons were also identical with no additions, changes or missing files: all cache **504/504**, WorldCover primary **58/58**, extension **7/7**, reviewed **108/108**, reference **192/192**, root raw **4/4**, root document **1/1** and trailer **1/1**. The independent final `python3 -m pipeline check` again returned **16 PASS / 0 WARN / 0 FAIL**, and the JPEG audit was rerun read-only after the offline build.

Independent scheduler closeout reran the production contracts (16 PASS / 0 FAIL), focused Phase 5U tests (9/9), the shared 15-stage fixture audit, JavaScript units (14/14), syntax (136/136), HTTP (105/105), root MVP (15/15) and JPEG read-back (4/4). It also visually inspected all four final JPEGs and found no blank/stale frame, garbling or essential clipping. Review caught and corrected one historical Phase 5S assertion that had become a strict-superset check: the extension manifest is now again an exact six-name set (four Yunnan plus two Beijing objects), and that source test passes 1/1. This correction did not change production data.

Remaining non-claims: only the named eighteen provincial units have this scoped land cover; 12,595 cells remain null. This is not national land cover, complete county statistics, rail OD, a public map-compliance claim or a completed game. No push, public deployment, Release, old OCR/media render or subsequent phase occurred. The protected root document edit remains uncommitted and restored release inputs remain ignored.
