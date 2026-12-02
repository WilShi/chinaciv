"""Phase 5AK deterministic deploy/source archive and clean extraction tests."""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import tempfile
import unittest
import zipfile
from unittest import mock
from pathlib import Path

from pipeline import package
from pipeline.core.paths import ROOT, WEB

OUT = Path(os.environ.get("CHINACIV_OUT", ROOT / "out")) / "progress" / "phase5ak"
PRODUCTION = tuple(sorted(p.name for p in (WEB / "data").glob("*.json")))


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


class Phase5AKPackageTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="chinaciv-phase5ak-test-")
        self.work = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def write_zip(self, path: Path, entries):
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
            for name, body in entries:
                info = zipfile.ZipInfo(name, package.ZIP_TIME)
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o644 << 16
                archive.writestr(info, body)

    def test_current_archives_are_deterministic_exact_and_cleanly_extractable(self):
        self.assertEqual(len(PRODUCTION), 17)
        production_before = {name: sha(WEB / "data" / name) for name in PRODUCTION}
        roots = [self.work / "first", self.work / "second"]
        for output in roots:
            package.cmd_package(output_dir=output)

        outer_paths = [root / "chinaciv.zip" for root in roots]
        source_paths = [root / "dist/chinaciv/chinaciv-source.zip" for root in roots]
        self.assertEqual(outer_paths[0].read_bytes(), outer_paths[1].read_bytes())
        self.assertEqual(source_paths[0].read_bytes(), source_paths[1].read_bytes())

        expected_public = package._expected_public()
        expected_source = package._expected_source()
        public_report = package.audit_archive(outer_paths[0], kind="public", expected=expected_public,
                                              forbidden_text=(str(ROOT), str(WEB)))
        source_report = package.audit_archive(source_paths[0], kind="source", expected=expected_source)
        self.assertEqual({row["name"] for row in public_report["entries"]}, expected_public)
        self.assertEqual(set(row["name"] for row in source_report["entries"]), expected_source)
        self.assertTrue(all(row["timestamp"] == list(package.ZIP_TIME) and row["mode"] == "0644"
                            for report in (public_report, source_report) for row in report["entries"]))
        self.assertIn("chinaciv/og-image.png", expected_public)
        self.assertIn("chinaciv/web/og-image.png", expected_source)
        self.assertFalse(any("/dev/" in name for name in expected_public))
        self.assertIn("chinaciv/web/dev/art.html", expected_source)
        self.assertIn("chinaciv/web/dev/trailer.html", expected_source)
        self.assertIn("chinaciv/web/dev/trailer/score.js", expected_source)
        self.assertIn("chinaciv/tests/test_phase5ak_package.py", expected_source)
        self.assertIn("chinaciv/data/reviewed/nbs_yearbook_2025/C03-09.csv", expected_source)
        self.assertIn("chinaciv/package.json", expected_source)
        self.assertIn("chinaciv/package-lock.json", expected_source)
        for source_path in source_paths:
            with zipfile.ZipFile(source_path) as source:
                for name in ("package.json", "package-lock.json"):
                    self.assertEqual(source.read(f"chinaciv/{name}"), (ROOT / name).read_bytes())

        with zipfile.ZipFile(outer_paths[0]) as outer, zipfile.ZipFile(source_paths[0]) as source:
            self.assertEqual(outer.read("chinaciv/chinaciv-source.zip"), source_paths[0].read_bytes())
            self.assertEqual(outer.read("chinaciv/og-image.png"), (WEB / "og-image.png").read_bytes())
            self.assertEqual(source.read("chinaciv/web/og-image.png"), (WEB / "og-image.png").read_bytes())
            self.assertEqual(outer.read("chinaciv/LICENSE"), (ROOT / "LICENSE").read_bytes())
            self.assertEqual(outer.read("chinaciv/NOTICE"), (WEB / "NOTICE").read_bytes())
            for info in source.infolist():
                self.assertEqual(source.read(info), (ROOT / Path(info.filename).relative_to("chinaciv")).read_bytes())
            for info in outer.infolist():
                if info.filename != "chinaciv/chinaciv-source.zip":
                    self.assertEqual(outer.read(info), (WEB / Path(info.filename).relative_to("chinaciv")).read_bytes())
            for name in PRODUCTION:
                self.assertEqual(source.read(f"chinaciv/web/data/{name}"), (WEB / "data" / name).read_bytes())
                self.assertEqual(outer.read(f"chinaciv/data/{name}"), (WEB / "data" / name).read_bytes())

            outer_extract = self.work / "extracted-outer"
            source_extract = self.work / "extracted-source"
            outer.extractall(outer_extract)
            source.extractall(source_extract)
            extracted_download = outer_extract / "chinaciv/chinaciv-source.zip"
            self.assertEqual(extracted_download.read_bytes(), source_paths[0].read_bytes())
            for extracted, report in ((outer_extract, public_report), (source_extract, source_report)):
                actual = {str(path.relative_to(extracted)) for path in extracted.rglob("*") if path.is_file()}
                self.assertEqual(actual, {row["name"] for row in report["entries"]})

        self.assertEqual(production_before, {name: sha(WEB / "data" / name) for name in PRODUCTION})
        OUT.mkdir(parents=True, exist_ok=True)
        evidence = {
            "phase": "Phase 5AK", "pass": True, "deterministic": True, "productionJsonUnchanged": True,
            "outer": public_report, "source": source_report,
            "outerFirstSecondIdentical": True, "sourceFirstSecondIdentical": True,
            "embeddedSourceEqualsIndependent": True, "cleanExtraction": True,
            "npmManifests": {name: {"sha256": sha(ROOT / name), "bytes": (ROOT / name).stat().st_size,
                                    "presentAndExactInBothBuilds": True} for name in ("package.json", "package-lock.json")},
        }
        (OUT / "phase5ak-package-test-report.json").write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + "\n")

    def test_tampered_inventory_and_required_assets_fail(self):
        path = self.work / "inventory.zip"
        self.write_zip(path, [("chinaciv/index.html", b"ok")])
        with self.assertRaisesRegex(ValueError, "inventory mismatch"):
            package.audit_archive(path, kind="public", expected={"chinaciv/index.html", "chinaciv/og-image.png"})
        with self.assertRaisesRegex(ValueError, "missing required entries"):
            package.audit_archive(path, kind="public", expected={"chinaciv/index.html"})

    def test_dangerous_paths_duplicates_order_and_metadata_fail(self):
        cases = {
            "parent": [("../secret", b"x")],
            "absolute": [("/etc/passwd", b"x")],
            "backslash": [("chinaciv\\secret", b"x")],
            "duplicate": [("chinaciv/index.html", b"a"), ("chinaciv/index.html", b"b")],
            "unsorted": [("chinaciv/z", b"z"), ("chinaciv/a", b"a")],
        }
        for label, entries in cases.items():
            with self.subTest(label=label):
                path = self.work / f"{label}.zip"
                self.write_zip(path, entries)
                with self.assertRaises(ValueError):
                    package.audit_archive(path, kind="public")
        path = self.work / "metadata.zip"
        with zipfile.ZipFile(path, "w") as archive:
            info = zipfile.ZipInfo("chinaciv/index.html", (2025, 1, 1, 0, 0, 0))
            info.external_attr = 0o755 << 16
            archive.writestr(info, b"x")
        with self.assertRaisesRegex(ValueError, "non-deterministic metadata"):
            package.audit_archive(path, kind="public")

    def test_cache_archive_and_secret_pollution_fail(self):
        cases = {
            "cache": [("chinaciv/data/cache/input.json", b"{}")],
            "node-modules": [("chinaciv/node_modules/pkg/index.js", b"x")],
            "existing-zip": [("chinaciv/old.zip", b"x")],
            "private-name": [("chinaciv/.env", b"x")],
            "private-key": [("chinaciv/index.html", b"-----BEGIN " + b"PRIVATE KEY-----\nsecret\n-----END PRIVATE KEY-----")],
            "restricted-jpg": [("chinaciv/web/official.jpg", b"jpg")],
            "public-dev": [("chinaciv/dev/art.html", b"dev")],
        }
        for label, entries in cases.items():
            with self.subTest(label=label):
                path = self.work / f"{label}.zip"
                self.write_zip(path, entries)
                with self.assertRaises(ValueError):
                    package.audit_archive(path, kind="public")

    def test_only_the_existing_og_png_is_whitelisted(self):
        web = self.work / "web"
        (web / "nested").mkdir(parents=True)
        for name in ("og-image.png", "nested/other.png", "nested/official.jpg", "nested/source.jpeg"):
            (web / name).write_bytes(name.encode())
        (web / "nested/app.js").write_text("export {};\n")
        names = {path.relative_to(web).as_posix() for path in package._files(web, ["."], {"og-image.png"})}
        self.assertEqual(names, {"og-image.png", "nested/app.js"})

    def test_explicit_npm_prefix_rejects_missing_manifest_below_test_js_ancestor(self):
        ancestor = self.work / "ancestor"
        source_root = ancestor / "download" / "chinaciv"
        source_root.mkdir(parents=True)
        (ancestor / "package.json").write_text(json.dumps({
            "name": "ancestor-must-not-run",
            "scripts": {"test:js": "node -e \"console.log('ANCESTOR_TEST_JS_RAN')\""},
        }) + "\n")
        result = subprocess.run(["npm", "--prefix", str(source_root), "run", "test:js"], cwd=source_root,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn("ANCESTOR_TEST_JS_RAN", result.stdout + result.stderr)
        self.assertFalse((source_root / "package.json").exists())
        self.assertFalse((source_root / "package-lock.json").exists())

    def test_output_directory_option_and_environment_are_bounded(self):
        with mock.patch.dict(os.environ, {"CHINACIV_PACKAGE_OUT": str(self.work / "isolated")}):
            package.cmd_package()
        self.assertTrue((self.work / "isolated/chinaciv.zip").is_file())
        self.assertTrue((self.work / "isolated/dist/chinaciv/chinaciv-source.zip").is_file())


if __name__ == "__main__":
    unittest.main()
