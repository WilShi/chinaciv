# Phase 5AG — bounded mobile, keyboard and reduced-motion audit

Baseline: `9a840475276308b9c79e868f39ae02522fd94c97`. Scope is limited to the existing national map/quick panel, Energy Advisor, Nanjing City View/Landcover, and the existing Map menu/lens picker/Help/Share interactions in pinned Chromium, real 390×844 touch, 844×390 rotation, desktop keyboard and `prefers-reduced-motion`. No production JSON, statistics, game system, public URL, social card, raw/cache/reference input or Release asset was added or changed. No push or deployment occurred.

## Baseline audit and real defects

Before production edits, real Chromium **149.0.7827.55** and production JSON produced **24/35 PASS** in `full/out/progress/phase5ag/baseline/baseline-browser-report.json` and `baseline-probe.log`. CDP accessibility trees were checked together with DOM/ARIA state, real keyboard/touch actions and canvas pixels.

Reproduced production defects:

- `reduce` still animated real search/selection camera flights; switching from ordinary motion to `reduce` during a flight did not settle it.
- City View's seven keyboard-enabled sections had no `tablist`/`tab` roles, `aria-selected` or roving tabindex in either DOM or the CDP tree.
- Energy chart buttons overrode their native role with `listitem`; CDP exposed focusable list items rather than buttons. Advisor Escape removed the focused dock without restoring the invoking button.
- Map-menu activation rebuilt the focused checkbox and dropped focus to `<body>`.
- Opening Energy with a quick panel present left both panels competing for space. At 844×390 the usable map width was about **110 px**. Critical coarse-pointer close/tab/chart controls were below the bounded 40/44 px targets used in this phase.
- Quick-city search and direct mode exits lacked consistent keyboard focus entry/restoration.

Already-correct behavior was not rewritten: City View Arrow/Home/End navigation, Landcover's real text table, native Energy range keys, Advisor tab keys, lens picker/Share/Help focus handling, reachable sheet caveats, nonoverflowing quick/City View sheets and finite overlay rendering. The baseline Landcover probe's unformatted `35721` string expectation was a test-sync issue (`35,721` is the real visible text), not a production defect. The later direct-link check likewise confirmed the protected Phase 5Z contract: first Escape returns to the quick panel, second Escape clears selection and focuses the map.

## Bounded implementation

- `web/js/camera.js` and `web/js/main.js`: reduced motion completes an existing flight or anchored zoom on the next render step, including a runtime media-preference switch. The flight destination remains available synchronously for the Phase 5AF URL/reload contract, but no intermediate flight is drawn under `reduce`.
- `web/js/ext/cityView/navigation.js`: proper tab roles, selected states, associations and roving tabindex. The existing active section is realigned on resize so the taller coarse-pointer nav cannot hide its target heading after rotation.
- `web/js/ext/advisors/core/charts.js`: interactive chart controls retain native button roles and expose synchronized `aria-pressed` state; visual values and existing keyboard/click behavior remain intact.
- `web/js/ext/advisors/index.js`: keyboard entry focuses the Advisor control, exit restores the invoking control, and an existing quick panel is temporarily hidden—not cleared—while an Advisor is open. Its exact DOM, selection and URL identity are restored on exit when still current.
- `web/js/app/api.js`: Map-menu rerenders preserve the focused toggle.
- `web/js/main.js` and `web/js/ext/cityView/index.js`: search opens the quick-city region for keyboard users; quick-panel and direct City View exits restore map focus, while the established quick-panel return path still restores Open-button focus.
- `web/css/{style,advisors,cityview}.css`: reduced-motion transitions are suppressed and bounded coarse-pointer targets are enlarged for the affected close/tab/chart/menu controls. Existing scrolling containers remain scrollable; no requirement was invented for every section to fit on one screen.
- `tests/phase5ag_motion.test.mjs`: four focused Camera state tests.
- `tests/phase5ag_acceptance.mjs`: 92 real-Chromium assertions using production JSON, CDP accessibility trees plus DOM/ARIA, actual keyboard/touch, camera and main-canvas pixels.
- `tests/phase5ag_media_audit.mjs`: independent decode/hash/dimension/nonuniformity/final-state/distinctness audit of four quality-90 JPEGs.
- `package.json` and root CI register the unit and real-browser/media commands without removing any existing check.

