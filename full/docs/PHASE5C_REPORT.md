# ChinaCiv Phase 5C expanded administrative geometry report

Date: 2026-11-27
Branch: `full-version`
Baseline: expanded-geometry commit `eac523d`; trailer tooling commit `5e6a276`; Phase 5B `50bd0f7`; Phase 5A `ad853ec`.
Scope: an incremental, verified Jiangsu/Zhejiang prefecture geometry and Nanjing/Ningbo county-level geometry release, integrated with search, Explorer, real map picking/framing, source details and required-city City View. This is **not nationwide coverage, county socioeconomic ingestion, new land cover, rail OD, a trailer rerender, or a completed game**.

## Implemented scope

The preserved Phase 5A subset remains intact. Phase 5C adds all Jiangsu/Zhejiang prefecture features and all county-level features administratively under Nanjing/Ningbo:

| Frozen response | Exact scope | Features | Polygons/rings | Source vertices | Representative cells |
|---|---|---:|---:|---:|---:|
| `130000_full.json` | Hebei prefectures (Phase 5A) | 11 | 16 | 3,078 | 11 |
| `320000_full.json` | Jiangsu prefectures | 13 | 15 | 4,112 | 13 |
| `330000_full.json` | Zhejiang prefectures | 11 | 165 | 5,114 | 11 |
| `130100_full.json` | Shijiazhuang county-level units (Phase 5A) | 22 | 27 | 5,978 | 22 |
| `320100_full.json` | Nanjing county-level units | 11 | 16 | 2,520 | 11 |
| `330200_full.json` | Ningbo county-level units | 10 | 67 | 3,585 | 10 |
| **Total** | **Six explicit local subsets** | **78** | **306** | **24,387** | **78** |

Prefecture coverage is **35/333** (Hebei 11 + Jiangsu 13 + Zhejiang 11). County-level coverage is **43/2,842** (Shijiazhuang 22 + Nanjing 11 + Ningbo 10). Every source polygon/ring/vertex is retained and projected with the existing China Albers configuration at 0.01 km precision. No geometry simplification or invented statistics are used.

`admin_areas.json` is now version 2 / `partial_phase_5c`, with exact scope inventories, full Chinese parent paths, province/parent IDs and names, source file/hash/type/counts, geometry bounds, and representative/no-cell semantics. All 78 rows have a recomputed representative cell; zero no-cell rows occur in this production scope. The synthetic no-cell contract remains covered. `world.county` remains `-1`, `world.counties` and statistical `counties.json` remain empty, and population/GDP/land area/density/land cover remain null per feature.

## Source selection and audit

The implementation reuses the Phase 5A MCA 2023 official code table and DataV technical-demonstration geometry path. Every one of the 78 features must match MCA adcode, Chinese name, preliminary level and DataV parent exactly. MCA supplies identifiers, not geometry or statistics. DataV is not approved standard-map evidence, official surveying, or a general redistribution licence.

- `320000_full.json`: 97,545 bytes, SHA-256 `6af17f07a3c83bad7d4d552efdd7f59ba8f7574363d1a686f59bc1d0f91733e7`.
- `330000_full.json`: 120,401 bytes, SHA-256 `f87241d47687264861aa619b8dc37ffeb61a2be5d6018a8c01ec0ce0acb5cb38`.
- These two responses are byte-for-byte copies of the already frozen `datav_cities` responses. Their original retrieval time remains honestly `null`; the manifest and browser source catalogue explicitly record `reused_from_cache=datav_cities`, rather than fabricating a new retrieval date.
- `320100_full.json`: 60,834 bytes, retrieved 2026-11-27T14:48:28+00:00, SHA-256 `14871d1526fb14cc967a33aa06df20f157ad7b0759b7d9281be377f2e1adac6d`.
- `330200_full.json`: 85,005 bytes, retrieved 2026-11-27T14:48:28+00:00, SHA-256 `c6358c107be40715aac44a681258d49c8dad9698c9504c7c970a6b96e1cf2169`.
- The Phase 5A hashes remain `c7e8f6d81bf815b309e081b17325f73134bfa6929332e1c135398e82216f70f7` (`130000_full.json`) and `556b51cd1f2b058e6e0b3f62939f68891f6f45c6284e6d3bb5fbf87ca4212e7b` (`130100_full.json`). The MCA HTML remains SHA-256 `4909c8bc2384429a5da76c954c13bc3c7dec4bf2153b4a6dabaf0d1ce332771f`.

The source count remains **22**: Phase 5C expands an existing reviewed source rather than adding an unverified provider. Local frozen cache files and their manifest changes are preserved but intentionally excluded from the commit per the stage instruction. Derived browser data, exact hashes and retrieval evidence are committed.

