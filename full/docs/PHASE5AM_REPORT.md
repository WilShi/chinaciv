# Phase 5AM — existing-data Almanac province catalogue and real map links

Status: **VERIFIED for the bounded local Chromium 149 catalogue/link scope below; the complete Almanac and broader data/browser/accessibility parity remain PARTIAL.**

## Accepted baseline and protection

- Accepted Phase 5AL recovery baseline: `19c1028ee41b629d39d5d104b5b588d221fed3e5`, parent `fafd9553f2e65a4b8c712537cac6bd19b505ee05`.
- The only initial working-tree change was the scheduler-protected root `docs/DATA_SOURCES_FULL.md`. It remains untouched and unstaged, with SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`.
- All 17 production JSON files match `phase5am-production-json-before.sha256` byte for byte after implementation and all tests. `web/data/states.json` SHA-256 remains `e0633f7e926242049c727e5f26c723f34e2c954980875a3ca7aaab75073a613f`.
- No statistics, source records, raw/cache/reviewed/reference inputs, map geometry, Release assets, compliance status or public deployment configuration changed. Taiwan remains `710000`; Nanjing remains `ne-1159151385` / `320100`; Ningbo remains `ne-1159149925` / `330200`; `100000_JD` remains boundary geometry.

## Real unmodified before evidence

The before probe used the unmodified baseline, real `python3 -m pipeline serve`, production JSON and Chromium `149.0.7827.55`. It did not monkey-patch the application or infer behavior from static source alone.

Command: `node out/progress/phase5am/phase5am-before-capture.mjs` from `full/` on the accepted baseline.

Result: **9/9 assertions PASS**. Evidence: `out/progress/phase5am/phase5am-before-report.json` and `phase5am-before.log`.

- Desktop `#page=states` contained the existing heading and two explanatory paragraphs, zero tables and zero province actions. All 34 production Chinese/English province names were absent as catalogue rows.
- The production input independently contained exactly 34 unique six-digit provincial adcodes, 31 covered mainland records and three null-only regions; `100000_JD` was not a state record.
- `#state=710000&page=states` retained the real Taiwan selection, existing null panel and visible `台湾省资料暂缺` explanation. Reload restored the exact URL, including the existing camera `at` value, without another history entry.
- Existing Almanac page navigation and Back preserved Taiwan, and external-focus Tab recovery worked. The 390×844 descriptive page had no document overflow or province operations. Console errors and failed required requests were both zero.

## Bounded implementation

- `web/js/ui/pediaCatalog.js` is a small pure model/renderer. It requires exactly 34 production records, unique six-digit adcodes, nonempty bilingual names, explicit mainland flags, original units/vintages and finite nonnegative-or-null values. Missing fields, duplicates, wrong units/vintages, malformed numbers, changed null scope and `100000_JD` fail explicitly.
- Rows retain the production order and exact adcode/name/value identities. `gdp` remains million CNY, 2024(r), revised secondary series; `nbs_yearbook_2024` remains million CNY, 2024, independent official NBS field; `population` remains people, 2020 census. The fields are never merged and no 2024/2020 per-capita value is calculated.
- Taiwan, Hong Kong and Macau each render three explicit `null / 未覆盖` cells, with no zero substitution or fabricated vintage. The existing Taiwan missing-data explanation remains visible.
- The summary is computed from the current 31 covered mainland rows at render time. Focused tests independently recompute every total and mutate inputs to prove that values are not hardcoded. Null-only regions never enter the denominator.
- The table has a caption, scoped headers, unit/vintage definitions, keyboard-focusable native links and a real Sources/method entry. Long names wrap; mobile rows become labelled cards with touch-sized actions rather than colliding columns.
- `web/js/ui/pedia.js` delegates only the States catalogue and source entry to the helper. Existing nine-page canonical/alias/invalid/duplicate routing, focus trap/restoration and Help layering remain intact.
- Each native row href sets the existing core `state=<adcode>` and removes `page` plus incompatible city/City-View/camera keys so the existing selector opens and frames the target. Compatible lens/layer/band/filter/extension keys survive. Almanac-only rendering and page navigation preserve the full existing city/camera/extension state. No second selected-state store exists.
- `web/css/style.css` contains only scoped catalogue/focus/mobile presentation changes. No production JSON or map code changed.

