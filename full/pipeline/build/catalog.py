"""Almanac bibliography with immutable root/new-cache checksums and final URLs."""

import hashlib

from ..core.fetch import read_manifest
from ..core.provenance import redact_signed_url
from ..core.paths import CACHE, RAW
from ..core.store import load_interim_payload, write_web
from ..sources import SOURCES

REQUIRES = []
PRODUCES = ["sources.json"]
RUN_LAST = True
METADATA_KEYS = ["window", "units", "vertical_datum", "crs", "rows", "source_hash", "source_hashes", "source_final_url"]


def build():
    out = []
    for source in SOURCES:
        payload = load_interim_payload(source.id)
        manifest = read_manifest(source.id)
        files = []
        resolver = getattr(source, "resolve_cache_file", None)
        for name in payload.get("files", []):
            if resolver:
                resolved = resolver(name)
                entry = resolved.entry
                file_row = {
                    "file": name, "url": redact_signed_url(entry["url"]), "final_url": redact_signed_url(entry.get("final_url")), "retrieved": entry.get("retrieved"),
                    "content_type": entry.get("content_type"),
                    "retrieval_provenance": "主缓存冻结字节并校验" if resolved.tier == "primary" else "仓库外扩展缓存冻结字节并校验",
                    "sha256": resolved.sha256, "bytes": resolved.bytes, "cache_tier": resolved.tier,
                }
                files.append(file_row)
            elif name in manifest:
                path = CACHE / source.id / name
                entry = manifest[name]
                body = path.read_bytes()
                sha = hashlib.sha256(body).hexdigest()
                if sha != entry["sha256"] or len(body) != entry["bytes"]:
                    raise ValueError(f"cache/manifest mismatch: {source.id}/{name}")
                file_row = {
                    "file": name, "url": redact_signed_url(entry["url"]), "final_url": redact_signed_url(entry.get("final_url")), "retrieved": entry.get("retrieved"),
                    "content_type": entry.get("content_type"), "retrieval_provenance": "full-version cache；原始响应字节冻结并校验",
                    "sha256": sha, "bytes": len(body),
                }
                if entry.get("reused_from_cache"):
                    file_row["reused_from_cache"] = entry["reused_from_cache"]
                    file_row["retrieval_provenance"] = f"逐字节复用 {entry['reused_from_cache']} 的冻结响应；原始取得时间未记录，哈希与字节数一致"
                files.append(file_row)
            else:
                path = RAW / name
                body = path.read_bytes()
                files.append({
                    "file": name, "url": source.info.homepage, "final_url": None, "retrieved": None,
                    "retrieval_provenance": "任务提供的离线缓存；原始取得时间未记录",
                    "sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body),
                })
        metadata = {
            key: redact_signed_url(payload["data"][key]) if isinstance(payload["data"][key], str) else payload["data"][key]
            for key in METADATA_KEYS if key in payload["data"]
        }
        out.append({**source.info.to_dict(), "vintage": payload.get("vintage"), "files": files, "metadata": metadata})
    write_web("sources.json", out)
