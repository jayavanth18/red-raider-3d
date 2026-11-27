"""Build a compact pedestrian routing graph from OSM ways (footways, sidewalks, paths, walkable streets).

Output public/data/walk_graph.json:
  nodes: flat [lon0, lat0, lon1, lat1, ...] (6 decimals) for junctions / way ends
  edges: flat [a, b, length_dm, cost_dm, kind, geomStart, geomCount, ...] (7 ints per edge)
  geom:  flat intermediate coordinates for edges (lon, lat pairs)
Kinds: 0 footway/path, 1 sidewalk/crossing, 2 steps, 3 service/parking aisle, 4 residential street, 5 major road.
Motorways and ways tagged foot=no / access=private (without foot=yes) are excluded.
"""
from __future__ import annotations

import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from common import PUBLIC_DATA, load_osm_elements, save_json  # noqa: E402

BBOX = (-101.925, 33.560, -101.840, 33.620)
KIND = {
    "footway": 0, "path": 0, "pedestrian": 0, "cycleway": 0, "bridleway": 0, "track": 3,
    "steps": 2, "service": 3, "living_street": 4, "residential": 4, "unclassified": 4,
    "tertiary": 4, "tertiary_link": 4, "secondary": 5, "secondary_link": 5, "primary": 5, "primary_link": 5,
}
COST = {0: 1.0, 1: 1.0, 2: 1.25, 3: 1.1, 4: 1.08, 5: 1.35}


def hav(a, b):
    lon1, lat1, lon2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    d = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371008.8 * 2 * math.asin(math.sqrt(d))


def main():
    ways = []
    for e in load_osm_elements():
        t = e.get("tags", {})
        if e["type"] != "way" or "highway" not in t or "nodes" not in e:
            continue
        hw = t["highway"]
        if hw not in KIND or t.get("area") == "yes":
            continue
        if t.get("foot") == "no" or (t.get("access") in ("private", "no") and t.get("foot") not in ("yes", "designated", "permissive")):
            continue
        k = KIND[hw]
        if hw == "footway" and t.get("footway") in ("sidewalk", "crossing"):
            k = 1
        if k == 5 and t.get("sidewalk") in ("both", "left", "right", "separate"):
            k = 4
        geom = [(p["lon"], p["lat"]) for p in e["geometry"]]
        if not any(BBOX[0] < x < BBOX[2] and BBOX[1] < y < BBOX[3] for x, y in geom):
            continue
        ways.append((e["nodes"], geom, k))

    use = Counter()
    for nodes, _, _ in ways:
        for i, n in enumerate(nodes):
            use[n] += 2 if i in (0, len(nodes) - 1) else 1
    node_id, coords = {}, []

    def nid(osm_node, c):
        if osm_node not in node_id:
            node_id[osm_node] = len(coords) // 2
            coords.extend([round(c[0], 6), round(c[1], 6)])
        return node_id[osm_node]

    edges, geom_flat = [], []
    kinds = Counter()
    for nodes, geom, k in ways:
        start = 0
        for i in range(1, len(nodes)):
            if use[nodes[i]] >= 2 or i == len(nodes) - 1:
                seg = geom[start:i + 1]
                length = sum(hav(seg[j], seg[j + 1]) for j in range(len(seg) - 1))
                a, b = nid(nodes[start], geom[start]), nid(nodes[i], geom[i])
                if a != b and length > 0:
                    gs = len(geom_flat) // 2
                    for c in seg[1:-1]:
                        geom_flat.extend([round(c[0], 6), round(c[1], 6)])
                    edges.extend([a, b, round(length * 10), round(length * 10 * COST[k]), k, gs, len(seg) - 2])
                    kinds[k] += 1
                start = i

    # keep only the largest connected component (+ anything >= 50 nodes) to avoid snapping to islands
    adj = defaultdict(list)
    for i in range(0, len(edges), 7):
        adj[edges[i]].append(edges[i + 1])
        adj[edges[i + 1]].append(edges[i])
    comp = {}
    sizes = Counter()
    for s in adj:
        if s in comp:
            continue
        stack = [s]
        comp[s] = s
        while stack:
            u = stack.pop()
            sizes[s] += 1
            for v in adj[u]:
                if v not in comp:
                    comp[v] = s
                    stack.append(v)
    keep_comp = {c for c, n in sizes.items() if n >= 50}
    out = []
    for i in range(0, len(edges), 7):
        if comp.get(edges[i]) in keep_comp:
            out.extend(edges[i:i + 7])
    save_json(PUBLIC_DATA / "walk_graph.json", {"nodes": coords, "edges": out, "geom": geom_flat,
                                                "kinds": ["path", "sidewalk", "steps", "service", "street", "major road"],
                                                "speed_mps": 1.3}, compact=True)
    print("nodes", len(coords) // 2, "edges", len(out) // 7, "of", len(edges) // 7, "components kept", len(keep_comp), "kinds", dict(kinds))


if __name__ == "__main__":
    main()
