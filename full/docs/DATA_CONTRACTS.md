# ChinaCiv data contracts through Phase 5Y

All JSON is deterministic UTF-8 with sorted keys and no generation timestamp. `null` means unavailable/not covered, never zero. Coordinates are projected map kilometres with y down unless a field explicitly says longitude/latitude.

## Pipeline conventions

Sources in `pipeline/sources/` implement the retained `Source`/`SourceInfo` API and produce `data/interim/<id>.json`. Builders in `pipeline/build/` declare `REQUIRES`/`PRODUCES` and run in dependency order. `_world` is a builder-produced shared interim. The root cache is read-only. `pipeline check` validates all files; builder-level `check(web_dir)` hooks and dependency helpers are preserved.

For isolated builds set `CHINACIV_RAW`, `CHINACIV_CACHE`, `CHINACIV_INTERIM` and `CHINACIV_WEB_DATA`. New downloads are cached under `data/cache/<source>/` with request/final URL, retrieval UTC, content type, size and SHA-256 manifests; baseline root inputs remain immutable. Large official NBS JPGs and ESA GeoTIFFs stay local-only and are fetched on the first online build, while manifests, hashes and reviewed/derived outputs are committed. The generic optional builder produces only currently empty layers and cannot overwrite populated Phase 3, Phase 4A, Phase 4B, Phase 5A, Phase 5B, Phase 5C, Phase 5D, Phase 5E, Phase 5F or Phase 5G contracts.

## `world.json`

The original v2 per-cell browser contract is retained, with China additions:

- `country: "CN"`, `grid: {radius: 25, cols, rows}`, `width`, `height`, `margin`.
- `owner`: province index, `-1` water; `states`: 34 entries. Legacy field `fips` carries the six-character DataV `adcode`; `abbr`, Chinese `name`, English `name_en`, and `mainland` are also present.
- `china_mask`: the original province-centre land mask, retained for coverage semantics. Physical lake reclassification does not rewrite it.
- `county` is `-1` everywhere and `counties` is empty. No province is presented as a county.
- `elev`: nullable integer metres. Land is the mean of ETOPO1 samples in the cell; water is the mean of negative samples, therefore nonpositive. No sample is null, never zero.
- `elev_max`: highest ETOPO1 land sample, null on water/no sample. `relief`: null on water/no sample; land classes are flat 0 (<85 m SD), hills 1 (≥85 m), mountains 2 (≥260 m SD or mean ≥2300 m), alpine 3 (mean ≥2700 m).
- `water`: 0 land, 1 ocean, 2 coast/shallow, 3 Natural Earth lake. `lake_names` is a full-grid nullable array using source-provided Chinese/English names.
- `cover` and the numeric `pct` arrays are null outside the verified twenty-one-provincial-unit WorldCover scope, never measured zero there. Inside the 2,284 covered cells they come from the summed Phase 5B/5F–5S/5U/5V/5W class shares in `land_cover.json`; `pct.pasture` remains null because WorldCover has no separate pasture class. `world.land_cover` publishes the exact scope, tile/sample/cache totals, logical primary/extension tiers, CC BY 4.0 attribution and `partial_phase_5w` status; `physical.land_cover_status` is `partial_phase_5w_beijing_tianjin_hebei_shanxi_shanghai_jiangsu_zhejiang_anhui_fujian_guangdong_guangxi_hainan_henan_hubei_hunan_jiangxi_shandong_chongqing_sichuan_guizhou_yunnan`.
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
- Five retained yield keys (`food`, `production`, `gold`, `science`, `culture`). `gold` equals Wikipedia GDP where covered; `food`/`production` equal the corresponding NBS primary/secondary employment counts where available; unsupported values are null. Ranks are null for null values.
- Separate official NBS fields: `nbs_yearbook_2024` (million CNY), `year_end_population_2024` (people), `disposable_income_2024` (CNY/person/year), `employment_2024` (counts and shares), `rd_2024` (above-designated-size industrial R&D), `students_2024`, `health_2024`, `culture_2024.public_libraries`, and `freight_2024` (10k tonnes and tonnes). `census_2020` contains age, education and migration models only; rejected long-form industry/occupation fields stay null.
- Other original economic fields are present but null/empty because no source exists. `growth` and `growth_years` are null; no 2024/2020 per-capita calculation is emitted.
- `energy` reconciles exactly with mapped WRI records at or above 500 MW: `unit: "MW"`, `total`, `by_type`, `sites` and a not-provincial-total note. It does not include MRDS or unselected WRI capacity.
- `land` remains null. `source_ids` distinguishes geometry, historical tables, NBS and WRI where applicable.

Exactly 31 mainland rows have each economic value. Hong Kong, Macau and Taiwan are null in both.

## `cities.json`

