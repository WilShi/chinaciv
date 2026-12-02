# Phase 5AA — City View section navigation, scroll spy, deep links and optional-data lifecycle

## Scope and result

Phase 5AA started at baseline `5fb9a4e75b601699268bd6d2ca5de5b3bac08ebb` and audited `docs/PARITY_CHECKLIST.md` §6, **Six tabs, deep sections, scroll spy and lazy loading**. The work was limited to the existing City View section/tab navigation, sticky scroll spy, explicit section deep links, asynchronous alignment, optional-data request/cache/status behavior, focus/keyboard/mobile lifecycle and their tests. No production JSON, city, statistic, city-resource membership, source, raw input or WorldCover cache was added or changed.

Final local result: **12/12 new unit fixtures, 55/55 Chromium assertions and 4/4 independent JPEG audits pass** in Chromium **149.0.7827.55**. The complete registered JavaScript suite passes **61/61** plus the MP4 component; **157/157** JS/MJS syntax checks, **108/108** HTTP requests, **16** production contracts and **15/15** root MVP tests pass. The required isolated Phase 5Z regression passes **62/62 Chromium assertions and 4/4 media audits**. Normal contexts have **0 console errors, 0 unhandled rejections and 0 failed required requests**. The labelled fault context has exactly one expected 404 and one test-only expected 500, counted separately.

## Initial audit matrix

| Area | Already correct | Real defect or missing evidence | Resolution / final evidence |
|---|---|---|---|
| Generic renderer | Sticky tabs, `goToSection`, scroll spy, ResizeObserver and on-entry optional loading existed | Multiple alignment timers had no common teardown; bottom clamping could replace a requested late tab with Compare | Shared controller now owns repeated transitions, observer/timer cleanup and target preference at a clamped bottom; generic six-ID contract is fixture-tested |
| Chinese seven sections | Real `landcover` section and exact source/scope/null text existed | No active tab, nav/section ARIA, scroll spy, sticky-safe positioning or asynchronous realignment; `scrollIntoView()` bypassed the generic lifecycle | Seven accessible tabs, exact associations, bidirectional spy, keyboard navigation, sticky offset and active-tab visibility now use the shared controller |
| URL/actions | Phase 5Z city/mode/camera/history and the generic quick-panel Districts action were correct | `section=economy` was not applied and was erased by the initial hash write; China had no quick-panel section action | Exact `section=<id>` validation, load/reload/Back/Forward and invalid/missing fallback; Chinese Districts quick action; no-section URLs retain their Phase 5Z form |
| Optional loading | `app.loadData` already supplied one Promise cache and `dataStatus`; disconnected hosts were already guarded | Request counts, same-Promise reuse, delayed three-file races and status boundaries lacked direct evidence; rejected failure had no distinct Chinese presentation | Real request counters and Promise identity checks; generation + connected-host guards; `loading`/`ready`/`unavailable`/`failed` host states and explicit empty rows |
| Async alignment | Generic realignment intention was correct | China heights could move the target after citizens/districts/land_cover arrived; user cancellation and stale generation/teardown lacked coverage | ResizeObserver aligns for up to four seconds; wheel/touch/keyboard/pointer fixtures cancel; delayed Chromium frames verify alignment and non-interference |
| Mobile/focus | Phase 5Z sheet, swipe, close and camera restoration passed | Seven-tab active visibility, section retention through rotation and nav Arrow/Home/End were unproven | 390×844 and 844×390 real touch/rotation, source/close reachability, no horizontal overflow, ArrowRight/Home/End and local L-key isolation; full Phase 5Z rerun |

The baseline audit is retained in `full/out/progress/phase5aa/baseline-audit.log`. It recorded seven tabs with `controls=null`, `current=null`, no nav label and no active tab, plus removal of `section=economy`. The exact upstream source was not re-verified in this phase; findings are based on the repository generic port, production behavior and checklist, not a claimed new upstream comparison.