During required regression review, the first enlarged-tab run exposed a Phase 5AA rotation failure: the sticky target heading was hidden after nav height changed. The shared navigation controller now reapplies its active target on resize. Phase 5AA and the complete Phase 5AG acceptance/media suites were rerun after that production change; the four final Phase 5AG JPEG hashes were unchanged.

## Verification on the final code

All evidence is isolated under `full/out/progress/phase5ag/`; logs, reports and JPEGs are untracked. The original baseline was not rerun during recovery.

| Check | Final result |
| --- | ---: |
| Focused Camera tests / complete JS suite | **4/4; 99/99 PASS**, MP4 component also passes |
| Phase 5AG real Chromium | **92/92 PASS** |
| Phase 5AG independent media audit | **4/4 PASS** |
| All JS/MJS syntax | **178/178 PASS** |
| Static HTTP | **111/111 PASS** |
| Root pipeline / full production contracts | **PASS; 16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| Root MVP unittest | **15/15 PASS** |
| Phase 5Z | **62/62 Chromium + 4/4 media** |
| Phase 5AA | **55/55 Chromium + 4/4 media** |
| Phase 5AD | **66/66 Chromium + 7/7 media** |
| Phase 5AE | **98/98 Chromium + 4/4 media** |
| Phase 5AF | **107/107 Chromium + 4/4 media** |
| Phase 5AB (quick-city search focus path) | **53/53 Chromium + 4/4 media** |
| Shared Phase 5AC | **250/250 Chromium + 4/4 media** |
| Required regressions subtotal | **691/691 Chromium + 31/31 media** |
| Phase 5AG plus required regressions | **783/783 Chromium + 35/35 media** |

Every final browser context has zero unexpected console/page errors, zero required request failures and zero unhandled rejections. Phase 5AA's labelled optional-data fault fixtures remain separate from unexpected failures. Phase 5AB was also rerun because quick-city search focus changed; its **53/53 + 4/4** result confirms that ranking, entity selection and the existing quick-panel contract remain intact.

## Four gated quality-90 JPEGs

The four images were written only after all 92 browser assertions passed. An independent Chromium process decoded them and verified dimensions, nonblank/nonuniform pixels, SHA-256, final UI/main-canvas correspondence, expected content and four-way distinctness.

| File under `full/out/progress/phase5ag/` | Dimensions | SHA-256 |
| --- | --- | --- |
| `phase5ag-desktop-keyboard-energy.jpg` | 1440×900 | `4c272405f47f7e2414ec732f4118e7f26bc653b6c73517587a3fe2e00efc7114` |
| `phase5ag-mobile-city-landcover.jpg` | 390×844 | `2c332aa1465e67ea37e32ded3f047870877518d371a74ea8815fd4a58bd436c4` |
| `phase5ag-landscape-energy.jpg` | 844×390 | `9cd786ad3eb972f16f3864a7e87546f35f9fa8e3294ab75505ec4bbcfa06de82` |
| `phase5ag-reduced-motion-selection.jpg` | 1440×900 | `c79661d7ffade937caf41e5cd2df0278b7f39c49b50da0b4c7705924846b5d57` |

## Protected inputs and remaining limits

- `docs/DATA_SOURCES_FULL.md` retains its pre-existing unstaged modification and SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`; it is not part of this phase's commit.
- All 17 production `full/web/data/*.json` files match the frozen pre-phase hashes byte for byte. Raw/cache/reference data, production geometry, Taiwan `710000`, Nanjing `ne-1159151385`/`320100`, Ningbo `ne-1159149925`/`330200`, the South China Sea and null/zero semantics are unchanged.
- This is **not** full mobile/accessibility signoff. The §9 row remains **PARTIAL**. Non-Chromium browsers, real screen readers, a complete axe matrix, comprehensive DPR2, 200% browser zoom, complete Almanac and every Advisor/City View data section are not claimed.
- Nationwide WorldCover, public-map compliance, paid/unclear-rights data, reference comparison, social cards and deployment remain independent open work. The coarse-target fix is bounded to the audited controls, not a claim that every possible target or viewport has full parity.
