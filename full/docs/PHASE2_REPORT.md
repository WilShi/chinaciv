# ChinaCiv Phase 2 report

Date: 2026-11-27
Branch: `full-version`
Baseline: Phase 1 commit `2847f2a`.
Scope: real physical geography and hydrography integrated into the existing full application. This is not a claim of full USACIV parity.

## Implemented

### Frozen, documented public inputs

No existing cache was redownloaded during the resumed work. The initial fetch used:

```bash
python3 -m pipeline fetch etopo_china natural_earth_hydro
```

The retained `Source.download()` wrapper initially lacked timeout forwarding; that failure occurred before any response was cached. After forwarding the timeout, all three original response bodies were saved under `full/data/cache/`, not root `data/raw/`.

| Source/file | Bytes | SHA-256 | Units / vintage / terms |
|---|---:|---|---|
| ETOPO1 `etopo1_china_17_55N_72_136E_stride5.csv` | 11,497,152 | `d90330fedcd183c5786d4b746636022424bffc8f28cadc7063fffa2ba4a2c0e2` | 351,433 rows; latitude/longitude degrees, altitude metres; ETOPO1 global model; NOAA NCEI via CoastWatch ERDDAP; US Government public-domain terms unless a record says otherwise |
| Natural Earth `ne_50m_lakes.geojson` | 876,018 | `d350b75978b26fe839b797c2c529b2fb8f47fb3983c03f4964e36d5df9378a52` | v5.1.2, 412 source features; WGS84 degrees; public domain |
| Natural Earth `ne_50m_rivers_lake_centerlines.geojson` | 827,318 | `f286e0ce978fde999ca2d7a78c764be08542e19b63cded52b05c12d5173ccc51` | v5.1.2, 462 source features; WGS84 degrees; public domain |

ETOPO request/final URL (no redirect change):

```text
https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.csv?altitude%5B(17):5:(55)%5D%5B(72):5:(136)%5D
```

Natural Earth final URLs are the two pinned files under:

```text
https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/
```

Manifests record actual retrieval UTC (`2026-11-27T00:27:47+00:00` for ETOPO/lakes and `2026-11-27T00:27:48+00:00` for rivers), content types, request and final URLs, byte counts and hashes. Original bytes and manifests are committed for offline reproducibility. Every build rechecks bytes against the manifest; the catalog checks them again. The Almanac renders publisher, licence, vintage, units/datum/CRS, URLs, retrieval time and checksum.

### Physical model

`pipeline/build/world.py` and `physical.py` now provide:

- ETOPO1 sample aggregation onto the unchanged 122×120, nominal 25 km China grid.
- Land mean/max elevation in metres and relief from published formulas: flat <85 m standard deviation; hills ≥85 m; mountains ≥260 m SD or mean ≥2300 m; alpine mean ≥2700 m.
- Water depth as the mean of negative ETOPO samples, so values are nonpositive. Missing samples are `null`, never zero.
- Natural Earth lake ownership/water class and full-grid nullable `lake_names`.
- Coast/shallow/ocean classes from land adjacency and ETOPO depth.
- Natural Earth river source IDs, names, scale ranks and bounded projected point arrays. Original lines are clipped to the map and split at reviewed province geometry; no river connections, confluences or flow direction are invented.
- Unverified river source order produces symmetric line widths rather than an invented source-to-mouth taper.
- Full source geometry remains 34 provincial features plus `100000_JD`; the separate South China Sea inset is retained.

Observed production coverage:

- 5,837 land cells; **5,837/5,837 have ETOPO elevation**.
- 8,803 water cells; **2,476 have negative ETOPO depth**, 6,327 have no usable depth and remain null.
- All four relief classes occur on land; relief is null on all water cells.
- 72 Natural Earth lake cells and 68 bounded river parts.
- Elevation/depth output range is -6,647 to 5,904 m across the China-window map.
- The highest-elevation cell is independently recomputed from cached samples in tests; its browser tooltip reports 新疆维吾尔自治区, ETOPO1 mean 5,371 m and 高山.

