# ChinaCiv Phase 4B university-wonders checkpoint report

Date: 2026-11-27
Branch: `full-version`
Baseline: Phase 4A commit `00eb93f`.
Scope: verified Double First-Class university designations and their full frontend integration. This checkpoint does **not** claim completion of rail freight OD, coastal ports, public defence/census aggregate extensions, full USACIV parity, or a completed game.

## Implemented

### Frozen official sources and independent transcription audit

Added three manifest-backed source modules and retained the original response bytes:

- `moe_2026`: official ordinary and adult higher-education XLS files dated 2026-06-17. Exact SHA-256 values are `29c40f083b639888e429cf40b68f9a75782d1ce81131c99aabca65b65b36eaea` (regular) and `34765edba0ceda935ca7d4455bc2eb105b94eee8d8d4d7c9150fba327cf11bbf` (adult). Fetch code now uses the actual attachment URLs rather than nonexistent local filenames at a directory URL.
- `double_first_class_2022`: official 2022 PDF, SHA-256 `305f73ed08c091984a75e3c29289c166fbaf6778b87fb9802afa176104c1f7ac`.
- `datav_cities`: 31 frozen province-child DataV responses used for schematic settlement centres. Their preserved manifests have no recorded retrieval timestamps, so `retrieved` remains honestly null; URLs, sizes and hashes are verified. Municipality centres use the already existing baseline `datav_provinces` response and cite that source directly.

`PYTHONPATH=.ocr-tools python3 tests/review_phase4b_sources.py` independently compared the reviewed transcriptions back to the frozen originals:

- all **2,952 regular-institution rows** and every reviewed field match the ordinary-institution XLS;
- all **244 adult-institution rows** and every reviewed field match the adult-institution XLS;
- all **147 ordered designation names**, raw discipline strings and self-defined flags match the official PDF;
- every frozen MOE/PDF byte matches its recorded size and SHA-256.

The production source checks also enforce 2,952/244 inventory counts, 1,412 undergraduate and 1,540 junior-college rows, unique regular names/codes, 147 unique designations, and exactly two self-defined institutions. A capitalization bug in the initial Boolean transcription handling was fixed; Peking University and Tsinghua University now correctly retain `self_defined: true` and empty discipline arrays.

### Designation-based university wonders

`wonders.json` is now a populated version-2 `partial_phase_4b` contract:

- **143 mapped universities + 4 explicitly unmapped designations = 147** official entries.
- The four unmapped names are 上海体育学院, 国防科技大学, 海军军医大学 and 空军军医大学. Shanghai's 2022 designation name differs from the MOE 2026 name 上海体育大学; the other three are military institutions absent from the ordinary-institution list. None is forcibly matched.
- Every mapped ID, name, MOE institution code, location, province section, discipline list and self-defined flag rederives from the official sources.
- `rank` is null everywhere. `list_order` preserves official school-code order and is not a ranking. R&D, R1 and enrollment remain null per institution and nationally; campus coordinates and those unsupported metrics are explicit unavailable fields.
- Every marker is a **schematic DataV city/municipality centre, not a campus coordinate**. Centre/adcode, projected point, grid cell and province are rederived in tests and by the contract checker. Hebei Industrial University correctly preserves MOE province section 河北省, location 天津市 and mapped province `120000` as the sole cross-province case.
- The legacy optional builder no longer overwrites the populated wonders output. Source expectations and generated national metadata now describe Phase 4B and 17 total sources.

### Frontend and interactions

- Culture now provides all 143 searchable records, official location/discipline context, all four unmapped names, and actual schematic-point map links.
- University glyphs no longer claim a research-spending rank or award top-three stars from list order. Tooltips and click panels explicitly state the designation, non-ranking order, unavailable metrics and non-campus point accuracy.
- The Almanac and map-layer titles document 17 sources and the Phase 4B limitations.
- A real browser regression was found and fixed: 143 wonder glyphs could obscure the existing PVG airport glyph. Schematic wonders now render immediately below precise airports/forts but above city tiles. The full airport assertions remain enabled, and a new z-order assertion guards the fix.

## Verification evidence

Commands ran from `full/` unless noted. These are final observed results after the gateway restart, not planned checks.

