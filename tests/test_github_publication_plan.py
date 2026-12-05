import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from scripts import plan_github_publication as publication


ROOT = Path(__file__).resolve().parents[1]


def sha(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def asset_fixture():
    assets = []
    checklist = []
    for index, name in enumerate(publication.ASSET_NAMES):
        digest = f"{index + 1:064x}"
        assets.append({"name": name, "bytes": 1000 + index, "sha256": digest})
        checklist.append(
            {
                "asset": name,
                "expectedBytes": 1000 + index,
                "expectedSha256": digest,
                "status": "PENDING",
                "operation": "Release Asset API download followed by exact byte and SHA-256 comparison",
            }
        )
    return {
        "schemaVersion": 1,
        "scope": "local-dry-run-not-a-release",
        "status": "held-for-rights-clearance-and-final-head-reaudit",
        "sourceHead": "a" * 40,
        "userApproved": True,
        "userApproval": {
            "masterSha256": "1" * 64,
            "previewSha256": "2" * 64,
            "scope": "Exact V2.1 content and visual approval only",
        },
        "assets": assets,
        "assetApiReadbackChecklist": checklist,
        "postUploadFullDecode": {
            "asset": publication.MASTER_ASSET,
            "status": "PENDING",
            "operation": "Fully decode the Release Asset API readback",
        },
        "release": {
            "repository": publication.REPOSITORY,
            "tag": publication.RELEASE_TAG,
            "created": False,
            "uploadedAssets": [],
            "assetApiReadback": False,
            "postUploadFullDecode": False,
            "visibilityChanged": False,
        },
    }


class RepositoryFixture:
    def __init__(self, rights="BLOCK", workflow=None):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        workflow = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8") if workflow is None else workflow
        self.write(".github/workflows/ci.yml", workflow)
        self.write(
            "full/docs/PUBLIC_DATA_RIGHTS.md",
            f"# Rights\n\nOverall public redistribution status: **{rights}**. User approval is separate.\n",
        )
        self.asset_path = self.root / "local-release-plan.json"
        self.asset_path.write_text(json.dumps(asset_fixture()), encoding="utf-8")

    def write(self, relative, text):
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def build(self):
        return publication.build_plan(self.root, self.asset_path)

    def cleanup(self):
        self.temporary.cleanup()


class WorkflowTests(unittest.TestCase):
    def test_real_ci_derives_all_required_job_names_and_triggers(self):
        parsed = publication.parse_workflow((ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
        self.assertEqual(["python", "node", "browser"], parsed["requiredChecks"])
        self.assertEqual(["push", "pull_request", "workflow_dispatch"], parsed["triggers"])

    def test_new_runnable_ci_job_is_not_dropped_from_branch_protection(self):
        fixture = RepositoryFixture(
            workflow=(ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
            + "\n  security:\n    runs-on: ubuntu-latest\n    steps:\n      - run: python -m unittest\n"
        )
        self.addCleanup(fixture.cleanup)
        self.assertEqual(["python", "node", "browser", "security"], fixture.build()["requiredChecks"])

    def test_missing_mandatory_job_and_pr_trigger_fail_closed(self):
        for text in (
            "on:\n  push:\n  pull_request:\njobs:\n  python:\n    runs-on: ubuntu-latest\n",
            "on:\n  push:\njobs:\n  python:\n    runs-on: ubuntu-latest\n  node:\n    runs-on: ubuntu-latest\n  browser:\n    runs-on: ubuntu-latest\n",
        ):
            with self.subTest(text=text):
                with self.assertRaises(publication.PlanError):
                    publication.parse_workflow(text)


class AssetContractTests(unittest.TestCase):
    def test_exact_six_asset_contract_is_preserved_in_stable_order(self):
        assets = publication.validate_asset_plan(asset_fixture())
        self.assertEqual(list(publication.ASSET_NAMES), [row["name"] for row in assets])
        self.assertTrue(all(row["assetApiReadback"] == "PENDING" for row in assets))
        self.assertEqual(
            ["PENDING"] + ["NOT_APPLICABLE"] * 5,
            [row["postUploadFullDecode"] for row in assets],
        )

    def test_missing_asset_or_duplicate_readback_fails(self):
        missing = asset_fixture()
        missing["assets"].pop()
        with self.assertRaisesRegex(publication.PlanError, "six assets"):
            publication.validate_asset_plan(missing)
        duplicate = asset_fixture()
        duplicate["assetApiReadbackChecklist"][1] = copy.deepcopy(duplicate["assetApiReadbackChecklist"][0])
        with self.assertRaisesRegex(publication.PlanError, "unknown/duplicate"):
            publication.validate_asset_plan(duplicate)

    def test_readback_cannot_silently_change_bytes_hash_or_pending_status(self):
        for key, value in (("expectedBytes", 999999), ("expectedSha256", "f" * 64), ("status", "PASS")):
            plan = asset_fixture()
            plan["assetApiReadbackChecklist"][0][key] = value
            with self.subTest(key=key), self.assertRaises(publication.PlanError):
                publication.validate_asset_plan(plan)

    def test_master_readback_full_decode_is_mandatory(self):
        plan = asset_fixture()
        plan["postUploadFullDecode"]["asset"] = publication.ASSET_NAMES[1]
        with self.assertRaisesRegex(publication.PlanError, "post-upload full decode"):
            publication.validate_asset_plan(plan)

    def test_repository_tag_and_remote_success_cannot_be_overclaimed(self):
        for mutate in (
            lambda plan: plan["release"].update(repository="other/repository"),
            lambda plan: plan["release"].update(tag="other-tag"),
            lambda plan: plan["release"].update(created=True),
            lambda plan: plan["release"].update(assetApiReadback=True),
            lambda plan: plan["release"].update(visibilityChanged=True),
        ):
            plan = asset_fixture()
            mutate(plan)
            with self.subTest(plan=plan["release"]), self.assertRaises(publication.PlanError):
                publication.validate_asset_plan(plan)

    def test_unapproved_or_unbound_media_fails(self):
        for approved in (False, None):
            plan = asset_fixture()
            plan["userApproved"] = approved
            with self.subTest(approved=approved), self.assertRaisesRegex(publication.PlanError, "approval"):
                publication.validate_asset_plan(plan)
        plan = asset_fixture()
        plan["userApproval"]["previewSha256"] = plan["userApproval"]["masterSha256"]
        with self.assertRaisesRegex(publication.PlanError, "must differ"):
            publication.validate_asset_plan(plan)

    def test_invalid_asset_identities_fail(self):
        for source_head in ("abc", "A" * 40, None):
            plan = asset_fixture()
            plan["sourceHead"] = source_head
            with self.subTest(source_head=source_head), self.assertRaisesRegex(publication.PlanError, "sourceHead"):
                publication.validate_asset_plan(plan)
        plan = asset_fixture()
        plan["assets"][0]["bytes"] = True
        with self.assertRaisesRegex(publication.PlanError, "byte count"):
            publication.validate_asset_plan(plan)


class PlanSemanticsTests(unittest.TestCase):
    def setUp(self):
        self.fixture = RepositoryFixture()
        self.addCleanup(self.fixture.cleanup)
        self.plan = self.fixture.build()

    def test_rights_block_and_pending_gates_make_plan_not_ready(self):
        self.assertEqual("BLOCKED", self.plan["status"])
        self.assertFalse(self.plan["ready"])
        self.assertFalse(self.plan["readyForExternalMutation"])
        rights = next(gate for gate in self.plan["gates"] if gate["id"] == "third-party-rights-clearance")
        self.assertEqual("BLOCK", rights["status"])
        self.assertEqual("ALLOW_BY_EXPLICIT_EVIDENCE", rights["required"])
        self.assertFalse(any(row["status"] not in {"PENDING", "BLOCK"} for row in self.plan["steps"]))

    def test_user_approval_is_scoped_and_not_a_rights_or_release_pass(self):
        approval = next(gate for gate in self.plan["gates"] if gate["id"] == "exact-v21-user-approval")
        self.assertEqual("PASS", approval["status"])
        self.assertEqual("1" * 64, approval["masterSha256"])
        self.assertEqual("2" * 64, approval["previewSha256"])
        self.assertIn("only", approval["scope"])
        self.assertIsNone(self.plan["target"]["finalIntegratedHead"])

    def test_target_candidate_and_release_url_are_exact(self):
        self.assertEqual(publication.REPOSITORY, self.plan["target"]["repository"])
        self.assertEqual("full-version", self.plan["target"]["sourceBranch"])
        self.assertEqual("main", self.plan["target"]["defaultBranch"])
        self.assertEqual(publication.RELEASE_TAG, self.plan["target"]["releaseTag"])
        self.assertEqual("a" * 40, self.plan["target"]["candidateSourceHead"])
        self.assertEqual(
            "https://github.com/WilShi/chinaciv/releases/tag/chinaciv-final-showcase-v1",
            self.plan["target"]["releaseUrl"],
        )

    def test_dag_is_ordered_and_anonymous_verification_is_last(self):
        seen = set()
        for row in self.plan["steps"]:
            self.assertTrue(set(row["dependsOn"]).issubset(seen))
            seen.add(row["id"])
        self.assertEqual(self.plan["steps"], sorted(self.plan["steps"], key=lambda row: self.plan["publicationSequence"].index(row["id"])))
        self.assertEqual("anonymous-public-verification", self.plan["steps"][-1]["id"])
        self.assertEqual(10, len(self.plan["steps"]))

    def test_remote_mutation_sequence_cannot_skip_preflight_ci_or_readback(self):
        by_id = {row["id"]: row for row in self.plan["steps"]}
        self.assertEqual(["github-readonly-preflight"], by_id["nonforce-push-full-version-to-main"]["dependsOn"])
        self.assertEqual(["nonforce-push-full-version-to-main"], by_id["remote-ci-verification"]["dependsOn"])
        self.assertEqual(["remote-ci-verification"], by_id["create-release-and-upload-six-assets"]["dependsOn"])
        self.assertEqual(
            ["create-release-and-upload-six-assets"],
            by_id["release-asset-api-readback-and-full-decode"]["dependsOn"],
        )
        self.assertEqual(
            ["release-asset-api-readback-and-full-decode"],
            by_id["public-visibility-and-issues"]["dependsOn"],
        )

    def test_mutation_classification_is_explicit(self):
        by_id = {row["id"]: row for row in self.plan["steps"]}
        for identifier in (
            "nonforce-push-full-version-to-main",
            "create-release-and-upload-six-assets",
            "public-visibility-and-issues",
            "main-pr-review-and-branch-protection",
        ):
            self.assertTrue(by_id[identifier]["externalMutation"])
        for identifier in (
            "final-head-reaudit",
            "rights-clearance",
            "github-readonly-preflight",
            "remote-ci-verification",
            "release-asset-api-readback-and-full-decode",
            "anonymous-public-verification",
        ):
            self.assertFalse(by_id[identifier]["externalMutation"])

    def test_nonforce_push_history_ci_and_protected_document_boundaries(self):
        push = next(row for row in self.plan["steps"] if row["id"] == "nonforce-push-full-version-to-main")
        text = " ".join(push["verification"])
        self.assertIn("full-version:main", text)
        self.assertIn("without force", text)
        self.assertIn("history rewrite", text)
        boundaries = self.plan["protectedBoundaries"]
        self.assertEqual("docs/DATA_SOURCES_FULL.md", boundaries["unstagedDocument"])
        self.assertTrue(boundaries["forbidStageResetStashOrOverwrite"])
        self.assertTrue(boundaries["forbidHistoryRewrite"])
        self.assertTrue(boundaries["forbidCiDeletionOrBypass"])
        self.assertFalse(boundaries["publicMapDeploymentAuthorized"])

    def test_branch_protection_uses_real_checks_and_one_human_review(self):
        protection = self.plan["branchProtectionPlan"]
        self.assertEqual("main", protection["branch"])
        self.assertTrue(protection["requirePullRequest"])
        self.assertEqual(1, protection["requiredApprovingReviewCount"])
        self.assertEqual(["python", "node", "browser"], protection["requiredChecks"])
        self.assertFalse(protection["allowForcePushes"])
        self.assertFalse(protection["allowDeletions"])

    def test_release_readback_and_anonymous_checks_cover_all_assets_and_master_decode(self):
        self.assertEqual(6, len(self.plan["assets"]))
        readback = next(row for row in self.plan["steps"] if row["id"] == "release-asset-api-readback-and-full-decode")
        text = " ".join(readback["verification"])
        self.assertIn("every uploaded asset", text)
        self.assertIn("Release Asset API", text)
        self.assertIn(publication.MASTER_ASSET, text)
        self.assertIn("ffmpeg -xerror", text)
        anonymous = " ".join(self.plan["steps"][-1]["verification"])
        for required in ("Without credentials", "public clone", "README", "all six assets", "Actions", "external-PR"):
            self.assertIn(required, anonymous)

    def test_no_execution_or_internal_paths_are_recorded(self):
        self.assertFalse(self.plan["networkAccessPerformed"])
        self.assertEqual([], self.plan["externalMutationsPerformed"])
        payload = json.dumps(self.plan, ensure_ascii=False)
        for forbidden in ("/home/", "/Users/", ".openclaw", "workspace/projects", "workspace/outputs"):
            self.assertNotIn(forbidden, payload)

    def test_input_hashes_make_generation_auditable_and_deterministic(self):
        other = self.fixture.build()
        self.assertEqual(self.plan, other)
        for key in ("assetPlanSha256", "workflowSha256", "rightsReportSha256"):
            self.assertRegex(self.plan["inputs"][key], r"^[0-9a-f]{64}$")
        self.assertNotIn("generatedAt", self.plan)

    def test_review_rights_also_cannot_become_ready(self):
        fixture = RepositoryFixture(rights="REVIEW")
        self.addCleanup(fixture.cleanup)
        plan = fixture.build()
        self.assertEqual("PENDING", plan["status"])
        self.assertFalse(plan["ready"])
        self.assertEqual("PENDING", next(row for row in plan["steps"] if row["id"] == "rights-clearance")["status"])


class OutputAndRunbookTests(unittest.TestCase):
    def test_output_is_new_only_and_existing_content_is_preserved(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / "generated-plan.json"
            publication.write_plan({"status": "BLOCKED"}, output)
            first = output.read_text(encoding="utf-8")
            with self.assertRaisesRegex(publication.PlanError, "refusing to overwrite"):
                publication.write_plan({"status": "PASS"}, output)
            self.assertEqual(first, output.read_text(encoding="utf-8"))

    def test_cli_generates_valid_json_without_network_or_mutation(self):
        fixture = RepositoryFixture()
        self.addCleanup(fixture.cleanup)
        output = fixture.root / "result/generated-plan.json"
        result = publication.main(
            [
                "--repository",
                str(fixture.root),
                "--asset-plan",
                str(fixture.asset_path),
                "--output",
                str(output),
            ]
        )
        self.assertEqual(0, result)
        plan = json.loads(output.read_text(encoding="utf-8"))
        self.assertEqual("BLOCKED", plan["status"])
        self.assertFalse(plan["ready"])
        self.assertEqual(6, len(plan["assets"]))

    def test_public_runbook_has_order_boundaries_and_portable_commands(self):
        report = (ROOT / "full/docs/PUBLIC_RELEASE_RUNBOOK.md").read_text(encoding="utf-8")
        for required in (
            "plan_github_publication.py",
            "full-version:main",
            "python",
            "node",
            "browser",
            "chinaciv-final-showcase-v1",
            "Release Asset API",
            "requiredApprovingReviewCount",
            "anonymous",
            "docs/DATA_SOURCES_FULL.md",
            "DataV is not an approved standard map",
            "No network or external mutation",
            "PUBLIC_RELEASE_ASSETS.md",
            "PUBLIC_DATA_RIGHTS.md",
        ):
            self.assertIn(required, report)
        self.assertLess(report.index("nonforce-push-full-version-to-main"), report.index("create-release-and-upload-six-assets"))
        self.assertLess(report.index("create-release-and-upload-six-assets"), report.index("anonymous-public-verification"))
        for forbidden in ("/home/", "/Users/", ".openclaw", "repository stays private"):
            self.assertNotIn(forbidden, report)

    def test_generator_has_no_network_or_remote_execution_dependency(self):
        source = (ROOT / "scripts/plan_github_publication.py").read_text(encoding="utf-8")
        for forbidden in ("import subprocess", "import socket", "import urllib", "import requests", "os.system", "Popen("):
            self.assertNotIn(forbidden, source)


if __name__ == "__main__":
    unittest.main()
