# ChinaCiv full-version parity checklist

Audit date: 2026-11-26. Scope: `reference/usaciv-full/usaciv` (“the reference”) and the root ChinaCiv MVP. This is an implementation and acceptance checklist, **not a report that the full version exists or that these checks have passed**.

Path shorthand below: `R/ = reference/usaciv-full/usaciv/`; `M/ = the current MVP repository root`. During the staged build, proposed test/browser paths are under `full/`; they must remain runnable after promotion.

## 1. How to use this checklist

- Every box starts unchecked. A full-version box may be checked only when its **data, behavior, automated check, and real-browser check** all pass together. A button, empty panel, HTTP 200, or screenshot alone is not parity.
- **MVP-PASS**: the small MVP has useful verified behavior to preserve, but the full reference behavior still needs integration. **PARTIAL**: only some semantics exist. **MISSING**: no corresponding full feature. **NEW PUBLIC DATA**: the cached MVP cannot honestly supply the production content; acquire and cache a real, documented public source first.
- `NEW PUBLIC DATA` never licenses demo numbers, random fills, renamed US values, invented Chinese translations, fabricated citations, or guessed military details. An unavailable row stays `null`, with a visible reason. Where the specification permits an honest empty state, the shell and explanation can ship, but the data-backed parity box remains unchecked.
- US reference data are behavioral evidence only. Do not copy `R/web/data/*.json` into China production data.
- Art-test fixtures may use explicitly synthetic geometry in `dev/` and tests, as the reference gallery does. They must be labelled synthetic, must never enter production `web/data`, and must never be cited as real places or measurements.
- Preserve the MVP’s stricter economic rule: **do not divide 2024 GDP by 2020 census population**. Add per-capita GDP only after acquiring a documented compatible population denominator; otherwise show `null` and the vintage conflict.
- China administrative levels must be explicit: province-level, prefecture-level, county-level, city-proper/urban-area, and metropolitan region are not interchangeable. Use stable public IDs and reviewed crosswalks; never relabel the 34 provinces as counties or the 80 Natural Earth points as official metro areas.
- Public deployment still needs approved standard-map data and applicable Chinese map review/compliance. DataV’s geometry remains a technical demonstration, not an official surveyed boundary.

### Existing MVP evidence and limits

The current cache has exactly four immutable inputs: `M/data/raw/china_provinces.geojson`, `M/data/raw/natural_earth_cities.geojson`, `M/data/raw/List_of_Chinese_administrative_divisions_by_GDP.html`, and `M/data/raw/List_of_Chinese_administrative_divisions_by_population.html`. They produce only `M/web/data/{provinces,cities,hexes,sources}.json`.

Observed generated content: 34 named province-level features plus `100000_JD`; 31 mainland GDP/population values; Taiwan, Hong Kong and Macau `null` in both economic series; 80 selected Natural Earth places; 5,868 hex centres at nominal radius 25 km. Exact regression anchors are Guangdong GDP `14148890` million CNY, Jiangsu GDP `13669690`, Guangdong 2020 population `126012510`, Shandong `101527453`. Existing proof is in `M/tests/test_pipeline.py`, `M/docs/VERIFICATION.md`, and `M/docs/browser-report.json`; it covers the MVP, not the features below.

Current MVP contracts worth preserving:

- `provinces.json`: `{schemaVersion,sourceIds,units,vintages,features[]}`; features carry `id/adcode/kind/mainland/nameZh/nameEn/gdp2024/population2020/geometry/insetGeometry/bbox/fullBbox/label/sourceProperties/sourceIds`. GDP is million CNY, population is people, projected coordinates are km.
- `cities.json`: `{items[],selection,sourceIds,units,vintages}`; each item has a unique `ne-*` ID, `coordinates`, projected `point`, `provinceId`, Natural Earth `populationEstimated` (`pop_max`), `populationMin`, `scalerank`, `featureClass`, reviewed-name flag, and original `source` properties. This is **not** a current official city or metro statistical dataset.
- `hexes.json`: `{items[],nominalSizeKm,nominalCellAreaKm2,definition,sourceIds,units,vintages}`; each item is `{id,provinceId,x,y}`. Centres are point-in-polygon associations, not clipped land-area measurements.
- `sources.json`: four entries with URL, cache path, SHA-256, vintage and caveat. `retrievedAt` is honestly `null`; do not backfill a guessed date. A full bibliography must add license, file size and per-file provenance without discarding that uncertainty.

### Shared acceptance harness

Every section should add named automated tests plus Playwright scenarios, not only manual notes.

1. **Contracts:** strict JSON (`allow_nan=False`), schema/version, finite numbers, units, vintages, source IDs, stable IDs, cell ranges, referential integrity, and `null`-versus-zero tests. Recalculate derived values from cached inputs and check deterministic builds twice, byte for byte.
2. **Browser:** run a real pinned Chromium through local HTTP; assert visible text and canvas/SVG state, exercise mouse, keyboard and touch emulation, capture screenshots, and fail on uncaught errors, unhandled rejections, failed required requests, or unexpected runtime network calls. Also run current Safari/WebKit and Firefox for core browsing; use a WebCodecs-capable Chromium for trailer encoding.
3. **Visual checks:** use the same real art modules in gallery and app. Assert nonblank/nonuniform pixels and representative samples; maintain reviewed pinned-Chromium image baselines for important scenes. Do not use screenshots to certify numerical accuracy—cross-check the underlying records.
4. **Responsive matrix:** at minimum 1440×900 desktop, 1024×768 with a dock, 390×844 and 844×390 touch, DPR 1 and 2, portrait/landscape, keyboard-only, and `prefers-reduced-motion: reduce`. Check 200% zoom and Chinese font fallback; no control may become unreachable.
5. **Honesty fault injection:** missing optional file, malformed JSON, null row, suppressed/lower-bound value, zero as a real measurement, unknown ID, offline operation, and unsupported codec. The UI must distinguish zero, unknown, unavailable, not-selected, and loading.
6. **Evidence:** save test logs, browser assertion reports, console/request logs, screenshots, and—when relevant—MP4/audio metadata. Never record an unrun proposed check as passing.

---

## 2. Base map, rendering, art, and navigation

### 2.1 Geography, projection, hexes, and map state

- [ ] **MVP-PASS / PARTIAL — Complete China geometry and coherent shared grid.**  
  **Reference:** `R/pipeline/core/{geo,hexgrid}.py`, `R/pipeline/build/world.py`, `R/web/js/{hex,world,camera}.js`, `R/web/js/render/map.js`; `R/docs/DATA_CONTRACTS.md §world.json`: `grid={radius,cols,rows}`, map-km bounds, per-cell arrays indexed `row*cols+col`, pointy-top odd-r neighbours, `owner=-1` water / `-2` foreign / `>=0` admin index.  
  **China behavior:** preserve all 34 named features and `100000_JD`, the China Albers parameters, every polygon/ring/vertex, and the separate-scale South China Sea/remote-geometry inset. If adopting the reference cell-array contract, build a reviewed China `world.json` with province/adcode mapping and consistent cell ownership; do not reuse US bounds or projection. Retain the existing 25 km nominal radius and document approximation.  
  **Automated:** `test_china_world` checks 34+boundary inventory, adcode/name mapping, all source vertices represented, odd-r cell round trips and neighbours, valid cell references, finite bounds, 25 km area formula, no hex assigned to `100000_JD`, and the four known economic anchors. Two builds are byte-identical.  
  **Real browser:** fit the whole mainland without remote geometry shrinking it; zoom/pan the mainland and inset; click the same province in main map and inset; confirm the boundary layer has no normal province panel and no city/yield is fabricated for it. Compare screenshots at both viewport orientations.

- [ ] **MVP-PASS — Camera, hit testing, selection, and visible-area framing.**  
  **Reference:** `R/web/js/camera.js` (`toScreen/toWorld`, anchored zoom, pan, fly-to path, clamping), `R/web/js/main.js` (pointer ordering, double-tap delay, dock-aware `visibleArea`), `R/web/js/render/{map,overlays}.js` (hover, selected city ring, selected province dim/glow/marching edge).  
  **China behavior:** retain drag, wheel, anchored +/- zoom, double-click/double-tap, two-finger pan/pinch, smooth search/selection flights, reset/home, hover outline, selected province/city treatments, and correct city-vs-site-vs-cell click priority. Dock opening must preserve the centre of the usable map; closing modes restores the prior view where the reference does. Reduced motion gets the still frame.  
  **Automated:** unit-test camera round trips, anchor invariance, scale clamps, multi-touch gesture state, hit priority, and `at=x,y,log2(scale/fitScale)` conversion across two screen sizes. Test reduced-motion and animation-settling logic with a fake clock.  
  **Real browser:** execute each input, not merely look for controls. Verify a tap selects after the double-tap window, a double-tap only zooms, a drag never selects, and a two-finger gesture never opens a panel. Select provinces/cities at edges with left/right docks and a phone bottom sheet; Back/Esc/outside-click behavior must match the active mode.

- [ ] **MISSING — Terrain model from real physical data.** **NEW PUBLIC DATA**  
  **Reference:** `R/pipeline/sources/{etopo,nlcd,natural_earth,census_boundaries,census_gazetteer}.py`, `R/pipeline/build/world.py`, `R/web/js/terrain.js`, `R/web/js/world.js`; `world.json` arrays `elev`, optional `elev_max`, `water` (0 land/1 ocean/2 coast/3 lake), `relief` (0 flat/1 hills/2 mountains/3 peaks), `cover`, `pct={forest,crop,pasture,grass,shrub,wetland,developed}`, plus rule-bearing `tables`.  
  **China behavior:** acquire licensed/public China-covering elevation, coastline/lake, and land-cover products; document resolution, sampling, vintage, classification crosswalk, water/land decisions, no-data handling, and inset treatment. China classes may be renamed or expanded only with a published mapping. Absent samples are null/unknown—not randomly assigned terrain. Province polygons alone cannot supply these measures.  
  **Automated:** fixture-based recompute of mean/max elevation, relief and cover rules; per-cell array lengths/ranges; `pct` sums; water has no land relief; land-cover source checksum; coverage/null report by province and inset. Compare sampled source pixels against generated cells.  
  **Real browser:** inspect known, source-verifiable highland, plain, forest, desert, wetland, urban, coastal and lake examples at all four LODs; tooltips show the correct Chinese class, elevation/depth and source caveat. A no-data fixture is visibly neutral, not a plausible biome.

- [ ] **MISSING — Painterly terrain colour, hillshade, textures, fields, and deterministic composition.**  
  **Reference:** `R/web/js/world.js` (`landRGB/terrainRGB`, cover mixtures, elevation tint, north-west hillshade, foreign fog), `R/web/js/render/art/terrain.js` (world-anchored textures; field patchwork/furrows/windbreaks; ground/upright stamps; cross-cell bridges; deterministic `hash01`), `R/web/js/render/art/{sprites,lod}.js`.  
  **China behavior:** retain layered original code-drawn art: grass/canopy/sand/rock/marsh/snow textures, continuous field patchwork, seeded variations, upper-left lighting, and no shimmering between frames. Replace US-specific survey-grid, centre-pivot, cactus, Great Basin, Appalachian and Colorado Plateau geofences with reviewed China land-cover/elevation-driven styling or omit those motifs; never imply irrigation or landform facts from a random stamp.  
  **Automated:** same world/camera/LOD produces pixel-identical output on repeated renders; texture origins remain fixed during pan; stamp ordering and bounds are tested; no mirrored light direction; every generated motif has a valid cover/relief input; synthetic regional motifs are confined to gallery tests.  
  **Real browser:** compare far/mid/near/close captures and a slow pan/zoom. Check continuous ranges/fields across hex boundaries, no seams or flicker, city cells yield to city art, lens mode suppresses decorative noise appropriately, and Chinese terrain labels remain readable.

- [ ] **MISSING — Full land-cover and relief glyph vocabulary.** **NEW PUBLIC DATA** (for real placement; code/art itself is new work).  
  **Reference:** `R/web/js/render/art/terrain.js` and `R/web/dev/gallery.js §Terrain`: deciduous/conifer/mixed forest clumps and individual trees, crop fields/farmsteads, pasture, meadow/flowers, scrub/sage/rocks/dunes, wetland/marsh, suburb ground/buildings, barren cracks/rocks, ice/snow; rolling/wooded hills, foothills, mountain massifs, snowy peaks, mesas/buttes, and relief bridges.  
  **China behavior:** every visible glyph follows real cover/elevation/relief shares; density scales with source-backed shares and LOD. Use locally appropriate original motifs (for example broadleaf/conifer/mixed stands, farmland, grassland, desert, karst or plateau forms only when the physical model supports the broader class). Do not use iconic landform art as evidence that a named landform is present.  
  **Automated:** gallery specimen matrix covers every supported cover × flat/hill/mountain/peak × four LODs; each painter returns nontransparent bounded art, and null/city/water cells skip correctly. Validate snow from `elev_max`/published rule and count forest stamps against `pct.forest` within the specified LOD rule.  
  **Real browser:** visually review every matrix row and selected real locations, including mixed forest and non-forest cells with scattered trees. Verify close-up density/detail increases and distant maps stay legible rather than becoming a wall of icons.

