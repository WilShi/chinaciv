# ChinaCiv Phase 6A engineering review report

Date: 2026-11-30

Branch: `full-version`

Verified starting HEAD: `ec297158df09d31503c54ca27fea7ebd12a6b04f`

Scope: engineering review items **1, 2, 3, 6, 9 and 10** only. This phase keeps `WilShi/chinaciv` private, distinguishes clean-checkout input skips from real failures, adds CI, removes runtime author paths and makes static serving dependency-free. It does not change production JSON semantics, start Phase 5T/6B, rerender the 900-frame trailer, push or deploy.

The implementation commit and tree are recorded in `outputs/chinaciv/progress/phase6a-delivery.json`, generated after the local commit. The SHA-256 sidecar authenticates that delivery manifest.

## RED evidence and current-HEAD baseline

The preserved independent review of old commit `3d311fe` was read first: **12 PASS / 121 FAIL**, unittest **Ran 98 / 6 failures / 67 errors**, and `python -S` serve exited 1 with `ModuleNotFoundError: pandas`. Those are historical review counts, not Phase 5S counts.

On the current Phase 5S HEAD, the full primary+extension environment independently produced **16 PASS / 0 WARN / 0 FAIL** before Phase 6A edits. New tests in `full/tests/test_phase6a.py` then failed for the intended reasons:

- missing cache/interim inputs became cascades of FAIL diagnostics;
- the builder protocol rejected SKIP;
- `python -S -m pipeline serve` exited 1 while discovering pandas;
- runtime scripts contained author-workspace paths.

A later boundary test also proved that automatically translating every builder `FileNotFoundError` into SKIP was too broad. It now remains FAIL unless a builder deliberately returns an `INPUT_MISSING` SKIP. Corrupt present interim JSON remains FAIL.

Logs: `red-current-check.log`, `red-current-serve-no-site.log`, `red-phase6a.log`, `red-builder-file-not-found.log`, `green-checker-serve.log`, and `green-builder-file-not-found.log` under the Phase 6A progress directory.

## Issue 1 — private visibility and README

`WilShi/chinaciv` remains **private**. No public-visibility operation was attempted. The root README no longer tells anonymous readers to clone the repository. It instructs developers to use an authorized local checkout and explains that anonymous 404 is a private-repository restriction. Public visibility remains a separate user decision after standard-map and review risks are resolved.

Clean-checkout and full-development results are separate tables/sections. Focused full-cache results are not used to imply that every test runs in a clean checkout.

## Issue 2 — checker INPUT_MISSING semantics

`pipeline/check.py` now supports PASS, NOTE, WARN, SKIP and FAIL. Only FAIL determines the default nonzero result. Missing cache files are aggregated into per-source SKIP diagnostics. Missing interim inputs skip only the affected source rederivation; production JSON structure, units, values, geometry and other independent contracts still run.

WorldCover primary/extension resolution treats `FileNotFoundError` as INPUT_MISSING, while duplicate-tier conflicts, tampering, invalid values, licence/parse errors and present-file checksum mismatches remain FAIL. There is no blanket exception-to-SKIP conversion.

No interim JSON was added. The existing 23 ignored interims total about **74.5 MB**; blind inclusion is unnecessary because committed production JSON and 431 already tracked cache files support the clean static contracts. NBS JPGs and the roughly 4 GiB primary TIFF tier were not committed. Source-specific rederivation is explicitly skipped when those inputs are absent.

Clean working-copy result (Git files plus Phase 6A edits, without ignored inputs):

- checker: **12 PASS / 0 WARN / 7 SKIP / 0 FAIL**;
- all seven SKIP diagnostics contain `INPUT_MISSING`;
- production JSON and available-source checks continue to run.

Full primary+extension result: **16 PASS / 0 WARN / 0 SKIP / 0 FAIL**.

Full-input tamper suite: **13/13 PASS**.

## Issue 3 — unittest input gates

`full/tests/_support.py` implements shared `skipUnless`-based input decorators with explicit missing paths and reasons. Full offline integration builds, raw TIFF/COG tests, NBS/JPG tests and interim rederivation are skipped only when their actual inputs are absent. Present but corrupt inputs still fail.