An 80-row array sorted by Natural Earth `pop_max` descending. Each row has:

- Unique `id: "ne-<ne_id>"`, display `name`, source English `name_en`, aliases, `full`, and `source_properties` unchanged from the cached feature.
- `coordinates: [lon, lat]`, projected `x`/`y`, and a valid province-owned `cell`. `province_id` and `states` link to the province.
- `population` is Natural Earth `pop_max`, with explicit varying-vintage/source fields. It is not an official current-year population.
- `metro: null` and `place_type: "Natural Earth populated place"`; these are not US CBSAs. Only Beijing has `capital: true`.
- Original City View fields remain: one-cell `footprint`, `counties: []`, `pop_series: null`, five peers, and ranks. City GDP, employment and yields are null because the cache does not contain them.
- `official_city` is optional and present only for reviewed NBS 25-2 joins: six-digit `adcode`, `name`, `year: 2024`, `scope: "administrative_city_including_municipal_counties"`, `gdp_million_cny`, `higher_education_students`, `doctors`, `source_table` and a no-mixed-per-capita note. `source_ids` is `natural_earth_cities` alone for an unjoined point, or adds `nbs_yearbook_2025` for a joined point. Natural Earth identity/population is never replaced by this administrative record.

## `nation.json`

- `country: "CN"`, phase and vintages, `year: 2024` for GDP, `units`, coverage counts, map-compliance notice and data gaps.
- `nation.population` and `nation.gdp` are sums of the 31 covered mainland rows only.
- Five original yield definitions remain. Gold uses `unit: "million_cny"`; primary/secondary employment yields use national NBS control-row counts, not a re-sum of provincial records. Unsupported worker-based yields remain null.
- `official` contains the national NBS control rows for employment, income, freight and census models, plus `nbs_yearbook_2024_sum_31_provinces` for the explicitly separate provincial sum. Provincial sums are not substituted for a published national total.
- `industries: {}` rather than invented industry labels. `coverage` records selected NE cities, reviewed administrative-city joins and total NBS 25-2 source rows.

## `lenses.json`

Twenty full-grid lenses: the seven baseline `gdp`, `population`, `city_population`, `elevation`, `water_depth`, `relief`, `earthquakes`, the Phase 5B `landcover_tree_share`, plus `nbs_gdp_2024`, `year_end_population_2024`, `disposable_income_2024`, `employment_tertiary_share_2024`, `age_60_plus_share_2020`, `college_plus_share_2020`, `migration_outside_share_2020`, `rd_expenditure_2024`, `students_2024`, `health_technicians_2024`, `public_libraries_2024`, and `freight_2024`. Each has group/name/icon/unit/format/scale/domain/ramp/source/description/note/scope and exactly `cols*rows` number|null values.

GDP/population/city estimates, elevation, relief and all official socioeconomic lenses are land-scoped and null on water. Water depth is water-scoped, nonpositive and null on land/no sample. Relief is categorical with four classes and domain [0,3]. Official percentage lenses use 0–1 shares, not percentages 0–100, and are never computed by mixing 2024 with 2020 populations.

The numeric legend has 40 unweighted owned-cell bins. Bands are quantised to 1/80 of the normalised ramp, include finite domain outliers only when an endpoint opens to ±Infinity, and never select null/non-finite values. Categorical values are integer indices into `categories`/`ramp`; fractional, non-finite and out-of-range indices are no-data in formatting, tooltips and selected bands. Numeric display keeps a small nonzero value from rounding to signed or unsigned zero. Legend announcements and category hints report the actual selected owned-cell count. Clearing, Escape, element/window blur and pointer cancellation remove stale band ARIA state. Lens ID and both band endpoints participate in the static-map cache key; minimap thumbnails rebuild from the same current colours.

The quick row contains Terrain plus three unique known lenses in most-recently-used order. Quick row, grouped picker, keyboard cycling, URL restoration and extension selection all use the same promotion rule; corrupt, non-array, duplicate, unknown and over-limit stored values normalize deterministically, and unavailable storage degrades to in-memory recents. The legend keeps the metric's reference year in its name/description and the publication/source vintage in its source line. See `PHASE5X_REPORT.md` for band acceptance and `PHASE5Y_REPORT.md` for registry, formatting, picker/recents, vintage, tooltip and map/minimap acceptance.

`earthquakes` uses `scope: "coverage"`. Values equal the USGS per-cell counts wherever an event exists, including offshore event cells; other original-mask land cells have a true zero; other water is null. Zero means no catalogue event matching the fixed query, not zero hazard. The renderer applies both water and coverage scopes to actual water pixel colours. The contract checker recomputes the entire earthquake lens from `world.china_mask` and `disasters.summary.cell_counts`.

