# Phase 5AC Report — shared browser smoke Phase 5W contract

Date: 2026-12-02

Baseline: `fc58ea089a9a3aa715a3cfd03e4bf12e88c103cc`

## Scope and root cause

This phase repairs the shared acceptance contract; it does not add production data or change a renderer. Before the fix, `node tests/browser_smoke.mjs` exited **1** at the old Phase 5R physical-status assertion in `tests/browser_smoke.mjs`, so the subsequent nationwide geometry, search, City View, sources, resources, events, advisors, Nanjing/Ningbo, mobile, art and trailer assertions did not execute.

Evidence: `out/progress/phase5ac/pre-fix/browser-smoke.log` and `exit-code.txt`.

The successful run executes the complete file and records **250/250 assertions** in `out/progress/phase5ac/browser-report.json`, using Chromium **149.0.7827.55**. Console/page errors and failed requests are empty. The run log and zero exit code are beside the report.

## Implementation

- `tests/browser_smoke_landcover.mjs` is a side-effect-free exact Phase 5W fixture/validator. It covers status, 21 ordered province adcodes, exact grid/tile/cell/sample/no-data totals, selected TIFF bytes separately from actual cache bytes, tier budgets, all 19 batch counts and canonical cell hashes, Phase 5S/5U/5V/5W additive increments, city anchors, Taiwan and null/zero semantics.
- Canonical SHA-256 serialization reproduces the production Python contract, including Python float spelling for integral and small shares. The expected hashes are Shanxi `1295a7ffd8b5022aa3f6614668584cf56c6a1d8f1986a5846c12555a222aeaa9`, current `c395dcbf7b64714e89b55e8b46c4d6113bc006032a18fc18bc71dd03e941a0fe`, and the declared Phase 5V baseline `f54423b65aa0fc62d1b5855e1dad9dcf9c5df2e86e48f0dcf1ef78e217d5d2cb`.
- `tests/browser_smoke_landcover.test.mjs` verifies production data and explicit failures for tampered status, totals, historical counts, missing batches, current/batch/baseline hashes, Taiwan/null-outside values, and `null` versus measured zero. It is registered in `npm run test:js`; `check:js` discovers all added modules.
- The shared smoke uses the same helper against browser-loaded data. It retains the original exact Phase 5B–5R values and makes the former Hainan/Chongqing/Sichuan/Guizhou `>0` checks exact. The land advisor now requires one Phase 5W extension-tier tile, 21 province rows and exact Taiyuan/Datong samples.
- Phase 6B had made `admin_areas` and `land_cover` lazy after the shared smoke was written. The test now loads both through the existing `app.loadData` promises on desktop and mobile, matching `phase5_landcover_core.mjs`; production loading remains unchanged. This resolved the undefined desktop document and the mobile county-search race without timeouts, skipped checks or application edits.
- Reports and all PNG screenshots now go to `CHINACIV_OUT/progress/phase5ac/` (default `out/progress/phase5ac/`). This tested convention avoids overwriting tracked `docs/browser-report.json` and `docs/screenshots/` artifacts.
- Four quality-90 JPEGs are captured in memory from stable asserted frames and written only after every browser assertion passes. `tests/phase5ac_media_audit.mjs` independently decodes and audits them. The combined command is registered as `npm run test:browser:phase5ac` and in CI.

## Exact current land-cover contract

