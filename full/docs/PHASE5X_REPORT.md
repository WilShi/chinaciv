# Phase 5X — lens histogram bands, category isolation and boundary parity

## Scope and result

Phase 5X audited the existing lens-band implementation against `docs/PARITY_CHECKLIST.md` §5.1 and the read-only USACIV reference. It preserved the working 40-bin histogram, linear/log scales, quantised/open-ended bands, reverse drag, keyboard steps, touch persistence, categorical swatches, dim mask, bright adjacency edges, static-cache identity and minimap rebuilds. Only reproduced defects were changed.

Final local result: **11/11 new unit tests, 80/80 new Chromium assertions and 4/4 independent JPEG audits pass** in Chromium **149.0.7827.55**, with **0 console errors and 0 failed required requests**. The existing Phase 5W regression also passes **74/74 Chromium assertions and 4/4 media audits** in a separate output directory. No production JSON, source cache, WorldCover data or protected root source document changed.

## Audit matrix

| Area | Audit finding | Evidence / action |
|---|---|---|
| 40 bins, linear/log inverse, quantisation, reverse and minimum-width bands, open ends | Already correct; no feature rewrite | Pure fixtures in `tests/phase5x_lens_band.test.mjs`; real GDP hover/drag/open-end assertions |
| Null and `owner < 0` histogram exclusion | Already correct | Shared production `buildLensHistogram` fixture tests |
| Four relief classes, Chinese names, swatch order, map colours | Already correct for production records | All four real swatches isolated and cleared in Chromium; counts `1789/1709/720/1619` |
| Dim mask, in-band/out-of-band bright edges | Already correct | Unit adjacency fixture plus final-canvas RGB evidence at cells 10322/10199 |
| Static-cache band key and identical-band suppression | Already present; identical API updates now return early | Unit key tests and measured static-render count in Chromium |
| Minimap current colours and clear restoration | Already correct | Main/minimap SHA-256 changes and exact restoration for numeric, categorical, Advisor and touch states |
| NaN in `applyLens` | **Real defect:** `rampColor` threw `TypeError: Cannot read properties of undefined (reading '0')` | `lensValuePosition` rejects invalid/non-finite values before colour lookup; regression fixtures prove no throw and dimming |
| ±Infinity and invalid category values | **Real defect:** `-Infinity` entered low-open bands; negative/fractional categories could be selected | Non-finite values are excluded; categorical values must be integer indices in the declared category array |
| Numeric Escape and clear ARIA | **Real defect:** stale `aria-valuenow` survived; no `aria-valuetext` described the actual band | Clear now removes both attributes; selected text includes the real range/open end and selected count |
| Window blur and pointer cancellation | **Real defect:** the band survived both paths | One dock-scoped cancel handler clears the drag/band without accumulating listeners across legend renders |
| Selected-count announcements | **Real defect:** numeric and categorical hints omitted the selected count | Actual in-band owned-cell count added to numeric ARIA/hint and categorical hint |
| Advisor weighted/unweighted histograms | **Unchanged, outside this phase** | No Advisor histogram implementation was modified or claimed as newly verified |

The pre-fix observations are retained in `full/out/progress/phase5x/baseline-observations.json`. They include the NaN exception, non-finite open-band inclusion, stale Escape state, surviving window-blur/pointercancel bands, and the missing category count.

## Implementation boundaries

- `web/js/ui/lenses.js` exposes small pure helpers used by the production legend for histogram/category counts, band membership counts, category midpoints, normalisation and keyboard steps. It synchronises ARIA and handles blur/cancel.
- `web/js/world.js` validates values once for histograms, counts and map application, rejects malformed categorical indices, and supplies the lens/band portion of the static-cache key.
- `web/js/main.js` uses that key and avoids redundant identical-band redraw/rebuild work.
- `web/js/render/map.js` exports the existing `drawBandEdge` for direct adjacency fixtures; its rendering algorithm is unchanged.
- `tests/phase5x_acceptance.mjs` uses production JSON and the real app. Touch input uses Chromium `Input.dispatchTouchEvent`, including `touchStart`, `touchMove`, `touchEnd` and `touchCancel`, not renamed mouse events.
- `tests/phase5x_media_audit.mjs` independently decodes saved JPEGs and verifies dimensions, nonuniformity, distinct captures, final-frame/JPEG hashes and before/selected/cleared pixel evidence.
- `package.json` and `.github/workflows/ci.yml` register the new unit and Chromium/JPEG commands.

## Real browser and final-pixel coverage

