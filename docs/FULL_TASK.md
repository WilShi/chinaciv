# ChinaCiv Full Version — Engineering Specification

## Final objective

Deliver a complete, viable China adaptation of USACIV, retaining the reference project's user-visible functionality, visual effects, displays and capabilities wherever they can be supported with honest China data. Every module requires automated checks and real-browser verification. Do not call the project complete based only on HTTP 200 responses or a visual shell.

The reference implementation is `reference/usaciv-full/usaciv` (MIT). The final repository must preserve its license and attribution while clearly documenting China-specific changes and data limitations.

## Non-negotiable rules

1. Never fabricate data, sources, URLs, citations, military details, metrics, or test results.
2. Do not present USACIV's US values as China values. US reference data must not ship as production China data.
3. Missing/unavailable data is `null` with a visible explanation, never zero and never silently filled with random/demo values.
4. Preserve the complete original frontend capabilities: painted terrain/art, cities/yields, improvements, resources, military, wonders, trade, lenses, City View, nine Advisors + Explorer, Almanac, sharing/navigation, mobile, art gallery, trailer maker + original synthesized soundtrack, extension API and packaging.
5. Where China lacks an equivalent source, implement a documented honest substitution or explain the empty state. Do not delete a capability merely to make tests pass.
6. Keep `reference/` and `data/raw/` immutable. New downloads go to a separate full-version data cache with provenance and checksums.
7. Keep credentials out of the repository. No deployment or git push until the parent explicitly authorizes the final verified build.
8. Public production use needs approved standard-map data and applicable Chinese map review/compliance. Do not claim DataV geometry is an official surveyed boundary.
9. Do not edit `docs/PARITY_CHECKLIST.md` or `docs/DATA_SOURCES_FULL.md`; parallel research agents own those files.
10. Work incrementally and test each module as it is implemented. Record actual commands and results, including failures and fixes.

## Development layout

Build the full application under `full/` initially, so the existing MVP at the repository root remains intact during migration. Copy/reuse the MIT reference architecture from `reference/usaciv-full/usaciv`, but do not copy its US production data into `full/web/data`.

Later phases will promote the verified full application to the repository root before GitHub delivery.

## Phase 1 — Full architecture and China core (current assignment)

Complete this phase autonomously:

1. Create `full/` from the reference architecture, excluding US raw downloads/caches and US production `web/data`. Include the full frontend, dev art gallery, trailer code, tests, pipeline conventions, and license.
2. Establish a deterministic China core data pipeline using the cached files in the root `data/raw/`:
   - DataV 34 provincial features plus `100000_JD` geometry.
   - Natural Earth major populated places.
   - GDP 2024(r), million CNY, from the cached historical table.
   - Population 2020 census from the cached historical table.
   - Use the corrected values: Guangdong GDP 14,148,890; Jiangsu GDP 13,669,690; Guangdong population 126,012,510; Shandong 101,527,453.
   - Hong Kong, Macau and Taiwan remain null in these two economic datasets.
3. Generate valid China versions of the core contracts needed by the original browser: `world.json`, `cities.json`, `states.json`, `nation.json`, `lenses.json`, `sources.json`, and `counties.json` if honest data permits. Do not relabel provinces as counties. If county data is not yet available, use a documented empty/limited contract that keeps the UI honest.
4. Supply valid optional-layer contracts only when they can be empty without misrepresenting data. Keep optional capabilities visible as work-in-progress empty states where appropriate, but do not fabricate resources, trade, military, wonders, citizens or districts.
5. Rebrand the visible core app as ChinaCiv / 中华方略图 and translate core navigation, values and caveats. Keep the original advanced modules, art gallery, trailer maker, and extension architecture present for subsequent phases.
6. Use a China-appropriate Albers equal-area projection and 25 km nominal hex grid, with a usable South China Sea inset. Do not force the original US projection/bounds.
7. Add unit/integration tests for every generated core contract, source provenance, units, null handling, geometry, hex assignment and deterministic builds. Preserve and adapt relevant reference tests rather than deleting inconvenient checks.
8. Run the full test suite available at this phase, JS syntax checks, HTTP smoke checks, and a real Chromium/Playwright render smoke test if available. Test core search, lens switching, province/city details, and sources dialog. Record results in `full/docs/PHASE1_REPORT.md`.
9. Commit the completed phase to the current `full-version` branch with a clear message. Do not push.

## Phase 1 acceptance evidence

- No US production metrics or labels in the generated China datasets.
- All required core JSON contracts load in the original full frontend without JavaScript exceptions.
- Map renders nonblank China geography with working pan/zoom and South China Sea inset.
- GDP and population values/vintages are exact; missing values are null.
- Original advanced frontend files remain available: City View, nine Advisors + Explorer, art gallery, trailer maker, share and extension API.
- Unit/integration tests and real-browser checks are written and actually run.
- `full/docs/PHASE1_REPORT.md` lists implemented items, test evidence and remaining data gaps honestly.

Subsequent parent-led phases will add real physical/economic/resource/infrastructure/city-view/advisor data, complete every module, run parity acceptance, and only then push to GitHub.
