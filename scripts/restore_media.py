#!/usr/bin/env python3
"""Restore and verify ChinaCiv's private-Release media using only stdlib."""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import hashlib
import os
from pathlib import Path
import tempfile
import urllib.error
import urllib.request
from urllib.parse import urlsplit


REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MEDIA_DIR = REPOSITORY_ROOT / "docs" / "media"
RELEASE_TAG = "chinaciv-media-v1"
RELEASE_BASE_URL = (
    "https://github.com/WilShi/chinaciv/releases/download/"
    f"{RELEASE_TAG}/"
)
TOKEN_ENV_VARS = ("CHINACIV_RELEASE_TOKEN", "GITHUB_TOKEN", "GH_TOKEN")
CHUNK_SIZE = 1024 * 1024
TIMEOUT_SECONDS = 60


class RestoreError(RuntimeError):
    """A media file or downloaded response failed the release contract."""


@dataclass(frozen=True)
class MediaAsset:
    name: str
    bytes: int
    sha256: str
    asset_id: int
    release_tag: str = RELEASE_TAG

    @property
    def url(self) -> str:
        return (
            "https://github.com/WilShi/chinaciv/releases/download/"
            f"{self.release_tag}/{self.name}"
        )

    @property
    def api_url(self) -> str:
        """Private assets require the API; Bearer auth on the web URL returns 404."""
        return (
            "https://api.github.com/repos/WilShi/chinaciv/releases/assets/"
            f"{self.asset_id}"
        )


ASSETS = (
    MediaAsset(
        name="chinaciv-trailer-1080p.mp4",
        bytes=9_251_746,
        sha256="14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c",
        asset_id=817212554,
    ),
    MediaAsset(
        name="chinaciv-preview.gif",
        bytes=2_715_150,
        sha256="c1510053358992536dc6380e604d5342823b04257bc82fb0907e30ce03d54db4",
        asset_id=817213022,
    )
)
ASSETS_BY_NAME = {asset.name: asset for asset in ASSETS}


def _path_exists(path: Path) -> bool:
    """Include broken symlinks in the no-silent-overwrite guard."""
    return path.exists() or path.is_symlink()


def _measure(path: Path) -> tuple[int, str]:
    digest = hashlib.sha256()
    size = 0
    with path.open("rb") as stream:
        while chunk := stream.read(CHUNK_SIZE):
            size += len(chunk)
            digest.update(chunk)
    return size, digest.hexdigest()


def matches_asset(path: Path, asset: MediaAsset) -> bool:
    if not path.is_file():
        return False
    try:
        size, sha256 = _measure(path)
    except (FileNotFoundError, IsADirectoryError):
        return False
    return size == asset.bytes and sha256 == asset.sha256


def _origin(url: str) -> tuple[str, str | None, int | None]:
    parsed = urlsplit(url)
    scheme = parsed.scheme.lower()
    port = parsed.port
    if port is None:
        port = 443 if scheme == "https" else 80 if scheme == "http" else None
    return scheme, parsed.hostname, port


class ReleaseRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Follow redirects without forwarding release credentials to a new origin."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        redirected = super().redirect_request(req, fp, code, msg, headers, newurl)
        if redirected is not None and _origin(req.full_url) != _origin(newurl):
            redirected.remove_header("Authorization")
        return redirected


def token_from_environment(environ=None) -> str | None:
    """Read a private-Release token without accepting it on the command line."""
    environ = os.environ if environ is None else environ
    for name in TOKEN_ENV_VARS:
        token = environ.get(name)
        if token:
            return token
    return None


def _request(asset: MediaAsset, token: str | None) -> urllib.request.Request:
    headers = {
        "Accept": "application/octet-stream",
        "User-Agent": "ChinaCiv-media-restore/1",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return urllib.request.Request(asset.api_url, headers=headers)


def restore_asset(
    asset: MediaAsset,
    media_dir: Path = DEFAULT_MEDIA_DIR,
    *,
    force: bool = False,
    token: str | None = None,
    opener=None,
) -> str:
    """Return ``verified`` or ``restored``; never replace with unchecked bytes."""
    media_dir = Path(media_dir)
    target = media_dir / asset.name

    if _path_exists(target):
        if matches_asset(target, asset):
            return "verified"
        if not force:
            raise RestoreError(
                f"{target}: existing file does not match expected size/SHA-256; "
                "refusing to overwrite without --force"
            )

    media_dir.mkdir(parents=True, exist_ok=True)
    if opener is None:
        opener = urllib.request.build_opener(ReleaseRedirectHandler())

    temporary_path = None
    try:
        request = _request(asset, token)
        with opener.open(request, timeout=TIMEOUT_SECONDS) as response:
            with tempfile.NamedTemporaryFile(
                mode="wb",
                prefix=f".{asset.name}.",
                suffix=".tmp",
                dir=media_dir,
                delete=False,
            ) as temporary:
                temporary_path = Path(temporary.name)
                digest = hashlib.sha256()
                size = 0
                while chunk := response.read(CHUNK_SIZE):
                    size += len(chunk)
                    if size > asset.bytes:
                        raise RestoreError(
                            f"{asset.name}: expected {asset.bytes} bytes; "
                            "download exceeded the expected size"
                        )
                    digest.update(chunk)
                    temporary.write(chunk)
                temporary.flush()
                os.fsync(temporary.fileno())

        if size != asset.bytes:
            raise RestoreError(
                f"{asset.name}: expected {asset.bytes} bytes, received {size}"
            )
        actual_sha256 = digest.hexdigest()
        if actual_sha256 != asset.sha256:
            raise RestoreError(
                f"{asset.name}: SHA-256 mismatch; expected {asset.sha256}, "
                f"received {actual_sha256}"
            )

        # Do not overwrite a file created concurrently while an unforced download
        # was in flight. A concurrently restored valid file is already success.
        if not force and _path_exists(target):
            if matches_asset(target, asset):
                return "verified"
            raise RestoreError(
                f"{target}: a mismatched file appeared during download; "
                "refusing to overwrite without --force"
            )

        os.chmod(temporary_path, 0o644)
        os.replace(temporary_path, target)
        temporary_path = None
        return "restored"
    finally:
        if temporary_path is not None:
            try:
                temporary_path.unlink()
            except FileNotFoundError:
                pass


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Restore ChinaCiv media from the tagged private Release and verify "
            "exact byte counts and SHA-256 hashes before atomic replacement."
        )
    )
    parser.add_argument(
        "--asset",
        action="append",
        choices=tuple(ASSETS_BY_NAME),
        help="restore only this asset (repeatable; default: both assets)",
    )
    parser.add_argument(
        "--media-dir",
        type=Path,
        default=DEFAULT_MEDIA_DIR,
        help=f"local media directory (default: {DEFAULT_MEDIA_DIR})",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="explicitly permit replacing an existing mismatched file",
    )
    return parser


def main(argv=None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    selected = args.asset or list(ASSETS_BY_NAME)
    token = token_from_environment()
    opener = urllib.request.build_opener(ReleaseRedirectHandler())

    try:
        for name in selected:
            asset = ASSETS_BY_NAME[name]
            status = restore_asset(
                asset,
                args.media_dir,
                force=args.force,
                token=token,
                opener=opener,
            )
            print(f"{status}: {args.media_dir / name} ({asset.bytes} bytes; sha256={asset.sha256})")
    except (RestoreError, OSError, urllib.error.URLError) as error:
        # URLs and request headers (including Authorization) are never printed.
        parser.exit(1, f"restore failed: {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