`landcover_tree_share` also uses `scope: "coverage"` and source `worldcover_2021`. Its values are exactly `world.pct.forest`: measured tree-cover shares for the 2,284 cells in the twenty-one-provincial-unit Phase 5W scope and null elsewhere, including the other 12,356 grid positions. It is not a national tree-cover lens and makes no forest-subtype claim.

## `resources.json`

Version 2, `status: "partial_phase_3"`, with `selection`, `types`, `items`, `summary` and source/vintage metadata.

- **WRI:** 4,235 normalized China facilities are filtered to the explicit display threshold `capacity_mw >= 500`; 852 records are emitted. `value === capacity_mw`, in MW. `generation_gwh` has 2013–2019 reported fields and `estimated_generation_gwh` has separate 2013–2017 modelled fields; nulls are retained. Coordinates, capacity year, commissioning year, owner, fuel, source and geolocation caveats are preserved.
- **MRDS:** all 1,053 China deposit/site records are emitted. `value` is always null. IDs, commodities, development/operation/deposit status and `production_size_category` are source attributes, not additive production or proof of an operating mine.
- `summary.national` and `summary.states` contain count/value/unit by displayed type. MW sums cover selected mapped WRI records only, never China/province totals. Mineral additive value is null. The summary note states this limitation.

## `infrastructure.json`

Version 2, `status: "partial_phase_4b"`, with source vintages, rules, class/tier definitions, roads, rail, airports, CAAC join coverage, and throughput-only coastal-port records.

- `roads`: `[cellA, cellB, class, name|null]`; `rail`: `[cellA, cellB, tier]`. Each pair is unique and grid-adjacent. Natural Earth lines are clipped to reviewed province geometry, sampled at 4 km and snapped to hex centres. Road class 0 is source expressway/major highway; rail tier 0 has source scale rank ≤5. These are drawing aids, not navigation, traffic or complete current networks.
- `airports`: OurAirports non-closed China records, excluding names explicitly identifying military bases. Each record has stable source ID, IATA/ICAO, type, coordinates/projected point/cell/province, `elevation_ft` in feet, scheduled-service flag and source links. No FAA enplanement/cargo-pound fields are imported.
- CAAC joins use reviewed IATA mappings checked against OurAirports or a unique source Chinese city+airport-name match with IATA and ICAO. 65 of 263 workbook rows join; all 198 unmatched rows are listed with a reason.
- Joined CAAC fields are `passengers` (passenger journeys, not enplanements), `cargo_tonnes` (cargo and mail metric tonnes) and `movements` (aircraft movements), plus previous values/change percentages and `year: 2024`. Blank workbook cells remain null. Presentation `hub` L/M/S uses 20 million/5 million joined passengers and is not an FAA classification.
- `ports` contains 23 NBS 16-25 named coastal-port records for 2024, plus a separate `port_statistics` national control. Every source value is double-OCR verified in 万吨 and converted exactly to metric tonnes by ×10,000. Printed `list_order` is not a rank. Shanghai is 78,959 万吨 = 789,590,000 tonnes; Ningbo-Zhoushan is 137,709 万吨; Shenzhen is 31,790 万吨; the national control is 1,121,779 万吨, not a required sum of the 23 rows.
- `ports_status: "throughput_only_locations_unavailable"`. Every port has null `rank`, foreign/domestic/import/export breakdowns, state/province, coordinates, projected x/y, cell and point accuracy. `location_status` is `unavailable_not_reviewed`, `port_statistics.reviewed_locations` is 0, and the frontend map model creates zero port glyphs. Commerce provides searchable records and the national control without implying trade value or observed freight routes. The checker rederives every name/value/unit and rejects ranks, fake locations and conversion errors.

## `disasters.json`

Version 2, `kind: "recorded_physical_earthquakes"`, `status: "partial_phase_3"`.

- `query` fixes start `2020-01-01`, exclusive end `2025-01-01`, minimum magnitude 4.5, latitude 17–55 and longitude 72–136. `units` identifies degrees, kilometres and event-published magnitude scales.
- The cached query has 2,641 rows; 851 events whose points fall inside reviewed province polygons are emitted, sorted by time/ID and deduplicated. Event fields include USGS ID/time/year, magnitude/type, depth km, place, coordinates, projected point/cell/province, `event_kind` and source.
- `summary` recomputes total/year/province/cell counts, maximum magnitude and depth range. It does not summarize declarations or impacts.
- `unavailable.declarations`, `losses`, `deaths`, and `fema_equivalent` are all null. The note explicitly distinguishes recorded physical events from disaster declarations, losses, deaths and FEMA semantics.

## `sources.json`

