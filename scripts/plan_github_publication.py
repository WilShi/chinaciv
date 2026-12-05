#!/usr/bin/env python3
"""Generate a deterministic, non-executing ChinaCiv GitHub publication plan."""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re


REPOSITORY = "WilShi/chinaciv"
SOURCE_BRANCH = "full-version"
DEFAULT_BRANCH = "main"
RELEASE_TAG = "chinaciv-final-showcase-v1"
MASTER_ASSET = "chinaciv-final-showcase-1080p.mp4"
ASSET_NAMES = (
    MASTER_ASSET,
    "chinaciv-final-showcase.zh-CN.srt",
    "chinaciv-final-showcase.zh-CN.ass",
    "chinaciv-final-showcase-verification.json",
    "chinaciv-final-showcase-manifest.json",
    "chinaciv-final-showcase-source.zip",
)
MANDATORY_CHECKS = ("python", "node", "browser")
RIGHTS_PATTERN = re.compile(
    r"Overall public redistribution status: \*\*(ALLOW_BY_EXPLICIT_EVIDENCE|REVIEW|BLOCK)\*\*"
)
SHA1_PATTERN = re.compile(r"[0-9a-f]{40}\Z")
SHA256_PATTERN = re.compile(r"[0-9a-f]{64}\Z")


class PlanError(RuntimeError):
    """Input metadata cannot support a truthful static publication plan."""


