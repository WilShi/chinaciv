import collections
import hashlib
import html
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import subprocess
import unittest


ROOT = Path(__file__).resolve().parents[2]
REPORT_PATH = ROOT / "full/docs/rights/NBS_OFFICIAL_IMAGERY.md"
REPORT = REPORT_PATH.read_text(encoding="utf-8")
EVIDENCE_ENV = "CHINACIV_NBS_RIGHTS_EVIDENCE"
EVIDENCE_PATH = os.environ.get(EVIDENCE_ENV)
BASELINE = "fc6a39de3373a0aa0b95e0336412b755198f5fae"
PUBLIC_INVENTORY_BASELINE = "96df2815828b26f44b8d8c5721b3a2c052b61187"
TERMS_SHA256 = "fcb330d080046d9700e53c9a6416b3a97ca52a5cea770e7d467c2ea98589b5fe"
COPYRIGHT_SHA256 = "bbd3d2b64aedfb78e0839e9e1ee07ead527774a4785bf1d341b783d3ba30f917"
NBS_QUOTES = [
    "转载或引用本网内容，务必在显著位置注明转自（或引自）国家统计局网站（或中国统计信息网）字样，并标明本网网址：www.stats.gov.cn。",
    "1.本网所有内容，未经注明，版权一律归国家统计局网站（中国统计信息网）所有。",
    "2.欢迎转载或引用本网所载内容，但以下内容除外：",
    "c.未由本网署名或本网引用、转载的他人作品等非本网版权内容；",
    "d.本网中特有的图形、标志、页面风格、编排方式、程序等；",
    "3.转载或引用本网内容必须是以新闻性或资料性公共免费信息为使用目的的合理、善意引用，不得对本网内容原意进行曲解、修改。",
    "d.擅自同意他人继续转载、引用本网内容；",
    "1.用户可以在本网站下载和使用国家统计局发布的统计数据；",
    "2.个人和组织机构应依法使用国家统计局网站发布的统计数据；",
]
YEARBOOK_TABLES = {
    "C02-05", "C03-09", "C04-03", "C06-18", "C16-13", "C16-25",
    "C20-07", "C21-14", "C22-03", "C23-25", "C25-02",
}
CENSUS_ACCEPTED = {"A0105", "A0106", "A0701", "fu0101", "fu0103"}
CENSUS_REJECTED = {"A0103", "B0404", "B0406"}
PRODUCTION_PATHS = {
    "full/web/data/states.json",
    "full/web/data/nation.json",
    "full/web/data/citizens.json",
    "full/web/data/cities.json",
    "full/web/data/districts.json",
    "full/web/data/infrastructure.json",
    "full/web/data/military.json",
    "full/web/data/lenses.json",
}
MEDIA_EXAMPLES = {
    "docs/media/showcase/07-city-compare.jpg",
    "docs/media/showcase/08-city-citizens-census.jpg",
    "docs/media/showcase/09-city-citizens-null.jpg",
    "docs/media/showcase/11-explorer-scatter.jpg",
    "docs/media/showcase/13-almanac-yields.jpg",
    "docs/media/showcase/16-china-report-advisor.jpg",
}
EXPECTED_CLASSIFICATIONS = {
    "original-official-images": "BLOCK",
    "ocr-and-reviewed-transcriptions": "BLOCK",
    "isolated-facts-and-values": "REVIEW",
    "bulk-production-derivatives": "BLOCK",
    "media-display": "BLOCK",
}


def baseline_bytes(path):
    return subprocess.check_output(["git", "show", f"{BASELINE}:{path}"], cwd=ROOT)


def digest(data):
    return hashlib.sha256(data).hexdigest()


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
            value = re.sub(r"\s+", " ", data).strip()
            if value:
                self.parts.append(value)


