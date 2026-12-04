"""Measure building heights from the USGS 3DEP airborne LiDAR survey (public domain).

    .venv/Scripts/python scripts/fetch_lidar.py

Dataset: USGS_LPC_TX_West_Central_B5_2018, served as an Entwine Point Tile (EPT) index on the
public AWS bucket usgs-lidar-public (no account or key needed). Only the tiles that touch a campus or
housing building are downloaded; they are cached in data/raw/lidar/ (git-ignored, ~re-downloadable).

For every building footprint in data/processed/buildings_index.json this writes
data/processed/lidar_heights.json with:
  ground_m  - median elevation of ground-classified returns in a 3-8 m ring around the footprint
  roof_m    - median height above ground of non-ground returns inside the footprint (shrunk 1 m)
  top_m     - 98th percentile of the same (parapets, penthouses, chimneys)
  n         - number of roof returns used, cover - share of the footprint's interior returns that hit the roof
  zones     - for buildings whose roof has clearly separate levels (a tower on a podium, a raised gym roof):
              the footprint split into sections, each with its own measured median roof height
Buildings with too few returns, or where most interior returns are ground (built after 2018), get no value.
"""
from __future__ import annotations

import json
import math
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy
import numpy as np
from shapely import contains_xy
from shapely.geometry import shape, box
from shapely.ops import transform

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import PROCESSED, RAW, load_json, save_json  # noqa: E402

NAME = "USGS_LPC_TX_West_Central_B5_2018"
BASE = f"https://s3-us-west-2.amazonaws.com/usgs-lidar-public/{NAME}"
CACHE = RAW / "lidar"
DEBUG = False
R = 6378137.0


def merc(lon, lat):
    return (np.radians(lon) * R, R * np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)))


def unmerc(x, y):
    return np.degrees(np.asarray(x) / R), np.degrees(2 * np.arctan(np.exp(np.asarray(y) / R)) - np.pi / 2)


def kmeans_levels(h: np.ndarray) -> np.ndarray:
    """Group roof-cell heights into the fewest levels whose spread is small (<= 1.5 m std)."""
    for k in range(1, 5):
        c = np.quantile(h, (np.arange(k) + 0.5) / k)
        for _ in range(30):
            lab = np.abs(h[:, None] - c[None, :]).argmin(1)
            c = np.array([h[lab == i].mean() if np.any(lab == i) else c[i] for i in range(k)])
        if max(h[lab == i].std() for i in range(k) if np.any(lab == i)) <= 1.5:
            break
    # merge levels closer than 3 m (not a visible step)
    order = np.argsort(c)
    merged, cur = {}, order[0]
    for i in order:
        if c[i] - c[cur] >= 3.0:
            cur = i
        merged[int(i)] = int(cur)
    return np.array([merged[int(v)] for v in lab])


def mode_filter(lab: np.ndarray) -> np.ndarray:
    """3x3 majority filter on a label grid (-1 = empty cell, left alone)."""
    H, W = lab.shape
    pad = np.pad(lab, 1, constant_values=-1)
    labels = [v for v in np.unique(lab) if v >= 0]
    counts = np.stack([sum((pad[1 + dy:1 + dy + H, 1 + dx:1 + dx + W] == v) for dy in (-1, 0, 1) for dx in (-1, 0, 1)) for v in labels])
    out = np.array(labels)[counts.argmax(0)]
    return np.where(lab >= 0, out, -1)


