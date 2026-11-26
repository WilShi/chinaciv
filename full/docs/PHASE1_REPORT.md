# ChinaCiv Phase 1 report

Date: 2026-11-26
Branch at implementation: `full-version`
Scope: full USACIV architecture under `full/`, with an honest China core. This report does **not** claim completion of later data/parity phases.

## Implemented

### Retained architecture and frontend

- Copied the MIT reference architecture, styles, Canvas renderer, painted art, city banners, terrain/water/glyph modules, camera, minimap, URL state, search, sharing, and extension API into `full/`.
- Preserved City View (`web/js/ext/cityView/`), nine Advisors + Explorer (`web/js/ext/advisors/`), optional map layers (`web/js/ext/layers/`), art gallery (`web/dev/art.html`), trailer maker and its original synthesized soundtrack (`web/dev/trailer/`), and deterministic packaging (`pipeline/package.py`).
- Preserved the original `LICENSE`; `README.md` credits Andrej Karpathy/USACIV and lists China-specific changes.
- No reference production `web/data` was copied. Generated China JSON contains no US production metric/label records; automated checks reject selected US markers.

### Deterministic China pipeline

- `pipeline/sources/` reads only the four root `data/raw/` files and never writes them. No network download is needed.
- `pipeline/build/` retains `REQUIRES`/`PRODUCES` dependency conventions and emits source → interim → web contracts.
- Atomic, sorted, strict JSON without a generation timestamp. Isolated output paths are supported with `CHINACIV_RAW`, `CHINACIV_INTERIM`, and `CHINACIV_WEB_DATA`.
- `sources.json` contains four real source records, original URLs, explicit unknown retrieval timestamps, byte counts, and SHA-256 hashes recomputed from the cache.

### Core contracts and exact values

Generated 15 browser JSON files, including all required contracts: `world.json`, `cities.json`, `states.json`, `nation.json`, `lenses.json`, `sources.json`, and an honest empty `counties.json`.

- World: 34 named provinces plus `100000_JD`, with every source polygon/ring/vertex retained.
- Grid: 122×120 = 14,640 cells; 5,859 cells are province-associated. Every one of the 34 provinces has a selectable anchor.
- Cities: 80 unique Natural Earth `adm0name=China` places, with source properties, coordinates, IDs, reviewed Chinese-name mapping/fallbacks, peers and ranks.
- Exactly 31 mainland provinces have GDP and population. Spot checks:
  - Guangdong GDP 2024(r): **14,148,890 million CNY**.
  - Jiangsu GDP 2024(r): **13,669,690 million CNY**.
  - Guangdong population 2020 census: **126,012,510**.
  - Shandong population 2020 census: **101,527,453**.
- Hong Kong, Macau and Taiwan remain `null` in both economic datasets, never zero.
- Nation totals are explicitly sums of the 31 covered mainland units, not represented as complete coverage of the missing regions.
- GDP stays in million CNY; population stays in people. No 2024/2020 per-capita value is computed.
- County rows are empty because no county source is available; provinces are not relabelled as counties.
- Resources, infrastructure, military, wonders, trade, citizens, districts and disasters have explicit `empty_phase_1` contracts explaining that empty does not mean zero.

### Browser application

- ChinaCiv / 中华方略图 branding and Chinese core navigation, values, units and caveats.
- China Albers equal-area projection: 105°E, origin 35°N, standard parallels 25°N/47°N; no US projection/bounds.
- Nominal 25 km pointy-top hexes (centre-to-vertex radius), nominal area about 1623.80 km². Centre point-in-polygon assignment is documented; small unrepresented provinces receive a nearest unowned anchor while exact source outlines are also drawn.
- Nonblank painted map, pan, zoom, `0` home/reset, minimap and URL state.
- Working GDP, population and selected-Natural-Earth-city lenses, each with source/vintage and null-not-zero legend.
- Chinese and English search opens exact province/city details and flies to the location.
- A separate-scale South China Sea inset renders all assigned southern geometry and `100000_JD`; the boundary feature never becomes a province panel or hex owner.
- City View and all ten advisor destinations render real core data or visible “待接入” states. No fake military, resources, citizens, districts, trade or wonders are generated.
- Sources/method dialog includes provenance, checksums, limitations, and the approved-standard-map/map-review compliance notice.
- Share popover and actual 1600×900 China map image generation work.
- Art gallery and a China-specific 30-second trailer storyboard work; original code-synthesized score is retained.
- Mobile layout works at 390 px.

## Executed verification

All commands below were run from `full/` unless noted.

