"""Decorative 'live campus' data + stadium detail + parking + landmarks.

Outputs
  public/data/fun.json            parked-car slots, drive/walk routes (local metres), landmark models, stadium field frame
  public/data/stadium.geojson     stepped seating tiers (3D) + field markings (end zones, yard lines, Double T)
  public/data/parking.json        parking lots/garages near campus from OSM (names/refs only - no invented permits)
  public/data/art.json            public art & landmarks from OSM

Cars, people and parked cars are DECORATION (randomised, not real traffic). Landmark positions come from OSM
(Riding into the Sunset / Will Rogers & Soapsuds, Preston Smith statue, Memorial Circle); the Masked Rider statue is
not in OSM and is placed beside the Frazier Alumni Pavilion, where Wikipedia says it stands (approximate).
"""
from __future__ import annotations

import math
import random
import sys
from pathlib import Path

from shapely.geometry import LineString, Point, Polygon, mapping
from shapely.affinity import rotate, translate

sys.path.insert(0, str(Path(__file__).parent))
from common import (  # noqa: E402
    CAMPUS_WAY_ID, LAT0, LON0, PUBLIC_DATA, element_line, element_polygon, load_osm_elements, local_polygon, osm_key,
    save_json, to_local, to_lonlat,
)

rng = random.Random(1923)  # Texas Tech was founded in 1923
CORE = (-101.905, 33.567, -101.850, 33.606)
STADIUM_REL = "r9104954"
FIELD_WAY = "w242315852"


def local_line(ln: LineString) -> LineString:
    return LineString([to_local(x, y) for x, y in ln.coords])


def circle_fit(pts):
    """Least-squares (Kasa) circle centre through points."""
    import numpy as np
    a = np.array(pts, dtype=float)
    sol = np.linalg.lstsq(np.c_[2 * a, np.ones(len(a))], (a ** 2).sum(1), rcond=None)[0]
    return float(sol[0]), float(sol[1])


def ll(x, y):
    lon, lat = to_lonlat(x, y)
    return [round(lon, 7), round(lat, 7)]


def poly_ll(p):
    def ring(r):
        return [ll(x, y) for x, y in r.coords]
    if p.geom_type == "Polygon":
        return {"type": "Polygon", "coordinates": [ring(p.exterior)] + [ring(i) for i in p.interiors]}
    return {"type": "MultiPolygon", "coordinates": [[ring(q.exterior)] + [ring(i) for i in q.interiors] for q in p.geoms]}


