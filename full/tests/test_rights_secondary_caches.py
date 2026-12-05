"""Focused offline checks for the other-official/secondary-cache rights lane."""
from __future__ import annotations

import copy
from datetime import datetime
import hashlib
import html
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import subprocess
import unittest
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[2]
REPORT_PATH = ROOT / "full/docs/rights/SECONDARY_CACHES.md"
REPORT = REPORT_PATH.read_text(encoding="utf-8")
EVIDENCE_ENV = "CHINACIV_SECONDARY_RIGHTS_EVIDENCE"
EVIDENCE_PATH = os.environ.get(EVIDENCE_ENV)
FIXED_BASE = "fc6a39de3373a0aa0b95e0336412b755198f5fae"
INVENTORY_BASELINE = "96df2815828b26f44b8d8c5721b3a2c052b61187"
CATEGORY = "other-official-and-secondary-cache"
WIKI_QUOTE = "Text is available under the Creative Commons Attribution-ShareAlike 4.0 License; additional terms may apply."
MOE_QUOTE = "任何媒体、互联网站和商业机构不得利用本网站发布的内容进行商业性的原版原式地转载，也不得歪曲和篡改本网站所发布的内容。"
EXPECTED_SOURCE_STATUSES = {
    "mof-defence-2025": "REVIEW",
    "caac-2024": "BLOCK",
    "mca-2023-codes": "BLOCK",
    "moe-2026-lists": "BLOCK",
    "moe-double-first-class-2022": "BLOCK",
    "mva-veterans-2024": "BLOCK",
    "wikipedia-gdp-page-text": "ALLOW",
    "wikipedia-population-page-text": "ALLOW",
}
EXPECTED_MATERIAL_STATUSES = {
    "mof-defence-2025": {
        "exact_page_text": "REVIEW",
        "isolated_facts": "REVIEW",
        "modified_tables_and_bulk_derivatives": "BLOCK",
    },
    "caac-2024": {
        "raw_workbook_and_bulk": "BLOCK",
        "isolated_facts": "REVIEW",
        "modified_and_production_derivatives": "BLOCK",
    },
    "mca-2023-codes": {
        "raw_table_and_bulk": "BLOCK",
        "isolated_facts": "REVIEW",
        "modified_and_production_derivatives": "BLOCK",
    },
    "moe-2026-lists": {
        "raw_workbooks_and_commercial_original_reprint": "BLOCK",
        "isolated_facts": "REVIEW",
        "modified_and_production_derivatives": "BLOCK",
    },
    "moe-double-first-class-2022": {
        "raw_pdf_and_bulk": "BLOCK",
        "isolated_facts": "REVIEW",
        "modified_and_production_derivatives": "BLOCK",
    },
    "mva-veterans-2024": {
        "article_and_facts": "BLOCK",
        "css_reset_only": "REVIEW",
    },
    "wikipedia-gdp-page-text": {
        "applicable_page_text": "ALLOW",
        "isolated_facts": "REVIEW",
        "extracted_tables_and_bulk_derivatives": "BLOCK",
    },
    "wikipedia-population-page-text": {
        "applicable_page_text": "ALLOW",
        "isolated_facts": "REVIEW",
        "extracted_tables_and_bulk_derivatives": "BLOCK",
    },
}
EXPECTED_CURRENT_IDENTICAL = {
    "mof-frozen": "mof-page",
    "caac-frozen": "caac-workbook",
    "mca-frozen": "mca-page",
    "moe-regular-frozen": "moe-regular-workbook",
    "moe-adult-frozen": "moe-adult-workbook",
    "double-first-class-frozen": "double-first-class-pdf",
}
UTC_TIMESTAMP = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def validate_timestamp(value: str) -> None:
    require(isinstance(value, str) and bool(UTC_TIMESTAMP.fullmatch(value)), "timestamp must be UTC with seconds and Z")
    datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ")


