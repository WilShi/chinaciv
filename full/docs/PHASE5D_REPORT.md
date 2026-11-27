# ChinaCiv Phase 5D nationwide prefecture geometry report

Date: 2026-11-27
Branch: `full-version`
Verified baseline: `8453865d9a4521b781c7b4a90f689de15007fe1b`
Scope: expand the verified 35/333 prefecture subset to **333/333**, while retaining the exact 43/2,842 county-level subset and all Phase 1–5C behavior. This is not a completed game, national county release, land-cover expansion, rail-OD release, trailer rerender, deployment or approved-map claim.

## Actual production coverage

`admin_areas.json` is version 2 / `partial_phase_5d`.

| Measure | Verified result |
|---|---:|
| Mainland province-level responses cached/audited | 31/31 |
| Raw features in those responses | 449 |
| MCA 2023 prefecture target | 333 |
| Exact adcode/name/level/parent/geometry matches emitted | **333/333** |
| Preserved Shijiazhuang/Nanjing/Ningbo county-level subset | **43/2,842** |
| Total production features | **376** |
| Source polygons / rings / vertices | **1,072 / 1,077 / 150,736** |
| Features with representative cells | 375 |
| Explicit no-cell features | 1 — Sansha `460300` |
| Missing target prefectures | **0** |
| Target crosswalk failures | **0** |
| Geometry failures | **0** |
| Excluded DataV `city` records that MCA classifies as county-level | **30** |
| Out-of-scope direct-municipality `district` records audited but not added | 86 |

Every emitted source polygon, ring and vertex is retained and projected with the existing China Albers configuration at 0.01 km precision. No point, invented polygon, simplified substitute or zero-filled statistic replaces administrative geometry. Population, GDP, land area/density and feature-level land cover remain null. `world.county` remains `-1`, `world.counties` and statistical `counties.json` remain empty, and no national county coverage is claimed.

Sansha is an honest grid-sampling edge case, not missing geometry: no 25 km grid centre falls inside its feature, so `cell=null` and `representative_cell_semantics=no_grid_cell_inside`; all **599 source vertices** remain selectable and frameable.

## Province-by-province response audit

| Province response | Raw features | MCA prefecture target | Emitted | Excluded county-level `city` conflicts |
|---|---:|---:|---:|---:|
| `110000_full.json` | 16 | 0 | 0 | 0 |
| `120000_full.json` | 16 | 0 | 0 | 0 |
| `130000_full.json` | 11 | 11 | 11 | 0 |
| `140000_full.json` | 11 | 11 | 11 | 0 |
| `150000_full.json` | 12 | 12 | 12 | 0 |
| `210000_full.json` | 14 | 14 | 14 | 0 |
| `220000_full.json` | 9 | 9 | 9 | 0 |
| `230000_full.json` | 13 | 13 | 13 | 0 |
| `310000_full.json` | 16 | 0 | 0 | 0 |
| `320000_full.json` | 13 | 13 | 13 | 0 |
| `330000_full.json` | 11 | 11 | 11 | 0 |
| `340000_full.json` | 16 | 16 | 16 | 0 |
| `350000_full.json` | 9 | 9 | 9 | 0 |
| `360000_full.json` | 11 | 11 | 11 | 0 |
| `370000_full.json` | 16 | 16 | 16 | 0 |
| `410000_full.json` | 18 | 17 | 17 | 1 |
| `420000_full.json` | 17 | 13 | 13 | 4 |
| `430000_full.json` | 14 | 14 | 14 | 0 |
| `440000_full.json` | 21 | 21 | 21 | 0 |
| `450000_full.json` | 14 | 14 | 14 | 0 |
| `460000_full.json` | 19 | 4 | 4 | 15 |
| `500000_full.json` | 38 | 0 | 0 | 0 |
| `510000_full.json` | 21 | 21 | 21 | 0 |
| `520000_full.json` | 9 | 9 | 9 | 0 |
| `530000_full.json` | 16 | 16 | 16 | 0 |
| `540000_full.json` | 7 | 7 | 7 | 0 |
| `610000_full.json` | 10 | 10 | 10 | 0 |
| `620000_full.json` | 14 | 14 | 14 | 0 |
| `630000_full.json` | 8 | 8 | 8 | 0 |
| `640000_full.json` | 5 | 5 | 5 | 0 |
| `650000_full.json` | 24 | 14 | 14 | 10 |
| **Total** | **449** | **333** | **333** | **30** |

