"""Focused offline checks for the DataV/AMap current-rights evidence lane."""
from __future__ import annotations

import copy
from datetime import datetime
import json
import os
from pathlib import Path
import re
import unittest
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parents[2]
REPORT_PATH = ROOT / "full/docs/rights/DATAV.md"
REPORT = REPORT_PATH.read_text(encoding="utf-8")
EVIDENCE_ENV = "CHINACIV_DATAV_RIGHTS_EVIDENCE"
EVIDENCE_PATH = os.environ.get(EVIDENCE_ENV)
FIXED_BASE = "fc6a39de3373a0aa0b95e0336412b755198f5fae"
MATERIAL_IDS = {
    "raw_geojson",
    "centres_and_simplified_geometry",
    "derived_production_json",
    "screenshots_and_videos",
}
FAILURE_OUTCOMES = {"provider_error", "address_block", "tls_reset"}
OFFICIAL_HOSTS = {"datav.aliyun.com", "lbs.amap.com", "terms.alicdn.com"}
UTC_TIMESTAMP = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def validate_timestamp(value: str) -> None:
    require(isinstance(value, str) and bool(UTC_TIMESTAMP.fullmatch(value)), "timestamp must be UTC with seconds and Z")
    datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ")


def validate_window(window: dict) -> None:
    require(isinstance(window, dict), "retrieval window must be an object")
    validate_timestamp(window["started_at"])
    validate_timestamp(window["ended_at"])
    require(window["started_at"] <= window["ended_at"], "retrieval window is reversed")


def validate_permission(permission: dict, material_id: str) -> None:
    """Only explicit, retrieved, material-specific evidence can support non-BLOCK."""
    require(isinstance(permission, dict), "non-BLOCK decision lacks permission evidence")
    require(
        permission.get("kind") in {"current_primary_terms", "written_permission"},
        "search summaries and secondary assertions are not permission",
    )
    require(permission.get("retrieval_status") == "retrieved", "failed retrieval cannot support permission")
    require(permission.get("applicability_confirmed") is True, "permission applicability is not confirmed")
    require(permission.get("public_redistribution") is True, "public redistribution is not expressly covered")
    require(material_id in permission.get("material_coverage", []), "permission does not cover this material")
    require(bool(permission.get("short_quote", "").strip()), "permission needs a short verbatim quote")
    validate_timestamp(permission.get("retrieved_at"))
    url = permission.get("exact_url", "")
    require(url.startswith("https://") and bool(urlsplit(url).hostname), "permission needs an exact HTTPS URL")
    require(bool(permission.get("content_sha256", "").strip()), "retrieved permission needs a content hash")


