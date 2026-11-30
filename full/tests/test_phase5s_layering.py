"""Small-fixture tests for the generic WorldCover primary/extension cache."""

import hashlib
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from pipeline.core import fetch
from pipeline.core.tiered_cache import CacheTier, resolve_tiered_file
from pipeline.sources.worldcover import worldcover_extension_dir


def sha(body):
    return hashlib.sha256(body).hexdigest()


class TieredCacheTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        self.primary = root / "primary" / "worldcover_2021"
        self.extension = root / "external" / "worldcover_2021"
        self.primary.mkdir(parents=True)
        self.extension.mkdir(parents=True)
        self.tiers = [CacheTier("primary", self.primary), CacheTier("extension", self.extension)]
        self.offline = fetch.OFFLINE

    def tearDown(self):
        fetch.OFFLINE = self.offline
        self.temp.cleanup()

    @staticmethod
    def put(directory, name, body, url=None):
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / name
        path.write_bytes(body)
        manifest_path = directory / "manifest.json"
        manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
        manifest[name] = {"bytes": len(body), "sha256": sha(body), "url": url or f"https://example.test/{name}", "final_url": url or f"https://example.test/{name}"}
        manifest_path.write_text(json.dumps(manifest, sort_keys=True))
        return path

    def test_single_layer_backward_compatibility_and_primary_priority(self):
        expected = self.put(self.primary, "tile.tif", b"primary")
        only = resolve_tiered_file("tile.tif", [CacheTier("primary", self.primary)])
        self.assertEqual((only.path, only.tier, only.present_tiers), (expected, "primary", ("primary",)))
        self.put(self.extension, "tile.tif", b"primary")
        both = resolve_tiered_file("tile.tif", self.tiers)
        self.assertEqual((both.path, both.tier), (expected, "primary"))
        self.assertEqual(both.present_tiers, ("primary", "extension"))

    def test_extension_fallback_is_local_and_offline(self):
        expected = self.put(self.extension, "tile.tif", b"external")
        fetch.OFFLINE = True
        resolved = resolve_tiered_file("tile.tif", self.tiers)
        self.assertEqual((resolved.path, resolved.tier, resolved.bytes), (expected, "extension", 8))
        self.assertEqual(resolved.sha256, sha(b"external"))

    def test_missing_file_and_missing_manifest_are_explicit(self):
        with self.assertRaisesRegex(FileNotFoundError, "primary, extension"):
            resolve_tiered_file("missing.tif", self.tiers)
        (self.extension / "unmanifested.tif").write_bytes(b"x")
        with self.assertRaisesRegex(FileNotFoundError, "extension/unmanifested.tif"):
            resolve_tiered_file("unmanifested.tif", self.tiers)

    def test_duplicate_identical_content_passes(self):
        self.put(self.primary, "tile.tif", b"same bytes")
        self.put(self.extension, "tile.tif", b"same bytes")
        resolved = resolve_tiered_file("tile.tif", self.tiers)
        self.assertEqual(resolved.present_tiers, ("primary", "extension"))
        self.assertEqual(resolved.bytes, 10)

    def test_duplicate_content_conflict_fails(self):
        self.put(self.primary, "tile.tif", b"primary")
        self.put(self.extension, "tile.tif", b"external")
        with self.assertRaisesRegex(ValueError, "duplicate cache content conflict"):
            resolve_tiered_file("tile.tif", self.tiers)

    def test_tamper_in_either_tier_fails_even_with_healthy_primary(self):
        self.put(self.primary, "tile.tif", b"same")
        self.put(self.extension, "tile.tif", b"same")
        (self.primary / "tile.tif").write_bytes(b"tampered")
        with self.assertRaisesRegex(ValueError, "primary/tile.tif"):
            resolve_tiered_file("tile.tif", self.tiers)
        self.put(self.primary, "tile.tif", b"same")
        (self.extension / "tile.tif").write_bytes(b"tampered")
        with self.assertRaisesRegex(ValueError, "extension/tile.tif"):
            resolve_tiered_file("tile.tif", self.tiers)

    def test_relocation_and_environment_override(self):
        self.put(self.extension, "tile.tif", b"mobile")
        relocated_root = Path(self.temp.name) / "relocated"
        self.extension.parent.rename(relocated_root)
        relocated = relocated_root / "worldcover_2021"
        with mock.patch.dict(os.environ, {"CHINACIV_WORLDCOVER_EXTENSION": str(relocated)}):
            self.assertEqual(worldcover_extension_dir(), relocated)
            resolved = resolve_tiered_file("tile.tif", [CacheTier("extension", worldcover_extension_dir())])
            self.assertEqual(resolved.path, relocated / "tile.tif")
        with mock.patch.dict(os.environ, {"CHINACIV_WORLDCOVER_EXTENSION": str(relocated_root / "wrong-name")}):
            with self.assertRaisesRegex(ValueError, "worldcover_2021"):
                worldcover_extension_dir()

    def test_external_download_manifest_and_offline_miss_use_small_fixture(self):
        primary_manifest = Path(fetch.CACHE / "worldcover_2021" / "manifest.json").read_bytes()
        body = b"small external fixture"
        url = "https://example.test/phase5s-fixture.tif"

        def fake_fetch(_url, tmp, _timeout, _headers, _expect_binary, extra):
            tmp.write_bytes(body)
            extra.update(final_url=url, content_type="binary/octet-stream")
            return sha(body), len(body)

        with mock.patch("pipeline.core.fetch._fetch_to", side_effect=fake_fetch):
            path = fetch.download("worldcover_2021", url, "phase5s-fixture.tif", expect_binary=True, cache_root=self.extension.parent)
        self.assertEqual(path, self.extension / "phase5s-fixture.tif")
        self.assertEqual(path.read_bytes(), body)
        entry = fetch.read_manifest("worldcover_2021", cache_root=self.extension.parent)["phase5s-fixture.tif"]
        self.assertEqual((entry["bytes"], entry["sha256"], entry["final_url"]), (len(body), sha(body), url))
        self.assertEqual(Path(fetch.CACHE / "worldcover_2021" / "manifest.json").read_bytes(), primary_manifest)
        self.assertFalse((Path(fetch.CACHE) / "worldcover_2021" / "phase5s-fixture.tif").exists())
        fetch.OFFLINE = True
        with self.assertRaises(fetch.OfflineError):
            fetch.download("worldcover_2021", url, "offline-miss.tif", cache_root=self.extension.parent)

    def test_unsafe_filenames_and_empty_tiers_fail(self):
        for name in ("../escape", "/absolute", "nested/tile.tif", ""):
            with self.subTest(name=name), self.assertRaises(ValueError):
                resolve_tiered_file(name, self.tiers)
        with self.assertRaises(ValueError):
            resolve_tiered_file("tile.tif", [])


if __name__ == "__main__":
    unittest.main()
