# Phase 5AB — Search ranking, asynchronous selection and entity navigation

## Scope and result

Phase 5AB started at `06cc0924e43e258d147d9ba26d682d7d18faa798` and audited `docs/PARITY_CHECKLIST.md` §9, **Search and entity navigation**, against the current implementation and production behavior. No new upstream-reference comparison is claimed. Work stayed within top-bar search, ranking/deduplication, lazy `admin_areas`, keyboard/pointer/touch selection, combobox ARIA/focus and existing province/city/admin navigation. Search selection still opens a quick panel rather than automatically entering City View.

Final local result: **10/10 new unit tests, 53/53 Chromium assertions and 4/4 independent JPEG audits pass** in Chromium **149.0.7827.55**, with **0 console/page errors, 0 unhandled rejections and 0 failed required requests**. The complete registered JavaScript suite passes **71/71** plus the MP4 component; all **161/161** JS/MJS syntax checks, **109/109** HTTP requests, **16** production contracts and **15/15** root MVP tests pass. The isolated Phase 5Z regression passes **62/62 Chromium assertions and 4/4 media audits**.

## Baseline audit matrix and fixes

The machine-readable baseline is `full/out/progress/phase5ab/baseline-matrix.json`; the original browser observations are in `baseline-browser-probe.json` and the retained baseline logs. Production `cities.json` has 80 Natural Earth points and five peers per city; peers were not used.

| Area | Baseline finding | Final action/evidence |
|---|---|---|
| Chinese/English province/city/admin search, exact/prefix/word-prefix/substring ranking and eight results | Existing core behavior was largely correct but had no focused pure coverage | Pure fixtures cover normalization, all rank classes, stable-input tie order, deduplication before the limit and result-to-ID mapping |
| Suzhou/宿州 disambiguation | Both records existed, with 宿州 `ne-1159149795` / 安徽 and 苏州 `ne-1159149145` / 江苏 | Both remain separate. Duplicate English-name results now also expose their existing stable IDs in the subtitle; pointer+Enter selects only Jiangsu Suzhou |
| Pointer active option | **Real defect:** hovering result 1 set `aria-selected=true` there but left `aria-activedescendant=sr-0` | Pointer movement uses the same active-state synchronizer as keyboard rendering; desktop Chromium asserts one selected option and the matching active descendant |
| Province adcode | **Real defect:** `440000` produced no match because state adcode/fips was omitted from the search fields | Existing state adcode/fips is passed into the pure index; exact `440000` selects Guangdong's province quick panel. Taiwan `710000` is covered by the production unit test |
| Missing population | **Confirmed code defect:** `population || 0` and admin `pop: 0` conflated unknown and measured zero | Finite populations remain numbers, unknown stays `null`, real zero sorts above unknown, equal values retain deterministic input order, null renders blank and zero remains formattable as `0`; production nulls were not edited |
| Delayed Enter + outside click | **Real defect:** cancelling 南京市 through a neutral outside click still selected admin 320100 on response | Pending Enter is cancelled by close/blur and only completes for the unchanged, focused, open query; delayed outside click no longer selects anything |
| Delayed Enter + clear/retype/public close | **Real defect:** retyping Shenzhen without a new Enter selected Shenzhen when the old admin request resolved | Every input edit cancels pending Enter; clear, retype and public close/retype all preserve the new query without an unsolicited selection |
| Delayed Enter + Escape | Existing cancellation was correct | Real delayed Chromium confirms no stale selection. Uninterrupted delayed Enter still selects 南京市 admin 320100, preserving the historical contract |
| Async data failure | Evidence was missing | A dedicated expected 404 is counted separately; province/city search and selection remain usable and the scoped Chinese unavailable message stays visible |
| Touch/mobile/final map state | Evidence was missing | Real CDP touch selects Suzhou/Jiangsu, Shenzhen and Nanjing geometry at 390×844; results are reachable, focus/panel/map state agree and there is no horizontal overflow |

The implementation extracts side-effect-free helpers into `web/js/app/searchCore.js` while retaining `initSearch(opts)` and the public `query/adminState/isOpen/focus/close/setAdminAreas` API. `web/js/app/search.js` owns DOM, rendering and the single Promise lifecycle. No city, alias, pinyin, statistic, geometry, ID/adcode/cell or production JSON was added or changed.

## Browser and media coverage

`tests/phase5ab_acceptance.mjs` serves the real app through `python3 -m pipeline serve` and uses unchanged production JSON. Its 53 assertions cover:

- `/` and Ctrl/Cmd-K focus/select, L/Arrow global-shortcut isolation, combobox roles/expanded/controls/active descendant/selected state, keyboard wrap and Enter;
- Guangdong 440000, English Shenzhen `ne-1159151215` / 440300, mouse selection, duplicate Suzhou names/provinces/IDs and Jiangsu-only selection;
- honest unknown text without selection loss, Escape/outside close and focus behavior, real Nanjing 320100 prefecture geometry and distinct Nanjing/Ningbo Natural Earth identities;
- one admin request per normal context, delayed Enter cancellation by outside/clear/retype/public close/Escape, successful uninterrupted delayed Enter and a separately counted expected 404;
- real touch at 390×844, no page overflow, exact quick-panel/admin-area kind, selected map state and zero unexpected runtime errors/failures.

