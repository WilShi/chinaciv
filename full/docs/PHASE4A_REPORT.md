# ChinaCiv Phase 4A report

Date: 2026-11-27
Branch: `full-version`
Baseline: Phase 3 commit `f9b83ff`.
Scope: official NBS/census socioeconomic data, reviewed City View and Advisor/Explorer integration. This report does not claim full USACIV parity or a completed game.

## Implemented

### Official source and OCR evidence

Added ten NBS 2025 yearbook JPG tables and three full-count 2020 census JPG tables with frozen bytes, retrieval provenance and SHA-256 manifests. Production extraction is guarded by `pipeline/sources/official_review.py` and requires:

- the cached source hash to match the review;
- both original and enhanced OCR evidence hashes to match;
- CSV values to agree with both OCR results and field metadata;
- accepted row counts to match the reviewed extraction;
- `double_ocr_match == true` for every production value.

Tables used:

- Yearbook: C03-09 GDP, C02-05 year-end population, C04-03 employment composition, C06-18 disposable income, C25-02 administrative-city indicators, C20-07 industrial R&D, C21-14 students, C22-03 health technicians, C23-25 public libraries, C16-13 freight.
- Census: A0105 age, A0106 education, A0701 migration.

The earlier misidentified `A0103` image was verified to be household-registration migration data, not an age table, and is explicitly excluded. `B0404` and `B0406` long-form industry/occupation tables remain excluded because no reliable full-table extraction was produced. The A0106 education extraction passed all nine categories plus the total for the national control and 30 provinces; Tibet remains a documented null rather than a guessed value.

### Official province and national models

- Separate NBS and Wikipedia GDP series: NBS yearbook values are converted from 亿元 to million CNY by ×100 and never silently replace the Wikipedia 2024(r) values. Guangdong examples are 14,163,380 versus 14,148,890 million CNY.
- Year-end 2024 population, disposable income, employment counts/shares, above-designated-size R&D, students, health technicians, public libraries and freight retain their own units and source tables.
- 2020 age, education and migration models preserve full-count versus long-form/sample semantics. Age 60+/65+, college-plus and migration shares are computed from the same published totals.
- National controls are kept separate from provincial sums. Primary/secondary employment yields reconcile with the NBS national control row; provincial NBS GDP sums have their own field.
- Reviewed exclusions include Tibet's incomplete age/education/employment-share fields, Qinghai students and Chongqing health technicians. Missing values are never replaced with another table or zero.

### Reviewed city indicators

- 33 NBS 25-2 administrative-city records are joined to selected Natural Earth points with unique six-digit adcodes and explicit `administrative_city_including_municipal_counties` scope.
- Natural Earth `pop_max` remains a separate point estimate. Administrative GDP, students and doctors are not divided by it or used to fabricate job districts, LQ or badges.
- Lhasa, Xining and Yinchuan remain as three explicitly unmapped source rows; mapped plus unmapped rows reconcile to the NBS 25-2 inventory.

### Frontend and Explorer/City View

- Economy, People, Prosperity and Knowledge advisors now render verified metrics with query, sorting, source labels, actual map links and relevant administrative-city tables.
- Explorer exposes official NBS and census fields, with nulls excluded from numeric ranking and with province/city/administrative scopes kept separate.
- City View renders province census context, official administrative indicators where available, separate NBS/Wikipedia/Natural Earth values, and explicit no-employment-district explanations.
- The Almanac documents 14 sources, 19 lenses, Phase 4A populated citizens/districts and remaining gaps. Advisor navigation no longer describes all official modules as pending.

### Distribution and reproducibility

- `.ocr-tools/` (about 495 MB) is ignored by git. It is needed only to regenerate OCR evidence, not to run the app.
- Official NBS/census JPGs are excluded from git and are not needed in the source archive. Reviewed transcriptions, OCR evidence and manifests are retained instead.
- `data/reviewed/` is included in the source archive so official models can be rebuilt and audited. A fresh checkout should fetch source snapshots online once, then use offline deterministic builds.

## Verification evidence

Commands were run from `full/` unless noted.