def main():
    els = load_osm_elements()
    by = {osm_key(e): e for e in els}
    campus = local_polygon(element_polygon(by[f"w{CAMPUS_WAY_ID}"]))
    area_of_interest = campus.buffer(450)

    # ------------------------------------------------------------------ parking (OSM) + parked cars
    lots, parked = [], []
    for e in els:
        t = e.get("tags", {})
        if t.get("amenity") != "parking" or e["type"] == "node":
            continue
        p = element_polygon(e)
        if p is None or p.is_empty:
            continue
        lp = local_polygon(p)
        if not area_of_interest.contains(lp.representative_point()):
            continue
        kind = "garage" if t.get("parking") in ("multi-storey", "underground", "rooftop") or "building" in t else "surface"
        c = p.representative_point()
        on_campus = campus.contains(lp.representative_point())
        lots.append({
            "id": osm_key(e), "name": t.get("name"), "ref": t.get("ref"), "kind": kind, "access": t.get("access"),
            "fee": t.get("fee"), "capacity": t.get("capacity"), "operator": t.get("operator"), "on_campus": on_campus,
            "lonlat": [round(c.x, 6), round(c.y, 6)], "bbox": [round(v, 6) for v in p.bounds], "area_m2": round(lp.area),
        })
        if kind != "surface" or lp.area < 300:
            continue
        # decorative cars in stall rows aligned with the lot's long axis
        mrr = lp.minimum_rotated_rectangle
        pts = list(mrr.exterior.coords)
        edges = [(pts[i], pts[i + 1]) for i in range(4)]
        (ax, ay), (bx, by_) = max(edges, key=lambda ab: math.dist(*ab))
        ang = math.atan2(by_ - ay, bx - ax)
        inner = lp.buffer(-1.2)
        if inner.is_empty:
            continue
        cx, cy = lp.centroid.x, lp.centroid.y
        # in lot-aligned coordinates: stalls 2.8 m wide along u, rows of 5.5 m deep with 7 m aisles between row pairs
        rot = rotate(inner, -ang, origin=(cx, cy), use_radians=True)
        minx, miny, maxx, maxy = rot.bounds
        occupancy = 0.35 + 0.45 * rng.random()
        v = miny + 2.75
        row = 0
        while v < maxy - 2.0:
            u = minx + 1.4
            facing = 1 if row % 2 == 0 else -1
            while u < maxx - 1.4:
                if rot.contains(Point(u, v)) and rng.random() < occupancy:
                    x = cx + (u - cx) * math.cos(ang) - (v - cy) * math.sin(ang)
                    y = cy + (u - cx) * math.sin(ang) + (v - cy) * math.cos(ang)
                    a = ang + (math.pi / 2 if facing > 0 else -math.pi / 2) + rng.uniform(-0.06, 0.06)
                    parked.append((round(x, 1), round(y, 1), round(a, 2), rng.randrange(12)))
                u += 2.8
            v += 5.5 if row % 2 == 0 else 7.0 + 5.5
            row += 1
    rng.shuffle(parked)
    parked = parked[:3500]

    # ------------------------------------------------------------------ drive & walk routes (local metres)
    speeds = {"motorway": 26, "trunk": 22, "primary": 15, "secondary": 14, "tertiary": 12, "residential": 9,
              "unclassified": 9, "living_street": 6, "motorway_link": 15, "primary_link": 11, "secondary_link": 11}
    drive, walk = [], []
    view = Polygon.from_bounds(*[*to_local(CORE[0], CORE[1]), *to_local(CORE[2], CORE[3])])
    for e in els:
        t = e.get("tags", {})
        hw = t.get("highway")
        if e["type"] != "way" or not hw:
            continue
        ln = element_line(e)
        if ln is None:
            continue
        lln = local_line(ln).intersection(view)
        if lln.is_empty:
            continue
        parts = [lln] if lln.geom_type == "LineString" else [g for g in getattr(lln, "geoms", []) if g.geom_type == "LineString"]
        for g in parts:
            if g.length < 40:
                continue
            g = g.simplify(1.0)
            flat = [round(c, 1) for xy in g.coords for c in xy]
            if hw in speeds:
                oneway = t.get("oneway") == "yes" or hw.startswith("motorway")
                lanes = 2 if hw in ("motorway", "trunk", "primary", "secondary") else 1
                drive.append({"c": flat, "v": speeds[hw], "o": 1 if oneway else 0, "l": lanes, "len": round(g.length)})
            elif hw in ("footway", "path", "pedestrian") and not t.get("bridge") and area_of_interest.contains(g.interpolate(0.5, normalized=True)):
                walk.append({"c": flat, "len": round(g.length), "on": 1 if campus.contains(g.interpolate(0.5, normalized=True)) else 0})

    # ------------------------------------------------------------------ pedestrian / cycle bridges (OSM bridge=yes)
    big_roads = []
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "way" and (t.get("highway") in ("motorway", "trunk", "primary", "secondary", "motorway_link", "trunk_link", "primary_link", "secondary_link") or t.get("railway") == "rail"):
            ln = element_line(e)
            if ln is not None:
                big_roads.append(local_line(ln))
    bridges = []
    for e in els:
        t = e.get("tags", {})
        if e["type"] != "way" or not t.get("bridge") or t.get("bridge") == "no" or t.get("highway") not in ("footway", "cycleway", "path", "pedestrian", "steps"):
            continue
        ln = element_line(e)
        if ln is None:
            continue
        g = local_line(ln)
        if not view.contains(g.interpolate(0.5, normalized=True)) or g.length < 6:
            continue
        over_road = any(g.intersects(r) for r in big_roads)
        # densify so the deck can ramp smoothly
        n = max(2, int(g.length / 3) + 1)
        pts = [g.interpolate(i / (n - 1), normalized=True) for i in range(n)]
        bridges.append({"id": osm_key(e), "name": t.get("name"), "c": [round(v, 1) for p in pts for v in (p.x, p.y)],
                        "h": 6.8 if over_road else 1.4, "w": 4.0 if t.get("highway") == "pedestrian" or t.get("bicycle") in ("yes", "designated") else 3.2,
                        "len": round(g.length)})

    # ------------------------------------------------------------------ landmarks
    landmarks = []
    def osm_point(name):
        for e in els:
            if e.get("tags", {}).get("name") == name and e["type"] == "node":
                return to_local(e["lon"], e["lat"]), osm_key(e)
        return None, None
    mc = local_polygon(element_polygon(by["w337402493"]))
    fx, fy = mc.centroid.x, mc.centroid.y
    if "w337402497" in by:  # the ring walk around the flagpoles; its centre is the paved plaza's centre
        fx, fy = circle_fit(list(local_polygon(element_polygon(by["w337402497"])).exterior.coords)[:-1])
    mem = {"kind": "flags", "name": "Memorial Circle flagpoles", "x": round(fx, 1), "y": round(fy, 1),
           "source": "plaza centre = ring walk w337402497, fountain walls = Pfluger Fountain r14514745 (OSM); flagpole spots "
                     "estimated from photos (not in OSM)", "approx": True}
    # The plaza: brick paving inside the fountain walls, a lighter walk ring out to the OSM ring path.
    pf = by.get("r14514745")
    if pf is not None:
        basins = local_polygon(element_polygon(pf))
        basins = list(basins.geoms) if basins.geom_type == "MultiPolygon" else [basins]
        mem["plaza_r"] = round(min(math.dist((fx, fy), xy) for b in basins for xy in b.exterior.coords) - 0.1, 2)
        mem["ring_r"] = 17.3 if "w337402497" in by else round(mem["plaza_r"] + 3.5, 1)
        walls = []
        for b in basins:
            water = b.buffer(-0.35, join_style=2)
            rim = b.difference(water)
            rims = list(rim.geoms) if rim.geom_type == "MultiPolygon" else [rim]
            walls.append({
                "rim": [[[round(v, 2) for xy in r.exterior.coords for v in xy]] + [[round(v, 2) for xy in i.coords for v in xy] for i in r.interiors] for r in rims],
                "water": [round(v, 2) for xy in water.exterior.coords for v in xy] if not water.is_empty and water.geom_type == "Polygon" else [],
            })
        mem["walls"] = walls
    # Three poles on the north side of the plaza (from photos taken from the east): Texas, US (tallest), Texas Tech.
    # Offsets are metres east/north of the plaza centre; heights are estimated.
    mem["poles"] = [{"flag": "texas", "dx": -2.0, "dy": 5.8, "h": 15.5}, {"flag": "us", "dx": -0.5, "dy": 7.0, "h": 20.0},
                    {"flag": "ttu", "dx": 2.0, "dy": 8.6, "h": 17.5}]
    landmarks.append(mem)
    (wx, wy), wid = osm_point("Riding into the Sunset")
    if wid:
        # The OSM node sits ~2 m off the round plaza it stands in. The plaza is the paved hole between two mapped
        # half-ring flowerbeds, so centre the statue on the circle fitted to the beds' inner edges.
        beds = [by.get(k) for k in ("w792660573", "w792660576")]
        if all(beds):
            pts = [xy for b in beds for xy in list(local_polygon(element_polygon(b)).exterior.coords)[:-1]]
            mx, my = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
            dist = [math.dist(p, (mx, my)) for p in pts]
            inner = [p for p, d in zip(pts, dist) if d < min(dist) + 3]
            cx, cy = circle_fit(inner)
            if math.dist((cx, cy), (wx, wy)) < 6:
                wx, wy = cx, cy
        landmarks.append({"kind": "horse", "variant": "will-rogers", "name": "Will Rogers & Soapsuds (“Riding into the Sunset”)",
                          "x": round(wx, 1), "y": round(wy, 1), "heading": 293, "height_m": 3.0,
                          "source": f"OSM {wid}; faces west turned 23 degrees (TTU traditions page); statue 9 ft 11 in tall",
                          "approx": False})
    (px, py), pid = osm_point("Preston Smith Statue")
    if pid:
        landmarks.append({"kind": "person", "name": "Preston Smith Statue", "x": round(px, 1), "y": round(py, 1), "heading": 180,
                          "source": f"OSM {pid}", "approx": False})
    (sx, sy), sid = osm_point("Texas Tech University Seal")
    if sid:
        seal = {"kind": "seal", "name": "Texas Tech University Seal", "x": round(sx, 1), "y": round(sy, 1),
                "source": f"OSM {sid}; upright granite seal on a sloped base, carving simplified", "approx": False}
        # the seal stands in front of the OSM "Entrance Fountain" and faces away from it (east, towards University Ave)
        fountain = next((e for e in els if e.get("tags", {}).get("amenity") == "fountain" and e.get("tags", {}).get("name") == "Entrance Fountain"), None)
        if fountain is not None:
            fp = local_polygon(element_polygon(fountain))
            seal["fountain"] = [round(v, 1) for xy in fp.exterior.coords for v in xy]
            fc = fp.centroid
            # Centre the seal on the fountain: put it on the fountain's short axis (through its centre), at the same
            # distance in front as the OSM node, and face straight out along that axis.
            rect = list(fp.minimum_rotated_rectangle.exterior.coords)[:4]
            edges = [(rect[i], rect[(i + 1) % 4]) for i in range(4)]
            (ax, ay), (bx, by_) = max(edges, key=lambda e: math.dist(*e))  # a long side
            lx, ly = (bx - ax) / math.dist((ax, ay), (bx, by_)), (by_ - ay) / math.dist((ax, ay), (bx, by_))
            nx, ny = -ly, lx  # short-axis direction
            d = (sx - fc.x) * nx + (sy - fc.y) * ny
            if d < 0:
                nx, ny, d = -nx, -ny, -d
            sx, sy = fc.x + nx * d, fc.y + ny * d
            seal["x"], seal["y"] = round(sx, 1), round(sy, 1)
            seal["facing"] = round(math.atan2(ny, nx), 3)  # radians, 0 = east
        landmarks.append(seal)
    fz = next(e for e in els if e.get("tags", {}).get("name") == "Frazier Alumni Pavilion")
    fp = local_polygon(element_polygon(fz))
    minx, miny, maxx, maxy = fp.bounds
    landmarks.append({"kind": "horse", "variant": "masked-rider", "name": "Masked Rider statue (approximate position)",
                      "x": round((minx + maxx) / 2, 1), "y": round(miny - 9, 1), "heading": 180,
                      "source": "Not in OSM. Wikipedia: outside the Frazier Alumni Pavilion; placed just south of it", "approx": True})

    # ------------------------------------------------------------------ stadium: stepped bowl + field
    st = local_polygon(element_polygon(by[STADIUM_REL]))
    field = local_polygon(element_polygon(by[FIELD_WAY]))
    outer = Polygon(st.exterior) if st.geom_type == "Polygon" else max(st.geoms, key=lambda g: g.area)
    hole = Polygon(outer.interiors[0]) if outer.interiors else field.buffer(8)
    outer = Polygon(outer.exterior)
    bowl = outer.difference(hole)
    tiers = []
    n = 7
    depth = max(8.0, min(outer.bounds[2] - outer.bounds[0], outer.bounds[3] - outer.bounds[1]) / 2 - max(hole.bounds[2] - hole.bounds[0], hole.bounds[3] - hole.bounds[1]) / 2)
    # rings from the field edge (low) to the outer wall (high)
    for i in range(n):
        inner_r = hole.buffer(depth * i / n, join_style=2)
        outer_r = hole.buffer(depth * (i + 1) / n, join_style=2)
        ring = outer_r.difference(inner_r).intersection(bowl)
        if ring.is_empty:
            continue
        h = 4 + (i + 1) * 4.2
        tiers.append({"type": "Feature", "properties": {"k": "tier", "h": round(h, 1), "b": 0, "i": i, "id": STADIUM_REL}, "geometry": poly_ll(ring)})
    rest = bowl.difference(hole.buffer(depth, join_style=2))
    if not rest.is_empty and rest.area > 50:
        tiers.append({"type": "Feature", "properties": {"k": "tier", "h": 4 + n * 4.2 + 3, "b": 0, "i": n, "id": STADIUM_REL}, "geometry": poly_ll(rest)})

    # field frame from the pitch rectangle
    r = field.minimum_rotated_rectangle
    pts = list(r.exterior.coords)[:4]
    e0 = (pts[0], pts[1]); e1 = (pts[1], pts[2])
    long_e = e0 if math.dist(*e0) > math.dist(*e1) else e1
    L = max(math.dist(*e0), math.dist(*e1)); W = min(math.dist(*e0), math.dist(*e1))
    ang = math.atan2(long_e[1][1] - long_e[0][1], long_e[1][0] - long_e[0][0])
    cx, cy = r.centroid.x, r.centroid.y
    ux, uy = math.cos(ang), math.sin(ang)     # along the field
    vx, vy = -uy, ux                           # across the field

    def F(u, v):  # field coords (m) -> lon/lat
        return ll(cx + u * ux + v * vx, cy + u * uy + v * vy)

    def rect(u0, u1, v0, v1):
        return {"type": "Polygon", "coordinates": [[F(u0, v0), F(u1, v0), F(u1, v1), F(u0, v1), F(u0, v0)]]}

    marks = []
    ez = 9.144  # 10 yards
    half = L / 2
    marks.append({"type": "Feature", "properties": {"k": "turf"}, "geometry": rect(-half, half, -W / 2, W / 2)})
    marks.append({"type": "Feature", "properties": {"k": "endzone", "label": "TEXAS TECH", "rot": round(-(math.degrees(ang) + 90), 1)}, "geometry": rect(-half, -half + ez, -W / 2, W / 2)})
    marks.append({"type": "Feature", "properties": {"k": "endzone", "label": "RED RAIDERS", "rot": round(-(math.degrees(ang) + 90) + 180, 1)}, "geometry": rect(half - ez, half, -W / 2, W / 2)})
    play = L - 2 * ez
    for i in range(0, 21):  # every 5 yards
        u = -play / 2 + i * play / 20
        marks.append({"type": "Feature", "properties": {"k": "yardline", "w": 2 if i % 2 == 0 else 1},
                      "geometry": {"type": "LineString", "coordinates": [F(u, -W / 2 + 0.3), F(u, W / 2 - 0.3)]}})
        if i % 2 == 0 and 0 < i < 20:
            yd = 50 - abs(10 - i) * 5
            for side in (-1, 1):
                marks.append({"type": "Feature", "properties": {"k": "number", "label": str(yd), "rot": round(-math.degrees(ang) + (90 if side > 0 else -90), 1)},
                              "geometry": {"type": "Point", "coordinates": F(u, side * (W / 2 - 9))}})
    marks.append({"type": "Feature", "properties": {"k": "outline"},
                  "geometry": {"type": "LineString", "coordinates": [F(-half, -W / 2), F(half, -W / 2), F(half, W / 2), F(-half, W / 2), F(-half, -W / 2)]}})
    # Double T at midfield: two offset "T" shapes (simplified logo)
    def T(du, dv, s):
        bar_w, bar_h, stem_w, stem_h = 9 * s, 2.2 * s, 2.6 * s, 7 * s
        top = Polygon([(-bar_w / 2, stem_h), (bar_w / 2, stem_h), (bar_w / 2, stem_h + bar_h), (-bar_w / 2, stem_h + bar_h)])
        stem = Polygon([(-stem_w / 2, 0), (stem_w / 2, 0), (stem_w / 2, stem_h + 0.01), (-stem_w / 2, stem_h + 0.01)])
        shape = top.union(stem)
        shape = translate(shape, 0, -(stem_h + bar_h) / 2)
        return translate(shape, du, dv)
    for (du, dv, s, k) in [(0.0, 0.0, 1.25, "logo-back"), (0.0, 0.0, 1.0, "logo")]:
        for off in (-1.6, 1.6):
            t = T(off * s, (0.9 if off > 0 else -0.9) * s, s)
            # logo drawn readable from the west stands: T's vertical axis along the field's cross axis
            coords = [F(v, u) for u, v in t.exterior.coords]
            marks.append({"type": "Feature", "properties": {"k": k}, "geometry": {"type": "Polygon", "coordinates": [coords]}})

    stadium_fc = {"type": "FeatureCollection", "features": tiers + marks}
    save_json(PUBLIC_DATA / "stadium.geojson", stadium_fc, compact=True)

    # tree positions for the rounded 3D trees drawn by the live layer (same trees as trees.geojson)
    import json as _json
    trees = []
    for f in _json.loads((PUBLIC_DATA / "trees.geojson").read_text(encoding="utf-8"))["features"]:
        ring = f["geometry"]["coordinates"][0][:-1]
        lon = sum(c[0] for c in ring) / len(ring); lat = sum(c[1] for c in ring) / len(ring)
        x, y = to_local(lon, lat)
        trees += [round(x, 1), round(y, 1), f["properties"]["h"]]

    # sport courts (OSM leisure=pitch): oriented rectangles for the 3D nets and hoops
    courts = []
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "node" or t.get("leisure") != "pitch" or t.get("sport") not in ("beachvolleyball", "volleyball", "basketball", "tennis"):
            continue
        p = element_polygon(e)
        if p is None or p.is_empty:
            continue
        lp = local_polygon(p)
        if not campus.buffer(50).contains(lp.representative_point()) or lp.area > 3000:
            continue
        r = lp.minimum_rotated_rectangle
        xs, ys = r.exterior.coords.xy
        e1 = (xs[1] - xs[0], ys[1] - ys[0]); e2 = (xs[2] - xs[1], ys[2] - ys[1])
        l1, l2 = math.hypot(*e1), math.hypot(*e2)
        long_e, L, W = (e1, l1, l2) if l1 >= l2 else (e2, l2, l1)
        c = r.centroid
        # one net / one pair of hoops only makes sense on a single court; outlines covering a row of courts are skipped
        if L * W > {"tennis": 900, "basketball": 900}.get(t["sport"], 600) or W < 6:
            continue
        courts.append({"sport": t["sport"], "x": round(c.x, 2), "y": round(c.y, 2), "a": round(math.atan2(long_e[1], long_e[0]), 4),
                       "l": round(L, 1), "w": round(W, 1), "hoops": int(t["hoops"]) if str(t.get("hoops", "")).isdigit() else None})

    fun = {
        "origin": [LON0, LAT0],
        "courts": courts,
        "trees": trees,
        "note": "Decorative only: cars and people are randomised, not live data.",
        "parked": [v for p in parked for v in p],
        "drive": drive, "walk": walk, "landmarks": landmarks, "bridges": bridges,
        "stadium": {"cx": round(cx, 1), "cy": round(cy, 1), "angle": round(ang, 4), "length": round(L, 1), "width": round(W, 1),
                    "outer": [round(c, 1) for xy in outer.exterior.coords for c in xy], "rim": round(4 + n * 4.2 + 3, 1)},
    }
    save_json(PUBLIC_DATA / "fun.json", fun, compact=True)
    lots.sort(key=lambda l: (not l["on_campus"], l["kind"] != "garage", (l["name"] or l["ref"] or "~")))
    save_json(PUBLIC_DATA / "parking.json", {"source": "OpenStreetMap", "official_maps": "https://www.depts.ttu.edu/parking/", "lots": lots}, compact=True)

    art = []
    for e in els:
        t = e.get("tags", {})
        if not t.get("name") or not (t.get("tourism") in ("artwork", "attraction") or t.get("historic") == "memorial"):
            continue
        if e["type"] == "node":
            x, y = to_local(e["lon"], e["lat"])
            lon, lat = e["lon"], e["lat"]
        else:
            p = element_polygon(e)
            if p is None:
                continue
            c = p.representative_point(); lon, lat = c.x, c.y; x, y = to_local(lon, lat)
        if not campus.buffer(50).contains(Point(x, y)):
            continue
        art.append({"id": osm_key(e), "name": t["name"], "type": t.get("artwork_type") or t.get("tourism") or t.get("historic"),
                    "artist": t.get("artist_name"), "lonlat": [round(lon, 6), round(lat, 6)]})
    save_json(PUBLIC_DATA / "art.json", {"source": "OpenStreetMap", "items": art}, compact=True)
    print(f"lots {len(lots)} parked cars {len(parked)} drive {len(drive)} walk {len(walk)} landmarks {len(landmarks)} tiers {len(tiers)} art {len(art)}")
    print("stadium field", round(L, 1), "x", round(W, 1), "angle deg", round(math.degrees(ang), 1))


if __name__ == "__main__":
    main()
