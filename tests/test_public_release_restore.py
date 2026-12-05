import hashlib
import json
from pathlib import Path
import stat
import tempfile
import unittest
import zipfile

from scripts import verify_public_release_restore as restore


ASSET_NAMES = (
    "chinaciv-final-showcase-1080p.mp4",
    "chinaciv-final-showcase.zh-CN.srt",
    "chinaciv-final-showcase.zh-CN.ass",
    "chinaciv-final-showcase-verification.json",
    "chinaciv-final-showcase-manifest.json",
    "chinaciv-final-showcase-source.zip",
)
SOURCE_NAME = "chinaciv-final-showcase-source.zip"
MANIFEST_NAME = "chinaciv-final-showcase-manifest.json"
VERIFICATION_NAME = "chinaciv-final-showcase-verification.json"
SOURCE_HEAD = "fc6a39de3373a0aa0b95e0336412b755198f5fae"
FINAL_RELEASE = "https://github.com/WilShi/chinaciv/releases/tag/chinaciv-final-showcase-v1"
USER_APPROVAL = {
    "approvedAt": "2026-12-05T06:55:00Z",
    "scope": "Exact V2.1 content and visual approval only; third-party rights and remote gates remain separate",
    "masterSha256": "c449f81c0d23630b0e6b0cb1eae7b348e6b777ea372048550d6a72580acfbd05",
    "previewSha256": "902e8dce829cc5584a2ebfbdd36d97be710211ca9f3f2cc3a9422884d8fd0d4d",
}
PENDING_OPERATION_IDS = (
    "datav-rights-clearance",
    "source-cache-rights-clearance",
    "final-head-reaudit",
    "remote-and-ci-verification",
    "post-upload-full-decode",
    "anonymous-verification",
)


def pending_operations():
    return [{"id": identifier, "status": "PENDING", "operation": "fixture"} for identifier in PENDING_OPERATION_IDS]


def sha256(payload):
    return hashlib.sha256(payload).hexdigest()


def descriptor(name, payload):
    return {"name": name, "bytes": len(payload), "sha256": sha256(payload)}


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def source_payloads():
    payloads = {
        "LICENSE": b"synthetic license\n",
        "NOTICE": b"synthetic notice\n",
        "full/LICENSE": b"synthetic upstream license\n",
        "full/package.json": json.dumps(
            {"name": "chinaciv-full", "devDependencies": {"playwright": "1.61.1"}}
        ).encode(),
        "full/package-lock.json": json.dumps(
            {
                "name": "chinaciv-full",
                "lockfileVersion": 3,
                "packages": {"": {"name": "chinaciv-full", "devDependencies": {"playwright": "1.61.1"}}},
            }
        ).encode(),
        "full/tests/promo_v2_visible_copy.mjs": b'import { RULES } from "./promo_visible_text_rules.mjs";\n',
        "full/tests/promo_v2_visible_copy.test.mjs": b'import { RULES } from "./promo_visible_text_rules.mjs";\n',
        "full/tests/promo_visible_text_rules.mjs": b"export const RULES = [];\n",
        "full/tests/render_final_showcase.mjs": b'import { RULES } from "./promo_visible_text_rules.mjs";\n',
        "full/tests/test_promo_v2_content.mjs": b'import { RULES } from "./promo_visible_text_rules.mjs";\n',
        "full/tests/verify_final_showcase.py": b'OUT = __import__("os").environ.get("CHINACIV_OUT", "out/promo-v2-final")\n',
        "full/web/dev/final-showcase/diagnostics.html": b'<iframe src="/"></iframe>\n',
        "full/web/dev/final-showcase/score.html": b'<script src="./score.js"></script>\n',
        "full/web/dev/final-showcase/score.js": b'fetch("./storyboard.json");\n',
        "full/web/dev/final-showcase/storyboard.json": b'{"id":"chinaciv-promo-v2-final","scenes":[]}\n',
    }
    assert len(payloads) == 15
    return payloads


