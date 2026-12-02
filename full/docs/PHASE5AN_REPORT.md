# Phase 5AN — existing-data Almanac lens catalogue and real lens links

Status: **VERIFIED for the bounded local Chromium 149 catalogue/link scope below; the complete Almanac and broader data/browser/accessibility parity remain PARTIAL.**

## Accepted baseline and protection

- Accepted Phase 5AM recovery baseline: `b9e35c6dae484e682b8ca353d4d5da6a4151fe44`, parent `7db8783e1c1e36a42a42c9fbca7903b323fe11a3`.
- The only initial working-tree change was the scheduler-protected root `docs/DATA_SOURCES_FULL.md`. It remains untouched and unstaged, with SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`.
- All 17 production JSON files match `phase5an-production-json-before.sha256` byte for byte after implementation and tests. `web/data/lenses.json` SHA-256 remains `300033eeb2efc70eab83e50d965dc25f6a961c5416587bf0c3eadb70364aa0f0`.
- No statistics, lens values/domains/ramps, source records, raw/cache/reviewed/reference inputs, map geometry, Release assets, compliance status or public deployment configuration changed. Taiwan remains `710000`; Nanjing remains `ne-1159151385` / `320100`; Ningbo remains `ne-1159149925` / `330200`; `100000_JD` remains boundary geometry.

## Real unmodified before evidence

The before probe used the unmodified baseline, real `python3 -m pipeline serve`, byte-identical production JSON and Chromium `149.0.7827.55`. It did not monkey-patch the application or infer behavior from static source alone.

Command: `node out/progress/phase5an/before_audit.mjs` from `full/` on the accepted baseline.

Result: **15/15 assertions PASS**. Evidence: `out/progress/phase5an/phase5an-before-report.json` and `phase5an-before.log`.

- Desktop `#page=lenses` contained 20 production name/description pairs but zero group sections, zero buttons/links and zero lens actions. The production input independently contained exactly 20 unique lenses and 10 groups.
- Existing `lens=gdp`, `lens=population` and categorical `lens=relief` deep links retained their real lens, applicable band, legend and background map while the Almanac remained explanatory only.
- Existing Almanac navigation pushed one entry; Back restored the original lenses page/focus and Forward restored Sources without duplication.
- The 390×844 page scrolled without document overflow but had no mobile lens operation. Console errors and failed required requests were both zero.

## Bounded implementation

- `web/js/ui/pediaLensCatalog.js` is a pure validated model/renderer. It requires exactly 20 lenses and 10 production groups, unique IDs, known group/source references, nonempty metadata, legal scale/format/scope/higher-is values, finite ordered domains, valid ramps/values and source vintage. Relief's categorical domain, IDs and ramp are checked; malformed, missing, duplicate and tampered inputs fail explicitly.
- The catalogue follows production group order and original within-group order. Every lens appears exactly once with its real description, note, unit, source/vintage, scale, domain, format, scope and higher-is semantics. Domain is explicitly labelled as a colour-scale interval, not a statistical summary.
- Relief alone exposes the four ordered categories `flat/hills/mountains/alpine`. Null and zero counts are derived from the current values arrays for verification; visible copy keeps real zero distinct from `null / 未覆盖`. No ranking, national total or uncovered-area value is invented.
- `web/js/ui/pedia.js` delegates only the lenses catalogue to the helper. Existing nine-page canonical/alias/invalid/duplicate routing, focus trap/restoration, Sources entry and Help layering remain intact.
- Each native action href sets the existing core `lens=<id>`, removes `page` and the old `band`, and preserves compatible state/city/camera/layers/advisor/extension keys. Ordinary mouse/keyboard activation closes the Almanac without its own URL write, then the existing core hash/lens/dock path applies the lens. No second selected-lens state exists.
- `web/css/style.css` contains scoped catalogue, visible-focus, wrapping and mobile touch-target presentation only. No production JSON or map code changed.

## Focused and real after acceptance

Commands from `full/`:

```bash
npm run test:unit:phase5an
CHINACIV_OUT=out npm run test:browser:phase5an
```

Results:

- Focused model/renderer tests: **8/8 PASS**, also included in complete JS **135/135 PASS**.
- Real Chromium acceptance: **50/50 assertions PASS**.
- Independent media audit: **4/4 PASS** in a separate Chromium `149.0.7827.55` process.
- The real local HTTP response for `lenses.json` is byte-identical to the production file; no production response override or application monkey-patch is used.
- Desktop checks cover all 20 unique lenses exactly once, all 10 real group headings/counts, metadata/domain/vintage semantics, relief categories, null-versus-zero counts, visible keyboard focus, external-focus Tab recovery and Sources history.
- GDP, population, relief and earthquakes pass direct load and Reload with exact URL/lens/band/legend and real rendered maps. Their four map-frame hashes are distinct. Numeric ticks reconcile to the existing formatter; relief restores the requested mountain category band.
- Real earthquake tooltips distinguish an owned zero-event cell from null water using the production formatter. Mouse GDP and keyboard population activation close the Almanac, reset incompatible bands, change actual map pixels and push exactly one history entry.
- Back restores the original Almanac URL, population/GDP lens and band, Taiwan or Nanjing selection, camera, focus and map pixels; Forward restores GDP without a duplicate entry or different map.
- The Almanac and existing picker paths produce identical final relief lens/band/legend/main-map/minimap/core/extension semantics. Compatible Taiwan state, camera, roads/rail, Energy advisor and Nanjing `ne-1159151385` / `320100` state survive; old bands do not leak to the new lens.
- A real 390×844 touch context renders all 20 entries without horizontal overflow, scrolls by actual touch input, keeps every action reachable and at least 44 px high, and applies earthquakes by tap.
- Unexpected console/page errors and failed required requests are both zero.

