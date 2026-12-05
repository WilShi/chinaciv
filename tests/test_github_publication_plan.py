import copy
import hashlib
import json
from pathlib import Path
import socket
import subprocess
import tempfile
import unittest
from unittest import mock
import urllib.request

from scripts import plan_github_publication as planner


ROOT = Path(__file__).resolve().parents[1]


class PublicationPlanTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.workflow = self.root / "ci.yml"
        self.workflow.write_text(self.ci_text(), encoding="utf-8")
        self.asset_path = self.root / "assets.json"
        self.rights_path = self.root / "rights.json"
        self.preflight_path = self.root / "preflight.json"
        self.asset_plan = self.asset_fixture()
        self.rights = self.rights_fixture()
        self.preflight = self.preflight_fixture()
        self.write_fixtures()

    def tearDown(self):
        self.temporary.cleanup()

    @staticmethod
    def ci_text(python_name=None, include_browser=True):
        python_display = f"    name: {python_name}\n" if python_name else ""
        browser = "  browser:\n    runs-on: ubuntu-latest\n    steps:\n      - run: true\n" if include_browser else ""
        return (
            "name: CI\n"
            "on: [push, pull_request]\n"
            "jobs:\n"
            "  python:\n"
            f"{python_display}"
            "    runs-on: ubuntu-latest\n"
            "    steps:\n"
            "      - name: Python step name is not a check context\n"
            "        run: true\n"
            "  node:\n"
            "    runs-on: ubuntu-latest\n"
            "    steps:\n"
            "      - run: true\n"
            f"{browser}"
            "  docs:\n"
            "    name: Documentation only\n"
            "    runs-on: ubuntu-latest\n"
        )

    @staticmethod
    def asset_fixture():
        names = list(planner.ASSET_NAMES)
        assets = [
            {
                "name": name,
                "bytes": 1000 + index,
                "sha256": hashlib.sha256(f"final asset {name}".encode()).hexdigest(),
            }
            for index, name in enumerate(names)
        ]
        return {
            "schemaVersion": 1,
            "scope": "local-dry-run-not-a-release",
            "status": "held-for-rights-clearance-and-final-head-reaudit",
            "sourceHead": planner.BASE_COMMIT,
            "userApproved": True,
            "userApproval": {
                "approvedAt": "2026-12-05T06:55:00Z",
                "masterSha256": assets[0]["sha256"],
                "previewSha256": hashlib.sha256(b"approved preview").hexdigest(),
                "scope": "Exact V2.1 content and visual approval only; third-party rights remain separate",
            },
            "assets": assets,
            "assetApiReadbackChecklist": [
                {
                    "asset": asset["name"],
                    "expectedBytes": asset["bytes"],
                    "expectedSha256": asset["sha256"],
                    "operation": "Release Asset API download followed by exact byte and SHA-256 comparison",
                    "status": "PENDING",
                }
                for asset in assets
            ],
            "postUploadFullDecode": {
                "asset": planner.MASTER_ASSET,
                "operation": "Fully decode the Release Asset API readback",
                "status": "PENDING",
            },
            "sourceArchive": {"rebuildRequiredAtFinalHead": True},
            "release": {
                "repository": planner.REPOSITORY,
                "tag": planner.RELEASE_TAG,
                "created": False,
                "uploadedAssets": [],
                "assetApiReadback": False,
                "postUploadFullDecode": False,
                "visibilityChanged": False,
            },
            "localInputs": {"master": "/private/must/not/be/copied.mp4"},
        }

    @staticmethod
    def rights_fixture():
        return {
            "overallStatus": "BLOCK",
            "finalIntegratedHeadReaudit": "PENDING",
            "legalClearanceClaimed": False,
            "decisions": {"publicSourceCodeUpload": {"status": "BLOCK"}},
        }

    @staticmethod
    def preflight_fixture():
        return {
            "schemaVersion": 1,
            "scope": "github-readonly-publication-preflight",
            "status": "BLOCK",
            "targetRepository": planner.REPOSITORY,
            "network": {"status": "BLOCK"},
            "http": {"status": "BLOCK"},
            "authentication": {"ghAuthenticated": False, "authenticatedAccount": None},
            "repository": {
                "fullName": None,
                "defaultBranch": None,
                "private": None,
                "source": None,
                "identityMatches": None,
                "defaultBranchMatches": None,
                "permissions": {},
            },
            "workflowPushReadiness": {
                "status": "BLOCK",
                "ready": False,
                "observedScopes": [],
                "requiredScopes": ["repo", "workflow"],
                "repoScope": "UNKNOWN",
                "workflowScope": "UNKNOWN",
                "scopeSource": None,
                "repositoryPushPermission": None,
                "ciBypassOrDeletion": "FORBIDDEN",
            },
        }

    def make_preflight_ready(self):
        self.preflight.update({
            "status": "READY",
            "network": {"status": "CONNECTED"},
            "http": {"status": "RESPONSES_CLASSIFIED"},
            "authentication": {"ghAuthenticated": True, "authenticatedAccount": "WilShi"},
            "repository": {
                "fullName": planner.REPOSITORY,
                "defaultBranch": planner.BRANCH,
                "private": True,
                "source": "authenticated_api",
                "identityMatches": True,
                "defaultBranchMatches": True,
                "permissions": {"push": True},
            },
        })
        self.preflight["workflowPushReadiness"].update({
            "status": "READY",
            "ready": True,
            "observedScopes": ["repo", "workflow"],
            "repoScope": "SATISFIED",
            "workflowScope": "SATISFIED",
            "scopeSource": "authenticated repository API X-OAuth-Scopes",
            "repositoryPushPermission": True,
        })
        self.write_fixtures()

    def write_fixtures(self):
        self.asset_path.write_text(json.dumps(self.asset_plan), encoding="utf-8")
        self.rights_path.write_text(json.dumps(self.rights), encoding="utf-8")
        self.preflight_path.write_text(json.dumps(self.preflight), encoding="utf-8")

    def build(self):
        return planner.build_plan(self.workflow, self.asset_path, self.rights_path, self.preflight_path)

    def test_real_ci_drives_required_checks_and_workflow_fingerprint(self):
        actual = ROOT / ".github/workflows/ci.yml"
        plan = planner.build_plan(actual, self.asset_path, self.rights_path, self.preflight_path)
        self.assertEqual(["python", "node", "browser"], plan["ci"]["requiredChecks"])
        self.assertEqual(["python", "node", "browser"], plan["ci"]["requiredJobIds"])
        self.assertEqual(["push", "pull_request", "workflow_dispatch"], plan["ci"]["triggers"])
        self.assertEqual(hashlib.sha256(actual.read_bytes()).hexdigest(), plan["ci"]["workflowSha256"])
        protection = plan["steps"][7]["action"]["payload"]
        self.assertEqual(plan["ci"]["requiredChecks"], protection["required_status_checks"]["contexts"])

    def test_job_level_name_is_used_and_step_name_is_not(self):
        self.workflow.write_text(self.ci_text(python_name='"Python acceptance #1"'), encoding="utf-8")
        plan = self.build()
        self.assertEqual(["Python acceptance #1", "node", "browser", "Documentation only"], plan["ci"]["requiredChecks"])
        self.assertNotIn("Python step name is not a check context", plan["ci"]["requiredChecks"])
        self.assertIn("docs", [job["jobId"] for job in plan["ci"]["jobs"]])
        self.assertIn("Documentation only", plan["ci"]["requiredChecks"])

    def test_missing_mandatory_ci_job_fails_closed(self):
        self.workflow.write_text(self.ci_text(include_browser=False), encoding="utf-8")
        with self.assertRaisesRegex(planner.PlanError, "missing mandatory CI jobs: browser"):
            self.build()

    def test_missing_pull_request_trigger_fails_closed(self):
        self.workflow.write_text(self.ci_text().replace("on: [push, pull_request]", "on: [push]"), encoding="utf-8")
        with self.assertRaisesRegex(planner.PlanError, "both push and pull_request"):
            self.build()

    def test_real_ready_preflight_schema_passes_both_remote_input_gates(self):
        self.make_preflight_ready()
        plan = self.build()
        statuses = {gate["id"]: gate["status"] for gate in plan["gates"]}
        self.assertEqual("PASS", statuses["github-readonly-preflight"])
        self.assertEqual("PASS", statuses["repo-and-workflow-scopes"])
        self.assertFalse(plan["ready"])
        self.assertEqual("BLOCKED", plan["status"])

    def test_preflight_contradictions_and_missing_push_evidence_fail_closed(self):
        mutations = (
            ("legacy overall PASS", "github-readonly-preflight", lambda evidence: evidence.update(status="PASS")),
            ("unauthenticated", "github-readonly-preflight", lambda evidence: evidence["authentication"].update(ghAuthenticated=False)),
            ("anonymous repository", "github-readonly-preflight", lambda evidence: evidence["repository"].update(source="anonymous_api")),
            ("repository push denied", "github-readonly-preflight", lambda evidence: evidence["repository"]["permissions"].update(push=False)),
            ("workflow push denied", "github-readonly-preflight", lambda evidence: evidence["workflowPushReadiness"].update(repositoryPushPermission=False)),
            ("legacy workflow PASS", "repo-and-workflow-scopes", lambda evidence: evidence["workflowPushReadiness"].update(status="PASS")),
            ("workflow scope missing", "repo-and-workflow-scopes", lambda evidence: evidence["workflowPushReadiness"].update(workflowScope="MISSING")),
            ("CI bypass marker absent", "repo-and-workflow-scopes", lambda evidence: evidence["workflowPushReadiness"].pop("ciBypassOrDeletion")),
        )
        for name, gate_id, mutate in mutations:
            with self.subTest(name):
                self.make_preflight_ready()
                mutate(self.preflight)
                self.write_fixtures()
                plan = self.build()
                statuses = {gate["id"]: gate["status"] for gate in plan["gates"]}
                self.assertNotEqual("PASS", statuses[gate_id])
                self.assertFalse(plan["ready"])

    def test_exact_v21_approval_rejects_other_version_scope(self):
        self.asset_plan["userApproval"]["scope"] = "Exact V2.0 content and visual approval only; third-party rights remain separate"
        self.write_fixtures()
        plan = self.build()
        approval = next(gate for gate in plan["gates"] if gate["id"] == "exact-v21-user-approval")
        self.assertEqual("PENDING", approval["status"])
        self.assertFalse(plan["ready"])

    def test_rights_block_cannot_become_ready_even_if_every_other_gate_passes(self):
        plan = self.build()
        self.assertFalse(plan["ready"])
        self.assertEqual("BLOCKED", plan["status"])
        self.assertEqual("BLOCK", plan["gates"][1]["status"])
        for step in plan["steps"]:
            self.assertIn("public-redistribution-rights", step["requiredGates"])
            self.assertIn("public-redistribution-rights", step["unsatisfiedGates"])
        overrides = {gate["id"]: "PASS" for gate in plan["gates"] if gate["id"] != "public-redistribution-rights"}
        planner.refresh_plan_state(plan, overrides)
        self.assertFalse(plan["ready"])
        self.assertEqual("BLOCKED", plan["status"])
        planner.validate_plan(plan, plan["ci"]["requiredChecks"], plan["assets"])
        plan["ready"] = True
        plan["status"] = "READY"
        with self.assertRaisesRegex(planner.PlanError, "ready/status contradict"):
            planner.validate_plan(plan)

    def test_non_pass_rights_states_always_fail_closed(self):
        for rights_status in ("BLOCK", "PENDING", "REVIEW", None):
            with self.subTest(rights_status=rights_status):
                plan = self.build()
                if rights_status == "REVIEW":
                    expected = "PENDING"
                else:
                    expected = rights_status or "PENDING"
                overrides = {gate["id"]: "PASS" for gate in plan["gates"]}
                overrides["public-redistribution-rights"] = expected
                planner.refresh_plan_state(plan, overrides)
                self.assertFalse(plan["ready"])
                self.assertNotEqual("READY", plan["status"])

    def test_cleared_rights_alone_do_not_make_a_ready_plan(self):
        self.rights["overallStatus"] = "PASS"
        self.write_fixtures()
        plan = self.build()
        rights = next(gate for gate in plan["gates"] if gate["id"] == "public-redistribution-rights")
        self.assertEqual("PASS", rights["status"])
        self.assertFalse(plan["ready"])
        self.assertEqual("BLOCKED", plan["status"])
        self.assertIn("final-integrated-head-reaudit", plan["steps"][0]["unsatisfiedGates"])

    def test_linear_order_and_mutation_categories_are_mandatory(self):
        plan = self.build()
        self.assertEqual(list(planner.STEP_IDS), [step["id"] for step in plan["steps"]])
        for index, step in enumerate(plan["steps"]):
            expected = [] if index == 0 else [planner.STEP_IDS[index - 1]]
            self.assertEqual(expected, step["dependsOn"])
            self.assertFalse(step["performed"])
        self.assertEqual("git-push-non-force", plan["steps"][1]["mutationCategory"])
        self.assertEqual("release-write", plan["steps"][3]["mutationCategory"])
        self.assertEqual("repository-settings-write", plan["steps"][6]["mutationCategory"])
        self.assertLess(planner.STEP_IDS.index("05-release-asset-api-readback"), planner.STEP_IDS.index("07-public-visibility-issues-metadata"))
        self.assertLess(planner.STEP_IDS.index("06-full-decode-uploaded-master"), planner.STEP_IDS.index("07-public-visibility-issues-metadata"))

    def test_dependency_and_global_gate_tampering_are_rejected(self):
        plan = self.build()
        broken_dependency = copy.deepcopy(plan)
        broken_dependency["steps"][6]["dependsOn"] = []
        with self.assertRaisesRegex(planner.PlanError, "dependency bypass"):
            planner.validate_plan(broken_dependency)
        broken_gate = copy.deepcopy(plan)
        broken_gate["steps"][1]["requiredGates"].remove("public-redistribution-rights")
        with self.assertRaisesRegex(planner.PlanError, "global gate bypass"):
            planner.validate_plan(broken_gate)

    def test_six_asset_api_readback_and_uploaded_decode_are_exact(self):
        plan = self.build()
        self.assertEqual(6, len(plan["assets"]))
        self.assertNotIn("/private/must/not/be/copied", json.dumps(plan))
        readback = plan["steps"][4]["action"]
        self.assertEqual(plan["assets"], readback["assets"])
        self.assertTrue(readback["requireExactAssetSet"])
        self.assertEqual("application/octet-stream", readback["accept"])
        self.assertIn("complete file", readback["comparison"])
        decode = plan["steps"][5]["action"]
        self.assertTrue(decode["notLocalSource"])
        self.assertIn("step 05", decode["input"])
        self.assertIn("-xerror", decode["command"])
        self.assertIn("0:v:0", decode["command"])
        self.assertIn("0:a:0", decode["command"])

    def test_missing_or_mismatched_asset_readback_fails_generation(self):
        self.asset_plan["assetApiReadbackChecklist"].pop()
        self.write_fixtures()
        with self.assertRaisesRegex(planner.PlanError, "six-asset API readback checklist"):
            self.build()
        self.asset_plan = self.asset_fixture()
        self.asset_plan["assetApiReadbackChecklist"][2]["expectedSha256"] = "0" * 64
        self.write_fixtures()
        with self.assertRaisesRegex(planner.PlanError, "readback SHA expectation mismatch"):
            self.build()

    def test_nonforce_push_release_target_and_final_head_hold_are_explicit(self):
        plan = self.build()
        push = plan["steps"][1]["action"]
        self.assertEqual(["git", "push", "origin", "full-version:main"], push["command"])
        self.assertFalse(push["force"])
        self.assertFalse(push["forceWithLease"])
        release = plan["steps"][3]["action"]
        self.assertEqual(planner.RELEASE_TAG, release["payload"]["tag_name"])
        self.assertEqual("{finalHead}", release["payload"]["target_commitish"])
        self.assertTrue(release["finalHeadRebuildRequired"])
        self.assertIsNone(plan["target"]["finalHead"])
        self.assertEqual(planner.BASE_COMMIT, plan["target"]["fixedBaseCommit"])
        self.assertEqual(planner.BASE_COMMIT, plan["assetContract"]["sourceHead"])

    def test_branch_protection_requires_pr_one_review_and_disables_force_delete(self):
        plan = self.build()
        payload = plan["steps"][7]["action"]["payload"]
        self.assertEqual(1, payload["required_pull_request_reviews"]["required_approving_review_count"])
        self.assertTrue(payload["required_pull_request_reviews"]["dismiss_stale_reviews"])
        self.assertTrue(payload["required_pull_request_reviews"]["require_last_push_approval"])
        self.assertFalse(payload["allow_force_pushes"])
        self.assertFalse(payload["allow_deletions"])
        self.assertFalse(payload["lock_branch"])
        self.assertIsNone(payload["restrictions"])
        self.assertEqual(plan["ci"]["requiredChecks"], payload["required_status_checks"]["contexts"])
        external = plan["steps"][8]["action"]
        self.assertTrue(external["externalForkPrRequired"])
        self.assertTrue(external["noAdminBypass"])
        self.assertIn("unreviewed merge", external["mustReject"])

    def test_final_anonymous_acceptance_covers_all_required_surfaces(self):
        plan = self.build()
        action = plan["steps"][-1]["action"]
        self.assertEqual("none", action["authentication"])
        self.assertFalse(action["credentialForwarding"])
        self.assertIn("git", action["clone"]["command"])
        self.assertIn("README", action["readme"]["verify"])
        self.assertEqual(6, len(action["release"]["assetUrls"]))
        self.assertEqual(plan["ci"]["requiredChecks"], action["actions"]["requiredChecks"])
        self.assertTrue(action["apiWriteIsNotCompletionProof"])
        for name in planner.ASSET_NAMES:
            self.assertTrue(any(url.endswith("/" + name) for url in action["release"]["assetUrls"]))

    def test_cli_is_deterministic_local_only_and_does_not_execute_plan(self):
        first = self.root / "first.json"
        second = self.root / "second.json"
        base_args = [
            "--workflow", str(self.workflow),
            "--asset-plan", str(self.asset_path),
            "--rights-inventory", str(self.rights_path),
            "--github-preflight", str(self.preflight_path),
        ]
        with mock.patch.object(socket, "create_connection", side_effect=AssertionError("network forbidden")), \
             mock.patch.object(urllib.request, "urlopen", side_effect=AssertionError("network forbidden")), \
             mock.patch.object(subprocess, "run", side_effect=AssertionError("execution forbidden")):
            self.assertEqual(0, planner.main(base_args + ["--output", str(first)]))
            self.assertEqual(0, planner.main(base_args + ["--output", str(second)]))
        self.assertEqual(first.read_bytes(), second.read_bytes())
        generated = json.loads(first.read_text(encoding="utf-8"))
        self.assertFalse(generated["networkPerformed"])
        self.assertEqual([], generated["externalMutationsPerformed"])
        self.assertFalse(generated["externalMutationsAuthorizedByThisArtifact"])
        self.assertFalse(generated["readyForExternalMutation"])
        self.assertEqual("BLOCKED", generated["status"])
        with self.assertRaisesRegex(planner.PlanError, "refusing to overwrite"):
            planner.write_plan(first, generated)

    def test_runbook_matches_current_cli_order_and_protection_contract(self):
        plan = self.build()
        runbook = (ROOT / "full/docs/PUBLIC_RELEASE_RUNBOOK.md").read_text(encoding="utf-8")
        for argument in ("--workflow", "--asset-plan", "--rights-inventory", "--github-preflight", "--output"):
            self.assertIn(argument, runbook)
        for step in plan["steps"]:
            self.assertIn(step["id"], runbook)
        for text in ("readyForExternalMutation=false", "allow_force_pushes", "allow_deletions", "required_approving_review_count", "Release Asset API", "ffmpeg -v error -xerror"):
            self.assertIn(text, runbook)
        self.assertNotIn("--repository .", runbook)
        self.assertNotIn("finalIntegratedHead=null", runbook)

    def test_input_fingerprints_and_protected_boundaries_are_bound(self):
        plan = self.build()
        for key, path in (("workflow", self.workflow), ("assetPlan", self.asset_path), ("rightsInventory", self.rights_path), ("githubPreflight", self.preflight_path)):
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), plan["inputs"][key]["sha256"])
        boundaries = plan["protectedBoundaries"]
        self.assertEqual("c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07", boundaries["mainWorktreeDocumentSha256"])
        self.assertTrue(boundaries["sharedReadmeAndCiReadOnly"])
        self.assertTrue(boundaries["forbidStageResetStashOrOverwrite"])

    def test_tampered_ci_or_protection_checks_are_rejected_against_real_workflow(self):
        plan = self.build()
        expected = list(plan["ci"]["requiredChecks"])
        plan["ci"]["requiredChecks"] = ["guessed-check"] * 3
        with self.assertRaisesRegex(planner.PlanError, "required checks|actual workflow"):
            planner.validate_plan(plan, expected, plan["assets"])
        plan = self.build()
        plan["steps"][7]["action"]["payload"]["required_status_checks"]["contexts"] = ["python"]
        with self.assertRaisesRegex(planner.PlanError, "branch protection checks"):
            planner.validate_plan(plan, expected, plan["assets"])


if __name__ == "__main__":
    unittest.main()
