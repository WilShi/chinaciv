# ChinaCiv Phase 5E nationwide county geometry report

Date: 2026-11-27
Branch: `full-version`
Baseline: `07448323a0354858f19c415281eb95d456eff35f`
Scope: expand verified county geometry from 43/2,842 to **2,819/2,842**, while exactly preserving all 333 Phase 5D prefectures and the original 43-county subset. This is not complete 2,842-county coverage, county-statistical ingestion, a land-cover expansion, rail-OD work, a trailer rerender, deployment or a completed game.

## Actual production coverage

`admin_areas.json` is version 2 / `partial_phase_5e`.

| Measure | Verified result |
|---|---:|
| Province-level responses | 31 |
| County-parent inventories | 333 |
| Available county-parent responses | 329 |
| Independently audited 404 parents producing no MCA county gap | 4 |
| Available frozen admin files | **360** |
| Raw records across those files | **3,177** |
| Prefectures preserved | **333/333** |
| County-level features emitted | **2,819/2,842** |
| Total output features | **3,152** |
| Source polygons / rings / vertices | **5,362 / 5,372 / 1,111,258** |
| Representative cells | 3,151 |
| Explicit no-cell features | 1 — Sansha `460300`, 599 vertices retained |
| Missing new MCA county codes | **23** |
| Excluded old/non-target source records | **25** |
| Province-administered county crosswalks | **30** |
| Direct-municipality county features | 86 |
| Target/county-crosswalk/geometry failures | **0 / 0 / 0** |

Every emitted polygon, ring and vertex is retained and projected with the existing China Albers configuration at 0.01 km precision. No old adcode is renamed, no point or invented polygon fills a gap, and no zero replaces missing geometry or statistics. Population, GDP, land area/density and feature-level land cover remain null. `world.county` remains `-1`, `world.counties` and statistical `counties.json` remain empty.

The original Phase 5D subset remains exactly **376 features / 150,736 vertices**. The original Phase 5C six-scope subset remains **78 features / 24,387 vertices**, including 43 county features/12,083 vertices. These are subset-preservation controls, not current national totals.

## Acquisition and source audit

The initial cache had 31 province responses and three county-parent responses. A four-worker, retrying, atomic acquisition added **326 real parent responses** with retrieval UTC and SHA-256; the three original parent responses were reused. The manifest now contains 360 hashed files.

Dongguan `441900`, Zhongshan `442000`, Danzhou `460400` and Jiayuguan `620200` returned HTTP 404 for their parent `_full.json` endpoints. Their absence causes no missing MCA county result in the complete crosswalk and is recorded as `expected_empty_no_county_units`; they are not cached as fabricated empty FeatureCollections.

The 23 remaining MCA new codes were then attempted independently as `<adcode>.json`. **All 23 returned HTTP 404**, so the stage stops at 2,819 verified counties and publishes the exact gaps:

- `320613` 崇川区, `320614` 海门区, `340212` 繁昌区, `350404` 三元区, `350405` 沙县区, `350604` 龙海区, `350605` 长泰区.
- `410307` 偃师区, `410308` 孟津区, `421088` 监利市, `431181` 祁阳市, `450181` 横州市.
- `513402` 会理市, `520204` 水城区, `520581` 黔西市, `532302` 禄丰市.
- `540481` 米林市, `540581` 错那市, `610305` 凤翔区, `610981` 旬阳市, `654203` 沙湾市, `659011` 新星市*, `659012` 白杨市*.

The following 25 source records are outside the fixed MCA 2023 target and remain excluded: `232718`, `320602`, `320684`, `340211`, `350403`, `350427`, `350625`, `350681`, `410306`, `410381`, `421023`, `431121`, `450127`, `460301`, `460302`, `513425`, `520221`, `520522`, `532331`, `540422`, `540530`, `610322`, `610928`, `632825`, `654223`. Twenty-three are previous-code forms related to the missing new codes; the other two are 加格达奇区 and 海西蒙古族藏族自治州直辖. No geometry is silently re-identified to make the count reconcile.

## Direct-admin and parent-path semantics

Thirty DataV `city` records are MCA county-level province-administered units (Henan 1, Hubei 4, Hainan 15, Xinjiang 10). They now enter the county set only with all of the following preserved:

- `source_level: "city"` and normalized `level: "county"`;
- raw `mca_name` including the terminal `*` and normalized place name without that annotation;
- `crosswalk: "province_administered_mca_county"` and `name_crosswalk: "terminal_mca_direct_admin_annotation_removed"`;
- province parent, not a fabricated prefecture parent; full path such as `河南省济源市`.

They never enter the 333-prefecture set. The two newer Xinjiang codes `659011` and `659012` are not among these 30 and remain missing. The 86 direct-municipality districts likewise have province parents, for example `北京市东城区`. Ordinary counties retain province+prefecture+county paths, for example `新疆维吾尔自治区巴音郭楞蒙古自治州库尔勒市`.

## UI and interaction implementation

