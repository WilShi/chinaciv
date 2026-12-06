# ChinaCiv full feature set: practical public-data mapping

Research date: **2026-11-26 (UTC)**. This is a source and implementation map, not a claim that all USACIV features have a Chinese equivalent.

## 1. Decision summary

A useful, offline ChinaCiv can be built, but it should not pretend to be a field-for-field Chinese USACIV.

* **Build now:** painted elevation/land-cover terrain, province economic and demographic panels, Natural Earth city points, generalized rivers/roads/rail, selected power-plant and mineral-deposit points, airport points, and clearly named provincial statistics. A USGS China-specific geodatabase adds broad but multi-vintage infrastructure and resource geometry.
* **Build with manual verification and rights review:** NBS yearbook/census figures published as JPG tables; CAAC airport activity; port throughput; Ministry of Education institution lists; official heritage/park lists. “Publicly readable” is **not** the same as open-licensed.
* **Use narrower resource/trade features:** WRI supplies coarse global shale-basin/play proxies, not official current Chinese play boundaries. NBS table 16-16, **国家铁路地区间货物交流 (2024年)**, can support province-to-province **national-rail tonnage** arcs. It is not FAF: no all-mode metro flows, freight value, or complete commodity assignment. Do not turn tonnes into dollars or route paths into observed shipment paths.
* **Keep unavailable fields null:** a nationwide public QCEW/BEA/ACS equivalent at county or metro level; official current city populations for every Natural Earth point; comprehensive operating-mine production and **official play-scale** shale polygons; county veteran status; province/county defence spending and personnel; and county religion adherence. No zero-filled or inferred replacements.
* **Do not map active military installations from unofficial geolocation sources.** Lawful official publications support national defence context and national active-duty demographic appendix tables, not USACIV-style forts/ranges or provincial troop counts.
* **Resolve map compliance before publication.** The current DataV polygons are a technical-demo geometry, not approved standard-map data. Open global data does not exempt a public China map from applicable map review, boundary, coordinate, attribution, or security rules.

The recommended first full release therefore has working layers and advisors where evidence exists, and explicit **“not published at this geography / not comparable”** states elsewhere. Optional-file absence must not break the map.

## 2. What was inspected

Inputs were the reference `reference/usaciv-full/usaciv/README.md`, its v2 contract at `reference/usaciv-full/usaciv/docs/DATA_CONTRACTS.md` (there is no project-root `docs/DATA_CONTRACTS.md` at research time), and every file currently in `data/raw/`.

The reference has 31 sources and these principal outputs: `world`, `cities`, `states`, `nation`, `lenses`, `resources`, `counties`, `citizens`, `districts`, `infrastructure`, `trade`, `military`, `wonders`, `disasters`, and `sources`. Its most important integrity rules carry over unchanged: missing is `null`, never zero; selection rules are published; vintages and units are explicit; mapped-site totals are not regional totals; and derived routes are drawing aids rather than observed routes.

### Current raw inventory

| Cached file | Bytes / SHA-256 | Actual content and usable vintage | Limitation |
|---|---|---|---|
| `china_provinces.geojson` | 582,522; `99adfeded5223848bbe37a0a12f8023e11ee12161c7800521c27db42fdeac275` | 35 features: 34 named provincial features plus `100000_JD`; from `https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json` | Cache year unstated; DataV documents its AMap-derived service as 2021-05 and **GCJ-02**, not WGS84/CGCS2000. Terms say **仅供学习交流使用**; no general redistribution grant or approved-boundary status. |
| `natural_earth_cities.geojson` | 4,932,147; `fd3fa867a320cbd5c5b6bb5bc550afeec2939fb2cef688e508007282a55ac42f` | 7,342 global points; filter `adm0name == "China"`; `pop_max` is an estimate with mixed definitions/vintages | Cached from mutable `master`; not a current official city population register. Preserve the hash and do not call the selected 80 cities a complete list. |
| `List_of_Chinese_administrative_divisions_by_GDP.html` | 319,333; `de9af839cd40a65a69451fc0e265a1bdf1d54e520764f38e293a871337b3fc8c` | Cached Wikipedia secondary compilation; table index 3, `2024(r)`, **million CNY** | Not an NBS API. Retain as a reproducible fallback, not proof of official publication status. |
| `List_of_Chinese_administrative_divisions_by_population.html` | 281,698; `cfb7b48f880902d0e4d8e83fe66cc64795aced5ea31073b268a5db46f3a30fd7` | Cached Wikipedia secondary compilation; table index 5, **2020 census persons** | Do not divide 2024 GDP by 2020 population or silently replace this with year-end 2024 estimates. |

No cached elevation, land-cover, county geometry/code, plant, mine, transport, freight, park, university, religion, wellbeing, disaster, military, or veteran source exists yet. Every such layer requires a new, checksummed input.

## 3. Source status vocabulary and common rules

* **C — cached:** usable in the existing offline MVP under its stated limitations.
* **O — open direct download:** a fixed file/query was identified; no API key; reuse terms are comparatively clear. A one-time downloader must cache it and record its final URL and hash.
* **M — official public table/manual processing:** directly readable or listed by an official index, but image/HTML/manual transcription, semantic review, and possibly redistribution review are required.
* **P — portal/conditional:** landing page, interactive query, registration, captcha, agreement, or unstable attachment discovery; not a deterministic no-key bulk source.
* **N — null/no verified equivalent:** no defensible nationwide public source was verified for the requested geography/semantics. This does not assert that no internal government data or scattered local publications exist.

Direct URLs below were checked on 2026-11-26 where stated. HTTP success demonstrates reachability, not data accuracy or permanent availability. URLs returning 404 or otherwise failing are not offered as working downloads. Official NBS yearbook pages show **©中国统计出版社**; do not label those images CC0/open data. Similar caution applies to other government publications unless a specific reuse licence is present.

### Shared ingestion rules

1. **Freeze every snapshot.** Save original bytes, exact request and final redirect URL, retrieval UTC, SHA-256, bytes, HTTP content type, publication year, reference period, geographic level, CRS, units by column, licence/terms URL, and processing version. Never use an unrecorded `latest` response in a release.
2. **Separate dates.** Store `reference_year`, `publication_year`, `retrieved_at`, and revision status independently. “2025 yearbook” normally contains 2024 reference-year data.
3. **Preserve meaning.** Store `spatial_level` (`national`, `province`, `prefecture`, `county`, `point`, `hex`), `residence_vs_workplace`, `survey_or_administrative`, and `estimate/model/provisional/final` flags. Do not invent CBSA/FIPS/NAICS identifiers.
4. **Use reviewed identifiers.** Six-digit administrative codes are strings and need a code vintage. Natural Earth points use `ne:<ne_id>`; administrative cities use `adcode:<code>`; a Natural Earth point must not silently become a prefecture or metro.
5. **Normalize only after transcription checks.** For example, `亿元 × 100,000,000` to CNY, `万元 × 10,000` to CNY, `万人 × 10,000` to persons, and `万吨 × 10,000` to tonnes. Keep original values and unit strings. Shares are 0–1 in browser JSON.
6. **Blank is not zero.** Distinguish `not_published`, `not_applicable`, `suppressed`, `outside_coverage`, `not_geocoded`, and `not_yet_ingested` in interim metadata even when browser values are all `null`.
7. **Handle coordinates explicitly.** Global products below normally use WGS84/EPSG:4326. DataV is documented as **GCJ-02**, so the existing DataV/Natural Earth mix needs an explicit alignment decision and regression checks. Other Chinese web-map sources also need documented CRS provenance; do not blindly apply or omit GCJ-02 conversion. Keep the original longitude/latitude before projection.
8. **Manual images need verification.** Use OCR only as an aid. Make a reviewed transcription CSV, retain the JPG hash, double-check every selected row/column, and test totals only where the source says totals should reconcile. Rounding and separately compiled totals can legitimately differ.

## 4. Geography, elevation, land cover, administrative geography

### 4.1 Boundaries, codes, lakes and rivers

| Status | Source and exact URL | Vintage / coverage / units | Terms, key and use |
|---|---|---|---|
| C | Aliyun DataV, cached `100000_full.json`; verified county example `https://geo.datav.aliyun.com/areas_v3/bound/130100_full.json` (22 Shijiazhuang district features) and single district `https://geo.datav.aliyun.com/areas_v3/bound/130102.json` | DataV/AMap page states **2021-05**; adcode/name/parentage/polygon GeoJSON in **GCJ-02 degrees** | No key. Documentation: `https://datav.aliyun.com/tools/atlas`; terms explicitly **仅供学习交流使用**, not open/commercial redistribution. Technical demo only, not official/current surveyed boundaries. Do not treat `100000_JD` as a province. |
| M | Ministry of Civil Affairs, fixed **2024 county-and-above codes**: `https://www.mca.gov.cn/mzsj/xzqh/2025/202401xzqh.html`; current interactive database `https://zwfw.mca.gov.cn/appsv2/xzqhcx/index.html` | Fixed 2024 six-digit province/prefecture/county codes, no login. Current portal reports through **2025-12-31**, including township codes; from 2026 codes move to the National Place Name Information Database | Codes are identifiers, **no geometry/statistics**. Functional development zones are excluded; Hong Kong/Macao/Taiwan lack lower-level entries in the static table. Current database is not a documented bulk file; terms `https://dmfw.mca.gov.cn/version.html` require attribution and restrict commercial verbatim republication. The tested 2023 table remains `https://www.mca.gov.cn/mzsj/xzqh/2023/202301xzqh.html`. Familiar NBS 2022–2024 hierarchy URLs returned 404 and are not recommended. |
| O | Natural Earth v5.1.2, pinned GeoJSON base `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/`; files `ne_50m_lakes.geojson`, `ne_50m_rivers_lake_centerlines.geojson`, and `ne_10m_populated_places_simple.geojson` | Fixed release; global generalized geometry, lon/lat degrees; populated-place `pop_max` is people but mixed vintage/definition | Public domain; no key. Use for hydrographic art and city points, not legal boundaries or official city counts. Pinning avoids the current cache’s mutable `master` problem. |
| P | MNR standard-map service: `https://bzdt.tianditu.gov.cn/` (legacy/catalogue route `https://bzdt.ch.mnr.gov.cn/`) | Approved **JPG/EPS reference maps**, not county GIS vectors | No browsing key. Display the map-approval number; resizing/cropping/editing and derivative public maps can require review. Open licences on other layers do not remove map-compliance duties. |

