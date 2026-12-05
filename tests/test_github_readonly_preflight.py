import json
from pathlib import Path
import tempfile
import unittest

from scripts import github_readonly_preflight as preflight


WEB = "https://github.com/"
API = "https://api.github.com/"
REPO = "https://api.github.com/repos/WilShi/chinaciv"


def identity(state="unavailable", configured=False):
    return {
        "selectedScope": "agent",
        "configured": configured,
        "source": "system-detected",
        "credentialKind": "native",
        "credentialState": state,
        "accountLogin": None,
        "oauthScopes": [],
        "repositoryGrants": "unknown",
        "evidence": "none" if state == "unavailable" else "test-double",
        "nextAction": "Connect GitHub before publication.",
    }


def repo_payload(name="WilShi/chinaciv", branch="main"):
    return {
        "full_name": name,
        "owner": {"login": name.split("/")[0]},
        "default_branch": branch,
        "private": True,
        "visibility": "private",
        "html_url": f"https://github.com/{name}",
        "token": "must-not-be-retained",
    }


class FakeRunner:
    """Offline process/HTTPS double; no test performs a real request."""

    def __init__(self, gh=False, scopes="repo, workflow", curl_fail=False, repo_name="WilShi/chinaciv", branch="main"):
        self.gh = gh
        self.scopes = scopes
        self.curl_fail = curl_fail
        self.repo_name = repo_name
        self.branch = branch
        self.calls = []
        self.curl_environments = []

    @staticmethod
    def result(command, code=0, stdout=b"", stderr=b""):
        return preflight.command_result(command, code, stdout, stderr)

    def __call__(self, command, timeout, env=None):
        self.calls.append(command)
        if command == ["git", "--version"]:
            return self.result(command, stdout=b"git version 2.39.5\n")
        if command == ["gh", "--version"]:
            if not self.gh:
                return self.result(command, 127, stderr=b"gh: command not found\n")
            return self.result(command, stdout=b"gh version 2.65.0\n")
        if command == ["curl", "--version"]:
            return self.result(command, stdout=b"curl 7.88.1\n")
        if command[:2] == ["gh", "auth"]:
            return self.result(command, stdout=b"Logged in to github.com\n")
        if command[:2] == ["gh", "api"]:
            endpoint = command[-1]
            payload = {"login": "WilShi", "id": 1} if endpoint == "user" else repo_payload(self.repo_name, self.branch)
            headers = (
                "HTTP/2 200\n"
                "Content-Type: application/json; charset=utf-8\n"
                f"X-OAuth-Scopes: {self.scopes}\n"
                "Set-Cookie: secret-cookie-must-not-be-retained\n"
                "\n"
            )
            return self.result(command, stdout=(headers + json.dumps(payload)).encode())
        if command[0] == "curl":
            self.curl_environments.append(env)
            url = command[-1]
            if self.curl_fail:
                return self.result(command, 35, stdout=b"000", stderr=b"OpenSSL SSL_ERROR_SYSCALL\n")
            status = 404 if url == REPO and not self.gh else 200
            if url == REPO and self.gh:
                # Exercise the normal private-repository anonymous 404 path.
                status = 404
            body = json.dumps(repo_payload(self.repo_name, self.branch)).encode() if url == REPO and status == 200 else b"{}"
            headers = f"HTTP/2 {status}\r\nContent-Type: application/json\r\nSet-Cookie: do-not-retain\r\n\r\n".encode()
            Path(command[command.index("--dump-header") + 1]).write_bytes(headers)
            Path(command[command.index("--output") + 1]).write_bytes(body)
            return self.result(command, stdout=str(status).encode())
        raise AssertionError(f"unexpected command: {command}")


