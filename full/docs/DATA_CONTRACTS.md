# ChinaCiv data contracts through Phase 3

All JSON is deterministic UTF-8 with sorted keys and no generation timestamp. `null` means unavailable/not covered, never zero. Coordinates are projected map kilometres with y down unless a field explicitly says longitude/latitude.

## Pipeline conventions

Sources in `pipeline/sources/` implement the retained `Source`/`SourceInfo` API and produce `data/interim/<id>.json`. Builders in `pipeline/build/` declare `REQUIRES`/`PRODUCES` and run in dependency order. `_world` is a builder-produced shared interim. The root cache is read-only. `pipeline check` validates all files; builder-level `check(web_dir)` hooks and dependency helpers are preserved.

For isolated builds set `CHINACIV_RAW`, `CHINACIV_CACHE`, `CHINACIV_INTERIM` and `CHINACIV_WEB_DATA`. New downloads are committed under `data/cache/<source>/` with request/final URL, retrieval UTC, content type, size and SHA-256 manifests; baseline root inputs remain immutable. The generic optional builder produces only currently empty layers and cannot overwrite the populated Phase 3 contracts.

## `world.json`

The original v2 per-cell browser contract is retained, with China additions:

- `country: "CN"`, `grid: {radius: 25, cols, rows}`, `width`, `height`, `margin`.
- `owner`: province index, `-1` water; `states`: 34 entries. Legacy field `fips` carries the six-character DataV `adcode`; `abbr`, Chinese `name`, English `name_en`, and `mainland` are also present.
- `china_mask`: the original province-centre land mask, retained for coverage semantics. Physical lake reclassification does not rewrite it.
- `county` is `-1` everywhere and `counties` is empty. No province is presented as a county.
- `elev`: nullable integer metres. Land is the mean of ETOPO1 samples in the cell; water is the mean of negative samples, therefore nonpositive. No sample is null, never zero.
- `elev_max`: highest ETOPO1 land sample, null on water/no sample. `relief`: null on water/no sample; land classes are flat 0 (<85 m SD), hills 1 (≥85 m), mountains 2 (≥260 m SD or mean ≥2300 m), alpine 3 (mean ≥2700 m).
- `water`: 0 land, 1 ocean, 2 coast/shallow, 3 Natural Earth lake. `lake_names` is a full-grid nullable array using source-provided Chinese/English names.
- `cover` remains 0 and `pct` arrays zero only as explicitly unavailable land-cover renderer placeholders; they are not measured zero shares. ESA WorldCover status is `not_ingested_esa_worldcover`.
- `physical`: ETOPO source row/window/units/datum and exact land/water coverage totals, lake/river counts and land-cover status.
- `tables` publishes relief/water formulas and global-model/land-cover caveats.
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
- `energy` reconciles exactly with mapped WRI records at or above 500 MW: `unit: "MW"`, `total`, `by_type`, `sites` and a not-provincial-total note. It does not include MRDS or unselected WRI capacity.
- `land` remains null. `source_ids` cites the geometry, historical tables and WRI where applicable.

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

Seven full-grid lenses: `gdp`, `population`, `city_population`, `elevation`, `water_depth`, `relief`, and `earthquakes`. Each has group/name/icon/unit/format/scale/domain/ramp/source/description/note/scope and exactly `cols*rows` number|null values.

GDP/population/city estimates, elevation and relief are land-scoped and null on water. Water depth is water-scoped, nonpositive and null on land/no sample. Relief is categorical with four classes and domain [0,3].

`earthquakes` uses `scope: "coverage"`. Values equal the USGS per-cell counts wherever an event exists, including offshore event cells; other original-mask land cells have a true zero; other water is null. Zero means no catalogue event matching the fixed query, not zero hazard. The renderer applies both water and coverage scopes to actual water pixel colours. The contract checker recomputes the entire earthquake lens from `world.china_mask` and `disasters.summary.cell_counts`.

## `resources.json`

Version 2, `status: "partial_phase_3"`, with `selection`, `types`, `items`, `summary` and source/vintage metadata.

