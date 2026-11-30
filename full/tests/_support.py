"""Shared, explicit input gates for tests that need the full local build."""

from __future__ import annotations

import json
import os
import unittest
from pathlib import Path

from pipeline.core.paths import CACHE, INTERIM, RAW
from pipeline.sources.worldcover import worldcover_extension_dir


ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("CHINACIV_OUT", Path.cwd() / "out")).expanduser().resolve()
TRAILER = Path(os.environ.get("CHINACIV_TRAILER_MP4", ROOT.parent / "docs" / "media" / "chinaciv-trailer-1080p.mp4"))
BASELINE_SOURCES = {"datav_provinces", "natural_earth_cities", "wikipedia_gdp", "wikipedia_population"}


def requires_inputs(*requirements, reason="requires full local build"):
    """Skip only when inputs are absent; present but invalid inputs still fail.

    A requirement is a path or a tuple of alternative paths (the two WorldCover
    cache tiers).  The reason and every missing requirement appear in unittest's
    skip summary, making a clean checkout distinguishable from a full build.
    """
    normalized = []
    for requirement in requirements:
        alternatives = requirement if isinstance(requirement, (tuple, list)) else (requirement,)
        normalized.append(tuple(Path(path) for path in alternatives))
    missing = [alternatives for alternatives in normalized if not any(path.is_file() for path in alternatives)]
    detail = "; ".join(" or ".join(str(path) for path in alternatives) for alternatives in missing)
    message = f"INPUT_MISSING: {reason}" + (f": {detail}" if detail else "")
    return unittest.skipUnless(not missing, message)


def requires_files(*paths, reason="requires full local build"):
    return requires_inputs(*paths, reason=reason)


def requires_interim(*names):
    return requires_files(*(INTERIM / f"{name}.json" for name in names), reason="requires full local build interim inputs")


def requires_cache(*relative_paths):
    return requires_files(*(CACHE / relative for relative in relative_paths), reason="requires full local source cache")


def requires_worldcover(*names):
    extension = worldcover_extension_dir()
    return requires_inputs(
        *((CACHE / "worldcover_2021" / name, extension / name) for name in names),
        reason="requires full primary+extension WorldCover source pixels",
    )


def _source_requirements(source_id):
    sources = json.loads((ROOT / "web" / "data" / "sources.json").read_text(encoding="utf-8"))
    source = next(row for row in sources if row["id"] == source_id)
    extension = worldcover_extension_dir()
    requirements = []
    for row in source["files"]:
        name = row["file"]
        if source_id in BASELINE_SOURCES:
            requirements.append(RAW / name)
        elif source_id == "worldcover_2021":
            requirements.append((CACHE / source_id / name, extension / name))
        else:
            requirements.append(CACHE / source_id / name)
    return requirements


def requires_source_cache(*source_ids):
    requirements = [requirement for source_id in source_ids for requirement in _source_requirements(source_id)]
    return requires_inputs(*requirements, reason="requires full local source cache")


def requires_all_source_caches(test_item):
    sources = json.loads((ROOT / "web" / "data" / "sources.json").read_text(encoding="utf-8"))
    requirements = [requirement for source in sources for requirement in _source_requirements(source["id"])]
    return requires_inputs(*requirements, reason="requires all source cache files for checksum verification")(test_item)


def requires_full_local_build(test_item):
    sources = json.loads((ROOT / "web" / "data" / "sources.json").read_text(encoding="utf-8"))
    requirements = [requirement for source in sources for requirement in _source_requirements(source["id"])]
    # A0103 is fetched for provenance review but deliberately excluded from the
    # production statistical contract, so it is not listed in sources.json.
    requirements.append(CACHE / "nbs_census_2020" / "A0103.jpg")
    return requires_inputs(*requirements, reason="requires full local build; offline integration rebuild is not a clean-checkout test")(test_item)
