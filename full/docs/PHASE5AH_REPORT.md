# Phase 5AH — bounded DPR2, effective compact layout and Chinese font fallback

Baseline: `bb2e04d2186288b65b798f8b14c8b4a11445685b` (Phase 5AG). Scope is limited to the existing national map, minimap, Chinese search/quick panel, Nanjing City View/Landcover, Energy Advisor and Share off-screen PNG. Browser evidence uses real Chromium **149.0.7827.55**, production JSON and local HTTP. No production JSON, statistic, geometry, raw/cache/reference input, Release asset or map-compliance status changed. No push or deployment occurred.

## Evidence terminology and boundaries

- DPR2 contexts are created by Playwright with `deviceScaleFactor: 2`; assertions inspect the actual CSS viewport, canvas backing dimensions and pixels, hit testing, camera state and downloads.
- **720×450 is an effective-layout proxy for 1440×900 at 200% CSS size. 512×384 is the corresponding proxy for 1024×768. Neither is actual browser zoom.** `visualViewport.scale` remains 1 in the reported contexts. No keyboard event or CDP page-scale call is represented as browser zoom.
- The font check uses CDP platform-font inspection of visible Chinese DOM text. It confirms the installed system **WenQuanYi Zen Hei** fallback, visible dimensions and reachable controls; it does not claim coverage of every OS/font configuration.
- This is not a complete browser, DPR, mobile, accessibility, Almanac or data-content matrix.

## Baseline audit and reproduced defect

Before production edits, separate baseline reports were saved for DPR1 1440×900, DPR2 1440×900, 720×450, 512×384 and DPR2 390×844 under `full/out/progress/phase5ah/baseline/`. They record browser/version, DPR, CSS viewport, main-map/minimap backing stores and pixels, quick/City View/Energy layouts, errors and failed requests. All baseline contexts had zero console/page errors and zero failed requests.

The real defect was at **512×384**: quick panel, City View and Energy all became 55vh bottom sheets, leaving only **132.8 CSS px of usable map height**. At 720×450 the existing side docks already left a 380×410 map. DPR1/DPR2 backing ratios and WenQuanYi Zen Hei fallback were already correct and were not rewritten. The baseline probe's initial City View footer selector did not match the actual `.cv-note` element; that was a probe issue, not reported as a production defect. Final tests use the real last caveat element.

## Bounded implementation

- `web/js/app/layout.js`: one pure compact-landscape predicate and dock-width rule, limited to 480–700 px-wide viewports at most 500 px high. Compact docks are 240–300 px wide. Focused unit tests cover boundaries and unchanged phone/desktop fallbacks.
- `web/js/main.js` and `web/js/app/api.js`: compact-landscape viewports use desktop dock/visible-area behavior rather than phone bottom-sheet behavior. Existing portrait-phone and 844×390 paths remain unchanged.
- `web/js/ext/{advisors,cityView}/index.js`: existing dock sizing delegates to the shared compact rule.
- `web/css/style.css`: the matching bounded media query keeps quick/City View/Energy docks beside the map, hides sheet grips and keeps lens/minimap controls out of occupied dock space.
- `tests/phase5ah_layout.test.mjs`: three focused pure-logic tests.
- `tests/phase5ah_acceptance.mjs`: 64 real-Chromium assertions with per-context final reports, actual mouse/touch/keyboard input, canvas backing/pixel fingerprints, camera state, CDP platform fonts, compact focus/scroll reachability and a real Share download.
- `tests/phase5ah_media_audit.mjs`: independent Chromium JPEG decode, physical dimensions, bytes/SHA-256, nonuniformity, final-state/final-frame/UI correspondence, expected content, DPR/backing evidence and four-way distinctness.
- `package.json` and root CI register the focused unit and real-browser/media commands without removing an existing check.

After the fix, 512×384 City View and Energy use 240 px side docks and preserve a **272×344 CSS-pixel usable map**; the quick panel preserves **248×344**. The DPR2 512×384 context has an exact **1024×768** main-canvas backing store.

## Final Chromium coverage

The final suite verifies:

