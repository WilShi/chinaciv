# Phase 5Z — City View entry/exit, history, camera/resource restoration and mobile sheet parity

## Scope and result

Phase 5Z started at baseline `727524710e6062388535e22f8e93f301f4f1c003` and audited `docs/PARITY_CHECKLIST.md` §6, **Entry, mode, URL, camera restore and map focus**, against the existing implementation and read-only reference. The work stayed within entry/mode, selection, URL/history, dock/sheet, camera/resource restoration, map focus, peer switching, keyboard and pointer lifecycle. No production city, statistic, footprint, source or JSON was added or changed.

Final local result: **13/13 new unit tests, 62/62 Chromium assertions and 4/4 independent JPEG audits pass** in Chromium **149.0.7827.55**, with **0 console errors, 0 unhandled rejections and 0 failed required requests**. The complete registered JavaScript suite passes **49/49** plus the MP4 component; all **152/152** JS/MJS syntax checks, **106/106** HTTP requests, **16** production contracts and **15/15** root MVP tests pass. The isolated Phase 5W regression passes **74/74 Chromium assertions and 4/4 media audits**.

## Audit matrix

| Area | Finding | Evidence / action |
|---|---|---|
| Map, Chinese/English search, report and quick-panel entry | Existing common quick-panel path was correct | Real canvas city hit, 南京/Nanjing searches, population-report city row and `.cv-open` all reach the same mode; existing quick panel from a city-only deep link receives its Open button |
| Deep-link installation race | **Real defect:** the initial debounced core hash write could remove `view=city` while modules/CSS were still loading; a mobile load reproduced a selected city with no City View | The extension loader captures the initial hash synchronously and tracks real navigation; City View retains a valid request across module/CSS waits and cancels it after user navigation. A 750 ms CSS delay and mobile reload path pass |
| Explicit URL camera | **Real defect:** automatic metro fitting, and sometimes the dock-layout flight, replaced `at` | Valid `at` is propagated into mode entry, its flight destination is reapplied after dock layout, and queued fitting yields to a newer core camera. Direct load, reload and Forward preserve the camera; malformed `at` still uses normal fitting |
| Entry origin and peer camera | Existing single entry snapshot and quick-panel return were correct | Quick entry restores the original camera/panel and Open-button focus; direct entry clears selection. Neighbour and A→B→C switches never replace the initial return camera |
| Back/Forward and invalid URLs | Existing selection/mode transitions were correct after the camera fix | Back returns to the quick panel, Forward re-enters the city at its URL camera; unknown IDs, missing city, city-only and unknown-view hashes leave no stale dock/body/mode |
| Resources, lens and minimap | Existing force/restore logic was correct but had no complete browser proof | Originally-on stays on; originally-off is forced then restored; a user-off action during a forced visit is not undone. Peer/reopen paths, lens and minimap restoration pass |
| Close/Escape/province/outside click | Existing intentional restore-versus-stay semantics were correct | Close/Escape restore quick entry; direct close clears selection; province and outside clicks leave without flying back. Highlight, banner focus, dock, body class and `view=city` are cleaned |
| Map focus and final pixels | Existing highlight/dim/banner/model paths were correct | Real PNG canvas hashes change on entry and neighbour→peer switch; exit is byte-identical to the pre-entry frame while the visible city/model/highlight agree |
| Current/neighbour tooltips | **Real defect:** China cell tooltips used `点击查看[省]`, so the English-only observer left incorrect city instructions | The existing observer now recognizes the Chinese production line, removes it for the open city and shows `点击切换 City View` for neighbours; English behavior remains |
| Mobile grip and swipe cancellation | **Real defects:** the Chinese renderer omitted `.cv-grip`; `pointercancel` shared the successful >80 px close path | The real grip is rendered; pure pointer helpers distinguish up/cancel, pointer IDs, multi-touch, controls and scroll state. Real CDP touch verifies 79 px rebound, 121 px close and 130 px cancel |
| Rotation, layout and keyboard | Existing responsive dock/sheet was mostly correct; active drag cleanup and local control-key isolation needed hardening | Resize resets drag state; 390×844 → 844×390 → 390×844 has no horizontal overflow or residual transform. Close/tab/source remain reachable; button Arrow/L keys do not pan or cycle lenses; Escape still closes |
| Asynchronous data switching | Existing disconnected-host guard was correct | A delayed production `land_cover.json` response after Nanjing→Ningbo paints only Ningbo cell 9373, with no stale Nanjing host |
| Other browsers and §6 data-rich sections | **Not covered / not claimed** | Firefox/WebKit, DPR 2, 200% zoom and a broader accessibility audit were not run. Footprint data, per-hex residents, tabs/citizens/districts/economy/compare and other §6 rows remain separate work |

Baseline observations and all initial/final logs are retained under `full/out/progress/phase5z/`. Test-only failures were corrected without deleting or weakening application assertions: a strict close selector was scoped to `.cv-close`, browser callback constants were passed explicitly, settled navigation flushes the public hash API, and landscape checks use the real `max(340, round(width×0.42))` dock contract plus scrolling to reach controls.

## Implementation and registration