- [ ] **MISSING — Ocean, coast, lake, shore and river art.** **NEW PUBLIC DATA**  
  **Reference:** `R/web/js/render/art/water.js`, `R/web/js/world.js`, `world.json rivers[]={name,rank,pts}` and water/elevation contracts. Effects include depth-darkened water, soft inter-cell blending, world-anchored wave/mottle texture, lake fill/depth/ripples, coastal shelf, glints, Chaikin-smoothed shores, land/water lobes, shallows, foam, surf, sand rim, and tapered river bank/body/centre-line ribbons.  
  **China behavior:** source real coast, sea depth, lakes and river geometry/ranks; preserve the separate inset and avoid drawing invented river connections or flow direction. River order is determined from source geometry/elevation only where supported; uncertainty is documented. Lens mode uses quiet hydrography so data remains dominant.  
  **Automated:** shore loops close, winding/parity and lake/virtual-edge attributes pass fixtures; rivers have finite even-length points, stable source→mouth orientation rule, valid rank and viewport culling; same frame is deterministic; missing physical data does not become `elev=0`.  
  **Real browser:** review open sea, coast, islands, a lake and rivers at all LODs, including the South China Sea inset. No hex staircase or seams at ordinary zoom; shores, surf and rivers remain aligned during pan/zoom and in share/trailer renders. Hover gives real water name/depth only when available.

- [ ] **PARTIAL — Administrative colours, borders, labels, fog, and grid LOD.**  
  **Reference:** `R/web/js/world.js` (greedy neighbour-different colours, fitted labels, state outlines), `R/web/js/render/map.js` (inner colour bands, province/national/coast strokes, grid threshold, edge fog, collision/alpha), `states.json label={x,y,angle,size}`.  
  **China behavior:** use province-level names and reviewed short forms; fit Chinese text without US-style uppercase/small-caps assumptions. Keep neighbours distinguishable, preserve coastline/border hierarchy and the inset’s independent scale, fade labels at appropriate zoom, and never hide essential missing-value information under fog.  
  **Automated:** test graph colouring invariants, label anchors/angles/bounds, collision cases for municipalities and small regions, Chinese/English fallback, outline loop closure, and LOD thresholds.  
  **Real browser:** inspect all 34 labels at national and regional zoom, especially Beijing/Tianjin/Shanghai/Chongqing, Hong Kong, Macau and Taiwan. Rotate/resize with details and Advisors open; no unreachable labels, major overlaps, clipped banners or mainland compression.

### 2.2 Cities, banners, resources and render performance

- [ ] **PARTIAL — City dots, growing city art, suburban fringe and metro spill.**  
  **Reference:** `R/web/js/render/art/city.js`: `cityIsDot`, `cityTileVisible`, `cityClass` (village/town/city/metropolis/megalopolis), `metroSpill`, `drawCityTile`, capital marker; villages, roads, paved blocks, towers, mid-rise/residential/parks/plazas/civic buildings, windows, shadows and LRU sprite behavior.  
  **China behavior:** current Natural Earth population can drive explicitly estimated marker size and prototype art, but a full statistical city layer needs a reviewed China city/metro model and compatible population. **NEW PUBLIC DATA** for official/current city demographics, footprints, capital and cross-province memberships. Use original China-appropriate generic architecture; a stylized building is not a claim that a landmark exists. Large-city spill must follow mapped developed land, not arbitrary neighbours.  
  **Automated:** test population thresholds, null population behavior, dot/tile/hidden transitions, deterministic seed/layout, capital uniqueness, developed-neighbour spill selection, sprite cache bounds and eviction. Keep source and art-size units distinct.  
  **Real browser:** review every class and the capital at four LODs; zoom from national dots to close skyline, pan across a large metro, select its banner, and confirm spill tiles do not create extra clickable fake cities or duplicate population totals.

- [ ] **MISSING — Full city banners and de-cluttering.** **NEW PUBLIC DATA** for yield/growth/specialisation content.  
  **Reference:** `R/web/js/render/banners.js`: population cap in province colour, small-cap name, growth chevrons/percent, capital star, most-specialised industry medallion, yield strip, district-derived city-type tab, selected gold treatment, focus fading, screen-edge pointers, collision and tier fallback; returns hit rectangles. `R/web/js/ext/cityView/bannerFocus.js` handles City View focus.  
  **China behavior:** translate and lay out Chinese names without small-cap logic; show only measured growth, real yield values and source-backed specialty/type. Selected/hovered/focused city wins placement; other plates fade in City View; a crowded yield strip falls back to the one-line plate. Unknown growth has no ▲/▼ or zero.  
  **Automated:** measure long/short Chinese and mixed Latin names, null values, fast/slow/flat growth thresholds, missing industry icons, hit boxes, edge pointers, tier budget and deterministic sprite keys. Compare `specialty()` LQ with a hand-computed public-data fixture.  
  **Real browser:** use a dense city cluster, the capital, a shrinking city and a no-growth city; hover/select near screen and dock edges. Confirm no plate overlap, invisible click target, false specialty, or yield strip assigned to an unrelated city.

- [ ] **MISSING — Resource catalogue, medallions, priority and tooltips.** **NEW PUBLIC DATA**  
  **Reference:** `R/pipeline/build/resources.py`, `R/web/js/world.js prepareResources`, `R/web/js/render/map.js drawResources`, `R/web/js/ui/tooltip.js`, `R/web/js/ext/advisors/views/energy.js`; `resources.json` contract: `types[]={id,name,category,emoji,icon,color,unit,description,source}`, `items[]={type,name,x,y,cell,value,detail,state,cbsa}`, and threshold-scoped `summary.national/states`.  
  **China behavior:** map only real, lawfully public sites above published per-type thresholds. Preserve energy/mineral/agriculture categories, one prioritized icon per cell at low zoom and up to three later, city-aware slots, de-cluttering, size pips, `+N`, R toggle, tooltip values/units/detail, and Advisors’ type/state/minimum filters. State totals mean mapped sites only. Unknown values are null; non-additive play areas never sum.  
  **Automated:** validate type/item/source/cell/city/province links, thresholds, operating status, per-cell priority, filter signature, summary sums and `null` for non-additive values. Recompute one source site’s value and one province total. Test zero-real-site versus unknown.  
  **Real browser:** toggle R and Map menu, filter by type/MW/province, hover a stacked cell, click a site from map and table, and check circle area/legend. Verify low-zoom province highlights, high-zoom multiple icons, `+N`, and no site presented as total provincial/national capacity.

- [ ] **MISSING — Resource types and China semantics.** **NEW PUBLIC DATA** for every production type shown.  
  **Reference:** `R/web/data/resources.json` and its `types[].description` rules; the visible reference catalogue is nuclear, hydro, coal mine, gold, copper, iron, silver, platinum-group, molybdenum, lead-zinc, rare-earth and uranium mines; coal/gas/geothermal/pumped-storage/wind/solar/battery power; and oil/gas geological plays.  
  **China behavior:** retain the extensible catalogue and equivalent China-relevant power, mining and hydrocarbon capabilities. For each type, publish operator/site identity, location method, operating status, unit (MW, production, employees only if that is truly the available size measure), inclusion threshold, aggregation and caveats. Do not copy US thresholds or substitute employee counts for capacity silently. Offshore facilities and cross-border/province sites need explicit ownership/location rules. If a type has no defensible public source, leave it documented and unpopulated rather than drawing decorative “resources.”  
  **Automated:** a catalogue test enumerates every supported type and proves a source, unit, threshold, painter, tooltip, summary rule and gallery specimen; energy totals add only compatible units; geological play outlines are not called production.  
  **Real browser:** the gallery shows every supported type at all sizes; the live map and Energy advisor agree on each type’s count/value; a representative of every available category has a correct Chinese tooltip and source link.

- [ ] **MISSING — Shared vector icon system and original art fallbacks.**  
  **Reference:** `R/web/js/icons.js` (`ICON_IDS`, aliases, `hasIcon`, DOM `svgIcon`, Canvas `drawIcon`, medallion and bare-glyph modes), `R/web/js/ui/icon.js`, `R/web/js/render/art/people.js`, and all art modules.  
  **China behavior:** preserve one original two-tone icon vocabulary across map, panels, Advisors, gallery, share and trailer; provide Chinese-accessible labels and emoji/simple-shape fallback only when an icon is absent. No third-party game assets or unlicensed maps/images.  
  **Automated:** every referenced `y-*`, `r-*`, `i-*`, `l-*`, `g-*`, `m-*`, `w-*`, `t-*`, `d-*`, `c-*` ID resolves or takes a tested fallback; Canvas/SVG paths are bounded and nonblank; aliases and value pips work.  
  **Real browser:** gallery renders every icon at 14/20/32 px, bare and medallion, DPR 1/2 and light/dark page. Confirm fallback is visually distinguishable from a data value and all icon buttons have names.

- [ ] **MISSING — Static cache, idle warm-up, bounded sprites and no perpetual animation.**  
  **Reference:** `R/web/js/main.js` cache margin/blit/settled re-render/warm strips and `app.perf/stats`; `R/web/js/render/map.js` layer timing; `R/web/js/render/art/sprites.js` and `city.js` bounded caches; finite selection/City View/beacon animations.  
  **China behavior:** cache static art by lens/band/DPR/view/toggles/layer signature; pans blit, zooms settle to sharp output, and idle warm-up prepares adjacent zooms. Layers cull to the viewport. All pulses/marching borders/beacons settle; reduced-motion is still; an idle map requests no frames.  
  **Automated:** instrument `requestAnimationFrame`, cache keys and sprite counters; test invalidation on every state/toggle/data change, error isolation, memory ceilings and finite animation timers. Set explicit measured budgets for China geometry rather than copying US timing claims; each static layer targets roughly <3 ms at typical zoom as in `R/docs/DATA_CONTRACTS.md`.  
  **Real browser:** record frame/static/warm timings and long tasks during national pan, rapid wheel/pinch and dense-city close-up on desktop and a mid-range mobile profile. After settling, verify no continuing animation frame activity; background tabs do no warm-up work.

---

## 3. Yields, national reports, quick panels and map layers

### 3.1 Yields and reports

- [ ] **MISSING — National top bar and real five-yield model.** **NEW PUBLIC DATA**  
  **Reference:** `R/pipeline/build/yields.py`, `R/web/js/ui/topbar.js`, `R/web/js/format.js`; `nation.json` includes national economic shape, `year`, `vintage`, `gdp_vintage`, `yields[]={key,icon,emoji,label,color,unit,description,industries}`, and `industries`. Reference mappings: Food = agriculture/forestry/fishing workers; Production = manufacturing+construction+mining workers; Gold = GDP where work occurs; Science = professional/scientific/technical+information workers; Culture = arts/entertainment/recreation workers. Top bar also has Population and Unemployment and a “Turn” vintage label, not a running simulation.  
  **China behavior:** use national/province/city values from compatible public Chinese releases; CNY units and worker counts must state residence-vs-workplace and industry-classification crosswalks. “Turn” becomes an explicit data year/edition, never live time or gameplay progress. Any null metric stays a button only if its report explains unavailability; never use zero or random “real-time” metrics.  
  **Automated:** recompute every yield from published industry rows, validate null rules and national/province/city agreement, units/vintages, and top-bar `statDefs` order. Explicitly forbid 2024 GDP ÷ 2020 population.  
  **Real browser:** all visible stats have exact Chinese accessible names/values and horizontal overflow cues; click each to open its report. A missing metric shows an explanation, not `0`, `NaN`, `undefined`, or a made-up trend.

- [ ] **MISSING — Report definitions, breakdowns, leaderboards and drill-down.** **NEW PUBLIC DATA**  
  **Reference:** `R/web/js/ui/yieldReport.js` (`statDefs/buildReport`, pure report model and DOM). Population report: growth/employment context, fastest/shrinking extremes, largest/fastest boards. Gold: GDP/person with vintages, industry bars, largest/per-person boards. Job yields: constituent industries, worker/GDP context, most-workers/specialisation LQ boards. Unemployment: labour-force definition, high/median/low spread, highest/lowest boards. Reports support province/metro tabs, ranking modes, expand-all, related-lens links (clearly not the same measure), and links into the relevant Advisor.  
  **China behavior:** rank only entities with compatible measures and stated minimum-population rules; nulls are excluded and never ranked as zero. Preserve state and city drill-down, exact tooltips, null-safe denominators, and vintage/scope notes. Use meaningful Chinese equivalents for each ranking rather than asserting an unsupported national ranking.  
  **Automated:** hand-check `buildReport` for every stat against a small explicit fixture: totals, context, top/bottom order, tie handling, minimum population, null last/excluded, scopes, lens and Advisor parameters. Test tabs/modes and report cache invalidation on new data.  
  **Real browser:** for each top-bar stat switch both entity tabs and both rank modes, expand breakdown, follow a row to its province/city, follow related lens, and open the correct Advisor/industry. Keyboard Tab/Shift-Tab, arrow-key tabs, outside close and Esc return focus correctly.

