import collections
import json
import os
from pathlib import Path
import re
import subprocess
import unittest
from urllib.parse import unquote


ROOT = Path(__file__).resolve().parents[2]
REPORT_PATH = ROOT / "full/docs/PUBLIC_DATA_RIGHTS.md"
REPORT = REPORT_PATH.read_text(encoding="utf-8")
INVENTORY_ENV = "CHINACIV_RIGHTS_INVENTORY"
INVENTORY_PATH = os.environ.get(INVENTORY_ENV)
BASELINE = "96df2815828b26f44b8d8c5721b3a2c052b61187"
CLASSIFICATIONS = {"ALLOW_BY_EXPLICIT_EVIDENCE", "REVIEW", "BLOCK"}
CATEGORY_IDS = (
    "code-and-upstream-source",
    "natural-earth-inputs-and-derivatives",
    "datav-province-admin-city-geometry",
    "worldcover-derived-artifacts",
    "nbs-official-statistics-and-image-derivatives",
    "other-official-and-secondary-cache",
    "wri-power-inputs-and-derivatives",
    "noaa-usgs-inputs-and-derivatives",
    "ourairports-inputs-and-derivatives",
    "final-showcase-screenshots",
    "final-master-and-preview-video",
    "other-chinaciv-images-and-historical-screenshots",
    "usaciv-inherited-source-media",
    "fonts-and-audio-bundling",
)
SCREENSHOTS = (
    "01-national-search.jpg",
    "02-lens-band.jpg",
    "03-worldcover-valid.jpg",
    "04-worldcover-null.jpg",
    "05-resources-map.jpg",
    "06-city-resources.jpg",
    "07-city-compare.jpg",
    "08-city-citizens-census.jpg",
    "09-city-citizens-null.jpg",
    "10-explorer-filter-table.jpg",
    "11-explorer-scatter.jpg",
    "12-explorer-counties-csv.jpg",
    "13-almanac-yields.jpg",
    "14-almanac-events.jpg",
    "15-almanac-facilities.jpg",
    "16-china-report-advisor.jpg",
    "17-share-download.jpg",
    "18-mobile-navigation.jpg",
    "19-art-gallery.jpg",
    "20-performance-diagnostics.jpg",
)


def glob_pattern(pattern):
    parts = []
    index = 0
    while index < len(pattern):
        if pattern.startswith("**/", index):
            parts.append("(?:.*/)?")
            index += 3
        elif pattern.startswith("**", index):
            parts.append(".*")
            index += 2
        elif pattern[index] == "*":
            parts.append("[^/]*")
            index += 1
        elif pattern[index] == "?":
            parts.append("[^/]")
            index += 1
        else:
            parts.append(re.escape(pattern[index]))
            index += 1
    return re.compile("".join(parts))


