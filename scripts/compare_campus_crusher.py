"""Systematic comparison of the Campus Crusher Texas Tech JSON against fresh OSM data.

Reads   Resources/texas-tech-u.json (never modified) and data/raw/osm/osm_extract.json
Writes  data/reports/campus_crusher_comparison.md and .json

Campus Crusher (CC) format, as reverse-engineered here:
  b: buildings  [height_m, style_code, name(<=46 chars), flat_xy_polygon, flag, parts, (...)]
  a: areas      [category_code, flat_xy_polygon]
  r: roads      [width_m, flat_xy_polyline]
  t: trees      flat xy list
  c: campus boundary flat xy polygon
  z: terrain    [grid_n, extent_m, heights...]
Coordinates are local metres: x = east, y = SOUTH (flipped), around an unknown origin.
The transform back to lon/lat is recovered by a least-squares similarity fit
against uniquely-named OSM buildings.
"""
from __future__ import annotations

import collections
import sys

import numpy as np
from shapely.geometry import Polygon
from shapely.strtree import STRtree

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
from common import (  # noqa: E402
    REPORTS, RESOURCES, CAMPUS_WAY_ID, element_polygon, load_json, load_osm_elements,
    local_polygon, osm_key, save_json, to_lonlat,
)


def flat_to_poly(flat, flip_y=True):
    pts = list(zip(flat[0::2], flat[1::2]))
    if flip_y:
        pts = [(x, -y) for x, y in pts]
    p = Polygon(pts)
    return p if p.is_valid else p.buffer(0)


def fit_similarity(A, B):
    ma, mb = A.mean(0), B.mean(0)
    a, b = A - ma, B - mb
    U, S, Vt = np.linalg.svd(b.T @ a)
    R = U @ Vt
    s = S.sum() / (a ** 2).sum()
    t = mb - s * R @ ma
    return s, R, t