def validate_permission(permission: dict, material_id: str) -> None:
    require(isinstance(permission, dict), "ALLOW needs explicit applicable permission evidence")
    require(permission.get("kind") == "frozen_primary_page_text_license", "only the frozen Wikipedia text license can support this ALLOW")
    require(permission.get("retrieval_status") == "local_frozen_artifact_read", "text license must come from the frozen primary page")
    require(permission.get("license") == "CC BY-SA 4.0", "unexpected license")
    require(permission.get("license_url") == "https://creativecommons.org/licenses/by-sa/4.0/deed.en", "wrong license URL")
    require(permission.get("short_quote") == WIKI_QUOTE, "text license quote is missing or altered")
    require(material_id == "applicable_page_text", "Wikipedia text permission cannot cover tables, facts or derivatives")
    require(permission.get("material_coverage") == ["applicable_page_text"], "text license coverage was broadened")
    require(permission.get("upstream_rights_cleared") is False, "Wikipedia text permission cannot clear upstream rights")
    require(bool(re.fullmatch(r"[0-9a-f]{64}", permission.get("content_sha256", ""))), "text license needs frozen content hash")
    parsed = urlsplit(permission.get("exact_url", ""))
    require(parsed.scheme == "https" and parsed.hostname == "en.wikipedia.org", "text license needs exact Wikipedia URL")
    require(parsed.path in {
        "/wiki/List_of_Chinese_administrative_divisions_by_GDP",
        "/wiki/List_of_Chinese_administrative_divisions_by_population",
    }, "unexpected Wikipedia page")