## Focused and real after acceptance

Commands from `full/`:

```bash
npm run test:unit:phase5am
CHINACIV_OUT=out npm run test:browser:phase5am
```

Results:

- Focused model/renderer tests: **8/8 PASS**, also included in complete JS **127/127 PASS**.
- Real Chromium acceptance: **40/40 assertions PASS**.
- Independent media audit: **4/4 PASS** in a separate Chromium `149.0.7827.55` process.
- The real local HTTP response for `states.json` is byte-identical to the production file; no production response override or application monkey-patch is used.
- Desktop checks cover all 34 rows exactly once, original order, exact identities/values, independent totals, all three null-only rows, headers/units/vintages, no `100000_JD`, no cell overlap, visible focus and the Sources link/history.
- Jiangsu `320000`, Taiwan `710000` and Guangdong `440000` each pass direct load and Reload with exact URL/history/selection and real panel values. Mouse opens Guangdong; keyboard Enter opens Jiangsu and Taiwan. Back exactly restores the original Taiwan Almanac URL/state/focus; Forward restores Guangdong. No duplicate history entry occurs.
- Complex Nanjing City View state preserves lens, city, camera, layers, view/section, advisor, band and filter across Almanac rendering. Protected Nanjing/Ningbo/Taiwan/South-China-Sea identities remain intact.
- A real 390×844 touch context renders all 34 rows without horizontal overflow, scrolls by actual touch input, keeps all 34 actions reachable and touch-sized, and opens Jiangsu by tap.
- Unexpected console/page errors and failed required requests are both zero.

Evidence: `out/progress/phase5am/phase5am-browser-report.json`, `phase5am-media-audit.json`, and `gates/phase5am-browser-command.log`.

## Gated quality-90 JPEG evidence

No JPEG was written during the before baseline or failed development assertions. The final four were written only after all 40 browser assertions passed. Each was captured twice identically at quality 90 with an asserted final URL/UI/visible-text/map state. The separate audit decoded each file, checked dimensions/bytes/SHA-256/nonblank/nonuniform pixels and distinctness, replayed its real HTTP/UI scenario, and required exact final UI/map hashes and byte-identical fresh JPEG output.

| File under `full/out/progress/phase5am/` | Dimensions | Bytes | SHA-256 | Actual final content |
|---|---:|---:|---|---|
| `phase5am-desktop-valued-catalogue.jpg` | 1440×900 | 135928 | `6ec81e3247b47bcdd5ff87f40f8ac3079951438cf1e3d3c15d0b8db6c832b950` | Jiangsu catalogue row with both exact GDP fields and 2020 population |
| `phase5am-desktop-null-taiwan.jpg` | 1440×900 | 150748 | `6332ca0cb9c864c64fcc9477d48e76535eeaa43be8f1e3d81073eb85e6f1c681` | Taiwan/Hong Kong/Macau explicit nulls, Taiwan missing-data note and 31-unit summary |
| `phase5am-mobile-390-catalogue.jpg` | 390×844 | 63633 | `5ee8f8f1f26f207664fa28b1005d5263a8327a895862bb48d43784622d076ccc` | Mobile catalogue introduction, labelled Beijing values and reachable province action |
| `phase5am-desktop-jiangsu-detail.jpg` | 1440×900 | 365785 | `8534d56e22d24411572256dc8b17e1165408e17d779591892bb16a3861a54eee` | Real Jiangsu province detail after keyboard activation, with selected map geometry |

The four JPEG hashes, decoded pixel fingerprints, UI hashes and scenarios are all distinct. These are untracked local evidence files, not Release assets.

## Complete gates and independent regressions

All Phase 5AM reports/logs/JPEGs are isolated below `out/progress/phase5am/`; regression scripts add their own `progress/phase5xx/` directory beneath the assigned Phase 5AM regression root.

