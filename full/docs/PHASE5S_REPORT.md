# ChinaCiv Phase 5S additive Yunnan ESA WorldCover and two-tier cache report

Date: 2026-11-30

Branch: `full-version`

Verified starting HEAD: `3d311fed90c4640f975583ced4899e4b92b78d54`

Scope: add **Yunnan (530000)** to the preserved Phase 5B/5F–5R aggregates and make its four new official rasters reproducible through an external cache tier. This is not national land cover, nationwide county statistics, rail OD, a completed game, a trailer rerender, a public deployment or the start of Phase 5T/Phase 6A.

## Baseline and preserved inputs

The Phase 5S implementation and production JSON were already present when this closeout began. No existing modification was reset or discarded. The unrelated root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted with SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`. Root `data/raw/`, `reference/`, NBS source JPGs, ESA GeoTIFFs, output JPEGs/logs and the completed trailer were not added to the commit.

The earlier 4 GiB obstacle was a **historical preflight result**, not the current state: adding 334,084,786 bytes to the primary WorldCover directory would have exceeded that directory's unchanged 4 GiB budget. Phase 5S resolves it without cropping Yunnan, deleting/replacing old rasters or weakening hash checks. The primary tier remains immutable; a separately budgeted extension tier stores only the four new Yunnan COGs and their manifest.

## Full Yunnan geometry and official source inventory

Yunnan's complete DataV source geometry is retained: **1 polygon, 1 ring and 1,053 vertices**. Exact polygon/rectangle intersection selects **12 theoretical tiles**, all published in the frozen 2,651-tile official S3 inventory. There are no unpublished Yunnan tiles and no geometry-driven no-data polygons. Eight tiles are reused from the primary cache; four are newly acquired in the extension cache.

The product remains ESA WorldCover 2021 v200, 10 m nominal source pixels, EPSG:4326/WGS84, algorithm V2.0.0, CC BY 4.0 and DOI `https://doi.org/10.5281/zenodo.7254221`. Each new object passed the retained 36000×36000, 1024 px block, uint8/single-band DEFLATE, no-data 0 and embedded attribution/licence checks. Acquisition ran 2026-11-29T23:11:21+00:00–2026-11-29T23:15:24+00:00; source processing took 165.224 s and exited successfully.

| New extension-tier file | Bytes | SHA-256 |
|---|---:|---|
| `ESA_WorldCover_10m_2021_v200_N21E096_Map.tif` | 93,309,494 | `69d5fd5c2bd634cfa9acd1a5d983e719a4c223abc619f600d039ae0e34bec5e5` |
| `ESA_WorldCover_10m_2021_v200_N21E099_Map.tif` | 85,470,786 | `95305f00d04af0fc3f4a5caa278a843b836505bdd3f6a192859c218856f8bef4` |
| `ESA_WorldCover_10m_2021_v200_N21E102_Map.tif` | 106,663,209 | `93d716d61771eb16fb459e44caebaebd4e0af487b050d8484dc6ec60a0e9a43d` |
| `ESA_WorldCover_10m_2021_v200_N24E096_Map.tif` | 48,641,297 | `b2cbb0b92d308852cd34208208933b53f2982463d9faf72eec8895e4eb3a0876` |
| **Total** | **334,084,786** | four independent official objects |

Every request/final URL is `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/<filename>`; actual UTC retrieval, bytes and hashes are recorded in the extension manifest. Raw TIFFs remain local-only and are not committed.

## Two-tier cache and relocatable rebuild

| Tier | Logical location | Contents | Selected TIFF bytes | Actual bytes | Budget |
|---|---|---|---:|---:|---:|
| Primary | repository `full/data/cache/worldcover_2021` | 54 TIFFs + 3 index XMLs + manifest = 58 files | 4,184,751,903 | 4,185,470,937 | 4 GiB, unchanged |
| Extension | `CHINACIV_WORLDCOVER_EXTENSION`; default repository sibling `../chinaciv-external-cache/worldcover_2021` | 4 TIFFs + manifest = 5 files | 334,084,786 | 334,086,821 | 1 GiB |
| Combined | two independent manifests | 58 selected TIFFs | 4,518,836,689 | 4,519,557,758 | 5 GiB fixed total |