def make_source_zip(path, payloads=None, modes=None, compression=zipfile.ZIP_DEFLATED):
    payloads = source_payloads() if payloads is None else payloads
    modes = modes or {}
    with zipfile.ZipFile(path, "w", compression=compression) as archive:
        for name in sorted(payloads):
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.compress_type = compression
            info.create_system = 3
            info.external_attr = modes.get(name, 0o100644) << 16
            archive.writestr(info, payloads[name])


def make_documentation(root):
    documents = {
        "README.md": (
            f"[target]({FINAL_RELEASE})\n"
            "chinaciv-final-showcase-1080p.mp4\n"
            "主流程待上传并验证；不声称视频已经公开上传或可下载。\n"
        ),
        "docs/OPEN_SOURCE.md": (
            f"{FINAL_RELEASE}\n"
            "chinaciv-final-showcase-1080p.mp4\n"
            "这些是不是本文完成的上传记录。\n"
        ),
        "docs/RELEASE_MEDIA.md": (
            "## Current public-release status\n"
            "No V2.1 push, Release creation, asset upload or repository-visibility change has occurred.\n"
            "Current remote repository visibility, Release availability and token scopes have not been freshly verified.\n"
            "## Historical migration evidence\n"
            "https://github.com/WilShi/chinaciv/releases/download/chinaciv-media-v1/chinaciv-preview.gif\n"
        ),
        "docs/GALLERY.md": "chinaciv-final-showcase-1080p.mp4；当前尚未创建 Release，未声称远程可下载。\n",
        "full/docs/PUBLIC_RELEASE_ASSETS.md": "local dry run; not a Release and not publication approval.\n",
        "full/docs/PUBLIC_RELEASE_DOCS.md": "No V2.1 push, Release creation, asset upload, or visibility change has occurred.\n",
        "full/docs/PUBLIC_RELEASE_LINKS.md": "remote Release availability remains unverified or pending.\n",
    }
    for relative, text in documents.items():
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")


