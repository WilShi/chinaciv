#!/usr/bin/env python3
"""Restore the frozen USACIV source archive from its private Release."""
from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import sys
import urllib.error
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parent))
from restore_media import (  # noqa: E402
    MediaAsset,
    ReleaseRedirectHandler,
    RestoreError,
    matches_asset,
    restore_asset,
    token_from_environment,
)
import urllib.request  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / "reference"
SOURCE_PATH = SOURCE_DIR / "usaciv-source.zip"
REFERENCE_TREE = SOURCE_DIR / "usaciv-full"
SOURCE_ASSET = MediaAsset(
    name="usaciv-source.zip",
    bytes=8_008_568,
    sha256="52b3b2c3cf189b8ceff2376c48188db7ec88634d6a0f73ae254077ed50306314",
    asset_id=817230118,
    release_tag="usaciv-source-52b3b2c3cf18",
)
UPSTREAM_LICENSE_SHA256 = "524ef04febfda81cc092c4b9fa2c7658e4f0e1f97ecec650d372344085012d22"


def verify_frozen_archive(path: Path = SOURCE_PATH, reference_tree: Path = REFERENCE_TREE) -> dict:
    """Verify exact asset identity, ZIP CRC and every frozen reference file."""
    if not matches_asset(path, SOURCE_ASSET):
        raise RestoreError(f"{path}: archive size/SHA-256 does not match the frozen source asset")
    with ZipFile(path) as archive:
        bad_member = archive.testzip()
        if bad_member is not None:
            raise RestoreError(f"{path}: ZIP CRC failure in {bad_member}")
        members = {name: archive.read(name) for name in archive.namelist() if not name.endswith("/")}
    license_hash = hashlib.sha256(members["usaciv/LICENSE"]).hexdigest()
    if license_hash != UPSTREAM_LICENSE_SHA256:
        raise RestoreError(f"{path}: upstream LICENSE hash mismatch")

    reference_files = {str(p.relative_to(reference_tree)): p for p in reference_tree.rglob("*") if p.is_file()}
    if set(members) != set(reference_files):
        missing = sorted(set(reference_files) - set(members))
        extra = sorted(set(members) - set(reference_files))
        raise RestoreError(f"{path}: frozen tree inventory mismatch; missing={missing}, extra={extra}")
    mismatches = [name for name in members if members[name] != reference_files[name].read_bytes()]
    if mismatches:
        raise RestoreError(f"{path}: frozen tree content mismatches: {mismatches[:10]}")
    return {
        "bytes": SOURCE_ASSET.bytes,
        "sha256": SOURCE_ASSET.sha256,
        "fileCount": len(members),
        "zipCrcErrors": 0,
        "exactFrozenTreeMatch": True,
        "upstreamCodeLicenseSha256": license_hash,
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Restore and verify the hash-versioned USACIV source ZIP from the private Release."
    )
    parser.add_argument("--source-dir", type=Path, default=SOURCE_DIR, help=f"archive parent directory (default: {SOURCE_DIR})")
    parser.add_argument("--reference-tree", type=Path, default=REFERENCE_TREE, help="frozen tree used for the 189-file comparison")
    parser.add_argument("--force", action="store_true", help="explicitly replace an existing mismatched archive after verification")
    return parser


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        status = restore_asset(
            SOURCE_ASSET,
            args.source_dir,
            force=args.force,
            token=token_from_environment(),
            opener=urllib.request.build_opener(ReleaseRedirectHandler()),
        )
        evidence = verify_frozen_archive(args.source_dir / SOURCE_ASSET.name, args.reference_tree)
        print(f"{status}: {args.source_dir / SOURCE_ASSET.name} ({evidence['fileCount']} files; sha256={evidence['sha256']})")
    except (RestoreError, OSError, urllib.error.URLError) as error:
        parser.exit(1, f"restore failed: {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
