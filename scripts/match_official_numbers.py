"""Attach official TTU building numbers (from Resources/T_LBB01.pdf) to OSM building footprints.

Method
1. Read every word on the (vector) official campus map with its position.
2. Georeference the map with an affine transform fitted on control points: number labels of
   unambiguous landmark buildings <-> the centroid of the corresponding OSM footprint.
   Outliers are rejected iteratively; residuals are reported.
3. Project every number label into lon/lat. A number is assigned to the OSM building that
   contains the label point (or the nearest one within a small tolerance).
4. The map words printed next to each number are compared with the OSM name. Results are
   graded high / medium / low. Only high and medium are used as "verified official numbers";
   low results are written to the report for manual review.

Writes data/processed/official_numbers.json and data/reports/official_number_matching.md
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

import numpy as np
import pymupdf
from shapely.geometry import Point
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).parent))
from common import (  # noqa: E402
    PROCESSED, REPORTS, RESOURCES, element_polygon, load_osm_elements, local_polygon, osm_key,
    save_json, to_lonlat,
)

NUM_RE = re.compile(r"^(NC|NI)?\d{3,4}$")

# Control points: official number -> OSM name (must be a unique OSM building name).
CONTROL = {
    "0010": "Student Union",
    "0205": "Texas Tech University Library",
    "0390": "United Supermarkets Arena",
    "0012": "Holden Hall",
    "0002": "Administration Building",
    "0274": "Texas Tech School of Law",
    "0005": "Chemistry Building",
    "0245": "Museum of Texas Tech University",
    "0343": "Student Recreation Center",
    "0026": "McKenzie-Merket Alumni Center",
    "0408": "Sports Performance Center",
    "0001": "Human Sciences Building",
    "0028": "Drane Hall",
    "0265": "Coleman Residence Hall",
    "0379": "Bayer Plant Science Building",
    "1000": None,  # filled below only if a unique name exists
    "0004": "Electrical and Computer Engineering",
    "0385": "International Cultural Center",
    "0420": "Student Wellness Center",
    "0230": "Psychology Building",
    "0477": "West Village Residence Hall A",
    "0272": "Architecture Building",
    "0405": None,
}

STOP = {"HALL", "BUILDING", "CENTER", "THE", "OF", "AND", "&", "TTU", "TEXAS", "TECH", "UNIVERSITY", "BLDG.", "E.S."}


def norm_tokens(s: str) -> set[str]:
    toks = re.split(r"[^A-Z0-9]+", s.upper())
    return {t for t in toks if len(t) > 2 and t not in STOP}


def main():
    page = pymupdf.open(RESOURCES / "T_LBB01.pdf")[0]
    M = page.rotation_matrix
    words = []
    for w in page.get_text("words"):
        r = pymupdf.Rect(w[:4]) * M
        words.append(((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, w[4], r))
    labels = [(x, y, t) for x, y, t, _ in words if NUM_RE.match(t)]
    text_words = [(x, y, t) for x, y, t, _ in words if not NUM_RE.match(t)]

    # OSM buildings
    blds = []
    for e in load_osm_elements():
        if "building" in e.get("tags", {}) and e["type"] in ("way", "relation"):
            p = element_polygon(e)
            if p is not None and not p.is_empty:
                blds.append((e, local_polygon(p)))
    by_name = {}
    for e, p in blds:
        n = e["tags"].get("name")
        if n:
            by_name.setdefault(n, []).append(p)

    lab = {}
    for x, y, t in labels:
        lab.setdefault(t, []).append((x, y))

    src, dst, cp_names = [], [], []
    for num, name in CONTROL.items():
        if not name or num not in lab or len(lab[num]) != 1 or len(by_name.get(name, [])) != 1:
            continue
        src.append(lab[num][0])
        dst.append(by_name[name][0].centroid.coords[0])
        cp_names.append((num, name))
    src, dst = np.array(src, float), np.array(dst, float)

    keep = np.ones(len(src), bool)
    for _ in range(4):
        X = np.hstack([src[keep], np.ones((keep.sum(), 1))])
        A, *_ = np.linalg.lstsq(X, dst[keep], rcond=None)
        res = np.linalg.norm(np.hstack([src, np.ones((len(src), 1))]) @ A - dst, axis=1)
        thr = max(25.0, 3 * np.median(res[keep]))
        new_keep = res < thr
        if (new_keep == keep).all():
            break
        keep = new_keep

    def proj(x, y):
        v = np.array([x, y, 1.0]) @ A
        return float(v[0]), float(v[1])

    tree = STRtree([p for _, p in blds])
    out, rows = {}, []
    # Refinement: refit the affine on every label whose printed name agrees with the OSM name of the
    # footprint it lands in/near (many more control points than the hand-picked set).
    for _ in range(3):
        s2, d2 = [], []
        for x, y, num in labels:
            words_near = [t for wx, wy, t in text_words if abs(wx - x) < 45 and -60 < (wy - y) < 5]
            pt = Point(*proj(x, y))
            cand = [int(j) for j in tree.query(pt.buffer(25))]
            for j in cand:
                n = blds[j][0]["tags"].get("name", "")
                if n and len(by_name.get(n, [])) == 1 and norm_tokens(" ".join(words_near)) & norm_tokens(n) and blds[j][1].area < 15000:
                    s2.append((x, y)); d2.append(blds[j][1].centroid.coords[0]); break
        s2, d2 = np.array(s2), np.array(d2)
        X = np.hstack([s2, np.ones((len(s2), 1))])
        A2, *_ = np.linalg.lstsq(X, d2, rcond=None)
        r2 = np.linalg.norm(X @ A2 - d2, axis=1)
        ok = r2 < max(20.0, 2.5 * np.median(r2))
        A, *_ = np.linalg.lstsq(X[ok], d2[ok], rcond=None)
        res = np.linalg.norm(X[ok] @ A - d2[ok], axis=1)
        keep = np.ones(len(res), bool)

    for x, y, num in labels:
        # gather nearby words on the map (the printed name), within ~70pt
        near = sorted(
            [(abs(wx - x) + abs(wy - y), t) for wx, wy, t in text_words if abs(wx - x) < 45 and -60 < (wy - y) < 5],
        )
        label_text = " ".join(t for _, t in near[:8])
        px, py = proj(x, y)
        pt = Point(px, py)
        cand = [int(j) for j in tree.query(pt.buffer(12))]
        containing = [j for j in cand if blds[j][1].contains(pt)]
        method = None
        if containing:
            j = min(containing, key=lambda k: blds[k][1].area)
            method = "label inside footprint"
            dist = 0.0
        elif cand:
            j = min(cand, key=lambda k: blds[k][1].distance(pt))
            dist = blds[j][1].distance(pt)
            method = f"nearest footprint ({dist:.0f} m)"
        else:
            j = None
            dist = None
        osm_name = blds[j][0]["tags"].get("name", "") if j is not None else ""
        overlap = norm_tokens(label_text) & norm_tokens(osm_name)
        if j is None:
            conf = "unmatched"
        elif containing and overlap:
            conf = "high"
        elif containing or (overlap and dist is not None and dist < 8):
            conf = "medium"
        else:
            conf = "low"
        rec = {
            "number": num, "map_label_words": label_text, "osm_id": osm_key(blds[j][0]) if j is not None else None,
            "osm_name": osm_name, "method": method, "name_token_overlap": sorted(overlap), "confidence": conf,
            "lonlat": [round(v, 6) for v in to_lonlat(px, py)],
        }
        rows.append(rec)

    # A building may contain several numbers (e.g. combined halls) -> keep all.
    for r in rows:
        if r["confidence"] in ("high", "medium") and r["osm_id"]:
            out.setdefault(r["osm_id"], []).append({"number": r["number"], "confidence": r["confidence"], "map_label_words": r["map_label_words"]})

    save_json(PROCESSED / "official_numbers.json", {
        "source": "Resources/T_LBB01.pdf (TTU Operations Division, Planning & Administration, TTU Main Campus map, revision 29-Jan-2018)",
        "method": "affine georeference + point-in-footprint; see scripts/match_official_numbers.py",
        "georeference": {"control_points_used": int(keep.sum()), "control_points_total": len(src),
                         "residual_m_median": round(float(np.median(res[keep])), 1), "residual_m_max_kept": round(float(res[keep].max()), 1)},
        "by_osm_id": out, "all_labels": rows,
    })

    cnt = {c: sum(r["confidence"] == c for r in rows) for c in ("high", "medium", "low", "unmatched")}
    md = ["# Official TTU building numbers -> OSM footprints", "",
          "Source: `Resources/T_LBB01.pdf` (TTU Main Campus map, Operations Division, revision 29 Jan 2018).", "",
          f"Georeference: affine fit, {int(keep.sum())}/{len(src)} control points kept, median residual "
          f"{np.median(res[keep]):.1f} m, max {res[keep].max():.1f} m.", "",
          f"Number labels found: {len(rows)} — high {cnt['high']}, medium {cnt['medium']}, low {cnt['low']}, unmatched {cnt['unmatched']}.", "",
          "High = label inside the footprint **and** the printed name shares a word with the OSM name.",
          "Medium = label inside the footprint (name not comparable), or name agrees and label within 8 m.",
          "Low/unmatched are **not used** — they are listed for manual review.", "",
          "Seed control points (hand-picked landmarks): " + ", ".join(f"{n} {nm}" for n, nm in cp_names)
          + ". The fit is then refined on every label whose printed name agrees with the OSM name.", "",
          "| No. | Map label words | OSM id | OSM name | Method | Confidence |", "|---|---|---|---|---|---|"]
    for r in sorted(rows, key=lambda r: ({"high": 0, "medium": 1, "low": 2, "unmatched": 3}[r["confidence"]], r["number"])):
        md.append(f"| {r['number']} | {r['map_label_words'][:60]} | {r['osm_id'] or ''} | {r['osm_name']} | {r['method'] or ''} | {r['confidence']} |")
    (REPORTS / "official_number_matching.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print(cnt, "residual median", round(float(np.median(res[keep])), 1), "kept", int(keep.sum()), "/", len(src))


if __name__ == "__main__":
    main()