Evidence: `out/progress/phase5an/phase5an-browser-report.json`, `phase5an-media-audit.json`, and `gates/phase5an-browser-command.log`.

## Gated quality-90 JPEG evidence

No JPEG was written during the before baseline or failed development assertions. The final four were written only after all 50 browser assertions passed. Each was captured twice identically at quality 90 with an asserted final URL/UI/visible-text/main-map/minimap state. The separate audit decoded each file, checked dimensions/bytes/SHA-256/nonblank/nonuniform pixels and distinctness, replayed its real HTTP/UI scenario, and required exact final main-map, minimap and UI hashes plus visible content. Fresh cross-process JPEG byte equality is recorded but is not a substitute for, or requirement beyond, that exact state/frame evidence.

| File under `full/out/progress/phase5an/` | Dimensions | Bytes | SHA-256 | Actual final content |
|---|---:|---:|---|---|
| `phase5an-desktop-grouped-catalogue.jpg` | 1440×900 | 182071 | `d18c500ab7eb788103b6929894474a8e866348cd4fdc2d460b73d547516e06d7` | Grouped economy catalogue, real GDP metadata and apply action |
| `phase5an-desktop-category-methodology.jpg` | 1440×900 | 207367 | `5413aaedf133e029002ddf4b146a3fed5cb5fc7de1b9fabde98e0e8fa4785fd0` | Relief category/domain/source methodology and four real classes |
| `phase5an-mobile-390-catalogue.jpg` | 390×844 | 89833 | `03966946ed8b208c0a6a754653cfc4cb3685a56706dca9241b3ff2b913b8eeb9` | Mobile grouped catalogue with reachable touch action |
| `phase5an-desktop-applied-gdp-map.jpg` | 1440×900 | 345281 | `45ff975d64360f5fe022e0ce0e6ef956157d713449bd94403bef2c3ee8ce13bd` | Real GDP map and source/unit legend after Almanac activation |

The four JPEG hashes, decoded pixel fingerprints, UI hashes and scenarios are all distinct. These are untracked local evidence files, not Release assets.

## Complete gates and independent regressions

All Phase 5AN reports/logs/JPEGs are isolated below `out/progress/phase5an/`; regression scripts use their own nested `progress/phase5xx/` directory beneath the assigned Phase 5AN regression root.

| Check | Result |
|---|---|
| `npm run test:unit:phase5an` | **8/8 PASS** |
| `npm run test:js` | **135/135 PASS**, including the eight focused tests; existing MP4 component also PASS |
| `npm run check:js` | **204/204 files PASS** |
| `npm run test:http` | **116/116 HTTP 200 valid nonempty responses** |
| root `python3 -m pipeline check` | **PASS** |
| full `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| root `python3 -m unittest discover -s tests -v` | **15/15 PASS** |
| isolated Phase 5Y lens registry/picker | **68/68 + 4/4 media PASS** |
| isolated Phase 5X band | **80/80 + 4/4 media PASS** |
| isolated Phase 5AM states catalogue | **40/40 + 4/4 media PASS** |
| isolated Phase 5AJ nine pages/history/focus | **115/115 + 4/4 media PASS** |
| isolated Phase 5AF core/extension hash | **107/107 + 4/4 media PASS** |
| isolated Phase 5AC shared full journey | **250/250 + 4/4 media PASS** |
| isolated Phase 5AK package/download/extraction | **7/7 package; 53/53 browser; 4/4 media; downloaded-source 135/135 JS PASS** |
| Required regression total | **713/713 Chromium + 28/28 media PASS** |

Phase 5AN focused and browser commands are registered in `full/package.json`; the real browser command is registered in the existing `.github/workflows/ci.yml`. The workflow definition is updated, but no remote Actions result is claimed.

## Scope and remaining limits

This phase implements only the existing-data Almanac lens catalogue and real lens links. It does not add statistics, sources, rankings, national totals, new Almanac data-rich pages or nationwide data Completion.

Public map compliance, public deployment, reference parity, non-Chromium browsers, real screen readers, a complete device/browser matrix and a complete offline rebuild in this phase remain unverified. Phase 5AK packaging was rerun locally; no push, public deploy, new Release, visibility change, history rewrite, Firefox/WebKit download or external service retry occurred.
