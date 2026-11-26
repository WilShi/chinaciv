# ChinaCiv Phase 1 data contracts

All JSON is deterministic UTF-8 with sorted keys and no generation timestamp. `null` means unavailable/not covered, never zero. Coordinates are projected map kilometres with y down unless a field explicitly says longitude/latitude.

## Pipeline conventions

Sources in `pipeline/sources/` implement the retained `Source`/`SourceInfo` API and produce `data/interim/<id>.json`. Builders in `pipeline/build/` declare `REQUIRES`/`PRODUCES` and run in dependency order. `_world` is a builder-produced shared interim. The root cache is read-only. `pipeline check` validates all files; builder-level `check(web_dir)` hooks and dependency helpers are preserved.

For isolated builds set `CHINACIV_RAW`, `CHINACIV_INTERIM` and `CHINACIV_WEB_DATA`.

## `world.json`

The original v2 per-cell browser contract is retained, with China additions:

- `country: "CN"`, `grid: {radius: 25, cols, rows}`, `width`, `height`, `margin`.
- `owner`: province index, `-1` water; `states`: 34 entries. Legacy field `fips` carries the six-character DataV `adcode`; `abbr`, Chinese `name`, English `name_en`, and `mainland` are also present.
- `county` is `-1` everywhere and `counties` is empty. No province is presented as a county.
- `elev`, `elev_max`, `relief`, `cover`, `water`, and `pct` retain array lengths required by the renderer. Phase 1 has no physical-terrain sources: these are neutral drawing placeholders, not observations, and are not exposed as zero-valued measurements in the UI.
- `tables` explains that terrain/relief/cover data is not yet connected.
- `geography`: exactly 35 entries, 34 `kind: "province"` plus one `kind: "boundary"` with `id: "100000_JD"`. Each has `main` and `inset` arrays of projected rings. All source rings/vertices survive, with coordinates rounded to 0.01 km.
- `inset`: title, independent-scale and map-compliance note.
- `methodology`: full China Albers parameters, hex assignment and nominal area (about 1623.80 km²). Small provinces without a centre hit receive the nearest unowned anchor; exact source outlines remain available.
- `rivers: []`; no river geometry is fabricated.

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

Three per-cell lenses: `gdp`, `population`, and `city_population`. Each has group/name/icon/unit/format/scale/domain/ramp/source/description/note and an array of exactly `cols*rows` number|null values. Nonprovince cells are null. GDP and population match their province. City population is the sum of selected Natural Earth estimates in each province; a province with no selected city is null, not zero.

## `sources.json`

Exactly four entries: `datav_provinces`, `natural_earth_cities`, `wikipedia_gdp`, `wikipedia_population`. Each has title/publisher/homepage/license/description/used_for/vintage and one file record with filename, original URL, byte count, SHA-256 and `retrieved: null` because the task cache has no recorded retrieval timestamp. `retrieval_provenance` states this explicitly.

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

The frontend keeps the original lazy/eager loading, extension registration, City View, Advisors + Explorer, art gallery, trailer maker, sharing, URL state, and packaging paths. Missing-data destinations render explicit Phase 1 explanations instead of US sample metrics.