- [ ] **PARTIAL — Province and city quick panels.** **NEW PUBLIC DATA** for the reference’s economic/housing/workforce depth.  
  **Reference:** `R/web/js/ui/{infoPanel,cityPanel,statePanel}.js`: province colour stripe, capital, multi-province chips, population/employment/growth, yield ranks, unemployment/income/home/rent/rent burden, GDP/per-person, industry jobs and LQ, province biggest-city links, close and Almanac footer.  
  **China behavior:** preserve existing province GDP/population and Natural Earth city details, then add only sourced fields. Clearly distinguish province totals from sums of selected cities, and resident-industry data from employer-location district data. City/province chips navigate both ways; mobile panels become swipeable bottom sheets without losing sources.  
  **Automated:** render tests for full, partial and missing records, rank permutations, LQ, all null fields, no cross-vintage per-capita GDP, correct city ordering and multi-province membership; swipe threshold logic is unit-tested.  
  **Real browser:** check Guangdong/Jiangsu exact anchors, Hong Kong null, Shenzhen Natural Earth caveat, a multi-province city only after one is genuinely modelled, city links from a province and back, close/Esc/swipe, and Almanac deep links.

### 3.2 Tile improvements and trade geometry

- [ ] **MISSING — Roads and railways.** **NEW PUBLIC DATA**  
  **Reference:** `R/pipeline/sources/{natural_earth,transport_hubs}.py`, `R/pipeline/build/infrastructure.py`, `R/web/js/render/art/improvements.js`, `R/web/js/ext/layers/{index,layers,model,tips}.js`; `infrastructure.json` has version/vintage/sources/rules, `road_classes`, `rail_tiers`, `roads=[a,b,class,routeName]`, `rail=[a,b,tier]`, ports and airports. Links are unique neighbouring cell pairs; lines are sampled/snapped, with documented generalisation.  
  **China behavior:** use licensed/public China road/rail geometry and route names, with source-backed classes. Retain smooth through-links, junction spokes, road/rail offset when shared, paved vs minor-road treatments, rail bed/sleepers/steel detail, zoom thresholds, lens fading, independent Map switches, counts and selection rules. Generalised map art is not a traffic measure or exact navigation network.  
  **Automated:** verify unique neighbour pairs, class precedence, clipping, route-name selection, culling, Path2D construction, offset consistency and road/rail counts against source fixtures. Reject impossible/self/foreign links unless explicitly supported.  
  **Real browser:** follow a known sourced expressway/rail corridor through multiple hexes and a junction; compare four LODs, lens on/off and independent toggles. No zigzag discontinuities, road/rail swapping sides, or false precision in the Almanac.

- [ ] **MISSING — Ports and airports as ranked improvements.** **NEW PUBLIC DATA**  
  **Reference:** `infrastructure.json ports[]` (`id,name,type,rank,tons,domestic,foreign,imports,exports,year,x,y,cell,county,cbsa,state`) and `airports[]` (`id,name,city,hub,enplanements,enplanements_prev,cargo_lbs,year,...`); `R/web/js/render/art/improvements.js` port tiers/types and airport hub art; layer hit/tooltips and placement rules.  
  **China behavior:** source real port throughput and airport passenger/cargo statistics with compatible year/unit; define Chinese coastal/river port types and airport tiers from the actual publication rather than copying FAA thresholds. Preserve passenger year-on-year change, cargo-only null passenger handling, ranked glyph size/LOD, site nudge disclosure, and hover/click navigation. Do not convert landed aircraft weight into freight tonnes without a source that actually measures freight.  
  **Automated:** check rank ordering, units, year-over-year arithmetic, null passenger/cargo, site coordinates/cell/city/province links, tier boundaries, and no zero-for-missing. Reconcile one port’s domestic+foreign and imports+exports only when the publisher defines those identities.  
  **Real browser:** inspect representative coastal/river ports and large/small/cargo airports; hover all fields, click to frame the true site, and compare Art Gallery glyphs with live glyphs. A nudged glyph explicitly says its true location is on a neighbouring city hex.

- [ ] **MISSING — Shared site placement, zoom rules and plaques.**  
  **Reference:** `R/web/js/ext/layers/model.js` (`SITE_RULES`, `visibleSites`, `hitSites`, city/banner/resource-aware nudging) and `layers.js` (z-order and joint plaque layout), `R/web/js/render/art/sites.js drawPlaque`.  
  **China behavior:** ports, airports, forts and wonders share deterministic collision/nudge rules; true coordinates and statistical record remain unchanged when the drawn glyph moves. Names are Chinese with source-name fallback; plaques avoid city banners and City View district/tile labels.  
  **Automated:** test every zoom threshold, stable priority/ties, no overlap over 40% under the specified rule, water exceptions, one/two-ring nudges, true-cell retention and hit/draw agreement.  
  **Real browser:** stress a dense harbour/city/wonder cluster at national through close zoom and inside City View; confirm each visible glyph is clickable, its tooltip describes the true record, and no plaque buries the selected city or district.

---

## 4. Military, wonders and freight

### 4.1 Military

- [ ] **MISSING — Public-data military installations and ranges.** **NEW PUBLIC DATA**, lawfully public only.  
  **Reference:** `R/pipeline/sources/{mirta,dmdc,oldcc}.py`, `R/pipeline/build/military.py`, `R/web/js/render/art/sites.js`, `R/web/js/ext/layers/*`; `military.json` contract in `R/docs/DATA_CONTRACTS.md`: components, installations (ID/name/component/joint/status/tier/curated/area/parts/cells/point/county/city/province/filed province), ranges, province/national personnel/spending, and city garrisons; all selection/tier/name rules and caveats are in the file.  
  **China behavior:** preserve fort/site/range rendering **only for genuinely public, publishable information**. Use no leaked, inferred, geolocated-from-indirect-evidence, estimated or invented base/troop details. Adapt component glyphs and neutral Chinese labels to the source; tier from published boundary area or another stated public measure, never guessed headcount. Restricted/protected hatching follows real published polygons/cells; non-active status and merged parcels are visible. If no lawful dataset supports the layer, show the documented empty state and keep the parity box open.  
  **Automated:** source provenance and permission review are required fixtures; validate status/tier rules, no per-site headcount field invented, component mapping, cell ranges, folded parts, and point-vs-filed-province distinctions. A security review test must not merely check that numbers exist.  
  **Real browser:** with approved data, toggle Military, hover each available component/tier/status/range, click to frame it, and compare map, tooltip, Advisor and City View. Without it, confirm a clear Chinese unavailable explanation, no decorative forts on the production map, and no fake counts.

- [ ] **MISSING — Personnel, spending, garrison/Encampment and veterans semantics.** **NEW PUBLIC DATA**, if lawful equivalents exist.  
  **Reference:** `military.json states/national/cities` and `counties.json` `veterans`, `veterans_pct`, `armed_forces`, `armed_forces_pct`; `R/web/js/ext/advisors/views/military.js`; `R/web/js/ext/cityView/districts.js`. Reference Encampment combines public installations/ranges with resident armed-forces shares and publishes garrison/fortress/naval rules.  
  **China behavior:** do not transplant DoD/DMDC/OLDCC categories or infer service members from bases. Use only published aggregate personnel/spending, with year, duty-vs-residence and place-of-performance distinctions. Veterans and active-duty residents are separate denominators and never interchangeable. City garrison/fortress/naval badges appear only if an equivalent published rule and all inputs exist; otherwise null and explanation.  
  **Automated:** validate personnel component totals, contract+grant+payroll arithmetic where defined, per-resident/GDP denominators, threshold boundaries, and null propagation; never infer denominators from missing shares.  
  **Real browser:** Military advisor and City View agree on any available public totals and garrison status. An unsupported city has no Encampment badge; null charts/tables visibly explain coverage rather than showing zero.

### 4.2 Wonders

- [ ] **MISSING — Rule-selected Chinese wonders and protected land.** **NEW PUBLIC DATA**  
  **Reference:** `R/pipeline/sources/{nps,nps_visits,ipeds,nsf_herd,nrhp_nhl}.py`, `R/pipeline/build/wonders.py`; `wonders.json` includes `rules[]`, national context and `wonders[]={id,name,short,kind,rule,rank,metrics,x,y,cell,cells,county,cbsa,state,curated,...}`. Reference rules are top National Parks, other park units, top R1 universities by R&D, and explicitly curated landmarks.  
  **China behavior:** publish China-specific, reviewable selection rules using real visits/designation/area and university research/enrollment data where available. Natural/recreation/coastal/monument/university/landmark kinds remain semantically accurate. Curated landmarks are permitted as editorial selections only when their real identity/location is sourced and the UI says “curated, not data-ranked”; they are not fabricated metrics. Large protected areas carry actual cells and a green wash/dotted boundary.  
  **Automated:** recompute each rule’s rank from source data, check per-rule ordering, one/metro caps if adopted, duplicate-site prevention, metric units/year/null, kind/rule compatibility and real protected-cell coverage. Unknown visits/designation remain null.  
  **Real browser:** filter All/Nature/Universities/Landmarks, inspect every rule note and representative tooltip, click a single site and a multi-cell protected area, and compare map extent with the source-derived cell set. Curated entries never display a fabricated `#rank`.

- [ ] **MISSING — Wonder art, motifs, rank treatment, plaques and interactions.**  
  **Reference:** `R/web/js/render/art/sites.js` `WONDER_KINDS`, `WONDER_MOTIFS`, `drawWonder`, top-three star, `drawPlaque`; `R/web/js/ext/layers/model.js WONDER_MOTIF_BY_ID`; `R/web/js/ext/layers/tips.js`. Motifs cover peaks/canyon/forest/desert/geyser/coast/bridge/dam/arch/obelisk, university halls/spires, and varied landmarks.  
  **China behavior:** create original motifs appropriate to actual Chinese sites and kinds, with reviewed ID→motif mapping and generic kind fallback. Motif choice is presentation, not a new geographic claim. Keep plinth/kind colours, top-three marker only for a real ranked rule, name plaques, hover source/rule/metrics and click framing.  
  **Automated:** every production wonder resolves to a painter; unknown ID gets deterministic kind fallback; curated entries never inherit rank stars; every motif renders nonblank at all LODs.  
  **Real browser:** review every motif in Art Gallery and selected real sites on map; ensure motif, kind, metrics and rule agree, and plaques avoid banners/districts at all zooms.

### 4.3 Trade

- [ ] **MISSING — Real freight zones, flows, modes and commodities.** **NEW PUBLIC DATA**  
  **Reference:** `R/pipeline/sources/faf5.py`, `R/pipeline/build/trade.py`; `trade.json` contract: version/year/sources/rule/path_note/units, seven modes, commodity labels, national domestic/import/export totals, zones (members/cities/anchor/partners/totals) and routes (`a,b,rank,value_musd,tons_k,tmiles_m,modes,top_mode,top_commodity,dist_km,path`).  
  **China behavior:** acquire a real public China OD freight/product-flow source with declared geography, year, currency, weight and mode definitions. Define zones from published statistical regions and crosswalks; sum directions only as documented. If only aggregate provincial flows exist, do not pretend they are city-to-city shipments. Path cells are drawing aids only unless the source publishes routes; `path_note` must say so. Null is not zero; imports/exports and domestic totals remain separate.  
  **Automated:** recompute selected routes and zone totals, bidirectional aggregation, mode shares sum to 1, commodity/mode IDs resolve, ranking/tie rules, anchor/cell/path validity and national-vs-state non-double-counting. Verify no incompatible tonnes/ton-miles/CNY conversions.  
  **Real browser:** select a route from map and Commerce table, compare value/weight/distance/mode/commodity with generated JSON, filter by mode/zone, follow partners, and read the schematic-path caveat. An aggregate-only dataset never gains imaginary intermediate stops.

- [ ] **MISSING — Caravan arcs, markers, route highlighting and hit testing.**  
  **Reference:** `R/web/js/render/art/improvements.js` (`routeArc`, `prepareRoutes`, `MODE_STYLE`, value-scaled width, top-route emphasis, fan-out, parchment halo, dash/dots, endpoint studs, cart/rail/boat/plane/barrel markers, `hitRoute`); `R/web/js/ext/layers/*`; `R/web/js/ext/advisors/views/commerce.js`.  
  **China behavior:** retain static mode-coloured arcs, distinct pipeline treatment, value widths, top-route hierarchy, shared-anchor fan-out and markers, default-off Map toggle, tooltip and two-way Advisor linking. Arcs begin/end at the declared zone anchors; never call the curve an observed truck/train/ship path.  
  **Automated:** test arc endpoints, west-to-east orientation, fan-out, width formula, mode style for all seven IDs, nearest-line/marker hit tolerance and selected-route overlay.  
  **Real browser:** toggle Trade, hover/click line and marker at several zooms, select overlapping routes, confirm highlighted route/endpoints and Advisor stay in sync, and include the same layers in a share image and trailer shot.