## Implementation

- `web/js/ext/cityView/sections.js` defines generic six-section and China seven-section IDs plus pure validation, sticky offset, scroll-spy, horizontal visibility, optional-state, stale-host and injectable alignment-lifecycle helpers.
- `web/js/ext/cityView/navigation.js` owns ARIA associations, active state, tab actions and keyboard focus, scroll spy, bounded horizontal visibility, programmatic bottom preference, ResizeObserver/timer/intervention cleanup and render generations. A requested Workforce/Resources tab stays active at the maximum scroll position; ordinary manual bottom scrolling still selects Compare.
- `web/js/ext/cityView/screen.js` uses the shared controller for the generic renderer and keeps the public `goToSection(el, id)` wrapper. Optional painting checks both generation and connected host.
- `web/js/ext/cityView/china.js` renders seven named/associated tabs, resets scroll on a new city, preserves on-first-entry loading of all three actual optional files, and presents rejected failure separately from unavailable/empty content. Existing Chinese land-cover source/scope/null wording remains intact.
- `web/js/ext/cityView/state.js` retains valid section intent during deferred installation without changing old no-section return objects.
- `web/js/ext/cityView/index.js` registers the optional hash key, validates public section opens, adds the Chinese quick-panel Districts action, updates hashes only after explicit section navigation and destroys old work on close. Existing entry/camera/resource/swipe paths are not rewritten.
- `full/tests/phase5aa_cityview_sections.test.mjs`, `phase5aa_acceptance.mjs` and `phase5aa_media_audit.mjs` are registered in `package.json` and Node/Chromium CI. `check:js` discovers all new MJS files.
- `full/README.md`, `full/docs/DATA_CONTRACTS.md` and `docs/PARITY_CHECKLIST.md` describe the actual public contract and the limited checked row.

## Optional request and status evidence

In the desktop context, repeated same-city section opens, Nanjing→unjoined city→Ningbo→Nanjing peer transitions and close/reopen produce exactly **1 request each** for `citizens.json`, `districts.json` and `land_cover.json`. `app.loadData(name) === app.loadData(name)` is true for each and all three statuses are `ready`. The delayed, cancellation and mobile contexts also request each file exactly once per document. The history context reports **2 each** solely because its explicit reload creates a new browser document/application cache; this is not a duplicate request within one app instance.

The fault context is explicitly test-only: a 404 Districts response becomes `unavailable`; a separately instrumented rejected 500 Citizens request becomes `failed`. A ready Districts file with no reviewed join displays `data-empty`, and the production Resources section keeps its honest no-city-membership empty explanation. Production null is never converted to zero. The existing optional loader maps missing/failed optional HTTP loads to `null`/`unavailable`, so the UI does not pretend to distinguish every network cause; `failed` is shown for an actual rejected Promise.

## Commands and measured results

Run from `full/` unless noted:

```bash
node --test tests/phase5aa_cityview_sections.test.mjs
npm run test:js
npm run check:js
npm run test:http
python3 -m pipeline check
(cd .. && python3 -m unittest discover -s tests -v)
npm run test:browser:phase5aa
CHINACIV_OUT="$PWD/out/progress/phase5aa/phase5z-regression" node tests/phase5z_acceptance.mjs
CHINACIV_OUT="$PWD/out/progress/phase5aa/phase5z-regression" node tests/phase5z_media_audit.mjs
```

| Check | Final result |
|---|---:|
| New Phase 5AA unit fixtures | **12/12 PASS** |
| Complete registered JS unit/component suite | **61/61 PASS**, MP4 component exit 0 |
| All JS/MJS syntax | **157/157 PASS** |
| Static HTTP | **108/108 PASS** |
| Production contracts | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| Root MVP | **15/15 PASS** |
| Phase 5AA Chromium | **55/55 PASS** |
| Phase 5AA independent JPEG audit | **4/4 PASS** |
| Isolated Phase 5Z Chromium regression | **62/62 PASS** |
| Isolated Phase 5Z media audit | **4/4 PASS** |

