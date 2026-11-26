"""Almanac bibliography with checksums of the immutable task-supplied cache."""

import hashlib

from ..core.paths import RAW
from ..core.store import load_interim_payload, write_web
from ..sources import SOURCES

REQUIRES = []
PRODUCES = ["sources.json"]
RUN_LAST = True


def build():
    out = []
    for source in SOURCES:
        payload = load_interim_payload(source.id)
        files = []
        for name in payload.get("files", []):
            path = RAW / name
            body = path.read_bytes()
            files.append({
                "file": name, "url": source.info.homepage, "retrieved": None,
                "retrieval_provenance": "任务提供的离线缓存；原始取得时间未记录",
                "sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body),
            })
        out.append({**source.info.to_dict(), "vintage": payload.get("vintage"), "files": files})
    write_web("sources.json", out)