For reviewed Chinese place labels, the full Natural Earth populated-places shapefile also carries multilingual names and external IDs: `https://naciscdn.org/naturalearth/10m/cultural/ne_10m_populated_places.zip`. Its embedded theme version is 5.1.2; the 7,342-point, WGS84 file was inspected. This is still a cartographic point register, not an administrative-city list; external IDs do not make name-only joins safe.

**P — official but restricted vector/acquisition routes.** NGCC's 1:1,000,000 public fundamental geographic data (`https://www.webmap.cn/commres.do?method=result100W`) is a 2021 edition with overall feature currency **2019**, 77 national sheets, CGCS2000 geographic degrees, hydrology/settlements/roads/rail/boundaries/terrain/vegetation/names. It needs registration/cart/login; its terms (`https://www.webmap.cn/main.do?method=otherService&clickFlag=service`) provide limited use and restrict transfer or direct inclusion in externally distributed products without permission. It is authoritative acquisition/reference, **not unrestricted ChinaCiv redistribution**.

Tianditu's administrative API documentation is `http://lbs.tianditu.gov.cn/server/administrative2.html`; it can return codes/centres/children/optional outlines but **requires a Tianditu API key**. No anonymous stable bulk file or fixed vintage was established; review service and redistribution terms before caching.

There is no verified, official, nationwide, county-complete, key-free open vector download in the current inputs. DataV may help a private technical prototype but does not resolve Chinese map approval or disputed-boundary issues. **geoBoundaries** is an open research fallback only: API `https://www.geoboundaries.org/api/current/gbOpen/CHN/ADM2`, represented boundary year **2017**, 2,391 units labelled `County Level`, layer-specific **PDDL 1.0** metadata. It is incomplete/currently mismatched to China's hierarchy and has third-party source/licence provenance; audit completeness, codes, political boundaries and licence provenance before any use. GADM is likewise restricted rather than public domain; record `https://gadm.org/license.html` and do not use it as an unrestricted production dataset.

### 4.2 Elevation and bathymetry

**O — Copernicus DEM GLO-30 Public, recommended for land relief.** Anonymous AWS S3, no account/key; global public land tiles, nominal 1 arc-second/30 m, 1°×1° Cloud-Optimized GeoTIFF, horizontal WGS84/EPSG:4326, elevation in **metres above EGM2008**. It is a **surface model** (vegetation/buildings can be present), not bare-earth terrain. The AWS COGs derive from the 2021 release, while source acquisitions/attribution span 2010–2018; 2021 is not a universal observation year. Tested China tile (HTTP 200, 41,074,825 bytes):

```text
https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N34_00_E108_00_DEM/Copernicus_DSM_COG_10_N34_00_E108_00_DEM.tif
```

Landing/specification: `https://registry.opendata.aws/copernicus-dem/` and `https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM`. The free **custom Copernicus licence**, not CC0/CC-BY, requires its prescribed notices: `https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf`. Public GLO-30 has excluded-country exceptions and no ocean tiles; enumerate and verify every required China tile rather than assuming complete coverage. Use ETOPO below for coherent ocean depth and as a fallback where land tiles are absent.

**O — NOAA ETOPO1 through ERDDAP.** Use the same public-domain source family as USACIV, with a China window:

```text
https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.csv?altitude%5B(17):5:(55)%5D%5B(72):5:(136)%5D
```

This fixed query returned HTTP 200 and 11,497,152 bytes during research. It covers 17–55°N, 72–136°E; stride 5 samples the 1-arc-minute grid at roughly 9 km. `altitude` is **metres**, latitude/longitude are degrees. Publisher: NOAA NCEI, via CoastWatch ERDDAP; product information: `https://www.ncei.noaa.gov/products/etopo-global-relief-model`. US Government public-domain terms apply unless a record says otherwise; no API key. ETOPO1 is a global model, not an official Chinese survey. The rectangle includes neighbouring countries and must be clipped/tested by map ownership. For 25 km hexes it is adequate for schematic mean relief, not precise peaks, legal elevations, or engineering. Save a smaller stride only after measuring download/memory cost.

### 4.3 Land cover

**O — ESA WorldCover 2021 v200, 10 m.** Product/access and licence: `https://esa-worldcover.org/en/data-access`; DOI `https://doi.org/10.5281/zenodo.7254221`. Coverage is global, tiles are 3°×3°, EPSG:4326 Cloud-Optimized GeoTIFF, 11 classes, categorical class IDs (not percentages). Licence **CC BY 4.0**; no key for public S3 files. Required map attribution includes `© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium`; follow the page’s full citation rule.

S3 index:

```text
https://esa-worldcover.s3.eu-central-1.amazonaws.com/?list-type=2&prefix=v200/2021/map/
```

Tested tile example (HTTP 200):

```text
https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N39E114_Map.tif
```

Enumerate intersecting tiles from the 3° grid and record every URL/hash; do not hard-code that one tile as China coverage. The invalid non-grid `N39E116` example returned 404 and is intentionally not a source.

Use an explicit crosswalk: 10 tree cover, 20 shrubland, 30 grassland, 40 cropland, 50 built-up, 60 bare/sparse vegetation, 70 snow/ice, 80 permanent water, 90 herbaceous wetland, 95 mangroves, 100 moss/lichen. **WorldCover does not distinguish deciduous/evergreen/mixed forest or pasture from other grass/cropland.** Prefer a `tree_cover` class over fabricating those distinctions. Aggregate sampled raster shares per hex and report resolution, sampling and overall product accuracy caveat (the publisher reports 76.7% for 2021 v200). Changes from WorldCover 2020 v100 are not pure real-world change because the algorithm changed.

**P — GlobeLand30, official Chinese alternative.** Publisher: Ministry of Natural Resources / National Geomatics Center of China. Global land snapshots for **2000, 2010 and 2020**, 30 m GeoTIFF, ten categorical land-cover classes, WGS84 with projected tiling. Service: `http://www.globallandcover.com/`; official release description: `https://ghzyj.sh.gov.cn/hyxw/20200927/174cff0750d745b28dae3a0962e09995.html`. Registration and a download application are required; no stable anonymous nationwide file or general redistribution authorization was verified. Free application is not an open licence. Prefer WorldCover for the first reproducible offline build and add GlobeLand30 only after its current agreement is accepted and cached.

### 4.4 Modelled population surface (optional, never official counts)

**O — EC JRC GHSL GHS-POP R2023A.** Product page: `https://human-settlement.emergency.copernicus.eu/ghs_pop2023.php`. Fixed global 2020, 100 m, Mollweide package:

```text
https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_POP_GLOBE_R2023A/GHS_POP_E2020_GLOBE_R2023A_54009_100/V1-0/GHS_POP_E2020_GLOBE_R2023A_54009_100_V1_0.zip
```

The URL returned HTTP 200 during research; it is a large global download (about 5.1 GB in the observed response), so a streaming/tiled alternative is preferable. Values are modelled **people per grid cell**, not official county population. Follow the GHSL reuse/citation conditions at `https://human-settlement.emergency.copernicus.eu/GHSLhowToCite.php`, the European Commission legal notice `https://commission.europa.eu/legal-notice_en`, and the package’s licence/citation files; acknowledgment and package-specific conditions apply. No API key. Label any resulting lens **“GHSL modelled population, 2020”**. Never reconcile it silently to census counts or use it to fill official-county nulls.

## 5. Province and city economy, population, industry and employment

### 5.1 Official NBS yearbook tables

The **中国统计年鉴2025** index is `https://www.stats.gov.cn/sj/ndsj/2025/indexch.htm`; its table index is `https://www.stats.gov.cn/sj/ndsj/2025/left.htm`. The editor’s note (`https://www.stats.gov.cn/sj/ndsj/2025/html/note.htm`) states that the yearbook mainly contains national/provincial **2024** data; national totals generally exclude Hong Kong, Macao and Taiwan, which have separate chapters and statistical systems. Historical values are subject to the newest yearbook’s revisions. Blanks mean unavailable/no value or a very small value, so a blank must not automatically become zero.

These are **M** sources: official, directly downloadable JPG tables, no API key, but not machine-readable open data and marked ©中国统计出版社. Cache each JPG and make a verified numeric extract with citations rather than republishing the images.