class ReportTests(unittest.TestCase):
    def test_fixed_baseline_and_honest_aggregate_status(self):
        self.assertIn(BASELINE, REPORT)
        self.assertIn(PUBLIC_INVENTORY_BASELINE, REPORT)
        self.assertIn("**BLOCK, unchanged**", REPORT)
        self.assertIn("**0 ALLOW / 1 REVIEW / 4 BLOCK**", REPORT)
        self.assertIn("Legal clearance claimed: **no**", REPORT)
        self.assertIn("not legal advice", REPORT)
        self.assertIn("No category is ALLOW", REPORT)

    def test_current_terms_quotes_conditions_and_limits(self):
        self.assertIn("2026-12-05T13:03:43Z–2026-12-05T13:03:44Z", REPORT)
        self.assertIn(TERMS_SHA256, REPORT)
        self.assertIn("2022/09/02 17:13", REPORT)
        self.assertIn("the page states no timezone", REPORT)
        for quote in NBS_QUOTES:
            with self.subTest(quote=quote):
                self.assertIn(quote, REPORT)
        for phrase in (
            "not a named open licence",
            "third-party-content and specified graphic/layout exclusions",
            "does not expressly grant public redistribution",
            "not automatically reasonable quotation",
        ):
            self.assertIn(phrase, REPORT)

    def test_exact_publication_notices_and_publisher_failure(self):
        for url in (
            "https://www.stats.gov.cn/sj/ndsj/2025/indexch.htm",
            "https://www.stats.gov.cn/sj/ndsj/2025/notepyrightch.htm",
            "https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/indexch.htm",
            "https://www.stats.gov.cn/sj/pcsj/rkpc/7rp/zk/notepyrightc.htm",
        ):
            self.assertIn(url, REPORT)
        self.assertGreaterEqual(REPORT.count("©中国统计出版社"), 2)
        self.assertIn(COPYRIGHT_SHA256, REPORT)
        self.assertIn("byte-identical", REPORT)
        self.assertIn("**403 Forbidden**", REPORT)
        self.assertIn("Transport exit 0 is not represented as a successful rights-page retrieval", REPORT)
        self.assertIn("Blocked: resolves to private/internal/special-use IP address", REPORT)
        self.assertIn("No publisher contact, login, browser, external write, or broader crawl occurred", REPORT)

    def test_five_material_classes_remain_separate(self):
        for text in (
            "Original official JPG pages, including untracked cache files | **BLOCK**",
            "OCR text/JSON and reviewed CSV transcriptions | **BLOCK**",
            "Isolated, accurately attributed facts or numeric values | **REVIEW**",
            "Bulk production derivatives and per-cell series | **BLOCK**",
            "Screenshots, exported images, and video display | **BLOCK**",
        ):
            self.assertIn(text, REPORT)
        self.assertIn("must not silently clear the OCR, bulk JSON, imagery, media, repository history, or Release assets", REPORT)

    def test_exact_image_ocr_and_rejected_scope_is_visible(self):
        for table in sorted(YEARBOOK_TABLES | CENSUS_ACCEPTED | CENSUS_REJECTED):
            with self.subTest(table=table):
                self.assertIn(f"`{table}.jpg`", REPORT)
        for text in (
            "**19 source JPGs**",
            "None is tracked at the fixed baseline",
            "Sixteen images feed accepted reviewed tables",
            "**76 OCR files** = 19 images × original/enhanced × text/JSON",
            "**16 reviewed CSVs + 16 review JSON files**",
            "data/reviewed/nbs_gdp_2024.csv",
            "docs/NBS_GDP_2024_REVIEW.md",
            "union of those records",
        ):
            self.assertIn(text, REPORT)

    def test_complete_direct_production_lineage(self):
        for path in sorted(PRODUCTION_PATHS):
            with self.subTest(path=path):
                self.assertIn(f"`{path}`", REPORT)
        self.assertIn("12 NBS full-grid series", REPORT)
        self.assertIn("`world.json` has no NBS input", REPORT)
        self.assertIn("emits no NBS statistical field", REPORT)
        self.assertIn("eight production files", REPORT)

    def test_media_examples_are_not_exhaustive_or_new_clearance(self):
        for path in sorted(MEDIA_EXAMPLES):
            with self.subTest(path=path):
                self.assertIn(f"`{path}`", REPORT)
        self.assertIn("non-exhaustive example set", REPORT)
        self.assertIn("not a declaration that every other scene is NBS-free", REPORT)
        self.assertIn("No screenshot, rendering, browser, video, or media build was run", REPORT)

    def test_owner_decisions_and_external_evidence_boundary(self):
        for text in (
            "Publisher and work scope",
            "OCR/transcriptions",
            "Isolated facts",
            "Bulk derivatives",
            "Media and downstream reuse",
            "Final package",
            "Raw webpages and response headers remain external evidence, not repository assets",
            "No complete build, full test suite, browser, rendering, push, or external mutation was performed",
        ):
            self.assertIn(text, REPORT)
        for internal in ("/home/", "/Users/", ".openclaw", "workspace/projects", "workspace/outputs"):
            self.assertNotIn(internal, REPORT)


