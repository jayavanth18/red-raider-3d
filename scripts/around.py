"""Student-useful places around Lubbock (food, groceries, stores, health, services) from OpenStreetMap.

Used by build_places.py. Input: data/raw/osm/around_lubbock.json (scripts/overpass_around.ql, fetched by
fetch_sources.py). For every place it works out, from data already in the repo:
  walk_m  - walking distance from the Student Union along the OSM path network (only inside the mapped walking area)
  stop    - the nearest Citibus stop (straight-line metres)
  routes  - Citibus routes that run from a campus stop to a stop within 450 m of the place without changing buses
Nothing is invented: places, names, addresses and hours are OSM tags; reachability is computed.
"""
from __future__ import annotations

import heapq
import math
from collections import defaultdict

from common import RAW, load_json, osm_key

STUDENT_UNION = "w75509106"
NEAR_STOP_M = 450
WALK_FOOD_M = 2400  # about 30 minutes at 1.3 m/s

# OSM tag -> (group, label). Groups: food, grocery, shopping, health, services, fun.
KINDS = {
    ("amenity", "restaurant"): ("food", "Restaurant"), ("amenity", "fast_food"): ("food", "Fast food"),
    ("amenity", "cafe"): ("food", "Cafe"), ("amenity", "ice_cream"): ("food", "Ice cream"), ("amenity", "food_court"): ("food", "Food court"),
    ("shop", "supermarket"): ("grocery", "Grocery store"), ("shop", "wholesale"): ("grocery", "Warehouse club"),
    ("shop", "convenience"): ("grocery", "Convenience store"),
    ("shop", "department_store"): ("shopping", "Department store"), ("shop", "mall"): ("shopping", "Shopping mall"),
    ("shop", "variety_store"): ("shopping", "Dollar / variety store"), ("shop", "electronics"): ("shopping", "Electronics"),
    ("shop", "computer"): ("shopping", "Computers"), ("shop", "mobile_phone"): ("shopping", "Phone store"),
    ("shop", "hardware"): ("shopping", "Hardware"), ("shop", "doityourself"): ("shopping", "Home improvement"),
    ("shop", "books"): ("shopping", "Books"), ("shop", "stationery"): ("shopping", "Office supplies"),
    ("shop", "furniture"): ("shopping", "Furniture"), ("shop", "second_hand"): ("shopping", "Thrift store"),
    ("shop", "bicycle"): ("shopping", "Bikes"), ("shop", "sports"): ("shopping", "Sporting goods"),
    ("amenity", "pharmacy"): ("health", "Pharmacy"), ("amenity", "hospital"): ("health", "Hospital"),
    ("amenity", "clinic"): ("health", "Clinic"), ("shop", "optician"): ("health", "Optician"),
    ("amenity", "bank"): ("services", "Bank"), ("amenity", "post_office"): ("services", "Post office"),
    ("shop", "laundry"): ("services", "Laundromat"), ("amenity", "laundry"): ("services", "Laundromat"),
    ("office", "government"): ("services", "Government office"), ("amenity", "library"): ("services", "Public library"),
    ("amenity", "cinema"): ("fun", "Cinema"), ("leisure", "bowling_alley"): ("fun", "Bowling"), ("leisure", "water_park"): ("fun", "Water park"),
    ("tourism", "museum"): ("fun", "Museum"), ("tourism", "zoo"): ("fun", "Zoo"), ("tourism", "theme_park"): ("fun", "Amusement park"),
    ("leisure", "fitness_centre"): ("fun", "Gym"),
}
# groups listed whether or not you can walk there (useful wherever they are, if a bus goes there or not)
ALWAYS = {("grocery", "Grocery store"), ("grocery", "Warehouse club"), ("shopping", "Department store"), ("shopping", "Shopping mall"),
          ("shopping", "Home improvement"), ("shopping", "Electronics"), ("health", "Hospital"), ("health", "Pharmacy"),
          ("services", "Post office"), ("fun", "Cinema"), ("fun", "Museum"), ("fun", "Zoo"), ("fun", "Amusement park"),
          ("fun", "Bowling"), ("fun", "Water park")}
GOV_KEEP = ("social security", "driver license", "dps", "passport", "tax office", "county clerk")