class PublicReportTests(unittest.TestCase):
    def test_fixed_baseline_status_and_required_sections(self):
        self.assertIn(BASELINE, REPORT)
        self.assertIn("Overall public redistribution status: **BLOCK**", REPORT)
        self.assertIn("User video confirmation: **APPROVED for the exact V2.1 identities at 2026-12-05T06:55:00Z**", REPORT)
        self.assertIn("Final-integrated-HEAD reaudit: **PENDING**", REPORT)
        for section in (
            "## Three separate decisions",
            "## Classification and fixed-tree inventory",
            "## Exact final inherited-media identities",
            "## Validation and remaining gates",
        ):
            self.assertIn(section, REPORT)
        self.assertIn("repeat the full history/current-tree/asset/map review at the final integrated HEAD", REPORT)

    def test_three_decisions_are_not_conflated(self):
        self.assertIn("Public source-code upload — BLOCK", REPORT)
        self.assertIn("Redistribution of tracked third-party inputs and derivatives — BLOCK", REPORT)
        self.assertIn("Public production map deployment — BLOCK", REPORT)
        self.assertIn("DataV is not an approved standard map", REPORT)
        self.assertIn("code-only allowance is not whole-repository clearance", REPORT)
        self.assertIn("Source upload and data redistribution do not authorize deployment", REPORT)

    def test_all_stable_categories_have_public_entries(self):
        for identifier in CATEGORY_IDS:
            with self.subTest(category=identifier):
                self.assertIn(f"### `{identifier}` — ", REPORT)
        self.assertEqual(14, len(CATEGORY_IDS))
        self.assertIn("6 ALLOW_BY_EXPLICIT_EVIDENCE / 2 REVIEW / 6 BLOCK", REPORT)
        self.assertIn("counts are not legal proof", REPORT)

    def test_blockers_and_pending_actions_remain_honest(self):
        for text in (
            "no verified general open-redistribution grant",
            "official-material bulk redistribution rights",
            "©中国统计出版社",
            "unless a record says otherwise",
            "record the final decision",
            "otherwise exclude and replace",
        ):
            self.assertIn(text, REPORT)
        self.assertNotIn("overall public redistribution status: **PASS**", REPORT)
        self.assertNotIn("rights have been cleared", REPORT)

    def test_user_confirmation_is_separate_from_third_party_rights(self):
        self.assertIn("V2.1 content/visual approval by 文博 is recorded; it does not cover older media.", REPORT)
        self.assertIn("User confirmation does not clear third-party rights", REPORT)
        self.assertIn("user video confirmation does not grant third-party redistribution permission", REPORT)
        self.assertNotIn("approved by 文博.", REPORT)

    def test_exact_final_screenshot_and_video_identities(self):
        for filename in SCREENSHOTS:
            with self.subTest(screenshot=filename):
                self.assertIn(filename, REPORT)
        for text in (
            "chinaciv-promo-v2-final-1080p.mp4",
            "44,213,062 bytes",
            "c449f81c0d23630b0e6b0cb1eae7b348e6b777ea372048550d6a72580acfbd05",
            "chinaciv-promo-v2-final-preview-1080p.mp4",
            "11,979,423 bytes",
            "902e8dce829cc5584a2ebfbdd36d97be710211ca9f3f2cc3a9422884d8fd0d4d",
        ):
            self.assertIn(text, REPORT)

    def test_repository_relative_markdown_links_exist(self):
        checked = 0
        for match in re.finditer(r"!?\[[^\]]*\]\(([^)]+)\)", REPORT):
            target = match.group(1).strip().split(maxsplit=1)[0]
            if not target or target.startswith(("#", "http://", "https://", "mailto:")):
                continue
            target = unquote(target.split("#", 1)[0].split("?", 1)[0])
            candidate = (REPORT_PATH.parent / target).resolve()
            self.assertTrue(candidate.is_relative_to(ROOT), target)
            self.assertTrue(candidate.exists(), target)
            checked += 1
        self.assertEqual(12, checked)

    def test_no_internal_paths_common_secrets_signed_urls_or_emails(self):
        for value in (
            "/home/",
            "/Users/",
            ".openclaw",
            "workspace/projects",
            "workspace/outputs",
            "chinaciv-rights-inventory",
            "parallel/public-rights-inventory",
            "X-Amz-Signature",
            "X-Amz-Credential",
            "-----" + "BEGIN OPENSSH PRIVATE KEY" + "-----",
            "-----" + "BEGIN RSA PRIVATE KEY" + "-----",
        ):
            self.assertNotIn(value, REPORT)
        for pattern in (
            r"ghp_[A-Za-z0-9]{20,}",
            r"github_pat_[A-Za-z0-9_]{20,}",
            r"AKIA[0-9A-Z]{16}",
            r"(?i)(?:token|password|secret)\s*[:=]\s*['\"][^'\"]+['\"]",
            r"[\w.+-]+@[\w-]+\.[\w.-]+",
        ):
            self.assertNotRegex(REPORT, pattern)