def validate_evidence(packet: dict) -> None:
    require(packet["schema_version"] == 1, "unsupported schema")
    require(packet["lane"] == "secondary-rights", "wrong lane")
    require(packet["fixed_baseline"] == FIXED_BASE, "wrong fixed base")
    require(packet["public_inventory_baseline"] == INVENTORY_BASELINE, "wrong inventory base")
    require(packet["report_path"] == "full/docs/rights/SECONDARY_CACHES.md", "wrong report")
    require(packet["inventory_category"] == CATEGORY, "wrong category")
    require(packet["overall_status"] == "BLOCK", "overall status must remain BLOCK")
    require(packet["category_status_changed"] is False, "category reclassification is unsupported")
    require(packet["legal_clearance_claimed"] is False, "legal clearance cannot be claimed")
    validate_timestamp(packet["research_window_utc"]["started_at"])
    validate_timestamp(packet["research_window_utc"]["last_direct_retrieval_at"])
    require(packet["research_window_utc"]["started_at"] <= packet["research_window_utc"]["last_direct_retrieval_at"], "retrieval window is reversed")

    methods = packet["method_and_limits"]
    for field in (
        "externalWrites", "browserUsed", "buildOrRenderingRun", "fullTestSuiteRun",
        "rawWebEvidenceCommitted", "failedRequestsRetried", "currentWikipediaBodyRetrieved",
        "stopConditionEncountered", "http401Or429Or5xxObserved",
    ):
        require(methods[field] is False, f"{field} must remain false")
    require(methods["networkAccessPerformed"] is True, "actual read-only retrieval must be recorded")
    scope = packet["scope"]
    require(scope["production_json_modified"] is False, "production JSON is outside scope")
    require(scope["shared_or_protected_docs_modified"] is False, "shared/protected docs are outside scope")
    require(set(scope["excluded_completed_lanes"]) == {"datav-rights", "nbs-rights", "noaa-usgs", "usaciv-media"}, "completed lanes must stay excluded")

    attempts = packet["retrieval_attempts"]
    require(len(attempts) == 23, "unexpected retrieval attempt count")
    require(len({row["id"] for row in attempts}) == len(attempts), "duplicate retrieval attempt id")
    for row in attempts:
        require(row["route"] in {"direct_curl", "web_fetch", "web_search"}, "unexpected route")
        require(row["outcome"] in {"retrieved", "http_403", "transport_error", "address_block", "provider_error"}, "unexpected retrieval outcome")
        require(row["exact_url"].startswith(("https://", "http://")), "attempt lacks exact URL")
        if row["route"] == "direct_curl":
            validate_timestamp(row["started_at"])
            validate_timestamp(row["ended_at"])
            require(row["started_at"] <= row["ended_at"], "direct retrieval time is reversed")
            require(row["http_status"] not in {401, 429} and not 500 <= row["http_status"] <= 599, "stop-condition HTTP status was recorded")
        else:
            require(row["attempted_at"] is None, "do not invent tool attempt time")
            require(row["http_status"] is None, "failed tool route cannot acquire HTTP status")
        if row["outcome"] != "retrieved":
            require(row["short_quote"] is None, "failed retrieval cannot supply a quotation")
            require(bool(row["error"]), "failed retrieval needs its actual error")

    responses = packet["direct_responses"]
    response_ids = {row["id"] for row in responses}
    require(len(responses) == 15 and len(response_ids) == 15, "direct response set is incomplete")
    require({row["response_id"] for row in attempts if row["route"] == "direct_curl"} == response_ids, "direct attempts and responses disagree")
    for row in responses:
        validate_timestamp(row["started_at"])
        validate_timestamp(row["ended_at"])
        if row["retrieval_status"] != "retrieved":
            require(row["short_quote"] is None and row["rights_content_used"] is False, "error response cannot become rights evidence")
        if row["raw_evidence"] is not None:
            require(re.fullmatch(r"[0-9a-f]{64}", row["raw_evidence"]["body_sha256"]) is not None, "raw body hash malformed")

    require(packet["current_primary_terms_retrieved"] is True, "MOE current statement was actually retrieved")
    require(packet["current_primary_terms_count"] == 1, "only one dedicated current terms page was retrieved")
    require(packet["current_primary_terms_response_ids"] == ["moe-website-statement"], "wrong current terms response")
    require(packet["written_permission_present"] is False, "no written permission was obtained")

    frozen = packet["frozen_sources"]
    frozen_ids = {row["id"] for row in frozen}
    require(len(frozen) == 9 and len(frozen_ids) == 9, "frozen source set is incomplete")
    for row in frozen:
        require(re.fullmatch(r"[0-9a-f]{64}", row["sha256"]) is not None, "frozen hash malformed")
        if row["id"] in EXPECTED_CURRENT_IDENTICAL:
            require(row["current_byte_identical"] is True, "expected current/frozen byte identity")
            require(row["current_response_id"] == EXPECTED_CURRENT_IDENTICAL[row["id"]], "wrong current identity response")
        else:
            require(row["current_byte_identical"] is not True, "unretrieved current content cannot be called identical")

    decisions = packet["source_decisions"]
    require(len(decisions) == len(EXPECTED_SOURCE_STATUSES), "source decision set is incomplete")
    require({row["id"] for row in decisions} == set(EXPECTED_SOURCE_STATUSES), "source decision ids differ")
    require(scope["included_source_ids"] == [row["id"] for row in decisions], "scope and source decisions disagree")
    for source in decisions:
        source_id = source["id"]
        require(source["status"] == EXPECTED_SOURCE_STATUSES[source_id], f"wrong source status: {source_id}")
        require(source["upstream_rights_cleared"] is False, "no source may claim blanket upstream clearance")
        require(source["exact_urls"] and source["retrieval_status"] and source["short_quote"], "source lacks URL/status/quote")
        require(set(source["current_response_ids"]) <= response_ids, "source cites unknown current response")
        require(set(source["frozen_source_ids"]) <= frozen_ids, "source cites unknown frozen source")
        require(bool(source["decision_scope"].strip()), "source decision lacks narrow scope")
        actual_materials = {row["id"]: row["status"] for row in source["materials"]}
        require(actual_materials == EXPECTED_MATERIAL_STATUSES[source_id], f"material decisions differ for {source_id}")
        for row in source["materials"]:
            require(row["scope"].strip() and row["reason"].strip(), "material decision lacks scope/reason")
            permission = row["explicit_applicable_permission"]
            if row["status"] == "ALLOW":
                require(source_id.startswith("wikipedia-"), "only scoped Wikipedia text is ALLOW")
                validate_permission(permission, row["id"])
                require(len(row["conditions"]) == 4, "Wikipedia text conditions are incomplete")
            else:
                require(permission is None, "REVIEW/BLOCK cannot hide an unvalidated permission")

    aggregate = packet["aggregate_inventory"]
    require(aggregate["existingStatus"] == aggregate["newStatus"] == "BLOCK", "aggregate category changed")
    require(aggregate["changed"] is False and aggregate["publicCategoryCountsChanged"] is False, "aggregate counts must not change")
    require(aggregate["counts"] == {"ALLOW_BY_EXPLICIT_EVIDENCE": 6, "REVIEW": 2, "BLOCK": 6}, "wrong aggregate counts")
    require(len(packet["blockers"]) == 6, "blocker set incomplete")
    require(all(row["status"] == "BLOCK" and row["detail"].strip() for row in packet["blockers"]), "invalid blocker")


