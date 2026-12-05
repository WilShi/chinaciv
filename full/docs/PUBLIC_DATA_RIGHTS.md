# ChinaCiv public data and media rights inventory

- Fixed baseline: `96df2815828b26f44b8d8c5721b3a2c052b61187`.
- Overall public redistribution status: **BLOCK**. User video confirmation: **APPROVED for the exact V2.1 identities at 2026-12-05T06:55:00Z**. Final-integrated-HEAD reaudit: **PENDING**.
- This is an evidence inventory, not legal advice or a claim that rights are cleared. Public readability, a source hash, local technical acceptance, or a user video confirmation does not grant third-party redistribution permission.
- The committed [MIT license](../../LICENSE) and [NOTICE](../../NOTICE) govern their stated scope only. The requested `docs/DATA_SOURCES.md` does not exist at this baseline; the existing [full source documentation](../../docs/DATA_SOURCES_FULL.md) and [data governance](../../docs/DATA_GOVERNANCE.md) were inspected without modifying protected source documentation.

## Three separate decisions

1. **Public source-code upload — BLOCK for the current whole repository and history.** ChinaCiv and USACIV code has explicit MIT evidence, but a repository upload also distributes the blocked inputs and derivatives below. A code-only allowance is not whole-repository clearance.
2. **Redistribution of tracked third-party inputs and derivatives — BLOCK.** Each category needs its own license/permission evidence and conditions. Removing a raw input from Git or a Release does not automatically clear committed production JSON, transcriptions, imagery, or history.
3. **Public production map deployment — BLOCK.** DataV is not an approved standard map. Source upload and data redistribution do not authorize deployment; appropriate approved inputs and applicable Chinese map review remain separate requirements.

## Classification and fixed-tree inventory

`ALLOW_BY_EXPLICIT_EVIDENCE` means the stated material has specific committed evidence and listed conditions; it is not a legal conclusion about mixed outputs. `REVIEW` means record- or media-specific evidence is incomplete. `BLOCK` means no sufficient general public-redistribution basis was found. The 14 categories aggregate to **6 ALLOW_BY_EXPLICIT_EVIDENCE / 2 REVIEW / 6 BLOCK**; these counts are not legal proof.

### `code-and-upstream-source` — ALLOW_BY_EXPLICIT_EVIDENCE

- **Material/source:** `pipeline/*.py`, `full/pipeline/**/*.py`, `full/web/js/**/*.js`, and `reference/usaciv-full/usaciv/pipeline/**/*.py`; ChinaCiv contributors and Andrej Karpathy's USACIV.
- **Evidence / code MIT-USACIV:** [root MIT](../../LICENSE), [upstream MIT](../LICENSE), `reference/usaciv-LICENSE`, and `web/LICENSE-USACIV.txt`; **yes, for applicable code only**.
- **Action / exclusion:** Preserve both notices and attribution. **No functional third-party derivative is cleared by this category**; data and media remain separate.

### `natural-earth-inputs-and-derivatives` — ALLOW_BY_EXPLICIT_EVIDENCE

- **Material/source:** `data/raw/natural_earth_cities.geojson`, `full/data/cache/natural_earth_{hydro,transport}/*.geojson`, and derived `cities.json`, `infrastructure.json`, `world.json`; Natural Earth.
- **Evidence / code MIT-USACIV:** Public-domain statements in NOTICE, source documentation, and the [source registry](../web/data/sources.json); manifests preserve source identities and hashes. **No third-party MIT coverage.**
- **Action / exclusion:** Preserve source identity and do not present generalized data as official boundaries or registers. **Yes:** production derivatives remain after raw exclusion, with mixed-source obligations.

### `datav-province-admin-city-geometry` — BLOCK

- **Material/source:** `data/raw/china_provinces.geojson`, `full/data/cache/datav_admin_geometry/*.json`, `full/data/cache/datav_cities/*.json`, `full/web/data/admin_areas.json`, `counties.json`, `cities.json`, and `world.json`; Alibaba Cloud DataV/Aliyun, with AMap-related obligations recorded in NOTICE.
- **Evidence / code MIT-USACIV:** NOTICE and `full/data/cache/datav_admin_geometry/manifest.json` document technical-demonstration/学习交流 terms, no verified general open-redistribution grant, and no approved-standard-map status. **No third-party MIT coverage.**
- **Action / exclusion:** Obtain written source-specific redistribution authorization or documented owner/legal clearance for raw and derived geometry; otherwise do not publish affected history/tree and replace functional derivatives. **Yes:** derived geometry, centres, production JSON, screenshots, videos, and history remain after cache deletion. Deployment additionally requires an approved base map and applicable review.

### `worldcover-derived-artifacts` — ALLOW_BY_EXPLICIT_EVIDENCE