Twenty-two entries: the four baseline IDs, `etopo_china`, `natural_earth_hydro`, `wri_power`, `usgs_mrds`, `natural_earth_transport`, `ourairports`, `caac_2024`, `usgs_earthquakes`, `nbs_yearbook_2025`, `nbs_census_2020`, `datav_cities`, `moe_2026`, `double_first_class_2022`, `mof_defence_2025`, `mva_veterans_2024`, `mca_2023_codes`, `datav_admin_geometry`, and `worldcover_2021`. Baseline files keep `retrieved: null` because the task cache has no recorded timestamp. The 31 preserved DataV city/municipality response files also have `retrieved: null`; their URLs, sizes and hashes are still checked. Phase 5D's admin cache reuses 30 of those province responses byte-for-byte with `reused_from_cache=datav_cities` and null original retrieval; the pre-existing Hebei admin response and three county responses retain their real retrieval UTC. Phase 5E adds 326 real county-parent responses with actual retrieval UTC, content type, request/final URL and SHA-256, yielding 360 available admin responses. Four independently audited 404 parent responses are not cached as data and are explicitly audited as producing no MCA county gap. Other new files have actual retrieval UTC, content type, request/final URL and hashes. The frozen MOE XLS/PDF URLs use the publisher's recorded HTTP endpoints rather than being relabelled HTTPS. Source metadata includes units, vintages, CRS/datums and licence/source caveats. NBS entries also enumerate the exact reviewed JPG inventory and review provenance, including national active-duty appendix tables `fu0101` and `fu0103`. The WorldCover entry records 64 exact selected tile URLs/hashes across the cumulative Phase 5B/5F–5S/5U/5V/5W scope, three frozen S3 index snapshots, EPSG:4326, 10 m source resolution, CC BY 4.0 and the scoped 250 m sampling rule. Phase 5S adds four Yunnan COGs, Phase 5U adds two Beijing COGs and Phase 5V adds three Tianjin/Hebei COGs and Phase 5W adds one Shanxi COG in the external extension tier while 54 selected TIFFs, three index XMLs and the original manifest remain in the unchanged primary tier. Every new request/final URL, UTC retrieval, byte count, SHA-256 and logical cache tier is retained; old tiles are never redownloaded for an additive batch. Both manifests are verified locally. Raw GeoTIFFs are local-only in either tier; source metadata and derived outputs are committed without serializing a host-specific extension path. The Almanac renders these fields.

## `wonders.json` (Phase 4B populated contract)

Version 2, `status: "partial_phase_4b"`, with `sources: ["datav_cities", "datav_provinces", "moe_2026", "double_first_class_2022"]`.

- The only rule is `double_first_class_2022`. The official 2022 PDF contains exactly 147 institution designations in school-code order; it is not an R&D, R1, enrollment or commercial ranking.
- `wonders` contains exactly 143 unique `univ-<MOE institution code>` rows. Every name, institution code, city and province section exactly matches the MOE 2026 ordinary higher-education review, and every discipline list/self-defined flag exactly matches the official designation review. Peking University and Tsinghua University have `self_defined: true` and empty discipline arrays because their official entries say they determine and publish their own disciplines.
- `rank` is always null. `list_order` preserves the 1–147 official school-code order, including gaps for unmapped entries. The UI must not turn this into a numeric rank or top-three award.
- `unmapped_institutions` contains exactly 上海体育学院, 国防科技大学, 海军军医大学 and 空军军医大学. The first differs from the MOE 2026 name 上海体育大学; the other three are military institutions absent from the ordinary-institution list. No renamed/military record is forced into the output. Mapped plus unmapped designations reconcile to 147 unique official names.
- `metrics.city_adcode`, `city`, `schematic_center`, projected `x`/`y`, `cell` and `province_id` recompute from the frozen DataV centre and existing map projection/grid. Non-municipality centres cite `datav_cities`; municipality centres come from the existing baseline `datav_provinces` response and cite it directly.
- Every `metrics.point_accuracy` explicitly says the point is a schematic DataV city/municipality centre and **not a campus/institution coordinate**. These points cannot be used as campus geolocations. Hebei Industrial University remains a reviewed cross-province example: MOE province section 河北省, location 天津市, mapped province `120000`.
- Per-institution and national `rd_usd`, `r1`, and `enrollment` are null. `unavailable.campus_coordinates`, `rd_expenditure`, `r1`, and `enrollment` are null. No values are inferred from the NBS aggregate student/R&D tables.
- `national.count == 143`, `national.unmapped == 4`, and the note/rule text preserve both the designation-not-ranking and schematic-centre-not-campus caveats.
- The Culture advisor provides search and map links for all 143 records and lists all four unmapped names. Map glyphs, tooltips and click panels use the same source semantics. The checker rederives identities, disciplines, centres, projected positions, source IDs and unavailable fields; tamper tests prove it rejects rank/R&D/campus substitutions.

## `admin_areas.json` (Phase 5E nationwide prefecture/county contract with explicit gaps)