## Interaction integration

- Dynamic search covers all 78 Chinese names and adcodes, with real parent paths and no hard-coded Hebei-only label.
- Explorer exposes all 35 prefectures and 43 county-level rows, correct province/parent labels, name/path filtering and `无数值字段`; clicking a row selects the same real geometry.
- Geometry selection frames `geometry_bbox`, draws the actual outline, clears competing selection state, and opens level/parent/source/vertex/null-statistic details.
- Direct canvas clicks use real even-odd path containment after site/city/layer priority. The smallest containing county-level geometry wins over its parent prefecture. Chromium verifies a real click at the reviewed 高淳区 representative point selects adcode `320118`, not merely a grid/state record.
- Nanjing and Ningbo administrative details link to the protected Natural Earth city City View. Desktop and mobile paths use the same geometry and city identities.
- The Almanac/source page exposes the expanded scope and byte-reuse audit. No national-coverage claim is made.

## Required Nanjing/Ningbo protection

The Phase 5A build guard is unchanged and still rejects removal, duplication or identity/adcode mismatch:

- Nanjing: fixed city ID `ne-1159151385`, official adcode `320100`, Natural Earth cell 8635; matching prefecture geometry `320100` also has representative cell 8635.
- Ningbo: fixed city ID `ne-1159149925`, official adcode `330200`, Natural Earth cell 9373; matching prefecture geometry `330200` also has representative cell 9373.
- Chinese and English search, actual map framing, City View official indicators and correct province census context are re-accepted on desktop and mobile.
- Ningbo-Zhoushan remains a separate NBS throughput record at 1,377,090,000 metric tonnes. Its coordinates, x/y, cell and province remain null; the Ningbo city point is not used as a port location and no port glyph is created.
- The separate 60-city integration build retains both mandatory IDs and official adcodes.

## Observed verification

Commands run from `full/` unless noted. This table is updated only from actual command results. The CSS/browser-only follow-up reran the fast data contract, JavaScript, HTTP, Chromium, packaging and JPEG checks. Long Python/integration results are explicitly identified as the preserved `eac523d` baseline rather than presented as fresh runs; no Python or data file changed in this follow-up.

| Check | Actual result |
|---|---|
| `python3 -m pipeline all --offline` | Baseline `eac523d`: PASS, exit 0; **22 sources**; 78 features / 24,387 vertices; final **16 PASS / 0 WARN / 0 FAIL**. Not rerun for this CSS-only fix. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**. |
| `python3 -m unittest discover -s tests -v` | Baseline `eac523d`: **113/113 PASS** in **695.626 s**. Not rerun for this CSS-only fix. |
| Root MVP `python3 -m unittest discover -s tests -v` | Baseline `eac523d`: **15/15 PASS** in **4.327 s**. Not rerun. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **83/83 modules PASS**. |
| `node web/dev/trailer/mp4.test.js` | Baseline `eac523d`: PASS, exit 0; component test only, no trailer render. Not rerun. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**. |
| `node tests/browser_smoke.mjs` | **205/205 assertions PASS** in Chromium **149.0.7827.55**, zero console/page errors and failed resources. Includes ten explicit button contrast/full-viewport/hit-target assertions and the Explorer horizontal-overflow assertion. |
| Delivery JPEG decode | **4/4 PASS** with PIL; quality 90; three 1440×900 desktop and one 390×844 mobile capture. |
| Deterministic integration | Baseline `eac523d`: PASS; two independent offline builds produced identical SHA-256 for **40 JSON outputs**; root raw inputs and every cache file remained unchanged. Not rerun. |
| Required-city 60-city integration | Baseline `eac523d`: PASS; the independent offline **60-city** build retains both mandatory IDs and official adcodes. Not rerun. |
| Protected-file audit | Current follow-up: all six preserved root/cache modifications are byte-identical to their pre-fix hashes. Baseline `eac523d`: **197/197 protected files byte-identical**, covering root `data/raw/`, `reference/`, and the unrelated root document. |
| `python3 -m pipeline package` | PASS; `chinaciv.zip` **3.7 MB**, source archive **318 files / 2.5 MB**. |

### Administrative-detail visual contrast failure found and corrected in `eac523d`

Independent visual review found that the administrative detail's native buttons inherited light text on the browser's light default background. A targeted panel style now gives both `data-sources` and `data-admin-city-view` buttons a solid `#17354a` background, `#fff3cf` text, visible border, and high-contrast hover/focus states. Six real Chromium assertions (Nanjing desktop, Ningbo desktop and Nanjing mobile, two buttons each) require full viewport bounds, centre hit testing and WCAG AA contrast. Measured ratios span **8.536–11.537:1** (including the Ningbo City View hover state) and all pass. An intermediate mobile run also exposed a 0.422 px bottom-alignment overflow from Playwright's nearest scroll; the acceptance helper now explicitly centres each button before measuring and capture, without weakening the full-viewport assertion. The baseline run was **200/200**.

