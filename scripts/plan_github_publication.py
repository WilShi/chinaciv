#!/usr/bin/env python3
"""Generate a deterministic, plan-only GitHub publication orchestration.

This program reads local CI and evidence files and writes one local JSON file.
It deliberately contains no network client, credential handling, or GitHub
mutation implementation. A generated plan is evidence of orchestration, not
authorization to execute it.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import json
from pathlib import Path
import re
import sys
from typing import Any


BASE_COMMIT = "fc6a39de3373a0aa0b95e0336412b755198f5fae"
REPOSITORY = "WilShi/chinaciv"
BRANCH = "main"
SOURCE_REF = "full-version"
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
MANDATORY_JOB_IDS = ("python", "node", "browser")
GLOBAL_GATE_IDS = (
    "exact-v21-user-approval",
    "public-redistribution-rights",
    "final-integrated-head-reaudit",
)
STEP_IDS = (
    "01-readonly-github-preflight",
    "02-nonforce-push-private-main",
    "03-verify-remote-head-and-ci",
    "04-create-release-and-upload-six-assets",
    "05-release-asset-api-readback",
    "06-full-decode-uploaded-master",
    "07-public-visibility-issues-metadata",
    "08-protect-main",
    "09-verify-external-pr-human-review",
    "10-final-anonymous-verification",
)
PASS = "PASS"
BLOCK = "BLOCK"
PENDING = "PENDING"
READY = "READY"


class PlanError(RuntimeError):
    """Local input or generated-plan contract error."""


def require(condition: bool, message: str) -> None:
    if not condition:
        raise PlanError(message)


def load_json(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise PlanError(f"cannot read JSON input {path}: {error}") from error
    require(isinstance(value, dict), f"{path}: top-level JSON must be an object")
    return value


def _yaml_scalar(raw: str) -> str:
    value = raw.strip()
    if value.startswith('"'):
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError as error:
            raise PlanError(f"unsupported quoted CI job name: {value}") from error
        require(isinstance(parsed, str), "CI job name must be a string")
        return parsed
    if value.startswith("'"):
        require(value.endswith("'") and len(value) >= 2, "unterminated CI job name")
        return value[1:-1].replace("''", "'")
    return re.split(r"\s+#", value, maxsplit=1)[0].strip()


def parse_ci_jobs(workflow: Path) -> list[dict[str, str]]:
    """Read direct job IDs and optional job-level display names from Actions YAML.

    This is intentionally a narrow parser for the job-mapping contract, not a
    general YAML implementation. It never returns step names as check contexts.
    """

    try:
        lines = workflow.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeError) as error:
        raise PlanError(f"cannot read workflow {workflow}: {error}") from error

    jobs: list[dict[str, str]] = []
    seen: set[str] = set()
    in_jobs = False
    current: dict[str, str] | None = None
    for line_number, line in enumerate(lines, start=1):
        require("\t" not in line[: len(line) - len(line.lstrip())], f"{workflow}:{line_number}: tab indentation")
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        indent = len(line) - len(line.lstrip(" "))
        if not in_jobs:
            if indent == 0 and re.fullmatch(r"jobs\s*:\s*(?:#.*)?", stripped):
                in_jobs = True
            continue
        if indent == 0:
            break
        job_match = re.fullmatch(r"([A-Za-z0-9_-]+)\s*:\s*(?:#.*)?", stripped)
        if indent == 2 and job_match:
            job_id = job_match.group(1)
            require(job_id not in seen, f"{workflow}:{line_number}: duplicate job {job_id}")
            current = {"jobId": job_id, "checkName": job_id}
            jobs.append(current)
            seen.add(job_id)
            continue
        if current is not None and indent == 4:
            name_match = re.fullmatch(r"name\s*:\s*(.+)", stripped)
            if name_match:
                name = _yaml_scalar(name_match.group(1))
                require(bool(name), f"{workflow}:{line_number}: empty job name")
                current["checkName"] = name

    require(in_jobs, f"{workflow}: no top-level jobs mapping")
    missing = [job_id for job_id in MANDATORY_JOB_IDS if job_id not in seen]
    require(not missing, f"{workflow}: missing mandatory CI jobs: {', '.join(missing)}")
    return jobs


def required_checks(jobs: list[dict[str, str]]) -> list[str]:
    """Require every real job, while explicitly guaranteeing the three core jobs."""

    return [job["checkName"] for job in jobs]


def parse_ci_triggers(workflow: Path) -> list[str]:
    """Return top-level workflow triggers and require both push and PR CI."""

    try:
        lines = workflow.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeError) as error:
        raise PlanError(f"cannot read workflow {workflow}: {error}") from error
    triggers: list[str] = []
    in_on = False
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        indent = len(line) - len(line.lstrip(" "))
        if not in_on:
            on_match = re.fullmatch(r"(?:on|['\"]on['\"])\s*:\s*(.*)", stripped)
            if indent == 0 and on_match:
                inline = on_match.group(1).strip()
                if inline:
                    require(inline.startswith("[") and inline.endswith("]"), f"{workflow}: unsupported inline on mapping")
                    triggers = [_yaml_scalar(item) for item in inline[1:-1].split(",") if item.strip()]
                    require("push" in triggers and "pull_request" in triggers, f"{workflow}: CI must run for both push and pull_request")
                    return triggers
                in_on = True
            continue
        if indent == 0:
            break
        trigger_match = re.fullmatch(r"([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(?:#.*)?", stripped)
        if indent == 2 and trigger_match:
            triggers.append(trigger_match.group(1))
    require(in_on, f"{workflow}: no top-level on trigger mapping")
    require("push" in triggers and "pull_request" in triggers, f"{workflow}: CI must run for both push and pull_request")
    return triggers


def _valid_sha(value: Any) -> bool:
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{64}", value) is not None


def load_assets(asset_plan: dict[str, Any]) -> tuple[list[dict[str, Any]], str]:
    require(asset_plan.get("schemaVersion") == 1, "unsupported local Release asset plan schema")
    require(asset_plan.get("scope") == "local-dry-run-not-a-release", "asset input must be a local dry run, not a claimed Release")
    require(asset_plan.get("status") == "held-for-rights-clearance-and-final-head-reaudit", "asset input must retain its explicit release hold")
    source_head = asset_plan.get("sourceHead")
    require(isinstance(source_head, str) and re.fullmatch(r"[0-9a-f]{40}", source_head) is not None, "asset plan sourceHead must be an exact lowercase Git commit")
    release = asset_plan.get("release", {})
    require(release.get("repository") == REPOSITORY, "asset plan repository mismatch")
    require(release.get("tag") == RELEASE_TAG, "asset plan Release tag mismatch")
    require(release.get("created") is False, "asset plan unexpectedly claims a created Release")
    require(release.get("uploadedAssets") == [], "asset plan unexpectedly claims uploaded assets")
    require(release.get("assetApiReadback") is False, "asset plan unexpectedly claims API readback")
    require(release.get("postUploadFullDecode") is False, "asset plan unexpectedly claims post-upload decode")
    require(release.get("visibilityChanged") is False, "asset plan unexpectedly claims visibility mutation")
    require(
        asset_plan.get("sourceArchive", {}).get("rebuildRequiredAtFinalHead") is True,
        "source archive must require a final-integrated-HEAD rebuild",
    )

    raw_assets = asset_plan.get("assets")
    require(isinstance(raw_assets, list), "asset plan assets must be a list")
    require(tuple(item.get("name") for item in raw_assets) == ASSET_NAMES, "asset plan must contain the exact ordered six assets")
    assets: list[dict[str, Any]] = []
    for item in raw_assets:
        require(isinstance(item.get("bytes"), int) and not isinstance(item["bytes"], bool) and item["bytes"] > 0, f"invalid byte count for {item.get('name')}")
        require(_valid_sha(item.get("sha256")), f"invalid SHA-256 for {item.get('name')}")
        assets.append({"name": item["name"], "bytes": item["bytes"], "sha256": item["sha256"]})

    checklist = asset_plan.get("assetApiReadbackChecklist")
    require(isinstance(checklist, list) and len(checklist) == len(assets), "six-asset API readback checklist is required")
    for asset, readback in zip(assets, checklist):
        require(readback.get("asset") == asset["name"], f"readback asset mismatch for {asset['name']}")
        require(readback.get("expectedBytes") == asset["bytes"], f"readback byte expectation mismatch for {asset['name']}")
        require(readback.get("expectedSha256") == asset["sha256"], f"readback SHA expectation mismatch for {asset['name']}")
        require(readback.get("status") == PENDING, f"readback must remain pending before upload: {asset['name']}")
        require("Release Asset API" in readback.get("operation", ""), f"readback is not explicitly an API operation: {asset['name']}")

    post_decode = asset_plan.get("postUploadFullDecode", {})
    require(post_decode.get("asset") == MASTER_ASSET, "post-upload decode must target the uploaded master")
    require(post_decode.get("status") == PENDING, "post-upload master decode must remain pending")

    approval = asset_plan.get("userApproval", {})
    approval_scope = approval.get("scope", "")
    approval_passes = (
        asset_plan.get("userApproved") is True
        and bool(approval.get("approvedAt"))
        and approval.get("masterSha256") == assets[0]["sha256"]
        and _valid_sha(approval.get("previewSha256"))
        and approval.get("previewSha256") != approval.get("masterSha256")
        and "V2.1" in approval_scope
        and "third-party rights" in approval_scope
    )
    return assets, PASS if approval_passes else PENDING


def _status(value: Any) -> str:
    if value == PASS:
        return PASS
    if value == BLOCK:
        return BLOCK
    return PENDING


def _gate(gate_id: str, status: str, summary: str, evidence: str) -> dict[str, Any]:
    return {
        "id": gate_id,
        "status": status,
        "blocking": True,
        "summary": summary,
        "evidence": evidence,
    }


def build_gates(
    rights: dict[str, Any],
    preflight: dict[str, Any],
    asset_path: Path,
    rights_path: Path,
    preflight_path: Path,
    video_status: str,
) -> list[dict[str, Any]]:
    rights_status = _status(rights.get("overallStatus"))
    final_audit_status = _status(rights.get("finalIntegratedHeadReaudit"))
    repository = preflight.get("repository", {})
    workflow = preflight.get("workflowPushReadiness", {})
    observed_scopes = workflow.get("observedScopes", [])
    preflight_passes = (
        preflight.get("status") == READY
        and preflight.get("targetRepository") == REPOSITORY
        and preflight.get("network", {}).get("status") == "CONNECTED"
        and preflight.get("http", {}).get("status") == "RESPONSES_CLASSIFIED"
        and preflight.get("authentication", {}).get("ghAuthenticated") is True
        and repository.get("fullName") == REPOSITORY
        and repository.get("defaultBranch") == BRANCH
        and repository.get("private") is True
        and repository.get("source") == "authenticated_api"
        and repository.get("identityMatches") is True
        and repository.get("defaultBranchMatches") is True
        and repository.get("permissions", {}).get("push") is True
        and workflow.get("repositoryPushPermission") is True
    )
    scopes_pass = (
        workflow.get("status") == READY
        and workflow.get("ready") is True
        and all(scope in observed_scopes for scope in ("repo", "workflow"))
        and workflow.get("repoScope") == "SATISFIED"
        and workflow.get("workflowScope") == "SATISFIED"
        and bool(workflow.get("scopeSource"))
        and workflow.get("ciBypassOrDeletion") == "FORBIDDEN"
    )
    preflight_status = PASS if preflight_passes else (BLOCK if preflight.get("status") == BLOCK else PENDING)
    scope_status = PASS if scopes_pass else (BLOCK if workflow.get("status") == BLOCK else PENDING)

    gates = [
        _gate("exact-v21-user-approval", video_status, "Exact V2.1 master/preview approval only; inherited third-party rights remain separate.", str(asset_path)),
        _gate("public-redistribution-rights", rights_status, "Whole repository/history, source caches, derivatives and inherited media require documented redistribution clearance; this inventory is not legal advice.", str(rights_path)),
        _gate("final-integrated-head-reaudit", final_audit_status, "Rebuild the source archive and reaudit history, tree and all assets at the actual integrated final HEAD.", str(rights_path)),
        _gate("github-readonly-preflight", preflight_status, "Re-establish network/TLS and authenticated readback of exact repository, private visibility, main default branch and push permission before pushing.", str(preflight_path)),
        _gate("repo-and-workflow-scopes", scope_status, "Observed classic PAT response headers must include repo and workflow; UNKNOWN is not proof of a missing scope. Never delete or bypass CI.", str(preflight_path)),
    ]
    for gate_id, summary in (
        ("private-main-nonforce-push", "Push full-version to private main without force and read back the exact remote HEAD."),
        ("remote-required-ci", "The actual CI python/node/browser checks must complete successfully for the final pushed commit."),
        ("release-six-assets-uploaded", "Create the stable-tag Release at the final commit and upload exactly the six regenerated final assets."),
        ("six-asset-api-sha-readback", "Download every uploaded asset through the Release Asset API and compare exact bytes and SHA-256."),
        ("uploaded-master-full-decode", "Fully decode both audio and video from the API-readback master with ffmpeg -xerror and no errors."),
        ("public-visibility-issues", "Only after all prior gates pass, set public visibility, enable issues and verify description/topics."),
        ("main-branch-protection", "Protect main with PRs, one human approval, actual required CI checks, and no force-push or deletion."),
        ("external-pr-human-review", "Verify an authorized external-fork PR cannot merge without the required human review and green checks; do not use an admin bypass."),
        ("anonymous-publication", "Without credentials verify clone, README media/links, Release/all asset downloads and Actions at the final HEAD."),
    ):
        gates.append(_gate(gate_id, PENDING, summary, "No execution or remote mutation performed by this plan generator."))
    return gates


def branch_protection_payload(checks: list[str]) -> dict[str, Any]:
    return {
        "required_status_checks": {"strict": True, "contexts": list(checks)},
        "enforce_admins": True,
        "required_pull_request_reviews": {
            "dismiss_stale_reviews": True,
            "require_code_owner_reviews": False,
            "required_approving_review_count": 1,
            "require_last_push_approval": True,
        },
        "restrictions": None,
        "required_conversation_resolution": True,
        "allow_force_pushes": False,
        "allow_deletions": False,
        "lock_branch": False,
    }


def build_steps(assets: list[dict[str, Any]], checks: list[str]) -> list[dict[str, Any]]:
    protection = branch_protection_payload(checks)
    asset_urls = [
        f"https://github.com/{REPOSITORY}/releases/download/{RELEASE_TAG}/{asset['name']}"
        for asset in assets
    ]
    definitions: list[tuple[str, str, str, list[str], list[str], dict[str, Any]]] = [
        (
            STEP_IDS[0],
            "Re-run bounded authenticated read-only preflight while the repository is private",
            "read-only-network",
            [],
            ["github-readonly-preflight", "repo-and-workflow-scopes"],
            {
                "methods": ["GET"],
                "repositoryApi": f"/repos/{REPOSITORY}",
                "identityApi": "/user",
                "requiredObservedScopes": ["repo", "workflow"],
                "requiredRepository": REPOSITORY,
                "requiredDefaultBranch": BRANCH,
                "requiredPrivate": True,
                "retryPolicy": "No tight retry loop; stop on TLS/401/429/5xx and preserve sanitized evidence.",
                "unknownScopeMeaning": "UNVERIFIED, not MISSING",
            },
        ),
        (
            STEP_IDS[1],
            "Push full-version to private main without force",
            "git-push-non-force",
            ["github-readonly-preflight", "repo-and-workflow-scopes"],
            ["private-main-nonforce-push"],
            {
                "command": ["git", "push", "origin", f"{SOURCE_REF}:{BRANCH}"],
                "force": False,
                "forceWithLease": False,
                "delete": False,
                "sourceRef": SOURCE_REF,
                "targetRef": f"refs/heads/{BRANCH}",
                "targetCommit": "{finalHead}",
                "nonFastForwardPolicy": "STOP; inspect and integrate normally. Never force or rewrite history to bypass review.",
            },
        ),
        (
            STEP_IDS[2],
            "Read back remote HEAD and require the real CI checks",
            "read-only-network",
            ["private-main-nonforce-push"],
            ["remote-required-ci"],
            {
                "remoteHeadMustEqual": "{finalHead}",
                "workflow": "CI",
                "event": "push",
                "requiredChecks": list(checks),
                "checkRunsApi": f"/repos/{REPOSITORY}/commits/{{finalHead}}/check-runs",
                "actionsRunsApi": f"/repos/{REPOSITORY}/actions/runs?head_sha={{finalHead}}&event=push",
                "successRule": "Every required check is completed with success on finalHead and the CI workflow run is successful; no skipped, stale, neutral or other-commit result qualifies.",
            },
        ),
        (
            STEP_IDS[3],
            "Create the final Release at finalHead and upload exactly six final assets",
            "release-write",
            ["remote-required-ci"],
            ["release-six-assets-uploaded"],
            {
                "createReleaseApi": f"POST /repos/{REPOSITORY}/releases",
                "payload": {
                    "tag_name": RELEASE_TAG,
                    "target_commitish": "{finalHead}",
                    "name": "ChinaCiv Final Showcase V1",
                    "draft": False,
                    "prerelease": False,
                },
                "uploadApi": f"POST https://uploads.github.com/repos/{REPOSITORY}/releases/{{release_id}}/assets?name={{asset_name}}",
                "assets": copy.deepcopy(assets),
                "finalHeadRebuildRequired": True,
                "identityPolicy": "These hashes come from the fixed-base six-asset dry run. Rebuild/re-audit at finalHead and regenerate this plan if any final asset identity changes; never reuse stale status-bearing manifest or verification JSON.",
                "excluded": ["preview MP4", "video-only intermediate", "original WAV", "raw operational evidence"],
            },
        ),
        (
            STEP_IDS[4],
            "Read back all six assets through the Release Asset API and verify exact SHA-256",
            "read-only-network",
            ["release-six-assets-uploaded"],
            ["six-asset-api-sha-readback"],
            {
                "releaseByTagApi": f"GET /repos/{REPOSITORY}/releases/tags/{RELEASE_TAG}",
                "assetApi": f"GET /repos/{REPOSITORY}/releases/assets/{{asset_id}}",
                "accept": "application/octet-stream",
                "requireExactAssetSet": True,
                "assets": copy.deepcopy(assets),
                "comparison": "Save each API response as a new local readback file, count all bytes and hash the complete file; compare both expectedBytes/bytes and expectedSha256/sha256.",
                "credentialPolicy": "Use the Release Asset API, not a browser or local source substitute; do not forward credentials to a different redirect host.",
            },
        ),
        (
            STEP_IDS[5],
            "Fully decode the uploaded master readback, not the local input",
            "local-media-validation",
            ["six-asset-api-sha-readback"],
            ["uploaded-master-full-decode"],
            {
                "asset": MASTER_ASSET,
                "input": "Release Asset API readback file produced by step 05",
                "notLocalSource": True,
                "command": ["ffmpeg", "-v", "error", "-xerror", "-i", "{readback_master}", "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"],
                "successRule": "Decode both complete streams to EOF with exit 0 and empty error output; retain command, exit code and readback SHA-256.",
            },
        ),
        (
            STEP_IDS[6],
            "Make the verified repository public, enable issues and set metadata",
            "repository-settings-write",
            ["remote-required-ci", "six-asset-api-sha-readback", "uploaded-master-full-decode"],
            ["public-visibility-issues"],
            {
                "updateRepositoryApi": f"PATCH /repos/{REPOSITORY}",
                "payload": {
                    "visibility": "public",
                    "private": False,
                    "has_issues": True,
                    "description": "ChinaCiv: interactive China data visualization with maps, canvas and open-data source documentation",
                },
                "topicsApi": f"PUT /repos/{REPOSITORY}/topics",
                "topicsPayload": {"names": ["china", "data-visualization", "maps", "canvas", "open-data"]},
                "readbackRequired": ["visibility=public", "has_issues=true", "description and topics match"],
                "mapDeploymentAuthorized": False,
            },
        ),
        (
            STEP_IDS[7],
            "Apply and read back main branch protection",
            "branch-protection-write",
            ["public-visibility-issues"],
            ["main-branch-protection"],
            {
                "method": "PUT",
                "api": f"/repos/{REPOSITORY}/branches/{BRANCH}/protection",
                "payload": protection,
                "readbackApi": f"GET /repos/{REPOSITORY}/branches/{BRANCH}/protection",
                "checkNamesSource": "Parsed direct job IDs/job-level names from .github/workflows/ci.yml; never guessed step names.",
                "negativeVerification": "Read back allow_force_pushes=false and allow_deletions=false; do not test force-push or deletion against main.",
            },
        ),
        (
            STEP_IDS[8],
            "Verify external-fork contribution and one-human-review enforcement",
            "pull-request-review-write",
            ["main-branch-protection", "remote-required-ci"],
            ["external-pr-human-review"],
            {
                "base": BRANCH,
                "externalForkPrRequired": True,
                "requiredApprovingHumanReviews": 1,
                "requiredChecks": list(checks),
                "mustReject": ["unreviewed merge", "self-approval as the required review", "merge before required checks succeed"],
                "noAdminBypass": True,
                "noProtectionWeakening": True,
                "evidence": "Use an explicitly authorized external test account/fork and a bounded test PR; record review/check/merge API readbacks. Close an artificial PR without merging it.",
            },
        ),
        (
            STEP_IDS[9],
            "Perform final anonymous public acceptance before announcing URLs",
            "anonymous-read-only-network",
            ["external-pr-human-review", "public-visibility-issues", "main-branch-protection"],
            ["anonymous-publication"],
            {
                "authentication": "none",
                "credentialForwarding": False,
                "repositoryUrl": f"https://github.com/{REPOSITORY}",
                "clone": {
                    "command": ["git", "clone", "--no-local", f"https://github.com/{REPOSITORY}.git", "{new_empty_directory}"],
                    "verify": ["origin/main equals finalHead", f"tag {RELEASE_TAG} resolves to finalHead", "clean fresh checkout"],
                },
                "readme": {
                    "url": f"https://raw.githubusercontent.com/{REPOSITORY}/{BRANCH}/README.md",
                    "verify": "Fetch README and resolve every public image/video/link anonymously; reject local workspace paths and private/signed dependencies.",
                },
                "release": {
                    "url": f"https://github.com/{REPOSITORY}/releases/tag/{RELEASE_TAG}",
                    "assetUrls": asset_urls,
                    "verify": "Anonymous Release page and every asset URL must succeed; recompare all six complete byte counts and SHA-256 values.",
                },
                "actions": {
                    "url": f"https://github.com/{REPOSITORY}/actions",
                    "requiredChecks": list(checks),
                    "verify": "Anonymous Actions/CI evidence shows finalHead and all required checks successful.",
                },
                "apiWriteIsNotCompletionProof": True,
            },
        ),
    ]

    steps = []
    previous: str | None = None
    for index, (step_id, title, mutation, extra_gates, produces, action) in enumerate(definitions, start=1):
        steps.append(
            {
                "id": step_id,
                "order": index,
                "title": title,
                "dependsOn": [] if previous is None else [previous],
                "mutationCategory": mutation,
                "externalMutation": mutation in {"git-push-non-force", "release-write", "repository-settings-write", "branch-protection-write", "pull-request-review-write"},
                "performed": False,
                "requiredGates": list(GLOBAL_GATE_IDS) + extra_gates,
                "unsatisfiedGates": [],
                "producesGates": produces,
                "action": action,
            }
        )
        previous = step_id
    return steps


def refresh_plan_state(plan: dict[str, Any], overrides: dict[str, str] | None = None) -> dict[str, Any]:
    """Recompute derived readiness; no caller can selectively bypass a gate."""

    statuses = {gate["id"]: gate["status"] for gate in plan["gates"]}
    for gate_id, status in (overrides or {}).items():
        require(gate_id in statuses, f"unknown gate override: {gate_id}")
        require(status in {PASS, BLOCK, PENDING}, f"invalid gate status: {status}")
        statuses[gate_id] = status
    for gate in plan["gates"]:
        gate["status"] = statuses[gate["id"]]
    for step in plan["steps"]:
        step["unsatisfiedGates"] = [gate_id for gate_id in step["requiredGates"] if statuses[gate_id] != PASS]
    plan["ready"] = all(status == PASS for status in statuses.values())
    plan["status"] = "BLOCKED" if BLOCK in statuses.values() else ("READY" if plan["ready"] else "PENDING")
    plan["blockers"] = [
        {"gateId": gate["id"], "status": gate["status"], "summary": gate["summary"]}
        for gate in plan["gates"]
        if gate["status"] == BLOCK
    ]
    plan["pendingGates"] = [gate["id"] for gate in plan["gates"] if gate["status"] == PENDING]
    return plan


def build_plan(
    workflow: Path,
    asset_path: Path,
    rights_path: Path,
    preflight_path: Path,
) -> dict[str, Any]:
    workflow_bytes = workflow.read_bytes()
    asset_data = load_json(asset_path)
    rights_data = load_json(rights_path)
    preflight_data = load_json(preflight_path)
    jobs = parse_ci_jobs(workflow)
    triggers = parse_ci_triggers(workflow)
    checks = required_checks(jobs)
    assets, video_status = load_assets(asset_data)
    gates = build_gates(rights_data, preflight_data, asset_path, rights_path, preflight_path, video_status)
    plan: dict[str, Any] = {
        "schemaVersion": 1,
        "kind": "static-github-publication-orchestration",
        "planOnly": True,
        "networkPerformed": False,
        "externalMutationsPerformed": [],
        "externalMutationsAuthorizedByThisArtifact": False,
        "readyForExternalMutation": False,
        "target": {
            "repository": REPOSITORY,
            "defaultBranch": BRANCH,
            "sourceRef": SOURCE_REF,
            "releaseTag": RELEASE_TAG,
            "fixedBaseCommit": BASE_COMMIT,
            "finalHead": None,
            "finalHeadPlaceholder": "{finalHead}",
            "finalHeadRule": "The authorized integrator must supply the actual integrated final HEAD after the required re-audit; fixedBaseCommit is not automatically finalHead.",
        },
        "ci": {
            "workflow": str(workflow),
            "workflowSha256": hashlib.sha256(workflow_bytes).hexdigest(),
            "jobs": jobs,
            "requiredJobIds": [job["jobId"] for job in jobs],
            "mandatoryJobIds": list(MANDATORY_JOB_IDS),
            "requiredChecks": checks,
            "triggers": triggers,
            "checkNameRule": "Use a job-level name when present, otherwise the direct job ID; step names are never required-status contexts.",
        },
        "assets": assets,
        "assetContract": {
            "sourcePlan": str(asset_path),
            "sourceHead": asset_data["sourceHead"],
            "exactCount": 6,
            "apiReadbackRequired": True,
            "fullUploadedMasterDecodeRequired": True,
            "rebuildAndRegenerateAtFinalHead": True,
            "localInputPathsCopied": False,
        },
        "executionPolicy": {
            "ordering": "Strict linear DAG: every step depends on exactly its immediate predecessor; all requiredGates must be PASS and the dependency must have produced its evidence.",
            "globalRequiredGates": list(GLOBAL_GATE_IDS),
            "rightsBlockMeansNotReady": True,
            "handEditingReadyForbidden": True,
            "noCiDeletionOrBypass": True,
            "noForcePushOrBranchDeletion": True,
            "noPublicMapDeploymentAuthorization": True,
            "stopOn": ["rights BLOCK/REVIEW", "video identity/approval mismatch", "TLS/401/429/5xx", "missing repo/workflow scope", "non-fast-forward", "failed or stale required check", "asset set/byte/SHA mismatch", "decode error", "branch protection mismatch", "anonymous verification failure"],
        },
        "gates": gates,
        "steps": build_steps(assets, checks),
        "protectedBoundaries": {
            "mainWorktreeDocument": "docs/DATA_SOURCES_FULL.md",
            "mainWorktreeDocumentSha256": "c43a0c00471f370a7cb9686a9912e6c520517b0f58016f5a7c5633959de62f07",
            "forbidStageResetStashOrOverwrite": True,
            "sharedReadmeAndCiReadOnly": True,
            "productionDataMayChangeOnlyInAnExplicitDataTask": True,
            "forbidHistoryRewrite": True,
        },
        "inputs": {
            key: {"path": str(path), "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
            for key, path in (
                ("workflow", workflow),
                ("assetPlan", asset_path),
                ("rightsInventory", rights_path),
                ("githubPreflight", preflight_path),
            )
        },
        "ready": False,
        "status": "PENDING",
    }
    refresh_plan_state(plan)
    validate_plan(plan, checks, assets)
    return plan


def validate_plan(
    plan: dict[str, Any],
    expected_checks: list[str] | None = None,
    expected_assets: list[dict[str, Any]] | None = None,
) -> None:
    """Validate safety invariants independently of presentation/readiness text."""

    require(plan.get("planOnly") is True, "plan must remain plan-only")
    require(plan.get("networkPerformed") is False, "generator cannot claim network execution")
    require(plan.get("externalMutationsPerformed") == [], "generator cannot claim external mutations")
    require(plan.get("readyForExternalMutation") is False, "a static plan is not external-mutation authorization")
    target = plan.get("target", {})
    require(target.get("repository") == REPOSITORY and target.get("defaultBranch") == BRANCH, "target repository/branch mismatch")
    require(target.get("releaseTag") == RELEASE_TAG and target.get("fixedBaseCommit") == BASE_COMMIT, "Release tag/base mismatch")
    require(target.get("finalHead") is None, "final HEAD remains an explicit post-audit input")

    checks = plan.get("ci", {}).get("requiredChecks")
    job_ids = plan.get("ci", {}).get("requiredJobIds")
    require(isinstance(job_ids, list) and all(job_id in job_ids for job_id in MANDATORY_JOB_IDS), "mandatory CI jobs missing from plan")
    require(isinstance(checks, list) and len(checks) == len(job_ids) and len(set(checks)) == len(checks) and all(checks), "required checks must distinctly cover every actual CI job")
    require("push" in plan.get("ci", {}).get("triggers", []) and "pull_request" in plan["ci"]["triggers"], "push/pull_request CI triggers are mandatory")
    if expected_checks is not None:
        require(checks == expected_checks, "required checks differ from the actual workflow")
    assets = plan.get("assets")
    require(isinstance(assets, list) and tuple(item.get("name") for item in assets) == ASSET_NAMES, "plan asset set/order mismatch")
    if expected_assets is not None:
        require(assets == expected_assets, "plan assets differ from the six-asset source plan")

    gates = plan.get("gates", [])
    gate_ids = [gate.get("id") for gate in gates]
    require(len(gate_ids) == len(set(gate_ids)), "duplicate gate IDs")
    require(all(gate_id in gate_ids for gate_id in GLOBAL_GATE_IDS), "global approval/rights/audit gates missing")
    statuses = {gate["id"]: gate["status"] for gate in gates}
    require(all(status in {PASS, BLOCK, PENDING} for status in statuses.values()), "invalid gate status")
    steps = plan.get("steps", [])
    require(tuple(step.get("id") for step in steps) == STEP_IDS, "mandatory publication order changed")
    produced: set[str] = set()
    for index, step in enumerate(steps):
        require(step.get("order") == index + 1, "step order metadata mismatch")
        expected_dependency = [] if index == 0 else [STEP_IDS[index - 1]]
        require(step.get("dependsOn") == expected_dependency, f"dependency bypass in {step.get('id')}")
        required = step.get("requiredGates")
        require(isinstance(required, list) and all(gate_id in required for gate_id in GLOBAL_GATE_IDS), f"global gate bypass in {step.get('id')}")
        if index:
            require(all(gate_id in required for gate_id in steps[index - 1]["producesGates"]), f"prior evidence gate bypass in {step.get('id')}")
        expected_unsatisfied = [gate_id for gate_id in required if statuses[gate_id] != PASS]
        require(step.get("unsatisfiedGates") == expected_unsatisfied, f"stale unsatisfied gates in {step.get('id')}")
        require(step.get("performed") is False, "planned step cannot be marked performed")
        produced.update(step.get("producesGates", []))
    require(all(gate_id in produced or gate_id in GLOBAL_GATE_IDS for gate_id in gate_ids), "gate has no producing step")

    push = steps[1]["action"]
    require(push.get("force") is False and push.get("forceWithLease") is False and push.get("delete") is False, "non-force push contract changed")
    require(steps[2]["action"].get("requiredChecks") == checks, "CI verification does not use actual required checks")
    require(steps[3]["action"].get("assets") == assets, "Release upload assets differ from plan")
    readback = steps[4]["action"]
    require(readback.get("assets") == assets and readback.get("requireExactAssetSet") is True, "six-asset API readback mismatch")
    require(readback.get("accept") == "application/octet-stream" and "Release Asset API" in readback.get("credentialPolicy", ""), "API readback requirements missing")
    decode = steps[5]["action"]
    require(decode.get("asset") == MASTER_ASSET and decode.get("notLocalSource") is True, "uploaded-master decode source mismatch")
    require("-xerror" in decode.get("command", []) and "0:a:0" in decode["command"] and "0:v:0" in decode["command"], "complete audio/video decode is not enforced")

    protection = steps[7]["action"].get("payload", {})
    require(protection.get("required_status_checks", {}).get("contexts") == checks, "branch protection checks differ from actual CI")
    reviews = protection.get("required_pull_request_reviews", {})
    require(reviews.get("required_approving_review_count") == 1, "exactly one minimum human approval is required")
    require(protection.get("allow_force_pushes") is False and protection.get("allow_deletions") is False, "main force-push/deletion must remain disabled")
    require(protection.get("restrictions") is None and protection.get("lock_branch") is False, "contribution flow must not be locked or actor-restricted")

    anonymous = steps[9]["action"]
    require(anonymous.get("authentication") == "none" and anonymous.get("apiWriteIsNotCompletionProof") is True, "final anonymous acceptance boundary changed")
    expected_urls = [f"https://github.com/{REPOSITORY}/releases/download/{RELEASE_TAG}/{name}" for name in ASSET_NAMES]
    require(anonymous.get("release", {}).get("assetUrls") == expected_urls, "anonymous six-asset URL verification mismatch")
    require(anonymous.get("actions", {}).get("requiredChecks") == checks, "anonymous Actions check mismatch")

    expected_ready = all(status == PASS for status in statuses.values())
    expected_status = "BLOCKED" if BLOCK in statuses.values() else ("READY" if expected_ready else "PENDING")
    require(plan.get("ready") is expected_ready and plan.get("status") == expected_status, "ready/status contradict gate evidence")
    if statuses["public-redistribution-rights"] != PASS:
        require(plan.get("ready") is False and plan.get("status") != "READY", "rights BLOCK/PENDING cannot produce a ready plan")


def write_plan(path: Path, plan: dict[str, Any]) -> None:
    require(not path.is_symlink(), f"refusing symlink output: {path}")
    require(not path.exists(), f"refusing to overwrite existing output: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(plan, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    try:
        with path.open("x", encoding="utf-8") as stream:
            stream.write(payload)
    except FileExistsError as error:
        raise PlanError(f"refusing to overwrite existing output: {path}") from error


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workflow", type=Path, required=True, help="Actual .github/workflows/ci.yml (read only)")
    parser.add_argument("--asset-plan", type=Path, required=True, help="Six-asset local-release-plan.json (read only)")
    parser.add_argument("--rights-inventory", type=Path, required=True, help="Rights inventory JSON (read only)")
    parser.add_argument("--github-preflight", type=Path, required=True, help="Latest bounded read-only preflight evidence JSON (read only)")
    parser.add_argument("--output", type=Path, required=True, help="Local generated-plan.json destination")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    inputs = [args.workflow, args.asset_plan, args.rights_inventory, args.github_preflight]
    try:
        require(args.output.resolve() not in {path.resolve() for path in inputs}, "output must not overwrite an input")
        plan = build_plan(args.workflow, args.asset_plan, args.rights_inventory, args.github_preflight)
        write_plan(args.output, plan)
    except (OSError, PlanError) as error:
        print(f"plan generation failed: {error}", file=sys.stderr)
        return 2
    print(f"wrote static plan: {args.output}")
    print(f"status={plan['status']} ready={str(plan['ready']).lower()} requiredChecks={','.join(plan['ci']['requiredChecks'])}")
    print("network=not-performed external-mutations=none")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
