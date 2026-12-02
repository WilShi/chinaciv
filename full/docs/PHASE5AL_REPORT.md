# Phase 5AL — real optional-data failure lifecycle and scoped browser degradation

Status: **VERIFIED for the bounded local Chromium 149 lifecycle/fault scope below; broader loading, offline, browser and accessibility parity remains PARTIAL.**

## Baseline and real before evidence

- Accepted baseline: `93c6b2f253902b5d50ab0996e1a12cc1e06080e5` (Phase 5AK), with only the pre-existing protected `docs/DATA_SOURCES_FULL.md` modification present.
- Browser: Google Chrome for Testing / Chromium `149.0.7827.55`, through the real local `python3 -m pipeline serve` HTTP server and production JSON.
- Command: `CHINACIV_OUT=out node tests/phase5al_acceptance.mjs --before`.
- Result: **12/12 observations/assertions passed**. Evidence: `out/progress/phase5al/phase5al-before-report.json` and the preserved development attempt logs.
- No before scenario replaced or monkey-patched `app.loadData`; the report records `appLoadDataOverridden: false`.

The unmodified implementation behaved as follows. Every named optional request was made exactly once, concurrent and terminal repeat calls returned the identical Promise, each terminal result emitted one `data` event, and an illegal `../world` name rejected without a request.

| Real routed result | Promise | `app.data[name]` | `app.dataStatus[name]` | Existing UI/API consequence |
|---|---|---|---|---|
| optional HTTP 404 | fulfilled `null` | `null` | `unavailable` | existing missing-file contract |
| valid HTTP 200 `null` | fulfilled `null` | `null` | `unavailable` | existing null contract |
| optional HTTP 500 | fulfilled `null` | `null` | `unavailable` | real City View incorrectly showed `不可用` |
| malformed JSON | fulfilled `null` | `null` | `unavailable` | parse failure was swallowed |
| abort/network failure | fulfilled `null` | `null` | `unavailable` | network failure was swallowed |
| valid HTTP 200 `0` | fulfilled `0` | `0` | `unavailable` | truthiness misclassified real zero |

This directly reproduced the Phase 5AA gap: its old 500 branch replaced `app.loadData` with a test-only rejecting function, while the unmodified production API fulfilled `null/unavailable` and City View showed no `请求失败` error. Required `world.json` 404 and malformed required `cities.json` already produced visible, actionable Chinese fatal text: `无法加载中国地图数据…请运行 python -m pipeline all --offline…`, with no `window.__app` and no empty unexplained map.

## Bounded implementation

`web/js/app/dataLoader.js` is the single small lifecycle helper used by `web/js/main.js`:

- Names must match the existing `[a-z0-9_-]+` path contract; invalid names reject without fetching.
- The first call sets `loading` and creates one cached shared Promise. Concurrent and all later calls return that same Promise, including after failure. There is no automatic retry or timer-based refresh; a normal new page Reload is the only way to start a new lifecycle.
- HTTP 404 and valid JSON `null` fulfill `null` with terminal `unavailable`. Other non-null JSON values, including `0`, `false`, `[]` and `{}`, fulfill with `ready` and preserve the exact value.
- HTTP 500, JSON parse errors and network failures set `failed`, store `app.data[name] = null`, emit one terminal `data` event containing the error, and reject the shared Promise. The loader observes its own rejection to prevent an unobserved eager request from becoming a global unhandled rejection; callers still receive the original rejected Promise.
- Status commits and `data` events occur once per terminal result. The existing emitter isolates consumer exceptions, covered by a focused test.
- Eager `EAGER_DATA`, disaster layers, City View, Advisor `ensureData`/`extendData`/lazy disaster views and admin search now handle rejection explicitly. Search shows `加载失败`, not `不可用`; City View retains its separate `请求失败` and `不可用` presentations; Advisor failure stays inside its dock and leaves the map/other Advisors usable.
- Required core loading and its existing actionable Chinese fatal handler were not rewritten.

## Real after acceptance

Command: `CHINACIV_OUT=out npm run test:browser:phase5al`.