- Real GDP quick-lens selection, nonblank histogram, hover, reverse drag, low/high open ends, finite domain-outlier inclusion, mouseleave, all four arrow keys, Escape, element blur, window blur and pointer cancellation.
- Real relief picker selection and each Chinese category in turn: count, name, `aria-pressed`, midpoint endpoints, second-click clearing and actual map selection.
- Selected, out-of-band and null map tooltips preserve their actual class/no-data semantics.
- A real Economy Advisor dock repeats numeric and categorical operations without blocking the histogram or leaving stale map/minimap frames.
- A 390×844 touch context proves reverse-drag persistence, tap clearing and touch-cancel clearing, plus exact pixel restoration.
- Main-canvas evidence includes an actual in-band/out-of-band neighbour edge: cell **10322** (GDP 2,264,570, `dim=0`) against cell **10199** (GDP 3,204,670, `dim=1`), selected RGB **[192,154,70]**, pre-band RGB **[171,128,43]**, Euclidean change **42.9651**. This is a final-pixel assertion, not a drawing-call check.
- JPEGs are captured at quality 90 only after every assertion passes. Stable-frame checks require identical consecutive JPEG hashes and identical pre/post canvas state.

## Commands and final counts

Run from `full/` unless noted:

```bash
node --test tests/phase5x_lens_band.test.mjs
npm run test:js
npm run check:js
python3 tests/http_smoke.py
python3 -m pipeline check
(cd .. && python3 -m unittest discover -s tests -v)
npm run test:browser:phase5x
CHINACIV_OUT="$PWD/out/progress/phase5x/phase5w-regression" npm run test:browser
```

| Check | Final result |
|---|---:|
| New Phase 5X unit tests | **11/11 PASS** |
| Complete registered JS unit/component suite | **25/25 PASS**, MP4 component exit 0 |
| All JS/MJS syntax | **145/145 PASS** |
| Static HTTP | **105/105 PASS** |
| Production contracts | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| Root MVP | **15/15 PASS** |
| Phase 5X Chromium | **80/80 PASS** |
| Phase 5X independent JPEG audit | **4/4 PASS** |
| Isolated Phase 5W Chromium regression | **74/74 PASS** |
| Isolated Phase 5W media audit | **4/4 PASS** |

Logs, exit-code files and machine-readable reports are under `full/out/progress/phase5x/`; Phase 5W uses `full/out/progress/phase5x/phase5w-regression/progress/`, so prior Phase 5W evidence was not overwritten. No full WorldCover build, download, deployment or push was run.

## JPEG and report hashes

| File under `full/out/progress/phase5x/` | SHA-256 |
|---|---|
| `phase5x-desktop-numeric.jpg` | `bb9a732a7a8115d0d5dac32fad671e1f938d7c08c5d7bcf801fd1ed8be04260f` |
| `phase5x-desktop-categorical.jpg` | `00b1fbaa440a76c242a0d57ea2d2eeb7a1cd323327fb37a0ba0c4bd6ffc0ba1d` |
| `phase5x-mobile-touch.jpg` | `5851f96263ce4cf77caf31872cfa47d5690237dc4881a4c3dce206eb86a60896` |
| `phase5x-advisor-band.jpg` | `89b9c379766cde9fda0ca66fce22cc9eec80ecaee6269deae2c5c9d4a0fbf201` |
| `phase5x-browser-report.json` | `67ab425b22aef093cb44c9128e8934cbd0f9b0087daf121ee73a95c2af9b621a` |
| `phase5x-media-audit.json` | `131867a9cfdd9c8493ec6673aac6764b52bcc4c5ea7093453f41a4009e6f7649` |

All four JPEGs have distinct hashes. Desktop images decode at 1440×900 and the touch image at 390×844; all exceed the independent nonblank, colour-diversity, variance and range gates.

## Protected inputs and production JSON

- `docs/DATA_SOURCES_FULL.md` remains unstaged and unchanged at SHA-256 **`c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`**.
- All 17 `full/web/data/*.json` files match `phase5x-production-json-before.sha256` byte for byte after every test run.
- `data/raw/`, `full/data/`, `reference/usaciv-full/` and both WorldCover cache tiers were not modified.
- Taiwan `710000`, Nanjing/Ningbo IDs, South China Sea geometry, the 21-province land-cover scope, batch/JSON semantics and all historical acceptance inventories remain intact.
- `full/out/` is ignored and no JPEG, log, report JSON, raw input, TIFF or recovery media is included in the source commit.

## Remaining parity limits

This completes the automated and pinned-Chromium scope of the §5.1 histogram/swatches/band-outline item only. It does not check other lens-registry or Advisor parity boxes. Weighted/unweighted Advisor histograms were not changed; Firefox/WebKit, 844×390, DPR 2, 200% zoom and the wider accessibility matrix were not rerun in this bounded phase. Local Chromium results do not claim a remote Actions run or public deployment.
