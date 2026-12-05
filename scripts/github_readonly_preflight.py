#!/usr/bin/env python3
"""Run a finite, secret-free, read-only GitHub publication preflight."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from typing import Callable


DEFAULT_REPOSITORY = "WilShi/chinaciv"
REQUIRED_SCOPES = ("repo", "workflow")
EXPECTED_DEFAULT_BRANCH = "main"
SENSITIVE_ENVIRONMENT = (
    "GH_TOKEN",
    "GITHUB_TOKEN",
    "GH_ENTERPRISE_TOKEN",
    "GITHUB_ENTERPRISE_TOKEN",
)
SAFE_RESPONSE_HEADERS = {
    "content-type": "contentType",
    "x-oauth-scopes": "oauthScopesHeader",
    "x-accepted-oauth-scopes": "acceptedOauthScopesHeader",
}
SECRET_PATTERNS = (
    re.compile(r"(?i)\b(?:gh[pousr]|github_pat)_[A-Za-z0-9_]+"),
    re.compile(r"(?i)\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]+"),
    re.compile(r"(?i)((?:authorization|proxy-authorization|cookie|set-cookie)\s*:\s*)[^\r\n]+"),
    re.compile(r"(?i)(https?://)[^/\s:@]+:[^@/\s]+@"),
)


class PreflightError(RuntimeError):
    """The preflight could not produce trustworthy evidence."""


def redact(text: str, limit: int = 2000) -> str:
    """Redact common credential forms and bound diagnostic output."""
    redacted = text
    for pattern in SECRET_PATTERNS:
        redacted = pattern.sub(lambda match: (match.group(1) if match.groups() else "") + "[REDACTED]", redacted)
    return redacted[:limit]


def command_result(command: list[str], exit_code: int, stdout: bytes = b"", stderr: bytes = b"") -> dict:
    return {"command": command, "exitCode": exit_code, "stdout": stdout, "stderr": stderr}


def run_command(command: list[str], timeout: float, env: dict | None = None) -> dict:
    """Execute once, without a shell, and never retry."""
    try:
        completed = subprocess.run(
            command,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=timeout,
            check=False,
            env=env,
        )
        return command_result(command, completed.returncode, completed.stdout, completed.stderr)
    except FileNotFoundError:
        return command_result(command, 127, stderr=f"{command[0]}: command not found\n".encode())
    except subprocess.TimeoutExpired as error:
        stdout = error.stdout if isinstance(error.stdout, bytes) else b""
        stderr = error.stderr if isinstance(error.stderr, bytes) else b""
        return command_result(command, 124, stdout, stderr + f"command timed out after {timeout}s\n".encode())


def decode(data: bytes) -> str:
    return data.decode("utf-8", errors="replace")


def public_command_result(result: dict, include_output: bool = False) -> dict:
    evidence = {"command": result["command"], "exitCode": result["exitCode"]}
    if include_output:
        output = (decode(result["stdout"]) + decode(result["stderr"])).strip()
        if output:
            evidence["output"] = redact(output)
    return evidence


def check_tool(name: str, runner: Callable, timeout: float) -> dict:
    result = runner([name, "--version"], timeout)
    first_line = decode(result["stdout"] or result["stderr"]).splitlines()
    return {
        "available": result["exitCode"] == 0,
        "version": redact(first_line[0], 300) if first_line else None,
        **public_command_result(result),
    }


def parse_headers(raw: bytes) -> dict:
    """Retain only non-sensitive response headers from the last header block."""
    lines = raw.decode("iso-8859-1", errors="replace").splitlines()
    status = None
    headers: dict[str, str] = {}
    for line in lines:
        if line.startswith("HTTP/"):
            parts = line.split(None, 2)
            if len(parts) >= 2 and parts[1].isdigit():
                status = int(parts[1])
            headers = {}
        elif ":" in line:
            name, value = line.split(":", 1)
            if name.lower() in SAFE_RESPONSE_HEADERS:
                headers[name.lower()] = value.strip()
    parsed = {"httpStatus": status}
    for source, destination in SAFE_RESPONSE_HEADERS.items():
        if source in headers:
            parsed[destination] = redact(headers[source], 500)
    return parsed


def scopes_from_header(value: str | None) -> list[str] | None:
    if value is None:
        return None
    return sorted({item.strip() for item in value.split(",") if item.strip()})


def anonymous_environment() -> dict:
    environment = os.environ.copy()
    for name in SENSITIVE_ENVIRONMENT:
        environment.pop(name, None)
    return environment


def anonymous_probe(name: str, url: str, runner: Callable, timeout: float, temporary: Path) -> dict:
    headers_path = temporary / f"{name}.headers"
    body_path = temporary / f"{name}.body"
    command = [
        "curl",
        "--disable",
        "--silent",
        "--show-error",
        "--retry",
        "0",
        "--connect-timeout",
        str(min(10, timeout)),
        "--max-time",
        str(timeout),
        "--request",
        "GET",
        "--header",
        "Accept: application/vnd.github+json, text/html;q=0.9",
        "--header",
        "User-Agent: chinaciv-readonly-preflight",
        "--header",
        "Authorization:",
        "--header",
        "Cookie:",
        "--dump-header",
        str(headers_path),
        "--output",
        str(body_path),
        "--write-out",
        "%{http_code}",
        url,
    ]
    result = runner(command, timeout + 5, anonymous_environment())
    headers = parse_headers(headers_path.read_bytes()) if headers_path.is_file() else {"httpStatus": None}
    written_status = decode(result["stdout"]).strip()
    http_status = headers["httpStatus"]
    if http_status is None and written_status.isdigit() and written_status != "000":
        http_status = int(written_status)
    evidence = {
        "name": name,
        "url": url,
        "method": "GET",
        "authentication": "none",
        **public_command_result(result),
        "httpStatus": http_status,
        "responseBytes": body_path.stat().st_size if body_path.is_file() else 0,
    }
    for key in ("contentType", "oauthScopesHeader", "acceptedOauthScopesHeader"):
        if key in headers:
            evidence[key] = headers[key]
    if result["exitCode"] == 0 and http_status is not None:
        evidence["outcome"] = "HTTP_RESPONSE"
    else:
        evidence["outcome"] = "NETWORK_OR_TLS_FAILURE"
        evidence["error"] = redact(decode(result["stderr"])) or "No HTTP response was received."
    return evidence


def selected_repo_fields(payload: dict) -> dict:
    owner = payload.get("owner") if isinstance(payload.get("owner"), dict) else {}
    return {
        "fullName": payload.get("full_name"),
        "ownerLogin": owner.get("login"),
        "defaultBranch": payload.get("default_branch"),
        "private": payload.get("private"),
        "visibility": payload.get("visibility"),
        "htmlUrl": payload.get("html_url"),
    }


def add_anonymous_repo_metadata(probe: dict, body_path: Path) -> dict | None:
    if probe["httpStatus"] != 200 or not body_path.is_file():
        return None
    try:
        if body_path.stat().st_size > 2_000_000:
            raise PreflightError("anonymous repository response exceeded 2 MB")
        payload = json.loads(body_path.read_text(encoding="utf-8"))
        if not isinstance(payload, dict):
            raise PreflightError("anonymous repository response was not a JSON object")
        metadata = selected_repo_fields(payload)
        probe["repository"] = metadata
        return metadata
    except (OSError, UnicodeError, json.JSONDecodeError, PreflightError) as error:
        probe["repositoryParseError"] = redact(str(error), 500)
        return None


def gh_api_probe(arguments: list[str], runner: Callable, timeout: float) -> dict:
    command = ["gh", "api", "-i", *arguments]
    result = runner(command, timeout)
    stdout = decode(result["stdout"])
    header_text, separator, body_text = stdout.partition("\n\n")
    if not separator:
        header_text, separator, body_text = stdout.partition("\r\n\r\n")
    headers = parse_headers(header_text.encode("utf-8"))
    evidence = {
        **public_command_result(result),
        "method": "GET",
        "httpStatus": headers["httpStatus"],
    }
    for key in ("contentType", "oauthScopesHeader", "acceptedOauthScopesHeader"):
        if key in headers:
            evidence[key] = headers[key]
    evidence["oauthScopes"] = scopes_from_header(headers.get("oauthScopesHeader"))
    if result["exitCode"] != 0:
        evidence["error"] = redact(decode(result["stderr"]))
        return evidence
    try:
        payload = json.loads(body_text)
        if not isinstance(payload, dict):
            raise PreflightError("gh api response was not a JSON object")
        if arguments == ["user"]:
            evidence["account"] = {"login": payload.get("login"), "id": payload.get("id")}
        else:
            evidence["repository"] = selected_repo_fields(payload)
    except (json.JSONDecodeError, PreflightError) as error:
        evidence["parseError"] = redact(str(error), 500)
    return evidence


def load_identity(path: Path | None) -> dict:
    if path is None:
        return {"credentialState": "not_provided", "configured": None, "oauthScopes": []}
    try:
        source = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise PreflightError(f"cannot read secret-free identity evidence: {error}") from error
    selected = source.get("selected") if isinstance(source.get("selected"), dict) else {}
    effective = source.get("effective") if isinstance(source.get("effective"), dict) else {}
    account = effective.get("account") if isinstance(effective.get("account"), dict) else {}
    return {
        "selectedScope": selected.get("scope"),
        "configured": selected.get("configured"),
        "source": effective.get("source"),
        "credentialKind": effective.get("credentialKind"),
        "credentialState": effective.get("credentialState", "unknown"),
        "accountLogin": account.get("login"),
        "oauthScopes": sorted(
            scope for scope in effective.get("oauthScopes", []) if isinstance(scope, str)
        ),
        "repositoryGrants": effective.get("repositoryGrants"),
        "evidence": effective.get("evidence"),
        "nextAction": redact(str(source.get("nextAction", "")), 500) or None,
    }


def blocker(code: str, summary: str, detail: str) -> dict:
    return {"code": code, "summary": summary, "detail": redact(detail, 1200)}


def build_evidence(repository: str, identity: dict, timeout: float, runner: Callable = run_command) -> dict:
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository):
        raise PreflightError("repository must be an owner/name pair")
    blockers: list[dict] = []
    tools = {name: check_tool(name, runner, timeout) for name in ("git", "gh", "curl")}
    endpoints = {
        "githubWeb": "https://github.com/",
        "githubApi": "https://api.github.com/",
        "repositoryAnonymous": f"https://api.github.com/repos/{repository}",
    }
    anonymous: dict[str, dict] = {}
    anonymous_repo = None
    with tempfile.TemporaryDirectory(prefix="chinaciv-github-preflight-") as temporary_name:
        temporary = Path(temporary_name)
        if tools["curl"]["available"]:
            for name, url in endpoints.items():
                anonymous[name] = anonymous_probe(name, url, runner, timeout, temporary)
            anonymous_repo = add_anonymous_repo_metadata(
                anonymous["repositoryAnonymous"], temporary / "repositoryAnonymous.body"
            )
        else:
            for name, url in endpoints.items():
                anonymous[name] = {
                    "name": name,
                    "url": url,
                    "method": "GET",
                    "authentication": "none",
                    "outcome": "TOOL_UNAVAILABLE",
                    "httpStatus": None,
                    "error": "curl is unavailable; no request was attempted.",
                }

    for name, probe in anonymous.items():
        if probe["outcome"] != "HTTP_RESPONSE":
            blockers.append(
                blocker(
                    "NETWORK_OR_TLS_FAILURE",
                    f"{name} did not reach an HTTP response",
                    f"curl exit {probe.get('exitCode')}: {probe.get('error', 'HTTPS client unavailable')}",
                )
            )
        elif name != "repositoryAnonymous" and not 200 <= probe["httpStatus"] < 400:
            blockers.append(
                blocker(
                    "GITHUB_HTTP_FAILURE",
                    f"{name} returned HTTP {probe['httpStatus']}",
                    "Transport succeeded, but the GitHub endpoint did not return a successful read response.",
                )
            )
    anonymous_repo_status = anonymous["repositoryAnonymous"]["httpStatus"]
    if anonymous_repo_status not in (200, 404, None):
        blockers.append(
            blocker(
                "ANONYMOUS_REPOSITORY_HTTP_FAILURE",
                f"Anonymous repository read returned HTTP {anonymous_repo_status}",
                "This is not a scope conclusion; inspect rate limits or API policy before publication.",
            )
        )
    if anonymous["repositoryAnonymous"].get("repositoryParseError"):
        blockers.append(
            blocker(
                "REPOSITORY_RESPONSE_INVALID",
                "Anonymous repository metadata could not be parsed",
                anonymous["repositoryAnonymous"]["repositoryParseError"],
            )
        )

    authentication: dict = {
        "identity": identity,
        "ghAuthStatus": None,
        "userProbe": None,
        "repositoryProbe": None,
    }
    user_probe = None
    authenticated_repo = None
    if tools["gh"]["available"]:
        auth_result = runner(["gh", "auth", "status"], timeout)
        authentication["ghAuthStatus"] = {
            **public_command_result(auth_result, include_output=True),
            "authenticated": auth_result["exitCode"] == 0,
        }
        if auth_result["exitCode"] == 0:
            user_probe = gh_api_probe(["user"], runner, timeout)
            repo_probe = gh_api_probe([f"repos/{repository}"], runner, timeout)
            authentication["userProbe"] = user_probe
            authentication["repositoryProbe"] = repo_probe
            authenticated_repo = repo_probe.get("repository") if repo_probe["httpStatus"] == 200 else None
        else:
            blockers.append(
                blocker(
                    "GH_AUTH_UNAVAILABLE",
                    "gh is installed but has no usable authenticated session",
                    "gh auth status failed; no authenticated API or scope claim can be made.",
                )
            )
    else:
        blockers.append(
            blocker(
                "GH_CLI_UNAVAILABLE",
                "gh CLI is unavailable",
                "The required authenticated gh api reads and scope verification could not be performed.",
            )
        )

    if (
        (identity.get("credentialState") == "unavailable" or identity.get("configured") is False)
        and (user_probe is None or user_probe["httpStatus"] != 200)
    ):
        blockers.append(
            blocker(
                "AGENT_GITHUB_CREDENTIAL_UNAVAILABLE",
                "OpenClaw reports no available agent GitHub credential",
                str(identity.get("nextAction") or "Connect GitHub before publication."),
            )
        )

    if user_probe is not None and user_probe["httpStatus"] != 200:
        blockers.append(
            blocker(
                "AUTHENTICATED_USER_PROBE_FAILED",
                "Authenticated /user read did not return HTTP 200",
                f"exit={user_probe['exitCode']}, HTTP={user_probe['httpStatus']}; scopes remain unverified.",
            )
        )

    observed_scopes = user_probe.get("oauthScopes") if user_probe else None
    scope_status = {}
    for scope in REQUIRED_SCOPES:
        if observed_scopes is None:
            status = "UNVERIFIED"
        elif scope in observed_scopes:
            status = "PASS"
        else:
            status = "MISSING"
        scope_status[scope] = status
        if status != "PASS":
            blockers.append(
                blocker(
                    f"{scope.upper()}_SCOPE_{status}",
                    f"Required {scope} scope is {status.lower()}",
                    (
                        f"Observed X-OAuth-Scopes: {observed_scopes}."
                        if observed_scopes is not None
                        else "No authenticated X-OAuth-Scopes header was obtained; this is not a missing-scope conclusion."
                    ),
                )
            )

    repository_identity = authenticated_repo or anonymous_repo
    repository_source = "authenticated_api" if authenticated_repo else ("anonymous_api" if anonymous_repo else None)
    target_match = (
        repository_identity.get("fullName") == repository if repository_identity is not None else None
    )
    default_branch = repository_identity.get("defaultBranch") if repository_identity else None
    visibility = repository_identity.get("visibility") if repository_identity else None
    if repository_identity is None:
        blockers.append(
            blocker(
                "REPOSITORY_IDENTITY_UNVERIFIED",
                "Repository identity, default branch, and visibility remain unverified",
                "No successful authenticated or anonymous repository metadata read was available.",
            )
        )
    else:
        if not target_match:
            blockers.append(
                blocker(
                    "REPOSITORY_IDENTITY_MISMATCH",
                    "Repository identity does not match the requested target",
                    f"expected={repository}, observed={repository_identity.get('fullName')}",
                )
            )
        if default_branch != EXPECTED_DEFAULT_BRANCH:
            blockers.append(
                blocker(
                    "DEFAULT_BRANCH_MISMATCH",
                    "Repository default branch is not main",
                    f"observed={default_branch!r}",
                )
            )

    # Keep blocker order deterministic while retaining distinct per-endpoint findings.
    unique_blockers = list({(item["code"], item["summary"]): item for item in blockers}.values())
    workflow_ready = not unique_blockers
    return {
        "schemaVersion": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "mode": "read-only",
        "remoteMutationPerformed": False,
        "target": {
            "repository": repository,
            "expectedDefaultBranch": EXPECTED_DEFAULT_BRANCH,
            "requiredClassicPatScopes": list(REQUIRED_SCOPES),
        },
        "overallStatus": "READY" if workflow_ready else "BLOCK",
        "tools": tools,
        "anonymous": anonymous,
        "authentication": authentication,
        "repository": {
            "source": repository_source,
            "identity": repository_identity,
            "targetMatch": target_match,
            "defaultBranch": default_branch,
            "visibility": visibility,
            "anonymousStatus": (
                "AVAILABLE" if anonymous_repo_status == 200 else
                "NOT_ANONYMOUSLY_VISIBLE_OR_NONEXISTENT" if anonymous_repo_status == 404 else
                "UNKNOWN"
            ),
        },
        "scopes": {"observed": observed_scopes, "required": scope_status},
        "workflowPushReadiness": {
            "status": "READY" if workflow_ready else "BLOCK",
            "repoAndWorkflowVerified": all(scope_status[scope] == "PASS" for scope in REQUIRED_SCOPES),
            "ciBypassPerformed": False,
        },
        "blockers": unique_blockers,
    }


def write_json(path: Path, evidence: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_text(json.dumps(evidence, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    temporary.replace(path)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repository", default=DEFAULT_REPOSITORY, help="target owner/name")
    parser.add_argument("--identity-json", type=Path, help="secret-free github_identity_status JSON")
    parser.add_argument("--output", type=Path, required=True, help="evidence JSON outside the repository")
    parser.add_argument("--timeout", type=float, default=15.0, help="per-operation timeout in seconds")
    arguments = parser.parse_args(argv)
    if not 1 <= arguments.timeout <= 60:
        parser.error("--timeout must be between 1 and 60 seconds")
    try:
        identity = load_identity(arguments.identity_json)
        evidence = build_evidence(arguments.repository, identity, arguments.timeout)
        write_json(arguments.output, evidence)
    except PreflightError as error:
        parser.error(redact(str(error), 500))
    print(f"overallStatus={evidence['overallStatus']}")
    print(f"workflowPushReadiness={evidence['workflowPushReadiness']['status']}")
    print(f"blockers={','.join(item['code'] for item in evidence['blockers'])}")
    print(f"evidence={arguments.output}")
    return 0 if evidence["overallStatus"] == "READY" else 1


if __name__ == "__main__":
    raise SystemExit(main())
