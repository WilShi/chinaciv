# ChinaCiv Phase 3 report

Date: 2026-11-27
Branch: `full-version`
Baseline: Phase 2 commit `471fb8b`.
Scope: real machine-readable resources, transport/infrastructure, airport statistics and recorded physical events integrated into the full application. This is not a claim of complete USACIV parity.

## Implemented

### Frozen public inputs and provenance

The verified Phase 2 cache was not redownloaded. Phase 3 original response bytes are committed under `full/data/cache/<source>/`; every manifest records request/final URLs, retrieval UTC, content type, bytes and SHA-256. Processing verifies the bytes, `sources.json` verifies them again, and two isolated offline integration builds verify that neither root raw inputs nor any full-cache file changes. Exact final redirect URLs, including WRI's signed S3 response URL, are retained verbatim in each `manifest.json` and `web/data/sources.json`.

| Source / exact request URL | Frozen bytes and SHA-256 | Vintage, units and terms | Final URL |
|---|---|---|---|
| WRI GPPD formal v1.3.0 ZIP — `https://datasets.wri.org/private-admin/dataset/53623dfd-3df6-4f15-a091-67457cdb571f/resource/66bcdacc-3d0e-46ad-9271-a5a76b1853d2/download/globalpowerplantdatabasev130.zip` | 4,178,889; `59f3e57312a85eec3c281608e5f3c8f993d8fdad5dde179430dca42f2ac6ce99` | Release 2021-06-02; MW capacity, reported/modelled GWh, WGS84 degrees; CC BY 4.0, source code MIT | Redirect to `ckan-prod-storage.s3.amazonaws.com`; complete signed URL in `data/cache/wri_power/manifest.json` |
| USGS MRDS — `https://mrdata.usgs.gov/mrds/mrds-csv.zip` | 25,791,223; `31be4baaa86b082787bc74989146183db21badf7157db39b3f0a6fe0b38a5477` | Frozen mutable snapshot, retrieved 2026-11-27T01:05:37Z; WGS84 degrees, no additive production measure; USGS/US Government normally public domain unless noted | Same as request |
| Natural Earth roads — `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_roads.geojson` | 50,474,096; `66a0c7b438e92fd124822cc5921cfa11042f48c294ade5e0f03f2c6640fd0248` | Fixed v5.1.2, WGS84 degrees; public domain | Same as request |
| Natural Earth railroads — `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_railroads.geojson` | 39,598,080; `a0962d7866060ae3e24df255f6d662389ac9ba7e0df40cf329c2281190b861e6` | Fixed v5.1.2, WGS84 degrees; public domain | Same as request |
| OurAirports — `https://davidmegginson.github.io/ourairports-data/airports.csv` | 12,764,821; `87a8ff07a823702153d4e5d4caa72148633812fb8c9a9cd81fca610ff3c112bf` | Frozen mutable snapshot, retrieved 2026-11-27T01:05:51Z; degrees and elevation feet; public domain | Same as request |
| CAAC 2024 workbook — `https://www.caac.gov.cn/XXGK/XXGK/TJSJ/202503/P020250314353470214193.xlsx` | 42,770; `aaea12704f7983d1e7aa378acadefd6036176a27ed0929caf3e6cca8f14357d1` | 2024-01-01 through 2024-12-31; passenger journeys, cargo/mail metric tonnes, aircraft movements; official public table, no blanket open-data licence assumed | Same as request |
| USGS earthquake fixed query — `https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&starttime=2020-01-01&endtime=2025-01-01&minlatitude=17&maxlatitude=55&minlongitude=72&maxlongitude=136&minmagnitude=4.5&orderby=time-asc` | 483,817; `2a0c1338769cfb03ad809d9b1d3eb16813d3256727499a0f5dad5bc4c7e9e109` | M≥4.5, 2020–2024; depth km, event-published magnitude scales, degrees; US Government normally public domain unless noted | Same as request |

All six requested source groups succeeded; no source required an error/empty fallback. CAAC was parsed with standard-library ZIP/XML handling, not an unverified spreadsheet dependency.

### Resources and energy

- WRI normalization retains 4,235 unique China `gppd_idnr` facilities and rejects duplicate IDs. The explicit display rule selects **852 facilities with capacity ≥500 MW**; this is a display threshold, not a claim that smaller facilities do not exist.
- Capacity remains **MW**. Reported generation fields for 2013–2019 and modelled generation fields for 2013–2017 remain separate **GWh** series, with nulls preserved.
- **1,053 MRDS China records** are emitted as mineral deposit/site records. They are not operating-mine production; every MRDS `value` and the additive mineral summary value are null.
- `resources.json` contains **1,905 records across seven types**. National/province summaries recompute from displayed records. Selected coal capacity is **894,670 MW**, explicitly a mapped-record subtotal rather than China capacity.
- Province `states.json energy` reconciles exactly to mapped WRI records at the threshold, by type and site count. It does not include MRDS or imply provincial total capacity.

### Transport and airports

