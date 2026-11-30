"""Well-known project directories; the task-supplied root cache is read-only."""

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
RAW = Path(os.environ.get("CHINACIV_RAW", ROOT.parent / "data" / "raw"))
CACHE = Path(os.environ.get("CHINACIV_CACHE", DATA / "cache"))
INTERIM = Path(os.environ.get("CHINACIV_INTERIM", DATA / "interim"))
WEB = ROOT / "web"
WEB_DATA = Path(os.environ.get("CHINACIV_WEB_DATA", WEB / "data"))


def worldcover_extension() -> Path:
    """External WorldCover tier directory; never serialized into browser JSON.

    The default is a sibling of the repository, so moving both trees together
    remains relocatable. An override names the actual ``worldcover_2021``
    directory (which contains TIFFs and its own manifest.json).
    """
    default = ROOT.parent.parent / "chinaciv-external-cache" / "worldcover_2021"
    return Path(os.environ.get("CHINACIV_WORLDCOVER_EXTENSION", default)).expanduser().absolute()
