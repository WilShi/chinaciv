#!/usr/bin/env python3
"""Secret-safe publication HEAD reaudit: tree, history, credentials, sizes, media.

Read-only with respect to the repository and the remote. Streams every object
in the local object store once, scans blobs for credential-like material, and
writes one evidence JSON into a new output directory. Standard library only.

Status semantics:
- BLOCK: a non-synthetic credential candidate, a forbidden tracked input, or a
  tracked file above the hard size limit was found. Publication must stop.
- PASS: no blocking finding. Synthetic-looking candidates and large tracked
  files are listed for explicit review; they are not silently discarded.
"""

from __future__ import annotations

import argparse
import heapq
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

CREDENTIAL_PATTERNS: tuple[tuple[str, re.Pattern[bytes]], ...] = (
    ("github_fine_grained_pat", re.compile(rb"github_pat_[A-Za-z0-9_]{20,}")),
    ("github_classic_token", re.compile(rb"\bgh[pousr]_[A-Za-z0-9]{20,}")),
    ("private_key_block", re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----")),
    ("bearer_token", re.compile(rb"(?i)\bbearer\s+[A-Za-z0-9._~+/=-]{20,}")),
    ("assigned_secret", re.compile(rb"(?i)\b(?:token|password|passwd|secret|api[_-]?key|access[_-]?key)\b\s*[:=]\s*['\"]?(?=[A-Za-z0-9_\-./+=]*\d)[A-Za-z0-9_\-./+=]{16,}")),
    ("aws_access_key_id", re.compile(rb"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("signed_url_parameter", re.compile(rb"(?i)(?:X-Amz-Signature=[a-f0-9]{32,}|[?&]signature=[a-f0-9]{32,})")),
)
SYNTHETIC_HINT = re.compile(rb"(?i)synthetic|example|dummy|fake|fixture|redacted|placeholder|sample|test|leak|forbidden|assertNot|credential|pattern")
HARD_SIZE_LIMIT = 100 * 1024 * 1024
REVIEW_SIZE_LIMIT = 5 * 1024 * 1024
IMAGE_SUFFIXES = (".jpg", ".jpeg", ".png")


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def git(repo: Path, *args: str) -> str:
    completed = subprocess.run(
        ["git", *args], cwd=repo, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=600
    )
    if completed.returncode != 0:
        raise RuntimeError(f"git {' '.join(args[:2])} failed: {completed.stderr.strip()[:400]}")
    return completed.stdout


def redact_context(blob: bytes, start: int, end: int) -> str:
    lo = max(0, start - 48)
    hi = min(len(blob), end + 48)
    window = blob[lo:hi]
    masked = window[: start - lo] + b"[REDACTED]" + window[end - lo:]
    for _, pattern in CREDENTIAL_PATTERNS:
        masked = pattern.sub(b"[REDACTED]", masked)
    text = masked.decode("utf-8", errors="replace")
    return text.replace("\n", "\\n").replace("\r", "\\r")[:220]


def scan_blob(oid: str, blob: bytes) -> list[dict[str, Any]]:
    findings: list[dict[str, Any]] = []
    for name, pattern in CREDENTIAL_PATTERNS:
        for match in pattern.finditer(blob):
            start, end = match.span()
            window = blob[max(0, start - 400):min(len(blob), end + 400)]
            findings.append({
                "pattern": name,
                "object": oid,
                "offset": start,
                "syntheticHint": bool(SYNTHETIC_HINT.search(window)),
                "context": redact_context(blob, start, end),
            })
    return findings


def tree_inventory(repo: Path, head: str) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []
    for line in git(repo, "ls-tree", "-r", "-l", head).splitlines():
        meta, _, path = line.partition("\t")
        parts = meta.split()
        if len(parts) < 4 or parts[1] != "blob":
            continue
        size = int(parts[3]) if parts[3].isdigit() else 0
        entries.append({"path": path, "object": parts[2], "bytes": size})
    return entries


def boundary_findings(tree: list[dict[str, Any]]) -> tuple[list[str], list[dict[str, Any]]]:
    violations: list[str] = []
    review: list[dict[str, Any]] = []
    for entry in tree:
        path, size = entry["path"], entry["bytes"]
        lowered = path.lower()
        components = path.split("/")
        if lowered.endswith((".tif", ".tiff")):
            violations.append(f"tracked WorldCover-style TIFF: {path}")
        if path.startswith("full/data/cache/") and lowered.endswith(IMAGE_SUFFIXES):
            violations.append(f"tracked official/cache imagery: {path}")
        if lowered.endswith(IMAGE_SUFFIXES) and any(re.match(r"(?i)(nbs|census)", part) for part in components[:-1]):
            violations.append(f"tracked official NBS/census imagery: {path}")
        if "node_modules" in components or ".venv" in components or "__pycache__" in components:
            violations.append(f"tracked local environment/test artifact: {path}")
        if size > HARD_SIZE_LIMIT:
            violations.append(f"tracked file above hard size limit ({size} bytes): {path}")
        elif size > REVIEW_SIZE_LIMIT:
            review.append({"path": path, "bytes": size})
    return violations, review


def category_counts(tree: list[dict[str, Any]]) -> dict[str, int]:
    patterns = {
        "datav_geometry_and_derivatives": r"(?i)datav|china_provinces\.geojson|admin_areas\.json|counties\.json",
        "nbs_official_derivatives": r"(?i)nbs_|census_2020",
        "other_official_secondary_cache": r"(?i)caac_|mca_|moe_|mof_|mva_|double_first_class|List_of_Chinese_administrative_divisions",
        "worldcover_derivatives": r"(?i)worldcover|land_cover\.json",
        "wri_power": r"(?i)wri_power|resources\.json",
        "noaa_usgs": r"(?i)etopo|usgs|disasters\.json",
        "ourairports": r"(?i)ourairports",
        "natural_earth": r"(?i)natural_earth",
        "usaciv_reference": r"^reference/",
        "tracked_media_images": r"(?i)\.(jpe?g|png|gif)$",
    }
    counts = {name: 0 for name in patterns}
    for entry in tree:
        for name, pattern in patterns.items():
            if re.search(pattern, entry["path"]):
                counts[name] += 1
    return counts


def load_dispositions(path: Path) -> dict[tuple[str, str], dict[str, Any]]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    if raw.get("schemaVersion") != 1 or not isinstance(raw.get("entries"), list):
        raise RuntimeError("dispositions file must have schemaVersion 1 and an entries list")
    known = {name for name, _ in CREDENTIAL_PATTERNS}
    mapping: dict[tuple[str, str], dict[str, Any]] = {}
    for entry in raw["entries"]:
        oid, pattern, disp = entry.get("object"), entry.get("pattern"), entry.get("disposition")
        if not isinstance(oid, str) or not re.fullmatch(r"[0-9a-f]{40}", oid):
            raise RuntimeError("disposition object must be a full lowercase blob id")
        if pattern not in known:
            raise RuntimeError(f"unknown disposition pattern: {pattern}")
        if disp != "expired-third-party-signed-url":
            raise RuntimeError(f"unsupported disposition: {disp}")
        if not entry.get("reason"):
            raise RuntimeError("disposition requires a reason")
        key = (oid, pattern)
        if key in mapping:
            raise RuntimeError("duplicate disposition entry")
        mapping[key] = entry
    return mapping


def run_audit(repo: Path, output_dir: Path, head: str = "HEAD", dispositions_path: Path | None = None) -> dict[str, Any]:
    repo = repo.resolve()
    if output_dir.exists():
        raise RuntimeError("output directory must not already exist")
    disposition_map = load_dispositions(dispositions_path) if dispositions_path is not None else {}
    head_hash = git(repo, "rev-parse", "--verify", head).strip()
    started = utc_now()

    path_by_oid: dict[str, str] = {}
    for line in git(repo, "rev-list", "--objects", "--all").splitlines():
        oid, _, path = line.partition(" ")
        if path and oid not in path_by_oid:
            path_by_oid[oid] = path

    tree = tree_inventory(repo, head_hash)
    tree_oids = {entry["object"] for entry in tree}
    violations, review_large = boundary_findings(tree)

    candidates: list[dict[str, Any]] = []
    seen: set[tuple[str, str]] = set()
    largest: list[tuple[int, str, str]] = []
    blob_count = 0
    scanned_bytes = 0
    object_count = 0
    process = subprocess.Popen(
        ["git", "cat-file", "--batch-all-objects", "--batch"],
        cwd=repo, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    assert process.stdout is not None
    try:
        while True:
            header = process.stdout.readline()
            if not header:
                break
            parts = header.split()
            if len(parts) != 3:
                continue
            oid, kind, size_text = parts[0].decode(), parts[1].decode(), parts[2]
            size = int(size_text)
            payload = process.stdout.read(size)
            process.stdout.read(1)
            object_count += 1
            if kind != "blob":
                continue
            blob_count += 1
            scanned_bytes += size
            heapq.heappush(largest, (size, oid, path_by_oid.get(oid, "(unreachable)")))
            if len(largest) > 15:
                heapq.heappop(largest)
            for finding in scan_blob(oid, payload):
                key = (oid, finding["pattern"])
                if key in seen:
                    continue
                seen.add(key)
                finding["path"] = path_by_oid.get(oid) or next(
                    (entry["path"] for entry in tree if entry["object"] == oid), "(unknown)"
                )
                finding["inCurrentTree"] = oid in tree_oids
                candidates.append(finding)
    finally:
        process.stdout.close()
        stderr = process.stderr.read().decode("utf-8", errors="replace") if process.stderr else ""
        process.wait()
    if process.returncode != 0:
        raise RuntimeError(f"git cat-file failed: {stderr[:400]}")

    blocking_candidates: list[dict[str, Any]] = []
    review_candidates: list[dict[str, Any]] = []
    reviewed_accepted: list[dict[str, Any]] = []
    for item in candidates:
        entry = disposition_map.get((item["object"], item["pattern"]))
        if entry is not None:
            item["disposition"] = entry["disposition"]
            item["dispositionReason"] = entry["reason"]
            reviewed_accepted.append(item)
        elif item["syntheticHint"]:
            review_candidates.append(item)
        else:
            blocking_candidates.append(item)
    blockers: list[str] = []
    if blocking_candidates:
        blockers.append(f"{len(blocking_candidates)} non-synthetic credential candidate(s) in objects/history")
    blockers.extend(violations)

    media_counts = {
        "docs_media_jpg": sum(1 for e in tree if re.match(r"^docs/media/[^/]+\.jpg$", e["path"])),
        "docs_media_showcase_jpg": sum(1 for e in tree if re.match(r"^docs/media/showcase/[^/]+\.jpg$", e["path"])),
        "docs_screenshots_jpg": sum(1 for e in tree if e["path"].startswith("docs/screenshots/") and e["path"].endswith(".jpg")),
        "full_docs_screenshots_png": sum(1 for e in tree if e["path"].startswith("full/docs/screenshots/") and e["path"].endswith(".png")),
    }
    clearance_present = any(e["path"] == "docs/OWNER_PUBLICATION_CLEARANCE.md" for e in tree)

    evidence = {
        "schemaVersion": 1,
        "scope": "publication-head-reaudit",
        "head": head_hash,
        "startedAt": started,
        "completedAt": utc_now(),
        "status": "BLOCK" if blockers else "PASS",
        "blockers": blockers,
        "tree": {
            "fileCount": len(tree),
            "totalBytes": sum(e["bytes"] for e in tree),
            "largestFiles": sorted(tree, key=lambda e: -e["bytes"])[:15],
            "categoryCounts": category_counts(tree),
            "mediaCounts": media_counts,
        },
        "history": {
            "objectCount": object_count,
            "blobCount": blob_count,
            "scannedBytes": scanned_bytes,
            "largestBlobs": [
                {"bytes": size, "object": oid, "path": path} for size, oid, path in sorted(largest, reverse=True)
            ],
        },
        "boundaries": {"violations": violations, "reviewLargeFiles": review_large},
        "credentials": {
            "candidates": candidates,
            "blockingCount": len(blocking_candidates),
            "syntheticReviewCount": len(review_candidates),
            "reviewedAcceptedCount": len(reviewed_accepted),
            "dispositionsApplied": len(reviewed_accepted),
            "dispositionsUnused": len(disposition_map) - len(reviewed_accepted),
        },
        "rights": {
            "ownerClearancePresent": clearance_present,
            "sourceRedistribution": "OWNER_CLEARED" if clearance_present else "BLOCK",
            "publicMapDeployment": "BLOCK",
            "note": "Owner clearance accepts disclosed third-party risk; it is not third-party permission.",
        },
    }
    output_dir.mkdir(parents=True)
    temporary = output_dir / "evidence.json.tmp"
    temporary.write_text(json.dumps(evidence, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    temporary.replace(output_dir / "evidence.json")
    return evidence


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repository", type=Path, default=Path("."))
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--head", default="HEAD")
    parser.add_argument("--dispositions", type=Path, default=None)
    args = parser.parse_args(argv)
    evidence = run_audit(args.repository, args.output_dir, args.head, args.dispositions)
    print(f"Publication HEAD reaudit: {evidence['status']}")
    print(f"HEAD: {evidence['head']}")
    print(f"Tree files: {evidence['tree']['fileCount']}; history blobs scanned: {evidence['history']['blobCount']} ({evidence['history']['scannedBytes']} bytes)")
    print(f"Credential candidates: {evidence['credentials']['blockingCount']} blocking / {evidence['credentials']['syntheticReviewCount']} synthetic-review")
    for blocker in evidence["blockers"]:
        print(f"BLOCKER: {blocker}")
    print(f"Evidence: {args.output_dir / 'evidence.json'}")
    return 0 if evidence["status"] == "PASS" else 1


if __name__ == "__main__":
    sys.exit(main())
