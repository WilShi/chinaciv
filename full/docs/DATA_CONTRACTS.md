# ChinaCiv data contracts through Phase 5N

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
- `cover` and the numeric `pct` arrays are null outside the verified Shanghai/Jiangsu/Zhejiang/Anhui/Shandong WorldCover scope, never measured zero there. Inside the 401 covered cells they come from the summed Phase 5B/5F/5G class shares in `land_cover.json`; `pct.pasture` remains null because WorldCover has no separate pasture class. `world.land_cover` publishes the exact scope, tile/sample/cache totals, CC BY 4.0 attribution and `partial_phase_5g` status; `physical.land_cover_status` is `partial_phase_5g_shanghai_jiangsu_zhejiang_anhui_shandong`.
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

`earthquakes` uses `scope: "coverage"`. Values equal the USGS per-cell counts wherever an event exists, including offshore event cells; other original-mask land cells have a true zero; other water is null. Zero means no catalogue event matching the fixed query, not zero hazard. The renderer applies both water and coverage scopes to actual water pixel colours. The contract checker recomputes the entire earthquake lens from `world.china_mask` and `disasters.summary.cell_counts`.

`landcover_tree_share` also uses `scope: "coverage"` and source `worldcover_2021`. Its values are exactly `world.pct.forest`: measured tree-cover shares for the 401 Shanghai/Jiangsu/Zhejiang/Anhui/Shandong cells and null elsewhere. It is not a national tree-cover lens and makes no forest-subtype claim.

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

Twenty-two entries: the four baseline IDs, `etopo_china`, `natural_earth_hydro`, `wri_power`, `usgs_mrds`, `natural_earth_transport`, `ourairports`, `caac_2024`, `usgs_earthquakes`, `nbs_yearbook_2025`, `nbs_census_2020`, `datav_cities`, `moe_2026`, `double_first_class_2022`, `mof_defence_2025`, `mva_veterans_2024`, `mca_2023_codes`, `datav_admin_geometry`, and `worldcover_2021`. Baseline files keep `retrieved: null` because the task cache has no recorded timestamp. The 31 preserved DataV city/municipality response files also have `retrieved: null`; their URLs, sizes and hashes are still checked. Phase 5D's admin cache reuses 30 of those province responses byte-for-byte with `reused_from_cache=datav_cities` and null original retrieval; the pre-existing Hebei admin response and three county responses retain their real retrieval UTC. Phase 5E adds 326 real county-parent responses with actual retrieval UTC, content type, request/final URL and SHA-256, yielding 360 available admin responses. Four independently audited 404 parent responses are not cached as data and are explicitly audited as producing no MCA county gap. Other new files have actual retrieval UTC, content type, request/final URL and hashes. The frozen MOE XLS/PDF URLs use the publisher's recorded HTTP endpoints rather than being relabelled HTTPS. Source metadata includes units, vintages, CRS/datums and licence/source caveats. NBS entries also enumerate the exact reviewed JPG inventory and review provenance, including national active-duty appendix tables `fu0101` and `fu0103`. The WorldCover entry records thirty exact tile URLs/hashes (seven Phase 5B and successive 2/3/3/4/4/2/1/4 additions in Phases 5F/5G/5H/5I/5J/5K/5L/5M), three frozen S3 index snapshots, EPSG:4326, 10 m source resolution, CC BY 4.0 and the scoped 250 m sampling rule. Every new request/final URL, UTC retrieval, byte count and SHA-256 is retained; old tiles are never redownloaded for an additive batch. Raw GeoTIFFs are local-only; the manifest and derived outputs are committed. The Almanac renders these fields.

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

## `land_cover.json` (Phase 5N additive scoped raster contract)

Version 10/status `partial_phase_5n`, source `worldcover_2021`, reference year 2021, EPSG:4326 and 10 m source pixels.