- **Material/source:** `full/data/cache/worldcover_2021/*`, `full/web/data/land_cover.json`, and `world.json`; ESA WorldCover consortium/Copernicus, 2021 v200.
- **Evidence / code MIT-USACIV:** NOTICE, source documentation, the registry, and `full/data/cache/worldcover_2021/manifest.json` explicitly record **CC BY 4.0** and required ESA/Copernicus attribution. **No third-party MIT coverage.** No source TIFF is tracked at this baseline.
- **Action / exclusion:** Preserve complete attribution and recheck final mixed outputs. **Yes:** production JSON and inherited media remain even though large TIFF inputs are external.

### `nbs-official-statistics-and-image-derivatives` — BLOCK

- **Material/source:** `full/data/cache/nbs_{yearbook_2025,census_2020}/*`, matching `full/data/reviewed/` CSV/JSON and `reviewed/ocr/` text/JSON, plus derived `states.json`, `citizens.json`, and `cities.json`; National Bureau of Statistics and China Statistics Press.
- **Evidence / code MIT-USACIV:** NOTICE, the registry, and source manifests record ©中国统计出版社 and no assumed open/bulk-republication license. **No third-party MIT coverage.** Source JPGs are not tracked, but their metadata, OCR, transcriptions, and derivatives are.
- **Action / exclusion:** Obtain a source-specific redistribution basis or written permission covering pages, image-derived text/transcriptions, and production values; otherwise exclude and replace affected material. Keep JPGs out unless separately authorized. **Yes:** reviewed data, OCR, production JSON, and inherited media remain after image exclusion.

### `other-official-and-secondary-cache` — BLOCK

- **Material/source:** `full/data/cache/{caac_2024,mca_2023_codes,moe_2026,mof_defence_2025,mva_veterans_2024,double_first_class_2022}/*`, `data/raw/List_of_Chinese_administrative_divisions_by_*.html`, and derived `infrastructure.json`, `wonders.json`, and `military.json`; CAAC, MCA, MOE and co-issuers, MOF, MVA, Wikipedia editors, and upstream NBS/census sources.
- **Evidence / code MIT-USACIV:** The registry expressly declines to assume official-material bulk redistribution rights; NOTICE preserves Wikipedia/upstream rights. **No third-party MIT coverage.**
- **Action / exclusion:** Record applicable terms and an owner/legal decision for every cached response and derivative, including attribution and source-contact metadata; otherwise exclude and replace them. **Yes:** production records and inherited media remain after cache exclusion.

### `wri-power-inputs-and-derivatives` — ALLOW_BY_EXPLICIT_EVIDENCE

- **Material/source:** `full/data/cache/wri_power/*` and derived `resources.json`; World Resources Institute Global Power Plant Database v1.3.0.
- **Evidence / code MIT-USACIV:** NOTICE, source documentation, registry, and `full/data/cache/wri_power/manifest.json` explicitly record data under **CC BY 4.0**, distinct from upstream source-code MIT. **No third-party data MIT coverage.**
- **Action / exclusion:** Retain attribution, source caveats, and archive-required credits; do not reproduce signed download URLs. **Yes:** `resources.json` and inherited media remain and contain other sources.

### `noaa-usgs-inputs-and-derivatives` — REVIEW

- **Material/source:** `full/data/cache/{etopo_china,usgs_mrds,usgs_earthquakes}/*` and derived `world.json`, `resources.json`, `disasters.json`; NOAA NCEI/CoastWatch and USGS.
- **Evidence / code MIT-USACIV:** Committed documents say US Government works are generally public domain **unless a record says otherwise**, with third-party credits/exceptions preserved. **No third-party MIT coverage.**
- **Action / exclusion:** Inspect frozen records and archive metadata for exceptions/credits and record the final decision. **Yes:** production JSON and inherited media remain after raw CSV/ZIP exclusion.

### `ourairports-inputs-and-derivatives` — ALLOW_BY_EXPLICIT_EVIDENCE

- **Material/source:** `full/data/cache/ourairports/*` and derived `infrastructure.json`; OurAirports/David Megginson.
- **Evidence / code MIT-USACIV:** NOTICE, source documentation, registry, and manifest record the publisher's public-domain dedication and fixed snapshot identity. **No third-party MIT coverage.**
- **Action / exclusion:** Preserve source identity and recheck the derived join. **Yes:** production/media derivatives remain, and embedded CAAC values are separately blocked.

### `final-showcase-screenshots` — BLOCK

- **Material/source:** the exact 20 JPEGs listed below and in the [showcase manifest](../../docs/media/showcase/manifest.json); ChinaCiv UI/capture with inherited geometry, official/secondary data, WorldCover, WRI, USGS, Natural Earth, OurAirports, and system-font rendering.
- **Evidence / code MIT-USACIV:** NOTICE excludes screenshots from code MIT and retains embedded obligations; the manifest proves identity and capture, not redistribution rights. **No blanket MIT/USACIV coverage.**
- **Action / exclusion:** Clear every embedded category and verify attribution/map status per scene; repeat after UI changes. **Yes:** production derivatives and videos remain after JPEG exclusion. Local 211/211 technical assertions are not rights evidence.

### `final-master-and-preview-video` — BLOCK