---

## 5. Lenses and sub-provincial data

### 5.1 Lens engine

- [x] **VERIFIED in Phase 5Y for the existing 20-lens registry — formatting, picker, legend and map application.** **NEW PUBLIC DATA remains required for additional measures.**
  **Reference:** `R/pipeline/build/lenses.py`, `R/web/js/ui/lenses.js`, `R/web/js/world.js applyLens`; `lenses.json` has groups and lenses with `id/group/name/icon/emoji/unit/format/scale/domain/ramp/higher_is/source/description/values/note`. Formats are int/usd/pct/float/minutes/years/category; values are per-cell number|null. Reference UI includes Terrain + three recent lenses, grouped picker, localStorage recents, L/Shift-L cycling, linear/log domains and clamped ends.
  **China behavior:** retain the existing geography/GDP/population/city and sourced physical/socioeconomic lenses without relabelling province values as county values. China labels use CNY, people, km², minutes, years and explicit percentages (0..1 in data). Strict category indices, nonzero-preserving formatting and deterministic three-item MRU recents share one implementation across quick row, picker, keyboard, URL and extension selection.
  **Automated:** `full/tests/phase5y_lens_registry.test.mjs` reads the unchanged production registry/world/sources, validates all 20 IDs, 10 groups, references, 14,640-value arrays, ramps/domains/scales/categories/scopes, all eight format fixtures, linear/log inverses, recents and source-vs-metric vintage (**11/11 PASS**). Fractional category rounding and small-nonzero collapse were reproduced and fixed; duplicate stored recents and missing MRU promotion were also reproduced and fixed.
  **Real browser:** `full/tests/phase5y_acceptance.mjs` passes **68/68** assertions in Chromium **149.0.7827.55**, with exact production tooltips, visible GDP 2024(r) versus population 2020 and NBS 2025/2024 vintages, both shortcut directions, reload/storage-failure paths, map/minimap pixel restoration, 390×844 layout and Phase 5X basics. Four gated quality-90 JPEGs pass `phase5y_media_audit.mjs` (**4/4**). This verifies the current registry only; unchecked lens-by-lens rows below and other browser/accessibility matrices remain separate.

- [x] **VERIFIED in Phase 5X — Histogram brushing, categorical swatches and band outlines.**
  **Reference:** `R/web/js/ui/lenses.js`, `R/web/js/world.js`, `R/web/js/render/map.js drawBandEdge`: 40-bin hex histogram, hover/drag band, quantisation, open ends, mouse-leave/blur clearing, touch drag persistence/tap clear, keyboard arrows/Esc, categorical click-to-isolate, dimming and bright in-band boundary.  
  **China behavior:** retain all interactions and accessible value announcements for numeric and categorical Chinese lenses. Unknown values never enter the selected band merely because they are null; category counts and map colours use the same category order.  
  **Automated:** `full/tests/phase5x_lens_band.test.mjs` covers bin assignment, linear/log inverses, normalisation, endpoints, keyboard increments, null/non-finite/owner exclusion, category order/midpoints, dim masks, clear restoration, adjacency edges and cache identity (**11/11 PASS**). Advisor weighted/unweighted histograms were not changed and remain outside this item's new evidence.
  **Real browser:** `full/tests/phase5x_acceptance.mjs` passes **80/80** assertions in Chromium 149.0.7827.55 using real GDP/relief JSON, mouse, keyboard and genuine touch input beside an Advisor and at 390×844. Main/minimap pixels change and restore, a real adjacency edge is visible, and `phase5x_media_audit.mjs` passes **4/4** quality-90 final JPEG audits. See `full/docs/PHASE5X_REPORT.md`; other lens/Advisor/browser-matrix boxes remain separate.

- [ ] **MISSING — Honest sub-provincial table and spatial sampling.** **NEW PUBLIC DATA**  
  **Reference:** `R/pipeline/build/{counties,lenses}.py`, `R/web/js/ext/advisors/core/data.js`; `counties.json` is column-oriented `{vintage,fields[],columns[],rows[]}` with field metadata and representative `cell`, linked city and province. Reference columns are `geoid,name,state,population,land_km2,density,income,home_value,poverty,median_age,foreign_born,bachelors,broadband,commute,homeownership,uninsured,forest,crop,pasture,developed,cbsa,cell` plus faith/wellbeing/disaster/veteran/armed-forces fields.  
  **China behavior:** use a documented county/prefecture statistical-geography file and crosswalk, not duplicated province rows. Keep per-field `format/unit/higher_is/source/description`, representative cells for small units, and null coverage. If values are disaggregated to hexes, publish area/population weights and preserve totals; weighted means of medians/rates must be marked approximate, while count shares are recomputed from summed numerators/denominators. If no such data exists, use the documented empty/limited contract and suppress dependent charts.  
  **Automated:** schema/column alignment, ID uniqueness, field/source links, population conservation within a stated tolerance, small-area representative-cell tests, no province-as-county duplicates, roll-up formulas and null denominators.  
  **Real browser:** Explorer can search/sort/select every actually populated level; a small unit with no sampled cell still frames via its representative cell; empty levels say why and do not fabricate thousands of rows.

### 5.2 Required lens-by-lens China adaptation

Each row below needs its own public source and a test fixture. All are **MISSING / NEW PUBLIC DATA** unless explicitly noted. A non-equivalent Chinese statistic may be an honest substitution only with a new label, definition and caveat; an empty lens remains unchecked for data parity.

- [ ] **`density` → population density.** Reference: `lenses.json` + `counties.json population/land_km2/density`, `R/pipeline/build/lenses.py`. China: published population and land area at one stated geography/year; preserve small-area handling. Auto: recompute people/km² and population conservation. Browser: compare a dense urban district and a sparse county/district tooltip, source and map colour.
- [ ] **`income` → a stated Chinese income measure.** Reference: `income`, `median_income`. China: use published per-capita disposable income, household income, or another actual measure; never call it US-style median household income unless it truly is. Auto: CNY/year, denominator and roll-up checks. Browser: legend and tooltip use the Chinese measure’s exact name/vintage and Advisor values match.
- [ ] **`home` / `home_value` → housing value or honest alternative.** China: no cache support; use only published housing-value/price/transaction data with geography and methodology, or null. Auto: no index presented as CNY median value; units and roll-up tested. Browser: Prosperity scatter labels match the substitution and unavailable areas remain blank.
- [ ] **`poverty` → an officially defined welfare/poverty measure.** China: do not equate changing historical poverty lines, subsistence allowance recipients, and survey poverty. Auto: numerator/universe/year and zero-vs-null fixture. Browser: exact definition and non-universal coverage visible in legend and Advisor.
- [ ] **`age` / `median_age` → median age or a renamed age indicator.** China: use census/survey data at the supported level; weighted mean of medians is marked approximate. Auto: median fixture and roll-up approximation. Browser: People/City View/Explorer report the same value and scope.
- [ ] **`foreign_born` → foreign-born population, distinct from domestic migration.** China: do not substitute interprovince migrants under “born abroad”; if only floating-population data exists, use a separately named lens. Auto: category numerator/denominator and no category mixing. Browser: Chinese label and caveat prevent that misreading.
- [ ] **`bachelors` → tertiary education attainment.** China: map actual census categories to a stated “college and above” or degree measure, not automatically “bachelor’s.” Auto: education category sum and adult denominator. Browser: Knowledge scatter/lens and City View citizen education agree on definition and year.
- [ ] **`broadband` → internet/broadband access or subscription.** China: distinguish household access, individual internet use and paid subscriptions; local coverage must be real. Auto: denominator and no province-to-county disaggregation. Browser: “Who is offline” wording is changed if the complement is not actually measured.
- [ ] **`commute` → mean commute time/mode.** China: acquire comparable travel-time/mode data or show unavailable; do not infer from road length. Auto: aggregate minutes ÷ eligible commuters and workers-not-residents denominator. Browser: City View commute shares sum correctly and exclude/include home workers exactly as documented.
- [ ] **`homeownership` → owner-occupied housing share.** China: use census/housing tenure definitions and occupied-home denominator. Auto: owner÷occupied and null/0 cases. Browser: Prosperity and Explorer labels match the Chinese tenure universe.
- [ ] **`uninsured` → a Chinese social/medical-insurance coverage measure or empty state.** China: do not apply the US uninsured concept to a different universal scheme; label the actual programme and eligibility denominator. Auto: complement calculation only if publisher supports it. Browser: visible caveat explains coverage and non-comparability.
- [ ] **`forest` → forest land-cover share.** Reference also uses `world.pct.forest` and province `land.forest`. China: map a real land-cover classification; no decorative forest density treated as a statistic. Auto: class crosswalk and share range/sum. Browser: Land advisor composition, map lens and actual glyph density agree.
- [ ] **`farmland` → cropland plus pasture only if defined so.** China: publish the class mapping; cultivated land statistical area and remote-sensing cover are not silently mixed. Auto: crop+pasture formula and no double counting. Browser: lens legend and Land advisor show the chosen measure and resolution.
- [ ] **`developed` → built-up/developed land share.** China: state whether low-intensity/open green urban land is included. Auto: classification mapping and city-spill consistency. Browser: built-up colours, city spill and Land advisor table agree.
- [ ] **`faith` → only a real, lawful, compatible belief/adherent measure.** China: the cache has none and no US congregation formula may be transplanted. If no defensible public local dataset exists, show a documented unavailable state, not estimates. Auto: no row is manufactured and all missing rows are null. Browser: Culture explains unavailability; a hidden/empty chart cannot be marked as a successful faith data visualization.
- [ ] **`faith_tradition` → categorical largest group only from real counts.** China: never assign a plurality from province names, heritage sites or stereotypes. Auto: category order/colour mapping and no-count null. Browser: swatch isolation works only with sourced data; otherwise the categorical capability is demonstrated solely with a labelled synthetic gallery fixture, not production geography.
- [ ] **`amenities` → transparent wellbeing/public-amenity index or component measures.** Reference: CDC PLACES-derived index named Amenities, plus `mhlth` and `loneliness`; model estimates are not a happiness survey. China: publish an exact, input-weighted recipe from available health/culture/green-space/wellbeing data, or show components separately; never produce an opaque random index. Auto: z-score/index recomputation, required inputs and null propagation. Browser: Culture histogram/table and map state the recipe and missing coverage.
- [ ] **`disasters` → documented disaster declarations/events.** Reference also feeds lazy `disasters.json` with FEMA-like type counts, recent records and NOAA-like cost/year series. China: source real emergency/event records, deduplicate by published ID, distinguish declaration/administrative action, physical event, damage and death; multi-region costs are not summed into a national total. Auto: type/date/dedup/crosswalk and national aggregation checks. Browser: Culture map, province/county tables, recent list, yearly chart and costliest list agree and carry cutoff date.
- [ ] **`veterans` → publicly published veteran counts/shares only.** China: do not infer veterans or serving personnel from military sites. Auto: numerator, civilian/adult denominator and no implied-base fabrication. Browser: Military/Explorer show source and null where unavailable.

---

## 6. City View

All City View data-rich sections are **MISSING / NEW PUBLIC DATA** beyond the MVP’s point and estimated-population foundation. Reference entry and files: `R/web/js/ext/cityView/{index,model,screen,mapLayer,bannerFocus,citizens,districts,figures,charts,fmt}.js`, `R/web/css/cityview.css`, and `R/tests/test_city_view.py`.

- [x] **Entry, mode, URL, camera restore and map focus.** Reference `#city=<id>&view=city`, right dock/phone bottom sheet, metro footprint glow/dim, resources forced on/restored, city switching, outside-click close, Esc/Back and quick-panel return. China: use stable reviewed city/metro IDs; frame the actual modelled area, not a Natural Earth point mislabeled as a metro. Auto: mode transitions, invalid IDs, URL round trip, resource/dock/camera state restoration and event cleanup. Browser: open from map/search/report/quick panel, deep-link and reload, switch peers/neighbours, Back/Esc/outside click, rotate phone and swipe >80 px to close. **Phase 5Z:** 13 state tests, 62 pinned-Chromium assertions and four independently audited final JPEGs pass; explicit-camera and asynchronous-install races, cancellation and Chinese tooltip defects are fixed. Other §6 rows and non-Chromium browsers remain unclaimed; see `full/docs/PHASE5Z_REPORT.md`.

