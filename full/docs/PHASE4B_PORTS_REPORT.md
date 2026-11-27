# ChinaCiv Phase 4B NBS 16-25 coastal-port throughput report

Date: 2026-11-27
Branch: `full-version`
Baseline: national defence/census commit `3464ace`.
Scope: double-verified 2024 named coastal-port throughput with explicit null locations. This module does **not** provide reviewed port coordinates, a complete port register, freight OD, or observed shipment routes.

## Source and review

Added official NBS table `C16-25.jpg` to the existing yearbook source and retained its manifest. Source SHA-256 is `c4d8e1b11221e467141caf6d4092bcdb4a8c07d57e140be9bcc6e1bb97c92e68`. The source JPG remains local-only under the established ignore policy; reviewed CSV, review metadata and original/enhanced OCR evidence are committed.

`tests/review_ports.py` accepts only the **2024** column. The header was independently read as 2024, and all **24 numeric cells** match across original and enhanced RapidOCR passes:

- one published national total: **1,121,779 万吨**;
- 23 named coastal ports in printed order;
- source unit **万吨 = 10,000 metric tonnes**, converted downstream by exactly ×10,000;
- anchors: Shanghai **78,959 万吨 = 789,590,000 tonnes**, Ningbo-Zhoushan **137,709 万吨**, Shenzhen **31,790 万吨**.

Historical columns were not used. The national total is a published control, not a required sum of the 23 listed ports. Printed order is retained as `list_order`; it is not a throughput ranking. Footnotes concerning historical Ningbo-Zhoushan/Yantai/Xiamen scope do not change the selected 2024 values.

## Output and UI

`infrastructure.json` advances to version-2 `partial_phase_4b` and adds NBS yearbook provenance while retaining all existing road/rail/airport contracts.

Each of the 23 `ports` records includes its NBS ID/name, 2024 source table, original `tons_10k`, exact metric `tons`, and null:

- `rank`, foreign/domestic/import/export breakdowns;
- state/province, coordinates, projected x/y and grid cell;
- point accuracy, with `location_status: "unavailable_not_reviewed"`.

`ports_status` is `throughput_only_locations_unavailable`; `port_statistics.reviewed_locations` is 0. The map model therefore contains **zero port glyphs**. No port name is geocoded by guesswork.

Commerce now provides a searchable 23-row table, original and converted units, the separate national control, explicit null-location text, and the continuing freight-OD gap. The NBS-specific tooltip function uses metric tonnes and never USACE/short-ton/ranking semantics.

The checker independently rederives every record and the national control. A new tamper test proves that changing tonne conversion, adding a rank or assigning a fake grid cell fails validation.

## Final observed verification

| Check | Actual result |
|---|---|
| `python3 -m pipeline all --offline` | PASS, exit 0; 19 sources processed. |
| `python3 -m pipeline check` | **14 PASS / 0 WARN / 0 FAIL**. |
| `python3 -m unittest discover -s tests -v` | **88/88 PASS** in **121.675 s**. |
| Deterministic integration | Two independent offline builds produce identical SHA-256 for **35 JSON outputs**; root raw and every cache file unchanged. |
| `node --test tests/js_core.test.mjs` | **6/6 PASS**, including NBS port tooltip units/location semantics. |
| JavaScript syntax | **82/82 modules PASS**. |
| `node web/dev/trailer/mp4.test.js` | PASS, exit 0. |
| `python3 tests/http_smoke.py` | **102/102 requests PASS**. |
| `node tests/browser_smoke.mjs` | **138/138 assertions PASS** in Chromium **149.0.7827.55**, zero console/page errors and failed resources. |

Three new port tests verify all 24 reviewed cells, every output identity/value/unit, the national control, and every null location/rank/breakdown. Browser coverage confirms 23 records, all-null coordinates, zero map glyphs, the national control, exact Shanghai search results and explicit no-observed-route text. All previous 135 defence/university assertions remain enabled.

## Delivery JPEGs

Three real app images were written with JPEG quality 90 and were not sent externally:

- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase4b-ports-commerce-desktop.jpg` — 1440×900, 314,747 bytes; full 23-port Commerce table and national control.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase4b-ports-shanghai-desktop.jpg` — 1440×900, 250,813 bytes; Shanghai search with exact 78,959 万吨 / 789,590,000 tonnes and null location.
- `/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase4b-ports-shanghai-mobile.jpg` — 390×844, 85,354 bytes; mobile Shanghai port search.

## Remaining blocker: NBS 16-16 rail OD

The official 16-16 JPG was fetched into temporary research storage and inspected with original/enhanced OCR. It is a wide 2573×1447 interregional matrix. The two passes produced 886 versus 874 tokens, with multiple ambiguous/missing cells and labels. A complete orientation- and cell-verified matrix was not established.

Accordingly:

- no partial OD matrix, province pair, tonnage, route, arc or itinerary was shipped;
- `trade.json` remains an explicit empty contract;
- no rail route is inferred from Natural Earth lines or province anchors;
- future acceptance requires title/orientation/unit/footnote review, double-verified matrix cells and a transpose fixture before any UI work.

No push or deployment occurred. `reference/` and root `data/raw/` were not modified.
