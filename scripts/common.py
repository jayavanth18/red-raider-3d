"""Shared helpers for the Red Raider 3D data pipeline.

All scripts run from the project root with the project venv:
    .venv/Scripts/python scripts/<name>.py
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

try:  # Windows consoles default to cp1252; our reports contain non-ASCII characters
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
except Exception:  # noqa: BLE001
    pass

from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import polygonize, unary_union

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
CURATED = ROOT / "data" / "curated"
REPORTS = ROOT / "data" / "reports"
PROCESSED = ROOT / "data" / "processed"
PUBLIC_DATA = ROOT / "public" / "data"
RESOURCES = ROOT / "Resources"  # read-only originals

OSM_EXTRACT = RAW / "osm" / "osm_extract.json"
CAMPUS_WAY_ID = 460896580  # OSM way: amenity=university, name=Texas Tech University

# Local tangent-plane origin (approx. campus centre). Metres east/north.
LAT0 = 33.5843
LON0 = -101.8783
_M_PER_DEG_LAT = 111_132.954 - 559.822 * math.cos(2 * math.radians(LAT0))
_M_PER_DEG_LON = 111_412.84 * math.cos(math.radians(LAT0))


def to_local(lon: float, lat: float) -> tuple[float, float]:
    return ((lon - LON0) * _M_PER_DEG_LON, (lat - LAT0) * _M_PER_DEG_LAT)


def to_lonlat(x: float, y: float) -> tuple[float, float]:
    return (LON0 + x / _M_PER_DEG_LON, LAT0 + y / _M_PER_DEG_LAT)


def load_json(path: Path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save_json(path: Path, obj, compact: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        if compact:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        else:
            json.dump(obj, f, ensure_ascii=False, indent=2)
            f.write("\n")


def load_osm_elements():
    return load_json(OSM_EXTRACT)["elements"]


def _ring(geom) -> list[tuple[float, float]]:
    return [(p["lon"], p["lat"]) for p in geom if p is not None]


def element_polygon(el):
    """Return a shapely (Multi)Polygon in lon/lat for a closed way or multipolygon relation."""
    if el["type"] == "way":
        g = el.get("geometry")
        if not g or len(g) < 4:
            return None
        pts = _ring(g)
        if pts[0] != pts[-1]:
            return None
        poly = Polygon(pts)
        return poly if poly.is_valid else poly.buffer(0)
    if el["type"] == "relation":
        outers, inners = [], []
        for m in el.get("members", []):
            if m.get("type") != "way" or not m.get("geometry"):
                continue
            line = LineString(_ring(m["geometry"]))
            (inners if m.get("role") == "inner" else outers).append(line)
        if not outers:
            return None
        outer = unary_union(list(polygonize(unary_union(outers))))
        if inners:
            inner = unary_union(list(polygonize(unary_union(inners))))
            outer = outer.difference(inner)
        if outer.is_empty:
            return None
        return outer if outer.is_valid else outer.buffer(0)
    return None


def element_line(el):
    g = el.get("geometry")
    if el["type"] != "way" or not g or len(g) < 2:
        return None
    return LineString(_ring(g))


def osm_key(el) -> str:
    return f"{el['type'][0]}{el['id']}"  # e.g. w123, r456, n789


def local_polygon(poly):
    """Project a lon/lat shapely polygon to local metres."""
    from shapely.ops import transform

    return transform(lambda x, y, z=None: _vec_to_local(x, y), poly)


def _vec_to_local(xs, ys):
    import numpy as np

    xs = np.asarray(xs)
    ys = np.asarray(ys)
    return (xs - LON0) * _M_PER_DEG_LON, (ys - LAT0) * _M_PER_DEG_LAT


def polygons_of(geom):
    if geom is None or geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom]
    if isinstance(geom, MultiPolygon):
        return list(geom.geoms)
    return [g for g in getattr(geom, "geoms", []) if isinstance(g, Polygon)]


__all__ = [
    "ROOT", "RAW", "CURATED", "REPORTS", "PROCESSED", "PUBLIC_DATA", "RESOURCES", "OSM_EXTRACT",
    "CAMPUS_WAY_ID", "to_local", "to_lonlat", "load_json", "save_json", "load_osm_elements",
    "element_polygon", "element_line", "osm_key", "local_polygon", "polygons_of", "Point", "Polygon",
]
