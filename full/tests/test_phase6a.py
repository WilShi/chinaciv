"""Phase 6A clean-checkout, dependency-isolation and portability regressions."""

from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import tomllib
import unittest
import urllib.request
from pathlib import Path

from pipeline import check


ROOT = Path(__file__).resolve().parents[1]


def isolated_check(cache: Path, interim: Path, extension: Path) -> dict:
    program = """
import json
from pipeline import check
report = check.run(quiet=True)
print(json.dumps({
    'pass': report.count('PASS'),
    'warn': report.count('WARN'),
    'fail': report.count('FAIL'),
    'skip': report.count('SKIP'),
    'failed': report.failed,
    'lines': report.lines,
}, ensure_ascii=False))
"""
    env = os.environ.copy()
    env.update(
        CHINACIV_CACHE=str(cache),
        CHINACIV_INTERIM=str(interim),
        CHINACIV_WORLDCOVER_EXTENSION=str(extension),
    )
    result = subprocess.run(
        [sys.executable, "-c", program], cwd=ROOT, env=env,
        text=True, capture_output=True, timeout=120,
    )
    if result.returncode:
        raise AssertionError(result.stdout + result.stderr)
    return json.loads(result.stdout.strip().splitlines()[-1])


class Phase6ATest(unittest.TestCase):
    def test_missing_inputs_are_explicit_skips_not_failures(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            report = isolated_check(root / "cache", root / "interim", root / "worldcover_2021")
        messages = "\n".join(message for _, message in report["lines"])
        self.assertFalse(report["failed"], messages)
        self.assertEqual(report["fail"], 0, messages)
        self.assertGreater(report["skip"], 0, messages)
        skips = [message for level, message in report["lines"] if level == "SKIP"]
        self.assertTrue(all("INPUT_MISSING" in message for message in skips), skips)
        self.assertGreaterEqual(report["pass"], 12)

    def test_builder_protocol_accepts_input_missing_skip(self):
        report = check.Report(quiet=True)
        check.run_builder_checks(
            report,
            ROOT / "web" / "data",
            [("source_inputs", lambda _wd: [("SKIP", "INPUT_MISSING: requires full local build")])],
        )
        self.assertFalse(report.failed, report.lines)
        self.assertEqual(report.count("SKIP"), 1)
        self.assertIn(("SKIP", "source_inputs: INPUT_MISSING: requires full local build"), report.lines)

    def test_builder_file_not_found_is_not_automatically_a_skip(self):
        report = check.Report(quiet=True)

        def missing_production_json(_web_dir):
            raise FileNotFoundError("web/data/world.json")

        check.run_builder_checks(report, ROOT / "web" / "data", [("production", missing_production_json)])
        self.assertTrue(report.failed, report.lines)
        self.assertEqual(report.count("SKIP"), 0, report.lines)

    def test_corrupt_present_interim_still_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            interim = root / "interim"
            interim.mkdir()
            (interim / "mof_defence_2025.json").write_text("{not-json", encoding="utf-8")
            report = isolated_check(root / "cache", interim, root / "worldcover_2021")
        failures = [message for level, message in report["lines"] if level == "FAIL"]
        self.assertTrue(report["failed"])
        self.assertTrue(any("military.json" in message and "cannot rederive" in message for message in failures), failures)

    def test_no_site_packages_serve_returns_nonempty_http_200(self):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        process = subprocess.Popen(
            [sys.executable, "-S", "-m", "pipeline", "serve", "--port", str(port)],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            body = None
            deadline = time.monotonic() + 15
            while time.monotonic() < deadline:
                if process.poll() is not None:
                    stdout, stderr = process.communicate(timeout=2)
                    self.fail(f"serve exited {process.returncode}:\n{stdout}\n{stderr}")
                try:
                    with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=1) as response:
                        body = response.read()
                        self.assertEqual(response.status, 200)
                    break
                except OSError:
                    time.sleep(0.1)
            self.assertIsNotNone(body, "serve did not answer before the deadline")
            self.assertIn("中华方略图".encode(), body)
        finally:
            process.terminate()
            try:
                process.communicate(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.communicate(timeout=5)

    def test_pillow_is_declared_for_media_verifiers(self):
        with (ROOT / "pyproject.toml").open("rb") as source:
            project = tomllib.load(source)
        dev_dependencies = project["project"]["optional-dependencies"]["dev"]
        self.assertIn("Pillow>=12,<13", dev_dependencies)

    def test_runtime_scripts_have_no_author_workspace_paths(self):
        offenders = []
        needle = "/home/" + "node"
        for base in (ROOT / "pipeline", ROOT / "tests"):
            for pattern in ("*.py", "*.mjs"):
                for path in base.rglob(pattern):
                    if needle in path.read_text(encoding="utf-8"):
                        offenders.append(str(path.relative_to(ROOT)))
        self.assertEqual(offenders, [])


if __name__ == "__main__":
    unittest.main()
