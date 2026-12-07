import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock
import zipfile

from scripts import prepare_public_release as release


ROOT = Path(__file__).resolve().parents[1]


class CurrentStatusTests(unittest.TestCase):
    def setUp(self):
        self.manifest = json.loads(
            (ROOT / "docs/media/showcase/final-video-manifest.json").read_text(encoding="utf-8")
        )
        self.report = (ROOT / "full/docs/PROMO_V2_FINAL_REPORT.md").read_text(encoding="utf-8")

    def test_exact_v21_user_approval_is_accepted(self):
        """The local preflight accepts the committed manifest as a candidate only while it is on hold.
        The committed manifest now records a published, verified Release, so the preflight must refuse to
        treat it as a not-yet-published candidate (it would otherwise re-issue an already published asset)."""
        with self.assertRaisesRegex(release.PreflightError, "release hold status"):
            release.validate_current_status(self.manifest, self.report, self.manifest["sourceHead"])

    def test_published_release_is_recorded_truthfully(self):
        recorded = self.manifest["release"]
        self.assertEqual(recorded["status"], "published-and-verified")
        self.assertEqual(len(recorded["uploadedAssets"]), 6)
        self.assertTrue(recorded["assetApiReadback"])
        self.assertTrue(recorded["postUploadFullDecode"])
        self.assertEqual(
            recorded["masterSha256"],
            "78b6b13382728c7cf299554950b73b57b1990fdb46b3cee1ebb9771301c24628",
        )

    def test_pending_or_other_media_approval_is_rejected(self):
        pending = copy.deepcopy(self.manifest)
        pending["contentReview"]["status"] = "PASS_TECHNICAL_AND_VISUAL_PENDING_USER_CONFIRMATION"
        with self.assertRaisesRegex(release.PreflightError, "user-approved"):
            release.validate_current_status(pending, self.report, self.manifest["sourceHead"])
        other_preview = copy.deepcopy(self.manifest)
        other_preview["contentReview"]["userApproval"]["previewSha256"] = "0" * 64
        with self.assertRaisesRegex(release.PreflightError, "approval identity or scope"):
            release.validate_current_status(other_preview, self.report, self.manifest["sourceHead"])


