# ChinaCiv MVP — Implementation Task for Kimi Code

You are the lead engineer. **Implement and verify the project; do not stop at a plan or a prototype description.**

## Goal

Build a working China-inspired-by-USACIV interactive data map in this directory. It is a **data visualizer, not a game**. The first milestone must be useful, honest about its data, and easy to run locally.

The original USACIV source is in `reference/` for inspiration. Keep that reference unchanged. You may reuse MIT-licensed ideas/code with attribution, but a clean, smaller implementation is preferred over porting thousands of US-specific lines.

## Required deliverables

1. A deterministic data pipeline under `pipeline/` that reads the cached files in `data/raw/` and emits compact browser-ready JSON under `web/data/`.
2. A polished static browser app under `web/` using plain HTML/CSS/JavaScript (Canvas 2D and/or SVG, ES modules allowed). No framework, npm install, build step, API key, or runtime external service.
3. Automated tests under `tests/` plus a README with exact run/rebuild/test commands.
4. A sources/methodology view in the app and a clear limitations section in README.
5. Actually run the pipeline and tests and smoke-test the static site before finishing.

## Cached source data (do not modify these raw files)

- `data/raw/china_provinces.geojson`
  - Downloaded from `https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json`.
  - 34 provincial-level named features plus feature `100000_JD` (South China Sea boundary geometry).
  - Preserve all geography. The `100000_JD` feature is not a province and must not produce a normal province panel.
- `data/raw/natural_earth_cities.geojson`
  - Natural Earth 1:10m populated places, from `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson`.
  - Filter `adm0name == "China"`; about 400 places are available.
  - Select a useful subset (roughly 60–100 major places) by population/rank, remove duplicates, and retain source fields and coordinates.
  - Natural Earth population is **not a current official city population statistic** and has varying metro definitions/vintages. Display it as Natural Earth estimated population, not as an official 2026 value.
  - Provide an explicit Chinese-name mapping for major cities; use English/source names as fallback rather than inventing translations.
- `data/raw/List_of_Chinese_administrative_divisions_by_GDP.html`
  - Cached from `https://en.wikipedia.org/wiki/List_of_Chinese_administrative_divisions_by_GDP`.
  - Use the historical nominal RMB table (pandas `read_html` table index 3 at cache time), column **`2024(r)`**, in **million CNY**.
  - Do not silently switch to provisional 2025 values.
  - This is a convenient cached secondary compilation; preserve its source URL and note that primary publication is NBS. Do not claim the Wikipedia page itself is an official NBS API.
- `data/raw/List_of_Chinese_administrative_divisions_by_population.html`
  - Cached from `https://en.wikipedia.org/wiki/List_of_Chinese_administrative_divisions_by_population`.
  - Use the historical census table (pandas `read_html` table index 5 at cache time), **2020 census** population.
  - Keep GDP 2024 and population 2020 as separate vintages. **Do not compute 2024 per-capita GDP using 2020 population.**

Use one explicit, reviewed mapping between English province names and DataV `adcode`/Chinese names. The economic MVP covers the 31 mainland provincial-level divisions. Missing/non-covered values (including Hong Kong, Macau, Taiwan in these particular tables) must be `null`, never zero. Do not fabricate missing values.

Pandas 3.0.6 is available for rebuilding tables. Prefer a small reproducible preprocessing step that writes normalized CSV/JSON; browser runtime must have no dependencies.

## Map and UI requirements

- Chinese-language UI, responsive desktop/mobile layout, visually inspired by a strategy-game atlas but original in assets and branding. Name it **ChinaCiv / 中华方略图** (you may refine the subtitle).
- Interactive pan/zoom and a reset/fit button.
- Render all provincial polygons and the South China Sea geometry. Use a sensible China projection and handle distant geometry without making the mainland unusably small; an inset is acceptable.
- Generate an offline hex-centroid/tile layer with a configurable nominal size (target about 25 km if performance allows; document exact meaning and approximation). Assign tiles to provinces using point-in-polygon and keep browser performance reasonable.
- At least three working lenses/views:
  1. Province GDP, 2024 revised, million/billion/trillion CNY formatted correctly.
  2. Province population, 2020 census.
  3. Major-city estimated population from Natural Earth.
  A neutral geography view is also welcome. Null values must have a distinct neutral color and legend entry.
- City markers sized by Natural Earth population, click/hover details, and province click details.
- Search for provinces and major cities in Chinese and English; selecting a result zooms to it and opens details.
- Legend, data year/unit, source/caveat indicator, and an about/sources dialog are always discoverable.
- Include visible text that this is a data visualization MVP, not a full turn-based game.
- No fake advisors, simulated battles, fabricated resources, or invented real-time indicators.

## Data integrity and map notes

- Every generated dataset must include source IDs, units, vintages, and retrieval provenance where applicable.
- Use `null` for missing values; never convert missing to zero.
- Add comments/documentation for projection, hex-size approximation, province-name mapping, and any geometry simplification.
- The app must include a concise map notice: this is a technical demonstration; a public production deployment should use approved standard-map data and complete any required Chinese map-review/compliance steps. Do not present the DataV geometry as an official surveyed boundary.
- Credit USACIV inspiration and preserve its reference license. Credit DataV/Natural Earth and the secondary economic tables appropriately.

## Tests and acceptance criteria

- Pipeline runs successfully from cached raw data and is deterministic across two runs (excluding an explicitly separated generation timestamp).
- Tests verify at least:
  - 34 named provincial features plus `100000_JD` are handled.
  - Exactly 31 mainland divisions have GDP 2024 and population 2020 values; other covered-by-map-only entries remain null.
  - GDP units are million CNY and spot checks match source: Guangdong 2024(r) = `14148890`; Jiangsu 2024(r) = `13669690`.
  - Population spot checks match source: Guangdong 2020 = `126012510`; Shandong = `101527453`.
  - Cities are in China, coordinates are valid, IDs are unique, and required fields exist.
  - Hexes have unique IDs, valid province associations, and no association with `100000_JD`.
  - Generated JSON validates and no missing economic value is serialized as zero.
- Run `node --check` on browser JavaScript if Node is available.
- Start a temporary local HTTP server, fetch the page and generated JSON, then stop the temporary server.
- README explains all commands and limitations. Do not deploy publicly, git push, or modify files outside this project.

Work autonomously through implementation, debugging, and verification. When done, return a concise list of files created, commands run, test results, and remaining limitations.