### Explorer native-table contrast follow-up

Review of `eac523d` then found the same native-button default in the general China advisor tables, outside `#city-panel`. In real Chromium, Explorer's 海曙 `.adv-main [data-id="330203"]` button had `color=rgb(239,228,198)`, `background=rgb(239,239,239)`, `appearance=auto` and only **1.101:1** contrast both before and after its real geometry-selection click. A new baseline regression assertion failed on the same 正定 pattern before the CSS fix.

The fix is scoped to `.adv-main .adv-body table button[data-id]` and the equivalent `data-wonder-id` record links generated by `china.js`. It therefore covers Explorer administrative rows and the same native province/airport/earthquake/university record-link pattern without restyling metric, lens, tab, chart or non-record controls. The buttons now use `appearance:none`, a solid `#17354a` background, `#fff3cf` text, visible border, 32 px minimum height, safe wrapping, and high-contrast hover/focus states. Real click handlers are unchanged.

Four new Chromium assertions measure 正定 and 海曙 before and after selection, including computed colours, WCAG AA contrast, full viewport bounds and centre hit testing. All four pass at **8.536–11.537:1** with `appearance:none`; Haishu remains fully visible and clickable after adcode `330203` is selected. The page measures `scrollWidth=innerWidth=1440`, so no horizontal page overflow is hidden by the capture. Together with the six preserved detail-button checks, the current run has **10/10** contrast/viewport/hit assertions and **205/205** total assertions. All four current Phase 5C PNGs were captured by this run and all four JPEGs were regenerated from them.

### Failure found and corrected

The first full Python run failed `test_sources_have_real_cache_checksums`: the old test allowed `retrieved=null` only for `datav_cities`, while the newly reused Jiangsu/Zhejiang responses correctly retained the same unknown original timestamp. No geometry/hash failure occurred. That run was stopped after the known failure to avoid an obsolete long run. The source catalogue now emits explicit `reused_from_cache` and byte-reuse provenance, and the test accepts null only with that exact evidence (or for the original `datav_cities` cache). The focused rerun passed **6/6**; the restarted complete suite then passed **113/113**. No timestamp was invented.

Five Phase 5C tests verify all six frozen source inventories/hashes and byte reuse, exact MCA/DataV crosswalks, all scope counts/full parent paths, every projected vertex/bounds/null statistic, all 78 representative cells, required-city anchors and null port location. Existing Phase 5A tests continue to verify the original 33-feature/9,056-vertex subset inside the expanded output; earlier test suites remain enabled.

## Delivery JPEGs and manifest

Current real-app PNG captures were converted without content editing to JPEG quality 90 and decoded again for verification:

- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase5c-nanjing-geometry-desktop.jpg` — Nanjing prefecture/county geometry, search and source details.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase5c-ningbo-county-desktop.jpg` — Ningbo Haishu geometry, adcode search and City View entry.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase5c-explorer-desktop.jpg` — Explorer Haishu filter, parent path, actual geometry selection and readable high-contrast record button.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase5c-mobile-nanjing.jpg` — 390×844 mobile Nanjing geometry/detail view.

The delivery manifest is `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase5c-delivery.json`; it records dimensions, byte counts, SHA-256 values, capture sources and verification counts. Nothing was sent to Feishu by this implementation session.

## Remaining gaps

- No nationwide 333-prefecture or 2,842-county coverage is claimed. Only the six documented local subsets are shipped.
- No county population, GDP, employment, land area/density or administrative land-cover statistics are inferred from geometry. Those fields remain null.
- DataV remains demonstration geometry, not approved standard-map evidence. Public deployment still requires approved standard-map data and applicable Chinese map review/compliance. DataV/Natural Earth/WorldCover CRS alignment caveats remain.
- Phase 5B land cover is unchanged; no new tiles or land-cover scope were added.
- Rail OD remains empty. No failed OCR was repeated, no matrix/route was inferred, and no railway work was performed.
- The delivered 900-frame trailer was not rerendered. No deployment or `git push` occurred.
- The unrelated pre-existing root `docs/DATA_SOURCES_FULL.md`, DataV cache manifest and four untracked frozen JSON responses remain preserved and excluded; their six hashes were checked again before commit. Root `data/raw/` and `reference/` retain the baseline protected-file audit.