- `land_cover.json`: version 18, `status=partial_phase_5w`, SHA-256 `5de6e9cf805d3a26283037191b32c4d5742733d41d86d5e6ed95852edd7e668d`.
- Province order: `110000,120000,130000,140000,310000,320000,330000,340000,350000,360000,370000,410000,420000,430000,440000,450000,460000,500000,510000,520000,530000`.
- 64 selected tiles; 2,284 covered cells (2,128 land / 156 water); 71,950,435 valid / 71,959,849 matched / 9,414 no-data samples; 12,356 uncovered cells; 10 no-data-only cells; 11 crosswalk classes.
- Selected TIFF bytes are 5,056,633,165. Actual cache bytes/budgets are primary 4,185,470,937 / 4,294,967,296, extension 871,886,348 / 1,073,741,824, and combined 5,057,357,285 / 5,368,709,120.
- All 19 batch objects and their per-cell canonical hashes are checked. Phase 5S Yunnan: 308 cells / 7,899,001 valid. Phase 5U Beijing: 20 / 400,133. Phase 5V Tianjin: 15 / 291,424 and Hebei: 175 / 4,553,934. Phase 5W Shanxi: 127 / 3,687,551, with 31 Phase 5V overlaps and 96 net-new cells.
- Nanjing `ne-1159151385` / `320100` / cell 8635: 35,721 valid, tree share 0.36692702. Ningbo `ne-1159149925` / `330200` / cell 9373: 34,859, 0.56349865. Taiyuan `ne-1159151365` / `140100` / cell 6668: 38,394, 0.2993176. Datong `ne-1159146991` / no reviewed adcode / cell 5937: 39,466, 0.02576902.
- Taiwan `710000` remains outside the land-cover scope with all 24 owned cells `cover=null` and every percentage array null. Uncovered cells retain null percentages; published-class measured zero remains numeric zero and unavailable pasture remains null. South China Sea geometry remains present.

## Verification evidence

| Check | Result | Evidence under `full/out/progress/phase5ac/` |
|---|---:|---|
| Pre-fix shared smoke | exit 1 at Phase 5R status | `pre-fix/browser-smoke.log` |
| Full shared Chromium smoke | **250/250**, exit 0 | `browser-report.json`, `browser-smoke.log` |
| Independent Phase 5AC media audit | **4/4** | `phase5ac-media-audit.json`, `media-audit.log` |
| `npm run test:js` | **76/76** Node tests; trailer MP4 test also exit 0 | `test-js.log` |
| `npm run check:js` | **164/164** files | `check-js.log` |
| `npm run test:http` | **109/109** requests, HTTP 200/nonempty valid content | `test-http.log` |
| `python3 -m pipeline check` | **16 PASS / 0 WARN / 0 SKIP / 0 FAIL** | `pipeline-check.log` |
| Root `python3 -m unittest discover -s tests -v` | **15/15** | `root-unittest.log` |
| Phase 5AB Chromium + media audit | **53/53 + 4/4** | `phase5ab/` |
| Phase 5W Chromium + media audit | **74/74 + 4/4** | `phase5w/` |

No historical stage other than the required Phase 5AB search path and Phase 5W land-cover path was mechanically rerun; no corresponding renderer was changed.

## Final JPEG evidence

All four files are new captures from the successful 250-assertion run, not reused release imagery. The independent audit confirms JPEG decode, expected dimensions, nonblank/nonuniform pixels, quality/frame/hash linkage, distinct encoded hashes, distinct decoded pixel fingerprints, distinct map/UI states, and exact content matching.

| File under `full/out/progress/phase5ac/` | Dimensions | SHA-256 |
|---|---:|---|
| `phase5ac-desktop-landcover.jpg` | 1440×900 | `c85245bd618fe8c099aa735d748590d381eaf21d55b13a14e63549bfc46bdc77` |
| `phase5ac-desktop-cityview.jpg` | 1440×900 | `6a1e68991115ab254f12e7543631e4840f4cadb4ef3da59c269fe071ccdecff8` |
| `phase5ac-mobile-geometry.jpg` | 390×844 | `f2a61bd07bc78f6cd5cecadbde30b7e39a977ea0d0bfa0da3ba30df1031433f0` |
| `phase5ac-mobile-cityview.jpg` | 390×844 | `b7b84c9fe17b926f4a631f47f7533bf8a7cb6d60ccb3722f30cb8078431798d2` |

## Protected invariants and limits

- All 17 production `full/web/data/*.json` files match `phase5ac-production-json-before.sha256` byte for byte. No raw data, WorldCover cache, reference tree or production renderer was modified.
- The pre-existing `docs/DATA_SOURCES_FULL.md` modification remains unstaged and untouched; SHA-256 stays `c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07`.
- Protected city IDs/adcodes/cells, Taiwan, South China Sea geometry, historical batches and production null semantics are asserted. Null was not converted to zero.
- `full/out/` artifacts, JPEGs and logs are not release files and are not committed.
- This is a shared test-contract repair only. It does **not** claim nationwide WorldCover coverage, public-map regulatory compliance, a USACIV/reference comparison, non-Chromium browser coverage, DPR2 or 200% zoom coverage, or complete screen-reader coverage.
