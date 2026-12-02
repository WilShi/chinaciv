# Phase 5Y — existing lens registry, formatting, picker/recents and vintage parity

## Scope and result

Phase 5Y started at baseline `b01b17a1b2a5c8cae4b48f30508556f3c664b625` and audited `docs/PARITY_CHECKLIST.md` §5.1 against the read-only USACIV reference and the current China implementation. The bounded scope is the **existing 20 real lenses**, their 10 picker groups, formatting, Terrain + three recents, localStorage, L/Shift-L, URL restoration, source/metric vintages, real tooltips and map/minimap application. No production lens or measure was added.

Final local result: **11/11 new unit tests, 68/68 Chromium assertions and 4/4 independent JPEG audits pass** in Chromium **149.0.7827.55**, with **0 console errors and 0 failed required requests**. The complete registered JavaScript suite passes **36/36** plus the MP4 component; all **148/148** JS/MJS syntax checks, **105/105** HTTP requests, **16** production contract checks and **15/15** root MVP tests pass. The isolated Phase 5X regression passes **80/80 Chromium assertions and 4/4 media audits**.

## Audit matrix

| Area | Finding | Evidence / action |
|---|---|---|
| Registry references and array contracts | Already correct for all 20 lenses and 10 groups | `phase5y_lens_registry.test.mjs` reads unchanged production `lenses.json`, `world.json` and `sources.json`; unique IDs/groups/sources, icon-or-declared-emoji resolution, 14,640 values, finite/null values, domains, ramps, scales, categories, `higher_is` and scopes all pass |
| `l-health` icon | Already has a deliberate emoji fallback, not a broken data reference | `glyph()` behavior retained; the test accepts a resolved SVG or declared nonempty emoji rather than inventing an icon |
| Category formatting | **Real defect:** `Math.round` displayed fractional/out-of-range values as valid classes (`0.5 → one`, `-0.5 → zero`) | Formatting now accepts only integer in-range indices and otherwise returns `null / 未覆盖`, matching Phase 5X map no-data semantics |
| Small nonzero values | **Real defect:** `usd`, `pct`, `float`, `minutes`, `years` and `million_cny` could display signed/unsigned zero | `preserveSmall` retains significant digits only when ordinary formatting would collapse a nonzero value; `int` was already correct |
| Other format boundaries | Existing null/NaN/±Infinity distinction, integer compaction, units and zero behavior retained | Fixtures cover all eight supported formats, negative values, zero and unit boundaries |
| Linear/log inverse and open ticks | Already correct | Every production lens round-trips five ramp positions through `lensScale`/`lensValueAt`; real GDP, percentage, float and water-depth DOM ticks equal production formatting |
| Stored recents | **Real defect:** duplicate IDs survived; existing recents were not promoted; quick row and L/Shift-L did not consistently record use | Pure parsing/normalisation/promotion helpers dedupe, remove unknown IDs, bound to three and fill deterministically. All selection paths now share MRU behavior |
| Storage failures | Existing exception fallback was correct but lacked browser proof | Malformed JSON, non-array, empty, duplicates, unknown/over-limit values, reload and throwing `getItem`/`setItem` are covered; denied storage retains in-memory selection |
| Picker keyboard and grouping | Existing grouped DOM and one-step arrow navigation were correct | Chromium covers all 21 tiles/11 sections, Arrow keys, active state, repeat open/close, Escape and outside pointer |
| Picker state/focus | **Real defects:** More lacked synchronized `aria-pressed`; outside pointer restoration could be overwritten by native focus | More now exposes pressed state, outside pointer prevents the focus takeover, and repeated `openPicker()` is idempotent |
| Source versus metric vintage | Already correct; no source text rewritten | Visible checks distinguish GDP 2024(r), population 2020, NBS yearbook 2025 versus field reference 2024, and Natural Earth mixed vintages |
| Tooltip and scoped nulls | Existing real-value path was correct after strict category formatting fix | Exact production reconciliation for log GDP, linear pct, float, negative water depth and relief; water/land nulls remain null rather than zero |
| Main map/minimap/legend | Existing current-colour path was correct | Terrain→GDP→linear pct changes both pixel buffers; terrain restoration is byte-identical and legend/canvas names agree |
| Phase 5X bands | Preserved, not reimplemented | Numeric hover/clear pixels and categorical isolation/clear pass in Phase 5Y; the full original 80-assertion suite also passes separately |
| Additional public measures | **Not completed and not claimed** | Lens-by-lens `NEW PUBLIC DATA` rows, nationwide county socioeconomic data and national land-cover gaps remain open |

Baseline observations are retained in `full/out/progress/phase5y/baseline-format-observations.json`, `baseline-browser-observations.json` and the pre-fix unit logs. Two initial test expectations were corrected as stale/over-strict rather than treated as app defects: `l-health` has a supported emoji fallback, and population's description explicitly **forbids** mixing 2024 GDP into a per-capita value. Relief has no owned null cells, so its real no-data browser check uses a water cell instead of manufacturing a land gap.

## Implementation and registration

