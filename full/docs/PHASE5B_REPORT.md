# ChinaCiv Phase 5B scoped ESA WorldCover report

Date: 2026-11-27
Branch: `full-version`
Baseline: Phase 5A commit `ad853ec`.
Scope: a verified Jiangsu/Zhejiang ESA WorldCover 2021 vertical slice, including independent Nanjing/Ningbo source-pixel and UI acceptance. This is **not national land cover, nationwide county geometry, rail freight OD, or a completed game**.

## Implemented

### Official source, exact scope and cache budget

Added `worldcover_2021` with official ESA WorldCover 10 m 2021 v200 GeoTIFFs and three frozen S3 index snapshots. Tile selection uses exact province-polygon/rectangle intersection rather than a bbox-only shortcut.

- Exactly **7 tiles**, selected tile bytes **609,523,802**.
- Total cache including index XML files **610,218,951 bytes**, below the **4 GiB** hard budget.
- Every tile/index has request/final URL, retrieval UTC, byte count and SHA-256 in `data/cache/worldcover_2021/manifest.json`.
- Attribution: **© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium**, **CC BY 4.0**, DOI `10.5281/zenodo.7254221`.
- Raw GeoTIFFs remain in the local verified cache and are ignored by git because several exceed GitHub's 100 MB/file limit. The official manifest, source hashes and derived outputs are committed. A fresh checkout fetches them on the first online build; subsequent offline builds are deterministic.

The production source catalogue now has **22 sources**.

### Real raster sampling and land-cover contract

The production rule samples source pixel centres whose global raster row and column indices are divisible by 25, nominally **250 m** spacing. Equal sample-count shares are explicitly an **approximate area proxy**, not geodesic polygon area or an exhaustive 10 m census.

Actual output:

- **4,588,441** matched and valid samples; **0** no-data samples in the selected province scope.
- **192 covered cells**: 162 original-mask land cells and 30 water cells.
- Province-owned coverage: 62 Jiangsu cells and 66 Zhejiang cells; some additional covered cells are water/unowned.
- **14,448** other grid cells remain null, never measured zero.
- Every cell preserves class counts/shares, dominant class, renderer cover and `pct`; counts sum to valid samples and shares recompute from counts.
- Source class `0` is no-data and excluded from denominators. Class `80` remains source permanent water and does not replace ETOPO depth or Natural Earth lake semantics.
- `pct.pasture` is null because WorldCover has no separate pasture class. Tree symbols are generic mixed canopy, not an invented forest subtype.

`world.cover`, numeric `world.pct`, `world.land_cover`, `physical.land_cover_status`, the new `land_cover.json`, and the twentieth lens `landcover_tree_share` reconcile exactly. The lens equals `world.pct.forest` inside coverage and is null elsewhere.

### Frontend and required cities

- Land advisor exposes the exact seven-tile/192-cell/4,588,441-sample scope, all 11 emitted class rows and the actual tree-share lens link.
- Covered cells receive real lens colours; uncovered cells retain null presentation.
- City View has a source-backed land-cover tab with exact cell/sample counts, CC BY 4.0 attribution and the warning that a hex statistic is not an administrative-city statistic.
- Nanjing cell 8635 has **35,721** valid samples and tree share **0.36692702**; Ningbo cell 9373 has **34,859** valid samples and tree share **0.56349865**. Both are independently recomputed from source pixels in tests.
- Terrain symbols follow the sourced class shares and coverage; no decorative national land cover is inferred.
- All Phase 1–5A functionality, admin geometry, required-city guards, national defence, ports, universities and empty rail-OD semantics remain enabled.

## Verification evidence

Commands ran from `full/` unless noted. Results below are actual observed results, not proposed checks.