- DPR1 and real DPR2 main-map/minimap CSS/backing ratios and nonuniform pixels; resize from 1440×900 to 1200×800 and back rebuilds the DPR2 backing and cache without a stale frame.
- Real DPR2 clicks select Nanjing `ne-1159151385`/`320100` and Ningbo `ne-1159149925`/`330200`; drag does not select; wheel and +/- change the camera; Taiwan `710000`, South China Sea `100000_JD` and the 14,640-cell world remain intact.
- Real minimap click/drag uses the rendered rectangle and clamps at both world boundaries. Terrain→GDP changes both main-map and minimap pixel hashes.
- Chinese “南京” search and quick-panel caveats, visible Chinese text and actual WenQuanYi Zen Hei platform glyphs; Nanjing City View/Landcover cell `8635`, valid `35721`, visible `35,721`, all 11 class rows, 250 m sampling and scope/null caveats.
- 390×844 DPR2 touch close/tab/slider/map/minimap actions, backing dimensions, target sizes and horizontal overflow.
- 720×450 Energy wind-only ≥1000 MW slider/filter/URL/table/map equivalence, real site values and MW/non-MW/source caveats. Compact final caveats/sources are reachable by actual scrolling/focus.
- DPR2 Share at 512×384 downloads a genuine 1600×900 PNG with nonblank map/caption, selected GDP/Nanjing/cell-8635 highlight, credit and local-site text. Its map fingerprint exactly matches a fresh composition of the same state; removing the highlight changes it; the live DPR2 cache and main frame are unchanged.

Every final context has zero unexpected console/page errors, zero failed required requests and zero unhandled promise rejections.

## Complete local verification

All output is isolated under `full/out/progress/phase5ah/`; regression outputs are under its `regressions/` subtree. Logs, reports, PNG and JPEGs are untracked.

| Check | Final result |
| --- | ---: |
| Focused compact-layout tests / complete JS suite | **3/3; 102/102 PASS**, MP4 component also passes |
| Phase 5AH real Chromium | **64/64 PASS** |
| Phase 5AH independent JPEG audit | **4/4 PASS** |
| All JS/MJS syntax | **182/182 PASS** |
| Static HTTP | **112/112 PASS** |
| Root pipeline / full production contracts | **PASS; 16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| Root MVP unittest | **15/15 PASS** |
| Shared Phase 5AC | **250/250 Chromium + 4/4 media** |
| Phase 5Z | **62/62 Chromium + 4/4 media** |
| Phase 5AA | **55/55 Chromium + 4/4 media** |
| Phase 5AB | **53/53 Chromium + 4/4 media** |
| Phase 5AD | **66/66 Chromium + 7/7 media** |
| Phase 5AE | **98/98 Chromium + 4/4 media** |
| Phase 5AF | **107/107 Chromium + 4/4 media** |
| Phase 5AG | **92/92 Chromium + 4/4 media** |
| Required/affected regressions subtotal | **783/783 Chromium + 35/35 media** |
| Phase 5AH plus regressions | **847/847 Chromium + 39/39 media** |

Commands run on the final code include `npm run test:js`, `npm run check:js`, `npm run test:http`, root and full `python3 -m pipeline check`, root `python3 -m unittest discover -s tests -v`, `npm run test:browser:phase5ah`, and each regression's registered browser/media command. CI now includes the real Phase 5AH command. Local results do not claim a remote Actions run.

## Four gated quality-90 JPEGs and DPR2 Share PNG

The four JPEGs were written only after all 64 Phase 5AH browser assertions passed. The independent audit then decoded them and verified the physical dimensions below, bytes, hashes, nonblank/nonuniform pixels, final UI/map/minimap correspondence, expected content and distinct decoded fingerprints.

| File under `full/out/progress/phase5ah/` | Physical dimensions | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `phase5ah-dpr2-desktop-gdp-minimap.jpg` | 2880×1800 | 964,729 | `6b62dd58c9de87a50883aef8c271ff7afe02057f7435c2433cc41329d4ab7e47` |
| `phase5ah-dpr2-mobile-nanjing-landcover.jpg` | 780×1688 | 298,000 | `8ad2204eb1084b3263020b092d4e47f35a3938716188708160f146f6cd7f3807` |
| `phase5ah-effective-720-energy.jpg` | 720×450 | 87,978 | `8ad6a74d9957a6a7462a20270d21d93457288fe724ccf1e9f210a409d7503c7c` |
| `phase5ah-dpr2-effective-512-share.jpg` | 1024×768 | 151,327 | `a521b5057e89bd836e0aaa041049bcc8710f5c43aea656d74286303ddbd57621` |

The real downloaded `phase5ah-dpr2-nanjing-gdp-share.png` is 1600×900 with SHA-256 `219f0082ac7ff108b6d0535ac138b904a1ccad70e1b646e50928c9d0374c38a3`.

## Protected inputs and remaining limits

- `docs/DATA_SOURCES_FULL.md` retains its pre-existing unstaged modification and required SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`; it is not part of this phase's commit.
- All 17 production `full/web/data/*.json` files are checked against `phase5ah-production-json-before.sha256`. Raw/cache/reference data, Taiwan/Nanjing/Ningbo/South China Sea geometry, production statistics and null/zero semantics are unchanged.
- **Not signed off:** non-Chromium browsers, actual 200% browser zoom, a complete DPR2/device/viewport matrix, real screen readers, complete axe/accessibility coverage, complete Almanac/all Advisor and City View data sections, nationwide WorldCover, public-map compliance, full reference comparison, social cards and deployment.