def hav(lon1, lat1, lon2, lat2):
    p = math.pi / 180
    a = math.sin((lat2 - lat1) * p / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin((lon2 - lon1) * p / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(a))


def walk_distances(graph, src_ll):
    """Dijkstra over the app's walking graph (same edge costs as the in-browser router); returns metres walked per node."""
    nodes, E = graph["nodes"], graph["edges"]
    n = len(nodes) // 2
    adj = defaultdict(list)
    for i in range(0, len(E), 7):
        a, b, length, cost = E[i], E[i + 1], E[i + 2] / 10, E[i + 3] / 10
        adj[a].append((b, cost, length))
        adj[b].append((a, cost, length))
    live = [i for i in range(n) if i in adj]
    src = min(live, key=lambda i: hav(src_ll[0], src_ll[1], nodes[2 * i], nodes[2 * i + 1]))
    best, metres = {src: 0.0}, {src: 0.0}
    pq = [(0.0, src)]
    while pq:
        c, u = heapq.heappop(pq)
        if c > best.get(u, math.inf):
            continue
        for v, w, length in adj[u]:
            if c + w < best.get(v, math.inf):
                best[v] = c + w
                metres[v] = metres[u] + length
                heapq.heappush(pq, (c + w, v))
    # coarse grid for snapping places onto the network
    grid = defaultdict(list)
    for i in metres:
        grid[(int(nodes[2 * i] / 0.002), int(nodes[2 * i + 1] / 0.002))].append(i)

    def walk_to(lon, lat):
        gx, gy = int(lon / 0.002), int(lat / 0.002)
        cands = [i for dx in (-1, 0, 1) for dy in (-1, 0, 1) for i in grid.get((gx + dx, gy + dy), [])]
        if not cands:
            return None
        i = min(cands, key=lambda j: hav(lon, lat, nodes[2 * j], nodes[2 * j + 1]))
        snap = hav(lon, lat, nodes[2 * i], nodes[2 * i + 1])
        return None if snap > 150 else metres[i] + snap
    return walk_to


def build_around(campus_poly, transit, walk_graph, bidx):
    from shapely.geometry import Point
    raw = load_json(RAW / "osm" / "around_lubbock.json")["elements"]
    sub = next(b for b in bidx if b["id"] == STUDENT_UNION)["center"]
    walk_to = walk_distances(walk_graph, sub)

    stops = transit["stops"]
    routes = {r["id"]: r for r in transit["routes"]}
    campus_stops = {i for i, s in enumerate(stops) if campus_poly.contains(Point(s["lon"], s["lat"]))}
    direct = defaultdict(set)  # stop index -> route short names that reach it from a campus stop without a transfer
    for p in transit["patterns"]:
        seen_campus = False
        for si in p["s"]:
            if si in campus_stops:
                seen_campus = True
            elif seen_campus:
                direct[si].add(routes[p["r"]]["short"])

    out, seen = [], set()
    for e in raw:
        t = e.get("tags", {})
        kind = next((KINDS[(k, t[k])] for k in ("shop", "amenity", "office", "leisure", "tourism") if (k, t.get(k)) in KINDS), None)
        name = t.get("name")
        if not kind or not name:
            continue
        group, label = kind
        if label == "Government office" and not any(w in name.lower() for w in GOV_KEEP):
            continue
        if label == "Clinic" and not any(w in name.lower() for w in ("urgent", "emergency", "walk-in", "student")):
            continue
        c = e.get("center") or {"lat": e.get("lat"), "lon": e.get("lon")}
        if c.get("lat") is None:
            continue
        lon, lat = c["lon"], c["lat"]
        if campus_poly.contains(Point(lon, lat)):
            continue  # on-campus places come from TTU's own lists
        key = (name.lower(), round(lon, 3), round(lat, 3))
        if key in seen:
            continue
        seen.add(key)
        walk_m = walk_to(lon, lat)
        near = sorted(((hav(lon, lat, s["lon"], s["lat"]), i) for i, s in enumerate(stops)))
        stop_m, stop_i = near[0]
        rts = sorted({r for d, i in near if d <= NEAR_STOP_M for r in direct.get(i, ())}, key=lambda x: (len(x), x))
        walkable = walk_m is not None and walk_m <= WALK_FOOD_M
        if (group, label) not in ALWAYS and not walkable and not rts:
            continue
        if label == "Convenience store" and not walkable:
            continue
        if not walkable and hav(lon, lat, *sub) > 16000:
            continue
        addr = " ".join(x for x in [t.get("addr:housenumber"), t.get("addr:street")] if x) or None
        out.append({
            "id": osm_key(e), "name": name, "group": group, "kind": label, "lonlat": [round(lon, 6), round(lat, 6)],
            "cuisine": t.get("cuisine"), "address": addr, "website": t.get("website") or t.get("contact:website"),
            "opening_hours": t.get("opening_hours"), "straight_m": round(hav(lon, lat, *sub)),
            "walk_m": round(walk_m) if walk_m is not None else None,
            "stop": {"id": stops[stop_i]["id"], "name": stops[stop_i]["n"], "straight_m": round(stop_m)}, "routes": rts,
        })
    out.sort(key=lambda p: (p["walk_m"] if p["walk_m"] is not None else 1e9, p["straight_m"]))
    return out
