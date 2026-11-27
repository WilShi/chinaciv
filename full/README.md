# ChinaCiv / 中华方略图

Phase 3 of a China adaptation of [USACIV](https://karpathy.ai/usaciv), retaining its MIT-licensed static Canvas/ES-module architecture and attribution. This is a **data visualizer, not a turn-based game**. Production data under `web/data/` contains China data only; USACIV production metrics are not relabelled as China values.

## Run

Python 3.11+ is sufficient to serve the included build. No npm install, API key, framework, runtime external service, or browser build step is required.

```bash
cd full
python3 -m pipeline serve --port 8765
```

Open <http://127.0.0.1:8765>. Do not use `file://`, because the browser blocks module/data loading there.

The Chinese interface supports bilingual province/city search, pan/zoom, home via `0` or `app.home()`, seven data lenses, physical and resource tooltips, clickable facility/airport/earthquake records, province/city panels, City View, nine Advisors + Explorer, share links/images, a minimap, mobile layouts, and the source/method Almanac. `/` focuses search, `+`/`-` zoom, `L` cycles lenses, `R` toggles resources, and `?` opens help.

Development modules remain at `/dev/art.html` and `/dev/trailer.html`. The trailer uses the original synthesized soundtrack and a China-specific 30-second storyboard.

## Rebuild from the immutable cache

The four baseline inputs remain in repository-root `data/raw/` and are never modified. Physical and Phase 3 source snapshots are immutable, manifest-backed files under `full/data/cache/`; the browser needs no network or dependencies. Baseline HTML table extraction requires pandas (verified with 3.0.6); CAAC XLSX parsing uses the Python standard library.

```bash
python3 -m pipeline all --offline
python3 -m pipeline check
```

The default is 80 Natural Earth places and a nominal 25 km centre-to-vertex hex radius. A build can select 60–100 cities and another positive radius:

```bash
python3 -m pipeline all --offline --hex-size 30 --cities 60
```

Generated browser JSON is committed. Interim JSON is deterministic and ignored by git. `CHINACIV_RAW`, `CHINACIV_CACHE`, `CHINACIV_INTERIM`, and `CHINACIV_WEB_DATA` support isolated integration builds. Offline builds verify the existing cache and never redownload it.

Pipeline flow:

- `pipeline/sources/`: normalize the four baseline inputs, ETOPO1, Natural Earth hydrography/transport, WRI, MRDS, OurAirports, CAAC and USGS earthquake snapshots.
- `pipeline/build/world.py`: China Albers projection, full 34+1 source geometry, 25 km hex ownership, elevation/relief/depth, lakes/rivers and southern inset.
- `pipeline/build/resources.py`: selected WRI facilities and MRDS deposit records with mapped-record-only summaries.
- `pipeline/build/infrastructure.py`: generalized road/rail hex links, OurAirports points and reviewed CAAC 2024 joins.
- `pipeline/build/disasters.py`: recorded USGS physical earthquake events, never declarations or losses.
- `pipeline/build/states.py`, `cities.py`, `lenses.py`: province economy, mapped WRI energy context, cities, nation totals and seven full-grid lenses.
- `pipeline/build/optional.py`: explicit `empty_phase_1` contracts only for layers still without honest China inputs; it does not overwrite populated Phase 3 files.
- `pipeline/build/catalog.py`: source bibliography with final URLs, byte counts and SHA-256 hashes.

## Verify

```bash
python3 -m unittest discover -s tests -v
node --test tests/js_core.test.mjs
python3 tests/http_smoke.py
node tests/browser_smoke.mjs
node web/dev/trailer/mp4.test.js
```

`browser_smoke.mjs` requires Playwright and a real Chromium installation available to Playwright. It starts and stops its own local server, writes `docs/browser-report.json`, and captures desktop/mobile and Phase 3 record/advisor screenshots under `docs/screenshots/`.

Check every JavaScript file:

```bash
find web/js web/dev -name '*.js' ! -name '*.test.js' -print0 | xargs -0 -n1 node --check
```

Package the static application and source without deploying:

```bash
python3 -m pipeline package
```

This creates `chinaciv.zip` and `dist/chinaciv/`; both are ignored by git. Packaging is not publication.

## Data meaning and limitations

- **Geometry:** DataV has 34 provincial features plus `100000_JD`, South China Sea boundary geometry rather than a province. All polygons, rings and vertices are retained. Polygons wholly south of 18°N and `100000_JD` use a separate-scale inset.
- **Projection and hexes:** spherical Albers equal-area, central meridian 105°E, origin 35°N, standard parallels 25°N/47°N. The pointy-top odd-r grid has nominal radius 25 km and area about 1623.80 km². Ownership uses centre point-in-polygon plus documented anchors for small otherwise-unrepresented provinces.
- **GDP and population:** cached secondary tables supply 2024(r) GDP in million CNY and 2020 census people for 31 mainland provincial units. Hong Kong, Macau and Taiwan remain null; vintages are not mixed into per-capita values.
- **Cities:** 80 unique `adm0name=China` Natural Earth points selected by `pop_max`, scale rank and ID. `pop_max` has varying definitions/vintages and is not an official current city population.
- **Elevation and hydrography:** ETOPO1 uses the exact 17–55°N/72–136°E stride-5 query (351,433 samples, metres). Natural Earth v5.1.2 supplies generalized lakes/river lines; no flow direction or river connectivity is inferred.
- **Power facilities:** WRI GPPD v1.3.0 has 4,235 normalized China records; the map deliberately selects 852 records with published capacity ≥500 MW. Capacity is MW, reported generation is 2013–2019 GWh, and modelled 2013–2017 GWh is separate. Province `energy` reconciles to mapped WRI records only, not total provincial capacity.
- **Mineral deposits:** all 1,053 China MRDS records are included as deposits/sites, not operating mines or production. `value` and national additive mineral value are null; counts mean MRDS records.
- **Roads and rail:** Natural Earth v5.1.2 1:10m generalized lines are sampled at 4 km and snapped to unique adjacent hex links. They are not navigation, current complete networks, traffic, ownership or travel-time data.
- **Airports:** OurAirports supplies non-closed, non-explicitly-military China points and elevation in feet. CAAC's official 2024 workbook supplies passenger journeys, cargo/mail metric tonnes and aircraft movements through 65 reviewed joins; 198 unmatched rows remain listed, not guessed. Blank values stay null.
- **Earthquakes:** the fixed USGS query returns 2,641 window events; 851 points inside reviewed province polygons are shown. They are recorded physical events, not disaster declarations, deaths, losses or hazard ratings. The count lens has true land zeros, counts on offshore event cells, and null on other water.
- **Unavailable, not zero:** counties, military installations/ranges, wonders, trade/freight OD, citizens and districts retain explicit empty contracts. Ports, shale polygons, operating-mine production and military installations are not invented. Airport L/M/S glyphs are presentation buckets from joined CAAC passengers, not FAA classifications.
- **Land cover:** ESA WorldCover is not ingested. `cover=0` and zeroed `pct` arrays are explicit renderer placeholders, not measured zero coverage.
- **Map compliance:** DataV is technical demonstration geometry, not an official surveyed boundary. Public production use requires approved standard-map data and applicable Chinese map review/compliance.

## Credits

USACIV architecture and original code/art: Andrej Karpathy, MIT; see `LICENSE`. China-specific pipeline, data adaptation, labels and caveats are in this directory. DataV/Alibaba Cloud, Natural Earth, NBS, WRI, USGS, OurAirports, CAAC and the secondary economic table maintainers retain their respective data rights. No game publisher affiliation or endorsement is implied.

See `docs/DATA_CONTRACTS.md` for browser contracts and `docs/PHASE1_REPORT.md`, `docs/PHASE2_REPORT.md`, and `docs/PHASE3_REPORT.md` for implementation evidence and remaining gaps.
