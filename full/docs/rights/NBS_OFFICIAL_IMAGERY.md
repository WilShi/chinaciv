# NBS / China Statistics Press official imagery rights evidence

- Lane: `nbs-rights`
- Fixed repository baseline: `fc6a39de3373a0aa0b95e0336412b755198f5fae`
- Earlier aggregate inventory baseline inspected without modification: `96df2815828b26f44b8d8c5721b3a2c052b61187`
- Current primary-source retrieval: 2026-12-05, 13:03–13:05 UTC
- Existing aggregate category `nbs-official-statistics-and-image-derivatives`: **BLOCK, unchanged**
- New material-specific result: **0 ALLOW / 1 REVIEW / 4 BLOCK**
- Legal clearance claimed: **no**

This supplements [the public data rights inventory](../PUBLIC_DATA_RIGHTS.md) and rights-research finding F2. F2 had no current NBS/publisher terms; this lane obtained the current NBS service terms and the exact publication copyright frames through bounded direct reads. It does not rewrite the earlier inventory, change its counts, or approve publication. ALLOW/REVIEW/BLOCK are project evidence classifications, not legal advice.

## 1. Current primary-source evidence

### NBS service terms

- **URL:** <https://www.stats.gov.cn/wzgl/202302/t20230217_1912857.html>
- **Retrieved:** 2026-12-05T13:03:43Z–2026-12-05T13:03:44Z; HTTP 200.
- **Page identity:** `服务条款`, source `国家统计局`, page timestamp `2022/09/02 17:13` (the page states no timezone).
- **Response:** 127,670 bytes; SHA-256 `fcb330d080046d9700e53c9a6416b3a97ca52a5cea770e7d467c2ea98589b5fe`.

Relevant verbatim clauses are:

> 转载或引用本网内容，务必在显著位置注明转自（或引自）国家统计局网站（或中国统计信息网）字样，并标明本网网址：www.stats.gov.cn。

> 1.本网所有内容，未经注明，版权一律归国家统计局网站（中国统计信息网）所有。

> 2.欢迎转载或引用本网所载内容，但以下内容除外：

> c.未由本网署名或本网引用、转载的他人作品等非本网版权内容；

> d.本网中特有的图形、标志、页面风格、编排方式、程序等；

> 3.转载或引用本网内容必须是以新闻性或资料性公共免费信息为使用目的的合理、善意引用，不得对本网内容原意进行曲解、修改。

> d.擅自同意他人继续转载、引用本网内容；

> 1.用户可以在本网站下载和使用国家统计局发布的统计数据；

> 2.个人和组织机构应依法使用国家统计局网站发布的统计数据；

These are conditional terms, not a named open licence. Attribution, reasonable/good-faith quotation, public-information/news purpose, integrity, exclusions, and downstream-reuse limits matter. In particular, the third-party-content and specified graphic/layout exclusions prevent automatically extending the general statement to China Statistics Press page imagery. “Download and use” supports access/use of NBS statistical data; it does not expressly grant public redistribution of page images, complete OCR/transcriptions, a bulk derived database, or downstream sublicensing.

### Exact publication notices

The current yearbook and census indexes are framesets whose main frames link to the following copyright pages:

| Publication | Index retrieval | Exact copyright URL | Copyright retrieval | Short verbatim notice |
|---|---|---|---|---|
| China Statistical Yearbook 2025 | <https://www.stats.gov.cn/sj/ndsj/2025/indexch.htm>, 2026-12-05T13:04:35Z, HTTP 200 | <https://www.stats.gov.cn/sj/ndsj/2025/notepyrightch.htm> | 2026-12-05T13:05:01Z–13:05:02Z, HTTP 200 | `©中国统计出版社` |
| China Population Census Yearbook 2020 | <https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/indexch.htm>, 2026-12-05T13:04:35Z, HTTP 200 | <https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/notepyrightc.htm> | 2026-12-05T13:05:02Z, HTTP 200 | `©中国统计出版社` |

The two copyright response bodies are byte-identical: 4,150 bytes, SHA-256 `bbd3d2b64aedfb78e0839e9e1ee07ead527774a4785bf1d341b783d3ba30f917`. This is direct current evidence of the press notice associated with each exact publication. The notice is not itself a reuse licence or a statement that all underlying facts are copyrighted; it does prevent treating the NBS general terms alone as clearing the press compilation/images.

### China Statistics Press and failed routes

The publisher homepage <http://www.zgts.com.cn/> was read at 2026-12-05T13:03:44Z–13:03:45Z. Curl exited 0 after receiving the response, but the HTTP status was **403 Forbidden**; no publisher terms or authorization were obtained. Transport exit 0 is not represented as a successful rights-page retrieval.

Before the bounded direct reads, the `web_fetch` route was attempted for the NBS service terms, both publication indexes, and the publisher homepage. All four returned `Blocked: resolves to private/internal/special-use IP address`; the route supplied no content or per-attempt timestamp. Those failures were recorded by 2026-12-05T13:03:10Z. No quote or permission is inferred from them. Direct reads were limited to the terms page, publisher homepage, two indexes, and the two copyright frames discovered in those indexes. No publisher contact, login, browser, external write, or broader crawl occurred.

