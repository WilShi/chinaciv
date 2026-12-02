"""Unified Phase 5F–5S/5U/5V/5W offline audit entry; only fixture mode accepts all."""
from __future__ import annotations
import argparse
import json
from phase5_landcover_offline_audit import STAGES, run_stage

parser = argparse.ArgumentParser()
parser.add_argument("--phase", default="5w", help=f"one of {', '.join(STAGES)}; all is fixture-only")
parser.add_argument("--fixture", action="store_true", help="deterministic in-memory audit; never invoke a build")
parser.add_argument("--json", action="store_true")
args = parser.parse_args()
phase = args.phase.lower().replace("phase", "")
if phase == "all" and not args.fixture:
    parser.error("--phase all is fixture-only; select one stage for a real offline build")
phases = list(STAGES) if phase == "all" else [phase]
if any(item not in STAGES for item in phases):
    parser.error(f"unknown phase {args.phase}")
stages = [run_stage(item, args.fixture) for item in phases]
report = {"fixture": args.fixture, "buildInvocations": 0 if args.fixture else len(stages), "stages": stages, "pass": all(row["pass"] for row in stages)}
if args.json:
    print(json.dumps(report, indent=2, sort_keys=True))
else:
    for row in stages:
        print(f"{row['phase']}: {'PASS' if row['pass'] else 'FAIL'}; fixture={args.fixture}")
raise SystemExit(0 if report["pass"] else 1)
