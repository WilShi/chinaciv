# ChinaCiv Phase 2 data contracts

All JSON is deterministic UTF-8 with sorted keys and no generation timestamp. `null` means unavailable/not covered, never zero. Coordinates are projected map kilometres with y down unless a field explicitly says longitude/latitude.

## Pipeline conventions

Sources in `pipeline/sources/` implement the retained `Source`/`SourceInfo` API and produce `data/interim/<id>.json`. Builders in `pipeline/build/` declare `REQUIRES`/`PRODUCES` and run in dependency order. `_world` is a builder-produced shared interim. The root cache is read-only. `pipeline check` validates all files; builder-level `check(web_dir)` hooks and dependency helpers are preserved.

For isolated builds set `CHINACIV_RAW`, `CHINACIV_CACHE`, `CHINACIV_INTERIM` and `CHINACIV_WEB_DATA`. New downloads are committed under `data/cache/<source>/` with request/final URL, retrieval UTC, content type, size and SHA-256 manifests; baseline root inputs remain immutable.

## `world.json`

The original v2 per-cell browser contract is retained, with China additions:

- `country: "CN"`, `grid: {radius: 25, cols, rows}`, `width`, `height`, `margin`.
- `owner`: province index, `-1` water; `states`: 34 entries. Legacy field `fips` carries the six-character DataV `adcode`; `abbr`, Chinese `name`, English `name_en`, and `mainland` are also present.
- `county` is `-1` everywhere and `counties` is empty. No province is presented as a county.
- `elev`: nullable integer metres. Land is the mean of ETOPO1 samples in the cell; water is the mean of negative samples, therefore nonpositive. No sample is null, never zero.
- `elev_max`: highest ETOPO1 land sample, null on water/no sample. `relief`: null on water/no sample; land classes are flat 0 (<85 m SD), hills 1 (≥85 m), mountains 2 (≥260 m SD or mean ≥2300 m), alpine 3 (mean ≥2700 m).
- `water`: 0 land, 1 ocean, 2 coast/shallow, 3 Natural Earth lake. `lake_names` is a full-grid nullable array using source-provided Chinese/English names.
- `cover` remains 0 and `pct` arrays zero only as explicitly unavailable land-cover renderer placeholders; they are not measured zero shares. ESA WorldCover status is `not_ingested_esa_worldcover`.
- `physical`: ETOPO source row/window/units/datum and exact land/water coverage totals, lake/river counts and land-cover status.
- `tables` publishes the relief/water formulas and global-model/land-cover caveats.
- `geography`: exactly 35 entries, 34 `kind: "province"` plus one `kind: "boundary"` with `id: "100000_JD"`. Each has `main` and `inset` arrays of projected rings. All source rings/vertices survive, with coordinates rounded to 0.01 km.
- `inset`: title, independent-scale and map-compliance note.
- `methodology`: full China Albers parameters, hex assignment and nominal area (about 1623.80 km²). Small provinces without a centre hit receive the nearest unowned anchor; exact source outlines remain available.
- `rivers`: bounded Natural Earth v5.1.2 source-derived parts with unique IDs, source record IDs, source names, scale rank, finite even-length point arrays, length in km and `direction` caveat. Lines are clipped to the map and split at reviewed province geometry; no cross-line connections or flow direction are inferred.

## `states.json`

A 34-row array in `world.states` order. Each row contains:

- `fips`/`adcode`, `abbr`, `name`, `name_en`, `aliases`, `mainland`.
- `population` (people, 2020 census), `population_year: 2020` where covered.
- `gdp` in **million CNY**, `gdp_unit: "million CNY"`, `gdp_year: 2024` where covered.
- Five retained yield keys (`food`, `production`, `gold`, `science`, `culture`). `gold` equals GDP where covered; all unsupported yields are null. Ranks are null for null values.
- Other original economic fields are present but null/empty because no source exists. `growth` and `growth_years` are null; no 2024/2020 per-capita calculation is emitted.
- `land` and `energy` are null. `source_ids` cites DataV and both historical tables.

Exactly 31 mainland rows have each economic value. Hong Kong, Macau and Taiwan are null in both.

## `cities.json`

An 80-row array sorted by Natural Earth `pop_max` descending. Each row has:

- Unique `id: "ne-<ne_id>"`, display `name`, source English `name_en`, aliases, `full`, and `source_properties` unchanged from the cached feature.
- `coordinates: [lon, lat]`, projected `x`/`y`, and a valid province-owned `cell`. `province_id` and `states` link to the province.
- `population` is Natural Earth `pop_max`, with explicit varying-vintage/source fields. It is not an official current-year population.
- `metro: null` and `place_type: "Natural Earth populated place"`; these are not US CBSAs. Only Beijing has `capital: true`.
- Original City View fields remain: one-cell `footprint`, `counties: []`, `pop_series: null`, five peers, and ranks. City GDP, employment and yields are null because the cache does not contain them.

## `nation.json`

- `country: "CN"`, phase and vintages, `year: 2024` for GDP, `units`, coverage counts, map-compliance notice and data gaps.
- `nation.population` and `nation.gdp` are sums of the 31 covered mainland rows only.
- Five original yield definitions remain. Gold uses `unit: "million_cny"`; unsupported worker-based yields are null.
- `industries: {}` rather than invented industry labels.

## `lenses.json`

Six full-grid lenses: `gdp`, `population`, `city_population`, `elevation`, `water_depth`, and `relief`. Each has group/name/icon/unit/format/scale/domain/ramp/source/description/note/scope and exactly `cols*rows` number|null values. GDP/population/city estimates, elevation and relief are land-scoped and null on water. Water depth is water-scoped, nonpositive and null on land/no sample. Relief is categorical with four classes and domain [0,3]. The renderer applies the water scope to actual water pixel colours rather than skipping them.

## `sources.json`

Six entries: the four baseline IDs plus `etopo_china` and `natural_earth_hydro`. Baseline files keep `retrieved: null` because the task cache has no recorded timestamp. New physical files have actual retrieval UTC, content type, request/final URL and hashes. Source metadata includes units, China window/stride, vertical datum or CRS. The Almanac renders these fields and licence/source caveats.

## Honest optional/WIP contracts

Every file has `status: "empty_phase_1"`, a Chinese note that empty does not mean zero, and no US records.

- `counties.json`: `vintage`, `fields`, `columns`, `rows: []`; the table schema remains loadable without relabelling provinces.
- `resources.json`: `types: []`, `items: []`, empty national/state summary.
- `infrastructure.json`: empty roads/rail/ports/airports plus empty metadata collections.
- `military.json`: empty installations/ranges/states/cities/components.
- `wonders.json`: `wonders: []`, empty rules/national metadata.
- `trade.json`: empty zones/routes/modes/commodities/units; null vintage/year.
- `citizens.json`: empty groups/national/cities; null vintage/year.
- `districts.json`: empty catalog/industries/national/cities/counties; null vintage/year.
- `disasters.json`: `events: []`, null vintage.

The frontend keeps the original lazy/eager loading, extension registration, City View, Advisors + Explorer, art gallery, trailer maker, sharing, URL state, and packaging paths. Missing-data destinations render explicit Phase 2 explanations instead of US sample metrics.
