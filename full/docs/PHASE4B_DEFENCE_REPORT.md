# ChinaCiv Phase 4B national public defence/census context report

Date: 2026-11-27
Branch: `full-version`
Baseline: university-wonders checkpoint `85a9183`.
Scope: lawful national public defence expenditure, approximate veteran context, and national 2020 census active-duty age/education aggregates. This module does **not** provide bases, ranges, duty-station geolocation, provincial/city personnel, current force strength, or rail/port data.

## Sources and verification

### MOF 2025 final national expenditure

Added `mof_defence_2025`, a frozen 2,358,350-byte MOF HTML response with manifest and SHA-256 `90c39a19a14d533b27c1104531f246749cac67853f4a22eef147e789965dacec`.

The parser requires the exact title **2025年全国一般公共预算支出决算表**, English title, unit 亿元, budget/final headers and exactly one defence row:

- budget: **18,121.19 亿元**;
- final: **18,106.23 亿元** = **1,810,623 million CNY**;
- final/budget: **99.9%**;
- final/previous-year final: **107.1%**;
- publication: **2026-09-16**, final-accounts status.

This is national general-public-budget expenditure. It is not added to a central-government table and is not allocated to provinces.

### MVA approximate national veteran stock

Added `mva_veterans_2024`, a frozen official 2024-08-14 article with SHA-256 `1de56668816e4b92b4339524648219d9d9c6ade80e8da88e5ddd76757d7293f4`. The parser requires the publication date and repeated `3900万退役军人` wording.

Output is national `people: 39000000`, `approximate: true`, with methodology and registry coverage null. It is not described as an exact register/census total and is not distributed to provinces/cities/counties.

### NBS 2020 national active-duty appendix

Added official `fu0101` age and `fu0103` education JPGs to the existing census source and retained their hashes/manifests. Source JPGs remain local-only under the existing ignore policy; reviewed CSVs and two-pass OCR evidence are committed.

- `fu0101`: **135 accepted cells** covering the total plus 44 age rows and total/male/female columns. Every numeric token matches across original/enhanced OCR. Controls are total **2,000,000**, male **1,923,562**, female **76,438**. Every age row's sex components sum to its total, and all 44 age rows sum exactly to each published control.
- `fu0103`: **8 accepted cells** covering the total plus seven education categories. Every token matches across both passes, and the categories sum exactly to **2,000,000**.
- `tests/review_defence_census.py` writes the reviewed CSV/provenance only after those checks. The build and checker use explicit published row-order lists because deterministic JSON serialization alphabetically sorts entity keys.

The census output is national-only at `2020-11-01 00:00`, unit people. It is not current personnel or a regional/duty-station dataset. Ethnic composition is not shipped; `active_duty_ethnicity` remains null.

## Output and UI

`military.json` is now version 2, `partial_phase_4b`, with three source IDs and national MOF/MVA/census objects. The legacy optional builder no longer writes military data.

The following remain empty or null:

- `components`, `installations`, `ranges`;
- `states`, `cities`;
- installations/ranges availability, province/city personnel, provincial defence contracts, county veterans, and active-duty ethnicity.

Empty arrays do not mean zero. No base/range/duty-station coordinates, regional personnel, contracts or inferred distributions were added.

The Military advisor shows the exact MOF budget/final row, approximate veteran stock, national census controls, seven education rows with derived display shares, and an expandable 44-row published age table. The Almanac documents 19 sources and the national-only limitations.

## Final observed verification

Commands ran from `full/` after the university checkpoint.

| Check | Actual result |
|---|---|
| `python3 -m pipeline all --offline` | PASS, exit 0; 19 sources processed. |
| `python3 -m pipeline check` | **14 PASS / 0 WARN / 0 FAIL**. |
| `python3 -m unittest discover -s tests -v` | **84/84 PASS** in **121.268 s**. |
| Deterministic integration | Two independent offline builds produce identical SHA-256 for **35 JSON outputs**; raw inputs and every cache file unchanged. |
| `node --test tests/js_core.test.mjs` | **5/5 PASS**. |
| JavaScript syntax | **82/82 modules PASS**. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0. |
| `python3 tests/http_smoke.py` | **102/102 requests PASS**. |
| `node tests/browser_smoke.mjs` | **135/135 assertions PASS** in Chromium **149.0.7827.55**, with zero console/page errors and failed resources. |

Five new defence tests verify frozen hashes, exact MOF scope/row, MVA approximate semantics, every double-OCR census cell and arithmetic control, output vintages/order, and the absence of bases/ranges/regional personnel. A new tamper test proves that altering the MOF final value, adding an invented installation or replacing an unavailable regional field with zero fails validation.

Real Chromium checks cover the JSON scope/empty maps, exact 18,106.23 final expenditure, approximate 39,000,000 veterans, 2020-11-01 census standard time and 2,000,000 total, the 24,987 doctorate row and 1.25% display share, and explicit no-regional-inference text. All 129 university-checkpoint assertions remain enabled.

## Delivery JPEGs

Three real app images were written with JPEG quality 90 and were not sent externally:

- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase4b-defence-national-desktop.jpg` — 1440×900, 301,286 bytes; national MOF/MVA/census advisor.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase4b-defence-census-age-desktop.jpg` — 1440×900, 314,515 bytes; expanded published active-duty age table.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase4b-defence-national-mobile.jpg` — 390×844, 76,310 bytes; national-only mobile advisor.

## Remaining gaps

- NBS 16-16 rail-only province freight OD remains uningested. Temporary OCR showed ambiguous cells; no partial matrix or observed route was shipped. `trade.json` remains empty and no arcs are claimed.
- NBS 16-25 coastal-port throughput remains uningested. `infrastructure.json` retains `ports: []` and `ports_status: "unavailable_not_zero"`.
- No military geolocation, current force estimate, provincial/city personnel, county veterans or defence-vendor distribution was added.
- Counties, shale polygons, operating-mine production and ESA WorldCover remain unavailable as documented in prior reports.
- No push or deployment occurred. `reference/` and root `data/raw/` were not modified.