- Real Chromium acceptance: **41/41 assertions passed**.
- Independent media audit: **4/4 passed**, in another Chromium `149.0.7827.55` process.
- Evidence: `out/progress/phase5al/phase5al-browser-report.json`, `phase5al-media-audit.json`, and `browser-and-media.log`.
- Direct API checks cover concurrent/repeated Promise and request deduplication, exact fulfilled/rejected outcomes, one terminal event, `app.data`/`dataStatus`, 404, 200 `null`, 500, malformed JSON, abort, no retry, invalid names, and `0`/`false`/empty containers.
- Real UI checks cover simultaneous Nanjing citizens 500 + districts 404, distinct visible text, the honest empty city-resource relationship, delayed peer-switch/close stale-host protection, eager infrastructure 500, admin-search 500, Land Advisor malformed JSON, disaster-layer abort, another working Advisor, map pixels, search and camera actions.
- Desktop and **390×844** real touch contexts pass with no horizontal overflow and operable navigation/close. Core 404 and malformed-core fatals remain actionable.
- Expected fault responses, console diagnostics and request aborts are recorded separately by exact route/context. Unexpected console errors, page errors/unhandled rejections and required request failures are all **0**.
- Phase 5AA now uses its real production `app.loadData` 500 path, with no override, and independently passes **56/56 + 4/4 media**.

## Gated quality-90 JPEG evidence

No JPEG was written in before mode or on a failed after run. The final four were written only after all 41 browser assertions passed. Each was captured twice identically, decoded independently, checked for dimensions/bytes/SHA-256/nonblank/nonuniform pixels/text/fault status/distinctness, and replayed from its routes in a fresh Chromium process. Both final UI/map hashes and the fresh JPEG bytes matched exactly.

| File under `full/out/progress/phase5al/` | Dimensions | Bytes | SHA-256 | Actual final content |
|---|---:|---:|---|---|
| `phase5al-desktop-city-faults.jpg` | 1440×900 | 337313 | `448aff2a59c77e3915e7164de228776ef59bef8c6f56002cf5ef67895ce671f7` | Nanjing City View: citizens 500 `请求失败`, districts 404 `不可用`, real empty resource relationship, working map |
| `phase5al-desktop-land-advisor-malformed.jpg` | 1440×900 | 302219 | `6d0c6edb1aba4ab8b05e102b74e004a9f9b28c491c8f0ad3f23bd03e851c8fce` | malformed `land_cover` scoped Advisor error, disaster-layer abort, working real map |
| `phase5al-touch-390-failure-null.jpg` | 390×844 | 104192 | `5c89a3e38cf6117781dac750f9310a44805a0de072adcc06e1bf9c1785650880` | touch City View: citizens abort `请求失败`, districts 200 `null` `不可用`, no overflow |
| `phase5al-required-world-404.jpg` | 1280×800 | 17072 | `a6621b1890dcb0b5793838c28c1a40ad868ccb618b4e34f395e2eee784d96123` | required-world 404 visible actionable Chinese fatal error |

## Commands and regression results

All final Phase 5AL logs/reports/JPEGs and regression outputs are untracked and isolated below `out/progress/phase5al/`; regression scripts add their own historical `progress/phase5xx/` subdirectory beneath the assigned isolated root.