def roof_zones(p, pts_in, ground, k, min_area_m2):
    """Split footprint p (Web Mercator) into roof sections of clearly different height. Returns (base_h, zones) or None."""
    import shapely
    from shapely.geometry import MultiPolygon
    hag = pts_in[:, 2] - ground
    keep = (pts_in[:, 3] != 2) & (hag > 2.0)
    xy, hag = pts_in[keep, :2], hag[keep]
    if len(hag) < 50:
        return None
    cs = 1.5 * k  # 1.5 m cells
    x0, y0 = p.bounds[0], p.bounds[1]
    ix = ((xy[:, 0] - x0) / cs).astype(int)
    iy = ((xy[:, 1] - y0) / cs).astype(int)
    W, H = ix.max() + 1, iy.max() + 1
    cid = iy * W + ix
    order = np.argsort(cid, kind="stable")
    cid, hs = cid[order], hag[order]
    uniq, start = np.unique(cid, return_index=True)
    groups = np.split(hs, start[1:])
    med = np.array([np.median(g) for g in groups])
    spread = np.array([np.percentile(g, 90) - np.percentile(g, 10) if len(g) > 2 else 0.0 for g in groups])
    ok = spread < 1.5  # roofs are flat within a cell; tree canopy is not
    if ok.sum() < 20:
        return None
    lab_cells = np.full(len(uniq), -1)
    lab_cells[ok] = kmeans_levels(med[ok])
    if len(set(lab_cells[ok].tolist())) < 2:
        return None
    grid = np.full(H * W, -1)
    grid[uniq] = lab_cells
    grid = mode_filter(mode_filter(grid.reshape(H, W))).ravel()
    hgrid = np.full(H * W, np.nan)
    hgrid[uniq[ok]] = med[ok]
    comps = []
    for v in set(grid.tolist()) - {-1}:
        cells = np.nonzero(grid == v)[0]
        cy, cx = np.divmod(cells, W)
        boxes = shapely.box(x0 + cx * cs, y0 + cy * cs, x0 + (cx + 1) * cs, y0 + (cy + 1) * cs)
        u = shapely.union_all(boxes).buffer(0.4 * k).buffer(-0.4 * k).intersection(p)
        parts = list(u.geoms) if isinstance(u, MultiPolygon) else [u] if u.geom_type == "Polygon" else [g for g in getattr(u, "geoms", []) if g.geom_type == "Polygon"]
        for part in parts:
            if part.area / (k * k) < min_area_m2:
                continue
            inside = shapely.contains_xy(part, x0 + (cx + 0.5) * cs, y0 + (cy + 0.5) * cs)
            hv = hgrid[cells[inside]]
            hv = hv[~np.isnan(hv)]
            if len(hv) < 5:
                continue
            comps.append((float(np.median(hv)), part.simplify(0.8 * k)))
    if DEBUG:
        print('comps', [(round(h, 1), round(g.area / k / k)) for h, g in comps])
    if len(comps) < 2:
        return None
    base = min(h for h, _ in comps)
    # a real roof step has a sharp edge; a sloped roof changes height gradually. Compare the roof just
    # inside each section's edge with the roof just outside it and keep only clear jumps (>= 2 m).
    okc = np.nonzero(~np.isnan(hgrid))[0]
    oy, ox = np.divmod(okc, W)
    ccx, ccy, chv = x0 + (ox + 0.5) * cs, y0 + (oy + 0.5) * cs, hgrid[okc]
    zones = []
    for h, g in comps:
        if h - base < 2.5 or g.is_empty:
            continue
        band_in = g.difference(g.buffer(-1.6 * cs))
        band_out = g.buffer(1.6 * cs).difference(g).intersection(p)
        hin = chv[shapely.contains_xy(band_in, ccx, ccy)]
        hout = chv[shapely.contains_xy(band_out, ccx, ccy)]
        if DEBUG:
            print('step', round(h, 1), len(hin), len(hout), hin.size and np.median(hin), hout.size and np.median(hout))
        if len(hin) >= 3 and len(hout) >= 3 and abs(np.median(hin) - np.median(hout)) < 2.0:
            continue
        zones.append((h, g))
    if not zones:
        return None
    return base, zones


def get(url: str, dest: Path | None = None) -> bytes:
    if dest and dest.exists():
        return dest.read_bytes()
    with urllib.request.urlopen(url, timeout=120) as r:
        data = r.read()
    if dest:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
    return data