The environment override names the actual `worldcover_2021` directory, not its parent. The primary tier has priority; resolution and verification cover both tiers and their manifests, including relocation, missing files/manifests, unsafe names, duplicate-content conflicts and tampering. Browser JSON contains logical tier/rebuild metadata, not a machine-specific absolute cache path.

For this verified workspace the extension evidence is under `/home/node/.openclaw/workspace/projects/chinaciv-external-cache/worldcover_2021`. A relocated copy needs no absolute-path edit to production JSON:

```bash
cd full
# Optional when the extension is not at the default repository-sibling location:
export CHINACIV_WORLDCOVER_EXTENSION=/absolute/path/to/worldcover_2021

# Online once when the four extension objects are absent; existing primary objects are reused.
python3 -m pipeline process worldcover_2021
# Rebuild and verify entirely from both local tiers thereafter.
python3 -m pipeline all --offline
python3 -m pipeline check
```

No download, long build or full historical suite was rerun during this document/final-check closeout.

## Production coverage and additive reconciliation

The unchanged rule samples source pixel centres at global row/column indices divisible by 25 (nominal 250 m), clips against complete province polygons and assigns samples to existing 25 km hexes. Class shares are approximate area proxies, not legal/administrative area, geodesic polygon area or a full 10 m census. Source 0 remains no-data and is excluded from valid denominators.

| Measure | Yunnan batch | Current combined scope |
|---|---:|---:|
| Valid cells | **308** | **2,025** |
| Valid samples | **7,899,001** | **63,017,393** |
| Matched samples | **7,899,001** | **63,026,807** |
| No-data samples | **0** | **9,414** |
| No-data-only cells | **0** | **10** |

Sixty-nine Yunnan valid cells overlap the Phase 5R valid-cell set, so net growth is **308 − 69 = 239**. Current covered original-mask land/water cells are **1,876/149**; Yunnan owns 235 covered cells under grid-owner semantics. The other **12,615 of 14,640 cells remain null**. The Phase 5R 1,786-cell baseline hash remains `21f2327855848a80e9628afd4595616b5e8f143d227223ce8232ed0be878d4e0`; the Yunnan batch cell-map SHA-256 is `05c44240d21f94358c051ed209b3a8915c35addc1d178c316050234b25f08655`, and the current total cell-map SHA-256 is `0ecbe8a9e82dfa45cb2b28596034ee7ef1f3b2b1ca8a21ef9e723421e22a8069`.

All fourteen historical batch maps and every current grid position reconcile exactly. `land_cover.json` is version 15/status `partial_phase_5s`, covers exactly seventeen provincial units and 58 tiles, and is 3,025,560 bytes with audited SHA-256 `2f253bd30dbdb436d95ed270a97bd1c3acee09122773199fbad609f1ed662381`. The existing production world build exited 0 in 5,346.5 s; downstream builders exited 0 in 84 s.

Kunming uses the existing Natural Earth anchor **`ne-1159151371`**, reviewed adcode **530100**, cell **11405**, **33,440 valid samples** and tree share **0.62852871**. Explorer coverage includes real 530102→530100→530000 and 532901→532900→530000 paths. Natural Earth points and administrative representative cells remain distinct concepts.

## Protected records and explicit non-claims

