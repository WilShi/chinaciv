import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest import mock

from scripts import github_readonly_preflight as preflight


URLS = dict(preflight.ANONYMOUS_TARGETS)
PUBLIC_REPOSITORY = {
    "id": 123,
    "node_id": "R_fixture",
    "name": "chinaciv",
    "full_name": "WilShi/chinaciv",
    "default_branch": "main",
    "visibility": "public",
    "private": False,
    "html_url": "https://github.com/WilShi/chinaciv",
}
PRIVATE_REPOSITORY = {
    **PUBLIC_REPOSITORY,
    "visibility": "private",
    "private": True,
    "permissions": {"admin": True, "maintain": True, "push": True, "triage": True, "pull": True},
}


def identity(credential_state="unavailable"):
    return preflight.sanitize_identity(
        {
            "agentId": "main",
            "selectedScope": "agent",
            "selected": {"scope": "agent", "configured": False, "identity": None},
            "effective": {
                "source": "system-detected",
                "credentialKind": "native",
                "credentialState": credential_state,
                "account": None,
                "evidence": "none",
                "refreshState": "not_applicable",
                "oauthScopes": [],
                "repositoryGrants": "unknown",
            },
        }
    )


def curl_result(url, status=200, body=None, exit_code=0, stderr=""):
    if body is None:
        if url == URLS["repository_anonymous"]:
            body = json.dumps(PUBLIC_REPOSITORY)
        elif url == URLS["github_api"]:
            body = "{}"
        else:
            body = "<html>public</html>"
    return {
        "exitCode": exit_code,
        "stdout": f"{body}{preflight.CURL_MARKER}{status:03d}\n",
        "stderr": stderr,
    }


def gh_api_result(payload, status=200, scopes="repo, workflow", include_scope_header=True, exit_code=0):
    scope_header = f"X-OAuth-Scopes: {scopes}\r\n" if include_scope_header else ""
    headers = (
        f"HTTP/2 {status}\r\n"
        f"{scope_header}"
        "X-GitHub-Request-Id: ABCD:1234:fixture\r\n"
        "Set-Cookie: fixture-cookie-must-not-be-persisted\r\n"
    )
    return {
        "exitCode": exit_code,
        "stdout": f"{headers}\r\n{json.dumps(payload)}",
        "stderr": "",
    }


class FakeRunner:
    """Return synthetic process results; this runner cannot access the network."""

    def __init__(self, curl=None, gh=None):
        self.curl = curl or {}
        self.gh = gh or {}
        self.calls = []

    def __call__(self, argv, **kwargs):
        self.calls.append((list(argv), kwargs))
        tool = Path(argv[0]).name
        if tool == "git" and argv[1:] == ["--version"]:
            return subprocess.CompletedProcess(argv, 0, "git version fixture\n", "")
        if tool == "gh" and argv[1:] == ["--version"]:
            return subprocess.CompletedProcess(argv, 0, "gh version fixture\n", "")
        if tool == "curl" and argv[1:] == ["--version"]:
            return subprocess.CompletedProcess(argv, 0, "curl version fixture\n", "")
        if tool == "curl":
            outcome = self.curl.get(argv[-1]) or curl_result(argv[-1])
        elif tool == "gh":
            outcome = self.gh[tuple(argv[1:])]
        else:
            raise AssertionError(f"unexpected command: {argv}")
        if isinstance(outcome, BaseException):
            raise outcome
        return subprocess.CompletedProcess(argv, outcome["exitCode"], outcome.get("stdout", ""), outcome.get("stderr", ""))

    def curl_calls(self):
        return [
            (argv, kwargs)
            for argv, kwargs in self.calls
            if Path(argv[0]).name == "curl" and argv[-1] in URLS.values()
        ]


def available_tools(gh=False):
    def which(name):
        if name == "gh" and not gh:
            return None
        return f"/usr/bin/{name}"

    return which


