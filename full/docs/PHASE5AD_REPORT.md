# Phase 5AD — Share popover, clipboard fallback and real off-screen PNG acceptance

## Scope and baseline

Baseline: `5f0d6348e4c628b6b3d146df7ae5ff34a2299785` (Phase 5AC). This phase was implemented by one development writer, without subagents, push, deployment, Release or production-data changes.

The audit began with the existing implementation rather than assuming it was missing. `full/web/js/app/share.js` already provided `initShare`, `composeImage`, a 1600×900 canvas, caption/credit/legend rendering, Clipboard API→`execCommand` fallback and a selectable read-only URL after double failure. `full/web/js/main.js` already flushed URL state before copying and rendered through `render/snapshot.js` with separate temporary cameras and snapshot-filtered layers.

A real Chromium baseline (`out/progress/phase5ad/baseline.mjs`, `baseline-report.json`, Chromium 149.0.7827.55) recorded **8/11 passing checks**. Already correct:

- named share dialog, `aria-expanded`, initial focus and 390×844 layout;
- Clipboard API success with a flushed current lens URL;
- API denial followed by successful `execCommand` copy;
- double failure showing the complete selected current URL without a success message;
- Escape closing only share and restoring its button;
- a real nonempty 1600×900 PNG download with no failed requests or uncaught errors.

The three baseline failures were real and reproducible:

1. Tab from the final action escaped to the document body; outside click also left focus on the body.
2. Chinese selection names produced an empty place slug: `china-nbs_gdp_2024-.png`.
3. The filename check therefore failed the required safe/readable ChinaCiv/lens/place contract.

Source audit also found that `composeImage` painted a caption and returned a downloadable canvas after `renderMap` returned false or threw, and the subtitle still said `Phase 3 · resources, transport and recorded events`. Those paths needed correction without rewriting the working renderer.

## Implemented changes

- `web/js/app/shareCore.js` adds small pure helpers for safe readable filename slugs, caption/credit constants, Clipboard API/legacy fallback outcomes, and the existing snapshot inclusion rules.
- `web/js/app/share.js` contains Tab and Shift-Tab inside the visible popover controls, restores focus after outside-pointer default focus settles, keeps fallback URL state synchronized, hides a stale fallback after later success, uses the neutral current-product subtitle, and throws when map rendering fails. `toBlob(null)` was already rejected and remains covered.
- `web/js/main.js` supplies city/province English names and stable IDs to filename generation, uses the shared snapshot filter in both render paths, and exposes a read-only live-cache signature for isolation acceptance. Existing selection, lens, resource, highlight, City View, URL and render semantics are otherwise unchanged.
- `web/index.html` connects the share button to its existing dialog with `aria-controls`.
- `tests/phase5ad_share.test.mjs` adds six focused Node tests. `tests/phase5ad_acceptance.mjs` exercises real Chromium interactions and downloads. `tests/phase5ad_media_audit.mjs` independently decodes and audits the final media.
- `package.json` registers the unit/browser suites; `.github/workflows/ci.yml` registers the real browser suite. `README.md` and `docs/PARITY_CHECKLIST.md` describe only the bounded verified scope.

No changes were needed in `render/snapshot.js` or share CSS. No production JSON, raw data, cached WorldCover input, geometry, adcode, stable city ID or historical batch was changed.

## Real Chromium acceptance

`node tests/phase5ad_acceptance.mjs`: **66/66 PASS**, Chromium **149.0.7827.55**, with zero console/page errors, zero unhandled rejections and zero failed required requests.

Verified behavior includes:

- button controls/name/expanded state, initial focus, Tab/Shift-Tab wrapping (including the visible URL input), Escape, outside click, next-frame focus restoration and 390×844 bounds;
- topmost-only layered close: search results close while search retains focus, a second Escape releases search focus, and a third closes share while Advisor remains open;
- Clipboard API success, API rejection with legacy success, double failure, complete selected current deep link, and later-success stale-URL cleanup;
- current NBS/Advisor URL and Nanjing `ne-1159151385` City View `view=city&section=landcover&lens=landcover_tree_share` URL;
- actual Playwright `download` events and saved bytes, not a direct `composeImage` substitute;
- visible failures and no download/success message for both forced map-render failure and forced `toBlob(null)`;
- opted-in static/low overlays drawn off-screen while non-snapshot and high-UI overlays are excluded, measured with test-only draw probes;
- current selection/lens/resources/highlight/mode, live camera x/y/scale/moving/pan, cache signature and main-canvas final frame exactly unchanged after each download;
- stable final frames without perpetual animation, hover tooltip and dock DOM excluded from image caption/map composition, and the South China Sea inset still rendered on mobile.

Each downloaded PNG's map region was decoded and compared pixel-for-pixel with a fresh `composeImage` of the same live state. For highlighted states, removing the highlight changed the reference pixels, proving that highlight state is not ignored. The three PNG hashes and decoded map fingerprints are distinct.

## Downloaded PNG evidence

Files are under `full/out/progress/phase5ad/` and are intentionally untracked.