@unittest.skipUnless(INVENTORY_PATH, f"set {INVENTORY_ENV} to validate external inventory")
class ExternalInventoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with Path(INVENTORY_PATH).open(encoding="utf-8") as source:
            cls.inventory = json.load(source)
        cls.categories = cls.inventory["categories"]
        cls.by_id = {item["id"]: item for item in cls.categories}
        cls.baseline_files = subprocess.check_output(
            ["git", "ls-tree", "-r", "--name-only", BASELINE],
            cwd=ROOT,
            text=True,
        ).splitlines()

    def test_schema_baseline_decisions_and_aggregate_counts(self):
        self.assertEqual(1, self.inventory["schemaVersion"])
        self.assertEqual(BASELINE, self.inventory["fixedBaseline"])
        self.assertEqual("BLOCK", self.inventory["overallStatus"])
        self.assertFalse(self.inventory["legalClearanceClaimed"])
        self.assertFalse(self.inventory["networkAccessPerformed"])
        self.assertEqual("APPROVED", self.inventory["userVideoConfirmation"])
        self.assertEqual("PENDING", self.inventory["finalIntegratedHeadReaudit"])
        self.assertEqual({"BLOCK", "REVIEW", "ALLOW_BY_EXPLICIT_EVIDENCE"}, set(self.inventory["aggregateCounts"]))
        self.assertEqual(dict(collections.Counter(item["classification"] for item in self.categories)), self.inventory["aggregateCounts"])
        self.assertFalse(self.inventory["aggregateCountsAreLegalProof"])
        for decision in self.inventory["decisions"].values():
            self.assertEqual("BLOCK", decision["status"])

    def test_stable_unique_ids_and_complete_actionable_fields(self):
        identifiers = [item["id"] for item in self.categories]
        self.assertEqual(len(identifiers), len(set(identifiers)))
        self.assertEqual(set(CATEGORY_IDS), set(identifiers))
        for item in self.categories:
            with self.subTest(category=item["id"]):
                self.assertIn(item["classification"], CLASSIFICATIONS)
                for field in ("upstreamSourceIdentity", "committedLicensePermissionEvidence", "derivativeReview"):
                    self.assertTrue(item[field].strip())
                self.assertIsInstance(item["coveredByCodeMitUsaciv"], bool)
                self.assertIsInstance(item["exclusionLeavesFunctionalCommittedDerivatives"], bool)
                self.assertTrue(item["requiredActions"])
                self.assertTrue(all(action.strip() for action in item["requiredActions"]))
                self.assertTrue(item["representativePaths"])
                self.assertTrue(item["evidencePaths"])

    def test_every_repository_file_glob_and_evidence_path_matches_fixed_tree(self):
        references = 0
        zero_matches = 0
        for item in self.categories:
            for record in item["representativePaths"]:
                with self.subTest(category=item["id"], path=record["path"]):
                    self.assertFalse(Path(record["path"]).is_absolute())
                    self.assertNotIn("..", Path(record["path"]).parts)
                    if record["kind"] == "file":
                        matches = [record["path"]] if record["path"] in self.baseline_files else []
                    else:
                        self.assertEqual("glob", record["kind"])
                        matcher = glob_pattern(record["path"])
                        matches = [path for path in self.baseline_files if matcher.fullmatch(path)]
                    self.assertEqual(len(matches), record["matchCount"])
                    if record["expectedZero"]:
                        self.assertEqual(0, len(matches))
                        zero_matches += 1
                    else:
                        self.assertGreater(len(matches), 0)
                    references += 1
            for path in item["evidencePaths"] + item["exactPaths"]:
                with self.subTest(category=item["id"], exact_path=path):
                    self.assertIn(path, self.baseline_files)
                    references += 1
        self.assertEqual(174, references)
        self.assertEqual(7, zero_matches)
        self.assertIn("never license clearance", self.inventory["zeroMatchHandling"])

    def test_exact_screenshot_set_matches_committed_manifest(self):
        item = self.by_id["final-showcase-screenshots"]
        self.assertEqual("BLOCK", item["classification"])
        expected = ["docs/media/showcase/" + name for name in SCREENSHOTS]
        self.assertEqual(expected, item["exactPaths"])
        manifest = json.loads((ROOT / "docs/media/showcase/manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(20, manifest["count"])
        self.assertEqual(expected, ["docs/media/showcase/" + scene["file"] for scene in manifest["scenes"]])

    def test_exact_external_master_preview_and_approval_status(self):
        item = self.by_id["final-master-and-preview-video"]
        self.assertEqual("BLOCK", item["classification"])
        assets = {asset["role"]: asset for asset in item["externalAssets"]}
        self.assertEqual({"master", "preview"}, set(assets))
        expected = {
            "master": ("outputs/chinaciv/promo-v2-final/chinaciv-promo-v2-final-1080p.mp4", 44213062, "c449f81c0d23630b0e6b0cb1eae7b348e6b777ea372048550d6a72580acfbd05"),
            "preview": ("outputs/chinaciv/promo-v2-final/chinaciv-promo-v2-final-preview-1080p.mp4", 11979423, "902e8dce829cc5584a2ebfbdd36d97be710211ca9f3f2cc3a9422884d8fd0d4d"),
        }
        for role, (path, size, digest) in expected.items():
            with self.subTest(role=role):
                self.assertEqual(path, assets[role]["workspaceRelativePath"])
                self.assertEqual(size, assets[role]["bytes"])
                self.assertEqual(digest, assets[role]["sha256"])
                self.assertEqual("PASS", assets[role]["localTechnicalStatus"])
                self.assertEqual("BLOCK", assets[role]["redistributionClassification"])
                self.assertEqual("APPROVED", assets[role]["userConfirmation"])


if __name__ == "__main__":
    unittest.main()