The four direct municipalities legitimately have zero entries in the MCA 333-prefecture target; their 86 county-level districts are not silently promoted into this stage's retained 43-county subset. Hong Kong, Macau and Taiwan have no lower-level entries in the fixed MCA table and are not counted as missing mainland prefecture responses.

### Exact exclusion/conflict list

These 30 records have DataV `level=city` and a province parent, but MCA 2023 classifies their codes as county-level and marks their names with `*`. They are listed in `audit.excluded_county_level_source_conflicts`, excluded from production areas and **not** used to inflate the 333-prefecture count. Their geometry also passed structural validation; exclusion is due to administrative identity/level, not a hidden geometry substitution.

- Henan (1): `419001` 济源市.
- Hubei (4): `429004` 仙桃市, `429005` 潜江市, `429006` 天门市, `429021` 神农架林区.
- Hainan (15): `469001` 五指山市, `469002` 琼海市, `469005` 文昌市, `469006` 万宁市, `469007` 东方市, `469021` 定安县, `469022` 屯昌县, `469023` 澄迈县, `469024` 临高县, `469025` 白沙黎族自治县, `469026` 昌江黎族自治县, `469027` 乐东黎族自治县, `469028` 陵水黎族自治县, `469029` 保亭黎族苗族自治县, `469030` 琼中黎族苗族自治县.
- Xinjiang (10): `659001` 石河子市, `659002` 阿拉尔市, `659003` 图木舒克市, `659004` 五家渠市, `659005` 北屯市, `659006` 铁门关市, `659007` 双河市, `659008` 可克达拉市, `659009` 昆玉市, `659010` 胡杨河市.

No province response is missing. Any future missing target, code/name/level/parent mismatch, duplicate or malformed target geometry aborts the source build instead of emitting a false nationwide claim.

## Cache and provenance preservation

The nationwide province responses reuse the already frozen, real DataV bytes in `datav_cities`; 30 admin-cache province entries explicitly record `reused_from_cache=datav_cities` and `retrieved=null`. The previously retrieved Hebei admin response retains its real timestamp. No new acquisition date was invented.

The six pre-existing admin source inventories remain intact:

- `130000_full.json`: 73,454 bytes, SHA-256 `c7e8f6d81bf815b309e081b17325f73134bfa6929332e1c135398e82216f70f7`.
- `130100_full.json`: 142,974 bytes, SHA-256 `556b51cd1f2b058e6e0b3f62939f68891f6f45c6284e6d3bb5fbf87ca4212e7b`.
- `320000_full.json`: 97,545 bytes, SHA-256 `6af17f07a3c83bad7d4d552efdd7f59ba8f7574363d1a686f59bc1d0f91733e7`.
- `320100_full.json`: 60,834 bytes, SHA-256 `14871d1526fb14cc967a33aa06df20f157ad7b0759b7d9281be377f2e1adac6d`.
- `330000_full.json`: 120,401 bytes, SHA-256 `f87241d47687264861aa619b8dc37ffeb61a2be5d6018a8c01ec0ce0acb5cb38`.
- `330200_full.json`: 85,005 bytes, SHA-256 `c6358c107be40715aac44a681258d49c8dad9698c9504c7c970a6b96e1cf2169`.

The unrelated root `docs/DATA_SOURCES_FULL.md` edit is byte-preserved and deliberately excluded from the Phase 5D commit. All 196 tracked files under root `reference/` and `data/raw/` have zero git diff. The source count remains 22. DataV remains technical-demonstration geometry, not approved standard-map evidence or official surveying.

## UI and interaction implementation