| Check | Actual result |
|---|---|
| `python3 -m pipeline check` | **12 PASS / 0 WARN / 0 FAIL** across core/official/optional contracts. |
| `python3 -m unittest discover -s tests -v` | **71/71 PASS**. Includes seven new Phase 4A regression tests plus updated source/lens/integration contracts. |
| Deterministic integration | Two independent offline builds produce identical SHA-256 for **30 JSON outputs**; baseline and cache bytes remain unchanged. |
| `node --test tests/js_core.test.mjs` | **4/4 PASS**. |
| JavaScript syntax | All modified files and all original browser modules pass `node --check`; no syntax failures. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0. |
| `python3 tests/http_smoke.py` | **102/102 requests PASS**, with nonempty valid content and temporary-server shutdown. |
| `node tests/browser_smoke.mjs` | **118/118 assertions PASS** in Chromium **149.0.7827.55** via Playwright, with zero console/page errors and zero failed resources. |

### Added Phase 4A regression coverage

`tests/test_phase4a.py` verifies:

- every production OCR row is double-verified and A0103 is not treated as age;
- official GDP, population, income and unit conversions;
- employment counts/shares and NBS yields;
- census group arithmetic and reviewed null coverage;
- citizens as province-only context, not city/county observations;
- reviewed administrative-city joins and no fabricated employment districts;
- all 12 new official lenses recomputed from `states.json`, with water nulls and correct sources.

`tests/browser_smoke.mjs` also proves:

- NBS yearbook GDP 14,163,380 and Wikipedia GDP 14,148,890 are separately available in the Economy advisor;
- Guangdong tertiary employment share is 54.04%;
- Beijing disposable income is 85,415 CNY/person/year;
- Guangdong higher-education students are 2,687,595;
- Explorer exposes NBS GDP to actual UI users;
- Guangzhou City View has Guangdong census context, administrative indicators and no fabricated job districts;
- Almanac/source page contains all 14 sources and Phase 4A documentation.

Screenshots include `docs/screenshots/phase4a-cityview.png` and `phase4a-official-advisor.png`; machine-readable results are in `docs/browser-report.json`.

## Failures found and fixed during implementation

1. **Table mapping:** a research filename was not an age table. Verified the actual A0103 title and excluded it instead of transcribing the wrong variable.
2. **OCR ambiguity:** wide tables needed tiled double OCR and row/total checks. Unmatched cells were left null instead of borrowing values.
3. **Stale data contracts:** checkers expected 12 sources, seven lenses, and empty citizens/districts. Updated to 14 sources and 19 lenses with real populated contracts and tamper checks, not weaker assertions.
4. **Checker implementation errors:** fixed an indentation error introduced during recovery and a province-object-vs-fips-string type error. The strengthened checker now passes.
5. **Test assumptions:** known employment counts remain usable even when other sectors make shares unavailable. Tests now verify valid count/share semantics instead of forcing all values to null. District industry catalogue uses `{}` as its empty contract.
6. **Advisor integration:** new official dashboard code existed but was not routed. Wired Economy, People, Prosperity and Knowledge panels, and updated navigation/Almanac text.
7. **Browser test setup:** the new advisor checks initially ran after closing the advisor panel. Reopen it before testing; the complete 118-assertion suite then passes.

## Remaining gaps

- No county/subprovince socioeconomics, county geometry or county lens matrix has been released. MCA codes and DataV county endpoints are only preparation, not completed data.
- ESA WorldCover remains uningested. The 175 candidate tiles are a download plan, not China coverage; cover classes are not backed by real shares yet.
- Ports, freight OD, wonders, military installations/ranges, shale polygons and operating-mine production remain explicit unavailable states.
- Only 65 CAAC rows have reviewed joins. WRI is not a current official operating register; MRDS is not production; Natural Earth transport is generalized.
- Full trailer preview, soundtrack synthesis and MP4 muxer tests pass; a complete 900-frame H.264/AAC release encode has not been performed.
- Public production use still needs approved standard-map data and applicable Chinese map review/compliance. No GitHub push or deployment has occurred.