class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.ignored = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style"}:
            self.ignored += 1

    def handle_endtag(self, tag):
        if tag in {"script", "style"} and self.ignored:
            self.ignored -= 1

    def handle_data(self, data):
        if not self.ignored:
            self.parts.append(data)


def normalized_visible_text(data: bytes) -> str:
    parser = VisibleText()
    parser.feed(html.unescape(data.decode("utf-8", "replace")))
    return re.sub(r"\s+", " ", "".join(parser.parts))


class ReportTests(unittest.TestCase):
    def test_fixed_baselines_category_and_no_clearance(self):
        for value in (FIXED_BASE, INVENTORY_BASELINE, CATEGORY):
            self.assertIn(value, REPORT)
        self.assertIn("**BLOCK, unchanged**", REPORT)
        self.assertIn("6 ALLOW_BY_EXPLICIT_EVIDENCE / 2 REVIEW / 6 BLOCK", REPORT)
        self.assertIn("Legal clearance claimed: **no**", REPORT)
        self.assertIn("不是法律意见", REPORT)
        self.assertIn("不改变生产文件", REPORT)

    def test_current_window_successes_and_failures_are_honest(self):
        self.assertIn("2026-12-05T14:00:55Z–2026-12-05T14:02:48Z", REPORT)
        self.assertIn("403 Forbidden", REPORT)
        self.assertIn("curl exit 35 / `SSL_ERROR_SYSCALL`", REPORT)
        self.assertIn("地址防护阻断", REPORT)
        self.assertIn("未出现 HTTP 401、429 或 5xx", REPORT)
        self.assertIn("403 或传输失败也不构成拒绝授权的法律结论", REPORT)
        self.assertIn("未使用浏览器", REPORT)

    def test_all_assigned_exact_source_urls_are_visible(self):
        for url in (
            "https://yss.mof.gov.cn/2025zyjs/202609/t20260916_3997526.htm",
            "https://www.caac.gov.cn/XXGK/XXGK/TJSJ/202503/P020250314353470214193.xlsx",
            "https://www.caac.gov.cn/index.html",
            "https://www.mca.gov.cn/mzsj/xzqh/2023/202301xzqh.html",
            "https://www.mca.gov.cn/",
            "http://www.moe.gov.cn/jyb_xxgk/s5743/s5744/A03/202606/W020260618416094865984.xls",
            "http://www.moe.gov.cn/jyb_xxgk/s5743/s5744/A03/202606/W020260618307096079727.xls",
            "https://www.moe.gov.cn/jyb_sy/s3634/201005/t20100504_87292.html",
            "https://www.moe.gov.cn/srcsite/A22/s7065/202202/t20220211_598710.html",
            "http://www.moe.gov.cn/srcsite/A22/s7065/202202/W020220214318455516037.pdf",
            "https://www.mva.gov.cn/sy/zzxc/202408/t20240823_440196.html",
            "https://en.wikipedia.org/wiki/List_of_Chinese_administrative_divisions_by_GDP",
            "https://en.wikipedia.org/wiki/List_of_Chinese_administrative_divisions_by_population",
            "https://creativecommons.org/licenses/by-sa/4.0/deed.en",
        ):
            with self.subTest(url=url):
                self.assertIn(url, REPORT)

    def test_current_primary_quotes_and_hashes_are_visible(self):
        for quote in (
            "版权所有，如需转载，请注明来源",
            "版权所有：中国民用航空局",
            "版权所有：中华人民共和国民政部",
            MOE_QUOTE,
            "版权所有：中华人民共和国教育部",
            WIKI_QUOTE,
        ):
            with self.subTest(quote=quote):
                self.assertIn(quote, REPORT)
        for digest in (
            "90c39a19a14d533b27c1104531f246749cac67853f4a22eef147e789965dacec",
            "aaea12704f7983d1e7aa378acadefd6036176a27ed0929caf3e6cca8f14357d1",
            "4909c8bc2384429a5da76c954c13bc3c7dec4bf2153b4a6dabaf0d1ce332771f",
            "c7ea1aa5a5bcab989316891f10b992048d8cbd3ca7c36718299809636b2b8148",
            "de9af839cd40a65a69451fc0e265a1bdf1d54e520764f38e293a871337b3fc8c",
            "cfb7b48f880902d0e4d8e83fe66cc64795aced5ea31073b268a5db46f3a30fd7",
        ):
            self.assertIn(digest, REPORT)

    def test_each_source_has_a_scoped_decision(self):
        for heading in (
            "MOF — `mof-defence-2025`：REVIEW",
            "CAAC — `caac-2024`：BLOCK",
            "MCA — `mca-2023-codes`：BLOCK",
            "MOE 2026 高校名单 — `moe-2026-lists`：BLOCK",
            "MOE 等第二轮“双一流” — `moe-double-first-class-2022`：BLOCK",
            "MVA — `mva-veterans-2024`：BLOCK",
            "Wikipedia GDP — `wikipedia-gdp-page-text`：ALLOW",
            "Wikipedia population — `wikipedia-population-page-text`：ALLOW",
        ):
            self.assertIn(heading, REPORT)
        self.assertIn("署名声明不自动允许修改或数据库再分发", REPORT)
        self.assertIn("当前新条款支持维持而非放宽原判", REPORT)

    def test_facts_text_modification_and_bulk_are_not_conflated(self):
        for text in (
            "孤立事实或数值与整页/整表再分发是不同问题",
            "不把“事实”标签当作自动许可",
            "各官方来源孤立、准确署名的事实/数值",
            "修改/重构表格、抽取值数据库、生产 JSON",
            "原始 HTML/XLS/XLSX/PDF、整页/整表与批量数据库",
        ):
            self.assertIn(text, REPORT)

    def test_wikipedia_allow_is_conditional_and_cannot_launder_upstream(self):
        self.assertGreaterEqual(REPORT.count("ALLOW, conditional"), 3)
        for text in (
            "保留适当署名与页面/许可链接",
            "标明修改",
            "share-alike",
            "additional terms",
            "CC BY-SA 不能洗涤上游 NBS 权利",
            "CC BY-SA 不能洗涤上游人口普查权利",
            "抽取整表、修改/批量数据库及混合生产派生 **BLOCK**",
        ):
            self.assertIn(text, REPORT)

    def test_mva_css_is_not_a_content_license(self):
        self.assertIn("来源：《中国退役军人》杂志2024年08期", REPORT)
        self.assertIn("License: none (public domain)", REPORT)
        self.assertIn("CSS reset 的 public-domain 字样洗涤为 MVA 内容授权", REPORT)
        self.assertIn("文章、杂志来源内容、全国约数及派生生产值均 **BLOCK**", REPORT)

    def test_no_internal_machine_paths_or_secret_shapes(self):
        for value in ("/home/", "/Users/", ".openclaw", "workspace/projects", "workspace/outputs"):
            self.assertNotIn(value, REPORT)
        for pattern in (
            r"ghp_[A-Za-z0-9]{20,}",
            r"github_pat_[A-Za-z0-9_]{20,}",
            r"AKIA[0-9A-Z]{16}",
            r"(?i)(?:token|password|secret)\s*[:=]\s*['\"][^'\"]+['\"]",
        ):
            self.assertNotRegex(REPORT, pattern)


