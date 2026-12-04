"""Build the 3D campus geography from the fresh OSM extract.

Inputs  data/raw/osm/osm_extract.json, data/curated/{height_rules,building_overrides,housing}.json,
        data/processed/official_numbers.json, data/raw/housing/osm_housing_candidates.json
Outputs public/data/buildings.geojson   every building footprint (campus, housing, context) with height + provenance
        public/data/ground.geojson      land areas (grass, pitches, parking, water, ...)
        public/data/lines.geojson       roads, footpaths, sidewalks, rail
        public/data/trees.geojson       low-poly tree crowns (from OSM natural=tree)
        public/data/campus.geojson      campus boundary (OSM way 460896580)
        data/processed/buildings_index.json   detailed per-building info for search/info panels
"""
from __future__ import annotations

import math
import re
import sys
from collections import Counter
from pathlib import Path

from shapely.geometry import Point, Polygon, mapping, shape
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).parent))
from common import (  # noqa: E402
    CAMPUS_WAY_ID, CURATED, PROCESSED, PUBLIC_DATA, RAW, element_line, element_polygon, load_json,
    load_osm_elements, local_polygon, osm_key, save_json, to_lonlat, to_local,
)

# Core map area: campus + the student housing belt around it. Context buildings outside are dropped.
CORE = (-101.912, 33.565, -101.845, 33.612)  # minlon, minlat, maxlon, maxlat
MEMORIAL_PLAZA_RING = "w337402497"  # closed footway around the Memorial Circle flagpoles

# Residence halls confirmed on the 2021 University Student Housing map (Resources/Map-2021.pdf).
RESIDENCE_WORDS = ["Gordon", "Bledsoe", "Sneed", "Horn", "Knapp", "Wall/Gates", "Hulen", "Clement", "Chitwood",
                   "Weymouth", "Coleman", "West Village", "Carpenter/Wells", "Murray", "Honors Residence", "Stangel",
                   "Murdough", "Talkington"]

CATEGORY_RULES = [  # (category, regex on name) evaluated in order; first match wins
    ("library", r"\blibrary\b"),
    ("athletics", r"stadium|arena|athletic|sports|softball|soccer|baseball|football|track|basketball|tennis|golf|pressbox|indoor practice|womble|marsha sharp|rip griffin|dan law"),
    ("health", r"health sciences|medical|physicians|hospital|clinic|\bva\b|pain center|cancer|ronald mcdonald|geriatric|outpatient"),
    ("student_life", r"student union|recreation|wellness|\bpool\b|chapel|alumni|museum|theatre|theater|\bmusic\b|ranching heritage|international cultural|visitor|welcome|career|counsel|commons|wiggins|dining"),
    ("parking", r"garage|parking(?! services)"),
    ("services", r"physical plant|heating|cooling|co-generation|police|parking services|housing services|grounds|maintenance|warehouse|central heating|utility|substation|storage|transmitter|ktxt|kttz|communication services|incinerator|pump house|support center"),
    ("research", r"greenhouse|\bbarn\b|livestock|dairy|meat lab|research|institute|plant science|agricultural pavil|pavil+ion|\bwind\b|food technology|usda|innovation hub|laborator|cotton"),
    ("admin", r"administration|system office|system administration|development building|credit union|plaza office|president"),
]


def classify(tags: dict, name: str, on_campus: bool, housing_id: str | None) -> str:
    b = tags.get("building", "yes")
    if housing_id:
        return "offcampus_housing"
    if not on_campus:
        return "context"
    n = name.lower()
    if b == "dormitory" or "residence" in n or "residential" in n or any(w.lower() in n for w in RESIDENCE_WORDS):
        if "services" not in n:
            return "residence"
    if b in ("stadium", "grandstand") or tags.get("leisure") == "stadium":
        return "athletics"
    if b in ("hospital",):
        return "health"
    if b in ("greenhouse", "farm_auxiliary", "barn", "stable", "cowshed"):
        return "research"
    if b in ("parking",):
        return "parking"
    if b in ("roof", "shed", "service", "transformer_tower", "storage_tank"):
        return "services"
    for cat, rx in CATEGORY_RULES:
        if name and re.search(rx, n):
            return cat
    return "academic"