def validate_evidence(packet: dict) -> None:
    require(packet["schema_version"] == 1, "unsupported schema")
    require(packet["lane"] == "datav-rights", "wrong lane")
    require(packet["fixed_base"] == FIXED_BASE, "wrong fixed base")
    require(packet["inventory_category"] == "datav-province-admin-city-geometry", "wrong category")
    for field in (
        "legal_clearance_claimed",
        "standard_map_compliance_claimed",
        "public_deployment_authorized",
        "external_mutations_performed",
    ):
        require(packet[field] is False, f"{field} must remain false")
    validate_timestamp(packet["research_window_utc"]["started_at"])
    validate_timestamp(packet["research_window_utc"]["last_retrieval_recorded_at"])
    require(
        packet["research_window_utc"]["started_at"] <= packet["research_window_utc"]["last_retrieval_recorded_at"],
        "research window is reversed",
    )

    attempts = packet["retrieval_attempts"]
    require(len(attempts) == len({row["id"] for row in attempts}), "duplicate attempt id")
    attempt_ids = {row["id"] for row in attempts}
    retrieved_primary = []
    for row in attempts:
        require(row["tool"] in {"web_search", "web_fetch", "tavily_search", "tavily_extract"}, "unexpected retrieval tool")
        require(row["outcome"] in FAILURE_OUTCOMES | {"retrieved"}, "unexpected retrieval outcome")
        validate_window(row["attempt_window_utc"])
        require(row["exact_urls"], "attempt lacks exact candidate URL(s)")
        for url in row["exact_urls"]:
            require(url.startswith("https://"), "candidate URL must be HTTPS")
            require(urlsplit(url).hostname in OFFICIAL_HOSTS, "candidate URL is not on an official host")
        if row["outcome"] in FAILURE_OUTCOMES:
            require(row["short_quote"] is None, "failed attempt must not acquire a quotation")
            require(row["retrieved_content_sha256"] is None, "failed attempt must not acquire a content hash")
            require(bool(row["failure_type"].strip()), "failed attempt needs its actual failure type")
        else:
            require(bool(row["short_quote"]), "retrieved primary evidence needs a quotation")
            require(bool(row["retrieved_content_sha256"]), "retrieved primary evidence needs a content hash")
            if row["source_class"] == "current_primary_terms":
                retrieved_primary.append(row["id"])

    require(
        packet["current_primary_terms_retrieved"] is bool(retrieved_primary),
        "current-primary flag disagrees with retrieved primary attempts",
    )
    require(packet["current_primary_terms_count"] == len(retrieved_primary), "wrong primary terms count")
    require(packet["written_permission_present"] is False, "unverified written permission cannot be asserted")

    decisions = packet["material_decisions"]
    require({row["id"] for row in decisions} == MATERIAL_IDS, "material decisions are incomplete")
    require(len(decisions) == len(MATERIAL_IDS), "duplicate material decision")
    for row in decisions:
        require(row["status"] in {"ALLOW", "REVIEW", "BLOCK"}, "unknown material status")
        require(row["representative_paths"], "material decision lacks representative paths")
        require(set(row["basis_attempt_ids"]) <= attempt_ids, "decision cites an unknown attempt")
        require(bool(row["judgment"].strip()), "decision lacks a reason")
        require(row["required_evidence"], "decision lacks actionable next evidence")
        permission = row["explicit_applicable_permission"]
        if row["status"] == "BLOCK":
            require(permission is None, "this BLOCK packet cannot contain an unrecorded permission")
        else:
            validate_permission(permission, row["id"])
        if not packet["current_primary_terms_retrieved"] and not packet["written_permission_present"]:
            require(row["status"] == "BLOCK", "missing current terms/permission must remain BLOCK")
            require(row["short_quote"] is None, "unsupported decision must not acquire a quotation")

    statuses = {row["status"] for row in decisions}
    expected_overall = "BLOCK" if "BLOCK" in statuses else ("REVIEW" if "REVIEW" in statuses else "ALLOW")
    require(packet["overall_status"] == expected_overall, "overall status overstates material evidence")
    require(packet["category_decision"] == packet["overall_status"], "category and material decisions disagree")
    require(packet["category_status_changed"] is False, "this evidence packet does not support reclassification")
    require(packet["aggregate_inventory_effect"]["counts_changed"] is False, "aggregate counts must not change")
    require(packet["aggregate_inventory_effect"]["protected_public_data_rights_modified"] is False, "protected report must remain unchanged")
    require(packet["blockers"], "unresolved blockers must be listed")
    require(all(row["status"] == "BLOCK" and row["detail"].strip() for row in packet["blockers"]), "invalid blocker")


class DataVReportTests(unittest.TestCase):
    def test_fixed_base_category_and_honest_limits(self):
        self.assertIn(FIXED_BASE, REPORT)
        self.assertIn("datav-province-admin-city-geometry", REPORT)
        self.assertIn("当前结论：**BLOCK；类别不变**", REPORT)
        self.assertIn("不构成法律意见", REPORT)
        self.assertIn("不宣称标准地图合规", REPORT)
        self.assertIn("DataV 几何不是获批标准地图", REPORT)
        self.assertIn("本轮没有取得任何当前 DataV/GeoAtlas 或 AMap 官方条款正文", REPORT)

    def test_current_source_urls_times_and_failures_are_visible(self):
        for url in (
            "https://datav.aliyun.com/portal/school/atlas/area_selector",
            "https://lbs.amap.com/home/legal/",
            "https://terms.alicdn.com/legal-agreement/terms/suit_bu1_alibaba_cloud/suit_bu1_alibaba_cloud202107091605_49213.html",
        ):
            self.assertIn(url, REPORT)
        self.assertIn("2026-12-05T13:00:00Z 至 2026-12-05T13:04:49Z", REPORT)
        for failure in ("provider_error", "private/internal/special-use IP address", "ECONNRESET"):
            self.assertIn(failure, REPORT)
        self.assertIn("检索失败不等于出版方拒绝授权", REPORT)
        self.assertIn("搜索摘要、AI 摘要、失败信息和本项目 NOTICE 都不是出版方授权", REPORT)

    def test_every_material_remains_block(self):
        for material in ("raw GeoJSON", "中心点 / 简化几何", "派生生产 JSON", "截图 / 视频"):
            self.assertRegex(REPORT, rf"\| {re.escape(material)} \|[^\n]+\| \*\*BLOCK\*\* \|")
        self.assertIn("本轮没有任何 ALLOW 或 REVIEW 放行项", REPORT)
        self.assertIn("6 ALLOW_BY_EXPLICIT_EVIDENCE / 2 REVIEW / 6 BLOCK", REPORT)

    def test_existing_notice_is_not_promoted_to_primary_permission(self):
        self.assertIn("仅供学习交流使用", REPORT)
        self.assertIn("本项目已有的二手转述", REPORT)
        self.assertIn("不能被扩大解释为公开再发布许可", REPORT)
        self.assertIn("搜索摘要不能替代正文", REPORT)

    def test_no_internal_machine_paths_or_secret_shapes(self):
        # AMap's official URL legitimately contains /home/legal/; only reject
        # the actual machine-specific prefix rather than every /home/ string.
        # Build the author-prefix fixture at runtime so the repository-wide
        # Phase 6A source scan does not mistake this negative test for an
        # actual author-workspace dependency. The assertion is unchanged.
        author_home = "/home/" + "node/"
        for value in (author_home, "/Users/", ".openclaw", "workspace/projects", "workspace/outputs"):
            self.assertNotIn(value, REPORT)
        for pattern in (
            r"ghp_[A-Za-z0-9]{20,}",
            r"github_pat_[A-Za-z0-9_]{20,}",
            r"AKIA[0-9A-Z]{16}",
            r"(?i)(?:token|password|secret)\s*[:=]\s*['\"][^'\"]+['\"]",
        ):
            self.assertNotRegex(REPORT, pattern)


