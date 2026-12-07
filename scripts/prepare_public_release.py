#!/usr/bin/env python3
"""Build a local-only, held ChinaCiv V2.1 Release asset preflight."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import tempfile
import zipfile


HOLD_STATUS = "held-for-rights-clearance-and-final-head-reaudit"
MASTER_INPUT_NAME = "chinaciv-promo-v2-final-1080p.mp4"
MASTER_ASSET_NAME = "chinaciv-final-showcase-1080p.mp4"
SRT_ASSET_NAME = "chinaciv-final-showcase.zh-CN.srt"
ASS_ASSET_NAME = "chinaciv-final-showcase.zh-CN.ass"
VERIFICATION_ASSET_NAME = "chinaciv-final-showcase-verification.json"
MANIFEST_ASSET_NAME = "chinaciv-final-showcase-manifest.json"
SOURCE_ASSET_NAME = "chinaciv-final-showcase-source.zip"
FINAL_ASSET_NAMES = (
    MASTER_ASSET_NAME,
    SRT_ASSET_NAME,
    ASS_ASSET_NAME,
    VERIFICATION_ASSET_NAME,
    MANIFEST_ASSET_NAME,
    SOURCE_ASSET_NAME,
)
EXPECTED_MASTER = {
    "bytes": 43_177_323,
    "sha256": "78b6b13382728c7cf299554950b73b57b1990fdb46b3cee1ebb9771301c24628",
    "durationSeconds": 158.0,
    "width": 1920,
    "height": 1080,
    "fps": "30/1",
    "frameCount": 4740,
    "videoCodec": "h264",
    "audioCodec": "aac",
}
USER_APPROVAL = {
    "approvedAt": "2026-12-07T10:58:00Z",
    "scope": "Owner approval of the re-rendered V2.1 master with burned-in narration subtitles; third-party rights and remote gates remain separate",
    "masterSha256": EXPECTED_MASTER["sha256"],
    "previewSha256": "73e0d089501ac0a21c919f6497837aded97a43dcaeea596790968883fb03dcc9",
}
PORTABILITY_SOURCE_HEAD = "d661bb796e6a7fccdefeecc031b7556feaf25904"
PORTABLE_SOURCE_SHA256 = {
    "full/tests/render_final_showcase.mjs": "d0b54cae49dd9dd3985dd9727b3d62abc240b762e961675894b9e2f6ce1a71ba",
    "full/tests/verify_final_showcase.py": "acd43f95d6592f6a8dd68c52a045e91267218c707f7046708487a6365d4bc043",
    "full/tests/test_promo_v2_content.mjs": "4ddd6372099ad1b7cbbad88a3760a1395df0baad7eb37d2c3bc86991daf0f6bd",
    "full/tests/promo_v2_visible_copy.mjs": "1cb5335fd5979edc05ba8e8ecc23cb1f20adc70d3b1bd083d6423355ad218c67",
}
EXPECTED_SOURCE_PATHS = (
    "full/tests/promo_v2_visible_copy.mjs",
    "full/tests/promo_v2_visible_copy.test.mjs",
    "full/tests/promo_visible_text_rules.mjs",
    "full/tests/render_final_showcase.mjs",
    "full/tests/test_promo_v2_content.mjs",
    "full/tests/verify_final_showcase.py",
    "full/web/dev/final-showcase/diagnostics.html",
    "full/web/dev/final-showcase/score.html",
    "full/web/dev/final-showcase/score.js",
    "full/web/dev/final-showcase/storyboard.json",
)
SOURCE_SUPPORT_PATHS = (
    "LICENSE",
    "NOTICE",
    "full/LICENSE",
    "full/package.json",
    "full/package-lock.json",
)
EXPECTED_SOURCE_MEMBER_PATHS = frozenset(EXPECTED_SOURCE_PATHS + SOURCE_SUPPORT_PATHS)
ZIP_TIMESTAMP = (1980, 1, 1, 0, 0, 0)
CHUNK_SIZE = 1024 * 1024
FORBIDDEN_BYTES = (
    b"/home/",
    b"/Users/",
    b".openclaw",
    b"workspace/projects",
    b"workspace/outputs",
    b"X-Amz-Signature",
    b"X-Goog-Signature",
    b"ready-for-network-retry",
    b"FAIL_V2_SUPERSEDED",
)
WINDOWS_AUTHOR_PATH = re.compile(rb"(?i)[a-z]:\\(?:users|documents and settings)\\")
SECRET_PATTERNS = tuple(
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        rb"-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----",
        rb"ghp_[A-Za-z0-9]{20,}",
        rb"github_pat_[A-Za-z0-9_]{20,}",
        rb"AKIA[0-9A-Z]{16}",
        rb"Bearer[ \t]+[A-Za-z0-9._~+/-]{12,}={0,2}",
        rb"(?:token|password|secret)\s*=\s*['\"][^'\"]+['\"]",
    )
)


class PreflightError(RuntimeError):
    pass


def require(condition: bool, message: str) -> None:
    if not condition:
        raise PreflightError(message)


def measure(path: Path) -> tuple[int, str]:
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as stream:
        while chunk := stream.read(CHUNK_SIZE):
            size += len(chunk)
            digest.update(chunk)
    return size, digest.hexdigest()


def load_json(path: Path) -> dict:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise PreflightError(f"cannot read JSON metadata {path}: {error}") from error
    require(isinstance(value, dict), f"{path}: top-level JSON value must be an object")
    return value


def write_json(path: Path, value: dict) -> None:
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )


def descriptor(name: str, path: Path) -> dict:
    size, sha256 = measure(path)
    return {"name": name, "bytes": size, "sha256": sha256}


def check_output_available(output_dir: Path) -> None:
    if output_dir.is_symlink():
        raise PreflightError(f"output directory must not be a symlink: {output_dir}")
    if output_dir.exists():
        require(output_dir.is_dir(), f"output path is not a directory: {output_dir}")
        require(
            not any(output_dir.iterdir()),
            f"output directory is nonempty; refusing to overwrite or pollute it: {output_dir}",
        )


def validate_master_file(
    master: Path,
    raw_manifest: dict,
    product_checkpoint: str,
    expected: dict = EXPECTED_MASTER,
) -> dict:
    require(master.is_file(), f"missing V2.1 master: {master}")
    require(raw_manifest.get("file") == MASTER_INPUT_NAME, "raw manifest has the wrong master name")
    require(raw_manifest.get("sourceHead") == product_checkpoint, "raw manifest sourceHead differs from the product checkpoint")
    expected_fields = {
        "bytes": expected["bytes"],
        "sha256": expected["sha256"],
        "durationSeconds": expected["durationSeconds"],
        "frameCount": expected["frameCount"],
        "resolution": [expected["width"], expected["height"]],
        "fps": expected["fps"],
    }
    for key, wanted in expected_fields.items():
        require(raw_manifest.get(key) == wanted, f"raw manifest {key} does not match the V2.1 identity")
    require(
        raw_manifest.get("video", {}).get("codec_name") == expected["videoCodec"],
        "raw manifest video codec is not H.264",
    )
    require(
        raw_manifest.get("audio", {}).get("codec_name") == expected["audioCodec"],
        "raw manifest audio codec is not AAC",
    )
    actual_size, actual_sha256 = measure(master)
    require(
        actual_size == expected["bytes"],
        f"master size mismatch: expected {expected['bytes']}, received {actual_size}",
    )
    require(
        actual_sha256 == expected["sha256"],
        f"master SHA-256 mismatch: expected {expected['sha256']}, received {actual_sha256}",
    )
    return {"bytes": actual_size, "sha256": actual_sha256}


def validate_current_status(final_manifest: dict, final_report: str, product_checkpoint: str) -> None:
    require(final_manifest.get("sourceHead") == product_checkpoint, "current final manifest has another product checkpoint")
    require(final_manifest.get("bytes") == EXPECTED_MASTER["bytes"], "current final manifest size mismatch")
    require(final_manifest.get("sha256") == EXPECTED_MASTER["sha256"], "current final manifest SHA-256 mismatch")
    require(final_manifest.get("releaseAssetName") == MASTER_ASSET_NAME, "unexpected final release asset name")
    require(
        final_manifest.get("contentReview", {}).get("status")
        == "PASS_TECHNICAL_AND_VISUAL_USER_APPROVED",
        "V2.1 is not in the required exact-version user-approved state",
    )
    require(
        final_manifest.get("contentReview", {}).get("userApproval") == USER_APPROVAL,
        "V2.1 user approval identity or scope mismatch",
    )
    release = final_manifest.get("release", {})
    require(release.get("status") == HOLD_STATUS, "unexpected current release hold status")
    require(release.get("created") is False, "refusing to claim a preflight for an already-created Release")
    require(release.get("uploadedAssets") == [], "unexpected uploaded asset status")
    require(release.get("assetApiReadback") is False, "unexpected asset API readback status")
    require(release.get("postUploadFullDecode") is False, "unexpected post-upload decode status")
    for text in (
        f"{EXPECTED_MASTER['bytes']:,} bytes",
        EXPECTED_MASTER["sha256"],
        "158.000 秒",
        "1920×1080",
        "4,740 帧",
        "已获得文博对当前 V2.1 版本的最终内容与视觉确认",
        product_checkpoint,
    ):
        require(text in final_report, f"final report/status is missing required identity text: {text}")


def validate_subtitles(media_dir: Path, raw_manifest: dict) -> dict:
    files = raw_manifest.get("subtitles", {}).get("files")
    require(
        isinstance(files, list) and set(files) == {"subtitles.ass", "subtitles.zh-CN.srt"},
        "raw manifest must identify both SRT and ASS subtitles",
    )
    srt_path = media_dir / "subtitles.zh-CN.srt"
    ass_path = media_dir / "subtitles.ass"
    require(srt_path.is_file() and ass_path.is_file(), "both SRT and ASS subtitle files must be present")
    try:
        srt = srt_path.read_text(encoding="utf-8-sig")
        ass = ass_path.read_text(encoding="utf-8-sig")
    except (OSError, UnicodeError) as error:
        raise PreflightError(f"cannot decode subtitles as UTF-8: {error}") from error
    srt_count = len(re.findall(r"(?m)^\d+\s*$", srt))
    ass_count = sum(line.startswith("Dialogue:") for line in ass.splitlines())
    cue_count = raw_manifest.get("contentVerification", {}).get("cueCount")
    require(srt_count == cue_count == 43, f"unexpected SRT cue count: {srt_count}")
    require(ass_count == cue_count, f"SRT/ASS cue counts differ: {srt_count} versus {ass_count}")
    require("[Events]" in ass, "ASS subtitle file has no Events section")
    return {"language": "zh-CN", "cueCount": cue_count, "srtCues": srt_count, "assDialogues": ass_count}


def validate_source_head(repository: Path, source_head: str) -> None:
    require(re.fullmatch(r"[0-9a-f]{40}", source_head) is not None, "--source-head must be a full lowercase SHA-1")
    result = subprocess.run(
        ["git", "cat-file", "-t", f"{source_head}^{{commit}}"],
        cwd=repository,
        text=True,
        capture_output=True,
    )
    require(result.returncode == 0 and result.stdout.strip() == "commit", "source HEAD is not an available commit")


def read_git_blob(repository: Path, source_head: str, member: str) -> bytes:
    result = subprocess.run(
        ["git", "show", f"{source_head}:{member}"],
        cwd=repository,
        capture_output=True,
    )
    require(result.returncode == 0, f"source HEAD does not contain required file: {member}")
    return result.stdout


def safe_archive_member(member: str) -> None:
    path = PurePosixPath(member)
    require(member and not member.startswith("/"), f"unsafe absolute or empty archive member: {member!r}")
    require("\\" not in member and ":" not in member, f"unsafe archive member: {member!r}")
    require(all(part not in ("", ".", "..") for part in path.parts), f"unsafe archive member: {member!r}")


def scan_public_bytes(payload: bytes, label: str) -> None:
    lowered = payload.lower()
    for forbidden in FORBIDDEN_BYTES:
        require(forbidden.lower() not in lowered, f"public content contains forbidden internal/old-release text: {label}")
    require(
        WINDOWS_AUTHOR_PATH.search(payload) is None,
        f"public content contains forbidden internal/old-release text: {label}",
    )
    for pattern in SECRET_PATTERNS:
        require(pattern.search(payload) is None, f"public content contains a credential-like value: {label}")


def build_source_archive(
    repository: Path,
    source_head: str,
    source_paths: list[str],
    expected_hashes: dict,
    media_dir: Path,
    destination: Path,
    blob_loader=read_git_blob,
) -> list[dict]:
    records = []
    members = {}
    requested_members = set(source_paths) | set(SOURCE_SUPPORT_PATHS)
    for member in sorted(requested_members):
        safe_archive_member(member)
    require(
        requested_members == EXPECTED_SOURCE_MEMBER_PATHS and set(expected_hashes) == set(EXPECTED_SOURCE_PATHS),
        "source archive inventory differs from the reviewed ten source files and five support files",
    )
    for member in sorted(requested_members):
        original = blob_loader(repository, source_head, member)
        require(isinstance(original, bytes), f"source member is not bytes: {member}")
        original_sha256 = hashlib.sha256(original).hexdigest()
        accepted_portable_revision = False
        if member in expected_hashes and original_sha256 != expected_hashes[member]:
            accepted_portable_revision = PORTABLE_SOURCE_SHA256.get(member) == original_sha256
            require(
                accepted_portable_revision,
                f"source member differs from the accepted manifest and reviewed portable revision: {member}",
            )
        payload = original.replace(str(media_dir).encode("utf-8"), b"out/promo-v2-final")
        redacted = payload != original
        scan_public_bytes(payload, f"source ZIP member {member}")
        members[member] = payload
        records.append(
            {
                "path": member,
                "bytes": len(payload),
                "sha256": hashlib.sha256(payload).hexdigest(),
                "originalSha256": original_sha256,
                "acceptedMediaSha256": expected_hashes.get(member),
                "acceptedPortableSourceRevision": accepted_portable_revision,
                "portabilitySourceHead": PORTABILITY_SOURCE_HEAD if accepted_portable_revision else None,
                "internalMediaDefaultRedacted": redacted,
            }
        )
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for member in sorted(members):
            info = zipfile.ZipInfo(member, ZIP_TIMESTAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, members[member], compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(destination) as archive:
        require(archive.testzip() is None, "source ZIP CRC verification failed")
        require(archive.namelist() == sorted(members), "source ZIP member order is not deterministic")
        for member, payload in members.items():
            info = archive.getinfo(member)
            require(not info.flag_bits & 0x1, f"encrypted source ZIP member: {member}")
            require(info.date_time == ZIP_TIMESTAMP, f"nondeterministic source ZIP timestamp: {member}")
            require(archive.read(member) == payload, f"source ZIP readback mismatch: {member}")
            scan_public_bytes(payload, f"source ZIP readback {member}")
    return records


def run_probe(master: Path, evidence_dir: Path, runner=subprocess.run) -> dict:
    argv = [
        "ffprobe",
        "-v",
        "error",
        "-count_frames",
        "-show_streams",
        "-show_format",
        "-of",
        "json",
        str(master),
    ]
    result = runner(argv, text=True, capture_output=True, timeout=900)
    require(result.returncode == 0, f"ffprobe failed: {result.stderr[-2000:]}")
    try:
        probe = json.loads(result.stdout)
    except json.JSONDecodeError as error:
        raise PreflightError(f"ffprobe returned malformed JSON: {error}") from error
    evidence_dir.joinpath("ffprobe.json").write_text(
        json.dumps(probe, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )
    evidence_dir.joinpath("ffprobe.stderr.log").write_text(result.stderr, encoding="utf-8")
    return probe


def validate_probe(probe: dict, expected: dict = EXPECTED_MASTER) -> dict:
    require(isinstance(probe, dict), "ffprobe metadata must be an object")
    streams = probe.get("streams")
    require(isinstance(streams, list), "ffprobe metadata has no streams list")
    videos = [stream for stream in streams if isinstance(stream, dict) and stream.get("codec_type") == "video"]
    audios = [stream for stream in streams if isinstance(stream, dict) and stream.get("codec_type") == "audio"]
    require(len(videos) == 1 and len(audios) == 1, "master must have exactly one video and one audio stream")
    video, audio = videos[0], audios[0]
    require(video.get("codec_name") == expected["videoCodec"], "ffprobe video codec mismatch")
    require(video.get("profile") == "High" and video.get("pix_fmt") == "yuv420p", "unexpected H.264 profile/pixel format")
    require(video.get("width") == expected["width"] and video.get("height") == expected["height"], "ffprobe resolution mismatch")
    require(video.get("r_frame_rate") == expected["fps"] and video.get("avg_frame_rate") == expected["fps"], "ffprobe frame rate mismatch")
    require(video.get("nb_read_frames") == str(expected["frameCount"]), "ffprobe decoded frame count mismatch")
    require(video.get("nb_frames") == str(expected["frameCount"]), "ffprobe container frame count mismatch")
    try:
        duration = float(probe.get("format", {})["duration"])
    except (KeyError, TypeError, ValueError) as error:
        raise PreflightError("ffprobe format duration is missing or malformed") from error
    require(duration == expected["durationSeconds"], f"ffprobe duration mismatch: {duration}")
    require(audio.get("codec_name") == expected["audioCodec"], "ffprobe audio codec mismatch")
    require(audio.get("profile") == "LC", "ffprobe AAC profile mismatch")
    require(audio.get("sample_rate") == "48000" and audio.get("channels") == 2, "ffprobe audio format mismatch")
    return {
        "durationSeconds": duration,
        "width": video["width"],
        "height": video["height"],
        "fps": expected["fps"],
        "frameCount": expected["frameCount"],
        "videoCodec": video["codec_name"],
        "videoProfile": video["profile"],
        "pixelFormat": video["pix_fmt"],
        "audioCodec": audio["codec_name"],
        "audioProfile": audio["profile"],
        "audioSampleRate": 48000,
        "audioChannels": 2,
    }


def run_full_decode(master: Path, evidence_dir: Path, runner=subprocess.run) -> dict:
    argv = [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-i",
        str(master),
        "-map",
        "0:v:0",
        "-map",
        "0:a:0",
        "-f",
        "null",
        "-",
    ]
    result = runner(argv, text=True, capture_output=True, timeout=1200)
    evidence_dir.joinpath("ffmpeg-full-decode.stderr.log").write_text(result.stderr, encoding="utf-8")
    require(result.returncode == 0, f"complete ffmpeg decode failed: {result.stderr[-2000:]}")
    require(not result.stderr.strip(), "complete ffmpeg decode emitted errors")
    return {
        "status": "PASS",
        "scope": "complete-local-master-audio-and-video-decode",
        "command": "ffmpeg -nostdin -v error -xerror -i <master> -map 0:v:0 -map 0:a:0 -f null -",
        "stderrBytes": len(result.stderr.encode("utf-8")),
    }


def pending_operations() -> list[dict]:
    return [
        {"id": "datav-rights-clearance", "status": "PENDING", "operation": "Clear public redistribution rights for DataV original and derived geometry."},
        {"id": "source-cache-rights-clearance", "status": "PENDING", "operation": "Clear official and secondary source-cache and derived-data redistribution boundaries."},
        {"id": "final-head-reaudit", "status": "PENDING", "operation": "Rebuild the source archive and rerun full-history/current-tree/asset audits at the integrated final HEAD."},
        {"id": "remote-and-ci-verification", "status": "PENDING", "operation": "Verify repository identity, remote refs, credentials/scopes and final CI without mutating remote state in this tool."},
        {"id": "post-upload-full-decode", "status": "PENDING", "operation": "After an authorized upload, fully decode the Release Asset API master readback."},
        {"id": "anonymous-verification", "status": "PENDING", "operation": "After authorized publication, verify anonymous Release and asset downloads."},
    ]


def build_public_manifest(
    source_head: str,
    probe_metadata: dict,
    subtitles: dict,
    assets: list[dict],
    source_members: list[dict],
    product_checkpoint: str,
) -> dict:
    return {
        "schemaVersion": 1,
        "product": "ChinaCiv · 中华方略图",
        "showcaseVersion": "V2.1",
        "scope": "local-dry-run-not-a-release",
        "status": HOLD_STATUS,
        "userApproved": True,
        "userApproval": dict(USER_APPROVAL),
        "sourceHead": source_head,
        "productCheckpoint": product_checkpoint,
        "master": {**EXPECTED_MASTER, **probe_metadata},
        "subtitles": subtitles,
        "assets": assets,
        "sourceArchive": {
            "name": SOURCE_ASSET_NAME,
            "dryRun": True,
            "rebuildRequiredAtFinalHead": True,
            "deterministicTimestamp": "1980-01-01T00:00:00Z",
            "memberCount": len(source_members),
            "members": source_members,
        },
        "release": {
            "repository": "WilShi/chinaciv",
            "tag": "chinaciv-final-showcase-v1",
            "created": False,
            "uploadedAssets": [],
            "assetApiReadback": False,
            "postUploadFullDecode": False,
            "visibilityChanged": False,
        },
        "pendingOperations": pending_operations(),
    }


def build_public_verification(
    raw_verification: dict,
    raw_manifest: dict,
    final_manifest: dict,
    probe_metadata: dict,
    decode: dict,
    subtitles: dict,
    source_members: list[dict],
) -> dict:
    require(raw_verification.get("ok") is True, "existing media verification is not successful")
    checks = raw_verification.get("checks")
    require(isinstance(checks, dict), "existing media verification checks are malformed")
    require(all(isinstance(check, dict) and check.get("pass") is True for check in checks.values()), "existing media verification contains a failed check")
    expected_checks = raw_manifest.get("verification", {}).get("checks")
    require(len(checks) == expected_checks, "existing media verification count differs from its manifest")
    content = final_manifest.get("contentReview", {})
    return {
        "schemaVersion": 1,
        "scope": "minimal-public-summary-of-local-preflight",
        "status": HOLD_STATUS,
        "userApproved": True,
        "userApproval": dict(USER_APPROVAL),
        "currentPreflight": {
            "masterIdentity": "PASS",
            "ffprobe": "PASS",
            "fullDecode": decode,
            "subtitles": {"status": "PASS", **subtitles},
            "sourceArchiveCrcAndReadback": "PASS",
            "sourceArchiveMembers": len(source_members),
            "publicPathAndCredentialScan": "PASS",
        },
        "observedMaster": probe_metadata,
        "existingMediaAcceptance": {
            "status": "PASS",
            "checks": len(checks),
            "subtitleCues": content.get("subtitleCues"),
            "visibleTextSnapshots": raw_manifest.get("contentVerification", {}).get("visibleProductText", {}).get("snapshots"),
            "finalKeyframes": content.get("finalKeyframes"),
            "passedKeyframes": content.get("passedKeyframes"),
            "failedKeyframes": content.get("failedKeyframes"),
            "blackIntervals": raw_manifest.get("verification", {}).get("blackIntervals"),
            "uniqueFrames": raw_manifest.get("verification", {}).get("frameUniqueness", {}).get("unique"),
        },
        "limitations": [
            "User approval applies only to the exact V2.1 media and does not clear third-party rights or create a Release.",
            "DataV geometry and official/secondary source-cache redistribution rights remain unresolved.",
            "The final integrated HEAD, full-history/current-tree audit, remote state and CI still require revalidation.",
            "Release Asset API readback, post-upload full decode and anonymous download verification remain pending.",
            "Raw operational logs and evidence containing local paths are intentionally not public assets.",
        ],
        "pendingOperations": pending_operations(),
    }


def validate_public_assets(assets_dir: Path) -> None:
    actual_names = tuple(sorted(path.name for path in assets_dir.iterdir()))
    require(actual_names == tuple(sorted(FINAL_ASSET_NAMES)), "unexpected or missing public assets")
    for path in assets_dir.iterdir():
        if path.suffix == ".zip":
            with zipfile.ZipFile(path) as archive:
                require(archive.testzip() is None, "public source ZIP CRC failure")
                for info in archive.infolist():
                    safe_archive_member(info.filename)
                    scan_public_bytes(archive.read(info), f"{path.name}:{info.filename}")
        else:
            scan_public_bytes(path.read_bytes(), path.name)


def prepare_preflight(
    repository: Path,
    media_dir: Path,
    output_dir: Path,
    source_head: str,
    runner=subprocess.run,
) -> dict:
    repository = repository.expanduser().resolve()
    media_dir = media_dir.expanduser().resolve()
    output_dir = output_dir.expanduser().absolute()
    check_output_available(output_dir)
    require(repository.is_dir(), f"repository does not exist: {repository}")
    require(media_dir.is_dir(), f"media directory does not exist: {media_dir}")
    validate_source_head(repository, source_head)

    raw_manifest = load_json(media_dir / "manifest.json")
    final_manifest = load_json(repository / "docs/media/showcase/final-video-manifest.json")
    final_report = (repository / "full/docs/PROMO_V2_FINAL_REPORT.md").read_text(encoding="utf-8")
    raw_verification = load_json(media_dir / "verification.json")
    master = media_dir / MASTER_INPUT_NAME
    product_checkpoint = raw_manifest.get("sourceHead")
    require(
        isinstance(product_checkpoint, str) and re.fullmatch(r"[0-9a-f]{40}", product_checkpoint),
        "raw manifest has a malformed product checkpoint",
    )
    validate_master_file(master, raw_manifest, product_checkpoint)
    validate_current_status(final_manifest, final_report, product_checkpoint)
    subtitles = validate_subtitles(media_dir, raw_manifest)
    source_paths = raw_manifest.get("sourceSha256")
    require(isinstance(source_paths, dict) and source_paths, "raw manifest has no showcase source hashes")
    require(all(isinstance(key, str) and isinstance(value, str) for key, value in source_paths.items()), "malformed showcase source hashes")

    output_dir.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f".{output_dir.name}.tmp-", dir=output_dir.parent))
    try:
        assets_dir = staging / "assets"
        evidence_dir = staging / "evidence"
        assets_dir.mkdir()
        evidence_dir.mkdir()

        probe = run_probe(master, evidence_dir, runner)
        probe_metadata = validate_probe(probe)
        decode = run_full_decode(master, evidence_dir, runner)

        shutil.copyfile(master, assets_dir / MASTER_ASSET_NAME)
        shutil.copyfile(media_dir / "subtitles.zh-CN.srt", assets_dir / SRT_ASSET_NAME)
        shutil.copyfile(media_dir / "subtitles.ass", assets_dir / ASS_ASSET_NAME)
        master_asset = descriptor(MASTER_ASSET_NAME, assets_dir / MASTER_ASSET_NAME)
        require(
            master_asset["bytes"] == EXPECTED_MASTER["bytes"] and master_asset["sha256"] == EXPECTED_MASTER["sha256"],
            "copied master differs from validated input",
        )
        srt_asset = descriptor(SRT_ASSET_NAME, assets_dir / SRT_ASSET_NAME)
        ass_asset = descriptor(ASS_ASSET_NAME, assets_dir / ASS_ASSET_NAME)

        source_members = build_source_archive(
            repository,
            source_head,
            list(source_paths),
            source_paths,
            media_dir,
            assets_dir / SOURCE_ASSET_NAME,
        )
        write_json(
            evidence_dir / "source-archive-validation.json",
            {"sourceHead": source_head, "crc": "PASS", "readback": "PASS", "members": source_members},
        )
        source_asset = descriptor(SOURCE_ASSET_NAME, assets_dir / SOURCE_ASSET_NAME)

        public_verification = build_public_verification(
            raw_verification,
            raw_manifest,
            final_manifest,
            probe_metadata,
            decode,
            subtitles,
            source_members,
        )
        write_json(assets_dir / VERIFICATION_ASSET_NAME, public_verification)
        verification_asset = descriptor(VERIFICATION_ASSET_NAME, assets_dir / VERIFICATION_ASSET_NAME)

        listed_assets = [master_asset, srt_asset, ass_asset, verification_asset, source_asset]
        public_manifest = build_public_manifest(
            source_head,
            probe_metadata,
            subtitles,
            listed_assets,
            source_members,
            product_checkpoint,
        )
        write_json(assets_dir / MANIFEST_ASSET_NAME, public_manifest)
        manifest_asset = descriptor(MANIFEST_ASSET_NAME, assets_dir / MANIFEST_ASSET_NAME)
        all_assets = [master_asset, srt_asset, ass_asset, verification_asset, manifest_asset, source_asset]
        validate_public_assets(assets_dir)

        readback = [
            {
                "asset": asset["name"],
                "status": "PENDING",
                "operation": "Release Asset API download followed by exact byte and SHA-256 comparison",
                "expectedBytes": asset["bytes"],
                "expectedSha256": asset["sha256"],
            }
            for asset in all_assets
        ]
        plan = {
            "schemaVersion": 1,
            "scope": "local-dry-run-not-a-release",
            "status": HOLD_STATUS,
            "userApproved": True,
            "userApproval": dict(USER_APPROVAL),
            "sourceHead": source_head,
            "productCheckpoint": product_checkpoint,
            "localInputs": {
                "repository": str(repository),
                "mediaDirectory": str(media_dir),
                "master": str(master),
                "srt": str(media_dir / "subtitles.zh-CN.srt"),
                "ass": str(media_dir / "subtitles.ass"),
                "rawManifest": str(media_dir / "manifest.json"),
                "rawVerification": str(media_dir / "verification.json"),
            },
            "outputDirectory": str(output_dir),
            "publicAssetDirectory": "assets",
            "assets": all_assets,
            "assetApiReadbackChecklist": readback,
            "postUploadFullDecode": {
                "asset": MASTER_ASSET_NAME,
                "status": "PENDING",
                "operation": "Fully decode the Release Asset API readback, not the local input.",
            },
            "pendingOperations": pending_operations(),
            "release": public_manifest["release"],
            "sourceArchive": public_manifest["sourceArchive"],
            "excludedIntermediates": [
                "chinaciv-promo-v2-final-preview-1080p.mp4",
                "chinaciv-promo-v2-final-video-only.mp4",
                "original-score.wav",
            ],
            "rawEvidencePublished": False,
        }
        write_json(staging / "local-release-plan.json", plan)

        check_output_available(output_dir)
        if output_dir.exists():
            output_dir.rmdir()
        os.replace(staging, output_dir)
        staging = None
        return plan
    finally:
        if staging is not None:
            shutil.rmtree(staging)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Validate the exact V2.1 showcase and build a held, local-only Release asset dry run."
    )
    parser.add_argument("--repository", type=Path, required=True, help="ChinaCiv repository/worktree")
    parser.add_argument("--media-dir", type=Path, required=True, help="accepted V2.1 media directory")
    parser.add_argument("--output-dir", type=Path, required=True, help="new or empty local output directory")
    parser.add_argument("--source-head", required=True, help="full source commit SHA-1 used for the source ZIP")
    return parser


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        plan = prepare_preflight(args.repository, args.media_dir, args.output_dir, args.source_head)
    except (PreflightError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, f"preflight failed: {error}\n")
    print(f"status: {plan['status']}")
    print(f"userApproved: {str(plan['userApproved']).lower()}")
    for asset in plan["assets"]:
        print(f"{asset['name']}\t{asset['bytes']}\t{asset['sha256']}")
    print(f"local plan: {args.output_dir.expanduser().resolve() / 'local-release-plan.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