Four quality-90 JPEG buffers are written only after every assertion and request/error check passes. `tests/phase5ab_media_audit.mjs` independently decodes each file and validates dimensions, nonblank/nonuniform pixels, SHA-256, consecutive-capture/final-UI/map correspondence, visible query/result or selected-entity state, and distinct JPEG/decoded/map-frame fingerprints.

| File under `full/out/progress/phase5ab/` | Dimensions | SHA-256 |
|---|---|---|
| `phase5ab-desktop-suzhou.jpg` | 1440×900 | `d3fe67683838ec6047726d7089b28b4f935c20f5bfd90292161e5c4daeece59f` |
| `phase5ab-desktop-shenzhen.jpg` | 1440×900 | `9525ee40f7783095134817c953cfd6123c807702b8a25245cbe3dc28b8c02f6a` |
| `phase5ab-mobile-search.jpg` | 390×844 | `62ff51c23c396224ef45cdb1b7c566e7cf27ebc64bfac9f200cd225a0105b3d9` |
| `phase5ab-mobile-nanjing-geometry.jpg` | 390×844 | `f46a598ba332ad761fb3e07c7618f341f1a571a261619f64154ae44007158a68` |
| `phase5ab-browser-report.json` | machine-readable | `1658165989c3bc009ef0fb15ea0afbb606061a0f9227b1843ff4785732b0d631` |
| `phase5ab-media-audit.json` | machine-readable | `2e98935bd818f960f50abb98e2911526043b31cd3d135e00364c923a3a48f76d` |

## Commands and measured results

Run from `full/` unless noted:

```bash
node --test tests/phase5ab_search.test.mjs
npm run test:js
npm run check:js
npm run test:http
python3 -m pipeline check
(cd .. && python3 -m unittest discover -s tests -v)
npm run test:browser:phase5ab
node tests/browser_smoke.mjs
CHINACIV_OUT="$PWD/out/progress/phase5ab/phase5z-regression" node tests/phase5z_acceptance.mjs
CHINACIV_OUT="$PWD/out/progress/phase5ab/phase5z-regression" node tests/phase5z_media_audit.mjs
```

| Check | Final result |
|---|---:|
| New Phase 5AB unit tests | **10/10 PASS** |
| Complete registered JS unit/component suite | **71/71 PASS**, MP4 component exit 0 |
| All JS/MJS syntax | **161/161 PASS** |
| Static HTTP | **109/109 PASS** |
| Production contracts | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| Root MVP | **15/15 PASS** |
| Phase 5AB Chromium | **53/53 PASS** |
| Phase 5AB independent JPEG audit | **4/4 PASS** |
| Isolated Phase 5Z Chromium regression | **62/62 PASS** |
| Isolated Phase 5Z media audit | **4/4 PASS** |

The required existing `node tests/browser_smoke.mjs` run is retained with exit code **1** in `out/progress/phase5ab/browser-smoke.log` and `.exit`. It stops at `tests/browser_smoke.mjs:57`, before any search scenario, because the unchanged historical assertion requires `partial_phase_5r_...` while the unchanged production data is `partial_phase_5w`. This is a pre-existing stale land-cover contract, not a search regression: the test file has no Phase 5AB diff and the baseline file already contains that assertion. It was not skipped, edited or weakened, and its later assertions were not executed. No screenshot was written before this early failure. Phase 5AA was not mechanically rerun because no City View section renderer changed; the required Phase 5Z search→quick panel→City View/history regression passed.

Initial Phase 5AB harness failures were test assumptions rather than application regressions: the first adcode wrap fixture had only one exact result, the neutral click target was hidden, the existing admin panel kind is `admin-area`, and URL-restored Ningbo selection had to be cleared before stale-selection scenarios. All initial/final logs remain under `full/out/progress/phase5ab/`; no application assertion was removed to make the suite green.

## Registration, protected inputs and remaining limits

- `tests/phase5ab_search.test.mjs` is registered in `npm run test:js` and the Node CI job; `check:js` automatically covers all new modules. `npm run test:browser:phase5ab` and a Chromium CI step run acceptance plus independent media audit.
- `docs/DATA_SOURCES_FULL.md` remains modified, unstaged and untouched by this phase at SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`.
- All 17 production `full/web/data/*.json` files match the scheduler's frozen hashes byte for byte. `data/raw/`, `full/data/`, `reference/usaciv-full/` and WorldCover caches were not modified; no WorldCover build ran.
- Taiwan `710000`, Nanjing `ne-1159151385` / 320100, Ningbo `ne-1159149925` / 330200, existing IDs/cells, South China Sea geometry, land cover and production JSON semantics remain intact.
- `full/out/` is ignored; no JPEG, log, report JSON, raw input or TIFF is committed. No push, deployment, GitHub/Release/submodule/history operation or subagent was used.
- This checks only §9 search/entity navigation in pinned Chromium at the tested desktop and 390×844 touch viewports. It does not claim complete URL/share parity, non-Chromium coverage, DPR 2, 200% zoom, a full accessibility/screen-reader audit or other §9 rows.