- [ ] **Footprint, per-hex residents, land use and schematic placement model.** Reference `cities.json footprint/counties/cell`, `lenses.json density`, `world.pct`; `model.js buildModel/placeDistricts` computes estimated residents = density×hex area, dominant land group, resources, free district cells and bounds. China: publish metro membership/crosswalk and make clear that per-hex residents are estimates, not counts. District/resource positions are schematic and never represented as job/site coordinates unless they truly are. Auto: footprint nonempty/unique/land cells includes own cell, resident sum, land grouping, free-cell priority and bounds. Browser: footprint border and dimming align with the map; each pill’s ≈residents/land share matches JSON; map key explains estimates and schematic districts; phone limits clutter without hiding the open city.

- [ ] **Header, population/GDP, growth and rank medals.** Reference `screen.js header`: metro/micro kind, capital, province chips, city-type slot, population, growth, GDP/per-person and population/GDP/GDP-per-capita/growth ranks. China: use one explicit city geography; no Natural Earth mixed-vintage `pop_max` silently divided into official GDP. Null rank/value pairs stay null; growth requires a like-for-like series and window. Auto: rank permutations/ties, growth formula/window, compatible per-capita denominator, metro kind and province links. Browser: compare header values to `cities.json`, follow province chips, verify no rank or growth icon on unknown data, and inspect long Chinese/full names.

- [x] **VERIFIED in Phase 5AA — Six tabs, deep sections, scroll spy and lazy loading.** Reference tabs Citizens, Districts, Economy, Workforce, Resources, Compare; `screen.js goToSection` realigns while lazy files arrive; county/citizen/district/military loads are cached and missing files are handled. China retains seven real tabs by adding the existing `landcover` section to the six reference sections; the generic renderer retains six. Explicit `section=<id>` actions/deep links, accessible sticky navigation, scroll spy, keyboard focus, asynchronous realignment/cancellation and connected-host/generation guards share one lifecycle. Optional files still load on first City View entry through the existing `app.loadData` Promise cache; loading, ready, unavailable, empty and rejected-failed states are honest about what the API can distinguish. **Automated:** `full/tests/phase5aa_cityview_sections.test.mjs` passes **12/12** fixtures for legal/illegal IDs, hash parsing, top/middle/bottom spy, sticky/horizontal offsets, repeated transitions, all intervention types, stale generation/teardown and optional states. **Real browser:** `full/tests/phase5aa_acceptance.mjs` passes **55/55** assertions in Chromium **149.0.7827.55** with real production JSON, exact Nanjing/Ningbo IDs, seven-tab bidirectional navigation, load/reload/Back/Forward/invalid fallback, one request per optional file, delayed responses and peer races, labelled unavailable/empty/failed fixtures, 390×844/844×390 rotation and zero unexpected errors/failures. Four quality-90 final JPEGs pass **4/4** independent decode/hash/content/frame audits. Phase 5Z also passes **62/62 + 4/4** in an isolated regression output. See `full/docs/PHASE5AA_REPORT.md`. This checks only the section/navigation/lifecycle row; demographics, district catalogue, city resource membership, compare metrics and other §6 data-rich rows remain separate and unchecked.

- [ ] **Citizens: five real demographic figure rows.** Reference `citizens.json` contract and `citizens.js/figures.js/render/art/people.js`: Workforce (9 occupation groups), Generations (4 ages), Commute (6 modes), Education (5 levels), Origins (4 categories), with 20/10/10/10/10 icons, largest-remainder rounding, national comparison bars, standout specialists, reliability warning and one neutral skin tone. China: acquire public city/metro occupation, age, commute, education and origin tables; translate categories with exact universe and classification crosswalks. Domestic birthplace/migration and foreign birth must not be conflated; low-reliability/small-area figures are visibly qualified. Auto: category totals equal the source universe, shares and largest-remainder counts sum exactly, zero-share categories remain in legend, absent table is null not all-zero, specialist thresholds use unrounded shares. Browser: every row paints correct figure counts, hover/focus/tap gives Chinese “k in N”/share/count and national comparison, zero-figure categories remain visible, missing row explains the publisher omission, and micro/small-area warning is visible.

- [ ] **Citizen headline and population/economic context.** Reference median age/degree/foreign-born chips, standout-citizen call-out, yearly population sparkline, employed/unemployment/income/rent/home/rent-burden meters, member-county table and per-hex legend. China: acquire consistent national comparator and time series; missing years remain gaps. Do not mix incompatible GDP/population years. Auto: sparkline gaps/order/change, meter null/zero behavior, member-table selection/order, national shares and source IDs. Browser: sparkline values/years match data, meters compare only like measures, county/prefecture member rows open/frame correctly, and no series is invented for the 80 Natural Earth places.

- [ ] **District catalogue, location quotients and city-type badges.** Reference `districts.json` built from employer-location industry jobs; fixed catalogue: Campus, Commercial hub, Industrial zone, Harbor, Theater square, Entertainment complex, Aerodrome, Government plaza, Encampment, Aqueduct & dam. Rules include broad/specialty qualification, strength ranking, max five, harbour-water condition, diversified fallback and specialised/capital badges. China: map to current Chinese industrial classification with an explicit crosswalk; define LQ = local industry job share ÷ national share, using employer-location jobs, and publish all thresholds. Government/Campus/Encampment ownership and defence scopes must be correct. A diversified result is a real outcome; “no public data” is different. Auto: LQ/strength/threshold/border tests, max-five ordering, harbour geography, national-capital rule, no-data-vs-diversified, and badge text. Browser: each available district card shows jobs/share/pay/LQ/specialty/strength and rule; its banner badge, map plaque, Advisor/Explorer columns and City View agree.

- [ ] **Suppression, lower bounds, specialised-industry table and district plaques.** Reference `districts.json top[]`, `suppressed/lower_bound/sub_lower_bound`, `via`, `oty_pct`; `districts.js` shows ≥ lower bounds, pay and one-year change; `mapLayer.js` positions schematic plaques with names/LQ and avoids labels/banners. China: preserve publisher suppression and lower-bound semantics; never turn withheld cells into zero. Auto: no disclosed county→null, partial suppression→lower bound, specialty-vs-broad values, ≥ display and year change arithmetic. Browser: inspect a real or explicitly fixture-driven lower-bound card/table/plaque, expand “how chosen,” hover/focus resources/districts and verify collision behavior on desktop/phone.

- [ ] **Economy and Workforce remain separate measures.** Reference `screen.js economy/workforce`, `model.js jobIndustries/gdpIndustries`: five yields/ranks, GDP totals/per-person/national share, GDP by industry with national ticks/LQ, estimated and undisclosed rows; Workforce shows resident industry jobs/LQ, explicitly different from employer-location Districts. China: acquire GDP by industry and resident employment; document county/city aggregation and disclosure recovery. Do not present estimated allocations as directly published. Auto: shares use total GDP (not only disclosed sectors), residual/undisclosed arithmetic, ≈ estimate flags, LQ denominators, null behavior and no cross-vintage per-capita GDP. Browser: compare Economy GDP rows and Workforce cards against source-derived fixtures, expand all industries, open Yields Almanac and Districts link, and verify no employer/resident wording swap.

- [ ] **Resources tab and map/site linking.** Reference resource list sorted by category/value, mapped-capacity summary, null/empty threshold note, hover hex focus and click flight; map click flashes/scrolls to the row. China: show only the city’s real linked sites and say mapped-subset totals, not total city capacity. Auto: city membership, category/value sort, compatible-unit sums, site lookup and stale-response checks. Browser: hover a row, click to fly, click the corresponding map site to flash/scroll its row, and verify an empty city explains thresholds rather than claiming no resources exist.

- [ ] **Compare peers and two metric sets.** Reference `cities.json peers` = five closest by population ratio; Compare switches Size & wealth (population/GDP per person/income/growth) and Housing & jobs (home/rent/rent burden/unemployment); peer click switches City View. China: compute peers only within the same city geography/statistical vintage or disclose the comparison’s limits; nulls render as unavailable bars. Auto: peer count/unique/no-self/nearest-ratio ordering, null bars and metric selection. Browser: switch both sets, compare exact values, open each peer and return/Back without losing mode or camera state.

- [ ] **City View map overlays and finite effects.** Reference `mapLayer.js` glowing province-colour border/wash/marching line, focused hex, tile pills, district plaques, resource labels, banner-aware passes and snapshot support; `bannerFocus.js` fades/narrows neighbours. China: preserve original effects and Chinese labels, with deterministic settled frame for sharing/trailer. Auto: edge/fill path construction, collision/layout branches by LOD/phone, pass ordering, animation stop and reduced motion. Browser: open at several zooms, hover resources and neighbouring cities, export share and render trailer frame; the selected city remains unobscured and idle animation stops.

---

## 7. Council: nine Advisors plus Explorer

### 7.1 Shared Advisor machinery

- [ ] **MISSING — Council picker, dock, dynamic views, links and cleanup.** Data dependencies are **NEW PUBLIC DATA** by view.  
  **Reference:** `R/web/js/ext/advisors/index.js`, `core/{data,link,frame,view,charts,table,scatter,util,fmt,emblems,lenses}.js`, `R/web/css/advisors.css`; Advisor IDs/order are energy, economy, people, prosperity, knowledge, land, military, commerce, culture, then explorer. URL `#advisor=<id>` and council picker; top button, emblem tabs, national framing and previous-camera restoration.  
  **China behavior:** retain all nine plus Explorer with Chinese titles/roles and domain-appropriate labels. Shared row model supports province, city/metro and genuinely populated county/prefecture levels; two-way hover/click, base+transient highlights, map bubbles, frame button, pulsing/off-screen beacon, temporary lens/resource filter restoration, lazy modules/data and race-safe teardown. Missing data produces an honest scoped empty state, not fake charts.  
  **Automated:** registry order/IDs, level roll-ups, field metadata, event unsubscribe, async switch races, saved lens/resource/camera restoration, null/missing-file handling, highlight bounds and beacon reduced-motion/stop behavior.  
  **Real browser:** open council/top button/deep link, arrow/Home/End through tabs, hover map→row/chart and row/chart→map, click through to province/city, frame off-screen selections, Esc through selection/filter/mode, and resize/dock on phone. No stale Advisor or overlay remains after switching.

- [ ] **MISSING — Shared charts and virtualised tables.**  
  **Reference:** `core/charts.js` (bar/diverging/stacked/share/donut/histogram/small multiples/legends), `table.js` (sort/search/rank/virtual scroll/responsive columns/keyboard), `scatter.js` (linear/log axes, size, colour, labels, reference lines, hover/click/rectangle brush/keyboard).  
  **China behavior:** every visual has an accessible Chinese label and exact tooltip; nulls are omitted from numeric plots and sorted last in tables, never coerced to zero. Large sub-provincial data remain responsive; touch can tap and brush; categories have text equivalents.  
  **Automated:** known fixture verifies every chart’s values/order/percent widths, log/nonpositive handling, point radii, null sorting, search, selection, virtualization range, brush sets and keyboard navigation.  
  **Real browser:** use a full county-scale table/scatter, sort ascending/descending, search Chinese/English, keyboard through rows/points, drag/select on mouse and touch, clear with Esc, and inspect at narrow widths where columns drop.

### 7.2 Individual Advisors

- [ ] **Energy & Resources — complete dashboard.** **NEW PUBLIC DATA**  
  **Reference:** `R/web/js/ext/advisors/views/energy.js`; `resources.json`, `states.json energy`. Visible sections: mapped power/mines/play headlines; national capacity mix share/bars; type/group/all/none filters, minimum MW and province filter; searchable/sortable site table; province stacked capacity; threshold/source explainer; map circles and two-way links.  
  **China behavior:** use mapped-site-only totals, compatible MW versus mines/production/play units, and actual Chinese operator/site/province fields. Filters and solo behavior preserve units; a minimum MW hides non-MW types with an explanation.  
  **Automated:** headline sums, group filters/solo/alt-click, min-MW exclusion, province totals, site search/sort, threshold text and all source links.  
  **Real browser:** toggle each type/group, solo/restore, set MW threshold, select a province, hover table/map both ways and click to fly; confirm charts, circles, table and map have identical filtered records and no national-total overclaim.

- [ ] **Economy — complete dashboard.** **NEW PUBLIC DATA**  
  **Reference:** `views/economy.js`; national/province/city economic data. Visible: GDP/per-person/top industry tiles; GDP-by-industry bars linked to leading provinces; metro GDP circles sized by GDP and coloured by per-person GDP; largest/per-person/fastest-growing table; selectable resident-industry LQ specialisation; GDP-per-person versus growth scatter with population size, colour options, population thresholds and rectangle brush.  
  **China behavior:** state workplace GDP versus resident jobs and vintages; only compatible per-capita ratios and like-for-like growth are plotted. Industry clicks select the corresponding real Chinese industry; brush summary sums only actual selected values.  
  **Automated:** tiles, circles area/colour domains, ranking thresholds, LQ tables, industry URL param, scatter colour/log selections and brushed population/GDP summary. Explicit no-2024/2020-per-capita test.  
  **Real browser:** hover industry/province, toggle GDP circles, switch all ranking modes, select industries, brush points, frame/clear, click a metro, and open from the Gold report with the right industry preselected.

