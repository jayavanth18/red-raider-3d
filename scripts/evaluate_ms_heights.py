"""Evaluate Microsoft Global ML Building Footprints height estimates against OSM-tagged heights/floors.

Input  data/raw/msbf/lubbock_023103313.csv.gz  (quadkey 023103313, release 2026-02-03, ODbL)
       https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv
Output data/reports/ms_heights_evaluation.md

Result (2026-11-27): systematic under-estimation, especially of tall buildings -> NOT used in the app.
"""
from __future__ import annotations

import gzip
import json
import statistics
import sys
from pathlib import Path

from shapely.geometry import shape
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).parent))
from common import RAW, REPORTS, element_polygon, load_osm_elements, local_polygon  # noqa: E402


def main():
    ms, mh = [], []
    for line in gzip.open(RAW / "msbf" / "lubbock_023103313.csv.gz", "rt"):
        f = json.loads(line)
        c = f["geometry"]["coordinates"][0][0]
        if -101.915 < c[0] < -101.84 and 33.56 < c[1] < 33.615:
            ms.append(local_polygon(shape(f["geometry"])))
            mh.append(f["properties"].get("height", -1))
    tree = STRtree(ms)
    rows = []
    for e in load_osm_elements():
        t = e.get("tags", {})
        if e["type"] == "node" or "building" not in t:
            continue
        try:
            if t.get("height"):
                ref, kind = float(t["height"].split()[0]), "OSM height"
            elif t.get("building:levels"):
                ref, kind = float(t["building:levels"]) * 3.6 + 1, "OSM levels x 3.6 m"
            else:
                continue
        except ValueError:
            continue
        p = element_polygon(e)
        if p is None:
            continue
        lp = local_polygon(p)
        cov = wh = 0.0
        for i in tree.query(lp):
            if mh[i] is None or mh[i] <= 0:
                continue
            a = lp.intersection(ms[i]).area
            if a > 0:
                cov += a
                wh += a * mh[i]
        if lp.area and cov / lp.area > 0.3:
            rows.append((t.get("name", "(unnamed)"), kind, ref, wh / cov))
    err = [r[3] - r[2] for r in rows]
    tall = [r for r in rows if r[2] >= 15]
    low = [r for r in rows if r[2] < 15]
    md = ["# Microsoft ML building heights — evaluation", "",
          f"Compared {len(rows)} OSM buildings that have a `height` or `building:levels` tag with the area-weighted Microsoft ML height of overlapping footprints.", "",
          f"- Median error (ML − reference): **{statistics.median(err):.1f} m**; mean absolute error {statistics.mean(abs(x) for x in err):.1f} m.",
          f"- Buildings < 15 m: n={len(low)}, median absolute error {statistics.median(abs(r[3] - r[2]) for r in low):.1f} m.",
          f"- Buildings ≥ 15 m: n={len(tall)}, median absolute error {statistics.median(abs(r[3] - r[2]) for r in tall):.1f} m (strong under-estimation).", "",
          "**Decision:** not used. The estimates would make multi-storey campus buildings (e.g. the 12-storey residence towers) look 2–4 storeys high, which is less truthful than an explicit placeholder.", "",
          "| Building | Reference | Ref. m | ML m |", "|---|---|---|---|"]
    for r in sorted(rows, key=lambda r: -r[2])[:25]:
        md.append(f"| {r[0]} | {r[1]} | {r[2]:.1f} | {r[3]:.1f} |")
    (REPORTS / "ms_heights_evaluation.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n".join(md[:8]))


if __name__ == "__main__":
    main()
