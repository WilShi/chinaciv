"""Verify original cached bytes against their recorded immutable manifest."""

import hashlib

from ..core.fetch import read_manifest
from ..core.paths import CACHE


def verify(source_id, filename):
    path = CACHE / source_id / filename
    entry = read_manifest(source_id).get(filename)
    if not entry or not path.is_file():
        raise FileNotFoundError(f"cache/manifest missing: {source_id}/{filename}")
    body = path.read_bytes()
    if len(body) != entry["bytes"] or hashlib.sha256(body).hexdigest() != entry["sha256"]:
        raise ValueError(f"cache/manifest mismatch: {source_id}/{filename}")
    return path, entry