Version 2, `status: "partial_phase_5e"`, with sources `mca_2023_codes` and `datav_admin_geometry`.

- The official MCA HTML is parsed independently and exactly matches the prepared 3,209-row CSV. Unique codes have preliminary suffix classes 34 province/333 prefecture/2,842 county. Every production feature additionally requires exact normalized DataV adcode/name/level/parent agreement and valid nonempty Polygon/MultiPolygon geometry with finite in-range coordinates, closed rings and at least three distinct vertices.
- Coverage is exactly **333/333 MCA prefectures** and **2,819/2,842 verified county-level features**. The 23 missing new adcodes are listed in `audit.missing_counties`; all 23 independent `<adcode>.json` acquisition attempts returned HTTP 404, and no old-code geometry is renamed to fill them. The 25 old/non-target source records are listed in `audit.unexpected_source_records` and are absent from output. Province rows themselves are not emitted as counties. `world.county` remains `-1`, `world.counties` remains empty and statistical `counties.json` remains empty.
- The source audit covers 31 province-level and 333 county-parent inventories. There are 329 available parent responses plus four independently audited 404 responses (Dongguan, Zhongshan, Danzhou, Jiayuguan) that produce no MCA county gap. The resulting 360 frozen files contain 3,177 raw records: 3,152 accepted output features plus 25 exclusions. `target_failures`, `county_crosswalk_failures` and `geometry_failures` are empty.
- Thirty DataV `city` records (Henan 1, Hubei 4, Hainan 15, Xinjiang 10) are MCA county-level province-administered units. Their output preserves `source_level=city`, normalized `level=county`, raw `mca_name` with the terminal `*`, normalized place name, province parent and `crosswalk=province_administered_mca_county`; they never enter the 333-prefecture set. The 86 direct-municipality districts have province parents and full province+county paths. Ordinary counties have province+prefecture+county paths.
- Every selected source polygon/ring/vertex is projected with shared China Albers and rounded to 0.01 km without simplification. The 3,152 features contain **1,111,258 source vertices, 5,362 polygons and 5,372 rings**, and retain geometry type, counts, source file/hash, center/centroid, full parent path and bounds. The original Phase 5D subset remains exactly 376 features/150,736 vertices and the original Phase 5C six-scope subset remains 78 features/24,387 vertices.
- `cell` is a representative grid cell only, never ownership, full coverage or area. Production has 3,151 representative cells and one no-cell row: Sansha (`460300`) has `cell=null`, `representative_cell_semantics="no_grid_cell_inside"`, and all 599 vertices retained. Its x/y still identify the DataV representative point; no fake cell or replacement point geometry is created. Every real geometry can still be framed and selected.
- Population, GDP, land area/density and land cover are null per feature and in `unavailable`. No statistic is inferred from geometry. `national_county_coverage` is null.
- Dynamic search supports Chinese names, adcodes and full parent paths; existing English Natural Earth city search and City View remain integrated. Explorer exposes all 333 prefecture and 2,819 county rows without a display cap, with correct parent paths and no fabricated numeric metric. Selection clears other state, frames `geometry_bbox`, draws the actual outline and opens the source/adcode/level/crosswalk/vertex record. Direct canvas clicks choose the smallest containing county/prefecture geometry after site/city/layer priorities. Nanjing/Ningbo admin details still link to the protected Natural Earth City View. The checker rederives every mapping, projected vertex, representative cell, bound, coverage count and null field.
- Rendering uses viewport LOD: the national view draws 333 prefecture outlines rather than 1.1 million county vertices on every frame; at scale ≥1.35 it draws only viewport-intersecting county outlines. All 3,152 real Path2D objects remain available for picking, and the selected geometry is always drawn independently. Dataset counters distinguish loaded areas, drawn outlines and drawn county outlines.
- DataV is demonstration geometry, not approved standard-map evidence or official surveying. Public production use still needs approved standard-map data and applicable review.

## `land_cover.json` (Phase 5V additive Tianjin/Hebei raster and two-tier cache contract)

Version 17/status `partial_phase_5v`, source `worldcover_2021`, reference year 2021, EPSG:4326 and 10 m source pixels.