| Check | Result |
|---|---|
| `npm run test:unit:phase5al` | **6/6 PASS** |
| `npm run test:js` | **119/119 PASS**, including the six focused tests and existing MP4 component test |
| `npm run check:js` | **196/196 files PASS** |
| `npm run test:http` | **114/114 HTTP 200 valid nonempty responses** |
| root `python3 -m pipeline check` | **PASS** |
| full `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** |
| root `python3 -m unittest discover -s tests -v` | **15/15 PASS** |
| isolated `npm run test:browser:phase5aa` | **56/56 + 4/4 media PASS** |
| isolated `npm run test:browser:phase5ac` | **250/250 + 4/4 media PASS** |
| isolated `npm run test:browser:phase5af` | **107/107 + 4/4 media PASS** |
| isolated `npm run test:browser:phase5ab` | **53/53 + 4/4 media PASS** |
| isolated `npm run test:browser:phase5ad` | **66/66 + 7/7 media/PNG audit PASS** |
| isolated Phase 5AK package + browser/download/extraction | **6/6 package; 52/52 browser; 4/4 media PASS** |

Phase 5AL is registered in `full/package.json` and the existing `.github/workflows/ci.yml`. The workflow definition is updated; no remote Actions result is claimed.

## Recovery: self-contained source archive and explicit npm root

The original lifecycle implementation above remains unchanged. Scheduler post-commit review exposed a separate Phase 5AK source-archive defect only when `CHINACIV_OUT` was outside the author repository: the external browser-downloaded source failed clean JS with `npm error Missing script: "test:js"`, producing **22/23** before JPEG gating. The scheduler log/report were preserved read-only. Writer RED evidence and a repeat of the same external failure are in `outputs/chinaciv/autonomous/phase5al-recovery-writer/evidence/`; the old source ZIP had 512 entries and neither `chinaciv/package.json` nor `chinaciv/package-lock.json`.

Earlier in-workspace clean-JS PASS results had an ancestor-package limitation: npm could find the author's `full/package.json` even though the extracted tree omitted it. That historical observation is not rewritten or presented as external self-containment proof.

The bounded recovery changes only `pipeline/package.py`, `tests/test_phase5ak_package.py`, and `tests/phase5ak_acceptance.mjs`:

- The real existing `package.json` and matching `package-lock.json` are required in the deterministic source archive, with exact input bytes in both independent builds. Dependency versions and `node_modules` exclusion are unchanged.
- Package acceptance is now **7/7**, including a deterministic missing-manifest fixture below an ancestor whose `package.json` defines `test:js`. Explicit `npm --prefix <missing-root> run test:js` fails and never runs the ancestor marker.
- Browser acceptance directly reads the extracted root's two manifests and checks exact SHA/bytes, package/script identity, lockfileVersion, root lock identity and Playwright 1.61.1 before executing commands. Complete JS uses `npm --prefix <extracted-root> run test:js` with the extracted cwd; command/cwd/status/log evidence is recorded.
- The four existing clean-input execution records and independent media-audit contract remain unchanged.

The final recovery command used external `CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/autonomous/phase5al-recovery-writer/phase5ak`. The browser-downloaded source ZIP has **514** deterministic entries and contains both exact manifests. From its external extraction:

- Clean pipeline: **12 PASS / 26 explicit INPUT_MISSING SKIP / 0 FAIL**.
- Clean focused package: **7/7 PASS**.
- Clean complete JS: **119/119 PASS + existing MP4 component**, with no `Missing script`.
- Clean direct syntax: **192/192 PASS** without source-tree `node_modules`.
- Phase 5AK real Chromium: **53/53**; independent media: **4/4**; four gated quality-90 JPEGs pass.
- External report/log: `outputs/chinaciv/autonomous/phase5al-recovery-writer/phase5ak/progress/phase5ak/phase5ak-browser-report.json` and `clean-complete-JavaScript-unit-tests.log` beside it.

Recovery reruns also pass Phase 5AL **41/41 + 4/4** with unchanged JPEG SHA-256 values, Phase 5AJ **115/115 + 4/4**, and shared Phase 5AC **250/250 + 4/4**. This is the new external extracted-source evidence, not a claim of a complete offline rebuild, non-Chromium coverage or public deployment.

## Protection and limits

- `phase5al-production-json-before.sha256` and `phase5al-production-json-after.sha256` compare exactly: **17/17 production JSON files are byte-identical**.
- Protected root `docs/DATA_SOURCES_FULL.md` remains modified only as it was at baseline, unstaged, with SHA-256 `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`.
- No production statistic, source record, raw/cache/reviewed/reference input, map geometry, Release asset, public compliance status or protected Nanjing/Ningbo/Taiwan/South-China-Sea semantics changed.
- This is not a claim of nationwide WorldCover, complete offline reconstruction in this phase, public deployment/map compliance, reference parity, non-Chromium coverage, real screen-reader testing or a complete device matrix. No push, public deploy, new Release, visibility change or history rewrite occurred.
