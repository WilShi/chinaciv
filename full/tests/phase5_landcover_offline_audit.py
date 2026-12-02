"""Shared immutable offline rebuild audit for Phase 5F–5S/5U/5V/5W.

Compatibility wrappers select one stage. The fixture path uses deterministic
in-memory files and never invokes a build; a real run preserves the historical
snapshot groups, output path and two-tier Phase 5S assertions.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from _support import OUT as OUTPUT_ROOT, TRAILER

LETTERS = tuple("fghijklmnopqrsuvw")
STAGES = {
    f"5{letter}": {
        "phase": f"5{letter}", "label": f"Phase 5{letter.upper()}",
        "extended": letter in "mnopqrsuvw", "twoTier": letter in "suvw",
    }
    for letter in LETTERS
}


def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(4 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def hashes(paths):
    return {str(path): {"bytes": path.stat().st_size, "sha256": sha(path)} for path in sorted(paths)}


def snapshot(config):
    web = sorted((ROOT / "web" / "data").glob("*.json"))
    interim = sorted((ROOT / "data" / "interim").glob("*.json"))
    raw = sorted(path for path in (REPO / "data" / "raw").rglob("*") if path.is_file())
    reference = sorted(path for path in (REPO / "reference").rglob("*") if path.is_file())
    result = {
        "web": hashes(web), "interim": hashes(interim),
        "root_raw": hashes(raw), "reference": hashes(reference),
        "root_document": hashes([REPO / "docs" / "DATA_SOURCES_FULL.md"]),
        "trailer": hashes([TRAILER]),
    }
    if config["twoTier"]:
        from pipeline.sources.worldcover import worldcover_extension_dir
        extension = worldcover_extension_dir()
        result["worldcover_primary_cache"] = hashes(sorted(path for path in (ROOT / "data" / "cache" / "worldcover_2021").iterdir() if path.is_file()))
        result["worldcover_extension_cache"] = hashes(sorted(path for path in extension.iterdir() if path.is_file()))
    else:
        result["worldcover_cache"] = hashes(sorted(path for path in (ROOT / "data" / "cache" / "worldcover_2021").iterdir() if path.is_file()))
    if config["extended"]:
        result["all_cache"] = hashes(sorted(path for path in (ROOT / "data" / "cache").rglob("*") if path.is_file()))
        result["reviewed"] = hashes(sorted(path for path in (ROOT / "data" / "reviewed").rglob("*") if path.is_file()))
    return result


def compare(before, after):
    comparisons = {}
    for key in before:
        changed = [name for name in before[key] if before[key][name] != after[key].get(name)]
        missing = [name for name in before[key] if name not in after[key]]
        added = [name for name in after[key] if name not in before[key]]
        comparisons[key] = {
            "files_before": len(before[key]), "files_after": len(after[key]),
            "changed": changed, "missing": missing, "added": added,
            "identical": not changed and not missing and not added,
        }
    return comparisons


def fixture_snapshot(config):
    keys = ["web", "interim", "root_raw", "reference", "root_document", "trailer", "worldcover_extension_cache" if config["twoTier"] else "worldcover_cache"]
    if config["twoTier"]:
        keys.append("worldcover_primary_cache")
    if config["extended"]:
        keys.extend(["all_cache", "reviewed"])
    return {key: {f"fixture/{key}.json": {"bytes": len(key), "sha256": hashlib.sha256(key.encode()).hexdigest()}} for key in keys}


def run_stage(phase, fixture=False):
    config = STAGES[phase.lower()]
    if not fixture:
        required = (TRAILER, REPO / "reference" / "usaciv-source.zip")
        missing = [str(path) for path in required if not path.is_file()]
        if missing:
            raise SystemExit(
                "INPUT_MISSING: real offline audit requires restored release inputs; "
                "run python3 scripts/restore_media.py && python3 scripts/restore_upstream_source.py; "
                f"missing={missing}"
            )
    started = datetime.now(timezone.utc).isoformat(timespec="seconds")
    before = fixture_snapshot(config) if fixture else snapshot(config)
    env = {**os.environ, "PYTHONUNBUFFERED": "1"}
    extension = None
    if config["twoTier"]:
        from pipeline.sources.worldcover import worldcover_extension_dir
        extension = worldcover_extension_dir()
        env["CHINACIV_WORLDCOVER_EXTENSION"] = str(extension)
    completed = None if fixture else subprocess.run([sys.executable, "-m", "pipeline", "all", "--offline"], cwd=ROOT, env=env)
    after = fixture_snapshot(config) if fixture else snapshot(config)
    comparisons = compare(before, after)
    result = {
        "phase": config["label"], "command": "fixture(no subprocess)" if fixture else "python3 -m pipeline all --offline",
        "startedAt": started, "finishedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "exitCode": 0 if fixture else completed.returncode, "fixture": fixture,
        "json_outputs": len(before["web"]) + len(before["interim"]), "comparisons": comparisons,
        "after_web_sha256": {Path(name).name: row["sha256"] for name, row in after["web"].items()},
    }
    if config["twoTier"]:
        result["extensionEnvironmentVariable"] = "CHINACIV_WORLDCOVER_EXTENSION"
        result["extensionPathForEvidenceOnly"] = "fixture" if fixture else str(extension)
        result["after_worldcover_primary_sha256"] = {Path(name).name: row["sha256"] for name, row in after["worldcover_primary_cache"].items()}
        result["after_worldcover_extension_sha256"] = {Path(name).name: row["sha256"] for name, row in after["worldcover_extension_cache"].items()}
    elif not fixture:
        result["after_worldcover_cache_sha256"] = {Path(name).name: row["sha256"] for name, row in after["worldcover_cache"].items()}
    result["pass"] = result["exitCode"] == 0 and all(row["identical"] for row in comparisons.values())
    if not fixture:
        out = OUTPUT_ROOT / "progress" / f"phase{phase.lower()}-offline-audit.json"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(result, indent=2, sort_keys=True) + "\n")
    return result


def main(phase="5s", fixture=False):
    result = run_stage(phase, fixture)
    print(f"Offline {'fixture ' if fixture else ''}hash audit {result['phase']}: {'PASS' if result['pass'] else 'FAIL'}; {result['json_outputs']} JSON outputs")
    return 0 if result["pass"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
