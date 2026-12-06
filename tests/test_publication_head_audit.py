"""Focused tests for the publication HEAD reaudit scanner."""

import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "audit_publication_head.py"
spec = importlib.util.spec_from_file_location("audit_publication_head", SCRIPT)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


def make_repo(root: Path, files: dict[str, bytes]) -> None:
    subprocess.run(["git", "init", "-q", "-b", "main", str(root)], check=True, capture_output=True)
    subprocess.run(["git", "-C", str(root), "config", "user.name", "Audit Test"], check=True, capture_output=True)
    subprocess.run(["git", "-C", str(root), "config", "user.email", "audit@example.invalid"], check=True, capture_output=True)
    for name, payload in files.items():
        target = root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(payload)
    subprocess.run(["git", "-C", str(root), "add", "-A"], check=True, capture_output=True)
    subprocess.run(["git", "-C", str(root), "commit", "-q", "-m", "fixture"], check=True, capture_output=True)


class PublicationHeadAuditTest(unittest.TestCase):
    def run_audit(self, files: dict[str, bytes]) -> dict:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            make_repo(root, files)
            out = Path(tmp) / "evidence"
            evidence = audit.run_audit(root, out, "HEAD")
            self.assertTrue((out / "evidence.json").exists())
            persisted = json.loads((out / "evidence.json").read_text(encoding="utf-8"))
            self.assertEqual(persisted["head"], evidence["head"])
            return evidence

    def test_clean_repo_passes(self):
        evidence = self.run_audit({"README.md": b"# clean fixture\n", "web/app.js": b"const x = 1;\n"})
        self.assertEqual(evidence["status"], "PASS")
        self.assertEqual(evidence["credentials"]["blockingCount"], 0)
        self.assertEqual(evidence["tree"]["fileCount"], 2)

    def test_realistic_token_blocks_and_is_redacted(self):
        secret = b"ghp_" + b"A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8"
        evidence = self.run_audit({"src/config.py": b"API_TOKEN = '" + secret + b"'\n"})
        self.assertEqual(evidence["status"], "BLOCK")
        self.assertEqual(evidence["credentials"]["blockingCount"], 1)
        candidate = evidence["credentials"]["candidates"][0]
        self.assertFalse(candidate["syntheticHint"])
        self.assertNotIn(secret.decode(), json.dumps(evidence))
        self.assertIn("[REDACTED]", candidate["context"])

    def test_synthetic_fixture_is_review_not_block(self):
        payload = b"# synthetic test fixture, never a real credential\nTOKEN = 'ghp_" + b"z" * 36 + b"'\n"
        evidence = self.run_audit({"tests/test_fake.py": payload})
        self.assertEqual(evidence["status"], "PASS")
        self.assertEqual(evidence["credentials"]["blockingCount"], 0)
        self.assertGreaterEqual(evidence["credentials"]["syntheticReviewCount"], 1)
        self.assertTrue(all(item["syntheticHint"] for item in evidence["credentials"]["candidates"]))

    def test_history_only_secret_is_found(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            secret = b"ghp_" + b"B1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8"
            make_repo(root, {"old.py": b"TOKEN = '" + secret + b"'\n"})
            (root / "old.py").write_bytes(b"TOKEN = None\n")
            subprocess.run(["git", "-C", str(root), "add", "-A"], check=True, capture_output=True)
            subprocess.run(["git", "-C", str(root), "commit", "-q", "-m", "remove"], check=True, capture_output=True)
            evidence = audit.run_audit(root, Path(tmp) / "evidence", "HEAD")
            self.assertEqual(evidence["status"], "BLOCK")
            candidate = evidence["credentials"]["candidates"][0]
            self.assertFalse(candidate["inCurrentTree"])

    def test_tracked_tiff_and_cache_imagery_block(self):
        evidence = self.run_audit({
            "full/data/cache/worldcover_2021/tile.tif": b"II*\x00fake-tiff",
            "full/data/cache/nbs_yearbook_2025/page.jpg": b"\xff\xd8fake-jpg",
        })
        self.assertEqual(evidence["status"], "BLOCK")
        self.assertTrue(any("TIFF" in item for item in evidence["boundaries"]["violations"]))
        self.assertTrue(any("imagery" in item for item in evidence["boundaries"]["violations"]))

    def test_function_name_assignment_is_not_a_secret(self):
        evidence = self.run_audit({"scripts/restore.py": b"def fetch(token=resolve_github_token()):\n    return token\n"})
        self.assertEqual(evidence["status"], "PASS")
        self.assertEqual(evidence["credentials"]["blockingCount"], 0)

    def test_showcase_census_screenshot_is_not_official_imagery(self):
        evidence = self.run_audit({"docs/media/showcase/08-city-citizens-census.jpg": b"\xff\xd8fake-jpg"})
        self.assertEqual(evidence["status"], "PASS")
        self.assertEqual(evidence["boundaries"]["violations"], [])

    def test_reviewed_disposition_accepts_exact_history_blob(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            secret = b"ghp_" + b"C1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8"
            make_repo(root, {"src/config.py": b"API_TOKEN = '" + secret + b"'\n"})
            oid = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD:src/config.py"], check=True, capture_output=True, text=True).stdout.strip()
            dispositions = Path(tmp) / "dispositions.json"
            dispositions.write_text(json.dumps({"schemaVersion": 1, "entries": [
                {"object": oid, "pattern": "github_classic_token", "disposition": "expired-third-party-signed-url", "reason": "reviewed fixture"},
            ]}), encoding="utf-8")
            evidence = audit.run_audit(root, Path(tmp) / "evidence", "HEAD", dispositions)
            self.assertEqual(evidence["status"], "PASS")
            self.assertEqual(evidence["credentials"]["reviewedAcceptedCount"], 1)
            self.assertEqual(evidence["credentials"]["blockingCount"], 0)
            wrong = Path(tmp) / "wrong.json"
            wrong.write_text(json.dumps({"schemaVersion": 1, "entries": [
                {"object": "0" * 40, "pattern": "github_classic_token", "disposition": "expired-third-party-signed-url", "reason": "stale"},
            ]}), encoding="utf-8")
            evidence2 = audit.run_audit(root, Path(tmp) / "evidence2", "HEAD", wrong)
            self.assertEqual(evidence2["status"], "BLOCK")

    def test_output_directory_must_be_new(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "repo"
            root.mkdir()
            make_repo(root, {"a.txt": b"a\n"})
            out = Path(tmp) / "evidence"
            out.mkdir()
            with self.assertRaises(RuntimeError):
                audit.run_audit(root, out, "HEAD")


if __name__ == "__main__":
    unittest.main()