class PreflightTestCase(unittest.TestCase):
    def run_preflight(self, runner, gh=False):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        output = Path(temporary.name) / "evidence"
        evidence = preflight.run_preflight(
            identity(),
            output,
            runner=runner,
            which=available_tools(gh=gh),
            connect_timeout=3,
            max_time=9,
        )
        self.assertEqual(evidence, json.loads((output / "evidence.json").read_text(encoding="utf-8")))
        return evidence

    def assert_one_bounded_attempt_per_url(self, runner):
        calls = runner.curl_calls()
        self.assertEqual(3, len(calls))
        self.assertEqual(set(URLS.values()), {argv[-1] for argv, _ in calls})
        for argv, kwargs in calls:
            self.assertEqual(1, len([item for item in argv if item == "GET"]))
            self.assertEqual(17, kwargs["timeout"])
            self.assertEqual("3", argv[argv.index("--connect-timeout") + 1])
            self.assertEqual("9", argv[argv.index("--max-time") + 1])
            self.assertNotIn("GH_TOKEN", kwargs["env"])
            self.assertNotIn("GITHUB_TOKEN", kwargs["env"])
            self.assertIn("Authorization:", argv)
            self.assertIn("Cookie:", argv)
            flattened = " ".join(argv).lower()
            for forbidden in ("push", "release", "visibility", "protection", "deploy"):
                self.assertNotIn(forbidden, flattened)


class AnonymousPreflightTests(PreflightTestCase):
    def test_no_gh_or_agent_credential_blocks_without_claiming_missing_scopes(self):
        runner = FakeRunner()
        evidence = self.run_preflight(runner)

        self.assertEqual("BLOCK", evidence["status"])
        self.assertEqual("CONNECTED", evidence["network"]["status"])
        self.assertEqual("WilShi/chinaciv", evidence["repository"]["fullName"])
        self.assertEqual("main", evidence["repository"]["defaultBranch"])
        self.assertEqual("public", evidence["repository"]["visibility"])
        self.assertEqual("unavailable", evidence["authentication"]["agentCredentialState"])
        self.assertIsNone(evidence["authentication"]["ghAuthStatusExitCode"])
        self.assertEqual("UNKNOWN", evidence["workflowPushReadiness"]["repoScope"])
        self.assertEqual("UNKNOWN", evidence["workflowPushReadiness"]["workflowScope"])
        codes = {row["code"] for row in evidence["blockers"]}
        self.assertIn("authentication_unavailable", codes)
        self.assertIn("oauth_scopes_unverified", codes)
        self.assertNotIn("missing_workflow_scope", codes)
        self.assertFalse(evidence["policy"]["credentialsOrCookiesPersisted"])
        self.assertFalse(evidence["policy"]["rawResponseBodiesPersisted"])
        self.assert_one_bounded_attempt_per_url(runner)

    def test_tls_failure_is_not_a_permission_or_scope_conclusion(self):
        secret = "ghp_" + ("x" * 24)
        with mock.patch.dict(os.environ, {"GH_TOKEN": secret, "GITHUB_TOKEN": secret}, clear=False):
            runner = FakeRunner(
                curl={
                    URLS["github_web"]: curl_result(
                        URLS["github_web"],
                        status=0,
                        body="",
                        exit_code=35,
                        stderr=f"OpenSSL SSL_ERROR_SYSCALL; Authorization: Bearer {secret}",
                    )
                }
            )
            evidence = self.run_preflight(runner)

        web = next(row for row in evidence["anonymousNetwork"] if row["id"] == "github_web")
        self.assertEqual("TLS_ERROR", web["network"]["category"])
        self.assertIsNone(web["http"]["statusCode"])
        self.assertIn("not evidence", web["network"]["diagnosis"])
        self.assertEqual("NOT_DETERMINED_FROM_ANONYMOUS_PROBE", web["permissionConclusion"])
        codes = {row["code"] for row in evidence["blockers"]}
        self.assertIn("network_github_web_tls_error", codes)
        self.assertNotIn("missing_workflow_scope", codes)
        serialized = json.dumps(evidence)
        self.assertNotIn(secret, serialized)
        self.assertNotIn("Bearer", serialized)
        self.assertNotIn("fixture-cookie", serialized)
        self.assert_one_bounded_attempt_per_url(runner)

    def test_timeout_is_recorded_once_without_retry(self):
        runner = FakeRunner(
            curl={
                URLS["github_api"]: subprocess.TimeoutExpired(
                    cmd=["curl", URLS["github_api"]], timeout=14, output="", stderr="fixture timeout"
                )
            }
        )
        evidence = self.run_preflight(runner)
        api = next(row for row in evidence["anonymousNetwork"] if row["id"] == "github_api")
        self.assertTrue(api["timedOut"])
        self.assertIsNone(api["exitCode"])
        self.assertEqual("TIMEOUT", api["network"]["category"])
        self.assertEqual(1, api["attemptCount"])
        self.assertEqual(0, api["retryCount"])
        self.assert_one_bounded_attempt_per_url(runner)

    def test_401_429_and_5xx_are_diagnosed_without_retry(self):
        runner = FakeRunner(
            curl={
                URLS["github_web"]: curl_result(URLS["github_web"], status=429, body="rate limited"),
                URLS["github_api"]: curl_result(URLS["github_api"], status=401, body="unauthorized"),
                URLS["repository_anonymous"]: curl_result(URLS["repository_anonymous"], status=503, body="unavailable"),
            }
        )
        evidence = self.run_preflight(runner)
        attempts = {row["id"]: row for row in evidence["anonymousNetwork"]}
        self.assertEqual("HTTP_429_RATE_LIMITED", attempts["github_web"]["http"]["category"])
        self.assertEqual("HTTP_401_UNAUTHORIZED", attempts["github_api"]["http"]["category"])
        self.assertEqual("HTTP_5XX_SERVER_ERROR", attempts["repository_anonymous"]["http"]["category"])
        self.assertTrue(all(row["network"]["status"] == "CONNECTED" for row in attempts.values()))
        self.assertTrue(all(row["retryCount"] == 0 for row in attempts.values()))
        codes = {row["code"] for row in evidence["blockers"]}
        self.assertIn("http_github_web_429", codes)
        self.assertIn("http_github_api_401", codes)
        self.assertIn("http_repository_anonymous_503", codes)
        self.assertNotIn("missing_workflow_scope", codes)
        self.assert_one_bounded_attempt_per_url(runner)