class ReadOnlyPreflightTests(unittest.TestCase):
    def build(self, fake):
        return preflight.build_evidence("WilShi/chinaciv", identity(), 7, fake)

    def curl_calls(self, fake):
        return [call for call in fake.calls if call[0] == "curl" and "--version" not in call]

    def test_three_anonymous_gets_once_with_timeouts_and_no_ambient_credentials(self):
        fake = FakeRunner()
        evidence = self.build(fake)
        calls = self.curl_calls(fake)
        self.assertEqual([WEB, API, REPO], [call[-1] for call in calls])
        self.assertEqual(3, len({call[-1] for call in calls}))
        for call, environment in zip(calls, fake.curl_environments):
            self.assertEqual("GET", call[call.index("--request") + 1])
            self.assertEqual("0", call[call.index("--retry") + 1])
            self.assertEqual("7", call[call.index("--max-time") + 1])
            self.assertIn("Authorization:", call)
            self.assertIn("Cookie:", call)
            self.assertNotIn("--location", call)
            for name in preflight.SENSITIVE_ENVIRONMENT:
                self.assertNotIn(name, environment)
        self.assertEqual(0, len([call for call in fake.calls if call[:2] == ["gh", "api"]]))
        self.assertEqual("BLOCK", evidence["overallStatus"])
        self.assertFalse(evidence["remoteMutationPerformed"])

    def test_tls_failure_is_not_misreported_as_missing_scope(self):
        evidence = self.build(FakeRunner(curl_fail=True))
        codes = {item["code"] for item in evidence["blockers"]}
        self.assertIn("NETWORK_OR_TLS_FAILURE", codes)
        self.assertIn("REPO_SCOPE_UNVERIFIED", codes)
        self.assertIn("WORKFLOW_SCOPE_UNVERIFIED", codes)
        self.assertNotIn("WORKFLOW_SCOPE_MISSING", codes)
        self.assertIsNone(evidence["repository"]["identity"])
        for probe in evidence["anonymous"].values():
            self.assertEqual(35, probe["exitCode"])
            self.assertIsNone(probe["httpStatus"])

    def test_missing_workflow_scope_is_explicit_even_with_repo_scope(self):
        evidence = self.build(FakeRunner(gh=True, scopes="repo"))
        self.assertEqual("PASS", evidence["scopes"]["required"]["repo"])
        self.assertEqual("MISSING", evidence["scopes"]["required"]["workflow"])
        codes = {item["code"] for item in evidence["blockers"]}
        self.assertIn("WORKFLOW_SCOPE_MISSING", codes)
        self.assertNotIn("REPO_SCOPE_MISSING", codes)
        self.assertEqual("BLOCK", evidence["workflowPushReadiness"]["status"])
        self.assertFalse(evidence["workflowPushReadiness"]["ciBypassPerformed"])

    def test_ready_requires_repo_workflow_target_and_main(self):
        evidence = self.build(FakeRunner(gh=True, scopes="repo, workflow"))
        self.assertEqual("READY", evidence["overallStatus"])
        self.assertEqual("READY", evidence["workflowPushReadiness"]["status"])
        self.assertTrue(evidence["workflowPushReadiness"]["repoAndWorkflowVerified"])
        self.assertEqual("authenticated_api", evidence["repository"]["source"])
        self.assertEqual("private", evidence["repository"]["visibility"])
        self.assertEqual("NOT_ANONYMOUSLY_VISIBLE_OR_NONEXISTENT", evidence["repository"]["anonymousStatus"])

    def test_unavailable_agent_identity_is_superseded_by_verified_gh_session(self):
        evidence = self.build(FakeRunner(gh=True))
        codes = {item["code"] for item in evidence["blockers"]}
        self.assertNotIn("AGENT_GITHUB_CREDENTIAL_UNAVAILABLE", codes)
        self.assertEqual("unavailable", evidence["authentication"]["identity"]["credentialState"])
        self.assertEqual("PASS", evidence["scopes"]["required"]["workflow"])
        self.assertEqual("READY", evidence["overallStatus"])

    def test_wrong_repository_and_default_branch_block(self):
        evidence = self.build(FakeRunner(gh=True, repo_name="Other/repository", branch="trunk"))
        codes = {item["code"] for item in evidence["blockers"]}
        self.assertIn("REPOSITORY_IDENTITY_MISMATCH", codes)
        self.assertIn("DEFAULT_BRANCH_MISMATCH", codes)
        self.assertEqual("BLOCK", evidence["overallStatus"])

    def test_no_mutation_commands_or_retries_are_emitted(self):
        fake = FakeRunner(gh=True)
        self.build(fake)
        flattened = "\n".join(" ".join(call) for call in fake.calls)
        for forbidden in (" push ", " release ", " --method PUT", " --method PATCH", " --method DELETE", "visibility"):
            self.assertNotIn(forbidden, f" {flattened} ")
        self.assertEqual(3, len(self.curl_calls(fake)))
        self.assertEqual(2, len([call for call in fake.calls if call[:2] == ["gh", "api"]]))

    def test_sensitive_headers_and_payload_fields_are_not_retained(self):
        evidence = self.build(FakeRunner(gh=True))
        serialized = json.dumps(evidence)
        self.assertNotIn("secret-cookie", serialized)
        self.assertNotIn("do-not-retain", serialized)
        self.assertNotIn("must-not-be-retained", serialized)
        self.assertNotIn("Set-Cookie", serialized)

    def test_redaction_covers_tokens_cookies_and_authorization(self):
        synthetic_token = "ghp_" + "a" * 32
        value = preflight.redact(
            "Authorization: Bearer " + synthetic_token + "\n"
            "Set-Cookie: session=secret\n"
            "https://user:password@example.invalid/"
        )
        self.assertNotIn("ghp_", value)
        self.assertNotIn("session=secret", value)
        self.assertNotIn("password", value)

    def test_identity_loader_uses_an_allowlist(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "identity.json"
            path.write_text(
                json.dumps({
                    "selected": {"scope": "agent", "configured": False},
                    "effective": {
                        "credentialState": "unavailable",
                        "oauthScopes": [],
                        "account": {"login": "example", "token": "do-not-copy"},
                        "token": "do-not-copy",
                    },
                    "token": "do-not-copy",
                }),
                encoding="utf-8",
            )
            loaded = preflight.load_identity(path)
        self.assertEqual("example", loaded["accountLogin"])
        self.assertNotIn("token", loaded)
        self.assertNotIn("do-not-copy", json.dumps(loaded))


if __name__ == "__main__":
    unittest.main()