| Command/check | Actual result |
|---|---|
| `python3 -m pipeline all --offline` | PASS. Built 14,640-cell world, 80 cities, 34 states, three lenses, 15 JSON files and source catalog. |
| `python3 -m pipeline check` | **6 PASS, 0 WARN, 0 FAIL**; optional layers reported as honest NOTE/WIP contracts. |
| `python3 -m unittest discover -s tests -v` | **31/31 PASS** in the final run. Covers core contracts, exact values/units/vintages, nulls, geometry, source hashes, hex assignment, strict/tamper checks, two deterministic builds, raw immutability, atomic storage and shared hex fixtures. |
| Deterministic integration within the unit suite | Two independent temporary offline builds produced the same SHA-256 for all **20 JSON outputs** (15 web + 5 interim); all root raw-file hashes were unchanged before/after. |
| `node --test tests/js_core.test.mjs` | **3/3 PASS**: Python/JavaScript hex golden cases, CNY/null formatting, null lens and adcode resolution. |
| `find web/js web/dev -name '*.js' ! -name '*.test.js' -print0 \| xargs -0 -n1 node --check` | **80/80 files PASS**. Node only emitted its non-fatal module-type warning for ES modules. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit code 0; original MP4 muxer self-test retained. |
| `python3 tests/http_smoke.py` | **100/100 requests PASS**: main/dev pages, CSS, all JSON and browser JavaScript returned HTTP 200 with nonempty content; JSON parsed. Temporary server shut down. |
| `node tests/browser_smoke.mjs` | **49/49 assertions PASS** in real headless Chromium **149.0.7827.55** through Playwright. Zero JavaScript console/page errors and zero failed resource responses. |
| `python3 -m pipeline package` plus ZIP assertions | PASS. Archive contained the main page, world data and `chinaciv-source.zip`; dev pages were excluded from the deploy site as in the reference convention. Generated `dist/` and `chinaciv.zip` were removed after the check. |

### Real-browser evidence

Machine-readable evidence is in `docs/browser-report.json`; screenshots are `docs/screenshots/phase1-home.png` and `phase1-mobile.png`.

The 49 checks cover:

- App and all three extension groups loading; 34+1 geography and 80 cities.
- Canvas pixel inspection: **722 sampled colours**, **3,240 nonblank sampled pixels**; South China Sea inset rendered.
- Zoom, keyboard pan, and `0` home/reset changing/restoring the real camera.
- All three lens switches and visible legends.
- Guangdong search and exact GDP/population, Hong Kong null-not-zero display, and English Shenzhen search opening the Chinese city panel with exact Natural Earth population.
- City View opening with six retained tabs and honest pending-data text.
- Sources dialog opening, four bibliographies/checksum content, and closing.
- Share dialog and actual share-image rendering (1600×900; nonblank pixel assertion).
- Every advisor and Explorer rendering without an error/fake data; economy advisor displaying Guangdong `14,148,890 百万 CNY`.
- Empty county contract, China static/overlay extension registration, desktop error/resource-failure checks.
- 390 px mobile map/inset and no horizontal document overflow.
- Art gallery rendering 48 canvases with the original art modules.
- Trailer loading 900 frames, rendering the frame at 10 seconds, and synthesizing the original score. Observed score mastering: `-16.02 LUFS`, `-1.44 dBTP`, `masterOk: true`.

## Failures found and fixed during implementation

These were not hidden or converted into skipped checks:

1. The first `all --offline --force` invocation was rejected because the retained CLI forbids forced downloads in offline mode; the correct offline command was used.
2. Initial world/lens builds exposed a ring-iteration error and a web-output/interim lookup error; both were fixed and rerun.
3. A lens builder initially zipped per-cell owners with only 34 state rows, producing an empty domain; indexing each owner into the full state list fixed it. The resulting lens arrays are tested cell by cell.
4. The first unit/JS run found a hand-rounded area assertion, an incorrect expected file count, and a non-existent JS plural neighbour helper. Assertions were corrected to the shared formulas/APIs; the final 31 Python and 3 JS tests pass.
5. Real Chromium interaction found that the phase notice intercepted advisor tabs, then that its source button needed pointer events after the surrounding layer allowed map clicks through. CSS hit areas were fixed; the complete browser suite passes afterward.
6. Browser-test corrections were made where the test inspected the wrong advisor after a loop and used `audio.truePeak` instead of the actual `truePeakDb` field. The final assertions inspect the intended values and real output.

## Remaining gaps / later-phase work

- This is **not full USACIV feature/data parity**. Physical elevation, relief, land cover, rivers/lakes and approved production map geometry are not yet sourced.
- County-level data, county lenses, real city footprints/member counties, GDP by industry, jobs, growth and population time series remain unavailable.
- Resources, improvements, infrastructure, military, wonders, trade, disasters, citizens and districts are visible WIP/empty states, not populated China modules.
- The original advisor visualization implementations remain present, but Phase 1 China dashboards intentionally expose only real core tables or pending-data explanations. Explorer does not yet offer the original full county/chart field set.
- Natural Earth city population is not a current official statistic; selection is an 80-place subset. Banner cells may be snapped to nearby province-owned land while true coordinates/source fields remain intact.
- Hex assignment is a centroid approximation, not clipped land area. Small-province anchor assignment is explicitly documented and should not be used to calculate precise area.
- Trailer preview, soundtrack synthesis and the MP4 self-test were run; a full 900-frame H.264/AAC MP4 encode was **not** performed in this phase. Art-gallery landscape fixtures are synthetic art specimens, not presented as China measurements.
- Public production use still requires approved standard-map data and applicable Chinese map review/compliance. No deployment, public release or git push was performed.