class AuthenticatedPreflightTests(PreflightTestCase):
    def authenticated_runner(self, scopes="repo, workflow", include_scope_header=True):
        user_payload = {
            "login": "WilShi",
            "id": 456,
            "type": "User",
            "token": "token-field-must-not-be-persisted",
        }
        return FakeRunner(
            curl={
                URLS["repository_anonymous"]: curl_result(
                    URLS["repository_anonymous"], status=404, body='{"message":"Not Found"}'
                )
            },
            gh={
                ("auth", "status", "--hostname", "github.com"): {
                    "exitCode": 0,
                    "stdout": "github.com authenticated\n",
                    "stderr": "",
                },
                ("api", "--include", "user"): gh_api_result(
                    user_payload, scopes=scopes, include_scope_header=include_scope_header
                ),
                ("api", "--include", "repos/WilShi/chinaciv"): gh_api_result(
                    PRIVATE_REPOSITORY, scopes=scopes, include_scope_header=include_scope_header
                ),
            },
        )

    def test_authenticated_repo_workflow_scopes_and_push_permission_are_ready(self):
        runner = self.authenticated_runner()
        evidence = self.run_preflight(runner, gh=True)

        self.assertEqual("READY", evidence["status"])
        self.assertTrue(evidence["workflowPushReadiness"]["ready"])
        self.assertEqual([], evidence["blockers"])
        self.assertEqual(["repo", "workflow"], evidence["workflowPushReadiness"]["observedScopes"])
        self.assertEqual("SATISFIED", evidence["workflowPushReadiness"]["repoScope"])
        self.assertEqual("SATISFIED", evidence["workflowPushReadiness"]["workflowScope"])
        self.assertIs(True, evidence["workflowPushReadiness"]["repositoryPushPermission"])
        self.assertEqual("authenticated_api", evidence["repository"]["source"])
        self.assertEqual("private", evidence["repository"]["visibility"])
        self.assertEqual("WilShi", evidence["authentication"]["authenticatedAccount"])
        self.assertEqual("ANONYMOUS_REPOSITORY_404", evidence["anonymousNetwork"][2]["http"]["category"])
        serialized = json.dumps(evidence)
        self.assertNotIn("token-field-must-not-be-persisted", serialized)
        self.assertNotIn("fixture-cookie-must-not-be-persisted", serialized)
        self.assertFalse(evidence["authentication"]["rawOutputPersisted"])
        self.assert_one_bounded_attempt_per_url(runner)

    def test_explicitly_missing_workflow_scope_has_precise_ci_safe_blocker(self):
        runner = self.authenticated_runner(scopes="repo")
        evidence = self.run_preflight(runner, gh=True)

        self.assertEqual("BLOCK", evidence["status"])
        self.assertEqual("SATISFIED", evidence["workflowPushReadiness"]["repoScope"])
        self.assertEqual("MISSING", evidence["workflowPushReadiness"]["workflowScope"])
        matches = [row for row in evidence["blockers"] if row["code"] == "missing_workflow_scope"]
        self.assertEqual(1, len(matches))
        self.assertIn("existing classic PAT", matches[0]["message"])
        self.assertIn("do not delete or bypass CI", matches[0]["message"])
        self.assertEqual("FORBIDDEN", evidence["workflowPushReadiness"]["ciBypassOrDeletion"])
        self.assert_one_bounded_attempt_per_url(runner)

    def test_absent_scope_header_is_unknown_not_missing(self):
        runner = self.authenticated_runner(include_scope_header=False)
        evidence = self.run_preflight(runner, gh=True)

        self.assertEqual("UNKNOWN", evidence["workflowPushReadiness"]["workflowScope"])
        codes = {row["code"] for row in evidence["blockers"]}
        self.assertIn("oauth_scopes_unverified", codes)
        self.assertNotIn("missing_workflow_scope", codes)
        self.assert_one_bounded_attempt_per_url(runner)

    def test_failed_gh_auth_status_does_not_attempt_api_or_infer_scopes(self):
        runner = FakeRunner(
            gh={
                ("auth", "status", "--hostname", "github.com"): {
                    "exitCode": 1,
                    "stdout": "",
                    "stderr": "not logged in",
                }
            }
        )
        evidence = self.run_preflight(runner, gh=True)
        self.assertFalse(evidence["authentication"]["ghAuthenticated"])
        self.assertIsNone(evidence["authentication"]["userApi"])
        self.assertIsNone(evidence["authentication"]["repositoryApi"])
        self.assertEqual("UNKNOWN", evidence["workflowPushReadiness"]["workflowScope"])
        gh_api_calls = [
            argv for argv, _ in runner.calls if Path(argv[0]).name == "gh" and argv[1:2] == ["api"]
        ]
        self.assertEqual([], gh_api_calls)
        self.assert_one_bounded_attempt_per_url(runner)


class ParsingSafetyTests(unittest.TestCase):
    def test_gh_parser_keeps_only_selected_headers_and_public_fields(self):
        parsed_status, headers, body = preflight.parse_gh_api_output(
            "HTTP/2 200\r\n"
            "X-OAuth-Scopes: repo, workflow\r\n"
            "Cookie: must-not-be-returned\r\n"
            "Authorization: must-not-be-returned\r\n\r\n"
            '{"login":"WilShi","private_field":"discard-me"}'
        )
        self.assertEqual(200, parsed_status)
        self.assertEqual({"x-oauth-scopes": "repo, workflow"}, headers)
        self.assertEqual("discard-me", body["private_field"])
        self.assertNotIn("authorization", headers)
        self.assertNotIn("cookie", headers)

    def test_redaction_handles_urls_tokens_and_cookie_lines(self):
        token = "github_pat_" + ("y" * 24)
        raw = f"https://user:{token}@example.invalid/ Cookie: session={token}"
        cleaned = preflight.redact(raw)
        self.assertNotIn(token, cleaned)
        self.assertNotIn("session=", cleaned)
        self.assertIn("[REDACTED]", cleaned)


if __name__ == "__main__":
    unittest.main()