@unittest.skipUnless(EVIDENCE_PATH, f"set {EVIDENCE_ENV} to validate external evidence")
class ExternalEvidenceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.evidence_path = Path(EVIDENCE_PATH).resolve()
        cls.evidence_root = cls.evidence_path.parent
        cls.evidence = json.loads(cls.evidence_path.read_text(encoding="utf-8"))
        cls.sources = {item["id"]: item for item in cls.evidence["current_primary_sources"]}
        cls.images = cls.evidence["source_images"]
        cls.baseline_files = subprocess.check_output(
            ["git", "ls-tree", "-r", "--name-only", BASELINE], cwd=ROOT, text=True
        ).splitlines()
        cls.baseline_set = set(cls.baseline_files)

    def test_schema_baseline_aggregate_and_no_clearance(self):
        self.assertEqual(1, self.evidence["schema_version"])
        self.assertEqual("nbs-rights", self.evidence["lane"])
        self.assertEqual(BASELINE, self.evidence["fixed_baseline"])
        self.assertEqual("full/docs/rights/NBS_OFFICIAL_IMAGERY.md", self.evidence["report_path"])
        self.assertEqual("BLOCK", self.evidence["overall_status"])
        self.assertFalse(self.evidence["legal_clearance_claimed"])
        aggregate = self.evidence["aggregate_inventory"]
        self.assertEqual(PUBLIC_INVENTORY_BASELINE, aggregate["publicInventoryBaseline"])
        self.assertEqual("BLOCK", aggregate["existingStatus"])
        self.assertEqual("BLOCK", aggregate["newStatus"])
        self.assertFalse(aggregate["changed"])
        self.assertFalse(aggregate["publicCategoryCountsChanged"])
        limits = self.evidence["method_and_limits"]
        for key in ("externalWrites", "browserUsed", "buildOrRenderingRun", "rawWebEvidenceCommitted"):
            self.assertFalse(limits[key])

    def test_current_primary_source_metadata_and_exact_quotes(self):
        self.assertEqual(6, len(self.sources))
        terms = self.sources["nbs-service-terms"]
        self.assertEqual(200, terms["httpStatus"])
        self.assertEqual("2026-12-05T13:03:43Z", terms["startedAt"])
        self.assertEqual("2026-12-05T13:03:44Z", terms["endedAt"])
        self.assertEqual(127670, terms["bodyBytes"])
        self.assertEqual(TERMS_SHA256, terms["bodySha256"])
        self.assertEqual("服务条款", terms["title"])
        self.assertEqual("2022/09/02 17:13", terms["pageLocalTimestamp"])
        self.assertFalse(terms["pageTimezoneStated"])
        self.assertEqual(NBS_QUOTES, terms["verbatimQuotes"])
        for identifier in ("nbs-yearbook-copyright", "nbs-census-copyright"):
            with self.subTest(source=identifier):
                item = self.sources[identifier]
                self.assertEqual(200, item["httpStatus"])
                self.assertEqual(4150, item["bodyBytes"])
                self.assertEqual(COPYRIGHT_SHA256, item["bodySha256"])
                self.assertEqual(["©中国统计出版社"], item["verbatimQuotes"])
        self.assertEqual(
            self.sources["nbs-yearbook-index"]["linkedCopyrightUrl"],
            self.sources["nbs-yearbook-copyright"]["url"],
        )
        self.assertEqual(
            self.sources["nbs-census-index"]["linkedCopyrightUrl"],
            self.sources["nbs-census-copyright"]["url"],
        )
        press = self.sources["china-statistics-press-home"]
        self.assertEqual(403, press["httpStatus"])
        self.assertEqual(0, press["transportExitCode"])
        self.assertEqual([], press["verbatimQuotes"])

    def test_raw_response_hashes_headers_and_quote_membership(self):
        for identifier, item in self.sources.items():
            with self.subTest(source=identifier):
                raw = item["rawEvidence"]
                body_path = (self.evidence_root / raw["body"]).resolve()
                headers_path = (self.evidence_root / raw["headers"]).resolve()
                exit_path = (self.evidence_root / raw["exitCode"]).resolve()
                for path in (body_path, headers_path, exit_path):
                    self.assertTrue(path.is_relative_to(self.evidence_root))
                    self.assertTrue(path.is_file())
                body = body_path.read_bytes()
                self.assertEqual(item["bodyBytes"], len(body))
                self.assertEqual(item["bodySha256"], digest(body))
                headers = headers_path.read_text(encoding="iso-8859-1")
                status = int(re.search(r"HTTP/\S+\s+(\d+)", headers).group(1))
                self.assertEqual(item["httpStatus"], status)
                self.assertEqual(item["transportExitCode"], int(exit_path.read_text().strip()))
                if identifier == "nbs-service-terms":
                    parser = VisibleText()
                    parser.feed(body.decode("utf-8"))
                    visible = "\n".join(parser.parts)
                    for quote in item["verbatimQuotes"]:
                        self.assertIn(quote, visible)
                    excerpts = (self.evidence_root / item["excerptEvidence"]).read_text(encoding="utf-8")
                    for quote in NBS_QUOTES:
                        self.assertIn(quote, excerpts)
                elif identifier.endswith("-copyright"):
                    self.assertIn("©中国统计出版社", html.unescape(body.decode("gb18030")))

    def test_failed_routes_have_no_fabricated_quotes_or_times(self):
        failures = self.evidence["retrieval_failures"]
        self.assertEqual(5, len(failures))
        web = [item for item in failures if item["route"] == "web_fetch"]
        self.assertEqual(4, len(web))
        for item in web:
            self.assertIsNone(item["attemptedAt"])
            self.assertEqual("2026-12-05T13:03:10Z", item["observedBy"])
            self.assertIn("no per-attempt time is invented", item["timestampNote"])
            self.assertEqual("Blocked: resolves to private/internal/special-use IP address", item["error"])
            self.assertIsNone(item["verbatimQuote"])
        direct = [item for item in failures if item["route"] == "direct_curl"]
        self.assertEqual(1, len(direct))
        self.assertEqual("HTTP 403 Forbidden", direct[0]["error"])
        self.assertEqual(0, direct[0]["transportExitCode"])
        self.assertIsNone(direct[0]["verbatimQuote"])

    def test_all_19_manifest_images_match_fixed_baseline(self):
        self.assertEqual(19, len(self.images))
        actual = {(item["sourceId"], item["table"]) for item in self.images}
        expected = {("nbs_yearbook_2025", table) for table in YEARBOOK_TABLES}
        expected |= {("nbs_census_2020", table) for table in CENSUS_ACCEPTED | CENSUS_REJECTED}
        self.assertEqual(expected, actual)
        for source_id in ("nbs_yearbook_2025", "nbs_census_2020"):
            manifest = json.loads(baseline_bytes(f"full/data/cache/{source_id}/manifest.json"))
            for item in (entry for entry in self.images if entry["sourceId"] == source_id):
                with self.subTest(source=source_id, table=item["table"]):
                    frozen = manifest[item["file"]]
                    self.assertEqual(frozen["url"], item["url"])
                    self.assertEqual(frozen["final_url"], item["finalUrl"])
                    self.assertEqual(frozen["retrieved"], item["retrievedAt"])
                    self.assertEqual(frozen["bytes"], item["bytes"])
                    self.assertEqual(frozen["sha256"], item["sha256"])
                    self.assertFalse(item["trackedAtBaseline"])
                    self.assertNotIn(item["cachePath"], self.baseline_set)

    def test_ocr_accepted_reviewed_and_rejected_transcriptions(self):
        scope = self.evidence["ocr_transcription_scope"]
        self.assertEqual(19, scope["sourceImageCount"])
        self.assertEqual(16, scope["acceptedImageCount"])
        self.assertEqual(3, scope["rejectedImageCount"])
        self.assertEqual(76, scope["ocrFileCount"])
        self.assertEqual(16, scope["reviewedCsvCount"])
        self.assertEqual(16, scope["reviewJsonCount"])
        self.assertEqual(set(CENSUS_REJECTED), set(scope["rejectedImages"]))
        self.assertTrue(scope["technicalVerificationIsNotPermission"])
        actual_ocr = {path for path in self.baseline_files if path.startswith("full/data/reviewed/ocr/nbs_")}
        self.assertEqual(actual_ocr, set(scope["ocrFiles"]))
        self.assertEqual(76, len(actual_ocr))
        for item in self.images:
            with self.subTest(source=item["sourceId"], table=item["table"]):
                self.assertEqual(4, len(item["ocrPaths"]))
                self.assertTrue(set(item["ocrPaths"]).issubset(actual_ocr))
                if item["productionStatus"] == "accepted":
                    self.assertIsNone(item["rejectionReason"])
                    self.assertIn(item["reviewedCsv"], self.baseline_set)
                    self.assertIn(item["reviewJson"], self.baseline_set)
                else:
                    self.assertEqual("rejected", item["productionStatus"])
                    self.assertIn(item["table"], CENSUS_REJECTED)
                    self.assertTrue(item["rejectionReason"])
                    self.assertIsNone(item["reviewedCsv"])
                    self.assertIsNone(item["reviewJson"])
                    stem = item["table"]
                    self.assertNotIn(f"full/data/reviewed/{item['sourceId']}/{stem}.csv", self.baseline_set)
                    self.assertNotIn(f"full/data/reviewed/{item['sourceId']}/{stem}.review.json", self.baseline_set)
        auxiliary = {item["path"]: item for item in self.evidence["auxiliary_review_artifacts"]}
        self.assertEqual({"data/reviewed/nbs_gdp_2024.csv", "docs/NBS_GDP_2024_REVIEW.md"}, set(auxiliary))
        for path, item in auxiliary.items():
            self.assertEqual("BLOCK", item["classification"])
            self.assertEqual(digest(baseline_bytes(path)), item["sha256"])

    def test_eight_production_paths_fixed_hashes_and_table_coverage(self):
        derivatives = self.evidence["production_derivatives"]
        self.assertEqual(PRODUCTION_PATHS, {item["path"] for item in derivatives})
        self.assertEqual(8, len(derivatives))
        covered_tables = set()
        for item in derivatives:
            with self.subTest(path=item["path"]):
                self.assertIn(item["path"], self.baseline_set)
                self.assertIn(item["builder"], self.baseline_set)
                self.assertEqual("BLOCK", item["classification"])
                self.assertEqual(digest(baseline_bytes(item["path"])), item["sha256"])
                self.assertTrue(item["sourceTables"])
                self.assertTrue(item["derivativeOperations"])
                covered_tables.update(item["sourceTables"])
        self.assertEqual(YEARBOOK_TABLES | CENSUS_ACCEPTED, covered_tables)
        self.assertTrue(CENSUS_REJECTED.isdisjoint(covered_tables))
        provenance = self.evidence["provenance_only"]
        self.assertEqual("full/web/data/sources.json", provenance["path"])
        self.assertEqual(digest(baseline_bytes(provenance["path"])), provenance["sha256"])

    def test_classifications_media_and_owner_actions(self):
        classifications = {item["id"]: item["status"] for item in self.evidence["classifications"]}
        self.assertEqual(EXPECTED_CLASSIFICATIONS, classifications)
        counts = collections.Counter(classifications.values())
        self.assertEqual({"BLOCK": 4, "REVIEW": 1}, dict(counts))
        self.assertNotIn("ALLOW", counts)
        for item in self.evidence["classifications"]:
            self.assertTrue(item["scope"].strip())
            self.assertTrue(item["reason"].strip())
        media = self.evidence["media"]
        self.assertEqual("BLOCK", media["classification"])
        self.assertEqual(MEDIA_EXAMPLES, set(media["directExamplePaths"]))
        self.assertFalse(media["examplesAreExhaustive"])
        self.assertFalse(media["otherScenesDeclaredNbsFree"])
        self.assertFalse(media["newCaptureOrRendering"])
        for path in media["directExamplePaths"]:
            self.assertIn(path, self.baseline_set)
        decisions = self.evidence["owner_legal_decisions"]
        self.assertEqual(7, len(decisions))
        self.assertTrue(all(item.strip() for item in decisions))


if __name__ == "__main__":
    unittest.main()
