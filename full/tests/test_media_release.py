"""Deterministic offline tests for tagged-Release media restoration."""
from __future__ import annotations

import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock


REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
SCRIPT = REPOSITORY_ROOT / "scripts" / "restore_media.py"
SPEC = importlib.util.spec_from_file_location("chinaciv_restore_media", SCRIPT)
restore_media = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = restore_media
SPEC.loader.exec_module(restore_media)


def fixture_asset(payload: bytes, name: str = "fixture.bin"):
    return restore_media.MediaAsset(
        name=name,
        bytes=len(payload),
        sha256=hashlib.sha256(payload).hexdigest(),
        asset_id=1,
    )


def fake_opener(payload: bytes):
    opener = mock.Mock()
    opener.open.return_value = io.BytesIO(payload)
    return opener


class RestoreMediaTest(unittest.TestCase):
    def test_release_inventory_and_manifest_keep_accepted_identities(self):
        expected = {
            "chinaciv-trailer-1080p.mp4": {
                "bytes": 9_251_746,
                "sha256": "14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c",
                "asset_id": 817212554,
            },
            "chinaciv-preview.gif": {
                "bytes": 2_715_150,
                "sha256": "c1510053358992536dc6380e604d5342823b04257bc82fb0907e30ce03d54db4",
                "asset_id": 817213022,
            },
        }
        self.assertEqual(restore_media.RELEASE_TAG, "chinaciv-media-v1")
        self.assertEqual(
            restore_media.RELEASE_BASE_URL,
            "https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/",
        )
        self.assertEqual(
            {
                asset.name: {
                    "bytes": asset.bytes,
                    "sha256": asset.sha256,
                    "asset_id": asset.asset_id,
                }
                for asset in restore_media.ASSETS
            },
            expected,
        )

        manifest = json.loads(
            (REPOSITORY_ROOT / "docs" / "media" / "source-manifest.json").read_text(encoding="utf-8")
        )
        released = {row["file"]: row for row in manifest["files"] if row["file"] in expected}
        self.assertEqual(set(released), set(expected))
        for name, identity in expected.items():
            with self.subTest(asset=name):
                row = released[name]
                self.assertEqual(row["bytes"], identity["bytes"])
                self.assertEqual(row["sha256"], identity["sha256"])
                self.assertEqual(row["release_tag"], restore_media.RELEASE_TAG)
                self.assertEqual(row["release_url"], restore_media.RELEASE_BASE_URL + name)
                self.assertEqual(row["restore"]["script"], "scripts/restore_media.py")
                self.assertEqual(row["restore"]["local_path"], f"docs/media/{name}")
                self.assertEqual(row["restore"]["expected_bytes"], identity["bytes"])
                self.assertEqual(row["restore"]["expected_sha256"], identity["sha256"])

    def test_documentation_uses_only_canonical_tagged_media_urls(self):
        for relative in ("README.md", "docs/GALLERY.md"):
            with self.subTest(document=relative):
                text = (REPOSITORY_ROOT / relative).read_text(encoding="utf-8")
                for asset in restore_media.ASSETS:
                    self.assertIn(asset.url, text)
                self.assertNotIn("untagged-", text)
                self.assertIn("scripts/restore_media.py", text)

    def test_idempotent_valid_file_never_opens_network(self):
        payload = b"verified local media fixture"
        asset = fixture_asset(payload)
        with tempfile.TemporaryDirectory() as temporary:
            target = Path(temporary) / asset.name
            target.write_bytes(payload)
            before = target.stat().st_mtime_ns
            opener = mock.Mock()
            self.assertEqual(
                restore_media.restore_asset(asset, temporary, opener=opener),
                "verified",
            )
            self.assertEqual(
                restore_media.restore_asset(asset, temporary, force=True, opener=opener),
                "verified",
            )
            opener.open.assert_not_called()
            self.assertEqual(target.read_bytes(), payload)
            self.assertEqual(target.stat().st_mtime_ns, before)

    def test_mismatched_existing_file_is_rejected_before_network(self):
        asset = fixture_asset(b"expected replacement")
        with tempfile.TemporaryDirectory() as temporary:
            target = Path(temporary) / asset.name
            target.write_bytes(b"do not silently overwrite")
            opener = mock.Mock()
            with self.assertRaisesRegex(restore_media.RestoreError, "without --force"):
                restore_media.restore_asset(asset, temporary, opener=opener)
            opener.open.assert_not_called()
            self.assertEqual(target.read_bytes(), b"do not silently overwrite")

    def test_download_size_mismatch_leaves_no_target_or_temp_file(self):
        asset = fixture_asset(b"expected bytes")
        with tempfile.TemporaryDirectory() as temporary:
            with self.assertRaisesRegex(restore_media.RestoreError, f"expected {asset.bytes} bytes, received 5"):
                restore_media.restore_asset(
                    asset,
                    temporary,
                    opener=fake_opener(b"short"),
                )
            self.assertFalse((Path(temporary) / asset.name).exists())
            self.assertEqual(list(Path(temporary).iterdir()), [])

    def test_download_hash_mismatch_preserves_existing_file_and_cleans_temp(self):
        expected = b"expected bytes"
        asset = fixture_asset(expected)
        wrong = b"X" * len(expected)
        with tempfile.TemporaryDirectory() as temporary:
            target = Path(temporary) / asset.name
            target.write_bytes(b"accepted old bytes")
            with self.assertRaisesRegex(restore_media.RestoreError, "SHA-256 mismatch"):
                restore_media.restore_asset(
                    asset,
                    temporary,
                    force=True,
                    opener=fake_opener(wrong),
                )
            self.assertEqual(target.read_bytes(), b"accepted old bytes")
            self.assertEqual(list(Path(temporary).iterdir()), [target])

    def test_valid_download_is_fully_checked_before_atomic_replace(self):
        payload = b"complete and verified replacement"
        asset = fixture_asset(payload)
        with tempfile.TemporaryDirectory() as temporary:
            target = Path(temporary) / asset.name
            target.write_bytes(b"old bytes")
            original_replace = os.replace
            replace_observations = []

            def checked_replace(source, destination):
                source = Path(source)
                self.assertEqual(Path(destination), target)
                self.assertEqual(source.parent, target.parent)
                self.assertNotEqual(source, target)
                self.assertEqual(source.read_bytes(), payload)
                self.assertEqual(target.read_bytes(), b"old bytes")
                replace_observations.append((source.name, destination))
                return original_replace(source, destination)

            with mock.patch.object(restore_media.os, "replace", side_effect=checked_replace):
                result = restore_media.restore_asset(
                    asset,
                    temporary,
                    force=True,
                    opener=fake_opener(payload),
                )
            self.assertEqual(result, "restored")
            self.assertEqual(len(replace_observations), 1)
            self.assertEqual(target.read_bytes(), payload)
            self.assertEqual(list(Path(temporary).iterdir()), [target])

    def test_failed_atomic_replace_preserves_existing_file_and_cleans_temp(self):
        payload = b"valid downloaded replacement"
        asset = fixture_asset(payload)
        with tempfile.TemporaryDirectory() as temporary:
            target = Path(temporary) / asset.name
            target.write_bytes(b"existing accepted bytes")
            with mock.patch.object(restore_media.os, "replace", side_effect=OSError("injected rename failure")):
                with self.assertRaisesRegex(OSError, "injected rename failure"):
                    restore_media.restore_asset(
                        asset,
                        temporary,
                        force=True,
                        opener=fake_opener(payload),
                    )
            self.assertEqual(target.read_bytes(), b"existing accepted bytes")
            self.assertEqual(list(Path(temporary).iterdir()), [target])

    def test_environment_token_is_attached_only_to_release_request(self):
        token = restore_media.token_from_environment({
            "CHINACIV_RELEASE_TOKEN": "fixture-private-token",
            "GITHUB_TOKEN": "lower-precedence-token",
        })
        self.assertEqual(token, "fixture-private-token")
        request = restore_media._request(restore_media.ASSETS[0], token)
        self.assertEqual(request.get_header("Authorization"), "Bearer fixture-private-token")
        self.assertEqual(request.full_url, restore_media.ASSETS[0].api_url)
        self.assertNotEqual(request.full_url, restore_media.ASSETS[0].url)
        self.assertEqual(
            request.full_url,
            "https://api.github.com/repos/WilShi/chinaciv/releases/assets/817212554",
        )
        self.assertNotIn(token, request.full_url)

    def test_cross_origin_redirect_strips_authorization(self):
        handler = restore_media.ReleaseRedirectHandler()
        original = restore_media._request(restore_media.ASSETS[0], "fixture-private-token")
        cross_origin = handler.redirect_request(
            original,
            None,
            302,
            "Found",
            {},
            "https://objects.example.test/media/chinaciv-trailer-1080p.mp4",
        )
        self.assertIsNone(cross_origin.get_header("Authorization"))

        same_origin = handler.redirect_request(
            original,
            None,
            302,
            "Found",
            {},
            restore_media.ASSETS[1].api_url,
        )
        self.assertEqual(same_origin.get_header("Authorization"), "Bearer fixture-private-token")


    def test_standalone_trailer_verifier_missing_input_precedes_pillow_import(self):
        with tempfile.TemporaryDirectory() as temporary:
            missing = Path(temporary) / "missing.mp4"
            env = dict(os.environ)
            env["CHINACIV_TRAILER_MP4"] = str(missing)
            env["CHINACIV_TRAILER_VERIFY_REPORT"] = str(Path(temporary) / "verification.json")
            completed = subprocess.run(
                [sys.executable, "-S", str(REPOSITORY_ROOT / "full" / "tests" / "verify_trailer.py")],
                cwd=REPOSITORY_ROOT / "full",
                env=env,
                text=True,
                capture_output=True,
                timeout=30,
            )
        output = completed.stdout + completed.stderr
        self.assertNotEqual(completed.returncode, 0, output)
        self.assertEqual(json.loads(completed.stdout), {
            "ok": False,
            "status": "INPUT_MISSING",
            "file": str(missing),
            "recovery": "python3 scripts/restore_media.py",
        })
        self.assertIn("INPUT_MISSING: restored trailer is required", completed.stderr)
        self.assertIn("scripts/restore_media.py", completed.stderr)
        self.assertNotIn("Traceback", output)
        self.assertNotIn("ModuleNotFoundError", output)

    def test_standalone_trailer_verifier_reports_missing_input_and_recovery(self):
        with tempfile.TemporaryDirectory() as temporary:
            missing = Path(temporary) / "missing.mp4"
            env = dict(os.environ)
            env["CHINACIV_TRAILER_MP4"] = str(missing)
            env["CHINACIV_TRAILER_VERIFY_REPORT"] = str(Path(temporary) / "verification.json")
            completed = subprocess.run(
                [sys.executable, str(REPOSITORY_ROOT / "full" / "tests" / "verify_trailer.py")],
                cwd=REPOSITORY_ROOT / "full",
                env=env,
                text=True,
                capture_output=True,
                timeout=30,
            )
        self.assertNotEqual(completed.returncode, 0, completed.stdout + completed.stderr)
        self.assertIn("INPUT_MISSING", completed.stdout + completed.stderr)
        self.assertIn("scripts/restore_media.py", completed.stdout + completed.stderr)
        self.assertNotIn("Traceback", completed.stdout + completed.stderr)


if __name__ == "__main__":
    unittest.main()