- Scope is exactly Beijing/Tianjin/Hebei/Shanghai/Jiangsu/Zhejiang/Anhui/Fujian/Guangdong/Guangxi/Hainan/Henan/Hubei/Hunan/Jiangxi/Shandong/Chongqing/Sichuan/Guizhou/Yunnan province polygons. Sixty-three official v200 tiles are required. Selected tile bytes total 4,931,446,224. This remains scoped coverage, not national land cover.
- The immutable primary tier contains 54 selected TIFFs, three index XMLs and its manifest: 58 files, 4,185,470,937 actual bytes and 4,184,751,903 selected bytes under the unchanged 4 GiB budget. The extension tier contains four Yunnan TIFFs, two Beijing TIFFs, three new Tianjin/Hebei TIFFs and its own 4,577-byte manifest: ten files, 746,698,898 actual bytes and 746,694,321 selected bytes under a separate 1 GiB budget. Combined actual cache bytes are 4,932,169,835 under a fixed 5 GiB total budget. The primary tier wins; both tiers and manifests are verified, including tamper and duplicate-content-conflict handling.
- `CHINACIV_WORLDCOVER_EXTENSION` names the actual external `worldcover_2021` directory. Its default is repository sibling `../chinaciv-external-cache/worldcover_2021`. Run `python3 -m pipeline process worldcover_2021` online only when extension objects are absent, then `python3 -m pipeline all --offline` and `python3 -m pipeline check`. Production JSON records logical locations and relocatable rebuild instructions, never a host-specific absolute extension path.
- Tianjin's complete source geometry retains **2 polygons, 2 rings and 254 vertices**; Hebei retains **4 polygons, 4 rings and 1,137 vertices**. Neither is cropped for download convenience. Exact theoretical-grid intersection produces four Tianjin tiles and eight Hebei tiles, all published in the frozen 2,651-tile official inventory. Only `N39E111`, `N42E114` and `N42E117` are new cache objects, all in the extension tier. Their exact index sizes are 85,843,217, 37,884,850 and 67,082,677 bytes; actual SHA-256 values are `55f74da5eb676d03dc53908b51bd93268d472324d83f77b84a6746ee88a09552`, `a1e624e3c1bb96377f830a0ff0680085a52fb69cdbd283aaf8a896f8f548763f` and `b2cfc7c487fd8165fa992751e7f0df733878a92767360b7364cffb1e20a136b0`. The other five batch tiles are reused from the two existing tiers. There are no Tianjin/Hebei unpublished/no-data tiles. All 60 previous selected TIFFs and all 58 primary files remain unchanged.
- The production rule samples source pixel centres whose global row/column indices are divisible by 25, nominally 250 m spacing. Equal sample-count shares are an approximate area proxy, not geodesic polygon area, a full 10 m census or administrative-city area. Current totals are **68,262,884 valid samples, 68,272,298 matched samples and 9,414 no-data samples**. Source 0 is excluded from valid denominators.
- Exactly **2,188 cells** have valid samples: 2,032 original-mask land and 156 water cells. Tianjin's batch has 15 cells/291,424 valid samples and Hebei's has 175/4,553,934. Thirty-four new-scope cells overlap Phase 5U and 13 are shared by the new batches, producing **143 net-new cells**. The other **12,452 cells** retain null cover/pct. Ten no-data-only cells retain real matched/no-data counts; ocean/no-data never becomes measured zero.
- Every Phase 5B/5F–5U batch cell-map hash remains exact. The 2,045-cell combined Phase 5U baseline is `386043569b6ff79e4e24ae340651964cfb545fa32518c6a8271915d272525c70`; all earlier combined hashes are also rederived. All 60 old selected tile hashes are independently rechecked.
- `batches.phase5v_tianjin` and `batches.phase5v_hebei` have cell-map SHA-256 values `dee4a86ce245a723ee5c1c663ed5f0117e6928f7d1d826509e8268dd67d5039d` and `4c1b73fc15328e1f3e7282ece551187a22d2a1f567924d52c1cc9bcddfb1c0d0`. Current total cell-map SHA-256 is `f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb`. Every total cell's class counts and matched/no-data accounting equal the exact sum of all eighteen batch contributions across 14,640 grid positions.
- Every cell records counts/shares, dominant class, renderer cover and `pct`; counts/shares recompute exactly. `pct.pasture` is null, forest subtypes are unavailable, and permanent water 80 does not replace ETOPO/Natural Earth semantics. `world.cover`, numeric `world.pct` and `landcover_tree_share.values` match the cell records with null outside coverage. DataV GCJ-02/ESA WGS84 alignment remains an explicit caveat.
- Tianjin uses existing Natural Earth `ne-1159151381`, reviewed admin-city join 120000 and cell 6189, with **38,916 valid samples and tree share 0.03654024**. Shijiazhuang uses `ne-1159149907`, reviewed 130100 and cell 6672, with **38,325 valid samples and tree share 0.06645793**. Tangshan `ne-1159147045` and Handan `ne-1159149909` retain unreviewed joins. Heping 120101 has a direct 120000 parent; Changan 130102 follows 130102→130100→130000. Seven Tianjin/Hebei cells independently recompute from direct source pixels, including matched/no-data, class cross-tab and cell ownership. Beijing's historical batch remains 38,203 samples at cell 5943; Hebei adds 1,133 real samples, so the merged Beijing city cell has 39,336 samples/tree share 0.21057047.
- Nanjing, Ningbo, Kunming, Guiyang, Sichuan, Chongqing, Haikou, Sanya, Sansha, Taiwan 710000 and South China Sea geometry protections remain intact. Sansha has `cell=null` and `land_cover=null`; Taiwan's land cover remains null. Ningbo–Zhoushan port location remains null and trade remains `empty_phase_1` with no routes/zones. Admin coverage remains 333/333, 2,819/2,842 and 23 gaps; statistical/world county arrays remain empty. Rail freight OD remains unavailable.
- Phase 5V uses the shared `--phase 5v` browser/fixture/offline entries while all fifteen previous land-cover compatibility entries remain registered. Four quality-90 JPEGs are written only after all 71 browser assertions pass, with double-capture final-frame equality, independent JPEG decode/hash/nonuniformity audit and desktop/mobile dimensions. The 2026-12-01T21:43:18+00:00–2026-12-01T23:00:37+00:00 offline audit exited 0 with 16 PASS / 0 FAIL; all 40 JSON outputs and every protected cache/input comparison were byte-identical. Audit SHA-256 is `9dd97249e7b8538a755f885ab9c77bbec05c77cf9275d848a7dbc3eafd45810f`. See `PHASE5V_REPORT.md` for the observed commands, counts and JPEG hashes.

