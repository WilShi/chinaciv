# ChinaCiv / 中华方略图

Phase 1 of a China adaptation of [USACIV](https://karpathy.ai/usaciv), retaining its MIT-licensed static Canvas/ES-module architecture and attribution. This is a **data visualizer, not a turn-based game**. The production data under `web/data/` contains China data only; no USACIV production metrics are relabelled as China values.

## Run

Python 3.11+ is sufficient to serve the included build. No npm install, API key, framework, runtime external service, or browser build step is required.

```bash
cd full
python3 -m pipeline serve --port 8765
```

Open <http://127.0.0.1:8765>. Do not use `file://`, because the browser blocks module/data loading there.

The visible core is in Chinese and supports bilingual Chinese/English province and city search, pan/zoom, a home view through `0` or `app.home()`, three data lenses, province/city panels, City View, nine Advisors + Explorer, share links/images, a minimap, mobile layouts, and the source/method Almanac. `/` focuses search, `+`/`-` zoom, `L` cycles lenses, and `?` opens help.

Development modules remain at `/dev/art.html` and `/dev/trailer.html`. The trailer uses the original synthesized soundtrack and a China-specific 30-second storyboard.

## Rebuild from the immutable cache

The only inputs are the four task-supplied files in the repository-root `data/raw/`; Phase 1 performs no downloads and never writes there. HTML table extraction requires pandas (verified with 3.0.6). The browser has no dependencies.

```bash
python3 -m pipeline all --offline
python3 -m pipeline check
```

The default is 80 Natural Earth places and a nominal 25 km centre-to-vertex hex radius. A build can select 60–100 cities and another positive radius:

```bash
python3 -m pipeline all --offline --hex-size 30 --cities 60
```

Generated browser JSON is committed. Interim JSON is deterministic and ignored by git. The `CHINACIV_RAW`, `CHINACIV_INTERIM`, and `CHINACIV_WEB_DATA` environment variables support isolated integration builds.

Pipeline flow:

- `pipeline/sources/`: read and normalize DataV, Natural Earth, GDP 2024(r), and population 2020 cache files.
- `pipeline/build/world.py`: China Albers projection, full 34+1 source geometry, 25 km hex ownership, southern inset.
- `pipeline/build/states.py`, `cities.py`, `lenses.py`: province economy, Natural Earth cities, nation totals and three lenses.
- `pipeline/build/optional.py`: explicit `empty_phase_1` contracts for layers without honest China inputs.
- `pipeline/build/catalog.py`: source bibliography with byte counts and SHA-256 hashes.

## Verify

```bash
python3 -m unittest discover -s tests -v
node --test tests/js_core.test.mjs
python3 tests/http_smoke.py
node tests/browser_smoke.mjs
node web/dev/trailer/mp4.test.js
```

`browser_smoke.mjs` requires Playwright and a real Chromium installation available to Playwright. It starts and stops its own local server, writes `docs/browser-report.json`, and captures desktop/mobile screenshots under `docs/screenshots/`.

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

- **Geometry:** DataV has 34 named provincial features plus `100000_JD`, which is South China Sea boundary geometry, not a province. All polygons, rings and vertices are retained. Projected coordinates are rounded to 0.01 km. Polygons wholly south of 18°N and `100000_JD` are shown in a separate-scale inset.
- **Projection:** spherical Albers equal-area, Earth radius 6371.0088 km, central meridian 105°E, origin 35°N, standard parallels 25°N/47°N. It is not the US projection or bounds.
- **Hexes:** pointy-top odd-r grid, nominal radius 25 km and area about 1623.80 km². Province ownership is based on centre point-in-polygon, without border clipping. Small otherwise-unrepresented provinces receive the nearest unowned anchor so they remain selectable; exact source outlines are also drawn.
- **GDP:** only `pandas.read_html` table index 3, column `2024(r)`, in **million CNY**. Guangdong is 14,148,890 and Jiangsu 13,669,690. The cached Wikipedia table is a secondary compilation; primary publication is NBS. It is not an NBS API and provisional 2025 values are not substituted.
- **Population:** only table index 5, column `2020 [6]`, the **2020 census**. Guangdong is 126,012,510 and Shandong 101,527,453. GDP and population vintages are never mixed to compute per-capita GDP.
- **Missing values:** Hong Kong, Macau and Taiwan are `null` in both economic datasets, never zero. The nation totals explicitly cover only the 31 mainland provincial units with values.
- **Cities:** 80 unique `adm0name=China` Natural Earth points are deterministically selected by `pop_max`, scale rank and Natural Earth ID. `pop_max` has varying metro definitions and vintages; it is not a current official city population. Chinese labels use the explicit mapping in `pipeline/china_mapping.py`; unmapped names stay in the source language.
- **No county substitution:** `counties.json` has a documented schema and zero rows because no county dataset is available. Provinces are not relabelled as counties.
- **No invented advanced data:** resources, infrastructure, military, wonders, trade, citizens, districts and disasters have explicit empty/WIP contracts. Their original frontend files and extension APIs remain available for later real data.
- **Terrain:** no China elevation or land-cover source is present. Renderer-required arrays are neutral drawing placeholders, not measurements, and are described as such in the UI. The app does not display them as 0 m observations.
- **Map compliance:** DataV is technical demonstration geometry, not an official surveyed boundary. Public production use requires approved standard-map data and applicable Chinese map review/compliance.

## Credits

USACIV architecture and original code/art: Andrej Karpathy, MIT; see `LICENSE`. China-specific pipeline, data adaptation, labels and caveats are in this directory. DataV/Alibaba Cloud, Natural Earth (public domain), NBS, and the secondary economic table maintainers retain their respective data rights. No game publisher affiliation or endorsement is implied.

See `docs/DATA_CONTRACTS.md` for the actual browser contracts and `docs/PHASE1_REPORT.md` for executed verification evidence and remaining gaps.