- Natural Earth generalized line work is clipped to reviewed province geometry, sampled at 4 km and snapped to unique adjacent hex links: **6,657 road links and 1,642 rail links**. Source class/name/scale-rank distinctions are retained; no navigation, traffic, travel-time, ownership or complete-current-network claim is made.
- OurAirports normalization retains 789 China source records. The frontend contract emits **585 non-closed airports**, excluding names explicitly identifying military bases. Elevation remains feet.
- CAAC's worksheet title and columns were verified as `2024年全国民用运输机场吞吐量排名`. **65 of 263 rows** join through reviewed IATA mappings checked against OurAirports or unique source Chinese city+airport-name evidence with IATA and ICAO. **198 unmatched rows remain listed**, not fuzzy-matched.
- Shanghai/PVG exact anchor: **76,787,039 passengers**, **3,778,331.004 cargo/mail tonnes**, **528,074 movements**. These are passenger journeys, cargo/mail metric tonnes and aircraft movements, not enplanements or cargo pounds.
- Blank CAAC cells remain null. `黔东南/黎平` retains null current passengers/cargo and 26,921 movements rather than receiving zeros.
- `ports: []` and `ports_status: unavailable_not_zero` remain. Freight OD is not inferred. Airport L/M/S glyphs are presentation buckets from joined CAAC passenger totals, not FAA classifications.

### Recorded physical events

- The fixed query contains **2,641 events** in the rectangular window. **851 unique recorded earthquakes** fall inside the reviewed province polygons, across **347 grid cells**; neighbouring-country/window-only points are excluded.
- Events retain USGS ID, time, magnitude/type, depth, place, coordinates and province/cell placement. They are never FEMA-style declarations, losses or deaths; all corresponding unavailable fields are null.
- The seventh lens counts recorded events by cell. Original-mask land cells have true zero/count values, water cells with events have counts, and other water is null. Chromium observed **nine water event cells** and exact full-grid reconciliation.
- The renderer's `coverage` scope paints offshore event cells. This does not reclassify water as land or move an epicenter.

### Frontend and preserved behavior

- Real resource, airport and earthquake glyphs support hit-testing, tooltips and exact record panels. Resource filters and cache signatures exclude null MRDS values from minimum-MW filtering.
- Map switches independently toggle roads, rail, airport hubs and earthquakes. The earthquake layer, resource filtering and new lens use actual loaded records rather than screenshot fixtures.
- Energy uses WRI/MRDS records, type and minimum-MW filters, site tables and capacity charts. Commerce provides CAAC metric/search/table/chart views while retaining port/freight gaps. Culture provides year/magnitude event filters and the real event lens. Explorer supports provinces, power and earthquakes with real tables/charts; Land retains ETOPO relief access.
- The Almanac documents source URLs, hashes, units, licences, WRI/MRDS/transport/airport semantics and the physical-event distinction. Trailer/share labels identify Phase 3.
- Phase 1/2 province/city search, exact economic values and nulls, ETOPO/lake/river rendering, City View, all nine Advisors + Explorer, sharing, mobile, art gallery, trailer and extension APIs remain under regression tests.
- The completed root research note `docs/NBS_GDP_2024_REVIEW.md` and `data/reviewed/nbs_gdp_2024.csv` are included as research artifacts only. They do not replace the existing production GDP source or mix NBS and Wikipedia vintages.

## Verification evidence

Commands were run from `full/` unless stated. Final results below are observed results, not planned checks.

| Command / check | Final observed result |
|---|---|
| `python3 -m pipeline all --offline` | PASS without network; all 12 sources processed from frozen bytes. **10 PASS, 0 WARN, 0 FAIL** in the contract checker. |
| `python3 -m pipeline check` | **10 PASS, 0 WARN, 0 FAIL**; populated resources/infrastructure/disasters plus exact earthquake-lens reconciliation pass. Remaining unimplemented layers are explicit NOTEs. |
| `python3 -m unittest discover -s tests -v` | **64/64 PASS** in 121.648 s. |
| Deterministic integration within the Python suite | Two independent offline builds produced identical SHA-256 for all **28 JSON outputs** (15 web + 13 interim). Root raw and every full-cache file hash were unchanged before/after. |
| JavaScript syntax loop over `web/js` and `web/dev`, excluding `*.test.js` | **81/81 PASS**. Only Node's non-fatal ES-module type warning appeared in related JS commands. |
| `node --test tests/js_core.test.mjs` | **4/4 PASS**, including resource filtering/signatures and actual coverage-scope water coloring. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit code 0. |
| `python3 tests/http_smoke.py` | **101/101 requests PASS**, all HTTP 200 with nonempty valid content and temporary-server shutdown. |
| `node tests/browser_smoke.mjs` | **106/106 assertions PASS** in real Chromium **149.0.7827.55** via Playwright. Zero console/page errors and zero failed resource responses. |
| `python3 -m pipeline package` plus ZIP assertions | Packaging PASS: 94 site files + source archive, **95 outer-ZIP entries**. Required Phase 3 data/frontend/source files and exact inventories are present. Generated `dist/` and `chinaciv.zip` are removed after verification. |

### Per-module and tamper coverage

