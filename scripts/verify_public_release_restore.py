#!/usr/bin/env python3
"""Independently restore and statically verify the held six-asset dry run.

This tool uses only local files and the Python standard library. It never reads
the original author paths recorded in ``local-release-plan.json`` and never
runs a build, browser, media decoder, or network operation.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import tempfile
from urllib.parse import unquote, urlsplit
import zipfile
import zlib


EXPECTED_SOURCE_HEAD = "fc6a39de3373a0aa0b95e0336412b755198f5fae"
HOLD_STATUS = "held-for-rights-clearance-and-final-head-reaudit"
MASTER_ASSET_NAME = "chinaciv-final-showcase-1080p.mp4"
SRT_ASSET_NAME = "chinaciv-final-showcase.zh-CN.srt"
ASS_ASSET_NAME = "chinaciv-final-showcase.zh-CN.ass"
VERIFICATION_ASSET_NAME = "chinaciv-final-showcase-verification.json"
MANIFEST_ASSET_NAME = "chinaciv-final-showcase-manifest.json"
SOURCE_ASSET_NAME = "chinaciv-final-showcase-source.zip"
EXPECTED_ASSET_NAMES = (
    MASTER_ASSET_NAME,
    SRT_ASSET_NAME,
    ASS_ASSET_NAME,
    VERIFICATION_ASSET_NAME,
    MANIFEST_ASSET_NAME,
    SOURCE_ASSET_NAME,
)
PUBLIC_LISTED_ASSET_NAMES = tuple(name for name in EXPECTED_ASSET_NAMES if name != MANIFEST_ASSET_NAME)
EXPECTED_SOURCE_MEMBER_PATHS = frozenset({
    "LICENSE",
    "NOTICE",
    "full/LICENSE",
    "full/package.json",
    "full/package-lock.json",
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
})
USER_APPROVAL = {
    "approvedAt": "2026-12-05T06:55:00Z",
    "scope": "Exact V2.1 content and visual approval only; third-party rights and remote gates remain separate",
    "masterSha256": "c449f81c0d23630b0e6b0cb1eae7b348e6b777ea372048550d6a72580acfbd05",
    "previewSha256": "902e8dce829cc5584a2ebfbdd36d97be710211ca9f3f2cc3a9422884d8fd0d4d",
}
REQUIRED_PENDING_OPERATION_IDS = frozenset({
    "datav-rights-clearance",
    "source-cache-rights-clearance",
    "final-head-reaudit",
    "remote-and-ci-verification",
    "post-upload-full-decode",
    "anonymous-verification",
})
RELEASE_REPOSITORY = "WilShi/chinaciv"
RELEASE_TAG = "chinaciv-final-showcase-v1"
FINAL_RELEASE_URL = f"https://github.com/{RELEASE_REPOSITORY}/releases/tag/{RELEASE_TAG}"
ALLOWED_RELEASE_TAGS = {
    RELEASE_TAG,
    "chinaciv-media-v1",
    "usaciv-source-52b3b2c3cf18",
}
DOCUMENTATION_PENDING_MARKERS = {
    "README.md": ("主流程待上传并验证", "不声称视频已经公开上传或可下载"),
    "docs/OPEN_SOURCE.md": ("不是本文完成的上传记录",),
    "docs/RELEASE_MEDIA.md": (
        "No V2.1 push, Release creation, asset upload or repository-visibility change has occurred.",
        "not been freshly verified",
    ),
    "docs/GALLERY.md": ("当前尚未创建 Release",),
    "full/docs/PUBLIC_RELEASE_ASSETS.md": ("local dry run", "not a Release"),
    "full/docs/PUBLIC_RELEASE_DOCS.md": ("No V2.1 push, Release creation",),
    "full/docs/PUBLIC_RELEASE_LINKS.md": ("pending",),
}
CHUNK_SIZE = 1024 * 1024
ZIP_TIMESTAMP = (1980, 1, 1, 0, 0, 0)
AUTHOR_PATH_BYTES = (b"/home/", b"/Users/", b".openclaw", b"workspace/projects", b"workspace/outputs")
WINDOWS_AUTHOR_PATH = re.compile(rb"(?i)[a-z]:\\(?:users|documents and settings)\\")
RELEASE_URL_PATTERN = re.compile(
    r"https://github\.com/WilShi/chinaciv/releases/[A-Za-z0-9._~!$&'*+,;=:@%/-]+"
)
IMPORT_PATTERN = re.compile(
    r"(?:\b(?:import|export)\b[^;\n]*?\bfrom\s*|\bimport\s*)[\"']([^\"']+)[\"']"
)
HTML_LINK_PATTERN = re.compile(r"\b(?:src|href)\s*=\s*[\"']([^\"']+)[\"']", re.IGNORECASE)
FETCH_PATTERN = re.compile(r"\bfetch\(\s*[\"']([^\"']+)[\"']")
TEXT_SUFFIXES = {".py", ".mjs", ".js", ".json", ".html", ".md", ".txt"}


class RestoreVerificationError(RuntimeError):
    """A local restore or static release contract check failed."""


def require(condition: bool, message: str) -> None:
    if not condition:
        raise RestoreVerificationError(message)


def measure(path: Path) -> tuple[int, str]:
    size = 0
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(CHUNK_SIZE):
            size += len(chunk)
            digest.update(chunk)
    return size, digest.hexdigest()


def load_json(path: Path) -> dict:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise RestoreVerificationError(f"cannot read JSON {path}: {error}") from error
    require(isinstance(value, dict), f"JSON object required: {path}")
    return value


def write_json(path: Path, value: dict) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def check_output_available(output_dir: Path) -> None:
    require(not output_dir.is_symlink(), f"output directory must not be a symlink: {output_dir}")
    if output_dir.exists():
        require(output_dir.is_dir(), f"output path is not a directory: {output_dir}")
        require(not any(output_dir.iterdir()), f"output directory is nonempty: {output_dir}")


def descriptor(name: str, path: Path) -> dict:
    size, sha256 = measure(path)
    return {"name": name, "bytes": size, "sha256": sha256}


def descriptor_map(rows: object, name_key: str = "name") -> dict[str, dict]:
    require(isinstance(rows, list), "asset descriptor list required")
    result = {}
    for row in rows:
        require(isinstance(row, dict), "malformed asset descriptor")
        name = row.get(name_key)
        require(isinstance(name, str) and name and name not in result, "missing or duplicate asset name")
        require(isinstance(row.get("bytes"), int) and not isinstance(row["bytes"], bool) and row["bytes"] >= 0,
                f"invalid byte count for {name}")
        require(isinstance(row.get("sha256"), str) and re.fullmatch(r"[0-9a-f]{64}", row["sha256"]),
                f"invalid SHA-256 for {name}")
        result[name] = row
    return result


def validate_archive_member(member: str) -> None:
    require(isinstance(member, str) and member and "\0" not in member, f"unsafe archive member: {member!r}")
    require(not member.startswith("/"), f"unsafe absolute archive member: {member!r}")
    require("\\" not in member and ":" not in member, f"unsafe archive member: {member!r}")
    require(all(part not in ("", ".", "..") for part in member.split("/")), f"unsafe archive member: {member!r}")
    require(PurePosixPath(member).as_posix() == member, f"unsafe noncanonical archive member: {member!r}")


def restore_source_archive(archive_path: Path, output_dir: Path, member_records: list[dict]) -> dict:
    """Validate the complete archive before writing any restored member."""
    archive_path = Path(archive_path)
    output_dir = Path(output_dir)
    check_output_available(output_dir)
    require(isinstance(member_records, list) and member_records, "source member manifest must be a nonempty list")
    expected = {}
    for record in member_records:
        require(isinstance(record, dict), "malformed source member record")
        name = record.get("path")
        validate_archive_member(name)
        require(name not in expected, f"duplicate source member manifest path: {name}")
        require(isinstance(record.get("bytes"), int) and not isinstance(record["bytes"], bool) and record["bytes"] >= 0,
                f"invalid source member byte count: {name}")
        require(isinstance(record.get("sha256"), str) and re.fullmatch(r"[0-9a-f]{64}", record["sha256"]),
                f"invalid source member SHA-256: {name}")
        expected[name] = record

    payloads = {}
    observed = []
    try:
        with zipfile.ZipFile(archive_path) as archive:
            infos = archive.infolist()
            names = [info.filename for info in infos]
            require(len(names) == len(set(names)), "duplicate source ZIP member names")
            require(set(names) == set(expected), "source ZIP inventory differs from its manifest")
            require(names == sorted(expected), "source ZIP members are not in deterministic sorted order")
            for info in infos:
                validate_archive_member(info.filename)
                require(not info.is_dir(), f"source ZIP member is not a file: {info.filename}")
                require(not info.flag_bits & 0x1, f"encrypted source ZIP member: {info.filename}")
                mode = info.external_attr >> 16
                require(not mode or stat.S_ISREG(mode), f"source ZIP member is not a regular file: {info.filename}")
                require(info.date_time == ZIP_TIMESTAMP, f"nondeterministic source ZIP timestamp: {info.filename}")
            try:
                bad_member = archive.testzip()
            except zipfile.BadZipFile as error:
                raise RestoreVerificationError(f"source ZIP CRC failure: {error}") from error
            require(bad_member is None, f"source ZIP CRC failure in {bad_member}")
            for info in infos:
                name = info.filename
                try:
                    payload = archive.read(info)
                except (zipfile.BadZipFile, RuntimeError) as error:
                    raise RestoreVerificationError(f"source ZIP read/CRC failure in {name}: {error}") from error
                crc32 = zlib.crc32(payload) & 0xFFFFFFFF
                require(crc32 == info.CRC, f"source ZIP member CRC mismatch: {name}")
                require(len(payload) == info.file_size, f"source ZIP header size mismatch: {name}")
                record = expected[name]
                require(len(payload) == record["bytes"], f"source member size mismatch: {name}")
                actual_sha256 = hashlib.sha256(payload).hexdigest()
                require(actual_sha256 == record["sha256"], f"source member SHA-256 mismatch: {name}")
                payloads[name] = payload
                observed.append({
                    "path": name,
                    "bytes": len(payload),
                    "sha256": actual_sha256,
                    "crc32": f"{crc32:08x}",
                    "restoredBytes": None,
                    "restoredSha256": None,
                })
    except zipfile.BadZipFile as error:
        raise RestoreVerificationError(f"invalid source ZIP: {error}") from error

    output_dir.parent.mkdir(parents=True, exist_ok=True)
    if output_dir.exists():
        require(output_dir.is_dir() and not any(output_dir.iterdir()), f"nonempty restore directory: {output_dir}")
    else:
        output_dir.mkdir()
    by_path = {row["path"]: row for row in observed}
    for name in sorted(payloads):
        target = output_dir.joinpath(*PurePosixPath(name).parts)
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as stream:
            stream.write(payloads[name])
        os.chmod(target, 0o644)
        restored_bytes, restored_sha256 = measure(target)
        require(restored_bytes == len(payloads[name]), f"restored source size mismatch: {name}")
        require(restored_sha256 == hashlib.sha256(payloads[name]).hexdigest(), f"restored source SHA-256 mismatch: {name}")
        by_path[name]["restoredBytes"] = restored_bytes
        by_path[name]["restoredSha256"] = restored_sha256
    return {"status": "PASS", "crc": "PASS", "memberCount": len(observed), "members": observed}


def _check_local_target(root: Path, source: Path, target: str, kind: str, checked: list[dict], routes: set[str]) -> None:
    target = target.strip()
    if not target or target.startswith(("#", "//", "data:", "http://", "https://", "mailto:")):
        return
    target = unquote(target.split("#", 1)[0].split("?", 1)[0])
    if not target:
        return
    if target.startswith("/"):
        routes.add(target)
        return
    if kind == "module" and not target.startswith("."):
        return
    candidate = (source.parent / target).resolve()
    try:
        relative = candidate.relative_to(root.resolve())
    except ValueError as error:
        raise RestoreVerificationError(f"restored link escapes source tree: {source}: {target}") from error
    require(candidate.is_file(), f"missing restored target: {source.relative_to(root)} -> {target}")
    checked.append({
        "source": source.relative_to(root).as_posix(),
        "target": target,
        "resolved": relative.as_posix(),
        "kind": kind,
    })


def verify_static_links(restored_root: Path) -> dict:
    """Check relative module, HTML, and literal fetch targets without executing them."""
    restored_root = Path(restored_root)
    checked = []
    routes = set()
    for source in sorted(path for path in restored_root.rglob("*") if path.is_file()):
        if source.suffix not in {".mjs", ".js", ".html"}:
            continue
        try:
            text = source.read_text(encoding="utf-8")
        except UnicodeError as error:
            raise RestoreVerificationError(f"cannot decode restored source {source}: {error}") from error
        patterns = []
        if source.suffix in {".mjs", ".js"}:
            patterns.extend(((IMPORT_PATTERN, "module"), (FETCH_PATTERN, "fetch")))
        if source.suffix == ".html":
            patterns.append((HTML_LINK_PATTERN, "html"))
        for pattern, kind in patterns:
            for match in pattern.finditer(text):
                _check_local_target(restored_root, source, match.group(1), kind, checked, routes)
    return {"status": "PASS", "localLinkCount": len(checked), "checked": checked,
            "applicationRoutes": sorted(routes), "networkUsed": False}


def verify_path_portability(restored_root: Path) -> dict:
    restored_root = Path(restored_root)
    scanned = 0
    for path in sorted(candidate for candidate in restored_root.rglob("*") if candidate.is_file()):
        if path.suffix not in TEXT_SUFFIXES and path.name not in {"LICENSE", "NOTICE"}:
            continue
        payload = path.read_bytes()
        lowered = payload.lower()
        forbidden = next((value for value in AUTHOR_PATH_BYTES if value.lower() in lowered), None)
        require(forbidden is None and WINDOWS_AUTHOR_PATH.search(payload) is None,
                f"author absolute path in restored source: {path.relative_to(restored_root)}")
        scanned += 1
    return {"status": "PASS", "filesScanned": scanned, "authorAbsolutePaths": 0}


def verify_package_manifests(restored_root: Path) -> dict:
    package = load_json(Path(restored_root) / "full/package.json")
    lock = load_json(Path(restored_root) / "full/package-lock.json")
    root_package = lock.get("packages", {}).get("")
    require(isinstance(root_package, dict), "package-lock root package is missing")
    identities = (package.get("name"), lock.get("name"), root_package.get("name"))
    require(len(set(identities)) == 1 and identities[0], "package-lock identity mismatch")
    versions = (package.get("version"), lock.get("version"), root_package.get("version"))
    require(len(set(versions)) == 1, "package-lock version mismatch")
    require(lock.get("lockfileVersion") == 3, "unsupported package-lock version")
    for field in ("dependencies", "devDependencies"):
        require(package.get(field) == root_package.get(field), f"package-lock {field} mismatch")
    return {"status": "PASS", "name": identities[0], "lockfileVersion": 3}


def verify_restored_tree(restored_root: Path) -> dict:
    restored_root = Path(restored_root)
    for path in sorted(restored_root.rglob("*.json")):
        load_json(path)
    storyboard = load_json(restored_root / "full/web/dev/final-showcase/storyboard.json")
    require(storyboard.get("id") == "chinaciv-promo-v2-final", "unexpected restored storyboard identity")
    require(isinstance(storyboard.get("scenes"), list), "restored storyboard scenes must be a list")
    portability = verify_path_portability(restored_root)
    links = verify_static_links(restored_root)
    package = verify_package_manifests(restored_root)
    return {
        "status": "PASS",
        "localLinkCount": links["localLinkCount"],
        "pathPortability": portability,
        "staticLinks": links,
        "packageManifest": package,
        "jsonManifestsParsed": len(list(restored_root.rglob("*.json"))),
        "scope": "static-only; no application, browser, build, or media execution",
    }


def _validate_release_url(url: str) -> None:
    parsed = urlsplit(url)
    require(parsed.scheme == "https" and parsed.netloc == "github.com" and not parsed.query and not parsed.fragment,
            f"unstable Release URL: {url}")
    parts = parsed.path.strip("/").split("/")
    require(len(parts) >= 4 and parts[:3] == ["WilShi", "chinaciv", "releases"], f"unexpected Release URL: {url}")
    kind = parts[3]
    require(kind in {"tag", "download"}, f"unstable Release URL: {url}")
    if kind == "tag":
        require(len(parts) == 5, f"unstable Release URL: {url}")
        tag = parts[4]
    else:
        require(len(parts) in {5, 6}, f"unstable Release URL: {url}")
        tag = parts[4]
        if len(parts) == 6:
            require(parts[5] not in {"", ".", ".."}, f"unstable Release URL: {url}")
        if tag == RELEASE_TAG:
            require(len(parts) == 6 and parts[5] in EXPECTED_ASSET_NAMES, f"unexpected final Release asset name: {url}")
    require(tag in ALLOWED_RELEASE_TAGS and not tag.startswith("untagged-"), f"unstable Release URL: {url}")


def verify_documentation_links(documentation_root: Path) -> dict:
    """Validate canonical URL spelling and explicit local/pending qualifiers only."""
    documentation_root = Path(documentation_root)
    documents = {}
    stable_urls = set()
    for relative, markers in DOCUMENTATION_PENDING_MARKERS.items():
        text = (documentation_root / relative).read_text(encoding="utf-8")
        payload = text.encode("utf-8")
        lowered = payload.lower()
        forbidden = next((value for value in AUTHOR_PATH_BYTES if value.lower() in lowered), None)
        require(
            forbidden is None and WINDOWS_AUTHOR_PATH.search(payload) is None,
            f"{relative}: author absolute path in public documentation",
        )
        documents[relative] = text
        for marker in markers:
            require(marker in text, f"{relative}: final Release is not explicitly pending/local: missing {marker}")
        for url in RELEASE_URL_PATTERN.findall(text):
            _validate_release_url(url)
            stable_urls.add(url)
    for relative in ("README.md", "docs/OPEN_SOURCE.md"):
        require(FINAL_RELEASE_URL in documents[relative], f"{relative}: expected stable final Release URL is missing")
        require(MASTER_ASSET_NAME in documents[relative], f"{relative}: expected final asset name is missing")
    return {
        "status": "PASS",
        "documents": sorted(documents),
        "stableReleaseUrls": sorted(stable_urls),
        "finalReleaseUrl": FINAL_RELEASE_URL,
        "pendingQualifiers": "PASS",
        "networkUsed": False,
        "remoteAvailabilityClaimed": False,
        "scope": "URL spelling and documented pending state only; no remote existence check",
    }


def _validate_release_state(release: dict) -> None:
    require(release.get("repository") == RELEASE_REPOSITORY, "unexpected Release repository")
    require(release.get("tag") == RELEASE_TAG, "unexpected Release tag")
    require(release.get("created") is False, "dry-run manifest claims a created Release")
    require(release.get("uploadedAssets") == [], "dry-run manifest claims uploaded assets")
    require(release.get("assetApiReadback") is False, "dry-run manifest claims asset API readback")
    require(release.get("postUploadFullDecode") is False, "dry-run manifest claims post-upload decode")
    require(release.get("visibilityChanged") is False, "dry-run manifest claims visibility changed")


def _validate_user_approval(metadata: dict, label: str) -> None:
    require(metadata.get("userApproved") is True, f"{label} does not record exact-V2.1 user approval")
    require(metadata.get("userApproval") == USER_APPROVAL, f"{label} user approval identity or scope mismatch")


def _validate_pending_operations(rows: object) -> None:
    require(isinstance(rows, list), "pending operations must be a list")
    operations = {}
    for row in rows:
        require(isinstance(row, dict), "malformed pending operations row")
        identifier = row.get("id")
        require(isinstance(identifier, str) and identifier not in operations, "duplicate or missing pending operations id")
        require(row.get("status") == "PENDING", f"pending operation is not pending: {identifier}")
        require(isinstance(row.get("operation"), str) and row["operation"], f"pending operation has no action: {identifier}")
        operations[identifier] = row
    require(set(operations) == REQUIRED_PENDING_OPERATION_IDS, "required pending operations inventory mismatch")


def _validate_local_preflight_summary(verification: dict, member_count: int) -> None:
    preflight = verification.get("currentPreflight", {})
    require(isinstance(preflight, dict), "current preflight summary must be an object")
    for key in ("masterIdentity", "ffprobe", "sourceArchiveCrcAndReadback", "publicPathAndCredentialScan"):
        require(preflight.get(key) == "PASS", f"local preflight check is not PASS: {key}")
    subtitles = preflight.get("subtitles")
    require(isinstance(subtitles, dict) and subtitles.get("status") == "PASS", "local subtitle validation is not PASS")
    decode = preflight.get("fullDecode", {})
    require(isinstance(decode, dict) and decode.get("status") == "PASS", "local full decode is not PASS")
    require(
        decode.get("scope") == "complete-local-master-audio-and-video-decode",
        "local full decode scope mismatch",
    )
    require(
        isinstance(decode.get("stderrBytes"), int) and not isinstance(decode["stderrBytes"], bool)
        and decode["stderrBytes"] == 0,
        "local full decode error output is not empty",
    )
    require(preflight.get("sourceArchiveMembers") == member_count, "verification source member count mismatch")


def verify_public_release_restore(
    bundle_dir: Path,
    output_dir: Path,
    *,
    documentation_root: Path | None = None,
    expected_source_head: str = EXPECTED_SOURCE_HEAD,
) -> dict:
    """Copy, unpack, and verify a local six-asset bundle in a fresh directory."""
    bundle_dir = Path(bundle_dir).expanduser().resolve()
    output_dir = Path(output_dir).expanduser().absolute()
    check_output_available(output_dir)
    require(bundle_dir.is_dir(), f"bundle directory is missing: {bundle_dir}")
    require(re.fullmatch(r"[0-9a-f]{40}", expected_source_head), "expected source HEAD must be a full lowercase SHA-1")
    output_dir.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f".{output_dir.name}.tmp-", dir=output_dir.parent))
    try:
        plan = load_json(bundle_dir / "local-release-plan.json")
        require(plan.get("sourceHead") == expected_source_head, "local plan source HEAD mismatch")
        for metadata in (plan,):
            require(metadata.get("scope") == "local-dry-run-not-a-release", "local plan is not a dry run")
            require(metadata.get("status") == HOLD_STATUS, "local plan is not in the held state")
        _validate_user_approval(plan, "local plan")
        _validate_pending_operations(plan.get("pendingOperations"))
        local_inputs = plan.get("localInputs", {})
        require(isinstance(local_inputs, dict), "localInputs must be an object when present")
        ignored_input_keys = sorted(local_inputs)

        source_assets = bundle_dir / "assets"
        require(source_assets.is_dir(), "bundle assets directory is missing")
        source_paths = {path.name: path for path in source_assets.iterdir()}
        require(set(source_paths) == set(EXPECTED_ASSET_NAMES), "bundle must contain exactly the six expected assets")
        for name, path in source_paths.items():
            require(path.is_file() and not path.is_symlink(), f"bundle asset is not a regular file: {name}")

        restored_assets = staging / "assets"
        restored_assets.mkdir()
        for name in EXPECTED_ASSET_NAMES:
            shutil.copyfile(source_paths[name], restored_assets / name)
        actual = {name: descriptor(name, restored_assets / name) for name in EXPECTED_ASSET_NAMES}
        planned = descriptor_map(plan.get("assets"))
        require(set(planned) == set(EXPECTED_ASSET_NAMES), "local plan asset inventory mismatch")
        for name in EXPECTED_ASSET_NAMES:
            require(actual[name]["bytes"] == planned[name]["bytes"], f"asset size mismatch: {name}")
            require(actual[name]["sha256"] == planned[name]["sha256"], f"asset SHA-256 mismatch: {name}")

        public_manifest = load_json(restored_assets / MANIFEST_ASSET_NAME)
        require(public_manifest.get("sourceHead") == expected_source_head, "public manifest source HEAD mismatch")
        require(public_manifest.get("scope") == "local-dry-run-not-a-release", "public manifest is not a dry run")
        require(public_manifest.get("status") == HOLD_STATUS, "public manifest is not held")
        _validate_user_approval(public_manifest, "public manifest")
        listed = descriptor_map(public_manifest.get("assets"))
        require(set(listed) == set(PUBLIC_LISTED_ASSET_NAMES), "public manifest asset inventory mismatch")
        for name in PUBLIC_LISTED_ASSET_NAMES:
            require(listed[name]["bytes"] == actual[name]["bytes"] and listed[name]["sha256"] == actual[name]["sha256"],
                    f"public manifest asset mismatch: {name}")
        master = public_manifest.get("master", {})
        require(master.get("bytes") == actual[MASTER_ASSET_NAME]["bytes"] and
                master.get("sha256") == actual[MASTER_ASSET_NAME]["sha256"], "public manifest master identity mismatch")

        source_archive = public_manifest.get("sourceArchive")
        require(isinstance(source_archive, dict), "public manifest source archive is missing")
        require(source_archive == plan.get("sourceArchive"), "local/public source archive manifests differ")
        require(source_archive.get("name") == SOURCE_ASSET_NAME, "unexpected source archive asset name")
        require(source_archive.get("dryRun") is True and source_archive.get("rebuildRequiredAtFinalHead") is True,
                "source archive must remain a dry run requiring final-HEAD rebuild")
        require(source_archive.get("deterministicTimestamp") == "1980-01-01T00:00:00Z",
                "unexpected source archive timestamp metadata")
        source_members = source_archive.get("members")
        require(isinstance(source_members, list), "source archive members must be a list")
        require(all(isinstance(row, dict) for row in source_members), "malformed source member record")
        require(
            len(source_members) == len(EXPECTED_SOURCE_MEMBER_PATHS)
            and {row.get("path") for row in source_members} == EXPECTED_SOURCE_MEMBER_PATHS,
            "source archive inventory differs from the reviewed fifteen members",
        )
        require(source_archive.get("memberCount") == len(source_members),
                "source archive member count mismatch")
        release = public_manifest.get("release", {})
        _validate_release_state(release)
        require(release == plan.get("release"), "local/public Release states differ")

        readback = plan.get("assetApiReadbackChecklist")
        require(isinstance(readback, list), "asset API readback checklist is missing")
        readback_by_name = {}
        for row in readback:
            require(isinstance(row, dict) and isinstance(row.get("asset"), str), "malformed readback checklist row")
            require(row["asset"] not in readback_by_name, "duplicate readback checklist asset")
            readback_by_name[row["asset"]] = row
        require(set(readback_by_name) == set(EXPECTED_ASSET_NAMES), "readback checklist inventory mismatch")
        for name, row in readback_by_name.items():
            require(row.get("status") == "PENDING", f"asset readback is not pending: {name}")
            require(row.get("expectedBytes") == actual[name]["bytes"] and
                    row.get("expectedSha256") == actual[name]["sha256"], f"readback identity mismatch: {name}")

        verification = load_json(restored_assets / VERIFICATION_ASSET_NAME)
        require(verification.get("scope") == "minimal-public-summary-of-local-preflight", "unexpected verification scope")
        require(verification.get("status") == HOLD_STATUS, "verification summary is not held")
        _validate_user_approval(verification, "verification summary")
        require(verification.get("pendingOperations") == public_manifest.get("pendingOperations") == plan.get("pendingOperations"),
                "pending operation manifests differ")
        _validate_local_preflight_summary(verification, source_archive["memberCount"])
        observed_master = verification.get("observedMaster", {})
        require(isinstance(observed_master, dict), "observed master metadata must be an object")
        require(all(master.get(key) == value for key, value in observed_master.items()),
                "observed master metadata differs from public manifest")

        archive_report = restore_source_archive(
            restored_assets / SOURCE_ASSET_NAME,
            staging / "source",
            source_members,
        )
        archive_report.update({
            "name": SOURCE_ASSET_NAME,
            "bytes": actual[SOURCE_ASSET_NAME]["bytes"],
            "sha256": actual[SOURCE_ASSET_NAME]["sha256"],
        })
        static_report = verify_restored_tree(staging / "source")
        documentation = (verify_documentation_links(Path(documentation_root).expanduser().resolve())
                         if documentation_root is not None else
                         {"status": "NOT_REQUESTED", "networkUsed": False, "remoteAvailabilityClaimed": False})
        report = {
            "schemaVersion": 1,
            "scope": "independent-local-restore-and-static-verification",
            "status": "PASS",
            "sourceHead": expected_source_head,
            "restoredAssetDirectory": "assets",
            "restoredSourceDirectory": "source",
            "ignoredLocalInputKeys": ignored_input_keys,
            "authorInputPathsRead": False,
            "assets": {"status": "PASS", "count": len(actual),
                       "members": [actual[name] for name in EXPECTED_ASSET_NAMES]},
            "sourceArchive": archive_report,
            "staticChecks": static_report,
            "documentation": documentation,
            "release": {
                "repository": RELEASE_REPOSITORY,
                "tag": RELEASE_TAG,
                "stableUrl": FINAL_RELEASE_URL,
                "created": False,
                "assetApiReadback": "PENDING",
                "anonymousVerification": "PENDING",
                "remoteAvailabilityClaimed": False,
                "networkUsed": False,
            },
            "notPerformed": [
                "build or full test suite",
                "browser or media rendering/decoding",
                "network, Release, visibility, push, or other external mutation",
                "final integrated HEAD rebuild/reaudit",
            ],
        }
        write_json(staging / "restore-report.json", report)
        check_output_available(output_dir)
        if output_dir.exists():
            output_dir.rmdir()
        os.replace(staging, output_dir)
        staging = None
        return report
    finally:
        if staging is not None:
            shutil.rmtree(staging)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path, required=True, help="dry-run directory containing assets/ and local-release-plan.json")
    parser.add_argument("--output-dir", type=Path, required=True, help="new or empty independent restore directory")
    parser.add_argument("--documentation-root", type=Path, help="repository root for static README/Release-link checks")
    parser.add_argument("--expected-source-head", default=EXPECTED_SOURCE_HEAD, help="exact source commit recorded by the bundle")
    return parser


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        report = verify_public_release_restore(
            args.bundle,
            args.output_dir,
            documentation_root=args.documentation_root,
            expected_source_head=args.expected_source_head,
        )
    except (RestoreVerificationError, OSError, zipfile.BadZipFile) as error:
        parser.exit(1, f"restore verification failed: {error}\n")
    print(f"status: {report['status']}")
    print(f"sourceHead: {report['sourceHead']}")
    print(f"assets: {report['assets']['count']} exact byte/SHA-256 matches")
    print(f"source members: {report['sourceArchive']['memberCount']} safe CRC/byte/SHA-256 matches")
    print(f"static local links: {report['staticChecks']['localLinkCount']}")
    print("remote Release availability: NOT CHECKED (no network used)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