@unittest.skipUnless(EVIDENCE_PATH, f"set {EVIDENCE_ENV} to validate external evidence")
class ExternalEvidenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.evidence_path = Path(EVIDENCE_PATH).resolve()
        cls.evidence_root = cls.evidence_path.parent
        cls.evidence = json.loads(cls.evidence_path.read_text(encoding="utf-8"))
        cls.responses = {row["id"]: row for row in cls.evidence["direct_responses"]}
        cls.sources = {row["id"]: row for row in cls.evidence["source_decisions"]}
        cls.frozen = {row["id"]: row for row in cls.evidence["frozen_sources"]}

    def assert_raw_response_valid(self, response):
        raw = response["raw_evidence"]
        if raw is None:
            self.assertEqual("transport_error", response["retrieval_status"])
            return
        body_path = (self.evidence_root / raw["body"]).resolve()
        headers_path = (self.evidence_root / raw["headers"]).resolve()
        for path in (body_path, headers_path):
            self.assertTrue(path.is_relative_to(self.evidence_root))
            self.assertTrue(path.is_file())
        body = body_path.read_bytes()
        self.assertEqual(len(body), raw["body_bytes"])
        self.assertEqual(hashlib.sha256(body).hexdigest(), raw["body_sha256"])
        if response["http_status"]:
            headers = headers_path.read_text(encoding="iso-8859-1")
            statuses = re.findall(r"HTTP/\S+\s+(\d+)", headers)
            self.assertTrue(statuses)
            self.assertEqual(response["http_status"], int(statuses[-1]))

    def test_complete_schema_scoped_decisions_and_blockers(self):
        validate_evidence(self.evidence)
        self.assertEqual(8, len(self.sources))
        self.assertEqual(15, len(self.responses))
        self.assertEqual(23, len(self.evidence["retrieval_attempts"]))
        self.assertEqual(6, len(self.evidence["blockers"]))

    def test_raw_response_hashes_bytes_and_http_statuses(self):
        for response in self.responses.values():
            with self.subTest(response=response["id"]):
                self.assert_raw_response_valid(response)
        self.assertEqual(11, sum(row["http_status"] == 200 for row in self.responses.values()))
        self.assertEqual(3, sum(row["http_status"] == 403 for row in self.responses.values()))
        self.assertEqual(35, self.responses["wikipedia-gdp-page"]["transport_exit_code"])

    def test_current_primary_quotes_occur_in_actual_visible_text(self):
        expected = {
            "mof-page": "版权所有，如需转载，请注明来源",
            "caac-index": "版权所有：中国民用航空局",
            "mca-home": "版权所有：中华人民共和国民政部",
            "moe-website-statement": MOE_QUOTE,
            "double-first-class-page": "版权所有：中华人民共和国教育部",
        }
        self.assertEqual(expected, {key: row["short_quote"] for key, row in self.responses.items() if row["short_quote"]})
        for identifier, quote in expected.items():
            with self.subTest(response=identifier):
                raw = self.responses[identifier]["raw_evidence"]
                body = (self.evidence_root / raw["body"]).read_bytes()
                self.assertIn(re.sub(r"\s+", " ", quote), normalized_visible_text(body))

    def test_frozen_artifacts_match_fixed_base_and_current_identity(self):
        for identifier, item in self.frozen.items():
            with self.subTest(frozen=identifier):
                fixed = subprocess.check_output(["git", "show", f"{FIXED_BASE}:{item['path']}"], cwd=ROOT)
                self.assertEqual(len(fixed), item["bytes"])
                self.assertEqual(hashlib.sha256(fixed).hexdigest(), item["sha256"])
                if identifier in EXPECTED_CURRENT_IDENTICAL:
                    response = self.responses[item["current_response_id"]]
                    current = (self.evidence_root / response["raw_evidence"]["body"]).read_bytes()
                    self.assertEqual(fixed, current)
                    self.assertTrue(item["current_byte_identical"])
        self.assertIsNone(self.frozen["mva-frozen"]["current_byte_identical"])
        self.assertIsNone(self.frozen["wikipedia-gdp-frozen"]["current_byte_identical"])
        self.assertIsNone(self.frozen["wikipedia-population-frozen"]["current_byte_identical"])

    def test_wikipedia_frozen_pages_contain_license_link_and_visible_quote(self):
        for identifier in ("wikipedia-gdp-frozen", "wikipedia-population-frozen"):
            with self.subTest(frozen=identifier):
                body = subprocess.check_output(["git", "show", f"{FIXED_BASE}:{self.frozen[identifier]['path']}"], cwd=ROOT)
                text = body.decode("utf-8")
                self.assertIn('<link rel="license" href="https://creativecommons.org/licenses/by-sa/4.0/deed.en">', text)
                self.assertIn(WIKI_QUOTE, normalized_visible_text(body))

    def test_failed_routes_have_no_source_quotes_or_invented_times(self):
        failed = [row for row in self.evidence["retrieval_attempts"] if row["outcome"] != "retrieved"]
        self.assertEqual(12, len(failed))
        for row in failed:
            self.assertIsNone(row["short_quote"])
            self.assertTrue(row["error"])
            if row["route"] != "direct_curl":
                self.assertIsNone(row["attempted_at"])
                self.assertIn("no per-attempt time is invented", row["timestamp_note"])
        self.assertFalse(self.evidence["method_and_limits"]["http401Or429Or5xxObserved"])

    def test_only_two_wikipedia_text_materials_are_allow(self):
        allowed = []
        for source in self.sources.values():
            for item in source["materials"]:
                if item["status"] == "ALLOW":
                    allowed.append((source["id"], item))
        self.assertEqual(2, len(allowed))
        for source_id, item in allowed:
            self.assertTrue(source_id.startswith("wikipedia-"))
            self.assertEqual("applicable_page_text", item["id"])
            validate_permission(item["explicit_applicable_permission"], item["id"])
            self.assertFalse(item["explicit_applicable_permission"]["upstream_rights_cleared"])

    def test_mof_moe_and_mva_limits_cannot_be_broadened(self):
        mof = self.sources["mof-defence-2025"]["materials"]
        self.assertEqual("BLOCK", next(row["status"] for row in mof if row["id"] == "modified_tables_and_bulk_derivatives"))
        for source_id in ("caac-2024", "mca-2023-codes", "moe-2026-lists", "moe-double-first-class-2022"):
            self.assertEqual("BLOCK", self.sources[source_id]["status"])
        mva = self.sources["mva-veterans-2024"]["materials"]
        self.assertEqual("BLOCK", next(row["status"] for row in mva if row["id"] == "article_and_facts"))

    def test_failed_attempt_cannot_gain_a_quote(self):
        mutated = copy.deepcopy(self.evidence)
        failed = next(row for row in mutated["retrieval_attempts"] if row["outcome"] != "retrieved")
        failed["short_quote"] = "fabricated permission"
        with self.assertRaisesRegex(ValueError, "failed retrieval"):
            validate_evidence(mutated)

    def test_wikipedia_text_allow_requires_permission_and_conditions(self):
        for field in ("explicit_applicable_permission", "conditions"):
            with self.subTest(field=field):
                mutated = copy.deepcopy(self.evidence)
                source = next(row for row in mutated["source_decisions"] if row["id"] == "wikipedia-gdp-page-text")
                item = next(row for row in source["materials"] if row["id"] == "applicable_page_text")
                item[field] = None if field == "explicit_applicable_permission" else []
                with self.assertRaises(ValueError):
                    validate_evidence(mutated)

    def test_wikipedia_permission_cannot_cover_tables_or_clear_upstream(self):
        for mutation in ("table", "upstream"):
            with self.subTest(mutation=mutation):
                mutated = copy.deepcopy(self.evidence)
                source = next(row for row in mutated["source_decisions"] if row["id"] == "wikipedia-gdp-page-text")
                if mutation == "table":
                    item = next(row for row in source["materials"] if row["id"] == "extracted_tables_and_bulk_derivatives")
                    item["status"] = "ALLOW"
                    item["explicit_applicable_permission"] = copy.deepcopy(source["materials"][0]["explicit_applicable_permission"])
                else:
                    source["materials"][0]["explicit_applicable_permission"]["upstream_rights_cleared"] = True
                with self.assertRaises(ValueError):
                    validate_evidence(mutated)

    def test_mof_attribution_cannot_become_derivative_permission(self):
        mutated = copy.deepcopy(self.evidence)
        source = next(row for row in mutated["source_decisions"] if row["id"] == "mof-defence-2025")
        item = next(row for row in source["materials"] if row["id"] == "modified_tables_and_bulk_derivatives")
        item["status"] = "ALLOW"
        with self.assertRaisesRegex(ValueError, "material decisions differ"):
            validate_evidence(mutated)

    def test_overall_status_and_current_terms_flag_cannot_be_flipped(self):
        for field, value in (("overall_status", "ALLOW"), ("current_primary_terms_retrieved", False), ("category_status_changed", True)):
            with self.subTest(field=field):
                mutated = copy.deepcopy(self.evidence)
                mutated[field] = value
                with self.assertRaises(ValueError):
                    validate_evidence(mutated)

    def test_raw_hash_mutation_is_rejected(self):
        mutated = copy.deepcopy(self.responses["mof-page"])
        mutated["raw_evidence"]["body_sha256"] = "0" * 64
        with self.assertRaises(AssertionError):
            self.assert_raw_response_valid(mutated)


if __name__ == "__main__":
    unittest.main()