| Check | Result |
|---|---|
| `npm run test:unit:phase5am` | **8/8 PASS** |
| `npm run test:js` | **127/127 PASS**, including the eight focused tests; existing MP4 component also PASS |
| `npm run check:js` | **200/200 files PASS** |
| `npm run test:http` | **115/115 HTTP 200 valid nonempty responses** |
| root `python3 -m pipeline check` | **PASS** |
| full `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| root `python3 -m unittest discover -s tests -v` | **15/15 PASS** |
| isolated `npm run test:browser:phase5aj` | **115/115 + 4/4 media PASS** |
| isolated `npm run test:browser:phase5af` | **107/107 + 4/4 media PASS** |
| isolated `npm run test:browser:phase5ab` | **53/53 + 4/4 media PASS** |
| isolated `npm run test:browser:phase5al` | **41/41 + 4/4 media PASS** |
| isolated `npm run test:browser:phase5ac` | **250/250 + 4/4 media PASS** |
| isolated Phase 5AK package + browser/download/extraction | **7/7 package; 53/53 browser; 4/4 media PASS** |
| Required regression total | **619/619 Chromium + 24/24 media PASS** |

An initial Phase 5AJ behavioral rerun passed all 115 assertions but encountered its legacy `wx` guard on pre-existing default-output JPEGs. The final run used an isolated Phase 5AM `CHINACIV_OUT` and passed the complete browser plus independent media gate without relying on that output collision.

Phase 5AM focused and browser commands are registered in `full/package.json`; the real browser command is registered in the existing `.github/workflows/ci.yml`. The workflow definition is updated, but no remote Actions result is claimed.

## Recovery: clean isolated browser output lifecycle

Scheduler post-commit acceptance exposed a test-output lifecycle defect, not a product interaction regression: with a previously nonexistent absolute `CHINACIV_OUT`, all **40/40** browser assertions passed but the first gated JPEG write failed with `ENOENT`. The acceptance script created `OUT` only in `finally`, after the JPEG writes. The scheduler evidence is `outputs/chinaciv/autonomous/phase5am-scheduler-postcommit.log`, exit code **1**.

The bounded recovery changes only `tests/phase5am_acceptance.mjs` and this report. The existing recursive `mkdir(OUT)` now runs during initialization, before any report or JPEG write; it was removed from the late `finally` position. All 40 behavior assertions, the four-image gate, Reload audit, production inputs, final semantics and media-audit logic are unchanged. The media audit already created its own output directory before its only report write and required no modification.

Two genuinely clean runs used distinct absolute roots that did not exist before each command, with no external creation of `$root/progress/phase5am`:

| Run | Absolute `CHINACIV_OUT` | Exit | Chromium | Independent media |
|---|---|---:|---:|---:|
| 1 | `/home/node/.openclaw/workspace/outputs/chinaciv/autonomous/phase5am-recovery-writer/clean-run-1` | **0** | **40/40 PASS** | **4/4 PASS** |
| 2 | `/home/node/.openclaw/workspace/outputs/chinaciv/autonomous/phase5am-recovery-writer/clean-run-2` | **0** | **40/40 PASS** | **4/4 PASS** |

Both runs produced the same four JPEG SHA-256 values recorded above, with all visible-text, final-state, final-frame and exact-JPEG checks passing. Logs, real exit-code files, browser/media reports, JPEGs and `clean-runs-verification.json` are retained under `outputs/chinaciv/autonomous/phase5am-recovery-writer/`.

Recovery verification also passes focused **8/8**, complete JS **127/127**, syntax **200/200**, HTTP **115/115**, root/full contracts and root MVP **15/15**. The six earlier regression suites remain scheduled for independent post-recovery-commit rerun; their original counts above are not presented as new recovery regressions. This recovery is one bounded local commit on top of `7db8783e1c1e36a42a42c9fbca7903b323fe11a3`; its commit identity is recorded in local git history. No additional visual-model approval, non-Chromium coverage, public deployment or nationwide completion is claimed.

## Scope and remaining limits

This phase implements only the existing-data Almanac province catalogue and real province links. It does not add statistics, sources, rankings, nationwide totals beyond the explicitly scoped 31-row sums, new Almanac data-rich pages, or nationwide data Completion.

Public map compliance, public deployment, reference parity, non-Chromium browsers, real screen readers, a complete device/browser matrix and a complete offline rebuild in this phase remain unverified. Phase 5AK packaging was rerun locally; no push, public deploy, new Release, visibility change, history rewrite, Firefox/WebKit download or external service retry occurred.