## 2. Material-specific classifications

| Material | Status | Evidence-based decision |
|---|---|---|
| Original official JPG pages, including untracked cache files | **BLOCK** | Current press notices apply to both publications. NBS’s conditional general wording and its third-party/graphic exclusions do not clearly authorize wholesale JPG redistribution. Keep all source JPGs out of Git/Releases unless source-specific permission covers them. Public readability and hashes are not permission. |
| OCR text/JSON and reviewed CSV transcriptions | **BLOCK** | These reproduce table labels, layout-derived associations, and many values from the images. Double OCR, review, enhancement, and hashes establish provenance/accuracy, not reuse rights. Full-table transcription is not automatically reasonable quotation; reasonable attributed quotation cannot be expanded into full-table/bulk transcription clearance. Rejected tables’ OCR remains in scope even when not used in production. |
| Isolated, accurately attributed facts or numeric values | **REVIEW** | NBS expressly addresses downloading/using statistical data and reasonable attributed quotation. That is favorable but not an unambiguous public-redistribution licence for every value in these press-marked compilations. An owner/legal decision must define eligible isolated facts, applicable source/publisher, purpose, attribution, amount, and integrity conditions. No copyrightability conclusion is assumed. |
| Bulk production derivatives and per-cell series | **BLOCK** | Unit conversion, sums, shares, ranks, joins, and mapping to hex cells do not remove source obligations. The current wording does not expressly authorize bulk derived-database redistribution or onward licensing. Obtain applicable permission or replace the affected datasets; do not relabel them MIT/CC0/open data. |
| Screenshots, exported images, and video display | **BLOCK** | Display can reproduce labels, values, charts, and visual associations and remains a separate use. A scene needs its own applicable basis and attribution after underlying data are resolved. Exact-version user visual approval and code MIT do not clear NBS/press content. |

No category is ALLOW. A future limited factual-value decision must not silently clear the OCR, bulk JSON, imagery, media, repository history, or Release assets.

## 3. Exact official-image and OCR/transcription scope

The two cache manifests identify **19 source JPGs**: 11 yearbook and eight census images. None is tracked at the fixed baseline. The tracked `left.htm` files and manifests preserve provenance only; they do not grant rights. Sixteen images feed accepted reviewed tables; three census images were rejected for semantic/OCR reasons but still have tracked OCR.

### China Statistical Yearbook 2025 — 11/11 accepted

| JPG | Reviewed table | Downstream role |
|---|---|---|
| `C02-05.jpg` | `C02-05.csv` | Province year-end population; states/nation and lens series |
| `C03-09.jpg` | `C03-09.csv` | Province GDP; states/nation, lens series, and legacy comparison |
| `C04-03.jpg` | `C04-03.csv` | Employment counts/shares; states/nation and lens series |
| `C06-18.jpg` | `C06-18.csv` | Disposable income; states/nation and lens series |
| `C16-13.jpg` | `C16-13.csv` | Freight; states/nation and lens series |
| `C16-25.jpg` | `C16-25.csv` | Named coastal-port throughput; infrastructure |
| `C20-07.jpg` | `C20-07.csv` | Industrial R&D; states/nation and lens series |
| `C21-14.jpg` | `C21-14.csv` | Students; states/nation and lens series |
| `C22-03.jpg` | `C22-03.csv` | Health technicians; states/nation and lens series |
| `C23-25.jpg` | `C23-25.csv` | Public libraries; states/nation and lens series |
| `C25-02.jpg` | `C25-02.csv` | Capital/planned-city indicators; cities and districts |

### China Population Census Yearbook 2020 — five accepted, three rejected

| JPG | Status | Tracked consequence |
|---|---|---|
| `A0103.jpg` | **Rejected**: sex table for population registered outside township, not the intended age table | Original/enhanced OCR text/JSON remain; no accepted reviewed CSV |
| `A0105.jpg` | Accepted | Age full-count reviewed CSV; states/citizens/nation and age lens |
| `A0106.jpg` | Accepted | Education full-count reviewed CSV; states/citizens/nation and education lens |
| `A0701.jpg` | Accepted | Migration full-count reviewed CSV; states/citizens/nation and migration lens |
| `B0404.jpg` | **Rejected**: industry long-form whole-image OCR not reliably readable | Original/enhanced OCR text/JSON remain; production industry stays null |
| `B0406.jpg` | **Rejected**: occupation long-form whole-image OCR not reliably readable | Original/enhanced OCR text/JSON remain; production occupation stays null |
| `fu0101.jpg` | Accepted | National active-duty age appendix; military |
| `fu0103.jpg` | Accepted | National active-duty education appendix; military |

Tracked derived review material at the fixed baseline comprises:

- **76 OCR files** = 19 images × original/enhanced × text/JSON;
- **16 reviewed CSVs + 16 review JSON files** for accepted tables;
- `data/reviewed/nbs_gdp_2024.csv` and `docs/NBS_GDP_2024_REVIEW.md`, a legacy 31-row comparison used by the review tooling rather than as an independent production source.

The registry’s census `files` list contains accepted production inputs, while the cache manifest and OCR directories also retain rejected candidates. This lane uses the union of those records; it does not mistake the shorter registry list for the full rights scope.

## 4. Bulk production lineage beyond the earlier summary

The earlier aggregate inventory named `states.json`, `citizens.json`, and `cities.json`. The exact builder audit finds the following larger direct scope:

| Fixed-tree production file | Builder / direct NBS lineage |
|---|---|
| `full/web/data/states.json` | `build/states.py` + `build/official.py`: nine province yearbook tables and census A0105/A0106/A0701; includes transformed values and ranks |
| `full/web/data/nation.json` | `build/cities.py`: national controls, employment/yields, NBS 31-province GDP sum, and census-derived national context |
| `full/web/data/citizens.json` | `build/citizens.py`: A0105/A0106/A0701 age, education, migration counts/shares |
| `full/web/data/cities.json` | `build/cities.py`: C25-02 official administrative-city GDP, students, and doctors joined to selected cities |
| `full/web/data/districts.json` | `build/districts.py`: copied C25-02 city indicators and unmapped official rows |
| `full/web/data/infrastructure.json` | `build/infrastructure.py`: C16-25 named coastal-port throughput |
| `full/web/data/military.json` | `build/military.py`: fu0101/fu0103 national active-duty age and education aggregates |
| `full/web/data/lenses.json` | `build/lenses.py`: 12 NBS full-grid series expanded from states, including converted values, shares, domains, and per-cell arrays |

`full/web/data/sources.json` carries source identities, copyright wording, and manifest metadata; it is provenance, not a permission. `world.json` has no NBS input. `wonders.json` reads states only for spatial placement/name/abbreviation and emits no NBS statistical field; this report does not falsely list it as a direct NBS value derivative. Mixed files still require their other source reviews independently.

Removing source JPGs alone therefore leaves the OCR, reviewed transcriptions, legacy comparison, eight production files, exports, media, and Git history unresolved.

## 5. Media display

Directly evidenced final-showcase examples are:

- `docs/media/showcase/07-city-compare.jpg` — C25-02 GDP/doctors/students;
- `docs/media/showcase/08-city-citizens-census.jpg` — census age counts/shares;
- `docs/media/showcase/09-city-citizens-null.jpg` — census groups and unavailable semantics;
- `docs/media/showcase/11-explorer-scatter.jpg` — C25-02 GDP/doctor visual encodings;
- `docs/media/showcase/13-almanac-yields.jpg` — separate NBS GDP total;
- `docs/media/showcase/16-china-report-advisor.jpg` — NBS GDP total and NBS-bearing advisor context.

This is a non-exhaustive example set, not a declaration that every other scene is NBS-free. Any scene or video displaying the blocked derivatives needs scene-level review. No screenshot, rendering, browser, video, or media build was run in this lane; the existing final media and exact-version user approval remain governed by the aggregate inventory.

## 6. Owner/legal decisions still required

1. **Publisher and work scope:** determine whether permission is from NBS, China Statistics Press, or both for each publication and whether it covers the exact page images and compilation, not only NBS-originated facts.
2. **Images:** obtain express redistribution terms for each intended JPG or keep all JPGs excluded; a general reasonable-quotation clause is insufficient evidence for wholesale image release.
3. **OCR/transcriptions:** decide whether the intended full/partial OCR and reviewed CSV reproduction is authorized, including enhancement, selection, restructuring, modification, and required attribution.
4. **Isolated facts:** if relying on the NBS data-use/quotation wording, record a field-level owner/legal decision on eligibility, amount, purpose, attribution, integrity, and press-notice applicability. Keep this at REVIEW until then.
5. **Bulk derivatives:** obtain explicit applicable derived-database/bulk redistribution authorization or replace/rebuild the eight production outputs and affected history; no MIT/CC0 relicensing of third-party content.
6. **Media and downstream reuse:** review each actual scene/export/video, attribution, and sharing/download function. The terms’ restriction on authorizing others to reprint/reuse must not be ignored.
7. **Final package:** repeat the actual final-HEAD, current-tree, history, Release-asset, and media review after integration. Excluding raw images is not final clearance.

## 7. Validation and evidence boundary

The companion focused test is `full/tests/test_rights_nbs_official.py`. With the external evidence path supplied, it checks current retrieval metadata/quotes, all 19 manifest image identities and hashes, accepted/rejected status, exact OCR/review counts, all eight production paths and fixed-baseline hashes, classifications, and unchanged aggregate BLOCK. Raw webpages and response headers remain external evidence, not repository assets.

The protected source documentation, production JSON, shared README, CI, existing aggregate inventory, other lanes, remote refs, releases, and publisher systems were not modified. No complete build, full test suite, browser, rendering, push, or external mutation was performed.