def main():
    ept = json.loads(get(f"{BASE}/ept.json", CACHE / "ept.json"))
    b = ept["bounds"]
    index = load_json(PROCESSED / "buildings_index.json")
    # buildings come from buildings.geojson (index has only bbox); match by id
    feats = {f["properties"]["id"]: f for f in load_json(Path(__file__).resolve().parent.parent / "public" / "data" / "buildings.geojson")["features"]}
    polys = {}
    for it in index:
        f = feats.get(it["id"])
        if f is None:
            continue
        polys[it["id"]] = transform(lambda x, y, z=None: merc(np.asarray(x), np.asarray(y)), shape(f["geometry"]))
    boxes = [p.buffer(12).bounds for p in polys.values()]
    # buildings that already have OSM building:part outlines keep those; no LiDAR sections for them
    parts = [polys[it["id"]] for it in index if it.get("is_part") and it["id"] in polys]
    has_parts = {it["id"] for it in index if it["id"] in polys and not it.get("is_part") and any(polys[it["id"]].contains(q.representative_point()) for q in parts)}
    has_parts |= {it["id"] for it in index if it.get("is_part")}

    # walk the hierarchy, keeping nodes whose x/y extent touches a building box
    def node_box(d, x, y):
        s = (b[3] - b[0]) / 2 ** d
        return (b[0] + x * s, b[1] + y * s, b[0] + (x + 1) * s, b[1] + (y + 1) * s)

    def touches(nb):
        return any(not (bx[2] < nb[0] or bx[0] > nb[2] or bx[3] < nb[1] or bx[1] > nb[3]) for bx in boxes)

    keys, pending = [], ["0-0-0-0"]
    while pending:
        hk = pending.pop()
        h = json.loads(get(f"{BASE}/ept-hierarchy/{hk}.json", CACHE / "hierarchy" / f"{hk}.json"))
        for k, cnt in h.items():
            d, x, y, _ = map(int, k.split("-"))
            if not touches(node_box(d, x, y)):
                continue
            if cnt == -1:
                pending.append(k)
            elif cnt > 0:
                keys.append((k, cnt))
    total = sum(c for _, c in keys)
    print(f"{len(keys)} tiles, {total:,} points")

    def load(k):
        raw = get(f"{BASE}/ept-data/{k}.laz", CACHE / "data" / f"{k}.laz")
        las = laspy.read(__import__("io").BytesIO(raw))
        return np.column_stack([las.x, las.y, las.z, las.classification]).astype(np.float64)

    with ThreadPoolExecutor(8) as ex:
        chunks = list(ex.map(lambda kc: load(kc[0]), keys))
    pts = np.concatenate(chunks)
    print(f"loaded {len(pts):,} points; classes", {int(c): int(n) for c, n in zip(*np.unique(pts[:, 3], return_counts=True))})
    # drop noise / withheld classes (7 low noise, 18 high noise)
    pts = pts[~np.isin(pts[:, 3], (7, 18))]

    # simple grid index for fast footprint queries
    cell = 20.0
    gx = np.floor(pts[:, 0] / cell).astype(np.int64)
    gy = np.floor(pts[:, 1] / cell).astype(np.int64)
    order = np.lexsort((gy, gx))
    pts, gx, gy = pts[order], gx[order], gy[order]
    keyarr = gx * 1_000_000 + gy
    uniq, start = np.unique(keyarr, return_index=True)
    end = np.append(start[1:], len(keyarr))
    lookup = dict(zip(uniq.tolist(), zip(start.tolist(), end.tolist())))

    def query(bounds):
        x0, y0, x1, y1 = (math.floor(v / cell) for v in bounds)
        parts = [pts[s:e] for i in range(x0, x1 + 1) for j in range(y0, y1 + 1) if (se := lookup.get(i * 1_000_000 + j)) for s, e in [se]]
        return np.concatenate(parts) if parts else np.empty((0, 4))

    # Web Mercator stretches distances by 1/cos(lat); buffers below are in true metres
    k = 1 / math.cos(math.radians(33.585))
    out, skipped = {}, {}
    for bid, p in polys.items():
        near = query(p.buffer(9 * k).bounds)
        if not len(near):
            skipped[bid] = "no points"
            continue
        ring = p.buffer(8 * k).difference(p.buffer(3 * k))
        g = near[(near[:, 3] == 2) & contains_xy(ring, near[:, 0], near[:, 1])]
        if len(g) < 10:
            skipped[bid] = "too few ground returns around it"
            continue
        ground = float(np.median(g[:, 2]))
        inner = p.buffer(-1 * k)
        if inner.is_empty or inner.area < 4 * k * k:
            inner = p
        ins = near[contains_xy(inner, near[:, 0], near[:, 1])]
        if len(ins) < 8:
            skipped[bid] = "too few returns inside the footprint"
            continue
        hag = ins[:, 2] - ground
        roof = hag[(ins[:, 3] != 2) & (hag > 2.0)]
        cover = len(roof) / len(ins)
        if len(roof) < 8 or cover < 0.5:
            skipped[bid] = f"mostly ground inside the footprint (roof share {cover:.0%}); likely built after the 2018 survey"
            continue
        rec = {"ground_m": round(ground, 2), "roof_m": round(float(np.median(roof)), 1),
               "top_m": round(float(np.percentile(roof, 98)), 1), "n": int(len(roof)), "cover": round(cover, 2)}
        if bid not in has_parts:
            full = near[contains_xy(p, near[:, 0], near[:, 1])]
            area_m2 = p.area / (k * k)
            z = roof_zones(p, full, ground, k, max(40.0, 0.03 * area_m2))
            if z:
                base, zones = z
                rec["base_m"] = round(base, 1)
                rec["zones"] = []
                for h, g in sorted(zones, key=lambda t: t[0]):
                    ring = lambda r: [[round(float(a), 6), round(float(b_), 6)] for a, b_ in zip(*unmerc(*np.asarray(r.coords).T))]
                    rec["zones"].append({"h": round(h, 1), "coords": [ring(g.exterior)] + [ring(i) for i in g.interiors]})
        out[bid] = rec
    save_json(PROCESSED / "lidar_heights.json", {
        "dataset": NAME, "source": f"{BASE}/ept.json",
        "licence": "USGS 3D Elevation Program, public domain",
        "method": "roof_m = median height above surrounding ground of non-ground returns inside the footprint (shrunk 1 m); ground = median ground-class return 3-8 m outside the footprint",
        "buildings": out, "skipped": skipped})
    print(f"measured {len(out)}, skipped {len(skipped)}, with roof sections {sum(1 for v in out.values() if 'zones' in v)}")


if __name__ == "__main__":
    main()