- Chinese-name/adcode/full-parent search, source details and actual outline selection cover all 3,152 emitted records. Missing new codes produce no fake result or old-code substitute.
- Explorer renders all 333 prefecture and **2,819 county** rows without the old 200-row cap, including exact parent paths and `无数值字段`.
- Rendering uses viewport LOD: the national view draws 333 prefecture outlines; at scale ≥1.35 it draws viewport-intersecting counties. All 3,152 real Path2D objects remain available for picking and the selected county always draws independently.
- Chromium accepts new Korla `652801`, Beijing Dongcheng `110101`, province-administered Jiyuan `419001`, missing-code `320613` empty search/Explorer results, all 2,819 Explorer rows, county LOD and mobile Korla interaction.
- Existing direct canvas even-odd picking still chooses the smallest containing county. Nanjing `ne-1159151385` / `320100` and Ningbo `ne-1159149925` / `330200` retain their IDs, adcodes, cells, search/framing and admin-to-City-View paths.
- Ningbo-Zhoushan remains a separate 1,377,090,000-tonne record with coordinates/x/y/cell/province all null. Land cover remains seven tiles/192 cells/4,588,441 valid samples. Rail OD remains empty. The 900-frame trailer is unchanged at 9,251,746 bytes and SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`.

## Observed verification

All entries are new Phase 5E runs from this working tree, not inherited Phase 5D results. Commands run from `full/` unless noted.

| Check | Actual result |
|---|---|
| `python3 -m pipeline all --offline` | **PASS**, exit 0; 22 sources; **16 PASS / 0 WARN / 0 FAIL** plus two NOTE empty contracts. All **17/17** browser JSON files retained their pre-run SHA-256. |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 FAIL**; 333/333 prefectures, 2,819/2,842 counties, 23 gaps and 25 exclusions recompute. |
| `python3 -m unittest discover -s tests -v` | **127/127 PASS** in **890.668 s**, including seven Phase 5E tests, all prior tests, deterministic integration and the 60-city guard. |
| Phase 5E + preserved 5A/5C/5D focused tests | **25/25 PASS** in 35.895 s. |
| Root MVP `python3 -m unittest discover -s tests -v` | **15/15 PASS** in 4.156 s. |
| Deterministic integration | **PASS**; two independent offline builds produced identical SHA-256 for **40 JSON outputs**; root raw inputs and every cache file were unchanged. |
| Required-city 60-city integration | **PASS**; both protected IDs and official adcodes survive. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**. |
| JavaScript syntax | **83/83 modules PASS**. |
| `python3 tests/http_smoke.py` | **105/105 requests PASS**, all HTTP 200 with nonempty valid content. |
| `node tests/browser_smoke.mjs` | **232/232 assertions PASS** in Chromium **149.0.7827.55**; zero console errors and failed resources. Includes 10/10 contrast/full-viewport/hit-target assertions. |
| `node web/dev/trailer/mp4.test.js` | **PASS**, exit 0; component test only, no trailer render. |
| Delivery JPEG decode/nonblank signal | **4/4 PASS** with PIL, quality 90; three 1440×900 desktop and one 390×844 mobile capture. |
| Protected files | Root document SHA-256 remains `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`; 196 tracked files under `reference/` and root `data/raw/` have zero diff. |
| `python3 -m pipeline package` | Result and exact hashes are recorded in the delivery manifest. |

### Regression found and corrected honestly

The first full run completed 127 tests in 898.845 s with one failure: an old Phase 5B assertion still expected `county.included == 43` instead of 2,819. All other tests passed. The stale assertion was corrected and the **complete suite was rerun**, producing the clean 127/127 result above. The failed run is not presented as a passing stage result and no mixed-run pass count is claimed.

## Current delivery JPEGs

Fresh captures from the passing Phase 5E Chromium run, converted without content editing to JPEG quality 90:

- `phase5e-korla-desktop.jpg` — Korla adcode search, actual county outline, full Xinjiang/Bayingolin parent path and frozen source.
- `phase5e-direct-admin-desktop.jpg` — Jiyuan county-only identity, source `city` to MCA `county` crosswalk and raw starred MCA name.
- `phase5e-explorer-counties.jpg` — all 2,819 verified county rows and explicit 23-code gap label.
- `phase5e-mobile-korla.jpg` — 390×844 mobile Korla adcode search, real geometry and full parent detail.

Source PNGs, dimensions, byte counts and SHA-256 values are recorded in `outputs/chinaciv/progress/phase5e-delivery.json`.

## Remaining gaps and non-claims

- County coverage is **2,819/2,842**, never 2,842/2,842. The 23 new-code geometries remain genuinely unavailable in the reviewed DataV responses.
- County population, GDP, jobs, land area/density and feature land cover remain null. Land cover outside Jiangsu/Zhejiang was not expanded. Railway OD remains empty.
- DataV remains technical-demonstration geometry, not approved standard-map evidence or official surveying. Public deployment still requires approved standard-map data and applicable Chinese map review/compliance.
- The complete game is not finished. The 900-frame trailer was preserved, not rerendered. No external message, public deployment or `git push` occurred.