- [ ] **People — complete dashboard.** **NEW PUBLIC DATA**  
  **Reference:** `views/people.js`, dynamic `core/lenses.js growthLens`; population/growth/area headlines, metro-vs-province growth extremes, growth/density/age/foreign-born/terrain map picker, log density histogram with county-vs-population weighting and pinned bins, age versus birth-origin scatter with density colour and brush.  
  **China behavior:** growth uses one consistent estimate vintage and boundaries; distinguish domestic migration from foreign birth. A weighted histogram counts people, not a second set of areas; missing sub-province data disables only dependent content with explanation.  
  **Automated:** growth window/rates, extremes, dynamic lens values, weighted histogram totals, pinned-bin membership, scatter brush and population summary.  
  **Real browser:** switch geography and all map modes, pin/clear density bins, brush age/origin points, hover map to highlight chart/bin and open a place. Confirm null/small-area places are not drawn as zero growth/density.

- [ ] **Prosperity & Housing — complete dashboard.** **NEW PUBLIC DATA**  
  **Reference:** `views/prosperity.js`; income/home/unemployment tiles, county-vs-metro income-versus-home log scatter with 3×/5×/8× reference ratios and affordability table, poverty histogram/table, metro rent-burden high/low bars, province-vs-large-metro unemployment high/low bars.  
  **China behavior:** label actual income/housing/rent/poverty/unemployment measures and universes. Rent burden as a ratio of medians must remain described as approximate, not a count of burdened households. Reference ratio lines change if the Chinese measures do not support that interpretation.  
  **Automated:** home/income ratios, reference lines, population cutoffs, weighted poverty marker, rent and unemployment order, null filtering and brush summaries.  
  **Real browser:** switch levels, use both lens shortcuts, brush/select/frame/clear, sort/search each table, switch rent/unemployment rankings and click through to a place. All caveats are visible beside the values.

- [ ] **Knowledge — complete dashboard.** **NEW PUBLIC DATA**  
  **Reference:** `views/knowledge.js`, `scienceLens`; Science worker/degree/broadband tiles, degree/science/broadband/terrain picker, Science share-versus-absolute leaders, county/metro degree-versus-income scatter with broadband colour and brush, broadband histogram/table.  
  **China behavior:** define Science from published industry/occupation classes and residence/workplace; degrees use actual Chinese education categories; broadband is not called speed. Roll-ups are marked weighted approximations where appropriate.  
  **Automated:** Science share/LQ and both rankings, scatter colour/axes, weighted roll-ups, broadband bins and null denominators.  
  **Real browser:** switch Science ranking and map lenses, switch county/metro scatter, brush/frame/clear, hover broadband bins/table/map and open a place; Science report’s Advisor link lands here.

- [ ] **Land — complete dashboard.** **NEW PUBLIC DATA**  
  **Reference:** `views/land.js`; national forest/farmland/built-up tiles, all-cover share bar and dominant-cell hover/pin, forest/farmland/built-up lens shortcuts, province sortable composition table versus donut small-multiple grid, Food-worker share by province/metro.  
  **China behavior:** publish Chinese land-cover class mappings and unweighted hex-mean versus area-weighted distinctions; Food includes only the published agriculture/forestry/fishery categories. “Other” is a calculated residual, not unknown data made real.  
  **Automated:** national/province shares and residual, dominant cells, sort modes, donut parts, Food shares and map/lens linking.  
  **Real browser:** hover/pin each cover, clear/frame, switch all sort keys and table/grid, hover province and open it, switch Food geography, and verify source-backed map glyphs and shares do not contradict each other.

- [ ] **Military — complete dashboard.** **NEW PUBLIC DATA**, lawful public equivalents only.  
  **Reference:** `views/military.js`; active/reserve/veteran/spending headlines, terrain/veteran/resident-troop/spending lenses, installation component/tier/province filters and table, province troops/dollars/per-resident/GDP-share stacks and detail (services, contractors, county contracts), garrison table, ranges, and province/metro/county veteran/resident-troop table. Map circles use public boundary area, never base headcount.  
  **China behavior:** preserve only supportable panels with explicit public scope; unsupported panels say unavailable rather than showing zero. Do not expose nonpublic site/personnel details or infer them from nearby demographics.  
  **Automated:** all filters/tiers, public personnel/spending arithmetic, province details, public garrison rule, range and veteran tables, map/dashboard record identity and source scope.  
  **Real browser:** with approved fixtures/data, switch all lenses/measures/levels, filter components and provinces, click installations/ranges/counties/cities, clear filters with Esc, and check every caveat. With no lawful data, verify the honest empty state and absence of decorative production forts.

- [ ] **Commerce — complete dashboard.** **NEW PUBLIC DATA**  
  **Reference:** `views/commerce.js`; domestic freight/busiest port/airport headlines, route mode share/filter/list/detail, freight-zone table and partner drill-down, top ports split by domestic/import/export, airports ranked by passengers/cargo with yearly change, map port/airport circle controls, and road/rail counts/rules.  
  **China behavior:** all units and years use real Chinese publications; route paths are schematic; foreign and domestic trade remain separate. Passenger and all-cargo measures are not conflated.  
  **Automated:** headlines, mode-weighted shares, filters/empty filter state, route detail arithmetic, zone partners, port stacks, airport rank modes and map circles.  
  **Real browser:** select/filter/frame routes and zones, follow partners, switch airport metric and site display, hover map route/port/airport to the correct table row, open road/rail rules and use Map toggles. Esc clears route then filters/zone as implemented.

- [ ] **Culture — complete dashboard, including disasters.** **NEW PUBLIC DATA**  
  **Reference:** `views/culture.js`; wonder counts/park visits/disaster or adherent headlines, terrain/faith/tradition/wellbeing/disaster map picker, kind/rule-filtered wonder bars and map circles, faith plurality/state rates, wellbeing histogram/table, lazy disaster type share, province and county tables, recent declarations, yearly severe-event columns and costliest events.  
  **China behavior:** preserve cultural/natural exploration with real Chinese wonders and only defensible faith/wellbeing/disaster substitutions. State explicitly when a faith metric is unavailable. Disaster declarations, events, losses and deaths remain separate; multiregion losses are not summed. Lazy responses must not paint after leaving the view.  
  **Automated:** every rule/filter/metric, faith null/category logic, wellbeing recipe, disaster dedup/types/tables/recent cutoff/yearly series/cost list and late-load teardown.  
  **Real browser:** filter and click wonders, switch all available lenses, hover faith/wellbeing/disaster charts and open places, throttle the lazy disaster file then switch away, and return to consistent content. Unavailable cultural metrics show an explanation rather than invented national totals.

- [ ] **Explorer — generic slice-and-dice over all available fields.** **NEW PUBLIC DATA** for meaningful content.  
  **Reference:** `views/explorer.js`, `core/data.js extendData`; province/metro/county levels, arbitrary grouped columns, numeric/text filter builder and presets, sortable/searchable/virtualised table, any numeric X/Y/size and numeric/categorical colour, auto/manual log axes, chart brushing, only-selection table, frame/clear, matching lens buttons, exact field descriptions/sources, and localStorage setup. Optional military/district/citizen columns load on opening.  
  **China behavior:** expose every real field with Chinese label/unit/description/source, never placeholder columns full of zeros. Levels absent from public data are omitted or honestly empty, not populated by duplicated provinces. Filters support Chinese units/percent/compact numbers and null semantics; saved invalid fields are repaired on dataset changes.  
  **Automated:** all filter operators and parsing (`> ≥ < ≤ =`, text `= contains ≠`), column selection, defaults/restoration, X/Y/size/colour/log combinations, categorical >12 fallback, brush/only-selection, source list and dynamic optional columns.  
  **Real browser:** switch every available level, add/remove columns and filters, sort/search, configure each chart encoding, brush and show only selection, frame/clear, toggle matching map lenses, reload to confirm persistence, hover map→point/row and click through. Test thousands of real sub-province rows when acquired and a no-county build.

---

## 8. Almanac, sources, methodology and failure states

- [ ] **PARTIAL — Complete Chinese Almanac, not just one sources dialog.**  
  **Reference:** `R/web/js/ui/pedia.js`, `R/web/js/app/help.js`, `R/web/index.html`; pages About this map, Yields, States, Terrain, Lenses, Resources, Sources, plus keyboard/mouse Help and source-code download. China: add equivalent Province-level regions, Cities/metros, Improvements, Military, Wonders, Trade, City View/Citizens/Districts and data-availability/compliance pages as those modules land. Preserve navigation/deep links, source/method/caveat entry points from legends, panels, reports, Advisors and City View.  
  **Automated:** every page and cross-link target exists; visible definitions match generated metadata; no stale US claims; modal focus trap/restore and Help keyboard table tests; source archive link resolves in the package.  
  **Real browser:** open About/Yields/Terrain/Lenses/Resources/Sources from their actual entry points, scroll all pages on phone/desktop, follow external source links intentionally, close by button/backdrop/Esc, and verify focus returns to the invoking control.

- [ ] **PARTIAL — File-level provenance and immutable caches.**  
  **Reference:** `R/pipeline/core/{fetch,source,store}.py`, `R/pipeline/build/catalog.py`, `R/pipeline/sources/*.py`; `sources.json` list entries `{id,title,publisher,homepage,license,description,used_for,vintage,files[]}`, with each file `{file,url,retrieved,sha256,bytes}` and partial-download note when applicable. MVP instead wraps a four-source object and has `retrievedAt:null`.  
  **China behavior:** keep original raw inputs immutable; new downloads go to the separate full-version cache with manifests, license/terms, actual URL, retrieval timestamp, size and SHA-256. Secondary compilations are labelled secondary and do not masquerade as an official API. Do not invent the missing retrieval date for old caches. Only files used by the latest process are cited.  
  **Automated:** manifest/output checksum matches bytes, used-file filtering, offline missing-file failure, atomic writes, deterministic catalog, source-ID referential integrity and license/caveat presence. Old-cache retrieval remains null unless independently evidenced.  
  **Real browser:** every displayed number/lens/site can navigate to its source/method entry; source URL/checksum/vintage/caveat and coverage are visible. A user can distinguish publisher, secondary compiler, map-art approximation and derived estimate.

- [ ] **PARTIAL — Loading, optional data, errors and explicit null/zero behavior.**  
  **Reference:** `R/web/js/main.js loadJSON/loadData`, optional eager/lazy contracts in `R/docs/DATA_CONTRACTS.md`, and empty-state handling in Advisors/City View. China: retain self-contained static operation, a useful load error, cached promises, no duplicate fetch, and scoped degradation. Required core failure is explicit; an optional 404 is null and does not erase working modules.  
  **Automated:** fault-inject core 404, optional 404, invalid JSON, malformed values and slow responses; verify promise caching, no unhandled rejection, no `NaN/undefined`, no null→0 in JSON or formatting, and retry policy if provided.  
  **Real browser:** run offline after local assets are available, block each optional file in turn, throttle City View/Advisor requests, and observe actionable Chinese error/empty/loading text with the rest of the map still usable. Unexpected runtime third-party requests fail the test.

---

## 9. Sharing, search, URL state, help, mobile and accessibility

- [ ] **PARTIAL — Search and entity navigation.**  
  **Reference:** `R/web/js/app/search.js`, `R/web/js/main.js`; exact/prefix/word-prefix/substring ranking, population ties, abbreviations, eight results, keyboard active descendant, selection flies/opens entity. MVP already supports Chinese/English province and selected-city search.  
  **China behavior:** preserve Chinese and source English names, adcodes/stable IDs, unambiguous Suzhou/宿州-type handling and reviewed fallback names. Add pinyin/aliases only from a reviewed mapping, not generated fake translations. Keep Natural Earth point results distinct from official metro/city records until reconciled.  
  **Automated:** exact/prefix/substring/alias ranking, Chinese and English, duplicate/disambiguated names, null population ties, no-match, keyboard wrap and result-to-ID mapping.  
  **Real browser:** `/` and Ctrl/Cmd-K focus/select query; arrows/Enter/mouse/touch choose Guangdong and Shenzhen and open exact details; test duplicate Suzhou names and unknown text; Esc and outside click restore focus/close without changing selection.