- Scope is exactly Shanghai/Jiangsu/Zhejiang/Anhui/Fujian/Guangdong/Guangxi/Henan/Hubei/Hunan/Jiangxi/Shandong province polygons, selected through exact polygon-rectangle intersection rather than bbox-only matching. Thirty-three official v200 tiles are required; their URLs, byte counts and SHA-256 values are frozen in the manifest. Total selected tile bytes are 2,989,896,090; total cache bytes including three index XML files and the manifest are 2,990,604,460, below the 4 GiB hard budget. Phase 5N adds only Guangxi and `N21E105`, `N24E102`, `N24E105` (382,386,954 bytes combined), while all thirty old source GeoTIFFs and all three old index XML files remain byte-identical. The Guangxi batch reuses cached `N21E108`, `N21E111`, `N24E108` and `N24E111`.
- The production rule samples source pixel centres whose global row and column indices are divisible by 25, nominally 250 m spacing. Equal sample-count class shares are an approximate area proxy, not geodesic polygon area or an exhaustive 10 m census. There are 38,367,980 valid samples, 38,370,850 matched samples and 2,870 no-data samples in the selected province scope. Source 0 is excluded from valid denominators; it is not a measured class zero.
- Exactly 1,251 grid cells have valid samples: 1,152 original-mask land cells and 99 water cells. Province-owned counts are Shanghai 4, Jiangsu 62, Zhejiang 66, Anhui 84, Fujian 75, Guangdong 111, Guangxi 148, Henan 101, Hubei 118, Hunan 132, Jiangxi 101 and Shandong 100; other covered cells are water/unowned or outside a same-province owner. The other 13,389 cells have no valid sample and keep null cover/pct. Two no-data-only cells are included in that null group while retaining their real matched/no-data counts. Province coverage and tile/sample counts are published explicitly and are not a national claim.
- `batches.phase5b_jiangsu_zhejiang` exactly preserves 192 cells/4,588,441 samples with cell-map SHA-256 `557483f05201b155025045aaeaf6d662006ed5e35bf82ec19cdd1bcd179a8468`. Phase 5F has 134 cells/3,252,912 samples and `d2c3ed204d45f2a5f4710357fb0e110c5d57a4040654254b1b4dd89cd1995e71`; the 282-cell 5F state is `e9b31dacde9cf9e0ce0008e1738e84154d1c476f0d1e6246ab4dd6c09c998468`. Phase 5G has 135 cells/3,651,571 samples and `8b4a9ae99861ccef95d13334170af1f37b1979964d9a89664aff4b1096f520b8`; the 401-cell state is `d56f6f51d8cfafa20f236d897ab5f74de1856236ee32e343336ea552c9f15b0a`. Phase 5H has 138 cells/3,516,230 samples and `65a5f002e3dcf462df401469c7e0e9c26fcf3d4c8daf431b3246970587e45b4c`; the 524-cell state is `83de3383aab8c477fdc7e0a8816f8afdd0211b01cc00b470716187e382529400`. Phase 5I has 106 cells/2,590,293 samples and `ae50677d74289ac8c72886f65f6e823d3a357db02d1d1be2c6d82b5b5ef15915`; the 602-cell state is `96b9c620cfce833dd5b522ace85eba176e6dd8e5979e03f59d9a473d884d1a16`. Phase 5J has 137 cells/3,718,862 samples and `1c0605cc412527cb0c36d87e1bc9ec2701e51a1c07ccea4ced39ace68623cd71`; its 707-cell combined state is `670e8c772b8b6ac16a2d4e580a39339e3114c70a659273deb28392db8eba912c`.
- `batches.phase5k_hubei` contains 155 cells/4,047,096 samples with cell-map SHA-256 `9788a3a9954163de5a0e5415c4c9aee7bf6be204c5dee84245eba1a28df7eb2c`; the historical 829-cell Phase 5K combined state is `f414576aa75f3804008735da349519e885d18b24b3ef200af5fd37a5477a08d7`. `batches.phase5l_hunan` contains 173 cells/4,465,959 samples with cell-map SHA-256 `238bdb854064a67af10bb148dbf49ac82de03212bb0ec512b5c1faf21c46a953`; the historical 966-cell Phase 5L combined state is `d8a1ec5dbd2a46c7ce904d528f0134e291efc4b63191ad8d7e228d5faa27412a`. `batches.phase5m_guangdong` contains 159 valid cells/3,687,944 valid samples plus 3,690,814 matched samples, 2,870 no-data samples and two no-data-only cells, with cell-map SHA-256 `ce328271b8e17dfe5bc4b61b9f0f8a8d510c2848cdb78cd1fdf589aa05af36b6`; the 1,094-cell Phase 5M combined state is `52bdff104f587df8352decf552768f32b6a47b8138bf83118040913625aeb870`.
- `batches.phase5n_guangxi` contains 191 valid cells/4,848,672 valid and matched samples, zero no-data samples and zero no-data-only cells, with cell-map SHA-256 `6a641214f60a276af6fa73f47656434a7c4d78f4b6342eae7e23a1a830baf43f`. Thirty-four Guangxi valid cells overlap the Phase 5M scope, so current total coverage grows by 157 rather than 191. Current total cell-map SHA-256 is `ca346a461a4d1703906dccb5a453f00aa805b5a6ec3c254a1f39b3c904ec4d7a`. Every total cell's class counts and matched/no-data accounting must equal the exact sum of all ten batch contributions across all 14,640 grid positions.
- Every cell records class counts/shares, dominant class, renderer cover and `pct`. Counts sum to valid samples and shares recompute from counts. Source class 0 is no-data and excluded from denominators; class 80 remains source permanent water and does not replace ETOPO depth or Natural Earth lake semantics. `pct.pasture` is null and tree symbols are generic mixed canopy rather than an unsupported forest subtype. No-data-only cells 12657 (849 matched/no-data) and 12780 (2,021 matched/no-data) retain real counts with null valid/cover/pct.
- `world.cover` and numeric `world.pct` match the cell records exactly, with null outside coverage. `landcover_tree_share.values` matches `world.pct.forest`. The checker independently rereads source pixels for representative cells and rejects altered counts, class mappings, fake uncovered zeros and coverage claims.
- The Land advisor, City View context, tooltips and source-backed terrain symbols display the same scope and caveats. Nanning, Hechi and Liuzhou join all twenty previous city anchors. Nanning is `ne-1159151323`/reviewed 450100/cell 12273/32,832 valid samples/tree share 0.5693226; Hechi is `ne-1159139657`/no reviewed admin-city join/cell 11540/33,341/tree share 0.79496715; Liuzhou is `ne-1159146879`/no reviewed admin-city join/cell 11665/33,239/tree share 0.57080538. All three are independently recomputed from source pixels. Explorer separately verifies real Nanning 450102→450100→450000, Hechi 451202→451200→450000 and Liuzhou 450202→450200→450000 paths without conflating unreviewed Natural Earth points with admin-city joins. Nanjing remains `ne-1159151385`/320100/cell 8635/35,721 samples/tree share 0.36692702; Ningbo remains `ne-1159149925`/330200/cell 9373/34,859 samples/tree share 0.56349865. The two Land lens buttons retain the existing `adv-lensbtn` treatment and require measured endpoint contrast at least 5.53:1 in desktop and mobile Chromium, without redesigning unrelated UI.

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