| Command / check | Final observed result |
|---|---|
| `python3 -m pipeline all --offline` | PASS, exit 0; all 17 sources processed from frozen inputs and all builders completed. |
| `python3 -m pipeline check` | **13 PASS / 0 WARN / 0 FAIL**; remaining unimplemented layers are honest NOTEs. |
| `python3 -m unittest discover -s tests -v` | **78/78 PASS** in **119.882 s**. |
| Deterministic integration within that suite | Two independent offline builds produced identical SHA-256 hashes for **33 JSON outputs**; root raw and every cache file were unchanged. |
| Root MVP `python3 -m unittest discover -s tests -v` | **15/15 PASS** in **4.313 s**. |
| `node --test tests/js_core.test.mjs` | **5/5 PASS**. |
| JavaScript syntax loop | **82/82 modules PASS**. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0. |
| `python3 tests/http_smoke.py` | **102/102 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node tests/browser_smoke.mjs` | **129/129 assertions PASS** in real Chromium **149.0.7827.55**; zero console/page errors and zero failed resource responses. |
| `PYTHONPATH=.ocr-tools python3 tests/review_phase4b_sources.py` | PASS for every XLS row, every PDF designation/discipline/flag and all source hashes. |

The strengthened checker rederives official identity/designation fields, DataV centres, projected coordinates/cells, source IDs, list-order/null semantics and unavailable fields. `test_check.py` proves that injecting a rank, R&D value, wrong self-defined flag, fake centre or campus-precision label fails validation. The six Phase 4B unit tests cover frozen hashes/inventories, all 147 designations, every institution/discipline, every schematic point, source provenance and null/unavailable semantics.

Real Chromium coverage includes the retained Phase 1–4A behavior plus:

- 17 bibliography entries and source hashes;
- 143/4 reconciliation, no research/enrollment ranks, and non-campus caveats;
- 143 Culture rows, exact 北京大学 search, self-defined-discipline text and actual map linking;
- university glyph hit-testing, corrected tooltip and exact click panel;
- preserved PVG airport interaction and explicit wonder/airport z-order;
- desktop/mobile rendering, other advisors, City View, resources, physical events, sharing, art and trailer modules.

Machine-readable results are in `docs/browser-report.json`. Repository evidence screenshots include `docs/screenshots/phase4b-universities.png` and `phase4b-wonder-map.png`.

## Delivery JPEGs

Three real app captures were written with JPEG quality 90, without sending them externally:

- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase4b-universities-desktop.jpg` — 1440×900, 306,653 bytes; Culture advisor filtered to 北京大学 with its schematic map highlight.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase4b-wonder-map-desktop.jpg` — 1440×900, 310,483 bytes; desktop map after university glyph hit/click verification.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase4b-universities-mobile.jpg` — 390×844, 83,646 bytes; real mobile Culture search isolating 北京大学, with no browser errors.

## Failures found and fixed

1. **Stale test contracts:** updated 14→17 sources, empty-wonders→populated semantics and 30→33 deterministic outputs; retained and expanded checksum, null, mapping and tamper assertions rather than deleting them.
2. **Official-source reproducibility:** corrected MOE attachment URLs and independently compared every reviewed XLS/PDF row to the frozen source.
3. **Boolean parsing:** accepted the reviewed `True` capitalization while enforcing exactly the two official self-defined entries.
4. **Ranking semantics:** removed generated numeric ranks/top-three visual treatment and separated official `list_order` from rank.
5. **Provenance:** distinguished municipality centre use of baseline `datav_provinces` from other `datav_cities` points.
6. **Browser z-order:** preserved precise airport hit-testing by placing schematic wonders below airports/forts; all previous airport assertions still run.
7. **Test diagnostics:** corrected a bibliography text assertion and a new test's layer ID lookup after Chromium identified those exact test errors. The final 129-assertion run is green.

## Remaining gaps and blockers

- NBS 16-16 rail-only province freight OD has not been ingested. `trade.json` remains an honest empty contract; no observed routes, arcs, tonnages or OD pairs are claimed.
- NBS 16-25 named coastal-port throughput and reviewed port locations have not been ingested. `infrastructure.json` retains `ports: []` and `ports_status: "unavailable_not_zero"`.
- Lawful public national defence/census aggregate context remains unimplemented. `military.json` remains empty; no bases, ranges, geolocation or inferred personnel were added.
- Counties, shale polygons and operating-mine production remain unavailable; ESA WorldCover remains uningested. Existing WRI/MRDS/Natural Earth/USGS limitations from earlier phases remain unchanged.
- DataV is demonstration geometry/centre data, not approved standard-map or campus-survey evidence. Public production deployment still requires approved standard-map data and applicable Chinese map review/compliance.
- No push or deployment occurred. `reference/` and root `data/raw/` were not modified.
