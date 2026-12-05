#!/usr/bin/env python3
"""Run one bounded, secret-safe, read-only GitHub publication preflight.

The live check deliberately uses three anonymous curl GETs and, only when an
existing gh CLI is authenticated, two read-only gh api GETs.  It never invokes
push, Release, repository-settings, branch-protection, or deployment commands.
Raw response bodies and credential-bearing configuration are never persisted.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time
from typing import Any, Callable


TARGET_REPOSITORY = "WilShi/chinaciv"
EXPECTED_DEFAULT_BRANCH = "main"
DEFAULT_CONNECT_TIMEOUT = 5
DEFAULT_MAX_TIME = 15
CURL_MARKER = "\n__CHINACIV_READONLY_PREFLIGHT__\n"
USER_AGENT = "chinaciv-readonly-preflight/1"
ANONYMOUS_TARGETS = (
    ("github_web", "https://github.com/"),
    ("github_api", "https://api.github.com/"),
    ("repository_anonymous", f"https://api.github.com/repos/{TARGET_REPOSITORY}"),
)
SECRET_ENV_NAMES = {
    "GH_TOKEN",
    "GITHUB_TOKEN",
    "GH_ENTERPRISE_TOKEN",
    "GITHUB_ENTERPRISE_TOKEN",
    "GH_ACCESS_TOKEN",
    "GITHUB_ACCESS_TOKEN",
    "GH_COOKIE",
    "GITHUB_COOKIE",
}
TOKEN_PATTERNS = tuple(
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"github_pat_[A-Za-z0-9_]+",
        r"gh[pousr]_[A-Za-z0-9_]+",
        r"\bBearer\s+[A-Za-z0-9._~+/=-]+",
        r"(?i:\b(?:token|password|secret)\b\s*[:=]\s*)[^\s,;]+",
        r"(?i:\b(?:authorization|proxy-authorization|cookie|set-cookie)\b\s*[:=]\s*)[^\r\n]+",
    )
)


class PreflightError(RuntimeError):
    """A local input or output error, never a remote permission conclusion."""


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def redact(text: Any, limit: int = 2000) -> str:
    """Redact common credential forms and bound diagnostic text."""
    value = str(text or "")
    value = re.sub(r"(https?://)[^\s/:@]+:[^\s/@]+@", r"\1[REDACTED]@", value)
    for pattern in TOKEN_PATTERNS:
        value = pattern.sub("[REDACTED]", value)
    return value[-limit:]


def safe_string(value: Any, limit: int = 200) -> str | None:
    if not isinstance(value, str):
        return None
    return value[:limit]


def safe_scopes(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return sorted(
        {
            item
            for entry in value
            if isinstance(entry, str)
            for item in [entry.strip()]
            if item and len(item) <= 100 and re.fullmatch(r"[A-Za-z0-9_.:-]+", item)
        }
    )


def sanitize_identity(raw: dict[str, Any]) -> dict[str, Any]:
    """Copy only secret-free identity fields returned by github_identity_status."""
    source = raw.get("result") if isinstance(raw.get("result"), dict) else raw
    selected = source.get("selected") if isinstance(source.get("selected"), dict) else {}
    effective = source.get("effective") if isinstance(source.get("effective"), dict) else {}
    account = effective.get("account")
    if isinstance(account, dict):
        account = safe_string(account.get("login") or account.get("name"), 100)
    else:
        account = safe_string(account, 100)
    return {
        "sourceTool": "github_identity_status",
        "agentId": safe_string(source.get("agentId"), 100),
        "selectedScope": safe_string(source.get("selectedScope"), 100),
        "selected": {
            "scope": safe_string(selected.get("scope"), 100),
            "configured": selected.get("configured") if isinstance(selected.get("configured"), bool) else None,
            "identityPresent": selected.get("identity") is not None,
        },
        "effective": {
            "source": safe_string(effective.get("source"), 100),
            "credentialKind": safe_string(effective.get("credentialKind"), 100),
            "credentialState": safe_string(effective.get("credentialState"), 100),
            "account": account,
            "evidence": safe_string(effective.get("evidence"), 100),
            "accessExpiresAtMs": effective.get("accessExpiresAtMs")
            if isinstance(effective.get("accessExpiresAtMs"), int)
            else None,
            "refreshState": safe_string(effective.get("refreshState"), 100),
            "oauthScopes": safe_scopes(effective.get("oauthScopes")),
            "repositoryGrants": safe_string(effective.get("repositoryGrants"), 100),
        },
    }


def load_identity(path: Path) -> dict[str, Any]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise PreflightError(f"cannot read sanitized identity JSON: {redact(error)}") from error
    if not isinstance(raw, dict):
        raise PreflightError("identity JSON must contain an object")
    identity = sanitize_identity(raw)
    identity["observedAt"] = safe_string(raw.get("observedAt"), 100)
    return identity


def anonymous_environment() -> dict[str, str]:
    """Keep proxy/network configuration but remove common GitHub credentials."""
    return {key: value for key, value in os.environ.items() if key.upper() not in SECRET_ENV_NAMES}


def invoke(
    argv: list[str],
    runner: Callable[..., Any],
    *,
    timeout: int,
    env: dict[str, str] | None = None,
    persist_stderr: bool = False,
) -> dict[str, Any]:
    """Run a command once and retain only its safe command metadata."""
    started = time.monotonic()
    record: dict[str, Any] = {
        "argv": list(argv),
        "timeoutSeconds": timeout,
        "exitCode": None,
        "timedOut": False,
    }
    try:
        completed = runner(
            argv,
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
            timeout=timeout,
            env=env,
        )
        record["exitCode"] = completed.returncode
        stdout = completed.stdout or ""
        stderr = completed.stderr or ""
    except subprocess.TimeoutExpired as error:
        record["timedOut"] = True
        record["errorKind"] = "process_timeout"
        stdout = error.stdout or ""
        stderr = error.stderr or ""
        if isinstance(stdout, bytes):
            stdout = stdout.decode("utf-8", errors="replace")
        if isinstance(stderr, bytes):
            stderr = stderr.decode("utf-8", errors="replace")
    except OSError as error:
        record["errorKind"] = type(error).__name__
        stdout = ""
        stderr = redact(error)
    record["durationMs"] = round((time.monotonic() - started) * 1000)
    if persist_stderr:
        record["stderr"] = redact(stderr)
    return {"record": record, "stdout": stdout, "stderr": stderr}


def tool_status(name: str, which: Callable[[str], str | None], runner: Callable[..., Any]) -> tuple[dict[str, Any], dict[str, Any] | None]:
    path = which(name)
    status: dict[str, Any] = {"available": path is not None, "path": path}
    if path is None:
        return status, None
    outcome = invoke([path, "--version"], runner, timeout=10)
    status["versionExitCode"] = outcome["record"]["exitCode"]
    status["version"] = redact((outcome["stdout"] or "").splitlines()[0] if outcome["stdout"] else "", 200)
    return status, outcome["record"]


def split_curl_output(stdout: str) -> tuple[str, int | None, bool]:
    body, separator, metadata = stdout.rpartition(CURL_MARKER)
    if not separator:
        return stdout, None, False
    match = re.search(r"\b(\d{3})\b", metadata)
    return body, int(match.group(1)) if match else None, True


def classify_curl(outcome: dict[str, Any], http_status: int | None) -> tuple[str, str]:
    record = outcome["record"]
    exit_code = record["exitCode"]
    if record["timedOut"] or exit_code == 28:
        return "BLOCK", "TIMEOUT"
    if exit_code == 35:
        return "BLOCK", "TLS_ERROR"
    if exit_code == 6:
        return "BLOCK", "DNS_ERROR"
    if exit_code in (5, 7):
        return "BLOCK", "CONNECTION_ERROR"
    if exit_code != 0:
        return "BLOCK", "CURL_ERROR"
    if not http_status:
        return "BLOCK", "NO_HTTP_STATUS"
    return "CONNECTED", "HTTP_RESPONSE"


def diagnose_http(status: int | None, target_id: str) -> dict[str, Any]:
    if status is None:
        return {
            "status": "NOT_REACHED",
            "category": "NO_HTTP_RESPONSE",
            "diagnosis": "No HTTP response was received; repository permissions and PAT scopes cannot be inferred.",
        }
    if 200 <= status < 400:
        return {"status": "RESPONSE", "category": "HTTP_SUCCESS_OR_REDIRECT", "diagnosis": "An HTTP response was received."}
    if status == 404 and target_id == "repository_anonymous":
        return {
            "status": "ANONYMOUS_NOT_VISIBLE",
            "category": "ANONYMOUS_REPOSITORY_404",
            "diagnosis": "An anonymous 404 can mean a private or nonexistent repository; visibility and permissions remain unconfirmed.",
        }
    if status == 401:
        category = "HTTP_401_UNAUTHORIZED"
        diagnosis = "HTTP 401: authentication is required or was rejected. No retry was attempted; scopes cannot be inferred."
    elif status == 429:
        category = "HTTP_429_RATE_LIMITED"
        diagnosis = "HTTP 429: rate limited. No retry or restart loop was attempted."
    elif 500 <= status < 600:
        category = "HTTP_5XX_SERVER_ERROR"
        diagnosis = f"HTTP {status}: GitHub/server-side failure. No retry or restart loop was attempted."
    else:
        category = f"HTTP_{status}"
        diagnosis = f"HTTP {status} was received once; no retry was attempted and no permission inference is made."
    return {"status": "BLOCK", "category": category, "diagnosis": diagnosis}


def public_repository_fields(payload: Any) -> dict[str, Any] | None:
    if not isinstance(payload, dict):
        return None
    permissions = payload.get("permissions") if isinstance(payload.get("permissions"), dict) else {}
    return {
        "id": payload.get("id") if isinstance(payload.get("id"), int) else None,
        "nodeId": safe_string(payload.get("node_id"), 200),
        "name": safe_string(payload.get("name"), 200),
        "fullName": safe_string(payload.get("full_name"), 200),
        "defaultBranch": safe_string(payload.get("default_branch"), 200),
        "visibility": safe_string(payload.get("visibility"), 50),
        "private": payload.get("private") if isinstance(payload.get("private"), bool) else None,
        "htmlUrl": safe_string(payload.get("html_url"), 500),
        "permissions": {
            key: permissions.get(key)
            for key in ("admin", "maintain", "push", "triage", "pull")
            if isinstance(permissions.get(key), bool)
        },
    }


def run_anonymous_get(
    target_id: str,
    url: str,
    curl_path: str,
    connect_timeout: int,
    max_time: int,
    runner: Callable[..., Any],
) -> tuple[dict[str, Any], dict[str, Any]]:
    argv = [
        curl_path,
        "-q",
        "--request",
        "GET",
        "--silent",
        "--show-error",
        "--connect-timeout",
        str(connect_timeout),
        "--max-time",
        str(max_time),
        "--header",
        f"User-Agent: {USER_AGENT}",
        "--header",
        "Accept: application/vnd.github+json, text/html;q=0.9, */*;q=0.1",
        "--header",
        "Authorization:",
        "--header",
        "Cookie:",
        "--write-out",
        f"{CURL_MARKER}%{{http_code}}\n",
        url,
    ]
    outcome = invoke(
        argv,
        runner,
        timeout=max_time + connect_timeout + 5,
        env=anonymous_environment(),
        persist_stderr=True,
    )
    body, http_status, metadata_found = split_curl_output(outcome["stdout"])
    if http_status == 0:
        http_status = None
    network_status, network_category = classify_curl(outcome, http_status)
    record = outcome["record"]
    attempt: dict[str, Any] = {
        "id": target_id,
        "method": "GET",
        "url": url,
        "authentication": "anonymous",
        "attemptCount": 1,
        "retryCount": 0,
        "exitCode": record["exitCode"],
        "timedOut": record["timedOut"],
        "network": {"status": network_status, "category": network_category},
        "http": {"statusCode": http_status, **diagnose_http(http_status, target_id)},
        "responseBodyCharacters": len(body),
        "stderr": record.get("stderr", ""),
        "permissionConclusion": "NOT_DETERMINED_FROM_ANONYMOUS_PROBE",
    }
    if not metadata_found and record["exitCode"] == 0 and not record["timedOut"]:
        attempt["network"] = {"status": "BLOCK", "category": "MISSING_CURL_METADATA"}
        attempt["http"] = {"statusCode": None, **diagnose_http(None, target_id)}
    if network_category == "TLS_ERROR":
        attempt["network"]["diagnosis"] = (
            "TLS transport failed before HTTP. This is not evidence of missing repository permission, visibility, or PAT scopes."
        )
    if target_id == "repository_anonymous" and http_status and 200 <= http_status < 300:
        try:
            payload = json.loads(body)
        except json.JSONDecodeError:
            attempt["repository"] = None
            attempt["responseParsing"] = "NON_JSON_BODY_DISCARDED"
        else:
            attempt["repository"] = public_repository_fields(payload)
            attempt["responseParsing"] = "SELECTED_PUBLIC_FIELDS_ONLY"
    return attempt, record


def parse_gh_api_output(stdout: str) -> tuple[int | None, dict[str, str], Any]:
    """Parse gh api -i output in memory; return only status, safe headers, JSON."""
    parts = re.split(r"\r?\n\r?\n", stdout)
    body_text = parts[-1] if parts else ""
    header_text = parts[-2] if len(parts) >= 2 else ""
    status_match = re.search(r"(?m)^HTTP/\S+\s+(\d{3})\b", header_text)
    status = int(status_match.group(1)) if status_match else None
    wanted = {"x-oauth-scopes", "retry-after", "x-ratelimit-remaining", "x-github-request-id"}
    headers: dict[str, str] = {}
    for line in header_text.splitlines():
        if ":" not in line:
            continue
        name, value = line.split(":", 1)
        normalized = name.strip().lower()
        if normalized in wanted:
            headers[normalized] = redact(value.strip(), 500)
    try:
        body = json.loads(body_text)
    except json.JSONDecodeError:
        body = None
    return status, headers, body


def scopes_from_header(headers: dict[str, str]) -> tuple[bool, list[str]]:
    if "x-oauth-scopes" not in headers:
        return False, []
    return True, sorted({scope.strip() for scope in headers["x-oauth-scopes"].split(",") if scope.strip()})


def run_authenticated_checks(gh_path: str, runner: Callable[..., Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    commands: list[dict[str, Any]] = []
    status_outcome = invoke(
        [gh_path, "auth", "status", "--hostname", "github.com"],
        runner,
        timeout=20,
    )
    commands.append(status_outcome["record"])
    result: dict[str, Any] = {
        "ghAuthStatusExitCode": status_outcome["record"]["exitCode"],
        "ghAuthenticated": False,
        "authenticatedAccount": None,
        "userApi": None,
        "repositoryApi": None,
        "scopeHeaderPresent": False,
        "scopeSource": None,
        "scopes": [],
        "rawOutputPersisted": False,
    }
    if status_outcome["record"]["exitCode"] != 0:
        result["diagnosis"] = "gh is installed but reports no usable github.com authentication; no token was read or printed."
        return result, commands

    for key, endpoint in (("userApi", "user"), ("repositoryApi", f"repos/{TARGET_REPOSITORY}")):
        outcome = invoke([gh_path, "api", "--include", endpoint], runner, timeout=30)
        commands.append(outcome["record"])
        http_status, headers, body = parse_gh_api_output(outcome["stdout"])
        header_present, scopes = scopes_from_header(headers)
        api_result: dict[str, Any] = {
            "endpoint": endpoint,
            "method": "GET",
            "attemptCount": 1,
            "retryCount": 0,
            "exitCode": outcome["record"]["exitCode"],
            "httpStatus": http_status,
            "http": diagnose_http(http_status, key),
            "scopeHeaderPresent": header_present,
            "scopes": scopes,
            "selectedHeaders": headers,
        }
        if outcome["record"]["exitCode"] == 0 and http_status and 200 <= http_status < 300:
            if key == "userApi" and isinstance(body, dict):
                result["ghAuthenticated"] = True
                result["authenticatedAccount"] = safe_string(body.get("login"), 100)
                api_result["user"] = {
                    "login": safe_string(body.get("login"), 100),
                    "id": body.get("id") if isinstance(body.get("id"), int) else None,
                    "type": safe_string(body.get("type"), 100),
                }
            elif key == "repositoryApi":
                api_result["repository"] = public_repository_fields(body)
        result[key] = api_result

    user_api = result["userApi"] or {}
    repository_api = result["repositoryApi"] or {}
    if repository_api.get("scopeHeaderPresent"):
        result["scopeHeaderPresent"] = True
        result["scopeSource"] = "authenticated repository API X-OAuth-Scopes"
        result["scopes"] = repository_api["scopes"]
    elif user_api.get("scopeHeaderPresent"):
        result["scopeHeaderPresent"] = True
        result["scopeSource"] = "authenticated user API X-OAuth-Scopes"
        result["scopes"] = user_api["scopes"]
    if (
        user_api.get("scopeHeaderPresent")
        and repository_api.get("scopeHeaderPresent")
        and user_api.get("scopes") != repository_api.get("scopes")
    ):
        result["scopeHeaderConflict"] = True
    return result, commands


def blocker(code: str, message: str) -> dict[str, str]:
    return {"code": code, "message": message}


def assess(
    identity: dict[str, Any],
    tools: dict[str, Any],
    attempts: list[dict[str, Any]],
    authentication: dict[str, Any],
) -> dict[str, Any]:
    blockers: list[dict[str, str]] = []
    by_id = {attempt["id"]: attempt for attempt in attempts}
    transport_ok = all(attempt["network"]["status"] == "CONNECTED" for attempt in attempts)
    for attempt in attempts:
        if attempt["network"]["status"] != "CONNECTED":
            blockers.append(
                blocker(
                    f"network_{attempt['id']}_{attempt['network']['category'].lower()}",
                    f"{attempt['id']}: {attempt['network']['category']}; no HTTP or permission conclusion is available.",
                )
            )
        http_status = attempt["http"]["statusCode"]
        anonymous_repo_404 = attempt["id"] == "repository_anonymous" and http_status == 404
        if attempt["network"]["status"] == "CONNECTED" and attempt["http"]["status"] == "BLOCK" and not anonymous_repo_404:
            blockers.append(blocker(f"http_{attempt['id']}_{http_status}", attempt["http"]["diagnosis"]))

    if not tools["git"]["available"]:
        blockers.append(blocker("git_unavailable", "git is unavailable; local publication commands cannot be validated."))

    authenticated_repo = ((authentication.get("repositoryApi") or {}).get("repository"))
    anonymous_repo = by_id.get("repository_anonymous", {}).get("repository")
    selected_repo = authenticated_repo or anonymous_repo
    repo_source = "authenticated_api" if authenticated_repo else "anonymous_api" if anonymous_repo else None
    repository = selected_repo or {
        "fullName": None,
        "defaultBranch": None,
        "visibility": None,
        "private": None,
        "permissions": {},
    }
    repository = {
        **repository,
        "target": TARGET_REPOSITORY,
        "source": repo_source,
        "identityMatches": selected_repo.get("fullName") == TARGET_REPOSITORY if selected_repo else None,
        "defaultBranchMatches": selected_repo.get("defaultBranch") == EXPECTED_DEFAULT_BRANCH if selected_repo else None,
    }

    gh_authenticated = authentication.get("ghAuthenticated") is True
    if not gh_authenticated:
        blockers.append(
            blocker(
                "authentication_unavailable",
                "No authenticated gh API identity was verified. Agent credential state is "
                f"{identity['effective'].get('credentialState')!r}; PAT scopes and repository grants remain unverified.",
            )
        )
    for key, code in (("userApi", "authenticated_user_check_failed"), ("repositoryApi", "authenticated_repository_check_failed")):
        api = authentication.get(key)
        if api is not None:
            http_status = api.get("httpStatus")
            if api.get("exitCode") != 0 or not http_status or not 200 <= http_status < 300:
                blockers.append(blocker(code, f"Authenticated {api['endpoint']} GET failed; no retry was attempted."))

    if selected_repo is None:
        blockers.append(blocker("repository_unverified", "Repository identity, default branch, and visibility could not be read."))
    else:
        if repository["identityMatches"] is not True:
            blockers.append(blocker("repository_identity_mismatch", f"Expected {TARGET_REPOSITORY}, observed {repository.get('fullName')!r}."))
        if repository["defaultBranchMatches"] is not True:
            blockers.append(
                blocker("default_branch_mismatch", f"Expected default branch {EXPECTED_DEFAULT_BRANCH}, observed {repository.get('defaultBranch')!r}.")
            )
        if not repository.get("visibility"):
            blockers.append(blocker("repository_visibility_unverified", "Repository visibility was not present in the successful API response."))

    scope_header_present = authentication.get("scopeHeaderPresent") is True
    scopes = authentication.get("scopes") or []
    if not gh_authenticated or not scope_header_present:
        repo_scope = "UNKNOWN"
        workflow_scope = "UNKNOWN"
        blockers.append(
            blocker(
                "oauth_scopes_unverified",
                "No authenticated X-OAuth-Scopes header was verified. Unknown scopes are not reported as missing scopes.",
            )
        )
    else:
        repo_scope = "SATISFIED" if "repo" in scopes else "MISSING"
        workflow_scope = "SATISFIED" if "workflow" in scopes else "MISSING"
        if repo_scope == "MISSING":
            blockers.append(blocker("missing_repo_scope", "The authenticated X-OAuth-Scopes header does not contain repo."))
        if workflow_scope == "MISSING":
            blockers.append(
                blocker(
                    "missing_workflow_scope",
                    "The authenticated X-OAuth-Scopes header lacks workflow. Add workflow to the existing classic PAT; do not delete or bypass CI.",
                )
            )
    if authentication.get("scopeHeaderConflict"):
        blockers.append(blocker("scope_header_conflict", "Authenticated user and repository responses reported different scopes."))

    push_permission = repository.get("permissions", {}).get("push") if repo_source == "authenticated_api" else None
    if push_permission is not True:
        code = "repository_push_permission_denied" if push_permission is False else "repository_push_permission_unverified"
        blockers.append(blocker(code, "Authenticated repository push permission was not affirmatively observed."))

    http_ok = all(
        attempt["http"]["status"] != "BLOCK"
        or (attempt["id"] == "repository_anonymous" and attempt["http"]["statusCode"] == 404)
        for attempt in attempts
    )
    ready = not blockers
    return {
        "status": "READY" if ready else "BLOCK",
        "network": {"status": "CONNECTED" if transport_ok else "BLOCK", "anonymousAttemptCount": len(attempts)},
        "http": {"status": "RESPONSES_CLASSIFIED" if http_ok and transport_ok else "BLOCK"},
        "repository": repository,
        "workflowPushReadiness": {
            "status": "READY" if ready else "BLOCK",
            "ready": ready,
            "expectedRepository": TARGET_REPOSITORY,
            "expectedDefaultBranch": EXPECTED_DEFAULT_BRANCH,
            "requiredScopes": ["repo", "workflow"],
            "observedScopes": scopes,
            "scopeSource": authentication.get("scopeSource"),
            "repoScope": repo_scope,
            "workflowScope": workflow_scope,
            "repositoryPushPermission": push_permission,
            "ciBypassOrDeletion": "FORBIDDEN",
        },
        "blockers": blockers,
    }


def write_json_atomic(path: Path, value: dict[str, Any]) -> None:
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    temporary.replace(path)


def run_preflight(
    identity: dict[str, Any],
    output_dir: Path,
    *,
    runner: Callable[..., Any] = subprocess.run,
    which: Callable[[str], str | None] = shutil.which,
    connect_timeout: int = DEFAULT_CONNECT_TIMEOUT,
    max_time: int = DEFAULT_MAX_TIME,
) -> dict[str, Any]:
    if not 0 < connect_timeout <= max_time <= 60:
        raise PreflightError("timeouts must satisfy 0 < connect-timeout <= max-time <= 60")
    output_dir.mkdir(parents=True, exist_ok=True)
    if output_dir.is_symlink() or not output_dir.is_dir():
        raise PreflightError("output directory must be a real directory, not a symlink")
    started_at = utc_now()
    commands: list[dict[str, Any]] = []
    tools: dict[str, Any] = {}
    for name in ("git", "gh", "curl"):
        status, record = tool_status(name, which, runner)
        tools[name] = status
        if record is not None:
            commands.append(record)

    attempts: list[dict[str, Any]] = []
    if tools["curl"]["available"]:
        for target_id, url in ANONYMOUS_TARGETS:
            attempt, record = run_anonymous_get(target_id, url, tools["curl"]["path"], connect_timeout, max_time, runner)
            attempts.append(attempt)
            commands.append(record)
    else:
        for target_id, url in ANONYMOUS_TARGETS:
            attempts.append(
                {
                    "id": target_id,
                    "method": "GET",
                    "url": url,
                    "authentication": "anonymous",
                    "attemptCount": 0,
                    "retryCount": 0,
                    "exitCode": None,
                    "timedOut": False,
                    "network": {"status": "BLOCK", "category": "CURL_UNAVAILABLE"},
                    "http": {"statusCode": None, **diagnose_http(None, target_id)},
                    "permissionConclusion": "NOT_DETERMINED",
                    "stderr": "",
                }
            )

    if tools["gh"]["available"]:
        authentication, auth_commands = run_authenticated_checks(tools["gh"]["path"], runner)
        commands.extend(auth_commands)
    else:
        authentication = {
            "ghAuthStatusExitCode": None,
            "ghAuthenticated": False,
            "authenticatedAccount": None,
            "userApi": None,
            "repositoryApi": None,
            "scopeHeaderPresent": False,
            "scopeSource": None,
            "scopes": [],
            "rawOutputPersisted": False,
            "diagnosis": "gh is not installed; no authenticated API request or PAT scope claim was made.",
        }
    authentication["agentCredentialState"] = identity["effective"].get("credentialState")
    authentication["agentOauthScopesInformational"] = identity["effective"].get("oauthScopes", [])
    assessment = assess(identity, tools, attempts, authentication)
    evidence = {
        "schemaVersion": 1,
        "scope": "github-readonly-publication-preflight",
        "startedAt": started_at,
        "completedAt": utc_now(),
        "status": assessment["status"],
        "targetRepository": TARGET_REPOSITORY,
        "policy": {
            "readOnly": True,
            "anonymousAttemptsPerEndpoint": 1,
            "retries": 0,
            "connectTimeoutSeconds": connect_timeout,
            "maxTimeSeconds": max_time,
            "credentialsOrCookiesPersisted": False,
            "rawResponseBodiesPersisted": False,
            "externalMutationsPerformed": [],
            "forbiddenOperations": [
                "push",
                "Release creation or upload",
                "visibility changes",
                "branch-protection changes",
                "deployment",
                "CI deletion or bypass",
            ],
        },
        "identity": identity,
        "tools": tools,
        "anonymousNetwork": attempts,
        "network": assessment["network"],
        "http": assessment["http"],
        "authentication": authentication,
        "repository": assessment["repository"],
        "workflowPushReadiness": assessment["workflowPushReadiness"],
        "blockers": assessment["blockers"],
        "commands": commands,
    }
    write_json_atomic(output_dir / "evidence.json", evidence)
    return evidence


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--identity-file", type=Path, required=True, help="sanitized github_identity_status JSON")
    parser.add_argument("--output-dir", type=Path, required=True, help="designated live-evidence directory")
    parser.add_argument("--connect-timeout", type=int, default=DEFAULT_CONNECT_TIMEOUT)
    parser.add_argument("--max-time", type=int, default=DEFAULT_MAX_TIME)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        identity = load_identity(args.identity_file)
        evidence = run_preflight(
            identity,
            args.output_dir,
            connect_timeout=args.connect_timeout,
            max_time=args.max_time,
        )
    except PreflightError as error:
        print(f"GitHub read-only preflight input error: {redact(error)}")
        return 1
    print(f"GitHub read-only preflight: {evidence['status']}")
    print(f"Evidence: {args.output_dir / 'evidence.json'}")
    print("Blockers: " + ", ".join(item["code"] for item in evidence["blockers"]))
    return 0 if evidence["status"] == "READY" else 2


if __name__ == "__main__":
    raise SystemExit(main())
