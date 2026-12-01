"""Offline checks for the frozen USACIV source Release and restoration contract."""
from __future__ import annotations

import json
from pathlib import Path
import sys
import unittest

REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = REPOSITORY_ROOT / "scripts"
sys.path.insert(0, str(SCRIPTS))
import restore_media  # noqa: E402
import restore_upstream_source as restore_source  # noqa: E402
from _support import requires_files  # noqa: E402


class UpstreamSourceReleaseTest(unittest.TestCase):
    def test_hash_versioned_release_identity_and_provenance(self):
        asset = restore_source.SOURCE_ASSET
        self.assertEqual(asset.release_tag, "usaciv-source-52b3b2c3cf18")
        self.assertEqual(asset.asset_id, 817230118)
        self.assertEqual(asset.bytes, 8_008_568)
        self.assertEqual(asset.sha256, "52b3b2c3cf189b8ceff2376c48188db7ec88634d6a0f73ae254077ed50306314")
        metadata = json.loads((REPOSITORY_ROOT / "docs" / "usaciv-source-release.json").read_text(encoding="utf-8"))
        self.assertEqual(metadata["release"], asset.release_tag)
        self.assertEqual(metadata["assetId"], asset.asset_id)
        self.assertEqual(metadata["assetApiUrl"], asset.api_url)
        self.assertEqual(metadata["browserDownloadUrl"], asset.url)
        self.assertEqual(metadata["restoreScript"], "scripts/restore_upstream_source.py")
        self.assertIsNone(metadata["upstreamGitCommit"])
        self.assertIsNone(metadata["retrievedAt"])
        self.assertEqual(metadata["frozenTreeFileCount"], 189)
        self.assertTrue(metadata["exactFrozenTreeMatch"])
        self.assertIn("not a guessed commit", metadata["commitNote"])

    def test_private_download_uses_asset_api_not_web_download_url(self):
        request = restore_media._request(restore_source.SOURCE_ASSET, "fixture-token")
        self.assertEqual(request.full_url, "https://api.github.com/repos/WilShi/chinaciv/releases/assets/817230118")
        self.assertNotEqual(request.full_url, restore_source.SOURCE_ASSET.url)
        self.assertEqual(request.get_header("Accept"), "application/octet-stream")

    @requires_files(restore_source.SOURCE_PATH, restore_source.REFERENCE_TREE / "usaciv" / "LICENSE", reason="requires the retained or restored frozen source archive")
    def test_retained_or_restored_archive_matches_all_189_reference_files(self):
        evidence = restore_source.verify_frozen_archive()
        self.assertEqual(evidence["fileCount"], 189)
        self.assertEqual(evidence["zipCrcErrors"], 0)
        self.assertTrue(evidence["exactFrozenTreeMatch"])
        self.assertEqual(evidence["upstreamCodeLicenseSha256"], restore_source.UPSTREAM_LICENSE_SHA256)


if __name__ == "__main__":
    unittest.main()