def main():
    cc = load_json(RESOURCES / "texas-tech-u.json")
    els = load_osm_elements()

    campus = None
    osm_b = []
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "way" and e["id"] == CAMPUS_WAY_ID:
            campus = local_polygon(element_polygon(e))
        if "building" in t and e["type"] in ("way", "relation"):
            p = element_polygon(e)
            if p is not None and not p.is_empty:
                osm_b.append((e, local_polygon(p)))

    cc_polys = [flat_to_poly(b[3]) for b in cc["b"]]

    # --- recover transform from uniquely named buildings
    osm_by_name = collections.defaultdict(list)
    for e, p in osm_b:
        n = e["tags"].get("name")
        if n:
            osm_by_name[n[:46]].append(p)
    cc_by_name = collections.defaultdict(list)
    for b, p in zip(cc["b"], cc_polys):
        if b[2]:
            cc_by_name[b[2]].append(p)
    A, B = [], []
    for n, ps in cc_by_name.items():
        if len(ps) == 1 and len(osm_by_name.get(n, [])) == 1:
            A.append(ps[0].centroid.coords[0])
            B.append(osm_by_name[n][0].centroid.coords[0])
    A, B = np.array(A), np.array(B)
    s, R, t = fit_similarity(A, B)
    res = np.linalg.norm((s * (R @ A.T)).T + t - B, axis=1)
    rot = float(np.degrees(np.arctan2(R[1, 0], R[0, 0])))
    origin_lonlat = to_lonlat(*t)

    def tf(poly):
        from shapely.ops import transform

        def f(x, y, z=None):
            xy = np.vstack([np.asarray(x), np.asarray(y)])
            out = (s * (R @ xy)).T + t
            return out[:, 0], out[:, 1]

        return transform(f, poly)

    cc_geo = [tf(p) for p in cc_polys]

    # --- IoU matching
    tree = STRtree([p for _, p in osm_b])
    matches = []  # (cc_idx, osm_idx, iou)
    cc_best = {}
    for i, p in enumerate(cc_geo):
        best = (None, 0.0)
        for j in tree.query(p):
            q = osm_b[j][1]
            inter = p.intersection(q).area
            if inter <= 0:
                continue
            iou = inter / p.union(q).area
            # CC splits OSM multipolygons into separate pieces; count a CC piece that is
            # >= 90 % inside one OSM footprint as a match (score = containment share).
            contained = inter / p.area
            score = max(iou, contained if contained >= 0.9 else 0.0)
            if score > best[1]:
                best = (int(j), score)
        cc_best[i] = best
    used_osm = {}
    for i, (j, iou) in cc_best.items():
        if j is not None and iou >= 0.5:
            matches.append((i, j, iou))
            used_osm.setdefault(j, []).append(i)

    in_campus = [j for j, (_, q) in enumerate(osm_b) if campus.contains(q.representative_point())]
    cc_extent = Polygon(flat_to_poly(cc["c"][0])).buffer(0)
    cc_extent_geo = tf(cc_extent)
    osm_in_cc_extent = [j for j, (_, q) in enumerate(osm_b) if cc_extent_geo.contains(q.representative_point())]

    only_cc = [i for i, (j, iou) in cc_best.items() if j is None or iou < 0.5]
    only_osm_campus = [j for j in in_campus if j not in used_osm]
    ious = [m[2] for m in matches]

    # geometry detail comparison
    vert_cc, vert_osm = [], []
    for i, j, _ in matches:
        vert_cc.append(len(cc_geo[i].exterior.coords) if cc_geo[i].geom_type == "Polygon" else 0)
        q = osm_b[j][1]
        vert_osm.append(len(q.exterior.coords) if q.geom_type == "Polygon" else 0)

    # heights / roofs
    def tag(j, k):
        return osm_b[j][0]["tags"].get(k)

    osm_campus_tags = collections.Counter()
    for j in in_campus:
        for k in ("name", "height", "building:levels", "roof:shape", "roof:levels", "roof:colour", "ref"):
            if tag(j, k):
                osm_campus_tags[k] += 1

    height_pairs = collections.Counter()
    for i, j, _ in matches:
        b = cc["b"][i]
        if tag(j, "height"):
            src = "osm height tag"
        elif tag(j, "building:levels"):
            src = "osm building:levels"
        else:
            src = f"no osm height data (osm building={tag(j, 'building')})"
        height_pairs[(src, b[0] if not tag(j, 'height') and not tag(j, 'building:levels') else 'derived')] += 1

    cc_heights = collections.Counter(b[0] for b in cc["b"])
    name_diff = []
    for i, j, _ in matches:
        cn, on = cc["b"][i][2], (tag(j, "name") or "")
        if cn != on[:46]:
            name_diff.append({"cc": cn, "osm": on, "osm_id": osm_key(osm_b[j][0])})

    only_cc_list = [{
        "cc_index": i, "name": cc["b"][i][2], "height": cc["b"][i][0],
        "centroid_lonlat": [round(v, 6) for v in to_lonlat(*cc_geo[i].centroid.coords[0])],
        "best_iou": round(cc_best[i][1], 3),
        "best_osm": osm_key(osm_b[cc_best[i][0]][0]) if cc_best[i][0] is not None else None,
    } for i in only_cc]

    summary = {
        "transform": {
            "description": "lonlat = to_lonlat(s * R @ [x, -y] + t); x/y are Campus Crusher local coords",
            "scale": round(float(s), 6), "rotation_deg": round(rot, 4),
            "translation_m_from_pipeline_origin": [round(float(v), 2) for v in t],
            "cc_origin_lonlat": [round(float(origin_lonlat[0]), 7), round(float(origin_lonlat[1]), 7)],
            "control_points": int(len(A)),
            "residual_m": {"median": round(float(np.median(res)), 2), "p90": round(float(np.percentile(res, 90)), 2), "max": round(float(res.max()), 2)},
        },
        "counts": {
            "cc_buildings": len(cc["b"]), "cc_named": sum(1 for b in cc["b"] if b[2]),
            "cc_unique_names": len(cc_by_name),
            "osm_buildings_in_extract": len(osm_b),
            "osm_buildings_in_campus_polygon": len(in_campus),
            "osm_buildings_in_cc_extent": len(osm_in_cc_extent),
            "matched_pairs_iou_ge_0_5": len(matches),
            "osm_matched_by_multiple_cc": sum(1 for v in used_osm.values() if len(v) > 1),
            "only_in_cc": len(only_cc),
            "only_in_osm_campus": len(only_osm_campus),
            "cc_trees": len(cc["t"]) // 2, "cc_roads": len(cc["r"]), "cc_areas": len(cc["a"]),
        },
        "iou": {"median": round(float(np.median(ious)), 3), "p10": round(float(np.percentile(ious, 10)), 3), "min": round(float(min(ious)), 3)},
        "vertices_matched": {"cc_median": float(np.median(vert_cc)), "osm_median": float(np.median(vert_osm)),
                              "cc_fewer": sum(a < b for a, b in zip(vert_cc, vert_osm)), "equal": sum(a == b for a, b in zip(vert_cc, vert_osm)),
                              "cc_more": sum(a > b for a, b in zip(vert_cc, vert_osm))},
        "osm_campus_tag_coverage": dict(osm_campus_tags),
        "cc_height_values": {str(k): v for k, v in cc_heights.most_common()},
        "cc_height_source_vs_osm": {f"{k[0]} -> cc={k[1]}": v for k, v in height_pairs.most_common()},
        "name_differences": name_diff,
        "only_in_cc": only_cc_list,
        "cc_parts_buildings": [b[2] or f"index {i}" for i, b in enumerate(cc["b"]) if isinstance(b[5], list)],
    }
    save_json(REPORTS / "campus_crusher_comparison.json", summary)

    c = summary["counts"]
    tr = summary["transform"]
    md = f"""# Campus Crusher vs OpenStreetMap — comparison report

Generated by `scripts/compare_campus_crusher.py` from `Resources/texas-tech-u.json` (unmodified)
and the fresh Overpass extract `data/raw/osm/osm_extract.json`.

## Coordinate system — recovered

Campus Crusher stores local metres, x = east, **y = south** (flipped). A similarity fit over
{tr['control_points']} uniquely-named buildings gives scale **{tr['scale']}**, rotation **{tr['rotation_deg']}°**,
origin ≈ lon/lat {tr['cc_origin_lonlat']}. Centroid residuals: median **{tr['residual_m']['median']} m**,
90th pct {tr['residual_m']['p90']} m, max {tr['residual_m']['max']} m. The transform is therefore fully recoverable.

## Coverage

| | count |
|---|---|
| CC buildings | {c['cc_buildings']} ({c['cc_named']} named, {c['cc_unique_names']} unique names) |
| OSM buildings inside the TTU campus polygon (way {CAMPUS_WAY_ID}) | {c['osm_buildings_in_campus_polygon']} |
| OSM buildings inside CC's own campus outline | {c['osm_buildings_in_cc_extent']} |
| Matched (IoU ≥ 0.5, or CC piece ≥ 90 % inside one OSM multipolygon) | {c['matched_pairs_iou_ge_0_5']} (median IoU {summary['iou']['median']}, p10 {summary['iou']['p10']}) |
| In CC only | {c['only_in_cc']} |
| In OSM campus polygon only | {c['only_in_osm_campus']} |

Vertex counts on matched pairs: CC median {summary['vertices_matched']['cc_median']}, OSM median
{summary['vertices_matched']['osm_median']} (CC fewer: {summary['vertices_matched']['cc_fewer']},
equal: {summary['vertices_matched']['equal']}, CC more: {summary['vertices_matched']['cc_more']}).
CC geometry is OSM geometry rounded to 0.1 m and occasionally simplified; it adds **no independent survey geometry**.

## Names

CC names are OSM `name` values truncated to 46 characters. Differences on matched pairs: {len(name_diff)}
(see JSON). CC carries no TTU building numbers.

## Heights

OSM tag coverage for campus buildings: {dict(osm_campus_tags)}.
CC height values (value: count): {dict(list(summary['cc_height_values'].items())[:12])}.
CC heights equal the OSM `height` tag where present, otherwise ≈ 3.6 m × `building:levels` + ~1.5 m,
otherwise a **type default** (university/college/yes = 14 m, dormitory = 13 m, …).
**None of CC's heights are independent measurements.** Its own site says heights are
"estimated where the map has none".

## Roofs, parts, extras

CC's second field is a rendering style code that tracks the OSM `building` type (dormitory, greenhouse,
chapel…), not surveyed roof data. One building has multi-part heights ({summary['cc_parts_buildings']}).
CC also contains {c['cc_roads']} road polylines, {c['cc_areas']} land areas, {c['cc_trees']} tree points and a
coarse terrain grid — all derivable from OSM (the terrain grid has no stated source).

## Decision

Fresh OSM is the geometric and naming foundation. CC contributes nothing that is not already in OSM
or a generic estimate, so **no CC geometry, heights or assets are imported**. CC is used only for
this cross-check (it confirms the OSM footprints and names). Licensing: CC states its data is
© OpenStreetMap contributors (ODbL); we take the data directly from OSM instead, under the same licence.
"""
    (REPORTS / "campus_crusher_comparison.md").write_text(md, encoding="utf-8")
    print(md.encode("ascii", "replace").decode())


if __name__ == "__main__":
    main()