- `web/js/ui/lenses.js` contains the strict/small-nonzero formatting fix, pure recents helpers, `lensSourceDetails`, synchronized picker ARIA/focus and the shared `remember` path. Existing public formatting and dock APIs remain compatible.
- `web/js/main.js` remembers lenses selected by both L and Shift-L; existing URL and extension calls use the same dock method.
- `tests/phase5y_lens_registry.test.mjs` is registered in `npm run test:js` and therefore the Node CI job. `check:js` automatically covers all new MJS files.
- `tests/phase5y_acceptance.mjs` uses the real static HTTP app and production JSON. It writes JPEGs only after all assertions, decode checks and request/error checks pass.
- `tests/phase5y_media_audit.mjs` independently reopens and decodes the four files, checks dimensions/nonuniformity/hashes/distinct decoded pixels, and validates the semantic UI state of each capture. Picker captures use stable picker UI state, not a fabricated map-frame hash.
- `package.json` adds `npm run test:browser:phase5y`; `.github/workflows/ci.yml` adds the real Chromium + media-audit step.

## Real browser evidence

- Quick row and grouped picker select lenses from economy, people, prosperity, physical, work and other groups; active/ARIA states, keyboard order, focus restoration and bounded recents are exercised through real controls.
- Cross-reload restoration preserves `health_technicians_2024` and `[health_technicians_2024, relief, disposable_income_2024]` without duplicates. Known URL lenses are remembered; unknown IDs restore terrain without changing recents.
- Shift-L wraps terrain→`earthquakes`, L wraps `earthquakes`→terrain, forward/reverse steps work, and search input absorbs L/Shift-L/arrows without changing the lens.
- Real tooltip anchors include GDP cell 944 = `2,633,700` million CNY → `2.6M 百万 CNY`; employment share cell 944 = `0.49165275459098495` → `49%`; health cell 944 = `10.46` → `10 人/千人`; water-depth cell 3170 = `-52` → `-52 米（海平面以下）`; relief cell 944 = `1` → `丘陵`. Null cells are separately checked for each scope.
- Final pixel SHA-256 values prove terrain/GDP/percentage differences and exact terrain restoration. Phase 5X numeric selection also changes and exactly restores both buffers.
- The 390×844 picker has all 11 sections, no horizontal overflow, reachable close/selection controls and an in-viewport source-bearing legend.

## Commands and measured results

Run from `full/` unless noted:

```bash
node --test tests/phase5y_lens_registry.test.mjs
npm run test:js
npm run check:js
npm run test:http
python3 -m pipeline check
(cd .. && python3 -m unittest discover -s tests -v)
npm run test:browser:phase5y
CHINACIV_OUT="$PWD/out/progress/phase5y/phase5x-regression" npm run test:browser:phase5x
```

| Check | Final result |
|---|---:|
| New Phase 5Y unit tests | **11/11 PASS** |
| Complete registered JS unit/component suite | **36/36 PASS**, MP4 component exit 0 |
| All JS/MJS syntax | **148/148 PASS** |
| Static HTTP | **105/105 PASS** |
| Production contracts | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| Root MVP | **15/15 PASS** |
| Phase 5Y Chromium | **68/68 PASS** |
| Phase 5Y independent JPEG audit | **4/4 PASS** |
| Isolated Phase 5X Chromium regression | **80/80 PASS** |
| Isolated Phase 5X media audit | **4/4 PASS** |

Logs, exit codes, reports and JPEGs are under `full/out/progress/phase5y/`. Phase 5X uses `phase5y/phase5x-regression/progress/phase5x/`; prior Phase 5X evidence was not overwritten. No WorldCover build, download, deployment or push was run.

## JPEG and report hashes

All JPEGs are quality 90, captured only after complete success, with identical consecutive screenshots and stable pre/post state. Desktop images decode at 1440×900; mobile is 390×844.

| File under `full/out/progress/phase5y/` | SHA-256 |
|---|---|
| `phase5y-desktop-picker.jpg` | `9a3e060320a66613f300b376309025a72d98b049e6adbd1c0a152c9bb7e12256` |
| `phase5y-desktop-gdp-tooltip.jpg` | `e821d4b8bbced7dacd286c62cdf0ce2f44f17e5b6cd2709e2f2bae7aec364909` |
| `phase5y-desktop-nbs-float.jpg` | `cb89f0b0ae7df696a73c14a39bfc82f1b78ec741f2ffe199d95d7fa5bc26e25f` |
| `phase5y-mobile-picker.jpg` | `f042e28e9b5a20ca31e37dc5a246d8bf67b6da3b27192d0d8ecfd96e1d38e573` |
| `phase5y-browser-report.json` | `772eb20d03cc2ad41cc3560f21d13375f6de1e6bab04e5ed6c5d8f06cdb88ac0` |
| `phase5y-media-audit.json` | `85859478fd9cfbe60d173525953c9c4f51515a9524a2400fa305d30033b170b0` |

## Protected inputs and remaining limits

- `docs/DATA_SOURCES_FULL.md` remains modified, unstaged and unchanged by this phase at SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`.
- All 17 production `full/web/data/*.json` files match the scheduler's frozen hashes byte for byte. `data/raw/`, `full/data/`, `reference/usaciv-full/` and WorldCover caches were not modified.
- Taiwan `710000`, Nanjing/Ningbo IDs, South China Sea geometry, the 21-provincial-unit land-cover scope, batch/JSON semantics and historical acceptance inventories remain intact.
- `full/out/` is ignored; no JPEG, log, report JSON, raw input, TIFF or recovery media is committed.
- This completes §5.1 only for the current 20-lens registry and tested pinned-Chromium scope. Additional measures still need real public data. Firefox/WebKit, 844×390, DPR 2, 200% zoom and the wider accessibility matrix were not rerun; no remote Actions result or deployment is claimed.