`tests/test_phase3.py` verifies exact original byte sizes/hashes/final provenance, normalized inventory counts/units, WRI deduplication and series, selection and summary arithmetic, MRDS null semantics, state-energy reconciliation, CAAC title/columns/exact anchors/blanks/crosswalk, airport fields, transport adjacency/scope, earthquake query/clipping/sorting/summary and lens coverage.

`tests/test_check.py` proves that the checker rejects an MRDS null changed to zero, self/duplicate transport links, an earthquake below M4.5, declaration-like nonnull unavailable fields, and the prior economic/physical tamper cases. `tests/test_integration.py` covers deterministic clean builds and immutable inputs. Existing core, physical, store, hex and contract tests all remain enabled.

### Real Chromium evidence

Machine-readable results are in `docs/browser-report.json`. Screenshots:

- `docs/screenshots/phase3-home.png`
- `docs/screenshots/phase3-mobile.png`
- `docs/screenshots/phase3-highland.png`
- `docs/screenshots/phase3-ocean.png`
- `docs/screenshots/phase3-lake.png`
- `docs/screenshots/phase3-resource.png`
- `docs/screenshots/phase3-airport.png`
- `docs/screenshots/phase3-earthquake.png`
- `docs/screenshots/phase3-energy.png`
- `docs/screenshots/phase3-commerce.png`
- `docs/screenshots/phase3-culture.png`

The 106 assertions cover the retained Phase 1/2 behavior plus real WRI/MRDS inventories and nulls, actual resource glyph hit-testing/tooltips/panels, map switches, airport glyph and exact PVG panel values, earthquake glyph/details, full-grid/offshore lens reconciliation and rendered offshore colors, Energy filtering/charts, Commerce CAAC cargo search, Culture event filters/lens, Explorer power/event/province views, Land relief, source documentation, mobile, City View, sharing, art and trailer modules.

## Failures and fixes

1. **Clean build overwrite:** the generic optional builder still wrote empty resources/infrastructure/disasters after their populated builders. The first expanded run therefore failed three populated contracts. Removed those outputs from the legacy builder; two subsequent isolated builds passed and were byte-identical.
2. **Transport test geography:** a new test hard-coded even-row neighbor offsets and rejected valid odd-row links. Direct evaluation with canonical `HexGrid.neighbours()` found zero nonadjacent production links. Corrected the test to use the canonical odd-r implementation; self/duplicate tamper tests remain enforced.
3. **Earthquake test fixture:** the lens test omitted its `world` fixture. Added the actual world document rather than suppressing the error.
4. **Offshore event semantics:** 28 events on eight cells outside the original land mask initially produced counts where the lens otherwise required null. These are genuine offshore points inside province polygons. Preserved the events and defined/tested land-zero + event-water-count + other-water-null coverage; the checker now recomputes the full lens.
5. **Offshore renderer:** `applyLens` still skipped water for `coverage` scope, so JSON counts did not paint. Enabled coverage-scope water coloring and added JS and real-Chromium pixel assertions.
6. **CAAC null/join correctness:** blank workbook cells are not coerced to zero; IATA mappings are checked against OurAirports; bare-city joins are not accepted. The 黎平 null-with-movements case and 65/198 join reconciliation are regression tests.
7. **Transport and interaction defects:** corrected transport clipping to source/province runs, made resource hit-slots identify the actual tooltip record, and made null advisor mounts safe. Real map/link/glyph tests cover the corrected behavior.
8. **Package inspection path:** packaging succeeded, but the first custom ZIP assertion omitted the source archive's `chinaciv/` path prefix. Inspection was corrected to the archive's actual layout; this was a verification-script failure, not missing package content.
9. **Research CSV line endings:** the staged whitespace check rejected CRLF at every reviewed-CSV row ending. Normalized the artifact to LF without changing any field/value and reran the staged check before commit.

## Remaining gaps

- Ports and port throughput, freight OD/trade, shale polygons, operating-mine production and military installations/ranges remain unavailable rather than fabricated. County/subprovince data, wonders, citizens and districts retain explicit empty contracts.
- WRI is an unmaintained 2021 global compilation, not a current official Chinese operating register. The 500 MW display threshold omits smaller facilities; capacity/generation, fuel, ownership and location carry source caveats.
- MRDS coordinates/status vary in precision and vintage. Deposit presence is not current production or reserves.
- Natural Earth transport is generalized and incomplete; hex links are cartographic drawing aids, not navigable topology.
- OurAirports is a mutable public register frozen at the recorded retrieval time. Only 65 CAAC rows have reviewed joins; the other 198 are not assigned statistics. Military-name exclusion is not a military-installation dataset.
- USGS catalogue completeness and magnitude type vary. Province-polygon clipping is a map implementation choice, not a declaration geography; zero event count does not mean zero seismic hazard.
- ESA WorldCover remains uningested; cover arrays are documented placeholders. ETOPO/Natural Earth limitations from Phase 2 remain.
- Full trailer preview, soundtrack and muxer tests pass; a full 900-frame MP4 encode was not performed.
- Approved standard-map data and applicable Chinese map review/compliance remain prerequisites for public production use. No push or deployment was performed.
