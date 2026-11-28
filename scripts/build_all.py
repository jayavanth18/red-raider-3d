"""Rebuild every processed dataset from data/raw + data/curated (no network access).

    .venv/Scripts/python scripts/build_all.py

Order matters: official numbers -> campus geometry -> transit -> walking graph -> places -> reports.
"""
from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STEPS = [
    "compare_campus_crusher.py",
    "match_official_numbers.py",
    "build_campus.py",
    "build_fun.py",
    "build_transit.py",
    "build_walk_graph.py",
    "build_places.py",
    "build_reports.py",
]

NEEDS = {  # steps that read the local-only Resources/ originals; their outputs are committed
    "compare_campus_crusher.py": ROOT / "Resources" / "texas-tech-u.json",
    "match_official_numbers.py": ROOT / "Resources" / "T_LBB01.pdf",
}

if __name__ == "__main__":
    for step in STEPS:
        if step in NEEDS and not NEEDS[step].exists():
            print(f"\n=== {step} skipped ({NEEDS[step].name} not present; using committed output)")
            continue
        print(f"\n=== {step}")
        r = subprocess.run([sys.executable, "-W", "ignore", str(ROOT / "scripts" / step)], cwd=ROOT)
        if r.returncode:
            sys.exit(f"{step} failed")
    shutil.copy(ROOT / "data" / "curated" / "raider_ride.json", ROOT / "public" / "data" / "raider_ride.json")
    print("\nAll data rebuilt into public/data. Run `npm run build` to bundle the site.")