### Frontend and preserved behavior

- Original elevation colour ramp, north-west hillshade, relief glyphs, water-depth colour, shore/lake/river art and deterministic sprites now receive real physical inputs.
- Null elevations use a neutral land colour; null water depth does not become a fake sea-level measurement. Hillshade skips no-data cells.
- China projection parameters are used by geography-aware terrain art instead of the reference US Albers constants.
- New full-grid lenses: `elevation`, `water_depth`, and categorical `relief`, alongside the three preserved economic/city lenses.
- `water_depth` has explicit water scope; `applyLens` no longer skips those values, and browser evidence confirms that actual water pixel colours change.
- Tooltips show ETOPO mean/relief or real water depth, and explicitly say no sample where missing. Natural Earth lake names are shown where available.
- The Almanac terrain page documents ETOPO/Natural Earth methods and the land-cover gap. Sources pages expose final provenance metadata.
- Province GDP/population, exact four economic anchors, null Hong Kong/Macau/Taiwan, 80 cities, City View, Advisors, search, sharing, mobile, art gallery and trailer behavior remain covered by regression checks.
- Trailer captions now identify ETOPO/Natural Earth physical sources; no US production records were added.

### Source-name quality exception

Natural Earth `ne_id=1159125069` (Nam Ngum Reservoir/Dam) has Chinese source fields that incorrectly name an unrelated cemetery. Raw properties remain unchanged in interim. Production display deliberately uses source English `Nam Ngum Dam`, the source description documents the fallback, and a regression test proves both the fallback and raw-field preservation. No silent rewrite of the cached bytes occurred.

### ESA WorldCover decision

Land cover was **not added**. A nationwide ESA WorldCover 2021 v200 implementation was not completed, so no one-tile sample or fabricated partial coverage is presented as China coverage.

Concrete later task: enumerate every China-intersecting 3° tile; download and checksum all required files; record the CC BY 4.0 attribution and publisher accuracy caveat; process a documented sampled raster crosswalk; test class IDs/shares and province/hex coverage; only then enable land-cover art and lenses. Do not infer deciduous/evergreen/mixed forest or pasture classes that WorldCover does not publish.

## Verification evidence

Commands were run from `full/` unless stated.

| Check | Final observed result |
|---|---|
| `python3 -m pipeline all --offline` | PASS without network. Contract checker: **6 PASS, 0 WARN, 0 FAIL**. Optional layers remain explicit NOTE/WIP. |
| `python3 -m unittest discover -s tests -v` | **44/44 PASS**. Includes all Phase 1 tests plus physical source, fixture, recomputation, full-grid and tamper tests. |
| Deterministic integration test | Two independent offline builds produced identical SHA-256 for all **22 JSON outputs** (15 web + 7 interim). Root raw hashes and every full-cache file hash were unchanged before/after. |
| `find web/js web/dev -name '*.js' ! -name '*.test.js' -print0 \| xargs -0 -n1 node --check` | **80/80 PASS**. Only Node's non-fatal ES-module type warning appeared. |
| `node --test tests/js_core.test.mjs` | **3/3 PASS**. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit code 0. |
| `python3 tests/http_smoke.py` | **100/100 requests PASS**, with valid nonempty JSON and temporary-server shutdown. |
| `node tests/browser_smoke.mjs` | **67/67 assertions PASS** in real Chromium **149.0.7827.55** via Playwright. Zero console/page errors and zero failed resource responses. |
| `python3 -m pipeline package` plus archive assertions | PASS: 94 outer-ZIP entries; physical world and source archive present. Generated package/dist outputs were removed after verification. |

### Physical automated tests

`tests/test_physical.py` checks:

- Exact pinned request/final URLs, content types, retrieval timestamps, byte counts and SHA-256 values.
- Raw ETOPO CSV header/unit row (`degrees_north`, `degrees_east`, `m`) and normalized metadata in metres.
- Mean/max/standard deviation and every relief threshold, including null handling.
- ETOPO aggregation and negative-depth fixtures.
- Lake/no-data semantics and no zero substitution.
- Recomputed highest land cell's max/mean/relief directly from all cached source samples.
- Per-cell array lengths, land/water coverage totals, nonpositive water depth and water-null relief.
- Source-backed lake names and the documented mistranslation fallback.
- Unique river IDs, source references, finite even-length points and no unverified direction claim.
- Full-grid economic/elevation/depth/relief lens membership and category rules.
- Checker rejection of deliberately invalid positive water depth plus nonnull water relief.

### Real Chromium evidence

Machine-readable results are in `docs/browser-report.json`. Screenshots:

- `docs/screenshots/phase2-home.png`
- `docs/screenshots/phase2-mobile.png`
- `docs/screenshots/phase2-highland.png`
- `docs/screenshots/phase2-ocean.png`
- `docs/screenshots/phase2-lake.png`

The 67 assertions cover all retained Phase 1 behavior plus:

- Real ETOPO coverage, negative depths/null coverage, all water and relief classes, Natural Earth lake/river content and explicit uningested land cover.
- Six-lens availability and actual grouped-picker switching for elevation, water depth and relief, including null-coverage legends.
- Highland hover with real ETOPO mean/relief and a nonuniform rendered frame (1,396 sampled colours).
- Actual water pixel-colour changes under the water-depth lens.
- Ocean-depth and 青海湖 hover content, including honest null bathymetry rather than zero.
- ETOPO exact hash, final source host and normalized units visible in the Almanac.
- Existing province/city search/details, all Advisors + Explorer, City View, share image, mobile, art gallery, trailer preview and original soundtrack checks.

## Failures and fixes

1. **Download wrapper:** `Source.download()` rejected the ETOPO timeout argument before caching anything. Forwarded the timeout and fetched successfully.
2. **Initial v2 contract mismatch:** the Phase 1 checker rejected 8,825 elevation values and 8,803 relief values because it assumed nonnegative, nonnull integers. Corrected the contract to nullable metre elevation, nonpositive water depth and null water relief; added cross-field and tamper checks rather than suppressing failures.
3. **Stale lens ownership:** newly classified lake/water cells still carried old economic lens values. Rebuilt all full-grid lens arrays; economic/elevation/relief are land-scoped, depth is water-scoped.
4. **River clipping bug:** the segment endpoint calculation used `x1 + t*dx` instead of `x0 + t*dx`, allowing output beyond the viewport. Fixed the formula and added an exact clipping fixture. Output changed from 1,063 invalid/overextended parts to 68 bounded source-derived parts.
5. **Fixture corrections:** corrected arithmetic constants, accepted the raw ETOPO unit token `m`, and included all source language fields when testing the documented English fallback. No source data were changed to make tests pass.
6. **Browser flight race:** the first highland hover ran before camera movement settled and hit ocean. The test now waits for `cam.moving == false` before hovering.
7. **Missing visible provenance:** final URLs/retrieval/units were initially only in JSON. Added them to Almanac source entries and verified them in Chromium.
8. **Water lens renderer:** water-owned cells were skipped by `applyLens`, preventing water-depth colours. Added explicit lens scope and a real pixel-colour regression check.

## Remaining gaps

- No ESA WorldCover or other land-cover measurements are shipped; decorative cover classes are not backed by real shares yet.
- ETOPO1 is a coarse global model, not an official Chinese survey. It does not provide precise peaks, legal elevations, engineering values or navigational depth. No-data water cells remain visibly null.
- Natural Earth 1:50m hydrography is generalized and incomplete. River fragments do not establish a complete connected hydrological network, direction or discharge. Foreign-window context is not an official boundary dataset.
- The physical model covers the main grid; the separate southern inset does not infer missing elevation or hydrography.
- County/subprovince socioeconomics, detailed city/metro models, resources, infrastructure, trade, military, wonders, citizens and districts remain later-phase work with honest empty states.
- Full trailer preview and soundtrack checks pass; a full 900-frame MP4 encode was not performed in this phase.
- Approved standard-map data and applicable Chinese map review/compliance remain prerequisites for public production use. No push or deployment was performed.