Initial acceptance failures were handled without deleting existing assertions. A missed generation argument exposed by Phase 5Z was fixed in the integration. A real bottom-clamp active-tab defect was fixed in navigation. Test-only timing/geometric mistakes were corrected against measured behavior: 900 px remained inside the long Citizens section, late sections legitimately clamp above the sticky offset, `at` is log-scaled rather than an absolute scale of 2, and wheel cancellation is sampled after the actual active-section change.

A separate final diff review caught two more lifecycle/presentation gaps before commit: an already-active Citizens click needed to schedule its explicit hash even when the active index did not change, and Chinese labels could not use the generic narrow-screen icon-only `<span>` treatment because those buttons have no icons. Both were fixed, direct assertions were added (55 browser assertions total), and Phase 5AA plus the isolated Phase 5Z browser/media suites were rerun against the final code.

Logs, exit codes and machine-readable reports are under `full/out/progress/phase5aa/`; Phase 5Z uses `phase5aa/phase5z-regression/progress/phase5z/`. Prior Phase 5Z evidence was not overwritten. Shared map/lens/main files were not modified, so conditional Phase 5W/5Y browser runs were not triggered. No WorldCover build, download, deployment or push was run.

## Final-frame and JPEG evidence

All four JPEGs are quality 90, written only after all 55 assertions passed. Consecutive screenshots and pre/post UI/map state are identical. The independent audit decodes every file and validates dimensions, nonblank/nonuniform pixels, SHA-256, city/name, visible active section, reachable active tab, ready optional states, final UI/map correspondence, and four-way distinct JPEG, decoded-pixel, UI-state and real-canvas hashes.

| File under `full/out/progress/phase5aa/` | Dimensions | SHA-256 |
|---|---|---|
| `phase5aa-desktop-landcover.jpg` | 1440×900 | `3951779bd7997263bf2ac8500e6a1979841ec8508c0099a43665c463d237206a` |
| `phase5aa-desktop-async-compare.jpg` | 1440×900 | `f731f4bbc634b474ac48711d00ceea5691b0da2a1a4270171addca45b6fb6851` |
| `phase5aa-portrait-section.jpg` | 390×844 | `57b95021dd240b51a15bc36d062eeab27d2fae6a389b9a3db3cfcb40c26b6251` |
| `phase5aa-landscape-section.jpg` | 844×390 | `7916aab5e8438c8690229464c6e46ac8f8ad037cc3b41d23712a218e4a199615` |
| `phase5aa-browser-report.json` | machine-readable | `f266968feea091967cf1b88414ef68f3b4b006e77fa3016aedb1710d63553c72` |
| `phase5aa-media-audit.json` | machine-readable | `c88f6f0d77d01775f9a079d7ac0bece2f9c6f5505afc51df885e93bf481d737f` |

## Protected inputs and remaining limits

- `docs/DATA_SOURCES_FULL.md` remains modified, unstaged and untouched by this phase at SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`.
- All 17 production `full/web/data/*.json` files match the scheduler's frozen hashes byte for byte. `data/raw/`, `full/data/`, `reference/usaciv-full/` and WorldCover caches were not modified.
- Taiwan `710000`, Nanjing `ne-1159151385` / 320100, Ningbo `ne-1159149925` / 330200, existing IDs/cells/land-cover values, South China Sea geometry, 21-provincial-unit coverage and historical JSON/batch semantics remain intact.
- `full/out/` is ignored; no JPEG, log, report JSON, raw input, TIFF or recovery media is committed.
- This completes only the tested §6 section/navigation/deep-link/optional-lifecycle row in pinned Chromium. It does **not** claim demographics figures, an employment-district catalogue, city resource membership, compare metrics, LQ, other §6 data-rich rows, Firefox/WebKit, DPR 2, 200% zoom, remote Actions or deployment results.
