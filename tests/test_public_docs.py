import re
import unittest
from pathlib import Path
from urllib.parse import unquote


ROOT = Path(__file__).resolve().parents[1]
PUBLIC_DOCS = (
    "README.md",
    "CONTRIBUTING.md",
    "CODE_OF_CONDUCT.md",
    "SECURITY.md",
    "docs/DEVELOPMENT.md",
    "docs/TESTING.md",
    "docs/DATA_GOVERNANCE.md",
    "docs/GALLERY.md",
    "docs/OPEN_SOURCE.md",
    "docs/RELEASE_MEDIA.md",
    "full/docs/PUBLIC_DOCS_REPORT.md",
    "full/docs/PUBLIC_RELEASE_DOCS.md",
    "full/docs/PUBLIC_RELEASE_ASSETS.md",
    "full/docs/PUBLIC_RELEASE_LINKS.md",
    "full/docs/PUBLIC_DATA_RIGHTS.md",
    "full/docs/PUBLIC_MEDIA_PORTABILITY.md",
    "full/docs/PROMO_V2_FINAL_REPORT.md",
    ".github/PULL_REQUEST_TEMPLATE.md",
)
ISSUE_TEMPLATES = (
    ".github/ISSUE_TEMPLATE/bug_report.yml",
    ".github/ISSUE_TEMPLATE/feature_request.yml",
    ".github/ISSUE_TEMPLATE/data_issue.yml",
)
FINAL_RELEASE = "https://github.com/WilShi/chinaciv/releases/tag/chinaciv-final-showcase-v1"
FINAL_ASSET = "chinaciv-final-showcase-1080p.mp4"
LINK_PATTERN = re.compile(r"!?\[[^\]]*\]\(([^)]+)\)")


def document(relative_path):
    return (ROOT / relative_path).read_text(encoding="utf-8")


class PublicReadmeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.readme = document("README.md")
        cls.contributing = document("CONTRIBUTING.md")
        cls.development = document("docs/DEVELOPMENT.md")
        cls.testing = document("docs/TESTING.md")
        cls.governance = document("docs/DATA_GOVERNANCE.md")
        cls.open_source = document("docs/OPEN_SOURCE.md")

    def test_first_screen_has_public_identity_badges_video_and_images(self):
        first_screen = self.readme[:5000]
        for text in (
            "# ChinaCiv · 中华方略图",
            "真实数据可视化与探索工具",
            "不是完整的回合制游戏",
            "actions/workflows/ci.yml/badge.svg",
            "img.shields.io/badge/code%20license-MIT-green.svg",
            "img.shields.io/github/issues/WilShi/chinaciv",
            "img.shields.io/github/issues-pr/WilShi/chinaciv",
            FINAL_RELEASE,
            FINAL_ASSET,
            "https://github.com/WilShi/chinaciv/releases/download/chinaciv-final-showcase-v1/chinaciv-final-showcase-1080p.mp4",
        ):
            with self.subTest(required=text):
                self.assertIn(text, first_screen)
        self.assertIn("docs/GALLERY.md", self.readme)

    def test_readme_covers_real_features_and_development_only_diagnostics(self):
        for text in (
            "全国几何与导航",
            "20 个透镜",
            "土地覆盖",
            "Resources",
            "Compare",
            "Citizens",
            "真实字段过滤",
            "散点图",
            "CSV",
            "Almanac",
            "Advisors",
            "分享与下载",
            "移动端与键盘",
        ):
            with self.subTest(feature=text):
                self.assertIn(text, self.readme)
        self.assertNotIn("Art Gallery", self.readme)
        self.assertNotIn("性能诊断", self.readme)
        self.assertIn("dev/art.html", self.development)
        self.assertIn("性能诊断", self.development)

    def test_public_clone_run_and_clean_input_semantics(self):
        self.assertIn("git clone https://github.com/WilShi/chinaciv.git", self.readme)
        self.assertIn("python3 -m pipeline serve --port 8765", self.readme)
        self.assertIn("http://127.0.0.1:8765", self.readme)
        self.assertIn("INPUT_MISSING", self.readme)
        self.assertIn("INPUT_MISSING", self.testing)
        self.assertIn("不是完整数据验收", self.readme)
        self.assertIn("不得创建零字节文件", self.testing)
        for phrase in ("仓库保持私有", "保持私有", "授权检出", "匿名访问或 clone 返回 404"):
            self.assertNotIn(phrase, self.readme)

    def test_restore_commands_and_large_source_boundaries(self):
        for command in (
            "python3 scripts/restore_media.py",
            "python3 scripts/restore_upstream_source.py",
        ):
            self.assertIn(command, self.readme)
            self.assertIn(command, self.development)
        self.assertIn("大型原始 WorldCover GeoTIFF", self.readme)
        self.assertIn("官方 NBS/普查来源 JPG", self.readme)
        self.assertIn("不随 Git 分发", self.readme)
        self.assertIn("原始 TIFF 不随 Git 分发", self.governance)

    def test_contribution_pr_and_review_contract(self):
        for text in (
            "Fork",
            "feature branch",
            "Focused 测试",
            "真实浏览器",
            "维护者审查通过且所需 CI 通过后才会合并",
            "不得伪造数据",
        ):
            self.assertIn(text, self.contributing)
        pr = document(".github/PULL_REQUEST_TEMPLATE.md")
        for text in (
            "实际运行的命令",
            "真实 Chromium",
            "来源名称",
            "参考年份",
            "SHA-256",
            "`null`",
            "确定性重建",
            "维护者审查通过且所需 CI 通过后才会合并",
        ):
            self.assertIn(text, pr)

    def test_license_data_and_map_boundaries(self):
        for corpus in (self.readme, self.governance):
            for text in ("MIT", "USACIV", "DataV", "不是获批标准地图", "公开生产部署"):
                with self.subTest(document=corpus is self.governance, required=text):
                    self.assertIn(text, corpus)
        self.assertIn("不自动再授权数据", self.readme)
        self.assertIn("公开源码与公开地图部署是两个决定", self.readme)
        self.assertIn("CC BY 4.0", self.governance)
        self.assertIn("null` 不是 `0", self.governance)

    def test_data_pr_requires_complete_provenance_and_rebuild(self):
        for text in (
            "来源",
            "参考年份",
            "单位",
            "许可",
            "SHA-256",
            "`null`",
            "确定性重建",
            "人工复核",
            "输出哈希",
        ):
            self.assertIn(text, self.governance)
        self.assertIn("数据 PR 必须提供来源、参考年份、单位、许可/使用条款、输入哈希、`null` 语义和确定性重建方法", self.readme)

    def test_final_release_is_published_and_verifiably_linked(self):
        """The showcase Release exists (created 2026-12-07). Docs must link the real tag and asset and
        must not carry the older 'not yet uploaded' claims, which would now be false. The rights and
        map-compliance boundaries are guarded separately and must stay."""
        for corpus in (self.readme, self.open_source):
            self.assertIn(FINAL_RELEASE, corpus)
            self.assertIn(FINAL_ASSET, corpus)
        self.assertIn("https://github.com/WilShi/chinaciv/releases/download/chinaciv-final-showcase-v1/chinaciv-final-showcase-1080p.mp4", self.readme)
        self.assertIn("匿名下载核验", self.readme)
        for phrase in ("主流程待上传并验证", "不声称视频已经公开上传或可下载", "本文不声称视频已经公开上传"):
            self.assertNotIn(phrase, self.readme)
        self.assertIn("该 Release 已于 2026-12-07 创建并发布", self.open_source)

    def test_showcase_images_are_real_subset(self):
        images = set(re.findall(r"docs/media/showcase/([a-z0-9-]+\.jpg)", self.readme))
        available = {
            path.name
            for path in (ROOT / "docs/media/showcase").glob("*.jpg")
        }
        self.assertEqual(len(available), 20)
        self.assertGreaterEqual(len(images), 4)
        self.assertLess(len(images), len(available))
        self.assertTrue(images <= available)
        self.assertFalse({"19-art-gallery.jpg", "20-performance-diagnostics.jpg"} & images)
        for name in images:
            self.assertTrue((ROOT / "docs/media/showcase" / name).is_file())

    def test_gallery_does_not_present_early_release_as_currently_private(self):
        gallery = document("docs/GALLERY.md")
        self.assertIn("早期预告片 Release", gallery)
        self.assertIn("已完成独立媒体验收", gallery)
        self.assertNotIn("指向私有 Release", gallery)
        self.assertNotIn("需要仓库授权。需要本地或离线验收", gallery)

    def test_history_is_indexed_not_rewritten(self):
        self.assertIn("历史验收索引", self.open_source)
        self.assertIn("历史快照", self.open_source)
        self.assertIn("PHASE5BA_5BC_INTEGRATION.md", self.open_source)
        self.assertIn("FINAL_SHOWCASE_VIDEO.md", self.open_source)
        self.assertIn("PROMO_V2_REPORT.md", self.open_source)
        self.assertIn("PROMO_V2_FINAL_REPORT.md", self.open_source)
        self.assertLess(len(self.readme), 30000)

    def test_current_promo_report_and_user_review_status(self):
        gallery = document("docs/GALLERY.md")
        final_report = document("full/docs/PROMO_V2_FINAL_REPORT.md")
        for text in (
            "PROMO_V2_FINAL_REPORT.md",
            "已发布，含烧录字幕",
            "Release `chinaciv-final-showcase-v1`",
            "releases/download/chinaciv-final-showcase-v1/chinaciv-final-showcase-1080p.mp4",
            "不替代第三方权利与地图合规边界",
        ):
            self.assertIn(text, self.readme)
        self.assertNotIn("V2.1 正在清理", self.readme)
        self.assertNotIn("内容返工中", self.readme)
        self.assertIn("本地验收与所有者确认均通过", gallery)
        self.assertIn(FINAL_RELEASE, gallery)
        self.assertIn("早期 V2", gallery)
        self.assertIn("不是发布候选", gallery)
        self.assertIn("已获得文博对当前 V2.1 版本的最终内容与视觉确认", final_report)
        self.assertIn("不替代第三方权利或其他发布门槛", final_report)
        self.assertIn("已创建公开 Release", final_report)
        self.assertIn("不替代第三方权利与地图合规边界", final_report)

    def test_testing_guide_separates_fast_mvp_and_full_offline_determinism(self):
        for text in (
            "tests.test_pipeline.DeterminismTests.test_two_complete_builds_are_byte_identical",
            "python3 -m unittest tests.test_pipeline.DeterminismTests.test_two_complete_builds_are_byte_identical -v",
            "它不运行 `full` 的 `python3 -m pipeline all --offline`",
            "full/tests/test_integration.py",
            "test_deterministic_build_and_raw_immutability",
            "requires_full_local_build",
            "不属于根快速套件",
            "不是根 discovery 的隐式步骤",
        ):
            with self.subTest(required=text):
                self.assertIn(text, self.testing)


class ReleaseMediaStatusTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.release_media = document("docs/RELEASE_MEDIA.md")
        cls.current_status = cls.release_media.split(
            "## Current public-release status", 1
        )[1].split("## Historical migration evidence", 1)[0]

    def test_release_media_is_checked_and_links_to_current_documents(self):
        self.assertIn("docs/RELEASE_MEDIA.md", PUBLIC_DOCS)
        self.assertIn("full/docs/PUBLIC_RELEASE_DOCS.md", PUBLIC_DOCS)
        for target in (
            "(GALLERY.md)",
            "(OPEN_SOURCE.md)",
            "(../full/docs/PROMO_V2_FINAL_REPORT.md)",
            "(../full/docs/PUBLIC_RELEASE_DOCS.md)",
        ):
            self.assertIn(target, self.current_status)

    def test_current_status_covers_v21_confirmation_release_and_rights_boundary(self):
        for text in (
            "re-rendered on 2026-12-07",
            "narration subtitles burned into the picture",
            "passed local technical and content review",
            "文博 approved this re-rendered version's content and visual presentation at 2026-12-07T10:58:00Z",
            "does not cover older media or clear third-party rights",
            "Release `chinaciv-final-showcase-v1` has been created and published",
            "downloaded again through the Release Asset API",
            "decoded fully (4,740 frames)",
            "anonymous downloads of all six assets returned HTTP 200",
            "third-party licences were not cleared",
            "does not authorize public map deployment",
        ):
            with self.subTest(required=text):
                self.assertIn(text, self.current_status)

    def test_current_status_keeps_rights_audit_public_goal_and_map_gates(self):
        for text in (
            "DataV and source-cache redistribution rights remain release gates",
            "full reaudit of the exact final HEAD",
            "public repository with a maintainer-audited external pull-request flow** is now an accomplished fact",
            "remains pending a second account",
            "DataV is not an approved standard map",
            "does not authorize public map deployment",
        ):
            with self.subTest(required=text):
                self.assertIn(text, self.current_status)

    def test_current_status_has_no_unqualified_private_policy(self):
        self.assertIn("Historical checkpoint status:", self.release_media)
        self.assertIn("private-at-the-time", self.release_media)
        for pattern in (
            r"(?i)\b(?:project|repository|releases?)\s+(?:is|are|remains?|stays?)\s+(?:intentionally\s+)?private\b",
            r"(?i)\b(?:keep|keeping|remain|remaining|stay|staying)\s+private\b",
            r"(?i)\bprivate\s+(?:by|as)\s+(?:default|policy)\b",
        ):
            self.assertNotRegex(self.current_status, pattern)
        historical = self.release_media.split("## Historical migration evidence", 1)[1]
        self.assertIn("At the historical readback", historical)
        self.assertIn("were private", historical)

    def test_historical_asset_identities_and_private_readbacks_are_preserved(self):
        for text in (
            "chinaciv-media-v1",
            "usaciv-source-52b3b2c3cf18",
            "817230118",
            "14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c",
            "c1510053358992536dc6380e604d5342823b04257bc82fb0907e30ce03d54db4",
            "52b3b2c3cf189b8ceff2376c48188db7ec88634d6a0f73ae254077ed50306314",
            "388bd29761e12e9c7287f2ff909a40e8e757f0c2",
            "private-at-the-time Release",
            "Release Asset API",
            "downloaded media matched the accepted byte counts and SHA-256 hashes",
            "all 189 files",
        ):
            with self.subTest(required=text):
                self.assertIn(text, self.release_media)


class PublicReleaseAssetGuideTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.open_source = document("docs/OPEN_SOURCE.md")
        cls.release_media = document("docs/RELEASE_MEDIA.md")
        cls.current_status = cls.release_media.split(
            "## Current public-release status", 1
        )[1].split("## Historical migration evidence", 1)[0]
        cls.asset_guide = document("full/docs/PUBLIC_RELEASE_ASSETS.md")

    def test_current_documents_link_the_local_six_asset_preflight(self):
        target = "(../full/docs/PUBLIC_RELEASE_ASSETS.md)"
        for corpus in (self.open_source, self.current_status):
            self.assertIn(target, corpus)
        self.assertIn("V2.1 六资产本地 dry-run/preflight 指南", self.open_source)
        self.assertIn(
            "本地检查通过不代表已创建 Release、已批准上传或获得公开发布许可",
            self.open_source,
        )
        self.assertIn("V2.1 six-asset preflight guide", self.current_status)
        self.assertIn(
            "neither a created Release nor approval to upload or publish",
            self.current_status,
        )

    def test_asset_guide_and_link_report_are_in_public_document_checks(self):
        for relative in (
            "docs/OPEN_SOURCE.md",
            "docs/RELEASE_MEDIA.md",
            "full/docs/PUBLIC_RELEASE_ASSETS.md",
            "full/docs/PUBLIC_RELEASE_LINKS.md",
        ):
            with self.subTest(document=relative):
                self.assertIn(relative, PUBLIC_DOCS)

    def test_rights_and_portability_reports_are_linked_without_clearance_claims(self):
        rights_target = "(../full/docs/PUBLIC_DATA_RIGHTS.md)"
        portability_target = "(../full/docs/PUBLIC_MEDIA_PORTABILITY.md)"
        readme = document("README.md")
        self.assertIn("(full/docs/PUBLIC_DATA_RIGHTS.md)", readme)
        self.assertIn("当前整体仍为 **BLOCK**", readme)
        self.assertIn(rights_target, self.open_source)
        self.assertIn(portability_target, self.open_source)
        self.assertIn("(PUBLIC_DATA_RIGHTS.md)", self.asset_guide)
        self.assertIn("(PUBLIC_MEDIA_PORTABILITY.md)", self.asset_guide)
        self.assertIn("its overall **BLOCK** is not legal clearance", self.asset_guide)
        for relative in (
            "full/docs/PUBLIC_DATA_RIGHTS.md",
            "full/docs/PUBLIC_MEDIA_PORTABILITY.md",
        ):
            self.assertIn(relative, PUBLIC_DOCS)

    def test_local_preflight_does_not_clear_approval_or_publication_gates(self):
        for text in (
            "**local dry run**",
            "not a Release and not publication approval",
            "`userApproved=true`",
            "That approval does not cover old media or third-party rights",
            "No network, push, Release, repository-visibility or deployment operation is implemented or performed.",
            "The following remain **PENDING**, not PASS:",
            "No successful local step clears these holds or authorizes an external mutation.",
        ):
            with self.subTest(required=text):
                self.assertIn(text, self.asset_guide)


