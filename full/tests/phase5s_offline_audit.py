"""Run the real Phase 5S two-tier offline rebuild and immutable-input audit.

The wrapper never downloads or rerenders the trailer. Browser JSON contains only
logical tiers; this external evidence file may record the configured host path.
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

from pipeline.sources.worldcover import worldcover_extension_dir

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
OUT = Path("/home/node/.openclaw/workspace/outputs/chinaciv/progress/phase5s-offline-audit.json")
TRAILER = Path("/home/node/.openclaw/workspace/outputs/chinaciv/trailer/trailer.mp4")
EXTENSION = worldcover_extension_dir()


def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(4 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def hashes(paths):
    return {str(path): {"bytes": path.stat().st_size, "sha256": sha(path)} for path in sorted(paths)}


def snapshot():
    web = sorted((ROOT / "web" / "data").glob("*.json"))
    interim = sorted((ROOT / "data" / "interim").glob("*.json"))
    primary = sorted(path for path in (ROOT / "data" / "cache" / "worldcover_2021").iterdir() if path.is_file())
    extension = sorted(path for path in EXTENSION.iterdir() if path.is_file())
    raw = sorted(path for path in (REPO / "data" / "raw").rglob("*") if path.is_file())
    reference = sorted(path for path in (REPO / "reference").rglob("*") if path.is_file())
    return {
        "web": hashes(web), "interim": hashes(interim),
        "worldcover_primary_cache": hashes(primary), "worldcover_extension_cache": hashes(extension),
        "root_raw": hashes(raw), "reference": hashes(reference),
        "all_cache": hashes(sorted(path for path in (ROOT / "data" / "cache").rglob("*") if path.is_file())),
        "reviewed": hashes(sorted(path for path in (ROOT / "data" / "reviewed").rglob("*") if path.is_file())),
        "root_document": hashes([REPO / "docs" / "DATA_SOURCES_FULL.md"]),
        "trailer": hashes([TRAILER]),
    }


def main():
    started = datetime.now(timezone.utc).isoformat(timespec="seconds")
    before = snapshot()
    env = {**os.environ, "PYTHONUNBUFFERED": "1", "CHINACIV_WORLDCOVER_EXTENSION": str(EXTENSION)}
    completed = subprocess.run([sys.executable, "-m", "pipeline", "all", "--offline"], cwd=ROOT, env=env)
    after = snapshot()
    comparisons = {}
    for key in before:
        changed = [name for name in before[key] if before[key][name] != after[key].get(name)]
        missing = [name for name in before[key] if name not in after[key]]
        added = [name for name in after[key] if name not in before[key]]
        comparisons[key] = {"files_before": len(before[key]), "files_after": len(after[key]), "changed": changed, "missing": missing, "added": added, "identical": not changed and not missing and not added}
    result = {
        "phase": "Phase 5S", "command": "python3 -m pipeline all --offline", "startedAt": started,
        "finishedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "exitCode": completed.returncode,
        "extensionEnvironmentVariable": "CHINACIV_WORLDCOVER_EXTENSION", "extensionPathForEvidenceOnly": str(EXTENSION),
        "json_outputs": len(before["web"]) + len(before["interim"]), "comparisons": comparisons,
        "after_web_sha256": {Path(name).name: row["sha256"] for name, row in after["web"].items()},
        "after_worldcover_primary_sha256": {Path(name).name: row["sha256"] for name, row in after["worldcover_primary_cache"].items()},
        "after_worldcover_extension_sha256": {Path(name).name: row["sha256"] for name, row in after["worldcover_extension_cache"].items()},
    }
    result["pass"] = completed.returncode == 0 and all(row["identical"] for row in comparisons.values())
    OUT.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n")
    print(f"Offline two-tier hash audit: {'PASS' if result['pass'] else 'FAIL'}; {result['json_outputs']} JSON outputs; " + ", ".join(f"{key}={row['identical']}" for key, row in comparisons.items()))
    return 0 if result["pass"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