## `land_cover.json` (Phase 5W additive Shanxi raster and two-tier cache contract)

Version 18/status `partial_phase_5w`, source `worldcover_2021`, reference year 2021, EPSG:4326 and 10 m source pixels. The exact scope contains twenty-one provincial units, adding only Shanxi 140000 to Phase 5V; it is not national coverage.

- The immutable primary tier remains 54 selected TIFFs, three index XMLs and its manifest: 58 files, 4,185,470,937 actual bytes and 4,184,751,903 selected bytes under 4 GiB. The extension tier contains ten TIFFs and its 5,086-byte manifest: eleven files, 871,886,348 actual bytes and 871,881,262 selected bytes under 1 GiB. Combined actual cache bytes are 5,057,357,285 under the fixed 5 GiB total budget. `CHINACIV_WORLDCOVER_EXTENSION` names the actual external `worldcover_2021` directory; production JSON never serializes its host absolute path.
- Shanxi retains the complete **1-polygon/1-ring/468-vertex** source geometry. Exact theoretical-grid intersection produces seven tiles, all published in the frozen 2,651-tile inventory. Only `N36E108` is newly cached, in the extension tier: 125,186,941 bytes, SHA-256 `dced9fe500a2c0575a859857a25119ffe64bf8da2321cefc96c02b8144759fe3`. The other six are verified primary/extension reuse. There are no unpublished theoretical Shanxi tiles.
- Current totals are **71,950,435 valid samples, 71,959,849 matched samples and 9,414 no-data samples**. Exactly **2,284 cells** have valid samples: 2,128 original-mask land and 156 water cells; **12,356 cells** remain null. The Shanxi batch has 127 cells/3,687,551 valid samples, 3,687,551 matched and 0 no-data. It overlaps Phase 5V at 31 valid cells and adds 96 net-new cells.
- `batches.phase5w_shanxi` cell-map SHA-256 is `1295a7ffd8b5022aa3f6614668584cf56c6a1d8f1986a5846c12555a222aeaa9`; the current total cell-map SHA-256 is `c395dcbf7b64714e89b55e8b46c4d6113bc006032a18fc18bc71dd03e941a0fe`. Every total cell's class counts and matched/no-data accounting equal the exact sum of all nineteen batch contributions across 14,640 grid positions. The Phase 5V 2,188-cell baseline remains `f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb`; all eighteen complete historical batch objects and all 63 old TIFF hashes are independently frozen and rechecked.
- The 250 m rule, no-data 0 exclusion, class shares, null-only/no-data cells, `pct.pasture=null`, permanent-water semantics and DataV GCJ-02/ESA WGS84 caveat are unchanged. `world.cover`, numeric `world.pct` and `landcover_tree_share.values` match the cell records, with null outside real coverage.
- Taiyuan uses existing Natural Earth `ne-1159151365`, reviewed 140100 and cell 6668, with **38,394 valid samples and tree share 0.29931760**. Datong uses `ne-1159146991`, no reviewed join and cell 5937, with **39,466 valid samples and tree share 0.02576902**. Xiaodian 140105 follows 140105→140100→140000; Pingcheng 140213 follows 140213→140200→140000. Multiple Shanxi-owned cells and a real shared-grid cell independently recompute from direct source pixels, including class cross-tab, matched/no-data, distinct pixels and ownership.
- Nanjing/Ningbo IDs, Taiwan 710000 null cover, South China Sea geometry, Sansha null representative cell, admin/county coverage and all non-land-cover production semantics remain protected. Shared `--phase 5w` registration preserves all sixteen previous compatibility entries. Four quality-90 JPEGs are written only after all 74 browser assertions pass and undergo independent decode/hash/final-frame/dimension/nonuniformity audit. See `PHASE5W_REPORT.md` for measured commands, counts, offline audit and JPEG hashes.