def parse_num(v):
    if v is None:
        return None
    m = re.match(r"^\s*([0-9]+(?:\.[0-9]+)?)\s*(m|ft|')?\s*$", str(v))
    if not m:
        return None
    x = float(m.group(1))
    if m.group(2) in ("ft", "'"):
        x *= 0.3048
    return x


def rnd(geom, nd=6):
    def r(c):
        return [round(c[0], nd), round(c[1], nd)]

    g = mapping(geom)
    if g["type"] == "Polygon":
        g["coordinates"] = [[r(c) for c in ring] for ring in g["coordinates"]]
    elif g["type"] == "MultiPolygon":
        g["coordinates"] = [[[r(c) for c in ring] for ring in poly] for poly in g["coordinates"]]
    elif g["type"] == "LineString":
        g["coordinates"] = [r(c) for c in g["coordinates"]]
    elif g["type"] == "MultiLineString":
        g["coordinates"] = [[r(c) for c in line] for line in g["coordinates"]]
    elif g["type"] == "Point":
        g["coordinates"] = r(g["coordinates"])
    return g


def in_core(poly) -> bool:
    minx, miny, maxx, maxy = poly.bounds
    return minx > CORE[0] and maxx < CORE[2] and miny > CORE[1] and maxy < CORE[3]


def placeholder_floors(rules, key, area):
    for r in rules["placeholder"].get(key, rules["placeholder"]["campus"]):
        if area <= r["max_area"]:
            return r["floors"]
    return 2