class PublicCommunityFileTests(unittest.TestCase):
    def test_issue_forms_have_identity_fields_and_required_inputs(self):
        for path in ISSUE_TEMPLATES:
            with self.subTest(template=path):
                text = document(path)
                for key in ("name:", "description:", "title:", "labels:", "body:"):
                    self.assertIn(key, text)
                self.assertNotIn("\t", text)
                self.assertIn("validations:", text)
                self.assertIn("required: true", text)
                self.assertGreaterEqual(text.count("id:"), 5)
        self.assertIn("复现步骤", document(ISSUE_TEMPLATES[0]))
        self.assertIn("验收方式", document(ISSUE_TEMPLATES[1]))
        data_form = document(ISSUE_TEMPLATES[2])
        for text in ("原始来源", "参考年份", "原始单位", "许可", "SHA-256", "null", "确定性重建"):
            self.assertIn(text, data_form)

    def test_issue_config_disables_blank_and_points_to_private_security(self):
        config = document(".github/ISSUE_TEMPLATE/config.yml")
        self.assertIn("blank_issues_enabled: false", config)
        self.assertIn("contact_links:", config)
        self.assertIn("/security/advisories/new", config)
        self.assertIn("CONTRIBUTING.md", config)

    def test_security_and_conduct_do_not_invent_email(self):
        security = document("SECURITY.md")
        conduct = document("CODE_OF_CONDUCT.md")
        self.assertIn("https://github.com/WilShi/chinaciv/security/advisories/new", security)
        self.assertIn("不要在公开 Issue", security)
        self.assertIn("没有编造的安全邮箱", security)
        self.assertIn("没有虚构的专用执法邮箱", conduct)
        self.assertNotRegex(security, r"[\w.+-]+@[\w-]+\.[\w.-]+")
        self.assertNotRegex(conduct, r"[\w.+-]+@[\w-]+\.[\w.-]+")

    def test_all_local_markdown_links_and_images_exist(self):
        failures = []
        checked = 0
        for relative in PUBLIC_DOCS:
            source = ROOT / relative
            text = source.read_text(encoding="utf-8")
            for match in LINK_PATTERN.finditer(text):
                target = match.group(1).strip()
                if target.startswith("<") and target.endswith(">"):
                    target = target[1:-1]
                target = target.split(maxsplit=1)[0]
                if not target or target.startswith(("#", "http://", "https://", "mailto:")):
                    continue
                target = unquote(target.split("#", 1)[0].split("?", 1)[0])
                if not target:
                    continue
                checked += 1
                candidate = (source.parent / target).resolve()
                try:
                    candidate.relative_to(ROOT)
                except ValueError:
                    failures.append(f"{relative}: link escapes repository: {target}")
                    continue
                if not candidate.exists():
                    failures.append(f"{relative}: missing target: {target}")
        self.assertGreater(checked, 100)
        self.assertEqual([], failures)

    def test_public_docs_have_no_internal_paths_or_common_secrets(self):
        forbidden = (
            "/home/node",
            ".openclaw",
            "workspace/projects",
            "chinaciv-public-docs",
            "parallel/public-docs",
            "-----BEGIN OPENSSH PRIVATE KEY-----",
            "-----BEGIN RSA PRIVATE KEY-----",
        )
        secret_patterns = (
            r"ghp_[A-Za-z0-9]{20,}",
            r"github_pat_[A-Za-z0-9_]{20,}",
            r"AKIA[0-9A-Z]{16}",
            r"(?i)(?:token|password|secret)\s*=\s*['\"][^'\"]+['\"]",
        )
        for relative in PUBLIC_DOCS:
            text = document(relative)
            with self.subTest(document=relative):
                for value in forbidden:
                    self.assertNotIn(value, text)
                for pattern in secret_patterns:
                    self.assertNotRegex(text, pattern)


if __name__ == "__main__":
    unittest.main()