## `military.json` (Phase 4B national-only populated contract)

Version 2, `status: "partial_phase_4b"`, with sources `mof_defence_2025`, `mva_veterans_2024`, and `nbs_census_2020`.

- `national.defence_expenditure` preserves the MOF **2025 national general public budget** row: unit 亿元, budget 18,121.19, final 18,106.23, final million CNY 1,810,623, budget execution 99.9%, previous-final ratio 107.1%, final-accounts status and 2026-09-16 publication. It is not added to a central-government table or allocated to provinces.
- `national.veterans` preserves the MVA article's national **approximate** 39,000,000 people with `approximate: true`; methodology/registry coverage are null. It is not an exact census/register total or a province/county series.
- `national.active_duty_census_2020` is national-only at standard time `2020-11-01 00:00`, unit people. Published controls are total 2,000,000, male 1,923,562 and female 76,438. Forty-four age rows plus the total row have 135 double-verified total/male/female cells; every age row reconciles by sex and all rows sum to the controls. Seven education categories plus the total have eight double-verified cells and sum to 2,000,000. Published row order is explicit and does not rely on alphabetically sorted interim JSON keys.
- `components`, `installations`, and `ranges` are empty; `states` and `cities` are empty objects. These do not mean zero bases/ranges/personnel. `unavailable` keeps installations, ranges, province/city personnel, provincial defence contracts, county veterans and active-duty ethnicity null. No geolocation, duty station or inferred personnel distribution is emitted.
- The Military advisor displays only these national public aggregates and their caveats. The checker rederives every value and rejects fake installations, nonnull unavailable fields and altered MOF/census rows.

## Honest optional/WIP contracts

Every remaining empty file has `status: "empty_phase_1"`, a Chinese note that empty does not mean zero, and no US records.

- `counties.json`: `vintage`, `fields`, `columns`, `rows: []`; the schema remains loadable without relabelling provinces.
- `military.json` is **not empty** in Phase 4B; its national-only aggregate contract is described above, while its map arrays remain empty and are not zero.
- `trade.json`: empty zones/routes/modes/commodities/units; null vintage/year. Freight OD is unavailable, not zero.
- `wonders.json` is **not empty** in Phase 4B; its populated designation contract is described above.
- `citizens.json` and `districts.json` are **not empty** in Phase 4A; they have separate populated contracts described below. The generic optional builder cannot replace them with empty legacy output.

Shale polygons and operating-mine production are absent rather than zero-filled. Military installations/ranges remain unavailable; explicitly named military OurAirports records are not repurposed as an installations layer.

## `citizens.json` (Phase 4A populated contract)

Version 2, `status: "partial_phase_4a"`, `geography: "province_only"`, `sources: ["nbs_census_2020"]`.

- `provinces` contains exactly the 31 mainland province IDs. Each row is labelled `geography: "province"` and mirrors the corresponding state's `census_2020` age/education/migration model. No province value is relabelled as a city or county observation.
- `national` contains the same three models from the official national control row. `cities` and `counties` are `{}`; `unavailable` explicitly records city/county observations and rejected long-form industry, occupation and commute data. `rejected_tables` is `A0103`, `B0404`, `B0406`.
- `groups` enumerates age, nine education categories and migration categories. Counts/shares sum to the same published total, and coverage gaps remain null rather than borrowed values.

## `districts.json` (Phase 4A populated contract)

Version 2, `status: "partial_phase_4a"`, `year: 2024`, `sources: ["nbs_yearbook_2025"]`.

- `cities` exactly matches the set of `official_city` joins in `cities.json`. Each row preserves adcode/name/scope and an `indicators` object with GDP in million CNY, higher-education students and doctors.
- `districts: []`, `badge: null`, `emp: null`, `avg_pay: null` and `top: []` are mandatory for every row: administrative indicators do not become employer-location jobs, LQ, specialization districts or badges. `pending_reason` explains the boundary.
- `catalog` and `industries` are empty, `national` and `counties` are empty, and `unavailable` names employer-location jobs, location quotients, district badges and city footprints.
- `unmapped_official_rows` contains the three reviewed NBS 25-2 source rows (Lhasa, Xining and Yinchuan) that have no selected NE-city join. Mapped plus unmapped rows equal the NBS source inventory; no duplicates or overlap are allowed.

The frontend keeps the original lazy/eager loading, extension registration, City View, Advisors + Explorer, art gallery, trailer maker, sharing, URL state and packaging paths. Missing-data destinations render explicit explanations instead of US sample metrics.