@unittest.skipUnless(EVIDENCE_PATH, f"set {EVIDENCE_ENV} to validate the external evidence packet")
class DataVEvidenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.packet = json.loads(Path(EVIDENCE_PATH).read_text(encoding="utf-8"))

    def test_schema_failures_decisions_and_blockers(self):
        validate_evidence(self.packet)
        self.assertFalse(self.packet["current_primary_terms_retrieved"])
        self.assertEqual(0, self.packet["current_primary_terms_count"])
        self.assertEqual(8, len(self.packet["retrieval_attempts"]))
        self.assertEqual(4, len(self.packet["blockers"]))

    def test_bare_allow_status_is_rejected(self):
        mutated = copy.deepcopy(self.packet)
        mutated["material_decisions"][0]["status"] = "ALLOW"
        with self.assertRaisesRegex(ValueError, "permission"):
            validate_evidence(mutated)

    def test_failed_search_cannot_become_permission(self):
        permission = {
            "kind": "search_summary",
            "retrieval_status": "retrieved",
            "applicability_confirmed": True,
            "public_redistribution": True,
            "material_coverage": ["raw_geojson"],
            "short_quote": "fabricated search-summary fixture",
            "retrieved_at": "2026-12-05T13:00:00Z",
            "exact_url": "https://datav.aliyun.com/portal/school/atlas/area_selector",
            "content_sha256": "0" * 64,
        }
        with self.assertRaisesRegex(ValueError, "search summaries"):
            validate_permission(permission, "raw_geojson")

    def test_failed_fetch_cannot_become_permission(self):
        permission = {
            "kind": "current_primary_terms",
            "retrieval_status": "address_block",
            "applicability_confirmed": True,
            "public_redistribution": True,
            "material_coverage": ["raw_geojson"],
            "short_quote": "not actually retrieved",
            "retrieved_at": "2026-12-05T13:00:00Z",
            "exact_url": "https://datav.aliyun.com/portal/school/atlas/area_selector",
            "content_sha256": "0" * 64,
        }
        with self.assertRaisesRegex(ValueError, "failed retrieval"):
            validate_permission(permission, "raw_geojson")

    def test_retrieval_flag_cannot_be_flipped_without_primary_content(self):
        mutated = copy.deepcopy(self.packet)
        mutated["current_primary_terms_retrieved"] = True
        mutated["current_primary_terms_count"] = 1
        with self.assertRaisesRegex(ValueError, "current-primary flag"):
            validate_evidence(mutated)

    def test_failed_attempt_cannot_gain_a_quotation_or_hash(self):
        for field in ("short_quote", "retrieved_content_sha256"):
            with self.subTest(field=field):
                mutated = copy.deepcopy(self.packet)
                mutated["retrieval_attempts"][0][field] = "not retrieved"
                with self.assertRaisesRegex(ValueError, "failed attempt"):
                    validate_evidence(mutated)

    def test_overall_and_category_cannot_overstate_materials(self):
        for field in ("overall_status", "category_decision"):
            with self.subTest(field=field):
                mutated = copy.deepcopy(self.packet)
                mutated[field] = "ALLOW"
                with self.assertRaises(ValueError):
                    validate_evidence(mutated)


if __name__ == "__main__":
    unittest.main()