- [ ] **MISSING — Complete deep-link/hash and history contract.**  
  **Reference:** `R/web/js/app/{urlstate,api}.js`, `R/docs/DATA_CONTRACTS.md Browser extension API`; core `lens,city,state,at`, extension `advisor,layers,view`, `layers=none`, late-registered keys, camera relative zoom, 350 ms debounce, flight destination written promptly, lens/selection/mode push history while camera moves replace.  
  **China behavior:** use China IDs and adcode/name aliases with an unambiguous canonical form. Preserve category band/filter state too if the China UI exposes it as shareable; never produce a URL that reopens different data because an ID was recycled.  
  **Automated:** parse/format round trips, unknown IDs, reserved keys, late keys, all-off layers, `at` relative scale across screen sizes, debounce/flush and push-versus-replace sequences.  
  **Real browser:** copy/open links for terrain/lens, province/city, City View, each Advisor and layer combination on desktop and phone; Back/Forward undo in the documented order; reload during/after a flight frames the same destination.

- [ ] **MISSING — Share popover, clipboard fallback and true off-screen image.**  
  **Reference:** `R/web/js/app/share.js`, `R/web/js/render/snapshot.js`, `R/web/js/main.js renderShareMap`, `R/web/index.html` social metadata and `og-image.png`; copy link or download 1600×900 PNG with caption, lens/legend, selection, credits/site, vignette and actual static/overlay/banner state.  
  **China behavior:** Chinese title/caption/credits and CNY/units, configured public site URL, correct China selection/lens/layers/highlights/City View marks, no hover tooltip/panel, and no US branding/data. Clipboard denial exposes a selectable URL. Filenames use a safe ChinaCiv/lens/place slug without losing readable meaning.  
  **Automated:** `composeImage` dimensions/colors/nonblank pixels and caption fixtures; `renderToCanvas` does not mutate live cache/camera; snapshot flags, layer visibility and highlight inclusion; PNG signature/blob/download name; clipboard success/failure.  
  **Real browser:** copy a deep link, deny clipboard and use fallback, download images for terrain/lens/province/city/City View/Advisor, open the PNG and compare map extent/legend/values/credits to the live view, and verify 1200×630 social-card asset/metadata use the deployment’s absolute URLs.

- [ ] **PARTIAL — Minimap, keyboard/mouse help and layered close behavior.**  
  **Reference:** `R/web/js/ui/minimap.js`, `R/web/js/app/help.js`, `R/web/js/main.js`; current-colour thumbnail, draggable viewport rectangle/jump, mobile minimap toggle, complete shortcut sheet, and topmost-first Esc handling.  
  **China behavior:** preserve existing +/-/0/?/Esc while adding arrows/WASD, L/Shift-L, R, Ctrl/Cmd-K, double-tap/pinch and minimap help. Esc closes Help/search/share/report/lens picker/map menu/Almanac/mode/panel in the correct visible order, not several at once.  
  **Automated:** minimap colour rebuild and viewport mapping, drag state, shortcut routing while typing/focused on controls, close-stack priority and focus restoration.  
  **Real browser:** click/drag minimap at several zooms and after lens changes; toggle on phone; execute every shortcut in Help; open nested combinations and step Esc while observing focus and URL state.

- [ ] **MVP-PASS for basic layout / MISSING for full mobile and accessibility parity.**  
  **Reference:** `R/web/css/{style,cityview,advisors}.css`, responsive logic in `main.js`, City View/Advisor docks, topbar overflow and touch charts. MVP proves only a basic 390 px layout.  
  **China behavior:** responsive Chinese top bar/search/lens controls, dock-to-bottom-sheet conversion, swipe-to-close, usable map visible area, touch targets, safe-area insets, horizontal overflow cues, and no hidden caveats that are essential to interpretation. All canvas charts have textual names/values; dialogs trap/restore focus; tabs/sliders/tables/scatter support documented keyboard action; reduced motion and DPR are honored.  
  **Automated:** accessibility-tree/name/role/state assertions, viewport CSS rules, focus-order tests, touch threshold tests, reduced-motion branches and automated axe scan (supplemented manually).  
  **Real browser:** run the full matrix with real touch emulation and keyboard-only; rotate with each panel/mode open, use 200% zoom and Chinese fallback fonts, inspect safe areas and screen-reader announcements. No major horizontal overflow, unreachable control, obscured selected place, or essential caveat available only on hover.

---

## 10. Art gallery

- [ ] **MISSING — `/dev/art.html` uses the real production renderers.**  
  **Reference:** `R/web/dev/art.html`, `R/web/dev/gallery.js`. Sections/navigation: Terrain (cover×relief), Landscape, City tiles, Water, Map layers, Sites, Citizens, Icons, Banners; Trailer link; hex outlines, light page, LOD labels, Reload art, rendering time/DPR/sprite statistics. Everything except real-city banner examples is explicitly synthetic.  
  **China behavior:** retain the same developer capability with China classes, names, geographic edge cases, inset examples and actual production data for real-record specimens. Use the same imported painter/layer factories as the live app—no separately mocked screenshot components. Synthetic records stay in the gallery and are visibly labelled; no US record or metric becomes a China example.  
  **Automated:** each section completes without exception and produces bounded nonblank canvases; gallery/live painter identity and layer signatures match; toggles re-render; all source-backed specimens have valid IDs; no gallery fixture appears in production JSON/Almanac.  
  **Real browser:** open every anchor at DPR 1/2, toggle outlines/light/LOD/reload, inspect every specimen at far/mid/near/close, compare live map and gallery for the same records, and confirm failed data loading produces a localized error rather than a blank unexplained section.

- [ ] **MISSING — Exhaustive gallery matrices and performance diagnostics.**  
  **Reference:** `gallery.js renderTerrain/renderScene/renderCities/renderWater/renderLayers/renderSites/renderCitizens/renderIcons/renderBanners`; terrain at Rpx 8/14/28/60, mixed forest cases, a coast/lake/river/border/city scene, every city class/capital, water/river ranks, every improvement/fort/wonder motif/marker/citizen/icon, banner names/growth/selection/yield tiers, and layer timing in canvas titles.  
  **China behavior:** add Chinese long/short/multi-script labels, municipalities, Hong Kong/Macau/Taiwan null cases, South China Sea inset, dense cities and genuine null/suppression examples. Citizens vary only by neutral presentation variants—not ethnicity stereotypes. Diagnostic numbers must be measured, not hard-coded.  
  **Automated:** manifest enumerates all expected specimens so adding a type without gallery coverage fails; pixel checks cover each; sprite counters/timing are numeric and bounded; deterministic rerender hash.  
  **Real browser:** review the matrix at all LODs and the synthetic landscape, record actual render/sprite times, and test a deliberately failing painter to confirm the failing section is named while other sections still render.

---

## 11. Trailer maker and original synthesized soundtrack

All items are **MISSING** in the MVP. They need new implementation and depend on the real data for whichever scenes are shown; do not fill missing China systems with US footage or invented captions.

### 11.1 Stage, storyboard, UI and encoding

- [ ] **Headless stage reuses live data/renderers.**  
  **Reference:** `R/web/dev/trailer/stage.js`; loads world/cities/nation/lenses/sources/resources/states/infrastructure/military/wonders/trade/districts/citizens; `stage.render(canvas,view)` supports camera/rpx, lens, layer switches, banners/resources/labels, City View ID and deterministic City View animation time. Uses `render/snapshot.js`, `ext/layers`, and City View model/map layer.  
  **China behavior:** load only China production files; unavailable optional systems produce a declared omitted scene or an honest re-storyboard, never US fallback. Camera, lens, layers, banners, resources, highlights and City View match live output.  
  **Automated:** stage schema/load failures, every view flag, deterministic frame hashes for fixed inputs/time, no live-cache mutation, and no request for US files.  
  **Real browser:** render the same China lens/city/layer configuration in app and stage and compare pixels/records; switch City View animation time and reduced-motion equivalent; verify no external runtime service is needed.

- [ ] **Editable China storyboard, captions and transitions.**  
  **Reference:** `R/web/dev/trailer/storyboard.js` and `overlays.js`; `CONFIG` title/subtitle/URL/CTA, 30 fps, 1920×1080, data-derived `gatherFacts`, camera `camAt/camZoom/camFly`, shot cues and `activeShots`. Reference scenes cover title, terrain, city, lenses, improvements, City View, trade and end card; effects include title/end cards, captions/source labels, chips, lens legends, pulse ring, City View panel/citizens/districts, caravans/route glow, vignette/darken, crossfade/dip/punch/continuous cuts.  
  **China behavior:** original China title/tagline/URL and reviewed China locations; every number/caption comes from generated China data or an explicit editorial label. Choose shots from available real systems, keep source and vintage on screen, and never state a count/feature that the data does not contain. Score cues derive from shot times.  
  **Automated:** shot times ordered/finite, frame count and active-shot boundaries, data-derived fact assertions, invalid/missing optional scene handling, camera interpolation and transition alpha/dip/punch tests.  
  **Real browser:** scrub first/middle/last frame of every shot and transition; inspect Chinese line wrapping, captions, source labels, lens legends and cards at 1080p; no blank frame, US place/data, abrupt unintended jump, text clipping, or caption contradicting the map.

- [ ] **Trailer UI, automation, review stills and failure reporting.**  
  **Reference:** `R/web/dev/trailer.html`, `main.js`; Render, Download MP4, Self-test muxer, 2× supersampling, Sound, scrub/time, progress; `window.__trailer` `preview/render/audio/snap/motion/selfTest/muxMp4/stage/sb/state/blob`; optional explicit local receiver at `127.0.0.1:8799` for MP4/JPEG/WAV.  
  **China behavior:** preserve scrub/render/download/sound/SS controls and automation API; disable duplicate render and impossible download, expose phase/frame/error/bytes/time. Saving to a receiver is opt-in local development only, never a hidden runtime upload.  
  **Automated:** control state transitions, scrub clamps, duplicate-render rejection, preview hashes, review-frame set, motion metric and receiver-off error path.  
  **Real browser:** scrub all scenes, toggle SS/sound, run self-test, start/cannot-double-start render, watch progress, download and reopen the result. Test receiver absent and present only with explicit local authorization; failures leave an actionable Chinese/technical error, not a fake success state.

- [ ] **WebCodecs H.264/AAC and MP4 mux/read-back correctness.**  
  **Reference:** `R/web/dev/trailer/{main,mp4,mp4.test}.js`; 1920×1080, 30 fps, 900 frames for the 30 s reference, H.264 config fallback, keyframe every 60, backpressure, AAC-LC stereo 48 kHz/192 kbps, measured priming/edit list, faststart `ftyp,moov,mdat`, interleaved chunks, co64 support and read-back validation.  
  **China behavior:** retain browser-only encoding and the same structural guarantees for the chosen China duration; no server-side/native dependency is secretly required. Unsupported browsers get a clear unsupported message while scrub/gallery remain usable.  
  **Automated:** run and extend `runMp4SelfTest`; validate sample count/order/timestamps/keyframes, avcC/colour metadata, AAC ASC/priming, box sizes/offsets and read-back track/sample counts. Test silent and audio outputs and large-file/co64 branches using fixtures.  
  **Real browser:** render the complete trailer in a supported Chromium, parse the actual downloaded MP4, verify exact dimensions/frame rate/duration/track counts, play it from start to finish with audio/video synchronization, and spot-check frames/cues. Repeat silent mode. Firefox/Safari unsupported behavior is verified rather than claimed compatible without a pass.

### 11.2 Soundtrack

- [ ] **Original code-synthesized score tied to storyboard cues.**  
  **Reference:** `R/web/dev/trailer/score.js`; original D-major motif and arrangement synthesized with Web Audio, no samples; seeded PRNG; strings/brass/bass/drone/percussion/chimes/lead, storyboard-derived chords/hits/risers/bells/horn, smooth envelopes/reverb/fade; `buildScore(sb)` returns `AudioBuffer` and timing/mastering stats.  
  **China behavior:** compose and document an original ChinaCiv score (a new composition, not a copied recording or stereotyped “Chinese” sample pack), synthesize locally, and derive accents/chimes/cadence from the China storyboard’s actual shot and lens/layer/City View cues. Re-timing the storyboard re-times the music; no fabricated live-audio or external-soundtrack claim.  
  **Automated:** fixed seed and storyboard produce identical channel samples/stats; all required shot IDs/cues are validated; notes/events lie within duration; no clipping/NaN/silent accidental buses; cue changes move the corresponding stats/events.  
  **Real browser:** render and listen through title, each lens/layer entrance, City View and end card; verify cues align with visible events, no clicks/pops or premature cutoff, Sound off produces a truly silent/no-audio-track output as designed, and repeated renders sound identical.

- [ ] **Measured mastering, WAV and AAC synchronization.**  
  **Reference:** `score.js` `loudness`, 4× true-peak estimate, limiter/master loop, `toWav` 24-bit PCM; target −16 LUFS and true-peak ceiling −1.2 dBTP; `main.js makeAudio`, AAC impulse-based priming measurement and edit-list handling.  
  **China behavior:** retain measured—not asserted—mastering and synchronization for the new composition. Export duration equals the China storyboard; mastering failure blocks the audio render instead of printing a success message.  
  **Automated:** `loudness`/true-peak tests on known synthesized signals, 24-bit WAV header/length/sample round trip, AAC frame order/coverage, priming impulse measurement, edit-list duration and `masterOk` thresholds.  
  **Real browser:** inspect returned LUFS/true peak/sample stats and WAV in an independent player/analyzer, verify AAC/MP4 starts at zero with no priming gap and ends with the picture, and confirm an induced mastering failure is surfaced honestly.