def make_bundle(root, payloads=None):
    assets = root / "assets"
    assets.mkdir(parents=True)
    payloads = source_payloads() if payloads is None else payloads
    make_source_zip(assets / SOURCE_NAME, payloads)
    source_members = [
        {
            "path": name,
            "bytes": len(payloads[name]),
            "sha256": sha256(payloads[name]),
            "originalSha256": sha256(payloads[name]),
            "acceptedMediaSha256": None,
            "acceptedPortableSourceRevision": False,
            "portabilitySourceHead": None,
            "internalMediaDefaultRedacted": False,
        }
        for name in sorted(payloads)
    ]
    source_archive = {
        "name": SOURCE_NAME,
        "dryRun": True,
        "rebuildRequiredAtFinalHead": True,
        "deterministicTimestamp": "1980-01-01T00:00:00Z",
        "memberCount": len(source_members),
        "members": source_members,
    }
    master_payload = b"synthetic media bytes; never rendered by this test"
    master = {"bytes": len(master_payload), "sha256": sha256(master_payload), "durationSeconds": 1.0}
    (assets / ASSET_NAMES[0]).write_bytes(master_payload)
    (assets / ASSET_NAMES[1]).write_bytes(b"1\n00:00:00,000 --> 00:00:01,000\nfixture\n")
    (assets / ASSET_NAMES[2]).write_bytes(b"[Events]\nDialogue: fixture\n")
    pending = pending_operations()
    release = {
        "repository": "WilShi/chinaciv",
        "tag": "chinaciv-final-showcase-v1",
        "created": False,
        "uploadedAssets": [],
        "assetApiReadback": False,
        "postUploadFullDecode": False,
        "visibilityChanged": False,
    }
    verification = {
        "schemaVersion": 1,
        "scope": "minimal-public-summary-of-local-preflight",
        "status": "held-for-rights-clearance-and-final-head-reaudit",
        "userApproved": True,
        "userApproval": dict(USER_APPROVAL),
        "currentPreflight": {
            "masterIdentity": "PASS",
            "ffprobe": "PASS",
            "fullDecode": {
                "status": "PASS",
                "scope": "complete-local-master-audio-and-video-decode",
                "stderrBytes": 0,
            },
            "subtitles": {"status": "PASS"},
            "sourceArchiveCrcAndReadback": "PASS",
            "sourceArchiveMembers": len(source_members),
            "publicPathAndCredentialScan": "PASS",
        },
        "observedMaster": {"durationSeconds": 1.0},
        "limitations": ["Release Asset API readback remains pending."],
        "pendingOperations": pending,
    }
    write_json(assets / VERIFICATION_NAME, verification)
    descriptors = {
        name: descriptor(name, (assets / name).read_bytes())
        for name in (ASSET_NAMES[0], ASSET_NAMES[1], ASSET_NAMES[2], VERIFICATION_NAME, SOURCE_NAME)
    }
    public_manifest = {
        "schemaVersion": 1,
        "scope": "local-dry-run-not-a-release",
        "status": "held-for-rights-clearance-and-final-head-reaudit",
        "userApproved": True,
        "userApproval": dict(USER_APPROVAL),
        "sourceHead": SOURCE_HEAD,
        "master": master,
        "assets": list(descriptors.values()),
        "sourceArchive": source_archive,
        "release": release,
        "pendingOperations": pending,
    }
    write_json(assets / MANIFEST_NAME, public_manifest)
    descriptors[MANIFEST_NAME] = descriptor(MANIFEST_NAME, (assets / MANIFEST_NAME).read_bytes())
    plan = {
        "schemaVersion": 1,
        "scope": "local-dry-run-not-a-release",
        "status": "held-for-rights-clearance-and-final-head-reaudit",
        "userApproved": True,
        "userApproval": dict(USER_APPROVAL),
        "sourceHead": SOURCE_HEAD,
        "localInputs": {
            "repository": "/nonexistent/author/repository",
            "master": "/nonexistent/author/master.mp4",
        },
        "assets": list(descriptors.values()),
        "assetApiReadbackChecklist": [
            {
                "asset": name,
                "status": "PENDING",
                "expectedBytes": descriptors[name]["bytes"],
                "expectedSha256": descriptors[name]["sha256"],
            }
            for name in ASSET_NAMES
        ],
        "sourceArchive": source_archive,
        "release": release,
        "pendingOperations": pending,
    }
    write_json(root / "local-release-plan.json", plan)
    return root


def refresh_bundle_identity(root):
    assets = root / "assets"
    manifest_path = assets / MANIFEST_NAME
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for row in manifest["assets"]:
        row.update(descriptor(row["name"], (assets / row["name"]).read_bytes()))
    write_json(manifest_path, manifest)

    plan_path = root / "local-release-plan.json"
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    measured = {
        name: descriptor(name, (assets / name).read_bytes())
        for name in ASSET_NAMES
    }
    for row in plan["assets"]:
        row.update(measured[row["name"]])
    for row in plan["assetApiReadbackChecklist"]:
        row["expectedBytes"] = measured[row["asset"]]["bytes"]
        row["expectedSha256"] = measured[row["asset"]]["sha256"]
    write_json(plan_path, plan)


class RestoreIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.bundle = make_bundle(self.root / "bundle")
        self.docs = self.root / "documentation"
        make_documentation(self.docs)

    def tearDown(self):
        self.temporary.cleanup()

    def test_restores_all_assets_and_source_without_using_author_input_paths(self):
        output = self.root / "fresh" / "restored"
        report = restore.verify_public_release_restore(self.bundle, output, documentation_root=self.docs)
        self.assertEqual("PASS", report["status"])
        self.assertEqual(6, report["assets"]["count"])
        self.assertEqual(15, report["sourceArchive"]["memberCount"])
        self.assertEqual(SOURCE_HEAD, report["sourceHead"])
        self.assertFalse(report["release"]["remoteAvailabilityClaimed"])
        self.assertEqual(["master", "repository"], report["ignoredLocalInputKeys"])
        self.assertGreaterEqual(report["staticChecks"]["localLinkCount"], 6)
        for name in ASSET_NAMES:
            self.assertEqual((self.bundle / "assets" / name).read_bytes(), (output / "assets" / name).read_bytes())
        self.assertEqual(
            source_payloads()["full/web/dev/final-showcase/score.js"],
            (output / "source/full/web/dev/final-showcase/score.js").read_bytes(),
        )
        self.assertTrue((output / "restore-report.json").is_file())
        self.assertNotIn(str(self.root), (output / "restore-report.json").read_text(encoding="utf-8"))

    def test_refuses_nonempty_output_without_overwriting_it(self):
        output = self.root / "occupied"
        output.mkdir()
        marker = output / "keep.txt"
        marker.write_text("keep", encoding="utf-8")
        with self.assertRaisesRegex(restore.RestoreVerificationError, "nonempty"):
            restore.verify_public_release_restore(self.bundle, output)
        self.assertEqual("keep", marker.read_text(encoding="utf-8"))

    def test_rejects_asset_byte_or_sha_mismatch_before_publishing_output(self):
        (self.bundle / "assets" / ASSET_NAMES[0]).write_bytes(b"tampered")
        output = self.root / "restored"
        with self.assertRaisesRegex(restore.RestoreVerificationError, "asset size mismatch"):
            restore.verify_public_release_restore(self.bundle, output)
        self.assertFalse(output.exists())

    def test_rejects_public_manifest_disagreement_even_when_plan_hash_is_updated(self):
        manifest_path = self.bundle / "assets" / MANIFEST_NAME
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["assets"][0]["sha256"] = "0" * 64
        write_json(manifest_path, manifest)
        plan_path = self.bundle / "local-release-plan.json"
        plan = json.loads(plan_path.read_text(encoding="utf-8"))
        measured = descriptor(MANIFEST_NAME, manifest_path.read_bytes())
        for row in plan["assets"]:
            if row["name"] == MANIFEST_NAME:
                row.update(measured)
        for row in plan["assetApiReadbackChecklist"]:
            if row["asset"] == MANIFEST_NAME:
                row["expectedBytes"] = measured["bytes"]
                row["expectedSha256"] = measured["sha256"]
        write_json(plan_path, plan)
        with self.assertRaisesRegex(restore.RestoreVerificationError, "public manifest asset mismatch"):
            restore.verify_public_release_restore(self.bundle, self.root / "restored")

    def test_rejects_unapproved_source_member_even_with_consistent_manifests(self):
        payloads = source_payloads()
        payloads["full/tests/unapproved_source.py"] = b"PUBLIC = True\n"
        bundle = make_bundle(self.root / "unapproved-source", payloads)
        with self.assertRaisesRegex(restore.RestoreVerificationError, "source archive inventory"):
            restore.verify_public_release_restore(bundle, self.root / "unapproved-restored")

    def test_rejects_missing_required_rights_holds(self):
        paths = (
            self.bundle / "local-release-plan.json",
            self.bundle / "assets" / MANIFEST_NAME,
            self.bundle / "assets" / VERIFICATION_NAME,
        )
        for path in paths:
            value = json.loads(path.read_text(encoding="utf-8"))
            value["pendingOperations"] = [
                row for row in value["pendingOperations"]
                if row["id"] != "datav-rights-clearance"
            ]
            write_json(path, value)
        refresh_bundle_identity(self.bundle)
        with self.assertRaisesRegex(restore.RestoreVerificationError, "pending operations"):
            restore.verify_public_release_restore(self.bundle, self.root / "rights-restored")

    def test_rejects_wrong_user_approval_identity(self):
        manifest_path = self.bundle / "assets" / MANIFEST_NAME
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        manifest["userApproval"]["masterSha256"] = "0" * 64
        write_json(manifest_path, manifest)
        refresh_bundle_identity(self.bundle)
        with self.assertRaisesRegex(restore.RestoreVerificationError, "user approval"):
            restore.verify_public_release_restore(self.bundle, self.root / "approval-restored")

    def test_rejects_failed_local_full_decode_summary(self):
        verification_path = self.bundle / "assets" / VERIFICATION_NAME
        verification = json.loads(verification_path.read_text(encoding="utf-8"))
        verification["currentPreflight"]["fullDecode"]["status"] = "FAIL"
        write_json(verification_path, verification)
        refresh_bundle_identity(self.bundle)
        with self.assertRaisesRegex(restore.RestoreVerificationError, "full decode"):
            restore.verify_public_release_restore(self.bundle, self.root / "decode-restored")


class SourceArchiveSafetyTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)

    def tearDown(self):
        self.temporary.cleanup()

    def test_archive_member_names_must_be_safe_relative_posix_paths(self):
        for name in ("", "/absolute", "../escape", "folder/../escape", "folder\\escape", "C:/escape", "folder//file"):
            with self.subTest(name=name):
                with self.assertRaisesRegex(restore.RestoreVerificationError, "unsafe"):
                    restore.validate_archive_member(name)
        restore.validate_archive_member("full/tests/source.mjs")

    def test_rejects_symlink_archive_members(self):
        archive_path = self.root / "source.zip"
        make_source_zip(archive_path, {"link": b"target"}, {"link": stat.S_IFLNK | 0o777})
        records = [{"path": "link", "bytes": 6, "sha256": sha256(b"target")}]
        with self.assertRaisesRegex(restore.RestoreVerificationError, "regular file"):
            restore.restore_source_archive(archive_path, self.root / "out", records)
        self.assertFalse((self.root / "out" / "link").exists())

    def test_rejects_duplicate_archive_members(self):
        archive_path = self.root / "source.zip"
        with zipfile.ZipFile(archive_path, "w") as archive:
            archive.writestr("full/file.txt", b"first")
            with self.assertWarns(UserWarning):
                archive.writestr("full/file.txt", b"second")
        records = [{"path": "full/file.txt", "bytes": 5, "sha256": sha256(b"first")}]
        with self.assertRaisesRegex(restore.RestoreVerificationError, "duplicate source ZIP"):
            restore.restore_source_archive(archive_path, self.root / "out", records)
        self.assertFalse((self.root / "out").exists())

    def test_rejects_crc_corruption(self):
        archive_path = self.root / "source.zip"
        make_source_zip(
            archive_path,
            {"full/file.txt": b"original payload"},
            compression=zipfile.ZIP_STORED,
        )
        payload = archive_path.read_bytes()
        offset = payload.index(b"original payload")
        archive_path.write_bytes(payload[:offset] + b"X" + payload[offset + 1 :])
        records = [{"path": "full/file.txt", "bytes": 16, "sha256": sha256(b"original payload")}]
        with self.assertRaisesRegex(restore.RestoreVerificationError, "CRC"):
            restore.restore_source_archive(archive_path, self.root / "out", records)

    def test_rejects_member_sha_mismatch(self):
        archive_path = self.root / "source.zip"
        make_source_zip(archive_path, {"full/file.txt": b"actual"})
        records = [{"path": "full/file.txt", "bytes": 6, "sha256": sha256(b"expect")}]
        with self.assertRaisesRegex(restore.RestoreVerificationError, "member SHA-256 mismatch"):
            restore.restore_source_archive(archive_path, self.root / "out", records)
        self.assertFalse((self.root / "out" / "full/file.txt").exists())


class RestoredTreeStaticTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)

    def tearDown(self):
        self.temporary.cleanup()

    def test_missing_relative_module_or_html_target_is_rejected(self):
        source = self.root / "full/tests/source.mjs"
        source.parent.mkdir(parents=True)
        source.write_text('import "./missing.mjs";\n', encoding="utf-8")
        with self.assertRaisesRegex(restore.RestoreVerificationError, "missing restored target"):
            restore.verify_static_links(self.root)

    def test_application_root_route_is_not_an_author_filesystem_path(self):
        page = self.root / "full/web/page.html"
        page.parent.mkdir(parents=True)
        page.write_text('<iframe src="/"></iframe>\n', encoding="utf-8")
        report = restore.verify_static_links(self.root)
        self.assertEqual(["/"], report["applicationRoutes"])

    def test_protocol_relative_url_is_not_an_application_route(self):
        page = self.root / "full/web/page.html"
        page.parent.mkdir(parents=True)
        page.write_text('<script src="//cdn.example.invalid/source.js"></script>\n', encoding="utf-8")
        report = restore.verify_static_links(self.root)
        self.assertEqual([], report["applicationRoutes"])
        self.assertEqual(0, report["localLinkCount"])

    def test_author_absolute_paths_are_rejected_after_restore(self):
        source = self.root / "full/tests/source.py"
        source.parent.mkdir(parents=True)
        source.write_text('OUT = "/home/author/private/output"\n', encoding="utf-8")
        with self.assertRaisesRegex(restore.RestoreVerificationError, "author absolute path"):
            restore.verify_path_portability(self.root)

    def test_package_lock_identity_must_match_package_manifest(self):
        package = self.root / "full/package.json"
        lock = self.root / "full/package-lock.json"
        package.parent.mkdir(parents=True)
        write_json(package, {"name": "one", "devDependencies": {"x": "1"}})
        write_json(lock, {"name": "two", "packages": {"": {"name": "two"}}})
        with self.assertRaisesRegex(restore.RestoreVerificationError, "package-lock identity"):
            restore.verify_package_manifests(self.root)


class DocumentationLinkTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        make_documentation(self.root)

    def tearDown(self):
        self.temporary.cleanup()

    def test_expected_stable_urls_and_pending_language_pass_without_network(self):
        report = restore.verify_documentation_links(self.root)
        self.assertIn(FINAL_RELEASE, report["stableReleaseUrls"])
        self.assertFalse(report["networkUsed"])
        self.assertFalse(report["remoteAvailabilityClaimed"])

    def test_untagged_or_mutable_release_urls_are_rejected(self):
        readme = self.root / "README.md"
        readme.write_text(
            readme.read_text(encoding="utf-8")
            + "https://github.com/WilShi/chinaciv/releases/download/untagged-123/asset.mp4\n",
            encoding="utf-8",
        )
        with self.assertRaisesRegex(restore.RestoreVerificationError, "unstable Release URL"):
            restore.verify_documentation_links(self.root)

    def test_author_filesystem_paths_are_rejected_in_public_documents(self):
        gallery = self.root / "docs/GALLERY.md"
        gallery.write_text(
            gallery.read_text(encoding="utf-8") + "/home/author/private/screenshot.jpg\n",
            encoding="utf-8",
        )
        with self.assertRaisesRegex(restore.RestoreVerificationError, "author absolute path"):
            restore.verify_documentation_links(self.root)

    def test_final_release_download_must_use_a_whitelisted_asset_name(self):
        readme = self.root / "README.md"
        readme.write_text(
            readme.read_text(encoding="utf-8")
            + "https://github.com/WilShi/chinaciv/releases/download/chinaciv-final-showcase-v1/unapproved.mp4\n",
            encoding="utf-8",
        )
        with self.assertRaisesRegex(restore.RestoreVerificationError, "asset name"):
            restore.verify_documentation_links(self.root)

    def test_final_release_target_requires_explicit_pending_language(self):
        readme = self.root / "README.md"
        readme.write_text(
            readme.read_text(encoding="utf-8")
            .replace("主流程待上传并验证；", "")
            .replace("不声称视频已经公开上传或可下载。", "Release 已创建，匿名下载已验证。"),
            encoding="utf-8",
        )
        with self.assertRaisesRegex(restore.RestoreVerificationError, "pending"):
            restore.verify_documentation_links(self.root)


if __name__ == "__main__":
    unittest.main()