| Check | Actual result |
|---|---|
| `python3 -m pipeline all --offline` | PASS; **22 sources** processed from frozen inputs. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**. |
| Focused final lens-inventory regression | PASS after explicitly including the seven baseline lenses, 12 Phase 4A official lenses and `landcover_tree_share`. |
| `python3 -m unittest discover -s tests -v` | **108/108 PASS** in **677.266 s**. |
| Root MVP `python3 -m unittest discover -s tests -v` | **15/15 PASS** in **3.767 s**. |
| Deterministic integration | Two independent offline builds produced identical SHA-256 for **40 JSON outputs**; root raw inputs and every cache file remained unchanged. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **83/83 modules PASS**. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, including `land_cover.json`. |
| `node tests/browser_smoke.mjs` | **178/178 assertions PASS** in Chromium **149.0.7827.55**, with zero console/page errors and zero failed resources. |
| `python3 -m pipeline package` | PASS; `chinaciv.zip` **3.5 MB**, source archive **312 files / 2.4 MB**. |

Seven Phase 5B raster/source tests cover exact polygon-tile selection, frozen hashes/inventory/budget, COG layout and licence, no-data-versus-zero semantics, exact class shares and null coverage, independent Nanjing/Ningbo source-pixel recomputation, and preservation of earlier guards. Two tamper tests prove that altered class counts and fake uncovered zero/class values fail validation. The Phase 4A inventory test retains the complete explicitly named 20-lens contract rather than a lower bound.

Real Chromium coverage includes the Land advisor, actual lens colours/nulls, Nanjing/Ningbo City View land-cover tabs and sample values, desktop/mobile search and no-overflow checks, all 160 previous Phase 5A assertions, the art gallery and trailer preview/soundtrack.

## Failure found and fixed during final acceptance

The previous full 108-test run failed only `test_official_lenses_recompute_from_states_and_keep_water_null`: the new inventory assertion removed `landcover_tree_share` from the actual set but forgot to add the seven pre-existing baseline lenses to the expected set. The production build and all 178 Chromium assertions were already green. The assertion was corrected to compare against the complete explicit 20-ID contract; its focused rerun passes before the final full suite. This was a test-contract bug, not a production-data change.

The delivery review also found that several raw GeoTIFFs exceed GitHub's 100 MB/file limit. They are now excluded from git while their official manifests, hashes, derived cell data and online-first-fetch path are retained, so the source package stays small and a later push is not blocked by oversized rasters.

## Delivery JPEGs

Four current real-app captures were generated with JPEG quality 90, without external delivery by the implementation session:

- `outputs/chinaciv/progress/phase5b-landcover-desktop.jpg` — 1440×900; Land advisor with exact scope/class evidence and the real tree-share lens.
- `outputs/chinaciv/progress/phase5b-nanjing-landcover.jpg` — 1440×900; Nanjing City View land-cover tab with 35,721 samples and exact tree share.
- `outputs/chinaciv/progress/phase5b-ningbo-landcover.jpg` — 1440×900; Ningbo City View land-cover tab with 34,859 samples and exact tree share.
- `outputs/chinaciv/progress/phase5b-mobile-ningbo.jpg` — 390×844; mobile Ningbo land-cover view with no horizontal page overflow.

The delivery manifest is `outputs/chinaciv/progress/phase5b-delivery.json`.

## Remaining gaps

- No land cover is claimed outside the verified Jiangsu/Zhejiang scope. The roughly 10.42 GiB/175-tile national candidate set was not downloaded.
- No nationwide 2,842-county geometry or county socioeconomic release is claimed. Phase 5A remains a documented 11-prefecture/22-county subset.
- NBS 16-16 rail OD remains empty; the failed OCR approach was not repeated and no matrix/route was inferred.
- DataV remains demonstration geometry, not approved standard-map evidence. Public deployment still needs approved standard-map data and applicable Chinese map review/compliance.
- A complete 900-frame H.264/AAC trailer release encode remains a separate release-gate task.
- No push or deployment occurred. `reference/` and root `data/raw/` were not modified. The unrelated pre-existing root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted.
