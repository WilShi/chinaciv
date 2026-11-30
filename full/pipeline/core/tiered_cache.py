"""Manifest-verified, relocatable primary/extension cache resolution.

Tier order is explicit: the first tier has priority, but every duplicate is
still hashed and checked. A healthy primary file can never hide a conflicting
or tampered extension copy. No absolute tier path is returned for serialization.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class CacheTier:
    name: str
    path: Path


@dataclass(frozen=True)
class ResolvedCacheFile:
    path: Path
    tier: str
    entry: dict
    bytes: int
    sha256: str
    present_tiers: tuple[str, ...]


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(4 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def resolve_tiered_file(filename: str, tiers: list[CacheTier] | tuple[CacheTier, ...]) -> ResolvedCacheFile:
    """Resolve one safe filename, verifying every present tier before selection.

    Each present file needs its own manifest entry with exact bytes/SHA-256.
    Duplicate files must be byte-identical. Missing files and missing manifests
    fail explicitly; resolution is local-only and therefore works offline.
    """
    relative = Path(filename)
    if not filename or relative.is_absolute() or relative.name != filename or filename in {".", ".."}:
        raise ValueError(f"cache filename must be one safe basename: {filename!r}")
    if not tiers:
        raise ValueError("at least one cache tier is required")
    names = [tier.name for tier in tiers]
    if len(set(names)) != len(names):
        raise ValueError(f"duplicate logical cache tier names: {names}")
    present = []
    for tier in tiers:
        path = tier.path / filename
        if not path.is_file():
            continue
        manifest_path = tier.path / "manifest.json"
        manifest = json.loads(manifest_path.read_text()) if manifest_path.is_file() else {}
        entry = manifest.get(filename)
        if not entry:
            raise FileNotFoundError(f"cache/manifest missing: {tier.name}/{filename}")
        size = path.stat().st_size
        actual_sha = file_sha256(path)
        if size != entry.get("bytes") or actual_sha != entry.get("sha256"):
            raise ValueError(f"cache/manifest mismatch: {tier.name}/{filename}")
        present.append((tier, path, entry, size, actual_sha))
    if not present:
        raise FileNotFoundError(f"cache file missing from all tiers ({', '.join(names)}): {filename}")
    selected = present[0]
    for tier, path, entry, size, actual_sha in present[1:]:
        if (size, actual_sha) != (selected[3], selected[4]):
            raise ValueError(
                f"duplicate cache content conflict for {filename}: "
                f"{selected[0].name}={selected[3]}/{selected[4]} vs {tier.name}={size}/{actual_sha}"
            )
    return ResolvedCacheFile(
        path=selected[1], tier=selected[0].name, entry=selected[2], bytes=selected[3], sha256=selected[4],
        present_tiers=tuple(row[0].name for row in present),
    )