- `web/js/ext/cityView/state.js` contains pure entry snapshot, resource restoration, URL request/camera validation and swipe lifecycle helpers.
- `web/js/ext/cityView/index.js` integrates race-safe initial entry, explicit-camera priority, cancellation-safe swipe/reset, local control-key handling, Chinese tooltip text and focus restoration. Existing public `app.cityView` and mode/hash APIs remain compatible.
- `web/js/ext/index.js` passes optional initial-hash/navigation context to installers; existing installers that only accept `app` remain compatible.
- `web/js/ext/cityView/china.js` adds the existing sheet-grip element used by the shared City View CSS/pointer path.
- `tests/phase5z_cityview_state.test.mjs` is registered in `npm run test:js` and the Node CI job. `check:js` covers all new MJS files.
- `tests/phase5z_acceptance.mjs` serves the actual app through `python3 -m pipeline serve` and uses production JSON. JPEG buffers are written only after every assertion and request/error check passes.
- `tests/phase5z_media_audit.mjs` independently decodes all four files and validates dimensions, nonblank/nonuniform pixels, SHA-256, final UI/map correspondence, distinct content and entry/peer/restore pixel groups.
- `package.json` adds `npm run test:browser:phase5z`; `.github/workflows/ci.yml` adds the real Chromium + independent media-audit step.

## Commands and measured results

Run from `full/` unless noted:

```bash
node --test tests/phase5z_cityview_state.test.mjs
npm run test:js
npm run check:js
npm run test:http
python3 -m pipeline check
(cd .. && python3 -m unittest discover -s tests -v)
npm run test:browser:phase5z
CHINACIV_OUT="$PWD/out/progress/phase5z/phase5w-regression" node tests/phase5w_acceptance.mjs
CHINACIV_OUT="$PWD/out/progress/phase5z/phase5w-regression" node tests/phase5w_media_audit.mjs
```

| Check | Final result |
|---|---:|
| New Phase 5Z unit tests | **13/13 PASS** |
| Complete registered JS unit/component suite | **49/49 PASS**, MP4 component exit 0 |
| All JS/MJS syntax | **152/152 PASS** |
| Static HTTP | **106/106 PASS** |
| Production contracts | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| Root MVP | **15/15 PASS** |
| Phase 5Z Chromium | **62/62 PASS** |
| Phase 5Z independent JPEG audit | **4/4 PASS** |
| Isolated Phase 5W Chromium regression | **74/74 PASS** |
| Isolated Phase 5W media audit | **4/4 PASS** |

Logs, exit codes, machine-readable reports and JPEGs are under `full/out/progress/phase5z/`. Phase 5W uses `phase5z/phase5w-regression/progress/`; prior Phase 5W evidence was not overwritten. Shared main/hash/lens files were not modified, so the conditional Phase 5Y rerun was not triggered. No WorldCover build, download, deployment or push was run.

## Final-frame and JPEG hashes

All JPEGs are quality 90, captured from stable final frames with identical consecutive screenshots and matching pre/post UI and canvas state. Entry PNG SHA-256 changes from `cf0ad8204f732980530b37484bc9c4ce479194e2f5eb6ade023fd06b39d38b00` to `517eb26b11f64df1374c1cd348e95d17eb3924ed93d6e5cfb151d39b16c76bc0`; neighbour→peer changes from `b45b8acba956e742a1d5bd2482378d0f6bc8c185e4bc1e8bc707ed775500f89e` to `36b11555d21e2b4b00e9dfd6638b65af20aaaa0d4cf9f63f9d04ea75d168420f`; exit restores the first hash exactly.

| File under `full/out/progress/phase5z/` | Dimensions | SHA-256 |
|---|---|---|
| `phase5z-desktop-nanjing.jpg` | 1440×900 | `5d0d7873ea571a9fb840aafa3c9a75e61f7fe241e68d8826004d4786e385a28a` |
| `phase5z-desktop-peer.jpg` | 1440×900 | `1e56604f6d0a3e71b8b8bd6c9ffb0a2dd9d74578cd80b091dc05e6f2e333dfbc` |
| `phase5z-portrait-sheet.jpg` | 390×844 | `5a0b0b2063d915eb238c1a4ed02ec587cd6f5cd5ab2dc9667695607e846fd15c` |
| `phase5z-landscape-dock.jpg` | 844×390 | `804ef411478adfbe9bc55cebad22ca7797f5e857bd248133a7d6b2f254778567` |
| `phase5z-browser-report.json` | machine-readable | `7b4b325d595eab50105760a79031fb9679c1be310da56d2efb04eb88d1fca811` |
| `phase5z-media-audit.json` | machine-readable | `af0224089adaff73d994b29619d5ec8793deb41fd1658c41fbace72c6f6f92d1` |

## Protected inputs and remaining limits

- `docs/DATA_SOURCES_FULL.md` remains modified, unstaged and untouched by this phase at SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`.
- All 17 production `full/web/data/*.json` files match the scheduler's frozen hashes byte for byte. `data/raw/`, `full/data/`, `reference/usaciv-full/` and WorldCover caches were not modified.
- Taiwan `710000`, Nanjing `ne-1159151385` / 320100, Ningbo `ne-1159149925` / 330200, existing IDs/cells/land-cover values, South China Sea geometry, 21-provincial-unit coverage and historical JSON/batch semantics remain intact.
- Natural Earth anchors remain points with a one-cell City View model; they are not relabelled as official city/metro boundaries.
- `full/out/` is ignored; no JPEG, log, report JSON, raw input, TIFF or recovery media is committed.
- This completes only the tested §6 entry/mode/URL/camera/resource/map-focus/mobile interaction row in pinned Chromium. It does not claim the other City View data-rich parity rows or remote Actions/deployment results.