def main():
    rules = load_json(CURATED / "height_rules.json")
    overrides = load_json(CURATED / "building_overrides.json").get("buildings", {})
    housing = load_json(CURATED / "housing.json")["properties"]
    official = load_json(PROCESSED / "official_numbers.json")["by_osm_id"]
    lidar_file = PROCESSED / "lidar_heights.json"  # from scripts/fetch_lidar.py (needs network); optional
    lidar = load_json(lidar_file)["buildings"] if lidar_file.exists() else {}
    els = load_osm_elements()
    by_key = {osm_key(e): e for e in els}

    campus_poly = element_polygon(next(e for e in els if e["type"] == "way" and e["id"] == CAMPUS_WAY_ID))
    save_json(PUBLIC_DATA / "campus.geojson", {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"name": "Texas Tech University", "osm": f"w{CAMPUS_WAY_ID}"}, "geometry": rnd(campus_poly)}]}, compact=True)

    # housing areas (only those present in the main extract have geometry)
    housing_areas = []
    for h in housing:
        if h.get("osm") and h["osm"] in by_key:
            p = element_polygon(by_key[h["osm"]])
            if p is not None and not p.is_empty:
                housing_areas.append((h["id"], p))

    feats, index, stats = [], [], Counter()
    hsrc_count = Counter()
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "node" or not ("building" in t or "building:part" in t):
            continue
        poly = element_polygon(e)
        if poly is None or poly.is_empty or not in_core(poly):
            continue
        is_part = "building:part" in t and "building" not in t
        key = osm_key(e)
        rp = poly.representative_point()
        on_campus = campus_poly.contains(rp)
        hid = None
        if not on_campus:
            for hid_, hp in housing_areas:
                if hp.contains(rp):
                    hid = hid_
                    break
        ov = overrides.get(key, {})
        name = ov.get("official_name") or t.get("name") or ""
        cat = ov.get("category") or classify(t, name, on_campus, hid)
        area = local_polygon(poly).area
        btype = t.get("building", "")
        if cat == "context" and (area < 25 or btype in ("carport", "roof")):
            continue

        # ---- height model (see data/curated/height_rules.json)
        fh = rules["floor_height_m"].get(cat, rules["floor_height_m"]["default"])
        levels = parse_num(ov.get("floors")) or parse_num(t.get("building:levels"))
        roof_levels = parse_num(t.get("roof:levels")) or 0
        osm_h = parse_num(t.get("height"))
        if ov.get("height_m"):
            h, hs, hnote = float(ov["height_m"]), "verified", f"{ov.get('height_kind', 'official')} height from {ov.get('source')}"
        elif key in lidar:
            lm = lidar[key]
            if lm.get("zones"):
                h, hs = lm["base_m"], "lidar"
                hnote = (f"Measured from the USGS 2018 airborne LiDAR survey: the roof has {len(lm['zones']) + 1} sections, "
                         f"from {lm['base_m']:g} m to {max(z['h'] for z in lm['zones']):g} m above the ground (median of each section); highest points about {lm['top_m']:g} m")
            else:
                h, hs, hnote = lm["roof_m"], "lidar", f"Measured: median roof height above the surrounding ground in the USGS 2018 airborne LiDAR survey ({lm['n']:,} roof returns); highest points about {lm['top_m']:g} m"
        elif osm_h:
            h, hs, hnote = osm_h, "osm_height", "OSM height tag (mapper-reported, not independently verified)"
        elif levels:
            h = levels * fh + rules["roof_allowance_m"] + roof_levels * fh * 0.5
            src = "curated floor count" if ov.get("floors") else "OSM building:levels"
            hs, hnote = "floors", f"Estimated: {levels:g} floors ({src}) x {fh} m"
        else:
            pkey = cat if cat in rules["placeholder"] else ("context_house" if cat == "context" and btype in ("house", "detached", "garage", "shed") else ("context" if cat == "context" else "campus"))
            fl = placeholder_floors(rules, pkey, area)
            h = fl * fh + (0.5 if cat == "context" else rules["roof_allowance_m"])
            hs, hnote = "placeholder", f"Placeholder: no height data; typical for {cat.replace('_', ' ')} of this footprint size"
        if ov.get("render_height_m") is not None:  # drawn separately (e.g. stadium bowl in stadium.geojson)
            h, hs, hnote = float(ov["render_height_m"]), "modelled", ov.get("description") or "Drawn as a separate model"
        base = parse_num(t.get("min_height")) or 0.0
        h = round(max(h, base + (1.0 if hs == "modelled" else 2.0)), 1)
        hsrc_count[(cat == "context", hs)] += 1

        nums = official.get(key, [])
        no = ov.get("official_number") or (", ".join(sorted({n["number"] for n in nums})) if nums else None)
        no_conf = "verified" if ov.get("official_number") else (min((n["confidence"] for n in nums), key=lambda c: {"high": 0, "medium": 1}[c]) if nums else None)

        props = {"id": key, "c": cat, "h": h}
        if base:
            props["b"] = round(base, 1)
        if is_part:
            props["part"] = 1
        if cat != "context":
            props["hs"] = hs
            if name:
                props["n"] = name
            if no:
                props["no"] = no
            if hid:
                props["hid"] = hid
            if t.get("roof:colour"):
                props["rc"] = t["roof:colour"]
        # Context (non-campus, non-housing) buildings are background only: ~1 m precision keeps the file small.
        geom = rnd(poly.simplify(0.000004, preserve_topology=True), 5) if cat == "context" else rnd(poly)
        feats.append({"type": "Feature", "properties": props, "geometry": geom})
        if hs == "lidar" and lidar[key].get("zones"):
            # raised roof sections (towers, gyms, penthouses) measured by LiDAR, drawn on top of the main block;
            # they share the building's id so clicking or highlighting one selects the whole building
            for z in lidar[key]["zones"]:
                zp = {"id": key, "c": cat, "h": z["h"], "b": h, "part": 1, "sec": 1}
                if props.get("rc"):
                    zp["rc"] = props["rc"]
                feats.append({"type": "Feature", "properties": zp, "geometry": {"type": "Polygon", "coordinates": z["coords"]}})
        stats[cat] += 1

        if cat != "context":
            c = poly.centroid
            addr = " ".join(x for x in [t.get("addr:housenumber"), t.get("addr:street")] if x)
            index.append({
                "id": key, "name": name, "osm_name": t.get("name"), "category": cat, "on_campus": on_campus,
                "housing_id": hid, "center": [round(c.x, 6), round(c.y, 6)],
                "bbox": [round(v, 6) for v in poly.bounds], "area_m2": round(area),
                "height_m": max([h] + [z["h"] for z in lidar[key].get("zones", [])]) if hs == "lidar" else h,
                "height_source": hs, "height_note": hnote,
                "height_top_m": lidar[key]["top_m"] if hs == "lidar" else None,
                "levels": levels, "levels_source": ("curated" if ov.get("floors") else "osm") if levels else None,
                "roof_shape": t.get("roof:shape"), "roof_colour": t.get("roof:colour"),
                "official_number": no, "official_number_confidence": no_conf,
                "address": addr or None, "website": ov.get("website") or t.get("website"),
                "wikipedia": t.get("wikipedia"), "wikidata": t.get("wikidata"), "operator": t.get("operator"),
                "building_type": btype or t.get("building:part"), "aliases": ov.get("aliases", []),
                "description": ov.get("description"), "override_source": ov.get("source"), "is_part": is_part,
                "about": ov.get("about"), "about_source": ov.get("about_source"), "opening_hours": t.get("opening_hours"),
            })

    # draw parts and taller buildings last so they sit on top visually
    feats.sort(key=lambda f: (f["properties"]["c"] != "context", f["properties"].get("part", 0), f["properties"]["h"]))
    save_json(PUBLIC_DATA / "buildings.geojson", {"type": "FeatureCollection", "features": feats}, compact=True)
    save_json(PROCESSED / "buildings_index.json", index)

    # ---------------- ground areas
    AREA_KIND = {
        ("landuse", "grass"): "grass", ("leisure", "park"): "park", ("leisure", "garden"): "garden", ("landuse", "meadow"): "grass",
        ("leisure", "pitch"): "pitch", ("leisure", "track"): "track", ("leisure", "stadium"): "pitch", ("leisure", "playground"): "park",
        ("amenity", "parking"): "parking", ("natural", "water"): "water", ("landuse", "basin"): "water", ("leisure", "swimming_pool"): "water",
        ("natural", "sand"): "sand", ("natural", "wood"): "wood", ("landuse", "forest"): "wood", ("natural", "scrub"): "scrub",
        ("landuse", "farmland"): "farmland", ("landuse", "flowerbed"): "garden", ("natural", "wetland"): "wetland",
        ("leisure", "recreation_ground"): "grass", ("landuse", "recreation_ground"): "grass", ("leisure", "sports_centre"): None,
        ("highway", "pedestrian"): "plaza", ("place", "square"): "plaza", ("landuse", "village_green"): "grass",
        ("natural", "grassland"): "grass", ("leisure", "dog_park"): "park", ("landuse", "cemetery"): "grass",
    }
    order = {"farmland": 0, "wood": 1, "scrub": 1, "grass": 2, "park": 2, "garden": 3, "wetland": 3, "sand": 4, "parking": 5, "plaza": 5, "pitch": 6, "court": 6, "track": 7, "water": 8}
    SPORT_LABEL = {"beachvolleyball": "Sand volleyball", "basketball": "Basketball", "tennis": "Tennis", "pickleball": "Pickleball",
                   "soccer": "Soccer", "softball": "Softball", "baseball": "Baseball", "american_football": "Football", "multi": "Sports field"}
    area_labels = []
    ground = []
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "node" or "building" in t:
            continue
        kind = None
        for (k, v), kd in AREA_KIND.items():
            if t.get(k) == v:
                kind = kd
                break
        if not kind and t.get("amenity") == "fountain" and e["type"] != "node":
            kind = "water"  # e.g. the Pfluger Fountain basins at Memorial Circle
        if not kind and osm_key(e) == MEMORIAL_PLAZA_RING:
            # Memorial Circle's centre: OSM maps only the ring walk around the flagpoles (a closed footway, no
            # area tag). The inside is paved in reality, so it is drawn as plaza instead of park grass.
            kind = "plaza"
        if kind == "pitch" and (t.get("surface") == "sand" or t.get("sport") == "beachvolleyball"):
            kind = "sand"  # sand volleyball courts are sand, not grass
        elif kind == "pitch" and t.get("sport") in ("basketball", "tennis", "pickleball") and t.get("surface") not in ("grass", "artificial_turf"):
            kind = "court"  # hard courts
        if e["type"] != "node" and t.get("name") and t.get("leisure") in ("park", "pitch", "swimming_pool", "firepit", "sports_centre", "track"):
            lp = element_polygon(e)
            if lp is not None and not lp.is_empty and (CORE[0] < lp.centroid.x < CORE[2]) and (CORE[1] < lp.centroid.y < CORE[3]):
                area_labels.append({"type": "Feature", "properties": {"k": "label", "n": t["name"], "o": 99},
                                    "geometry": rnd(lp.representative_point())})
        elif e["type"] != "node" and t.get("leisure") == "pitch" and t.get("sport") in SPORT_LABEL:
            lp = element_polygon(e)
            if lp is not None and not lp.is_empty and (CORE[0] < lp.centroid.x < CORE[2]) and (CORE[1] < lp.centroid.y < CORE[3]):
                area_labels.append({"type": "Feature", "properties": {"k": "label", "n": SPORT_LABEL[t["sport"]], "o": 99, "small": 1},
                                    "geometry": rnd(lp.representative_point())})
        if not kind:
            continue
        if t.get("highway") == "pedestrian" and t.get("area") != "yes" and e["type"] == "way":
            continue
        poly = element_polygon(e)
        if poly is None or poly.is_empty:
            continue
        minx, miny, maxx, maxy = poly.bounds
        if maxx < CORE[0] or minx > CORE[2] or maxy < CORE[1] or miny > CORE[3]:
            continue
        p = {"k": kind, "o": 6 if t.get("leisure") == "pitch" and kind in ("sand", "court") else order.get(kind, 2)}
        if t.get("name") and kind in ("park", "pitch", "water", "parking", "plaza", "garden"):
            p["n"] = t["name"]
        if kind in ("pitch", "sand", "court") and t.get("sport"):
            p["sport"] = t["sport"]
        if kind == "parking":
            p["id"] = osm_key(e)
            if t.get("ref"):
                p["ref"] = t["ref"]
            if t.get("access"):
                p["access"] = t["access"]
        ground.append({"type": "Feature", "properties": p, "geometry": rnd(poly)})
    # named spots that are mapped as single points (e.g. the disc golf course)
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "node" and t.get("name") and t.get("leisure") in ("disc_golf_course", "firepit", "park"):
            if CORE[0] < e["lon"] < CORE[2] and CORE[1] < e["lat"] < CORE[3]:
                area_labels.append({"type": "Feature", "properties": {"k": "label", "n": t["name"] if t.get("leisure") != "disc_golf_course" else f"Disc golf ({t['name']})", "o": 99},
                                    "geometry": {"type": "Point", "coordinates": [round(e["lon"], 6), round(e["lat"], 6)]}})
    ground += area_labels
    ground.sort(key=lambda f: f["properties"]["o"])
    save_json(PUBLIC_DATA / "ground.geojson", {"type": "FeatureCollection", "features": ground}, compact=True)

    # ---------------- lines
    ROAD_CLASS = {
        "motorway": "motorway", "motorway_link": "motorway", "trunk": "motorway", "trunk_link": "motorway",
        "primary": "major", "primary_link": "major", "secondary": "major", "secondary_link": "major",
        "tertiary": "minor", "tertiary_link": "minor", "residential": "minor", "unclassified": "minor", "living_street": "minor",
        "service": "service", "track": "service",
        "footway": "path", "path": "path", "pedestrian": "path", "cycleway": "path", "bridleway": "path", "steps": "steps", "corridor": None,
    }
    lines = []
    for e in els:
        t = e.get("tags", {})
        if e["type"] != "way":
            continue
        cls = None
        if "highway" in t:
            cls = ROAD_CLASS.get(t["highway"])
            if t["highway"] == "footway" and t.get("footway") == "sidewalk":
                cls = "sidewalk"
            if t["highway"] == "footway" and t.get("footway") == "crossing":
                cls = "crossing"
            if t.get("area") == "yes":
                cls = None
        elif t.get("railway") in ("rail", "disused", "abandoned") and t.get("railway") == "rail":
            cls = "rail"
        # Streets come from the OpenFreeMap basemap (same OSM data); we ship the detailed pedestrian
        # network (paths, sidewalks, crossings, steps) and service roads that the basemap simplifies.
        if not cls or cls in ("motorway", "major", "minor"):
            continue
        ln = element_line(e)
        if ln is None:
            continue
        minx, miny, maxx, maxy = ln.bounds
        if maxx < CORE[0] or minx > CORE[2] or maxy < CORE[1] or miny > CORE[3]:
            continue
        p = {"k": cls}
        if t.get("name") and cls in ("motorway", "major", "minor", "service"):
            p["n"] = t["name"]
        if t.get("bridge") == "yes":
            p["br"] = 1
        if t.get("tunnel") == "yes":
            p["tu"] = 1
        lines.append({"type": "Feature", "properties": p, "geometry": rnd(ln)})
    save_json(PUBLIC_DATA / "lines.geojson", {"type": "FeatureCollection", "features": lines}, compact=True)

    # ---------------- trees: OSM natural=tree nodes -> octagonal crown polygons (rendered as 3D extrusions)
    trees = []
    tree_cells: set[tuple[int, int]] = set()
    bpolys = [shape(f["geometry"]) for f in feats]
    btree = STRtree(bpolys)
    for e in els:
        t = e.get("tags", {})
        if e["type"] != "node" or t.get("natural") != "tree":
            continue
        lon, lat = e["lon"], e["lat"]
        if not (CORE[0] < lon < CORE[2] and CORE[1] < lat < CORE[3]):
            continue
        if any(bpolys[i].contains(Point(lon, lat)) for i in btree.query(Point(lon, lat))):
            continue
        x, y = to_local(lon, lat)
        # thin dense rows: keep a tree only if no kept tree is in its 7 m cell or a directly adjacent cell
        cell = (math.floor(x / 7), math.floor(y / 7))
        if any((cell[0] + dx, cell[1] + dy) in tree_cells for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1))):
            continue
        tree_cells.add(cell)
        r = parse_num(t.get("diameter_crown"))
        r = (r / 2) if r else 3.2
        th = parse_num(t.get("height")) or 8.0
        ring = [to_lonlat(x + r * math.cos(a * math.pi / 4 + 0.39), y + r * math.sin(a * math.pi / 4 + 0.39)) for a in range(8)]
        ring.append(ring[0])
        trees.append({"type": "Feature", "properties": {"h": round(th, 1), "b": round(th * 0.35, 1)},
                      "geometry": rnd(Polygon(ring))})
    save_json(PUBLIC_DATA / "trees.geojson", {"type": "FeatureCollection", "features": trees}, compact=True)

    print("buildings by category", dict(stats))
    print("height sources (is_context, source):", dict(hsrc_count))
    print("ground", len(ground), "lines", len(lines), "trees", len(trees))


if __name__ == "__main__":
    main()