- Dynamic search now covers every emitted Chinese name/adcode and all full parent paths; existing English Natural Earth city search is unchanged.
- Explorer labels are coverage-driven and show `全国地级几何 · 333/333` plus `43/2842` for the county subset. The former generic 200-row cap no longer hides 133 prefectures: all **333** prefecture buttons are actually rendered.
- Map selection/framing, real even-odd path picking, actual outline drawing, details and source hashes use the same 376 records. Existing city/site/layer priority and smallest-containing-county behavior remain intact.
- Chromium additionally accepts nationwide Urumqi `650100` Chinese/adcode geometry, English `Urumqi` city identity and official City View, Xinjiang Explorer filtering/selection, Sansha null-cell geometry, desktop/mobile paths and the complete prior regression set.
- Nanjing remains `ne-1159151385`, official adcode `320100`, cell 8635. Ningbo remains `ne-1159149925`, official adcode `330200`, cell 9373. Both prefecture geometries retain the same cells, and their admin-to-City-View links pass on desktop/mobile.
- Ningbo-Zhoushan remains a separate 1,377,090,000-tonne throughput record with coordinates/x/y/cell/province all null. No Ningbo city point is reused as a port.
- Phase 5B remains exactly seven tiles, 192 covered cells and 4,588,441 valid samples. Rail OD remains empty. The existing 900-frame, 30 fps, 1920×1080 H.264/AAC trailer was not rerendered; its MP4 remains 9,251,746 bytes with SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`.

## Observed verification

All entries below are new Phase 5D runs from the stated working tree, not inherited baseline claims. Commands run from `full/` unless noted.

| Check | Actual result |
|---|---|
| `python3 -m pipeline all --offline` | **PASS**, exit 0; 22 sources; final **16 PASS / 0 WARN / 0 FAIL** (plus two explicit NOTE empty contracts). All **17/17** browser JSON files retained their pre-run SHA-256. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**; nationwide admin and all prior contracts pass. |
| `python3 -m unittest discover -s tests -v` | **120/120 PASS** in **703.298 s**, including seven new Phase 5D tests, all prior tests, deterministic integration and the 60-city required-city build. |
| Phase 5D focused tests | **7/7 PASS** in 1.537 s. |
| Preserved Phase 5A/5C focused tests | **11/11 PASS**. |
| Root MVP `python3 -m unittest discover -s tests -v` | **15/15 PASS** in 3.963 s. |
| Deterministic integration | **PASS**; two independent offline builds produced identical SHA-256 for **40 JSON outputs**; root raw inputs and every cache file were unchanged. |
| Required-city 60-city integration | **PASS**; both protected IDs and official adcodes survive. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **83/83 modules PASS**. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node tests/browser_smoke.mjs` | **219/219 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Includes 10/10 high-contrast/full-viewport/hit-target assertions. |
| `node web/dev/trailer/mp4.test.js` | **PASS**, exit 0; component test only, no trailer render. |
| Delivery JPEG decode/nonblank signal | **7/7 PASS** with PIL, quality 90; five 1440×900 desktop and two 390×844 mobile captures. |
| Protected files | Root document and four retained untracked-at-baseline responses have unchanged SHA-256; 196 tracked `reference/` + root `data/raw/` files have zero diff. |
| `python3 -m pipeline package` | **PASS**; `chinaciv.zip` 5.3 MB, 98 site files; source archive 320 files / 3.2 MB. Exact bytes/SHA-256 are in the delivery manifest. |

## Current delivery JPEGs

These are fresh screenshots captured by the passing Phase 5D Chromium run and converted without content editing to JPEG quality 90. Source PNG paths and SHA-256 values are recorded in `outputs/chinaciv/progress/phase5d-delivery.json`.

- `phase5d-nationwide-desktop.jpg` — nationwide map overview with all 376 real admin paths loaded.
- `phase5d-urumqi-desktop.jpg` — adcode `650100`, Xinjiang/Urumqi full parent path and actual outline.
- `phase5d-sansha-no-cell.jpg` — Sansha full geometry and explicit null representative-cell detail.
- `phase5d-explorer-nationwide.jpg` — all 333 national prefecture rows, with no 200-row truncation.
- `phase5d-explorer-xinjiang.jpg` — 14 Xinjiang prefectures and real Urumqi row selection.
- `phase5d-mobile-urumqi.jpg` — 390×844 mobile nationwide adcode/geometry interaction.
- `phase5d-mobile-nanjing.jpg` — 390×844 protected Nanjing geometry/source/City View controls.

## Remaining gaps and non-claims

- County-level geometry remains **43/2,842**, not nationwide. County population, GDP, jobs, land area/density and feature land cover remain null.
- DataV is not approved standard-map evidence. Public deployment still requires approved standard-map data and applicable Chinese map review/compliance; CRS alignment caveats remain.
- Phase 5B land cover was not expanded or rerun into a new scope. Railway OD remains empty; no independent new verification method was invented.
- The complete game is not finished. The 900-frame trailer was preserved, not rerendered. No public deployment or `git push` occurred.