def require(condition: bool, message: str) -> None:
    if not condition:
        raise PlanError(message)


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def load_json_object(path: Path) -> tuple[dict, str]:
    try:
        payload = path.read_bytes()
        value = json.loads(payload.decode("utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise PlanError(f"cannot read JSON object {path}: {error}") from error
    require(isinstance(value, dict), f"{path}: top-level JSON must be an object")
    return value, sha256_bytes(payload)


def parse_workflow(text: str) -> dict:
    """Read job IDs and required triggers without executing or resolving YAML."""
    require(isinstance(text, str) and text.strip(), "CI workflow is empty")
    require(re.search(r"(?m)^jobs:\s*$", text) is not None, "CI workflow has no jobs mapping")
    job_ids = []
    for match in re.finditer(r"(?m)^  ([A-Za-z0-9_-]+):\s*$", text):
        job_id = match.group(1)
        following = text[match.end() :]
        next_job = re.search(r"(?m)^  [A-Za-z0-9_-]+:\s*$", following)
        body = following[: next_job.start()] if next_job else following
        if re.search(r"(?m)^    runs-on:\s*\S+", body):
            job_ids.append(job_id)
    require(len(job_ids) == len(set(job_ids)), "CI workflow contains duplicate runnable job IDs")
    require(job_ids, "CI workflow contains no runnable jobs")
    missing = [job for job in MANDATORY_CHECKS if job not in job_ids]
    require(not missing, f"CI workflow is missing mandatory jobs: {', '.join(missing)}")
    triggers = [
        trigger
        for trigger in ("push", "pull_request", "workflow_dispatch")
        if re.search(rf"(?m)^  {trigger}:\s*(?:#.*)?$", text)
    ]
    require(
        "push" in triggers and "pull_request" in triggers,
        "CI must run for both push and pull_request before branch protection can require it",
    )
    return {"requiredChecks": job_ids, "triggers": triggers}


def validate_asset_plan(plan: dict) -> list[dict]:
    require(plan.get("schemaVersion") == 1, "unsupported local Release asset plan schema")
    require(
        plan.get("scope") == "local-dry-run-not-a-release",
        "asset input must be the held local dry run, not a claimed Release",
    )
    require(plan.get("userApproved") is True, "exact V2.1 user approval is not recorded")
    approval = plan.get("userApproval")
    require(isinstance(approval, dict), "asset plan has no scoped user-approval record")
    require(
        SHA256_PATTERN.fullmatch(str(approval.get("masterSha256", ""))) is not None
        and SHA256_PATTERN.fullmatch(str(approval.get("previewSha256", ""))) is not None,
        "user approval must bind exact master and preview SHA-256 values",
    )
    require(
        approval.get("masterSha256") != approval.get("previewSha256"),
        "master and preview approval identities must differ",
    )
    require(
        SHA1_PATTERN.fullmatch(str(plan.get("sourceHead", ""))) is not None,
        "asset plan sourceHead must be a full lowercase commit ID",
    )
    release = plan.get("release")
    require(isinstance(release, dict), "asset plan has no release identity")
    require(release.get("repository") == REPOSITORY, "asset plan targets another repository")
    require(release.get("tag") == RELEASE_TAG, "asset plan targets another Release tag")
    require(release.get("created") is False, "asset plan unexpectedly claims a created Release")
    require(release.get("uploadedAssets") == [], "asset plan unexpectedly claims uploaded assets")
    require(release.get("assetApiReadback") is False, "asset plan unexpectedly claims API readback")
    require(release.get("postUploadFullDecode") is False, "asset plan unexpectedly claims upload decode")
    require(release.get("visibilityChanged") is False, "asset plan unexpectedly claims visibility change")

    assets = plan.get("assets")
    require(isinstance(assets, list) and len(assets) == len(ASSET_NAMES), "asset plan must contain exactly six assets")
    by_name = {}
    for asset in assets:
        require(isinstance(asset, dict), "asset descriptor must be an object")
        name = asset.get("name")
        require(isinstance(name, str) and name not in by_name, "asset names must be unique strings")
        require(
            isinstance(asset.get("bytes"), int)
            and not isinstance(asset.get("bytes"), bool)
            and asset["bytes"] > 0,
            f"asset has invalid byte count: {name}",
        )
        require(
            SHA256_PATTERN.fullmatch(str(asset.get("sha256", ""))) is not None,
            f"asset has invalid SHA-256: {name}",
        )
        by_name[name] = asset
    require(set(by_name) == set(ASSET_NAMES), "asset names differ from the stable six-asset contract")

    checklist = plan.get("assetApiReadbackChecklist")
    require(isinstance(checklist, list) and len(checklist) == len(ASSET_NAMES), "six-asset API checklist is required")
    checklist_by_name = {}
    for item in checklist:
        require(isinstance(item, dict), "asset readback checklist row must be an object")
        name = item.get("asset")
        require(name in by_name and name not in checklist_by_name, "readback checklist has an unknown/duplicate asset")
        asset = by_name[name]
        require(item.get("status") == "PENDING", f"readback already claimed or malformed for {name}")
        require(item.get("expectedBytes") == asset["bytes"], f"readback byte mismatch for {name}")
        require(item.get("expectedSha256") == asset["sha256"], f"readback SHA mismatch for {name}")
        require("Release Asset API" in str(item.get("operation", "")), f"API readback operation missing for {name}")
        checklist_by_name[name] = item
    require(set(checklist_by_name) == set(ASSET_NAMES), "readback checklist does not cover all six assets")
    require(
        plan.get("postUploadFullDecode", {}).get("asset") == MASTER_ASSET
        and plan["postUploadFullDecode"].get("status") == "PENDING",
        "post-upload full decode must target the pending master readback",
    )

    return [
        {
            "name": name,
            "expectedBytes": by_name[name]["bytes"],
            "expectedSha256": by_name[name]["sha256"],
            "assetApiReadback": "PENDING",
            "postUploadFullDecode": "PENDING" if name == MASTER_ASSET else "NOT_APPLICABLE",
        }
        for name in ASSET_NAMES
    ]


def step(
    identifier: str,
    depends_on: list[str],
    mutation_class: str,
    external_mutation: bool,
    verification: list[str],
    status: str = "PENDING",
) -> dict:
    return {
        "id": identifier,
        "dependsOn": depends_on,
        "status": status,
        "mutationClass": mutation_class,
        "externalMutation": external_mutation,
        "verification": verification,
    }


def build_plan(repository: Path, asset_plan_path: Path) -> dict:
    repository = repository.expanduser().resolve()
    workflow_path = repository / ".github/workflows/ci.yml"
    rights_path = repository / "full/docs/PUBLIC_DATA_RIGHTS.md"
    try:
        workflow_bytes = workflow_path.read_bytes()
        workflow_text = workflow_bytes.decode("utf-8")
        rights_bytes = rights_path.read_bytes()
        rights_text = rights_bytes.decode("utf-8")
    except (OSError, UnicodeError) as error:
        raise PlanError(f"cannot read repository publication inputs: {error}") from error
    workflow = parse_workflow(workflow_text)
    rights_match = RIGHTS_PATTERN.search(rights_text)
    require(rights_match is not None, "public rights report has no explicit aggregate status")
    rights_status = rights_match.group(1)
    asset_plan, asset_plan_sha256 = validate_and_load_assets(asset_plan_path)
    assets = validate_asset_plan(asset_plan)
    checks = workflow["requiredChecks"]

    gates = [
        {
            "id": "exact-v21-user-approval",
            "status": "PASS",
            "scope": "Exact V2.1 master/preview content and visual approval only",
            "masterSha256": asset_plan["userApproval"]["masterSha256"],
            "previewSha256": asset_plan["userApproval"]["previewSha256"],
        },
        {
            "id": "third-party-rights-clearance",
            "status": rights_status,
            "required": "ALLOW_BY_EXPLICIT_EVIDENCE",
            "note": "Project evidence classification, not legal advice; user approval does not clear third-party rights.",
        },
        {"id": "final-head-local-verification", "status": "PENDING"},
        {"id": "github-readonly-preflight", "status": "PENDING"},
        {"id": "remote-ci-python-node-browser", "status": "PENDING", "requiredChecks": checks},
        {"id": "release-asset-api-readback-and-decode", "status": "PENDING", "assetCount": 6},
        {"id": "anonymous-public-verification", "status": "PENDING"},
    ]
    steps = [
        step(
            "final-head-reaudit",
            [],
            "local-verification",
            False,
            [
                "Rebuild six assets from the actual final integrated HEAD and exact approved V2.1 media.",
                "Run full-history/current-tree credential, rights and large-file checks without rewriting history.",
                "Run JS, syntax, HTTP, contracts, root MVP, full-input and direct Chromium/media gates.",
                "Preserve docs/DATA_SOURCES_FULL.md as unstaged and never stage/reset/stash/overwrite it.",
            ],
        ),
        step(
            "rights-clearance",
            [],
            "owner-evidence-decision",
            False,
            [
                "Resolve every BLOCK and REVIEW source, derivative, history and embedded-media scope with explicit evidence.",
                "Keep public map deployment separate; DataV is not an approved standard map.",
            ],
            status="BLOCK" if rights_status == "BLOCK" else "PENDING",
        ),
        step(
            "github-readonly-preflight",
            ["final-head-reaudit", "rights-clearance"],
            "network-read-only",
            False,
            [
                f"Authenticate and read {REPOSITORY}; confirm private visibility, default branch {DEFAULT_BRANCH}, remote refs and push grant.",
                "Verify PAT repo and workflow scopes from authenticated evidence; never delete CI to bypass workflow permission.",
                "Treat TLS/no-HTTP results as network BLOCK, not as proof of missing permission or scope.",
            ],
        ),
        step(
            "nonforce-push-full-version-to-main",
            ["github-readonly-preflight"],
            "git-push",
            True,
            [
                f"While the repository is still private, push {SOURCE_BRANCH}:{DEFAULT_BRANCH} without force or history rewrite.",
                "Read back the remote main commit and require exact equality with the audited final HEAD.",
            ],
        ),
        step(
            "remote-ci-verification",
            ["nonforce-push-full-version-to-main"],
            "ci-read-only",
            False,
            [
                "Observe the actual GitHub Actions run for the pushed final HEAD; do not reuse local green results as remote CI.",
                "Require successful checks derived from .github/workflows/ci.yml: " + ", ".join(checks),
            ],
        ),
        step(
            "create-release-and-upload-six-assets",
            ["remote-ci-verification"],
            "release-write",
            True,
            [
                f"Create the non-draft {RELEASE_TAG} Release at the verified final commit.",
                "Upload exactly six stable assets; do not upload the preview, video-only intermediate, WAV or raw operational evidence.",
            ],
        ),
        step(
            "release-asset-api-readback-and-full-decode",
            ["create-release-and-upload-six-assets"],
            "network-read-only",
            False,
            [
                "Download every uploaded asset through the Release Asset API and compare exact bytes and SHA-256 with this plan's final-HEAD regeneration.",
                f"Fully decode the downloaded {MASTER_ASSET} audio and video with ffmpeg -xerror; local decode is not a substitute.",
            ],
        ),
        step(
            "public-visibility-and-issues",
            ["release-asset-api-readback-and-full-decode"],
            "repository-visibility-and-settings",
            True,
            [
                f"Only after all code, CI, rights, media and readback gates pass, make {REPOSITORY} public and enable issues.",
                "Set the public description/topics; source publication does not authorize public map deployment.",
            ],
        ),
        step(
            "main-pr-review-and-branch-protection",
            ["public-visibility-and-issues", "remote-ci-verification"],
            "branch-protection",
            True,
            [
                f"Protect {DEFAULT_BRANCH}: require pull requests and at least one approving human review before merge.",
                "Forbid force pushes and deletion; require actual checks: " + ", ".join(checks),
                "Keep external contribution functional; maintainer review and green CI are required, not a locked repository.",
            ],
        ),
        step(
            "anonymous-public-verification",
            ["main-pr-review-and-branch-protection"],
            "anonymous-read-only",
            False,
            [
                f"Without credentials, verify https://github.com/{REPOSITORY}, public clone, README images and Release links.",
                f"Anonymously download all six assets from https://github.com/{REPOSITORY}/releases/tag/{RELEASE_TAG} and recheck bytes/SHA-256.",
                "Verify public Actions python/node/browser status and the external-PR/maintainer-review path before announcing publication.",
            ],
        ),
    ]
    validate_steps(steps)
    return {
        "schemaVersion": 1,
        "kind": "static-publication-plan-no-execution",
        "status": "BLOCKED" if rights_status == "BLOCK" else "PENDING",
        "ready": False,
        "readyForExternalMutation": False,
        "target": {
            "repository": REPOSITORY,
            "sourceBranch": SOURCE_BRANCH,
            "defaultBranch": DEFAULT_BRANCH,
            "releaseTag": RELEASE_TAG,
            "releaseUrl": f"https://github.com/{REPOSITORY}/releases/tag/{RELEASE_TAG}",
            "candidateSourceHead": asset_plan["sourceHead"],
            "finalIntegratedHead": None,
        },
        "inputs": {
            "assetPlanSha256": asset_plan_sha256,
            "workflowSha256": sha256_bytes(workflow_bytes),
            "rightsReportSha256": sha256_bytes(rights_bytes),
            "workflowPath": ".github/workflows/ci.yml",
            "rightsReportPath": "full/docs/PUBLIC_DATA_RIGHTS.md",
            "note": "Hashes bind local inputs; they are not evidence that any pending gate has passed.",
        },
        "workflow": workflow,
        "requiredChecks": checks,
        "assets": assets,
        "gates": gates,
        "steps": steps,
        "publicationSequence": [row["id"] for row in steps],
        "branchProtectionPlan": {
            "branch": DEFAULT_BRANCH,
            "requirePullRequest": True,
            "requiredApprovingReviewCount": 1,
            "requiredChecks": checks,
            "allowForcePushes": False,
            "allowDeletions": False,
        },
        "protectedBoundaries": {
            "unstagedDocument": "docs/DATA_SOURCES_FULL.md",
            "forbidStageResetStashOrOverwrite": True,
            "forbidHistoryRewrite": True,
            "forbidCiDeletionOrBypass": True,
            "publicMapDeploymentAuthorized": False,
            "productionDataMayChangeOnlyInAnExplicitDataTask": True,
        },
        "networkAccessPerformed": False,
        "externalMutationsPerformed": [],
        "note": "This deterministic plan performs no network, push, Release, visibility, branch-protection or deployment operation. A BLOCK/REVIEW rights status or any PENDING gate prevents readiness.",
    }


def validate_and_load_assets(path: Path) -> tuple[dict, str]:
    return load_json_object(path.expanduser().resolve())


def validate_steps(steps: list[dict]) -> None:
    identifiers = [row["id"] for row in steps]
    require(len(identifiers) == len(set(identifiers)), "publication step IDs must be unique")
    seen = set()
    for row in steps:
        for dependency in row["dependsOn"]:
            require(dependency in seen, f"publication step {row['id']} has a missing/non-earlier dependency: {dependency}")
        require(row["status"] in {"PENDING", "BLOCK"}, "static plan cannot claim an executed step")
        require(
            row["externalMutation"]
            == (row["mutationClass"] in {"git-push", "release-write", "repository-visibility-and-settings", "branch-protection"}),
            f"mutation classification mismatch: {row['id']}",
        )
        seen.add(row["id"])
    require(identifiers[-1] == "anonymous-public-verification", "anonymous verification must be last")


def write_plan(plan: dict, output: Path) -> None:
    output = output.expanduser().absolute()
    require(not output.exists(), f"refusing to overwrite existing plan: {output}")
    require(not output.is_symlink(), f"output must not be a symlink: {output}")
    output.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(plan, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    try:
        with output.open("x", encoding="utf-8") as stream:
            stream.write(payload)
    except FileExistsError as error:
        raise PlanError(f"refusing to overwrite existing plan: {output}") from error


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--repository",
        type=Path,
        default=Path(__file__).resolve().parents[1],
        help="ChinaCiv repository/worktree; defaults to this script's repository",
    )
    parser.add_argument("--asset-plan", type=Path, required=True, help="held local-release-plan.json input")
    parser.add_argument("--output", type=Path, required=True, help="new generated-plan.json output; never overwritten")
    return parser


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        plan = build_plan(args.repository, args.asset_plan)
        write_plan(plan, args.output)
    except (PlanError, OSError) as error:
        parser.exit(1, f"publication plan failed: {error}\n")
    print(f"status: {plan['status']}")
    print(f"ready: {str(plan['ready']).lower()}")
    print(f"required checks: {', '.join(plan['requiredChecks'])}")
    print(f"assets: {len(plan['assets'])}")
    print(f"steps: {len(plan['steps'])}")
    print(f"output: {args.output.expanduser().absolute()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