- Nanjing `ne-1159151385`/320100 and Ningbo `ne-1159149925`/330200 retain stable IDs, cells, source-derived land-cover values and desktop/mobile City View behavior.
- Sansha remains `cell=null`, `representative_point_source=datav_point_no_cell`, `land_cover=null`, with all 599 source vertices. Sanya and Haikou remain separate protected records.
- Ningbo–Zhoushan port coordinates, x/y, cell and province remain null; the port layer creates no inferred glyph. Trade remains `empty_phase_1` with no routes or zones. Rail freight OD remains unimplemented rather than zero.
- Admin coverage remains 333/333 prefectures, 2,819/2,842 county-level features, 23 explicit gaps and 3,152 total features. Statistical `counties.json` and world county ownership arrays remain empty.
- The completed trailer remains 9,251,746 bytes, SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`; it was not rerendered.
- This is not national land cover: only Shanghai, Jiangsu, Zhejiang, Anhui, Fujian, Guangdong, Guangxi, Hainan, Henan, Hubei, Hunan, Jiangxi, Shandong, Chongqing, Sichuan, Guizhou and Yunnan are covered. County socioeconomic ingestion, rail OD and full game systems remain incomplete.

## Observed verification; exact focused scope

These are retained, independently checked Phase 5S results. The focused counts below are not presented as a rerun of every historical full suite.

| Check | Actual retained result |
|---|---|
| Source + cache-layer tests | **11/11 PASS** in 58.682 s: two Phase 5S full-geometry/COG/source-pixel tests plus nine `test_phase5s_layering` tests. |
| Focused Python | **150/150 PASS** in 775.459 s: `test_phase5a` through `test_phase5r`, eight `test_phase5s` tests, nine `test_phase5s_layering` tests, `test_physical`, `test_required_cities` and `test_ports`. The module counts sum to 150. |
| Real Chromium | **71/71 assertions PASS**, Chromium 149.0.7827.55, zero console errors and zero failed resources; four JPEGs written only after all assertions passed. |
| JavaScript unit / syntax | **6/6 PASS**; **100/100 files PASS**. |
| HTTP / root MVP | **105/105 requests PASS**; root MVP **15/15 PASS** in 5.881 s. |
| Contracts before offline audit | **16 PASS / 0 WARN / 0 FAIL**. |
| Final short closeout command | `python3 -m pipeline check`, saved to `phase5s-contract-final.log`: **16 PASS / 0 WARN / 0 FAIL**. |
| Existing-JPEG read-only validation | **4/4 PASS** for decode, expected dimensions, nonempty/nonblank content, color diversity and SHA-256; images were not rewritten. |

The old unrelated full Python and full browser suites were not rerun for this bounded additive stage. No packaging, push, public deployment, external message/image or next-stage work occurred.

## Two-layer offline audit and immutable-input protection

The independently completed `nova-meadow` offline run used `python3 -m pipeline all --offline`, started **2026-11-30T02:02:46+00:00**, finished **2026-11-30T03:39:30+00:00**, exited **0** and returned 16 PASS / 0 WARN / 0 FAIL. `phase5s-offline-audit.json` has `pass=true`, `json_outputs=40` and SHA-256 **`e363b53411af3b063d88a65283659ed2c223e200c48be1826bceed88b24b6ebb`**. Its log SHA-256 is `64529462374c6bb8cdcdf2e5d241852be28417388ef418939e3af16bff5a661e`.

All **40/40 deterministic JSON outputs** — 17 browser JSON plus 23 interim JSON — were byte-identical before/after. Every protection comparison reports `identical=true`, with no additions, changes or missing files:

- web **17/17**, interim **23/23**, all repository cache **504/504**;
- WorldCover primary **58/58** and extension **5/5**;
- reviewed **108/108**, reference **192/192**, root raw **4/4**;
- preserved root document **1/1** and trailer **1/1**.

Current web JSON and both WorldCover tiers were also checked against the audit's recorded hashes during closeout. The audit does not authorize committing TIFFs, NBS JPGs or output artifacts.

## JPEG evidence

All paths are under `/home/node/.openclaw/workspace/outputs/chinaciv/progress/`. `phase5s-jpeg-validation.json` and `.log` record full decode, dimensions, nonblank/color checks and hashes without changing image bytes.

| JPEG | Dimensions | Bytes | SHA-256 |
|---|---:|---:|---|
| `phase5s-yunnan-desktop.jpg` | 1440×900 | 359,651 | `29a8a68b4822ead155a3bd4a7c400c9ac5621a57d5924d5e0a53e78982866493` |
| `phase5s-yunnan-explorer.jpg` | 1440×900 | 311,527 | `9f5563be1520870d9dca72f03d5875d3c1ef8193560a662df1923bd584ef29d3` |
| `phase5s-kunming-cityview.jpg` | 1440×900 | 301,206 | `549b6d45f0c8d7db5feb5faa6dcaa6c7b74489e9b4a2f51d7ecafb574d93503a` |
| `phase5s-mobile-kunming.jpg` | 390×844 | 95,606 | `192cde3ca75907ae673d7b6fdeb4a0d3e8eccc554ba695e563c6f1b749b460f0` |

`phase5s-delivery.json` and `.sha256` are generated after the single local commit. They record the actual commit/tree, committed report and source files, final-contract and JPEG evidence, all 40 JSON hashes, both cache tiers, the offline audit and `actions.pushed=false`, `externalMessageOrImageSent=false`, `nextPhaseStarted=false`.