| Saved evidence file | Browser suggested filename | Bytes | SHA-256 |
|---|---|---:|---|
| `phase5ad-advisor-nbs-resources.png` | `chinaciv-nbs-gdp-2024.png` | 2,033,116 | `020e656660e5ae00afdaebe884c24bcd785428c4f9fa1a5e4c4cf639644cacd6` |
| `phase5ad-cityview-nanjing-geography.png` | `chinaciv-geography-nanjing.png` | 2,524,747 | `49c3ba7e40810e5b2d9477837c861f70117e4aa8686314f37a73c0abc1a79d99` |
| `phase5ad-mobile-nanjing-tree-share.png` | `chinaciv-landcover-tree-share-nanjing.png` | 1,474,473 | `6a7477e4257af428ba034e45898a9added0db2d943c000c54dd91f78b0fe3a37` |

All three have the PNG signature and IHDR, 1600×900 dimensions, nonblank/nonuniform map and caption regions, actual Chinese lens/place/credit text calls, and the honest local label `ChinaCiv · 本地技术演示`. They cover:

1. Advisor + NBS 2024 GDP + resource layer + Nanjing-cell highlight.
2. Nanjing City View land-cover section with geography and the protected Natural Earth/adcode identity.
3. Mobile Nanjing City View with the scoped ESA WorldCover tree-share lens.

## Gated JPEG and independent media audit

JPEGs were written only after every browser assertion passed. All are quality=90 and independently decoded by `phase5ad_media_audit.mjs`. The independent audit is **7/7 PASS** (four JPEGs plus three PNGs), checking signatures/decode, dimensions, nonblank/nonuniform pixels, byte SHA-256, recorded final UI/map state, distinct decoded content, and expected scenario semantics. The four JPEGs are not interchangeable.

| JPEG | Dimensions | Bytes | SHA-256 |
|---|---|---:|---|
| `phase5ad-desktop-advisor-share.jpg` | 1440×900 | 320,480 | `5052a7bcfe106d82cea9e122d353c71cd50cdd71d4c97f388eaa3ec48bbcead3` |
| `phase5ad-desktop-cityview-download.jpg` | 1440×900 | 339,702 | `a0e33bab901d8c51fd9cc79b9bc5146b89f22fb537a3eaa9bfc4c138c6489cc9` |
| `phase5ad-mobile-clipboard-fallback.jpg` | 390×844 | 97,825 | `f591dd899684e0e308702d40b06065e1cced46127af8c594f0ebce971b0174c4` |
| `phase5ad-mobile-final-map.jpg` | 390×844 | 102,497 | `e34b4ebbaad9870d79611759adf56912056d81b7d745e785b1a84a56954e3f95` |

No additional image-model approval is claimed. Evidence comes from real Chromium, DOM/state assertions, decoded pixels, downloads and byte hashes.

## Full and focused regression results

All commands completed on the deliverable:

| Check | Result | Phase 5AD log |
|---|---|---|
| `npm run test:js` | **82/82 PASS**, plus the registered MP4 test | `test-js.log` |
| `npm run check:js` | **168/168 PASS** | `check-js.log` |
| `npm run test:http` | **110/110 PASS** | `test-http.log` |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** | `pipeline-check.log` |
| root `python3 -m unittest discover -s tests -v` | **15/15 PASS** | `root-unittest.log` |
| `npm run test:browser:phase5ad` scenario + independent audit | **66/66 + 7/7 PASS** | `browser-phase5ad.log` |
| full shared `npm run test:browser:phase5ac` | **250/250 + 4/4 media PASS** | `regression-phase5ac.log` |
| focused `npm run test:browser:phase5ab` | **53/53 + 4/4 media PASS** | `regression-phase5ab.log` |

Regression artifacts were isolated below `out/progress/phase5ad/shared/` and `out/progress/phase5ad/phase5ab-regression/`. Tracked historical screenshots/reports were not acceptance outputs.

The 17 production `full/web/data/*.json` files match `phase5ad-production-json-before.sha256` byte for byte. The pre-existing unstaged `docs/DATA_SOURCES_FULL.md` modification was not edited or staged; its SHA-256 remains `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`.

## Explicitly remaining scope

- Full social-card work is not complete: `web/og-image.png` remains **1440×900**, full OG/Twitter metadata is absent, and no public deployment URL was supplied. A real **1200×630** card and deployment-absolute metadata URLs must be handled separately; no URL was fabricated.
- This phase verifies only the stated current-lens/Advisor and Nanjing City View deep links. It does not mark the complete URL/history/back-forward contract or every province/city/Advisor/layer combination complete.
- Only pinned Chromium at DPR 1 was exercised. Firefox, Safari/WebKit, DPR 2, 200% zoom and comprehensive screen-reader testing remain open.
- ESA WorldCover remains the existing verified 21-provincial-unit scope, not nationwide land cover. Nationwide county/socioeconomic and other documented null gaps are unchanged.
- Public map compliance/approved standard-map review and a new exact upstream/reference comparison remain open. Existing DataV geometry, Nanjing/Ningbo IDs/adcodes/cells, Taiwan `710000`, South China Sea geometry and all historical batch semantics were preserved.