---

## 12. Extension API and embedding architecture

Reference contract: `R/web/js/app/api.js`, the extension assembly in `R/web/js/main.js`, `R/web/js/ext/index.js`, and `R/docs/DATA_CONTRACTS.md §Browser extension API`. The MVP has no equivalent public API.

- [ ] **MISSING — Data, events, selection, lenses and camera API.**  
  **China behavior:** expose `window.__app`; core `app.data`, cached `loadData(name)` with safe names/null-on-optional-missing and `data` event, `loadCounties()` or an explicitly named China equivalent; `on/off/emit`; `selectCity/selectState/clearSelection`; `setLens/setBand`; `flyTo/fitBounds/home/visibleArea/isMobile`; `cellAt/hitCity/hitResource/hitLayer`; `setHighlight/highlightBounds`; resource filter/show controls. China IDs and administrative aliases must be documented; methods never return fabricated records for unknown IDs.  
  **Automated:** a small extension fixture tests every method, event order/consumption, one-fetch promise caching, invalid names/IDs, null optionals, highlight bounds and camera conversions.  
  **Real browser:** install a console/test extension that loads data, selects and frames a province/city, sets a lens/band and highlights it, then unregisters/restores state; reload its deep link and verify the same visible result with no errors.

- [ ] **MISSING — Static layers, overlays, z-order, hit/tooltips/click and snapshots.**  
  **China behavior:** implement `registerStaticLayer/unregister/staticLayers`, `registerOverlay/unregister`, world/screen transforms, visible cell culling, `minRpx/maxRpx`, `visible/sig/warm`, z slots, highest-first hit testing, escaped tooltip contract, mode-dependent click order, snapshot flags and error isolation. Cache keys include layer ID/visibility/signature. City/fort/wonder/trade hit-item shapes remain consistent because Advisors depend on them.  
  **Automated:** duplicate ID replacement, unregister, z ties/order, zoom visibility, cache invalidation, pan/zoom hit alignment, HTML escaping, click consumption before/after modes, throwing-layer isolation and snapshot inclusion/exclusion.  
  **Real browser:** test extension draws a labelled synthetic marker (test only), responds to hover/click at several zooms, cooperates with city/City View/Advisor clicks, appears correctly in a shared PNG and disappears cleanly without leaving animation/fetch/event state.

- [ ] **MISSING — Modes, docks, top buttons, map toggles and extension hash keys.**  
  **China behavior:** `registerMode/setMode/hasMode` provide one active mode with enter/exit/onEscape; `ui.dock/undock/dockWidth/isDockOpen/addTopButton/toast`; `ui.addMapToggle/mapToggles/setMapToggle`; `hash.register/update|soon/flush/value`. Preserve late registration, `layers=none`, unknown future IDs, usable-area reflow, dock camera framing and cleanup.  
  **Automated:** mutually exclusive mode transitions, exception safety, Esc handling, dock side/width behavior, duplicate buttons/toggles, defaults and URL hash synchronization, reserved hash keys and unregister.  
  **Real browser:** switch City View↔Advisor↔test mode, use Back/Esc, resize/dock on desktop and bottom-sheet phone, toggle layers by menu and API, reload all-off and not-yet-loaded toggle links, and confirm prior camera/lens/resource state is restored.

- [ ] **MISSING — Documented extension stability, performance and debug handles.**  
  **China behavior:** maintain a China data-contract document and API examples; identify stable versus debug-only handles (`cityView.model`, `mapArt`, performance stats). Extensions cull/precompute, avoid perpetual animation, and cannot stop the base map by throwing. New fields update City View/Advisors/Explorer readers and tests together.  
  **Automated:** contract coverage checks the exported surface and docs; layer timing fixtures and memory/idle frame checks; missing optional output is NOTE, not a fake pass.  
  **Real browser:** run the example extension against a production build, simulate a failing extension and slow data, inspect console/diagnostics, and verify base navigation/share/export remain functional and idle CPU returns to rest.

---

## 13. Pipeline, packaging, licensing and distribution

- [ ] **MVP-PASS for small deterministic build / MISSING for full source→interim→builder architecture.**  
  **Reference:** `R/pipeline/__main__.py`, `core/{fetch,source,store,paths}.py`, `build/__init__.py`, `check.py`; automatic Source/Builder discovery, `REQUIRES/PRODUCES`, dependency order and staleness, cached downloads/manifests, `--offline`, atomic JSON, builder-level PASS/NOTE/WARN/FAIL checks and `all` gate.  
  **China behavior:** preserve the existing deterministic cached MVP build while adding full China sources in a separate cache. Every builder declares inputs/outputs, source provenance and validation; no network in offline mode; a missing required source fails early, while a truly optional missing output is honestly noted. US reference data are excluded. Derived values are reproducible and `null` rules are universal.  
  **Automated:** discovery/dependency/staleness/relative-helper tests, selective `--deps`, offline success/failure, partial download metadata, atomic write and deterministic rebuild. Full `check` validates every core/optional contract and exits nonzero on FAIL. Keep existing MVP tests passing unchanged.  
  **Real browser:** build twice from caches, serve the output with no runtime external calls, exercise every enabled module, then delete/block each optional dataset and verify its scoped empty state. Record actual commands/logs; never substitute HTTP smoke for functional checks.

- [ ] **MISSING — Deterministic deploy and source packages.**  
  **Reference:** `R/pipeline/package.py`; `pipeline package` produces `usaciv.zip` and `dist/usaciv/`, excludes `web/dev` from the public site, includes `usaciv-source.zip` linked from Help, excludes raw downloads/caches/build artifacts, uses sorted entries/fixed timestamps/0644 and deterministic compression.  
  **China behavior:** produce clearly named ChinaCiv archives and source archive, with generated China data, required license/attribution, README/run instructions and data contracts. Dev gallery/trailer ship in source, not the public bundle unless explicitly intended. Raw public downloads follow their licenses and are not inadvertently redistributed. Configure canonical/OG/share/trailer site URLs together.  
  **Automated:** package twice and compare SHA-256; inspect sorted paths/timestamps/modes; forbid `.pyc`, `.part`, caches, secrets, US production data and unintended dev files; verify required JSON/art/source/license entries and Help archive target. Unzip to a clean temporary path and run checks there.  
  **Real browser:** serve the unpacked public bundle at a subpath, open core/deep links and download source archive; confirm all required assets load and no source-tree path is assumed. Serve the source bundle separately to verify gallery/trailer still work. No deployment or git push is implied by package success.

- [ ] **PARTIAL — Attribution, license, map compliance and honest product framing.**  
  **Reference:** `R/LICENSE`, README credits; MVP `web/LICENSE-USACIV.txt`, source dialog and map notice. China: preserve MIT code attribution/license and third-party data licenses, distinguish original China code/art/composition, and retain “data visualization, not a turn-based game” where appropriate. Replace demo DataV geometry with approved standard-map data and complete applicable review before public production.  
  **Automated:** required license/copyright/credit files and in-app links exist; third-party asset/source inventory is complete; production data contain no US agency measures or fake public-source claims; compliance status is not auto-marked complete without evidence.  
  **Real browser:** visible branding, credits, limitations and map notice are readable on desktop/mobile and in share/trailer assets; users can find the source code and every data source. No public-deployment claim is made by this checklist.

---

## 14. Consolidated new-public-data register

This register prevents “UI complete” from being mistaken for “content complete.” Each acquisition needs a verified public source, license/terms, actual URLs/files, retrieval provenance, geographic coverage, stable IDs/crosswalk, vintage/units, processing recipe, null/suppression semantics, automated source-to-output checks, and a visible Almanac entry. Candidate publisher names are not evidence; do not cite a source until the actual file has been obtained and inspected.

| Data package | Unlocks | What the current cache can and cannot do | Parity disposition |
|---|---|---|---|
| Approved standard map; national/neighbouring coast, lakes and rivers | production geography, shore/water/river art, compliant public map | DataV has province geometry and `100000_JD`, but not physical water/river statistics or production approval | **NEW PUBLIC DATA**; retain technical-demo notice until replaced/reviewed |
| Elevation/bathymetry and classified land cover | relief, snow, terrain textures/glyph placement, forest/farmland/built-up lenses, city spill, City View land pills | Province polygons and hex centres cannot provide elevation or cover | **NEW PUBLIC DATA** |
| County/prefecture boundaries, population, land area and crosswalks | real sub-province table, density, People/Prosperity/Knowledge/Explorer, metro footprints | 34 provinces may not be duplicated as local rows; 25 km centre association is not a statistical crosswalk | **NEW PUBLIC DATA** |
| Reviewed city/metro geography and coherent current/historical population | city model, like-for-like growth, ranks/peers, footprints and comparisons | 80 Natural Earth points provide mixed-vintage `pop_max`, not official current city/metro populations | **NEW PUBLIC DATA**; keep NE values labelled if displayed |
| Compatible city/province/national GDP and industry detail | Gold, per-person measures where compatible, Economy/City View GDP-by-industry | Only 2024 revised province GDP totals exist; no national/city totals or industry split | **NEW PUBLIC DATA**; never divide by 2020 population under the existing rule |
| Employment by industry/occupation and unemployment | Food/Production/Science/Culture, workforce, LQ, Economy/Knowledge/Land reports | No employment or labour-force data are cached | **NEW PUBLIC DATA** |
| Income, housing value/price, rent, tenure, poverty/welfare, insurance | Prosperity panels/lenses/scatters and City View meters | None are cached; related concepts are not interchangeable | **NEW PUBLIC DATA** or explicit null/unavailable panels |
| Age, education, birthplace/origin and commute tables | Citizens figures, People/Knowledge lenses, City View demographics | Province total population cannot be disaggregated into citizens | **NEW PUBLIC DATA** |
| Energy generation and storage sites/capacity/status | power resources, Energy advisor, province/city mapped capacity | No site/capacity data; art glyphs are not data | **NEW PUBLIC DATA** |
| Mines/minerals and geological plays | mineral/oil/gas resources and tooltips | No production/employment/geology data | **NEW PUBLIC DATA** |
| Road/rail geometry, ports throughput and airport passenger/cargo statistics | improvements and Commerce rankings | No transport geometry or hub statistics | **NEW PUBLIC DATA** |
| Public OD freight flows, modes, commodities and zones | trade routes and Commerce | No flows; a road/path alone is not evidence of freight value or route | **NEW PUBLIC DATA** |
| Lawfully public military aggregate/site/boundary/personnel/spending and veteran statistics | Military map/advisor and any public Encampment rule | Nothing suitable is cached; indirect inference is prohibited | **NEW PUBLIC DATA**, subject to legal/safety review; otherwise honest empty state |
| Parks/heritage/landmarks visits, designation, boundaries; university R&D/enrollment | wonders, Culture advisor, protected land, university/landmark metrics | No records or boundaries; curated labels alone do not supply metrics | **NEW PUBLIC DATA**; editorial curation must be identified |
| Disaster declaration/event/loss records and health/wellbeing/public-amenity measures | disaster lens/Culture dashboard, Amenities/wellbeing | None are cached; different concepts must not be merged to make a chart | **NEW PUBLIC DATA** or explicit unavailable state |
| Faith/adherent and veteran local measures where a lawful comparable publication exists | corresponding lenses/Explorer fields | No cache support; demographics, heritage sites or military sites cannot be used as proxies | **NEW PUBLIC DATA**; if unavailable, null and explanation, never invented plurality |

### Final release gate

- [ ] **Full functional parity sign-off.** Every applicable feature above has a linked implementation change, source/cache evidence, named automated test, real-browser evidence and reviewer sign-off. Every unsupported China equivalent is explicitly documented as an empty/substituted capability and its parity status is not overstated.
- [ ] **Cross-feature numerical consistency.** Map, tooltip, panels, City View, reports, all Advisors, Explorer, Almanac, share PNG, trailer captions and generated JSON agree on sampled records, units, vintages, ranks, filters and null/suppressed/estimated semantics.
- [ ] **No fabricated completion.** Automated scans and human review find no US production values relabelled as China, no province-as-county duplication, no Natural Earth mixed estimates promoted to official 2026 statistics, no random/demo production records, no guessed military details, no fake citations/URLs, and no fabricated test results.
- [ ] **Whole-product browser rehearsal.** From the actual deploy package, complete a desktop and touch journey covering navigation/search/share, every lens, improvements/resources/military/wonders/trade, City View, all nine Advisors and Explorer, Almanac/source links, gallery, trailer preview/encode/score, and an extension fixture. All required tests and browser assertions pass with zero uncaught errors/failed required requests and within measured performance budgets.