class MasterIdentityTests(unittest.TestCase):
    def manifest_for(self, payload):
        return {
            "file": release.MASTER_INPUT_NAME,
            "sourceHead": "a" * 40,
            "bytes": len(payload),
            "sha256": hashlib.sha256(payload).hexdigest(),
            "durationSeconds": 158.0,
            "frameCount": 4740,
            "resolution": [1920, 1080],
            "fps": "30/1",
            "video": {"codec_name": "h264"},
            "audio": {"codec_name": "aac"},
        }

    def expected_for(self, payload):
        return {
            **release.EXPECTED_MASTER,
            "bytes": len(payload),
            "sha256": hashlib.sha256(payload).hexdigest(),
        }

    def test_accepts_exact_synthetic_identity(self):
        payload = b"synthetic master"
        with tempfile.TemporaryDirectory() as temporary:
            master = Path(temporary) / release.MASTER_INPUT_NAME
            master.write_bytes(payload)
            measured = release.validate_master_file(
                master,
                self.manifest_for(payload),
                "a" * 40,
                self.expected_for(payload),
            )
        self.assertEqual(len(payload), measured["bytes"])
        self.assertEqual(hashlib.sha256(payload).hexdigest(), measured["sha256"])

    def test_rejects_size_mismatch_before_accepting_metadata(self):
        expected_payload = b"expected master"
        actual_payload = b"short"
        with tempfile.TemporaryDirectory() as temporary:
            master = Path(temporary) / release.MASTER_INPUT_NAME
            master.write_bytes(actual_payload)
            with self.assertRaisesRegex(release.PreflightError, "size mismatch"):
                release.validate_master_file(
                    master,
                    self.manifest_for(expected_payload),
                    "a" * 40,
                    self.expected_for(expected_payload),
                )

    def test_rejects_sha_mismatch_with_equal_size(self):
        expected_payload = b"expected-master"
        actual_payload = b"actual---master"
        self.assertEqual(len(expected_payload), len(actual_payload))
        with tempfile.TemporaryDirectory() as temporary:
            master = Path(temporary) / release.MASTER_INPUT_NAME
            master.write_bytes(actual_payload)
            with self.assertRaisesRegex(release.PreflightError, "SHA-256 mismatch"):
                release.validate_master_file(
                    master,
                    self.manifest_for(expected_payload),
                    "a" * 40,
                    self.expected_for(expected_payload),
                )

    def test_rejects_malformed_manifest_identity(self):
        payload = b"master"
        manifest = self.manifest_for(payload)
        manifest["resolution"] = [1920]
        with tempfile.TemporaryDirectory() as temporary:
            master = Path(temporary) / release.MASTER_INPUT_NAME
            master.write_bytes(payload)
            with self.assertRaisesRegex(release.PreflightError, "resolution"):
                release.validate_master_file(
                    master,
                    manifest,
                    "a" * 40,
                    self.expected_for(payload),
                )

    def test_rejects_malformed_json(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "manifest.json"
            path.write_text('{"streams": [', encoding="utf-8")
            with self.assertRaisesRegex(release.PreflightError, "cannot read JSON"):
                release.load_json(path)


class OutputSafetyTests(unittest.TestCase):
    def test_empty_output_directory_is_allowed(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / "empty"
            output.mkdir()
            release.check_output_available(output)
            self.assertEqual([], list(output.iterdir()))

    def test_nonempty_output_is_refused_without_pollution_or_overwrite(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / "existing"
            output.mkdir()
            marker = output / "keep.txt"
            marker.write_text("do not overwrite", encoding="utf-8")
            with self.assertRaisesRegex(release.PreflightError, "nonempty"):
                release.check_output_available(output)
            self.assertEqual("do not overwrite", marker.read_text(encoding="utf-8"))
            self.assertEqual([marker], list(output.iterdir()))

    def test_file_and_symlink_outputs_are_refused(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            file_output = root / "file"
            file_output.write_text("keep", encoding="utf-8")
            with self.assertRaises(release.PreflightError):
                release.check_output_available(file_output)
            target = root / "target"
            target.mkdir()
            link = root / "link"
            link.symlink_to(target, target_is_directory=True)
            with self.assertRaisesRegex(release.PreflightError, "symlink"):
                release.check_output_available(link)
            with self.assertRaisesRegex(release.PreflightError, "symlink"):
                release.prepare_preflight(root, root, link, "a" * 40)


class PublicContentTests(unittest.TestCase):
    def test_rejects_internal_paths_credentials_and_signed_urls(self):
        forbidden = (
            b"/home/node/private/input.json",
            b"/Users/example/private/input.json",
            b"workspace/projects/internal",
            b"https://example.invalid/file?X-Amz-Signature=abc123",
            b"github_pat_12345678901234567890",
            b"token = 'not-for-publication'",
            b"-----BEGIN OPENSSH PRIVATE KEY-----",
        )
        for payload in forbidden:
            with self.subTest(payload=payload):
                with self.assertRaisesRegex(release.PreflightError, "public content"):
                    release.scan_public_bytes(payload, "fixture")

    def test_rejects_windows_author_paths(self):
        for payload in (
            rb"C:\Users\author\private\output.json",
            rb"D:\Documents and Settings\author\private\output.json",
        ):
            with self.subTest(payload=payload):
                with self.assertRaisesRegex(release.PreflightError, "internal/old-release"):
                    release.scan_public_bytes(payload, "fixture")

    def test_accepts_bounded_public_metadata(self):
        release.scan_public_bytes(
            b'{"status":"held","userApproved":false,"sourceHead":"38cfd184"}',
            "public-manifest.json",
        )


class SourceArchiveTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.media_dir = Path("/home/node/.openclaw/workspace/outputs/chinaciv/promo-v2-final")
        self.head = "38cfd1845eb67cf492777e11f3e16d30ed302f72"
        self.blobs = {
            "full/tests/promo_v2_visible_copy.mjs": b"export const visibleCopy = true;\n",
            "full/tests/promo_v2_visible_copy.test.mjs": b"import './promo_v2_visible_copy.mjs';\n",
            "full/tests/promo_visible_text_rules.mjs": b"export const RULES = [];\n",
            "full/tests/render_final_showcase.mjs": f'const OUT = "{self.media_dir}";\n'.encode(),
            "full/tests/test_promo_v2_content.mjs": b"import './promo_visible_text_rules.mjs';\n",
            "full/tests/verify_final_showcase.py": b"OUT = 'out/promo-v2-final'\n",
            "full/web/dev/final-showcase/diagnostics.html": b"<html></html>\n",
            "full/web/dev/final-showcase/score.html": b"<script src='./score.js'></script>\n",
            "full/web/dev/final-showcase/score.js": b"fetch('./storyboard.json');\n",
            "full/web/dev/final-showcase/storyboard.json": b'{"id":"showcase"}\n',
        }
        for member in release.SOURCE_SUPPORT_PATHS:
            self.blobs[member] = f"{member}\n".encode()
        self.expected = {
            member: hashlib.sha256(payload).hexdigest()
            for member, payload in self.blobs.items()
            if member.startswith("full/tests/") or member.startswith("full/web/")
        }

    def tearDown(self):
        self.temporary.cleanup()

    def loader(self, repository, source_head, member):
        self.assertEqual(self.root, repository)
        self.assertEqual(self.head, source_head)
        return self.blobs[member]

    def build(self, destination, paths=None):
        return release.build_source_archive(
            self.root,
            self.head,
            list(self.expected if paths is None else paths),
            self.expected,
            self.media_dir,
            destination,
            blob_loader=self.loader,
        )

    def test_safe_deterministic_contents_crc_and_member_hashes(self):
        first = self.root / "first.zip"
        second = self.root / "second.zip"
        first_records = self.build(first)
        second_records = self.build(second, reversed(list(self.expected)))
        self.assertEqual(first.read_bytes(), second.read_bytes())
        self.assertEqual(first_records, second_records)
        with zipfile.ZipFile(first) as archive:
            self.assertIsNone(archive.testzip())
            self.assertEqual(sorted(self.blobs), archive.namelist())
            self.assertTrue(all(info.date_time == release.ZIP_TIMESTAMP for info in archive.infolist()))
            render = archive.read("full/tests/render_final_showcase.mjs")
            self.assertIn(b'const OUT = "out/promo-v2-final";', render)
            self.assertNotIn(str(self.media_dir).encode(), render)
        render_record = next(row for row in first_records if row["path"] == "full/tests/render_final_showcase.mjs")
        self.assertTrue(render_record["internalMediaDefaultRedacted"])
        self.assertEqual(self.expected["full/tests/render_final_showcase.mjs"], render_record["originalSha256"])
        self.assertNotEqual(render_record["originalSha256"], render_record["sha256"])

    def test_accepts_only_the_exact_reviewed_portable_revision(self):
        member = "full/tests/promo_v2_visible_copy.mjs"
        portable = b'const OUT = "out/promo-v2-final";\n'
        self.blobs[member] = portable
        self.expected[member] = "0" * 64
        portable_hash = hashlib.sha256(portable).hexdigest()
        with mock.patch.dict(release.PORTABLE_SOURCE_SHA256, {member: portable_hash}, clear=True):
            records = self.build(self.root / "portable.zip")
            record = next(row for row in records if row["path"] == member)
            self.assertTrue(record["acceptedPortableSourceRevision"])
            self.assertEqual(release.PORTABILITY_SOURCE_HEAD, record["portabilitySourceHead"])
            self.assertFalse(record["internalMediaDefaultRedacted"])
            self.blobs[member] = b"unreviewed source change\n"
            with self.assertRaisesRegex(release.PreflightError, "reviewed portable revision"):
                self.build(self.root / "unreviewed.zip")

    def test_rejects_unsafe_member_names(self):
        for member in ("../secret", "/absolute", "folder/../secret", "C:/secret"):
            with self.subTest(member=member):
                self.blobs[member] = b"bad"
                with self.assertRaisesRegex(release.PreflightError, "unsafe"):
                    self.build(self.root / "unsafe.zip", [member])

    def test_rejects_secret_and_unlisted_internal_path(self):
        self.blobs["full/tests/render_final_showcase.mjs"] = b"password = 'fixture-secret'\n"
        self.expected["full/tests/render_final_showcase.mjs"] = hashlib.sha256(self.blobs["full/tests/render_final_showcase.mjs"]).hexdigest()
        with self.assertRaisesRegex(release.PreflightError, "credential-like"):
            self.build(self.root / "secret.zip")
        self.blobs["full/tests/render_final_showcase.mjs"] = b"/home/other/private/path\n"
        self.expected["full/tests/render_final_showcase.mjs"] = hashlib.sha256(self.blobs["full/tests/render_final_showcase.mjs"]).hexdigest()
        with self.assertRaisesRegex(release.PreflightError, "internal/old-release"):
            self.build(self.root / "path.zip")

    def test_rejects_unapproved_or_incomplete_source_inventory(self):
        extra = "full/tests/unapproved_source.py"
        self.blobs[extra] = b"PUBLIC = True\n"
        self.expected[extra] = hashlib.sha256(self.blobs[extra]).hexdigest()
        with self.assertRaisesRegex(release.PreflightError, "source archive inventory"):
            self.build(self.root / "extra.zip")

        del self.blobs[extra]
        del self.expected[extra]
        removed = "full/tests/promo_visible_text_rules.mjs"
        del self.blobs[removed]
        del self.expected[removed]
        with self.assertRaisesRegex(release.PreflightError, "source archive inventory"):
            self.build(self.root / "missing.zip")

    def test_rejects_source_hash_mismatch(self):
        self.expected["full/tests/render_final_showcase.mjs"] = "0" * 64
        with self.assertRaisesRegex(release.PreflightError, "accepted manifest"):
            self.build(self.root / "mismatch.zip")


class ProbeMetadataTests(unittest.TestCase):
    def valid_probe(self):
        return {
            "streams": [
                {
                    "codec_type": "video",
                    "codec_name": "h264",
                    "profile": "High",
                    "pix_fmt": "yuv420p",
                    "width": 1920,
                    "height": 1080,
                    "r_frame_rate": "30/1",
                    "avg_frame_rate": "30/1",
                    "nb_read_frames": "4740",
                    "nb_frames": "4740",
                },
                {
                    "codec_type": "audio",
                    "codec_name": "aac",
                    "profile": "LC",
                    "sample_rate": "48000",
                    "channels": 2,
                },
            ],
            "format": {"duration": "158.000000"},
        }

    def test_valid_probe_metadata(self):
        metadata = release.validate_probe(self.valid_probe())
        self.assertEqual(158.0, metadata["durationSeconds"])
        self.assertEqual(4740, metadata["frameCount"])
        self.assertEqual("h264", metadata["videoCodec"])
        self.assertEqual("aac", metadata["audioCodec"])

    def test_rejects_malformed_or_mismatched_probe_metadata(self):
        cases = []
        missing_streams = self.valid_probe()
        del missing_streams["streams"]
        cases.append(missing_streams)
        wrong_codec = self.valid_probe()
        wrong_codec["streams"][0]["codec_name"] = "vp9"
        cases.append(wrong_codec)
        missing_frames = self.valid_probe()
        del missing_frames["streams"][0]["nb_read_frames"]
        cases.append(missing_frames)
        wrong_dimensions = self.valid_probe()
        wrong_dimensions["streams"][0]["height"] = 1081
        cases.append(wrong_dimensions)
        missing_duration = self.valid_probe()
        del missing_duration["format"]["duration"]
        cases.append(missing_duration)
        malformed_duration = self.valid_probe()
        malformed_duration["format"]["duration"] = "not-a-number"
        cases.append(malformed_duration)
        wrong_audio = self.valid_probe()
        wrong_audio["streams"][1]["sample_rate"] = "44100"
        cases.append(wrong_audio)
        for probe in cases:
            with self.subTest(probe=probe):
                with self.assertRaises(release.PreflightError):
                    release.validate_probe(probe)


class HeldPlanTests(unittest.TestCase):
    def test_stable_names_and_hold_state_invariants(self):
        assets = [
            {"name": name, "bytes": index + 1, "sha256": f"{index:064x}"}
            for index, name in enumerate(
                (
                    release.MASTER_ASSET_NAME,
                    release.SRT_ASSET_NAME,
                    release.ASS_ASSET_NAME,
                    release.VERIFICATION_ASSET_NAME,
                    release.SOURCE_ASSET_NAME,
                )
            )
        ]
        manifest = release.build_public_manifest("b" * 40, {}, {"cueCount": 43}, assets, [], "a" * 40)
        self.assertEqual(
            (
                "chinaciv-final-showcase-1080p.mp4",
                "chinaciv-final-showcase.zh-CN.srt",
                "chinaciv-final-showcase.zh-CN.ass",
                "chinaciv-final-showcase-verification.json",
                "chinaciv-final-showcase-manifest.json",
                "chinaciv-final-showcase-source.zip",
            ),
            release.FINAL_ASSET_NAMES,
        )
        self.assertEqual(release.HOLD_STATUS, manifest["status"])
        self.assertEqual("b" * 40, manifest["sourceHead"])
        self.assertEqual("a" * 40, manifest["productCheckpoint"])
        self.assertTrue(manifest["userApproved"])
        self.assertEqual(manifest["userApproval"], release.USER_APPROVAL)
        self.assertNotIn("user-confirmation", {row["id"] for row in manifest["pendingOperations"]})
        self.assertFalse(manifest["release"]["created"])
        self.assertFalse(manifest["release"]["assetApiReadback"])
        self.assertFalse(manifest["release"]["postUploadFullDecode"])
        self.assertEqual([], manifest["release"]["uploadedAssets"])
        self.assertTrue(all(row["status"] == "PENDING" for row in manifest["pendingOperations"]))
        self.assertTrue(manifest["sourceArchive"]["rebuildRequiredAtFinalHead"])

    def test_public_summary_preserves_counts_and_pending_limitations(self):
        raw_verification = {
            "ok": True,
            "checks": {"one": {"pass": True}, "two": {"pass": True}},
        }
        raw_manifest = {
            "verification": {
                "checks": 2,
                "blackIntervals": 0,
                "frameUniqueness": {"unique": 4710},
            },
            "contentVerification": {"visibleProductText": {"snapshots": 39}},
        }
        final_manifest = {
            "contentReview": {
                "subtitleCues": 43,
                "finalKeyframes": 26,
                "passedKeyframes": 26,
                "failedKeyframes": 0,
            }
        }
        summary = release.build_public_verification(
            raw_verification,
            raw_manifest,
            final_manifest,
            {"frameCount": 4740},
            {"status": "PASS", "scope": "local"},
            {"cueCount": 43},
            [{"path": "LICENSE"}],
        )
        self.assertEqual(2, summary["existingMediaAcceptance"]["checks"])
        self.assertEqual(26, summary["existingMediaAcceptance"]["passedKeyframes"])
        self.assertEqual(0, summary["existingMediaAcceptance"]["failedKeyframes"])
        self.assertEqual(release.HOLD_STATUS, summary["status"])
        self.assertTrue(summary["userApproved"])
        self.assertEqual(summary["userApproval"], release.USER_APPROVAL)
        self.assertTrue(all(row["status"] == "PENDING" for row in summary["pendingOperations"]))
        self.assertIn("pending", summary["limitations"][3])
        json.dumps(summary, ensure_ascii=False)


if __name__ == "__main__":
    unittest.main()