- **WRI:** 4,235 normalized China facilities are filtered to the explicit display threshold `capacity_mw >= 500`; 852 records are emitted. `value === capacity_mw`, in MW. `generation_gwh` has 2013–2019 reported fields and `estimated_generation_gwh` has separate 2013–2017 modelled fields; nulls are retained. Coordinates, capacity year, commissioning year, owner, fuel, source and geolocation caveats are preserved.
- **MRDS:** all 1,053 China deposit/site records are emitted. `value` is always null. IDs, commodities, development/operation/deposit status and `production_size_category` are source attributes, not additive production or proof of an operating mine.
- `summary.national` and `summary.states` contain count/value/unit by displayed type. MW sums cover selected mapped WRI records only, never China/province totals. Mineral additive value is null. The summary note states this limitation.

## `infrastructure.json`

Version 2, `status: "partial_phase_3"`, with source vintages, rules, class/tier definitions, roads, rail, airports and CAAC join coverage.

- `roads`: `[cellA, cellB, class, name|null]`; `rail`: `[cellA, cellB, tier]`. Each pair is unique and grid-adjacent. Natural Earth lines are clipped to reviewed province geometry, sampled at 4 km and snapped to hex centres. Road class 0 is source expressway/major highway; rail tier 0 has source scale rank ≤5. These are drawing aids, not navigation, traffic or complete current networks.
- `airports`: OurAirports non-closed China records, excluding names explicitly identifying military bases. Each record has stable source ID, IATA/ICAO, type, coordinates/projected point/cell/province, `elevation_ft` in feet, scheduled-service flag and source links. No FAA enplanement/cargo-pound fields are imported.
- CAAC joins use reviewed IATA mappings checked against OurAirports or a unique source Chinese city+airport-name match with IATA and ICAO. 65 of 263 workbook rows join; all 198 unmatched rows are listed with a reason.
- Joined CAAC fields are `passengers` (passenger journeys, not enplanements), `cargo_tonnes` (cargo and mail metric tonnes) and `movements` (aircraft movements), plus previous values/change percentages and `year: 2024`. Blank workbook cells remain null. Presentation `hub` L/M/S uses 20 million/5 million joined passengers and is not an FAA classification.
- `ports: []` and `ports_status: "unavailable_not_zero"`; no port/freight OD data are inferred from roads or airports.

## `disasters.json`

Version 2, `kind: "recorded_physical_earthquakes"`, `status: "partial_phase_3"`.

- `query` fixes start `2020-01-01`, exclusive end `2025-01-01`, minimum magnitude 4.5, latitude 17–55 and longitude 72–136. `units` identifies degrees, kilometres and event-published magnitude scales.
- The cached query has 2,641 rows; 851 events whose points fall inside reviewed province polygons are emitted, sorted by time/ID and deduplicated. Event fields include USGS ID/time/year, magnitude/type, depth km, place, coordinates, projected point/cell/province, `event_kind` and source.
- `summary` recomputes total/year/province/cell counts, maximum magnitude and depth range. It does not summarize declarations or impacts.
- `unavailable.declarations`, `losses`, `deaths`, and `fema_equivalent` are all null. The note explicitly distinguishes recorded physical events from disaster declarations, losses, deaths and FEMA semantics.

## `sources.json`

Twelve entries: the four baseline IDs, `etopo_china`, `natural_earth_hydro`, `wri_power`, `usgs_mrds`, `natural_earth_transport`, `ourairports`, `caac_2024`, and `usgs_earthquakes`. Baseline files keep `retrieved: null` because the task cache has no recorded timestamp. New files have actual retrieval UTC, content type, request/final URL and hashes. Source metadata includes units, vintages, CRS/datums and licence/source caveats. The Almanac renders these fields.

## Honest optional/WIP contracts

Every remaining empty file has `status: "empty_phase_1"`, a Chinese note that empty does not mean zero, and no US records.

- `counties.json`: `vintage`, `fields`, `columns`, `rows: []`; the schema remains loadable without relabelling provinces.
- `military.json`: empty installations/ranges/states/cities/components.
- `wonders.json`: `wonders: []`, empty rules/national metadata.
- `trade.json`: empty zones/routes/modes/commodities/units; null vintage/year. Freight OD is unavailable, not zero.
- `citizens.json`: empty groups/national/cities; null vintage/year.
- `districts.json`: empty catalog/industries/national/cities/counties; null vintage/year.

Shale polygons and operating-mine production are absent rather than zero-filled. Military installations/ranges remain unavailable; explicitly named military OurAirports records are not repurposed as an installations layer.

The frontend keeps the original lazy/eager loading, extension registration, City View, Advisors + Explorer, art gallery, trailer maker, sharing, URL state and packaging paths. Missing-data destinations render explicit explanations instead of US sample metrics.