| Table and exact download | Geography / reference period | Units and honest use |
|---|---|---|
| `3-9 地区生产总值(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C03-09.jpg` | 31 mainland provincial units, 2024 | Current-price GDP and sector components in **100 million CNY (亿元)**; per-capita column, if used, is CNY/person with the table’s own population basis. Replace/fact-check the cached secondary GDP without calling it 2026 data. |
| `2-5 分地区年末人口数` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C02-05.jpg` | Province, year-end series | **10,000 persons (万人)**. Keep separate from 2020 census population. Do not mix year-end and census definitions in one growth rate without a like-for-like series. |
| `4-3 分地区就业人员构成(2024年底数)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C04-03.jpg` | Province, end-2024 | **Percent/composition by three sectors**, not QCEW establishment jobs. A percentage alone cannot populate absolute `employed` or `jobs`. |
| `4-3 分地区就业人员数(2023年底数)` — `https://www.stats.gov.cn/sj/ndsj/2024/html/C04-03.jpg` | Province, end-2023 | Total/three-sector employment in **10,000 persons (万人)**. This is the prior yearbook edition and a different table from 2025's percentages; preserve edition/year and do not silently substitute one for the other. |
| `6-18 分地区居民人均可支配收入` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C06-18.jpg` | Province, annual series | **CNY/person/year**, disposable income, not household median income. Province lens only. |
| `25-2 省会城市和计划单列市主要指标(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C25-02.jpg` | Provincial capitals and separately listed planned cities, 2024 | Mixed units printed by indicator; selected official city context only. It is not all prefectures, not a metro delineation, and not Natural Earth `pop_max`. |
| `19-16 35个大中城市主要指标完成情况(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C19-16.jpg` | 35 large/medium cities, 2024 | Primarily real-estate indicators, mixed units. Do not treat it as general city GDP/employment. |
| `9-15 发电装机容量` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C09-15.jpg` | National historical energy capacity | Installed capacity in **10,000 kW (万千瓦)**; convert to MW by ×10 only after checking the selected column header. Power capacity is not generation and not plant locations. |
| `9-19 分地区主要能源产品产量` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C09-19.jpg` | Province, 2024 | Mixed physical units (e.g. coal/oil mass, gas volume, electricity); retain each unit. Aggregate production, not mine/well sites. |
| `13-2 按行业分规模以上工业企业主要指标(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C13-02.jpg` | National by industrial sector, 2024 | Above-designated-size industrial enterprises only; mixed enterprise/financial/employment measures. Not total employment or all firms. |
| `20-3 高等学校科技活动情况` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C20-03.jpg` | National higher-education aggregate/time series | Personnel/projects/funds have different units. **No campus-level HERD equivalent.** |
| `20-7 分地区规模以上工业企业研究与试验发展(R&D)活动及专利情况(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C20-07.jpg` | Province, industrial enterprises above designated size, 2024 | Mixed personnel, project, expenditure and patent units; not whole-economy or university R&D. |
| `21-14 分地区普通、职业本专科学生情况(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C21-14.jpg` | Province, 2024 | Students in persons by published category; not university enrolment by campus. |
| `22-3 每千人口卫生技术人员` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C22-03.jpg` | Province/national series | **Health technical personnel per 1,000 population**; a health-resource lens, not wellbeing or mental distress. |
| `23-25 分地区公共图书馆基本情况(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C23-25.jpg` | Province, 2024 | Institutions, collections, visits etc. in the table’s separate units; possible culture context, not culture-sector jobs. |
| `23-28 分地区国有博物馆基本情况(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C23-28.jpg` | Province, 2024 | State-owned museum measures; not all museums or landmark points. |
| `8-25 分地区自然灾害损失情况(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C08-25.jpg` | Province, 2024 | Mixed affected-area, casualties and direct-loss units; annual loss, not event declarations or long-run risk. |
| `16-13 分地区货运量(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C16-13.jpg` | Province by published transport mode, 2024 | Freight volume in **10,000 metric tonnes (万吨)** by published mode; province freight context, not OD flows. Verify each modal column before conversion. |
| `16-16 国家铁路地区间货物交流(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C16-16.jpg` | Interregional national-rail OD matrix, 2024 | Freight mass in **10,000 metric tonnes (万吨)**, not value; rail only. Read the title/header/footnotes during transcription and preserve origin/destination direction. No shipment route is published. |
| `16-25 沿海港口货物吞吐量` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C16-25.jpg` | Named coastal ports, annual series | Port throughput in **10,000 metric tonnes (万吨)**; throughput is not trade value or a port’s exact centroid. Join coordinates independently with review. |
| `11-8` and `11-9 分地区货物进出口总额(2024年)` — `https://www.stats.gov.cn/sj/ndsj/2025/html/C11-08.jpg`, `https://www.stats.gov.cn/sj/ndsj/2025/html/C11-09.jpg` | Province, 2024, two published breakdowns | Preserve the two bases and CNY/USD units exactly; do not add them or describe them as domestic freight. |

For image tables whose columns mix units, the reviewed extract—not this document—is the final authority. A field whose unit/header has not been verified stays uningested. This is preferable to silently guessing a conversion.

### 5.2 2020 population census: useful but not ACS/QCEW

**M — 中国人口普查年鉴-2020**, index `https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/indexch.htm`, table index `https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/left.htm`, editor’s note `https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/html/note.htm`. Standard time: **2020-11-01 00:00**. No key; JPG tables; ©中国统计出版社.

The editor’s note is decisive:

* Short-form tables cover all households in scope; long-form economic activity, marriage/fertility and housing items were collected from a **10% household sample**.
* Published tables are direct registered tabulations, without error correction; they exclude undercount and exclude **2 million active-duty personnel**, whose main data appear separately in the appendix.
* Sampling ratios differ slightly among total population and structures. Any expansion to totals needs a stated method; raw long-form sample counts are not current total jobs.

Useful exact tables include:

| Table | URL suffix under `https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/` | Feature mapping |
|---|---|---|
| `1-1 各地区户数、人口数和性别比` | `html/A0101.jpg` | Province full-count persons/households/sex ratio; do not confuse with year-end estimates. |
| `1-5 各地区分年龄、性别的人口` | `html/A0105.jpg` | Age structure and citizens icons at province level; counts in persons. |
| `1-6 各地区分性别、受教育程度的3岁及以上人口` | `html/A0106.jpg` | Education categories, persons aged 3+; denominator differs from US ACS 25+. |
| `4-4 各地区分性别、行业大类的就业人口` | `html/B0404.jpg` | **2020 long-form sample**, employed population by residence and broad industry; not 2024 workplace jobs. |
| `4-6 各地区分性别、职业中类的就业人口` | `html/B0406.jpg` | 2020 long-form occupation mix; suitable for clearly labelled province citizen rows only after sample treatment. |
| `7-1 各地区分性别、户口登记地类型分的户口登记地在外乡镇街道人口` | `html/B0701.jpg` | Migration/hukou context, long-form; not ACS place-of-birth. |
| `9-2` housing construction period, `9-3` facilities, `9-4` housing source | `html/B0902.jpg`, `html/B0903.jpg`, `html/B0904.jpg` | Long-form housing structure; no direct US median home value, broadband or homeownership equivalence without explicit definitions. |
| Active-duty appendix `1-1` age, `1-2` ethnicity, `1-3` education | `html/fu0101.jpg`, `html/fu0102.jpg`, `html/fu0103.jpg` | **National only**, public aggregate active-duty composition in 2020; no base, duty station, province or veteran count. |

The census yearbook’s `各地区` tables here are provincial, not proof of nationwide county completeness. Scattered county census communiqués and separately published county volumes require their own rights/coverage audit.

### 5.3 NBS National Data, Economic Census and commercial yearbooks

**O for a frozen build-time snapshot / P for ongoing stability — current NBS National Data.** The new portal is `https://data.stats.gov.cn/dg/website/page.html#/pc/national/home`, with province annual at `#/pc/national/fsYearData` and major-city annual at `#/pc/national/mainYearData`. Anonymous JSON was tested end-to-end without login or API key. The legacy `https://data.stats.gov.cn/easyquery.htm?cn=E0103` returned 403 here and should not be used for new ingestion.

For provincial GDP, exact metadata URL:

```text
https://data.stats.gov.cn/dg/website/publicrelease/web/external/new/queryIndicatorsByCid?cid=6f8fbd415cbc40ffa7ecb7fd917f2598
```

It describes total/three-sector/detail-industry value added in **100 million CNY (亿元)** and per-capita GRP in **CNY/person**. Query endpoint:

```text
POST https://data.stats.gov.cn/dg/website/publicrelease/web/external/stream/esData
Content-Type: application/json

{"cid":"6f8fbd415cbc40ffa7ecb7fd917f2598","indicatorIds":["aff57de5ee994283974705914fbed246"],"daCatalogId":"","das":[{"text":"北京市","value":"110000000000"}],"showType":1,"dts":["2024YY"],"rootId":"6b8e8719075f43d4bf83b261208b37b5"}
```

The verified response returned Beijing 2024 GRP `49670.2` 亿元. Enumerate province codes through `GET https://data.stats.gov.cn/dg/website/publicrelease/web/external/getAllProvince`; the six-digit adcode is zero-padded to 12 digits. These UUIDs/schema are portal internals, not a permanence guarantee: save every metadata/query response, request body, timestamp and hash; never call the service from the browser runtime. NBS service terms `https://www.stats.gov.cn/wzgl/202302/t20230217_1912857.html` address lawful use and reasonable attributed quotation of public information; this is not CC0/CC-BY. The major-city database covers only selected cities and currently exposes registered population and urban non-private average wage in its population/employment category, not total city jobs.

**M — China Economic Census Yearbook 2023, best province industry-employment benchmark.** Landing `https://www.stats.gov.cn/sj/pcsj/jjpc/5jp/indexch.htm`; exact table `1-8` at `https://www.stats.gov.cn/sj/pcsj/jjpc/5jp/zk/html/A1-08.jpg`. Reference time **2023-12-31**; legal-entity employment by 31 provinces and industry division, in **persons**. It covers secondary/tertiary legal entities with documented exclusions and aggregation rules, not all resident workers, not an annual series, and not county/metro QCEW. `NA` denotes small/suppressed cells (the table documentation identifies values ≤3) and becomes `null`, never zero. Use it for a separate 2023 legal-entity industry advisor, not to backfill current city districts.

**P — China City Statistical Yearbook.** NBS's 2021-edition description is `https://www.stats.gov.cn/zs/tjwh/tjkw/tjzl/202302/t20230220_1913734.html` (2020 reference year); the publisher's 2022 edition/TOC is `https://web.zgtjcbs.com/quanbutushu/5504` (2021). It contains prefecture-and-above and county-level-city GDP, population, employment and public-service tables, but is a paid publication, not an open bulk download. `全市` includes administered counties/county-level cities; `市辖区` excludes them. Neither is necessarily a functional metro, and the two city classes use different reporting systems. Historical employment is generally urban-unit/non-private-unit employment, excluding private units and self-employment. NBS says city employment/wage indicators were cancelled amid statistical-system revisions (`https://www.stats.gov.cn/hd/lyzx/zxgk/202508/t20250807_1960616.html`), so current comparable city jobs remain null.

**P — China County Statistical Yearbook and 2020 census county volume.** NBS's 2021 county-yearbook page is `https://www.stats.gov.cn/zs/tjwh/tjkw/tjzl/202302/t20230215_1908004.html`: 2020 data for 2,000+ county units, paid CNY 628 set. The official reporting form `https://tjj.fujian.gov.cn/xxgk/zdff/202206/P020220609310828419530.pdf` establishes real fields/units: GRP and three sectors in **10,000 CNY (万元)**, three-sector employment in **persons**, registered households/population in households/persons, per-capita disposable income in **CNY**, broadband/telephone subscribers in **households**, and schools/teachers/students/health beds/technicians in their respective counts. Coverage is not every county-level district; blanks can mean unavailable, below the reporting unit or no reporting task, and become null. Registered population is not permanent-resident population, and no annual detailed-industry county payroll series is supplied.

The separate **中国人口普查分县资料—2020** publication page is `https://www.stats.gov.cn/zs/tjwh/tjkw/tjzl/202302/t20230220_1913738.html` (published July 2022, paid CNY 510). It covers all county-level units, permanent-resident population at **2020-11-01 00:00**, population structure and household housing. Its long-form industry data remain the 10% residence-based sample, not payroll jobs; verify housing-source columns before claiming homeownership. No official PDF/XLS download was found. Licensed acquisition is required; de-duplicate province/prefecture/county subtotal rows.

**N for the open build until licensed extracts are acquired.** Do not present a bookstore/CNKI record as an open dataset or copy a commercial compilation without permission. Missing city/county GDP and jobs remain null until a lawfully usable, reviewed extract exists. Nominal county GRP change is not real growth; health beds/staff are capacity, not health outcomes.

### 5.4 City and district consequences

* Use `city_point` for Natural Earth and `admin_city` for an official administrative unit. ChinaCiv has no verified OMB/CBSA equivalent; `cbsa` and cross-city `footprint` should be null or replaced by a documented `prefecture_adcode` contract.
* Natural Earth `pop_max` can drive marker size and an “estimated population” lens, but official city `population`, `employed`, `gdp_by_industry`, `pop_series`, and growth remain null unless sourced for that same administrative geography.
* NBS 25-2 supports a selected city panel only. Do not join its administrative totals to a Natural Earth urban-agglomeration estimate as though they share boundaries.
* **No national QCEW-like public county/metro establishment-jobs file was verified.** `districts.json`, city-type badges, LQs and `gdp_undisclosed` are not calculable at USACIV semantics. Province 2020 census industry shares may be shown as a differently named census lens, not as current district jobs.
* Food/Production/Science/Culture yields should use documented 2020 census province employment groups and/or the 2023 Economic Census legal-entity industry groups only under their exact scopes, or remain null. They are not live resources, and residence-based workers/legal-entity jobs cannot be mixed with 2024 GDP without displaying both dates and bases.

## 6. Energy, power plants, mines and shale/resources

### 6.1 Power-plant points

**O — WRI Global Power Plant Database v1.3.0.** Prefer the exact formal-release ZIP (tested HTTP 200, no login/key):

```text
https://datasets.wri.org/private-admin/dataset/53623dfd-3df6-4f15-a091-67457cdb571f/resource/66bcdacc-3d0e-46ad-9271-a5a76b1853d2/download/globalpowerplantdatabasev130.zip
```

Release **2021-06-02**; 34,936 facilities in 167 countries, generally grid-scale facilities ≥1 MW; filtering yields 4,235 China records in the inspected release. Facility-level WGS84 points, not unit-level footprints. `capacity_mw` is **MW**; reported generation is **GWh** for 2013–2019 and modelled generation for 2013–2017, with missing values left null. Data **CC BY 4.0**, source code MIT. Portal `https://datasets.wri.org/datasets/global-power-plant-database`; repository `https://github.com/wri/global-power-plant-database`. WRI says it is unmaintained with no planned updates as of early 2022; portal metadata updates are not newer plant observations.

A commit-pinned convenience CSV also returned 200 at `https://raw.githubusercontent.com/wri/global-power-plant-database/7a91cfbb2a4e272597acbc00506d61fc1ec73b3d/output_database/global_power_plant_database.csv`, but WRI calls the repository output “bleeding edge”; do not label that snapshot formal v1.3.0. Filter China, deduplicate by `gppd_idnr`, and preserve `source`, `source_year`, generation-estimation and geolocation caveats.

This supports selected power-plant resources and mapped-capacity summaries only. It is neither complete nor an official Chinese current operating register. Fuel/geolocation may be estimated, batteries/pumped storage are not reliably represented, and missing generation is null. Province totals must say “mapped WRI records above the selection threshold,” never total provincial capacity. Compare only against a separately cited NBS/NEA aggregate without forcing reconciliation.

**P/O — Global Energy Monitor (GEM), newer but heterogeneous.** The Global Integrated Power Tracker (`https://globalenergymonitor.org/projects/global-integrated-power-tracker/download-data/`) and Global Coal Plant Tracker (`https://globalenergymonitor.org/projects/global-coal-plant-tracker/download-data/`) provide point/unit/facility capacity in **MW**, status, fuel, ownership and years under tracker-specific inclusion thresholds. The visible GIPT/GCPT releases were September/July 2026 respectively during research; verify the delivered workbook because indexed/download-page dates can lag. Spreadsheet delivery requires a contact/intended-use form, licence acknowledgement and CAPTCHA—no direct nationwide XLSX was verified. Tracker data are advertised as CC BY 4.0, but preserve the exact delivered terms and citation.

A reduced public JSON API needs no key: OpenAPI `https://api.globalenergymonitor.org/openapi.json`; tested examples `https://api.globalenergymonitor.org/assets?country=China&asset_type=coal-plant&limit=1`, `https://api.globalenergymonitor.org/assets?country=China&asset_type=coal-mine&limit=1`, and `https://api.globalenergymonitor.org/assets?country=China&asset_type=iron-ore-mine&limit=1`. It exposes paginated point/status/capacity/owner fields but not every workbook field or all GIPT technologies; maximum page size is documented as 500. Catalogue inputs can lag the headline workbook release. Cache the catalogue version and pages; do not mix them silently with WRI or call them a complete current inventory.

### 6.2 China mineral industries and mineral/deposit points

**O with automated-download caveat — USGS China mineral-industries geodatabase, broadest China-specific open GIS.** ScienceBase landing `https://www.sciencebase.gov/catalog/item/64348094d34ee8d4add91365`; DOI `https://doi.org/10.5066/P9HK2K8I`; file `CHN_GIS.gdb.zip` (74.21 MB). The official metadata supplies this direct URI:

```text
https://www.sciencebase.gov/catalog/file/get/64348094d34ee8d4add91365?f=__disk__fc%2F26%2F62%2Ffc2662c138822d6c96790793a6f905938bcaed15
```

Released **2023-11-21**, nominal reference **2022-09-30**, but layers differ: power mainly 2021, mineral facilities mainly 2019, transmission 2018. It contains WGS84 power-station points with installed capacity **MW**/fuel, 2,424 mineral/fuel facility records with **variable capacity units**, mine/deposit points, coal-resource polygons and oil/gas province polygons. USGS marks the release **CC0/public domain** at `https://www.usgs.gov/data/compilation-geospatial-data-gis-mineral-industries-and-related-infrastructure-peoples-republic`; preserve layer-level third-party credits/constraints. The large binary timed out/encountered Cloudflare in the research environment, while metadata and the official URI were verified: treat this as an acquisition caveat, not a login requirement. Use layer-specific years and units; do not present the compilation as current Chinese official operations.

**O — USGS Mineral Resources Data System (MRDS), legacy fallback:****

```text
https://mrdata.usgs.gov/mrds/mrds-csv.zip
```

HTTP 200 during research. Global point/deposit records with variable names, commodities, development status and coordinate precision; longitude/latitude degrees. USGS/US Government works are normally public domain unless otherwise noted; no API key. Record the response hash/date because this URL is mutable. Filter spatially and preserve the MRDS ID and all status/source fields. **Systematic MRDS updates ceased in 2011**, non-US coverage is incomplete and operating status can be obsolete.

MRDS is **not** an operating-mine production census. Use `type: mineral_deposit`, `value: null` unless an actual additive measure is published, and describe counts as “MRDS records,” not active mines. Do not infer coal/metal production from deposit presence.

**P/O — GEM mine trackers** can supplement selected current operations. The Global Coal Mine Tracker download page is `https://globalenergymonitor.org/projects/global-coal-mine-tracker/download-data/`; the visible main release was August 2026 (v2 of May 2026) during research, with mine points and fields such as production/capacity **Mtpa**, reserves **Mt**, area **km²**, year and ownership under published inclusion thresholds (China 0.45 Mtpa versus generally 1 Mtpa). The Global Iron Ore Mines Tracker is `https://globalenergymonitor.org/projects/global-iron-ore-mines-tracker/download-data/`; its visible August 2025 v1 series has point/status/capacity/production fields with capacity in **thousand metric tonnes/year** and run-of-mine versus saleable-product caveats. A separate Coal Mine Boundaries supplement (`https://www.gem.wiki/Coal_Mine_Boundaries_and_Methane_Sources`, February 2026) has WGS84 WKT polygons for only about **250 assets in 19 countries**, with reported/extracted/estimated precision—not every Chinese mine.

Spreadsheet access is form/CAPTCHA gated. Pages declare **CC BY 4.0**, but forms also expose noncommercial-use language/commercial-exemption links; clarify commercial redistribution rather than assuming consistency. The reduced no-key API noted above includes coal and iron-ore mines but may lag. These are selected mines, not all Chinese mining rights or complete mine polygons; threshold, coordinate precision and production year must appear in `resources.json`.

### 6.3 Official aggregates and honest shale proxies

NBS 9-19 supplies province production context and 9-15 national capacity, subject to the M rules above. No verified nationwide, current **official Chinese** plant/mine/play geodata bundle replaces EIA-860/MSHA/EIA play polygons. The USGS China compilation is a valuable open multi-vintage substitute, not such an official current register.

**O — WRI/WVGISTC global shale basins, coarse potential-resource proxy.** Dataset/terms landing `https://energydata.info/dataset/world-unconventional-hydrocarbon-resources-shale-basins`; exact ZIP (tested HTTP 200, 38.9 MB):

```text
https://wri-public-data.s3.amazonaws.com/resourcewatch/ene_014_shale_basins.zip
```

Global ESRI file geodatabase, **228 basins/339 plays**, including China records for Sichuan, Tarim, Junggar and Songliao. The portal says release 2019/update 2022, but the archive itself is `Data_02142014.gdb` with 2013 EIA-source records; the actual data vintage must be shown rather than calling it 2022 geology. Maximum geographic scale is **1:100,000,000**. Landing states **CC BY 4.0**; no login/key. Use only as a coarse potential-resource basin/play proxy, not current production, leases, reserves or official Chinese boundaries.

**M/O — official/reference context.** EIA/ARI's world shale study landing is `https://www.eia.gov/analysis/studies/worldshalegas`; China chapter `https://www.eia.gov/analysis/studies/worldshalegas/pdf/China_2013.pdf` assesses seven prospective basins/18 formations in 2013, with shale gas **Tcf** and shale/tight oil **billion barrels**. Only report tables/map figures were verified, **no companion China GIS polygons**. Follow `https://www.eia.gov/about/copyrights_reuse.php`; do not digitize a low-resolution figure and call it an official boundary. USGS China GDB continuous-resource polygons combine coalbed methane/shale/tight gas/oil into **province-level mean aggregates**, with units including MMBO/BCFG/MMBNGL/MMBL/MMBOE—not individual play outlines. Sentinel values such as `-111.111` and `-222.222` must become null.

**N for official play-scale polygons and complete shale production.** Use the WRI layer only with its coarse/global/2013-source caveats, or leave official play geometry null. GEM GOGET extraction-asset points are not play polygons. Do not apply the lower-48 EIA shapefile to China or infer mine/play boundaries from points. Provincial production/reserves can be a separate aggregate advisor, not resource-site production.

## 7. Roads, railways, ports and airports

### 7.1 Generalized line work

**O — Natural Earth v5.1.2**, pinned GeoJSON:

```text
https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_roads.geojson
https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_railroads.geojson
```

Global 1:10m generalized line work; public domain; no key; coordinates degrees. Use as low-zoom map art. It is not a complete, current Chinese road/rail network, has no reliable traffic/owner statistics, and cannot establish route travel time. Clip by a reviewed map geometry and retain names/scaleranks.

**O — OpenStreetMap China via Geofabrik.** Prefer a dated snapshot; `china-latest.osm.pbf` redirected to the following during research:

```text
https://download.geofabrik.de/asia/china-261125.osm.pbf
```

Snapshot 2026-11-25; China extent; PBF geometries/tags rather than statistical units. No API key; approximately 1.65 GB in the observed response. Licence **ODbL 1.0**, attribution and applicable share-alike obligations: `https://www.openstreetmap.org/copyright`; download landing/terms: `https://download.geofabrik.de/asia/china.html`. Use `osmium`/GDAL or another pinned build-time parser, then ship compact derived hex links. OSM completeness and positional quality vary, and ODbL does not resolve Chinese map compliance. Provincial extracts can overlap (for example Guangdong includes Hong Kong/Macao); clip deliberately. Do not use Overpass as a hidden runtime dependency.

### 7.2 Ports

Use NBS 16-25 (M above) for official named-port throughput, or the directly verified **MOT 2024 port PDF** `https://xxgk.mot.gov.cn/jigou/zhghs/202503/P020250326508512684765.pdf` (landing `https://xxgk.mot.gov.cn/jigou/zhghs/202503/t20250326_4165984.html`). MOT covers major coastal/inland ports, cargo and foreign-trade cargo in **10,000 tonnes (万吨)**, containers in **10,000 TEU (万TEU)**. It is not a complete port register, coordinates or OD matrix; no dataset-specific open redistribution licence was found on the cited pages.

Natural Earth provides public-domain generalized port points at `https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_ports.zip`; OSM can provide more detailed crowdsourced geometry. Use either only after a reviewed name join to official metrics. Missing coordinate, foreign/domestic breakdown, imports/exports, or container throughput is null; do not set those to zero. A port-area centroid is schematic, especially for multi-site/river ports. `tons` must be metric tonnes after verified conversion, never US short tons.

### 7.3 Airports

**O — OurAirports open CSV:**

```text
https://davidmegginson.github.io/ourairports-data/airports.csv
```

HTTP 200 during research; global, nightly regenerated airport records, IDs/IATA/ICAO, type, name, scheduled-service flag, decimal-degree coordinates, elevation in feet. Publisher releases its airport data into the public domain; no API key. This URL is a mutable current snapshot, so cache/hash/date it. Documentation/homepage: `https://ourairports.com/data/` (the main site presented a TLS certificate error in the research environment; the direct GitHub Pages CSV worked). Filter `iso_country` separately for `CN`, `HK`, `MO`, and `TW`; remove/flag closed airports, small airfields and heliports for a transport-airport layer. It is not equivalent to CAAC's certified list. Natural Earth's public-domain overview alternative is `https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_airports.zip`, but some positions are approximate.

**M — CAAC 2024 airport workbook, directly verified:** `https://www.caac.gov.cn/XXGK/XXGK/TJSJ/202503/P020250314353470214193.xlsx` returned real XLSX content without a key; landing `https://www.caac.gov.cn/XXGK/XXGK/TJSJ/202503/t20250314_226932.html`. Worksheet title **2024年全国民用运输机场吞吐量排名**, reference period **2024-01-01 through 2024-12-31**, **263 airport records** plus total/headers. It publishes airport rank, current/prior values and percentage change for **passenger throughput (persons, 人)**, **cargo/mail throughput (tonnes, 吨)** and **aircraft movements (架次)**. Hong Kong, Macao and Taiwan are excluded; no coordinates or route OD are supplied. This is official public tabulation, not an open-licensed bulk feed; cache/hash the workbook and preserve the total row and footnotes.

A CAAC name/city match to OurAirports needs a reviewed crosswalk using IATA/ICAO where available; entries such as `上海/浦东` are not bare city names. Do not infer enplanements from passengers: total airport passengers include enplaned and deplaned travellers. Do not mark non-primary/cargo-only fields as zero. Official AIP material is not assumed to be an open redistributable airport database.

## 8. Freight and trade

### 8.1 Domestic freight substitute

The best verified official substitute is NBS 16-16, the 2024 national-rail interregional freight matrix. Proposed `trade.json` changes:

* `mode: "rail_national"`, `unit: "tonnes"`, `year: 2024`, `spatial_level: "province"`; retain directed origin and destination. If directions are combined for display, say so and sum only after verifying matrix semantics.
* `value_musd`, `tons_k`, `tmiles_m`, metro zone IDs and all-mode shares do not apply. Use `tonnes` (or integer source units plus exact conversion) and set FAF-only fields null/omit them in a versioned Chinese contract.
* Anchors are province label positions; arcs connect province anchors. A shortest road/rail hex path is a **drawing aid**, not an observed railway itinerary. It must not be called a freight route actually taken.
* NBS 16-13 can populate province freight totals by mode; it cannot fill a city OD matrix. **No national, all-mode, city/county-to-city/county, value-and-tonnage FAF equivalent was verified.** The NBS provincial national-rail table is a narrow exception, not evidence of a complete domestic OD source.
* **M — official national modal aggregates:** NRA's 2024 railway bulletin PDF `https://www.nra.gov.cn/xwzx/zlzx/hytj/202506/P020250606511097164786.pdf` publishes national freight dispatched in **10,000 tonnes (万吨)**, turnover in **100 million tonne-km (亿吨公里)** and commodity categories, excluding Hong Kong/Macao/Taiwan; it has no station OD. MOT's 2024 industry bulletin `https://xxgk.mot.gov.cn/jigou/zhghs/202506/t20250610_4170228.html` supplies national road/rail/water/air network/freight aggregates, excluding Hong Kong/Macao/Taiwan and excluding pipelines from its commercial-freight total. These provide advisor context only.

If manual verification or reuse permission for 16-16 is not completed, ship no arcs. A “fully functional” UI can explain the unavailable matrix without fabricating commerce.

### 8.2 International merchandise trade

**P — General Administration of Customs statistics portal:** `http://stats.customs.gov.cn/`; query page `http://stats.customs.gov.cn/queryData/queryDataByWhere`. The official guide (`http://www.customs.gov.cn/chengdu_customs/519425/fdzdgknr1/zcjd20/bg88/5581624/index.html`) describes no-registration public queries since January 2015, four grouping dimensions (commodity, partner, trade mode, importer/exporter registration location), CNY/USD values, CAPTCHA and CSV export. The official FAQ reports a **10,000-row export limit**. Automated access was blocked here (HTTP 412), so this is manual/CAPTCHA-gated, not a stable unattended API. Preserve RMB/USD, current/cumulative period, direction and registration-location basis; quantities with different legal units cannot be summed. No runtime network dependency.

**P — UN Comtrade public preview, international only.** Verified no-key example: `https://comtradeapi.un.org/public/v1/preview/C/A/HS?flowCode=X&reporterCode=156&period=2024&partnerCode=0&cmdCode=TOTAL`. Reporter 156 China, partner 0 World, annual HS exports; `primaryValue` is **current USD**, detailed `netWgt` is **kg**, supplementary units vary. Preview is rate-limited to 500 rows/one period/one commodity; other/bulk APIs need an account key or premium product. The verified TOTAL row was aggregated/not directly reported and had `netWgt=0`: that is a placeholder, **not observed zero freight weight**. Terms are not public domain; cite UN Comtrade and follow `https://uncomtrade.org/docs/policy-on-use-and-re-dissemination` and `https://uncomtrade.org/docs/re-dissemination-of-data` before redistribution.

NBS 11-8/11-9 are fixed official table alternatives (M). These are international trade aggregates, **not domestic trade routes** and not physical quantities unless a commodity table publishes them. Keep value and tonnes separate; do not add imports and exports to create a directional flow.

## 9. Public military, veterans and defence (lawful public sources only)

| Feature | Status | Defensible source/use |
|---|---|---|
| National final defence expenditure | M | Ministry of Finance, **2025 final accounts**, published 2026-09-16: `https://yss.mof.gov.cn/2025zyjs/202609/t20260916_3997526.htm`. National general public budget expenditure in **100 million CNY (亿元)**; the published `国防支出` final value is 18,106.23. HTML, no separate data attachment or open licence; attribute the source. Do not add central-government and nationwide tables together or allocate the value to provinces. |
| National defence policy and historical national expenditure context | M | State Council Information Office white paper **新时代的中国国防**, 2019: `https://www.gov.cn/zhengce/2019-07/24/content_5414325.htm` (HTTP 200). Text/PDF-style publication, mixed historical CNY amounts and percentages; cite exact table/year. Not current provincial spending. |
| National active-duty age/ethnicity/education composition | M | NBS 2020 census appendix `fu0101.jpg`–`fu0103.jpg` listed above; 2020 national aggregate only. It is not an installation/personnel-by-duty-state dataset. |
| Forts, bases, ranges, restricted ground | N | No official public nationwide geospatial MIRTA equivalent was verified. Leave `installations` and `ranges` empty with an availability explanation; do not mine social media, satellite interpretations, unofficial coordinates or infer restricted ground. |
| Active/reserve/civilian personnel by province/city | N | No public DMDC-by-duty-state equivalent verified. Census residents, public-job industry, and a museum/office address are not troop counts. |
| Defence contracts, grants, payroll and vendors by province | N | No public OLDCC equivalent verified. Central national budget figures cannot be allocated to provinces by guesswork. |
| Approximate national veteran stock | M | Ministry of Veterans Affairs article dated 2024-08-14: `https://www.mva.gov.cn/sy/zzxc/202408/t20240823_440196.html` refers to **about 39 million veterans**. National people, `approximate=true`; methodology/registry coverage are not supplied. Public article, no download/API or explicit open-data licence. It is not a precise census total or provincial series. |
| Veterans and armed-forces county lenses | N | No nationwide public county-veteran register or ACS B21001/B23025 equivalent verified. Ministry of Veterans Affairs service/entitlement counts and the approximate national stock are not county resident population and must not be substituted. |

A military advisor may show only cited national public aggregates and the reasons other dimensions are unavailable. Empty map arrays must not be interpreted as “China has zero bases/personnel/veterans.” Do not manufacture garrison tiers or city badges from state-owned employers, government plazas, recruitment offices or historical forts. Military-history museums and heritage fortifications can appear in a **culture/heritage** layer when sourced as such, never as active installations.

## 10. Parks, landmarks, universities, R&D and wonders

### 10.1 Parks and landmarks

* **M — NFGA established national parks.** The original establishment/area article is `https://www.forestry.gov.cn/c/www/gkzcjd/67181.jhtml`; the 2026 National Park Law explanation `https://www.forestry.gov.cn/lyj/1/gkzcjd/20261009/691519.html` confirms **five parks established in 2021**: 三江源、大熊猫、东北虎豹、海南热带雨林、武夷山. Areas are **km²** and province presence is descriptive. The **49 candidate areas include the five established parks and are not 49 established parks**. HTML only, no key, official boundary download or blanket open licence. Do not duplicate a cross-province park’s total area into each province. Park polygons, representative coordinates and province-specific area splits remain null without authoritative reusable geometry. Earlier candidate links to unrelated/missing pages were removed after direct checks.
* **M/P — Ministry of Culture and Tourism 5A attractions.** The official **2024-02-07** XLS `https://zwgk.mct.gov.cn/zfxxgkml/cyfz/202402/W020240207397268867305.xls` (landing `https://zwgk.mct.gov.cn/zfxxgkml/cyfz/202402/t20240207_951145.html`) lists 339 attractions by province/name/date. The service portal `https://sjfw.mct.gov.cn/site/dataservice/rural?type=10` displays a **2025-03-11** cutoff. These provide name/province/classification/designation year, not coordinates or boundaries. MCT terms `https://www.mct.gov.cn/dbdh/bqbh/201902/t20190202_837201.html` reserve copyright and require written permission for quotation/copying/republication; treat the list as a candidate reference until reuse is cleared. Do not bulk-scrape/package it, infer coordinates, rank by designation date, or treat the 17 attractions in the 2026-11-05 proposed-designation notice as confirmed without a later formal announcement.
* **M — National museum list and culture statistics.** MCT's 2025 museum XLS `https://zwgk.mct.gov.cn/zfxxgkml/ggwh/202506/W020250616404330856024.xls` (landing `https://zwgk.mct.gov.cn/zfxxgkml/ggwh/202506/t20250616_960610.html`) supplies name/quality/address/phone, not coordinates or visits. The 2024 culture/tourism statistical bulletin PDF `https://zwgk.mct.gov.cn/zfxxgkml/tjxx/202509/W020251020592563520945.pdf` (landing `https://zwgk.mct.gov.cn/zfxxgkml/tjxx/202509/t20250920_962095.html`) provides 2024 national/provincial aggregates: **100 million person-visits (亿人次)** for nature/city parks, **100 million CNY (亿元)** revenue, museum counts, **10,000 person-visits (万人次)** and 5A totals. The 2025 bulletin is `https://zwgk.mct.gov.cn/zfxxgkml/tjxx/202609/t20260916_965963.html`. These are not comparable per-site NPS visits and cannot rank individual parks.
* **M/P — national key cultural relics protection units.** State Council eighth-batch notice (2019) `https://www.gov.cn/zhengce/content/2019-10/16/content_5440577.htm` returned HTTP 200. NCHA's public information service is `http://www.ncha.gov.cn/col/col2262/index.html`, with eighth-batch table `http://www.ncha.gov.cn/art/2019/10/18/art_2289_157100.html`; NCHA's no-download response is `http://www.ncha.gov.cn/jact/front/front_mailpubdetail.action?sysid=2&transactId=17539`. Eight batches through 2019 total **5,058 sites (处)**. Names/identifiers/category/era/batch/address text are queryable HTML, not official bulk geodata; copyright retained, no open licence found. Addresses are not coordinates/county polygons. Historical military/industrial records remain heritage, never active installations.
* **P — UNESCO World Heritage List:** China list `https://whc.unesco.org/en/list?id_states=cn&mode=table&order=region`; publisher-listed formats include XLSX `https://whc.unesco.org/en/list/xlsx/?2026`, XLS `https://whc.unesco.org/en/list/xls/?2026`, XML `https://whc.unesco.org/en/list/xml/`, Chinese XML `https://whc.unesco.org/zh/list/xml/`, and KML `https://whc.unesco.org/en/list/kml/`. The live list supplies inscription year/category/criteria, property area **hectares**, IDs and nominal coordinates, but automated retrieval returned 403 here. Terms `https://whc.unesco.org/en/syndication` require **prior written authorization for republication**, and syndication/modification conditions apply. Do not package the data until permission is obtained. “Wonder” is editorial, not a UNESCO classification; a serial/transnational property's nominal point is not its full geometry.
* **O with completeness caveat — OSM:** protected-area/park/heritage geometry can supplement a technical map under ODbL, but tags do not prove national designation and are not a complete official register.

There is no verified national NPS Visitor Use Statistics equivalent covering all candidate parks. MCT bulletins provide aggregate area visits/revenue, not comparable individual-park visits. Do not rank “most visited” from review scores, ticket sales on one platform, designation date or missing values. A wonder rule can be **designation-based and curated** (for example, officially designated national parks or 5A attractions) or a cited published list, but not an invented visitation ranking. Park boundaries and `area_km2` remain null unless an actual licensed geometry/area is available.

### 10.2 Universities and R&D

* **M — Ministry of Education 2026 institution spreadsheets.** Landing `http://www.moe.gov.cn/jyb_xxgk/s5743/s5744/A03/202606/t20260618_1441074.html`; ordinary higher-education institutions `http://www.moe.gov.cn/jyb_xxgk/s5743/s5744/A03/202606/W020260618416094865984.xls`; adult institutions `http://www.moe.gov.cn/jyb_xxgk/s5743/s5744/A03/202606/W020260618307096079727.xls`. Both direct XLS downloads were verified without login/key. As of **2026-06-17**: **2,952 ordinary** and **244 adult** institutions (3,196 total); keep the populations separate. Fields include school identifier/name, supervising authority, `所在地`, level and remarks; Hong Kong/Macao/Taiwan are excluded. Terms `http://www.moe.gov.cn/jyb_sy/s3634/201005/t20100504_87292.html` are not an open licence and bar commercial original-form republishing/distortion. `所在地` supports city/province institution counts only—not a campus address/coordinate, enrolment count or R&D-campus equivalent. Two guessed 2025 MOE page URLs returned 404 and are deliberately not listed as sources.
* **M — Second-round Double First-Class designation (2022):** official notice `https://www.gov.cn/zhengce/zhengceku/2022-02/14/content_5673496.htm`; Ministry of Education notice `http://www.moe.gov.cn/srcsite/A22/s7065/202202/t20220211_598710.html`; official list PDF `http://www.moe.gov.cn/srcsite/A22/s7065/202202/W020220214318455516037.pdf` (147 institutions, retrieved and parsed 2026-11-27, PDF SHA-256 `305f73ed08c091984a75e3c29289c166fbaf6778b87fb9802afa176104c1f7ac`). The earlier `content_5673489.htm` URL is the separate implementation opinion, **not the list**. This is an official designation/discipline list, **not** an R1 classification or R&D ranking. If used for wonders, name the rule “Double First-Class designation,” do not write `r1: true`, and publish any deterministic display cap without calling it a research ranking.
* **M — NBS 20-3:** national higher-education science/technology aggregate; **NBS 20-7:** province above-designated-size industrial R&D. Neither supplies campus-level expenditure. For whole-economy provincial context, the NBS/MOST/MOF **2025 R&D expenditure bulletin** is `https://www.stats.gov.cn/sj/zxfb/202610/t20261016_1965512.html` (published 2026-10-16): national and 31 mainland provincial units, expenditure in **100 million CNY (亿元)** and intensity as **% of GDP/GRDP**. National expenditure is 39,288.2亿元 and intensity 2.80%; Hong Kong/Macao/Taiwan are excluded and 2025 GDP/GRDP denominators are preliminary. NBS service terms apply (`https://www.stats.gov.cn/wzgl/202302/t20230217_1912857.html`), not CC. Provincial spending cannot be assigned to universities, laboratories, campuses or counties; R&D-campus/laboratory point layers remain null.
* **N at institution level:** no public national NSF HERD/IPEDS equivalent with campus R&D expenditure and 12-month enrolment was verified. Set `rd_usd`/`rd_cny`, `federal_usd`, enrolment and R1 fields null unless an individual institution’s official report is explicitly ingested; do not compare mixed institutional scopes.

A practical first release maps reviewed institution city points and designation status, while leaving research-dollar rankings out. That is more honest than using a commercial university ranking as a proxy for R&D.

## 11. Religion, wellbeing and disasters

### 11.1 Religion

**N for USACIV `faith` and `faith_tradition`; M/P for national narrative or venue-directory records only.** No nationwide 2020-style congregation adherent table by Chinese county was verified. The State Council Information Office's **April 2018** religion white paper `https://www.gov.cn/zhengce/2018-04/03/content_5279419.htm` gives approximate national narrative counts (nearly 200 million believers, 380,000+ clerical personnel, about 5,500 organizations and 144,000 registered venues), while explicitly noting the difficulty of counting Buddhist/Taoist adherents. These old, approximate, definition-dependent figures are not province/county rates. Never infer Muslim adherents from ethnic-group populations.

The State Administration for Religious Affairs' registered Buddhist/Taoist venue lookup is `https://www.sara.gov.cn/bkfwcx/commonAleadyTrouble;jsessionid=1E8E2302E29786697F753B524FE31F58` (name-based public query, no key or bulk download; preserve the live result URL/retrieval time because the session parameter may change). It covers registered venues in those traditions only, not all religions, adherents, donations or beliefs. `NA` means unreviewed, not zero; no point geometry is supplied. The broader religions ministry is `https://www.sara.gov.cn/`; neither is an ARDA/US Religion Census equivalent. OSM `amenity=place_of_worship` is an incomplete tag layer, never a prevalence denominator or largest-faith classification. Keep province/county adherents, categories and religious-site point geometry null.

### 11.2 Wellbeing and health

There is no verified public Chinese county equivalent to CDC PLACES modelled frequent mental distress, depression, poor health and inactivity. CHARLS/CFPS and similar research microdata require registration/agreements, have different sampling and geography, and must not be turned into county estimates without a valid design.

**M — National Health Commission sources.** The **2024 health statistics yearbook** contains data through **2023**: landing `https://www.nhc.gov.cn/mohwsbwstjxxzx/tjtjnj/202601/4c453cf4278941ab8465846d1dc90e08.shtml`, with [direct PDF](https://www.nhc.gov.cn/mohwsbwstjxxzx/tjtjnj/202601/4c453cf4278941ab8465846d1dc90e08/files/%E7%BB%88-2024%E4%B8%AD%E5%9B%BD%E5%8D%AB%E7%94%9F%E5%81%A5%E5%BA%B7%E7%BB%9F%E8%AE%A1%E5%B9%B4%E9%89%B4.pdf). Table **9-2-2** provides provincial life expectancy in **years**, including 2020 sex-specific values and 2021 totals; other tables supply institutions/beds/personnel/service activity in counts, rates per 1,000 population, person-visits and percentages. Nationwide figures exclude Hong Kong/Macao/Taiwan; there are no individual addresses or county PLACES variables. The **2025 national bulletin** is `https://www.nhc.gov.cn/guihuaxxs/c100133/202608/1b45959033524f48867d90e822be5394.shtml`: national life expectancy **79.25 years**, maternal mortality **13.4 per 100,000**, infant mortality **3.8‰**. NHC copyright notices prohibit illegal mirroring and the yearbook states all rights reserved; extract necessary cited facts rather than mirroring the PDF. Do not place national 2025 and provincial 2021 observations in a same-year comparison or call these subjective happiness scores.

Use NBS 22-3 only as **“health technical personnel per 1,000 residents”**, a provincial resource-capacity lens. NBS 22-16 (`https://www.stats.gov.cn/sj/ndsj/2025/html/C22-16.jpg`) and 22-17 (`https://www.stats.gov.cn/sj/ndsj/2025/html/C22-17.jpg`) provide selected 2024 provincial child/maternal health context with their own definitions and units. Neither is an amenities/happiness index. Do not copy the USACIV z-score recipe onto unavailable variables. `amenities`, `mhlth`, `loneliness`, and county wellbeing stay null unless a genuinely comparable source is added.

### 11.3 Disasters

**M — NBS 8-25:** 2024 provincial natural-disaster affected area/losses; useful as a one-year loss table, not an event count. **NBS earthquake/forest-fire tables** in the same yearbook are national or differently scoped aggregates, not county declarations.

**M — official disaster records.** The National Commission for Disaster Reduction Office/MEM **2025 annual report** is `https://www.mem.gov.cn/xw/yjglbgzdt/202601/t20260116_592135.shtml` (published 2026-01-16). It provides national totals and selected regional/event narratives: affected **10,000 person-visits (万人次)**, deaths/missing **persons**, rooms **10,000 rooms (万间)**, crops **1,000 hectares (千公顷)**, direct loss **100 million CNY (亿元)**, precipitation **mm**. Public HTML, no structured annual download/API or explicit open licence; not a consistent province-year/county-year panel. Do not allocate national totals or treat selected “top disaster” cases as a complete inventory. The earlier `t20260117_609102.shtml`/PDF candidate returned 404 and was removed. The China Agriculture Meteorology Disaster Dataset v1 is hosted by CAMS/National Climate Center at `https://www.cma-cma.cn/portal/metadata/detail/08a94e6b-42a1-4f84-9c4e-1b38bb33d074` (metadata), with 1991–2024 direct ZIP `https://img.data.cma.cn/portal/metadata/file/08a94e6b-42a1-4f84-9c4e-1b38bb33d074/202602/file_1772504769891.zip` (about 72.7 MB). Province/event tables in **10,000 mu (万亩)**, **10,000 tonnes (万吨)**, **10,000 CNY (万元)**, **persons**, **houses (间)** and **10,000 head (万头)** are agricultural impact records, not all-hazard county declarations. The data-service agreement is `https://data.cma.cn/tc/memberService.html`; no account was needed for the tested file, but retain attribution and conditions.

**O — USGS earthquake event catalogue**, a physical-event substitute only. Example fixed global-service query:

```text
https://earthquake.usgs.gov/fdsnws/event/1/query?format=csv&starttime=2020-01-01&endtime=2025-01-01&minlatitude=17&maxlatitude=55&minlongitude=72&maxlongitude=136&minmagnitude=4.5&orderby=time-asc
```

This exact query returned HTTP 200 CSV (483,817 bytes) during research. No API key; CSV longitude/latitude degrees, depth km, magnitude on the event’s published scale. US Government public-domain terms generally apply; documentation `https://earthquake.usgs.gov/fdsnws/event/1/`. The bounding box includes neighbouring countries and must be clipped; catalogue completeness/magnitude type vary. Cache the actual response and service limits. Label the result **“USGS recorded earthquakes M≥4.5, 2020–2024”**, not disasters, declarations, losses or deaths. An event count of zero means no catalogue event meeting the filter, not zero hazard.

**N for FEMA/OpenFEMA semantics:** no public nationwide county major-disaster declaration archive equivalent was verified. `declarations`, county DR counts and NOAA-style billion-dollar state costs remain null. Do not convert earthquake events, annual loss tables, or emergency news counts into declarations. EM-DAT or other licensed products require separate registration/terms review and are not drop-in open replacements.

## 12. County-level lens matrix

County codes from MCA do not supply county polygons or statistics. Every county lens must carry geometry vintage, code vintage, statistic vintage and coverage. A modelled raster aggregated over a county is not an official county statistic.

| USACIV field/lens | ChinaCiv decision |
|---|---|
| County identity / representative cell | Use the fixed MCA 2024 code/name snapshot (or a separately versioned current extract) plus reviewed geometry. Use `adcode`, not GEOID. Representative cell may be nearest to a documented centroid; small counties can still have no sampled hex. |
| `population`, `land_km2`, `density` | Licensed **中国人口普查分县资料—2020** can supply permanent-resident census population after acquisition/de-duplication. `land_km2` is computed from the selected equal-area geometry, not official cadastral area. GHSL density is a separate modelled field. Otherwise null. |
| `income`, `home_value`, `poverty` | The licensed county yearbook supplies **per-capita disposable income (CNY)** for covered reporting units, not median household income; scope/coverage must be shown. Home value and a comparable county poverty rate remain null. |
| `median_age`, education, migration | Licensed 2020 county census tables can supply population structure/education after review; no current annual series. Grouped ages cannot yield an exact median without a stated approximation. |
| `broadband`, `commute`, `homeownership`, `uninsured` | The licensed county yearbook has broadband/telephone **subscriber households**, not ACS household broadband adoption without a valid denominator. Commute and uninsured remain null. Census housing source requires column-level verification and is not automatically current homeownership. |
| `forest`, `crop`, `pasture`, `developed` | ESA WorldCover shares are feasible where geometry exists; crop = cropland, developed = built-up. Pasture is not separately identified. Tree-cover subclasses are not inferred. |
| `cbsa` / metro membership | No CBSA equivalent; omit or replace with reviewed `prefecture_adcode`. Never assign a county to a Natural Earth city merely by nearest point. |
| `faith`, `faith_tradition` | Null. Venue presence is not adherents or belief. |
| `amenities`, `mhlth`, `loneliness` | Null. Province health resources/outcomes get different lens IDs and descriptions. |
| `disasters` | County declaration counts null. A separate earthquake-event count is possible with USGS filters and caveat; annual NBS losses remain provincial. |
| `veterans`, `veterans_pct`, `armed_forces`, `armed_forces_pct` | Null at county level. National 2020 active-duty appendix demographics do not supply residence/county counts. |
| `jobs`, district LQs and city badges | The licensed county yearbook has three broad employment sectors in persons for covered units; detailed industry and current QCEW-like payroll jobs remain null. Province 2020 census/2023 Economic Census structure must retain its sample/residence or legal-entity/workplace scope. No unsupported city badges. |
| Population growth | Compute only from a consistent multi-year series on stable/crosswalked geography. Do not call 2020 census to 2024 year-end change a like-for-like annual growth rate; nominal county GRP change is not real growth. |

## 13. Output-by-output implementation contract

| Output | First honest Chinese implementation |
|---|---|
| `world.json` | Existing province geometry; Copernicus GLO-30 land surface elevation and ETOPO elevation/ocean depth in metres with vertical-datum/source flags; WorldCover dominant class and shares; Natural Earth rivers/lakes. Foreign/water/unknown ownership distinct. County array only after reviewed county geometry. |
| `provinces.json` or adapted `states.json` | Adcode IDs; cached 2024 revised GDP fallback and 2020 census population; NBS 2025 verified province tables as separate source versions. No forced Hong Kong/Macao/Taiwan joins or currency conversion. |
| `cities.json` | Natural Earth estimated-population points plus selected official administrative-city records under different IDs/scopes. Unsupported metro fields null; no fake CBSA/footprint. |
| `nation.json` | Sum only components the source defines as additive and in scope; prefer published national totals. Keep source years on every yield. |
| `lenses.json` | Terrain, province GDP/population/income, census demographics, health resources, energy production, disaster losses, modelled population and land cover. Each lens has source, year, unit, geography and caveat. |
| `resources.json` | Selected USGS China geodatabase facilities, WRI plants and USGS MRDS legacy deposits; capacity MW only where published; variable/unknown facility values null. Optional WRI shale polygons must say coarse potential-resource proxy with actual 2013-source vintage. No official play-scale polygons or comprehensive operating-mine production. Summary is mapped records only. |
| `infrastructure.json` | Natural Earth roads/rail at low zoom; optional OSM detailed links; OurAirports points; NBS/CAAC/MOT metrics after reviewed joins. No enplanement/passenger conflation. |
| `trade.json` | Optional NBS 2024 national-rail provincial tonnage OD with new units/scope. No FAF value fields or observed-route claim. International trade appears in a separate advisor. |
| `citizens.json` / `districts.json` | Province-only 2020 census citizen structure after documented long-form treatment; current city rows null. No QCEW-like district badges without employment data. |
| `military.json` | National MOF 2025 final expenditure, public policy context, approximate MVA national veteran stock and 2020 active-duty composition only. Empty fort/range arrays include a non-zero-availability note; provincial personnel/spending and county veteran measures null. |
| `wonders.json` | Reviewed NFGA parks, MCT 5A/museum and heritage/university designations with separately sourced points. No unsupported per-site visits, R1 flags, campus R&D dollars or fake importance ranks. |
| `disasters.json` | NBS provincial 2024 losses, MEM 2025 national impacts, CAMS 1991–2024 agricultural records and optionally USGS earthquake events under different schemas. No declaration or billion-dollar-disaster imitation. |
| `counties.json` | Sparse by design: identity, geometry-derived area, reviewed official values and clearly named raster aggregates. Unsupported columns null. |
| `sources.json` | Exact original/final URLs, hashes, bytes, retrieval time, publication/reference year, units, CRS, licence/terms, manual transcription version, and caveats for every used file. |

## 14. Prioritized implementation plan

### P0 — Freeze the baseline and contracts (prerequisite)

1. Preserve the four raw files and current deterministic MVP unchanged as a regression baseline.
2. Create a source registry implementing the metadata in §3; resolve mutable URLs to dated/commit-pinned snapshots and make `--offline` consume only complete hashed caches.
3. Version a China-specific contract: adcode/Natural Earth IDs, province/prefecture/county levels, CNY/person/tonne units, availability reasons, CRS, and source/reference years. Do not copy FIPS, CBSA, USD, short-ton or NAICS assumptions.
4. Add an availability matrix to the UI so an absent layer is distinguishable from a real zero. Keep runtime static and key-free.

**Exit:** two offline builds are byte-identical; existing 31-unit economic tests still pass; every new value has a source ID/year/unit/geography.

### P1 — Terrain and hydrography (best immediate visual gain)

1. Enumerate/cache required Copernicus GLO-30 tiles for land, the tested ETOPO1 query for ocean depth/fallback, and Natural Earth v5.1.2 lakes/rivers.
2. Enumerate/cache required WorldCover 2021 tiles; build a sampled hex crosswalk with explicit class mapping and no invented forest/pasture detail.
3. Compute land mean/max elevation, relief and water depth only from appropriate samples; retain source/vertical datum, report coverage and nodata, and test projection/CRS alignment before rendering.

**Exit:** all land hexes have either sourced values or explicit null; known mountain/basin/coastal fixtures are plausible; attribution and global-model caveats appear in the legend/Almanac.

### P2 — Official province panels and census citizens

1. Cache NBS 2025 table JPGs and their index/editor/copyright pages; make reviewed extracts for GDP, year-end population, employment composition, income, energy, freight, health and culture.
2. Retain cached 2024(r) GDP and 2020 census population as distinct fallback sources until official extracts pass verification. Never overwrite them silently with provisional values.
3. Add 2020 census full-count age/education tables. Add long-form industry/occupation only after the 10% sample and expansion/display method is documented; otherwise show sample structure rather than totals.
4. Keep selected official city panel records separate from Natural Earth points.

**Exit:** spot checks against every transcribed source row, correct 亿元/万人 conversions, no cross-vintage per-capita or growth calculation, and visible census/long-form caveats.

### P3 — Infrastructure and resource sites

1. Ship Natural Earth roads/rail first; process the dated Geofabrik PBF only if improved detail justifies its size and ODbL obligations.
2. Add the USGS China geodatabase by layer/year, WRI plant and MRDS legacy deposit points with source-year/status fields, thresholds and mapped-only summaries. Do not label them current official inventories. Add WRI shale only as a clearly coarse potential-resource proxy.
3. Add OurAirports geometry; capture the selected CAAC annual bulletin and build a reviewed airport crosswalk. Add port points and NBS/MOT throughput with the same discipline.

**Exit:** duplicate/coordinate/name-join tests; capacity units MW; airport passenger fields not renamed enplanements; zero mapped sites never means zero regional capacity; OSM attribution/share-alike handled.

### P4 — Commerce with reduced, explicit semantics

1. Manually verify NBS 16-16 title, orientation, unit, footnotes and every selected matrix cell. Publish only province rail-tonnage arcs.
2. Draw schematic paths with a `path_is_schematic: true` contract and no travel-time/actual-route implication.
3. Add official international-trade totals in a separate advisor with direction, currency and provincial basis.

**Exit:** a matrix transpose/orientation fixture, tonnes-only tests, no FAF dollar fields, no metro claim, and no arcs if source verification fails.

### P5 — Culture, education and wonders

1. Build a small reviewed registry of NFGA national parks, MCT 5A/museum designations, official heritage notices and MOE institutions, with exact notice/download URLs and independent point provenance.
2. Use Double First-Class only as the named designation it is. Leave institution R&D/enrolment null unless official institution-level values are available.
3. Use deterministic designation/curation rules; no unsupported visitor or research leaderboards.

**Exit:** each wonder has a published rule and source; duplicate park/heritage entries are resolved; missing area/visits/R&D stay null.

### P6 — Sparse county release, not fake completeness

1. Resolve lawful production geometry and map review first. Join the fixed MCA 2024 codes (or an explicitly versioned newer extract) with an explicit boundary/code vintage crosswalk.
2. Publish geometry-derived area and ESA land-cover shares; optionally add GHSL modelled population under a distinct name.
3. Add official county census/economic values only after licensed acquisition and coverage/rights audits. The paid county yearbook can supply broad-sector jobs, registered population, income, broadband subscribers and public-service capacity; the paid 2020 county census volume can supply permanent-resident population and long-form structure. Neither supplies QCEW-like detailed annual payroll jobs. Report the count and share of counties with each real value; leave the rest null.

**Exit:** no county is assigned a statistic solely by raster/nearest-city proxy; no modelled count fills an official field; boundary changes and small-county sampling are tested.

### P7 — Lawful national defence context and honest null social lenses

1. Add only cited national public MOF/MVA/defence/census appendix aggregates, with approximate/final flags as applicable. Do not add unofficial active-site geolocation or inferred troop/vendor distributions.
2. Keep religion, county veterans and PLACES-style wellbeing disabled with an explanation. Use NHC health resources/outcomes only under their exact national/provincial definitions.
3. Add NBS/MEM annual disaster impacts, CAMS agricultural records and optional USGS physical-event lenses under different IDs, units and caveats; keep FEMA-style county declaration counts null.

**Exit:** empty military arrays are never read as real zeros; no adherent inference from venues; no declaration inference from earthquakes or losses.

## 15. Release acceptance checklist

A release calling itself “fully functional” means all shipped controls work and all unavailable dimensions are explicit—not that every USACIV field is populated.

- [ ] Offline rebuild succeeds from hashed cache twice with identical outputs; browser runtime makes no external requests and needs no key.
- [ ] Every numeric field has source, reference year, unit, geographic level and method; published national totals are preferred over unvalidated sums.
- [ ] `null` is never replaced by 0; a real zero has a source rule. Suppression, no coverage and not applicable remain distinguishable in metadata.
- [ ] No 2024-GDP/2020-population per-capita shortcut, no year-end/census growth shortcut, and no CNY/USD or tonne/short-ton confusion.
- [ ] No Natural Earth city point is presented as an official current administrative/metro population; no county is assigned to a fake CBSA.
- [ ] USGS-China/WRI/MRDS/GEM summaries are mapped-record summaries with layer-specific years, not China/province totals; mine/deposit and power-plant status/source year remain visible. Shale proxies are not official current play boundaries.
- [ ] Trade arcs say national rail, 2024, provincial, tonnage; schematic paths are labelled; all-mode/metro/value fields remain absent/null.
- [ ] Airport throughput uses official definitions; port joins are reviewed; Natural Earth/OSM line work is not sold as statistical completeness.
- [ ] Religion, wellbeing, county veteran and declaration lenses are not fabricated. Venue, health-resource and physical-event substitutes use different names.
- [ ] Military content is lawful official public aggregate information only; no unofficial active-base/range geolocation or invented installation headcounts.
- [ ] Wonders do not claim unsupported visitation, R1 or R&D rankings; all manual selections have published rules.
- [ ] Licence/attribution obligations are met for Natural Earth, ESA, WRI, OSM, GHSL and any other source; public official publications are not mislabeled open data.
- [ ] Production deployment uses appropriate approved standard-map data and completes applicable Chinese map review/compliance. DataV/Natural Earth/OSM availability alone is not approval.

## 16. Bottom line

The strongest practical architecture is a **multi-vintage, multi-resolution atlas**, not an artificial one-year twin of the United States. Open global products and the USGS China compilation can supply terrain and a useful first set of points/lines/polygons. Official Chinese yearbooks and censuses can supply authoritative national/provincial context and selected city/port/airport/rail statistics after careful extraction. County socioeconomics have real but licensed yearbook/census routes; the open build keeps them null until acquisition. City industry districts, official play-scale shale geometry, adherent religion, PLACES-style wellbeing, declaration disasters, county veterans and military geographies require genuine new public evidence; until then, honest nulls and differently named substitutes are required.