Source reads were moved out of class setup where possible. Pure output tests for Phase 3, 4A, 5A/5C/5D/5E, land cover, physical layers, ports, required cities and trailer guards continue in a clean checkout. The committed trailer is byte-identical to the prior acceptance artifact (SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`), so trailer guards do not need an external output directory or a skip.

Clean working-copy result: **233 items, 130 passed, 103 explicit INPUT_MISSING skips, 0 errors, 0 failures**. This was rerun after splitting pure output tests; an earlier pass had 124 skips and one then-unfixed path failure.

Full-cache focused Phase 5A–5S + layering + physical + required-city + port result: **150/150 PASS, 0 SKIP, 762.985 s**. All 150 tests actually ran. An initial run found six setup errors caused by misplaced `proj/grid` initialization; those tests were corrected and six targeted tests passed before this final full rerun. Lazy interim inputs were also cached to avoid repeatedly parsing large JSON in geometry loops.

## Issue 6 — CI

`.github/workflows/ci.yml` defines three jobs:

1. `python`: install `full/.[dev]`, root MVP unittest, full unittest and `pipeline check`;
2. `node`: `npm ci`, JS unit/component tests, syntax checks and static HTTP/JSON smoke;
3. `browser`: install locked Playwright Chromium and run the real Phase 5S Chromium acceptance.

Local equivalents:

- The workflow uses `npm ci --include=dev` because a host with `NODE_ENV=production` otherwise omits Playwright and can produce a misleading empty dependency tree.
- Python dependency installation into an isolated target: **PASS**; a host missing `ensurepip` prevented a venv attempt, so `pip --target` was used instead. A cross-ecosystem exact `1.61.1` pin was rejected by PyPI and corrected; Node alone now installs its locked Chromium.
- Root MVP: **15/15 PASS**.
- Clean Python/checker results: listed above.
- Node: **6/6 JS unit tests**, **106/106 syntax checks**, **105/105 HTTP requests**, all PASS.
- Real Chromium: **71/71 assertions PASS**, zero console errors/failed resources; four JPEGs written only after success.
- Remote GitHub Actions: **PENDING — not run because this phase has not pushed**. Local results are not represented as remote green checks.

## Issue 9 — relocatable paths

Runtime Python/MJS files under `full/pipeline` and `full/tests` no longer contain `/home/node`. Repository roots derive from `__file__` or `import.meta.url`. Phase acceptance scripts, offline audit wrappers and trailer tools use `CHINACIV_OUT`, defaulting to `./out/` under the current working directory. Historical reports may retain evidence paths but do not consume them at runtime.

The focused browser run used a custom `CHINACIV_OUT` and wrote its report/JPEGs only beneath that directory. Exact final-commit relocated-clone results and the custom-output path are recorded in the external delivery manifest.

## Issue 10 — dependencies and static serve

`full/pyproject.toml` now has a real `dev` optional dependency group for pandas, lxml and Playwright. Base dependencies are empty. `mca_2023_codes.process()` imports pandas only when called. `pipeline.__main__` delays builder/source discovery until commands that need it, so `serve` imports only standard-library modules.

The regression starts `python -S -m pipeline serve` on an ephemeral local port, requires a nonempty HTTP 200 page containing the ChinaCiv title, and terminates the server safely. It passes without site-packages, pandas, lxml or Playwright.

## Protected inputs and change control

No files under `reference/` or root `data/raw/` were changed. Production `full/web/data/*.json` is unchanged, including Nanjing `ne-1159151385` / `320100`, Ningbo `ne-1159149925` / `330200`, Taiwan and South China Sea geometry. The completed trailer was not rerendered or modified. The unrelated existing root `docs/DATA_SOURCES_FULL.md` edit remains unstaged and is not part of this phase.

Final local commit/tree, final clean-clone path/results, credential/file-size review and `pushed=false` are recorded in the external delivery manifest. The final clean clone is created from the candidate commit and must pass before the branch is fast-forwarded to that same commit.
