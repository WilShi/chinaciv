# ChinaCiv Phase 5A county/subprovince geometry and required-city report

Date: 2026-11-27
Branch: `full-version`
Baseline: Phase 4B commit `bb15179`.
Scope: a verified county/subprovince geometry and Explorer vertical slice, plus mandatory Nanjing/Ningbo city-selection guards. This is **not** national county coverage, county socioeconomic ingestion, approved standard-map evidence, WorldCover, or rail freight OD.

## Verified scope and sources

Phase 5A ships exactly:

- **11 of 333 prefecture-level features**: every Hebei prefecture from DataV `130000_full.json`.
- **22 of 2,842 county-level features**: every Shijiazhuang county-level feature from DataV `130100_full.json`.
- **33 features, 9,056 source vertices**, with every polygon/ring/vertex retained and projected using the existing China Albers configuration at 0.01 km precision.

New manifest-backed sources:

- `mca_2023_codes`: official fixed MCA HTML, SHA-256 `4909c8bc2384429a5da76c954c13bc3c7dec4bf2153b4a6dabaf0d1ce332771f`. Independent parsing produces exactly 3,209 unique codes and exactly matches the prepared CSV. Preliminary suffix classes are 34 province/333 prefecture/2,842 county; production rows additionally require exact DataV name/level/parent agreement.
- `datav_admin_geometry`: two frozen responses. `130000_full.json` has 11 `city` features and SHA-256 `c7e8f6d81bf815b309e081b17325f73134bfa6929332e1c135398e82216f70f7`; `130100_full.json` has 22 `district` features and SHA-256 `556b51cd1f2b058e6e0b3f62939f68891f6f45c6284e6d3bb5fbf87ca4212e7b`.

DataV is explicitly a technical demonstration, not approved standard-map data, official surveying, or a general redistribution licence. Codes and geometry supply no population, economy, area, density or land-cover observations.

## `admin_areas.json` and map semantics

A separate `admin_areas.json` contract avoids feeding null Chinese data into the existing US county-statistics model:

- `world.county` remains `-1` everywhere and `world.counties` remains empty. Provinces are not relabelled as counties. Statistical `counties.json` remains an explicit empty contract.
- Every area has exact adcode/name/level/parent, source file/hash/type/counts, projected geometry and bounds. `full` clearly identifies Hebei/Shijiazhuang scope.
- Representative cells are marked `representative_cell_not_ownership`; they are not full geometry ownership, complete coverage or area. Current production has **33 representative cells and zero no-cell rows**. The `no_grid_cell_inside` path remains explicit and is covered by a synthetic unit fixture: no representative cell is fabricated, while real geometry remains frameable.
- Population, GDP, land area/density, land cover and national county coverage are null. Nothing is inferred from polygon shape.

The frontend adds:

- dynamic Chinese name/adcode search for all 33 rows;
- real subset outlines and selected-geometry highlighting;
- selection records with level, parent, scope, representative/no-cell semantics, source file and vertex counts;
- geometry-bounds framing instead of point-only navigation;
- Explorer levels for all 11 prefectures and 22 counties, with `无数值字段` rather than invented metrics;
- desktop and mobile selection paths using the same real geometry.

## Required Nanjing/Ningbo guards

`pipeline/build/cities.py` now has a build-time `REQUIRED_CITIES` inventory and validator. Nanjing (`ne-1159151385`, adcode 320100) and Ningbo (`ne-1159149925`, adcode 330200) must each occur exactly once with the required English name, province and official adcode. Removal, duplication or mismatch aborts the build.

An isolated **60-city** integration build proves both survive a changed selection size. Unit tests additionally verify:

- Nanjing coordinates/cell/JS, official GDP 1,850,100 million CNY, 834,347 students, 45,824 doctors, NKG/ZSNJ and 13 Double First-Class institutions.
- Ningbo coordinates/cell/ZJ, official GDP 1,814,800 million CNY, 193,807 students, 39,719 doctors, NGB/ZSNB and 宁波大学.
- Ningbo-Zhoushan throughput 1,377,090,000 tonnes remains a separate NBS port record with null coordinates/cell/province. The city centre is not assigned to the port.

Real Chromium verifies both Chinese and English search, actual map framing/selection, City View official indicators and correct province census context. The selected record is always the Natural Earth city, not a university or airport substitute.

## Final observed verification

| Check | Actual result |
|---|---|
| `python3 -m pipeline all --offline` | PASS, exit 0; **21 sources** processed. |
| `python3 -m pipeline check` | **15 PASS / 0 WARN / 0 FAIL**. |
| `python3 -m unittest discover -s tests -v` | **99/99 PASS** in **195.122 s**. |
| Deterministic integration | Two independent offline builds produce identical SHA-256 for **38 JSON outputs**; root raw and all caches unchanged. |
| Required-city integration | Separate offline **60-city** build retains both required IDs and valid adcodes. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **83/83 modules PASS**. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0. |
| `python3 tests/http_smoke.py` | **104/104 requests PASS**. |
| `node tests/browser_smoke.mjs` | **160/160 assertions PASS** in Chromium **149.0.7827.55**, zero console/page errors and failed resources. |

Six Phase 5A tests verify frozen hashes/inventory, exact MCA/DataV crosswalks, scoped coverage, every projected vertex, representative/no-cell semantics, bounds and null statistics. Three required-city tests verify guards and all city/related anchors. New tamper coverage rejects changed geometry, fake no-cell state and population=0. Existing Phase 1–4B tests and all 138 previous browser assertions remain enabled.

## Delivery JPEGs

All images are current real-app captures at JPEG quality 90; none was sent externally by this session.

Required cities:

- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/required-nanjing-cityview.jpg` — 1440×900, 248,436 bytes; Nanjing City View with reviewed adcode and official indicators.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/required-ningbo-cityview.jpg` — 1440×900, 219,047 bytes; Ningbo City View; the separate Ningbo-Zhoushan port remains unlocated.

Phase 5A:

- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase5a-county-selection-desktop.jpg` — 1440×900, 220,664 bytes; 正定县 search, actual geometry selection and source record.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase5a-explorer-desktop.jpg` — 1440×900, 206,077 bytes; Explorer county row query and geometry-framed selection.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase5a-county-selection-mobile.jpg` — 390×844, 70,819 bytes; mobile 正定县 search and actual outline selection.

## Remaining gaps

- No nationwide 2,842-county geometry or county socioeconomic release is claimed. The shipped scope is only the documented 11+33 feature subset.
- No WorldCover tiles were downloaded or ingested; the approximately 10.42 GiB/175-tile candidate plan remains a separate later module. No national land cover is claimed.
- NBS 16-16 rail OD remains empty. The earlier failed OCR approach was not repeated and no matrix/route was inferred.
- DataV demonstration geometry is not approved standard-map evidence. Public production deployment still needs approved standard-map data and applicable Chinese map review/compliance.
- No push or deployment occurred. `reference/` and root `data/raw/` were not modified. The unrelated pre-existing root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted.