- **Material/source:** the exact external master and preview below; project capture/editing code and original synthesized audio, with inherited maps, data, source imagery, and system-font rendering.
- **Evidence / code MIT-USACIV:** The [final video manifest](../../docs/media/showcase/final-video-manifest.json) records local technical PASS, oscillator/seeded-noise audio without samples, and 文博's approval of the exact V2.1 master/preview identities; NOTICE excludes video and third-party content. **No blanket MIT/USACIV coverage.**
- **Action / exclusion:** Clear every inherited category, retain attribution, reaudit exact Release assets/final HEAD, and preserve the recorded exact-version user approval. **V2.1 content/visual approval by 文博 is recorded; it does not cover older media.** User confirmation does not clear third-party rights. **Yes:** external MP4 redistribution still carries blocked content even though MP4s are not tracked.

### `other-chinaciv-images-and-historical-screenshots` — BLOCK

- **Material/source:** `docs/media/*.jpg`, `docs/screenshots/*.jpg`, `full/docs/screenshots/*.png`, and `full/web/og-image.png`; ChinaCiv project imagery with changing production data and geometry.
- **Evidence / code MIT-USACIV:** NOTICE preserves third-party data, geometry, font, and source obligations. **No blanket MIT/USACIV coverage.**
- **Action / exclusion:** Apply embedded-source and map review to every public image; do not treat historical technical reports or superseded media as approval. **Yes:** current production derivatives, final screenshots, and videos remain.

### `usaciv-inherited-source-media` — REVIEW

- **Material/source:** `reference/usaciv-full/usaciv/docs/images/*.jpg`, `reference/usaciv-full/usaciv/web/og-image.png`, and `full/docs/images/*.jpg`; USACIV code-drawn art/screenshots with separately sourced US data.
- **Evidence / code MIT-USACIV:** Upstream MIT and the [USACIV README](../../reference/usaciv-README.md) preserve code/art attribution but say the code license does not cover data. **No blanket coverage for embedded third-party data.**
- **Action / exclusion:** Review image-level data, ARDA/other credits, and non-code material before redistribution; never rewrite history to conceal unresolved material. **Yes:** copied/inherited imagery remains after reference-copy exclusion.

### `fonts-and-audio-bundling` — ALLOW_BY_EXPLICIT_EVIDENCE

- **Material/source:** zero tracked `*.ttf`, `*.otf`, `*.woff*`, `*.mp3`, `*.wav`, `*.ogg`, or `*.m4a` files at the baseline. [Full CSS](../web/css/style.css) and `web/css/style.css` name system fonts; the final manifest documents original synthesis without samples.
- **Evidence / code MIT-USACIV:** Explicit zero-match checks support only “no standalone tracked file to redistribute.” **Not applicable to third-party files; project synthesis code remains under its code license.**
- **Action / exclusion:** Inventory any future bundled file separately and reaudit encoded media. **No standalone tracked derivative was found**, but rendered fonts and MP4 audio remain in media review.

## Exact final inherited-media identities

The final screenshot set is exactly:

```text
01-national-search.jpg                 02-lens-band.jpg
03-worldcover-valid.jpg                04-worldcover-null.jpg
05-resources-map.jpg                   06-city-resources.jpg
07-city-compare.jpg                    08-city-citizens-census.jpg
09-city-citizens-null.jpg              10-explorer-filter-table.jpg
11-explorer-scatter.jpg                12-explorer-counties-csv.jpg
13-almanac-yields.jpg                  14-almanac-events.jpg
15-almanac-facilities.jpg              16-china-report-advisor.jpg
17-share-download.jpg                  18-mobile-navigation.jpg
19-art-gallery.jpg                     20-performance-diagnostics.jpg
```

Each path is under `docs/media/showcase/`. The external local assets, not repository files or download links, are:

- `outputs/chinaciv/promo-v2-final/chinaciv-promo-v2-final-1080p.mp4` — 44,213,062 bytes; SHA-256 `c449f81c0d23630b0e6b0cb1eae7b348e6b777ea372048550d6a72580acfbd05`.
- `outputs/chinaciv/promo-v2-final/chinaciv-promo-v2-final-preview-1080p.mp4` — 11,979,423 bytes; SHA-256 `902e8dce829cc5584a2ebfbdd36d97be710211ca9f3f2cc3a9422884d8fd0d4d`.

Their code, synthesis, and local technical PASS do not remove embedded source obligations. The [local asset preflight](PUBLIC_RELEASE_ASSETS.md) is likewise not publication approval.

## Validation and remaining gates

The external `inventory.json` uses stable category IDs, exact/representative paths, evidence paths, actions, external asset identities, and aggregate counts. Every repository file/glob is resolved against the fixed Git tree. Unexpected zero matches fail validation; an intentional zero must be declared and means only absence from this fixed tracked tree, not clearance for history, external media, or a later HEAD.

Before publication, the owner/integrator must resolve every BLOCK/REVIEW item, preserve the separate exact-V2.1 user confirmation, audit the actual source/Release package, and repeat the full history/current-tree/asset/map review at the final integrated HEAD. No network, push, Release, deployment, visibility change, or legal clearance is performed or implied by this inventory.
