"""Build dining, housing, facility and search data and link everything to buildings.

Inputs  data/curated/{dining,housing,notices}.json, data/raw/dining/*, data/raw/housing/osm_housing_candidates.json,
        data/processed/buildings_index.json, data/raw/osm/osm_extract.json, public/data/transit.json
Outputs public/data/dining.json, public/data/housing.json, public/data/places.json, public/data/buildings_info.json,
        public/data/notices.json, data/reports/dining_matching.md
"""
from __future__ import annotations

import html
import math
import re
import sys
from collections import defaultdict
from pathlib import Path

from shapely.geometry import Point, shape
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).parent))
from common import (  # noqa: E402
    CURATED, PROCESSED, PUBLIC_DATA, RAW, REPORTS, element_polygon, load_json, load_osm_elements, osm_key, save_json,
)

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def hav(lon1, lat1, lon2, lat2):
    lon1, lat1, lon2, lat2 = map(math.radians, (lon1, lat1, lon2, lat2))
    d = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371008.8 * 2 * math.asin(math.sqrt(d))


def to_24(t: str):
    t = t.strip().lower().replace(" ", "")
    if t in ("noon",):
        return "12:00"
    if t in ("midnight",):
        return "24:00"
    m = re.match(r"^(\d{1,2})(?::(\d{2}))?(am|pm)$", t)
    if not m:
        return None
    h, mi, ap = int(m.group(1)), int(m.group(2) or 0), m.group(3)
    if ap == "pm" and h != 12:
        h += 12
    if ap == "am" and h == 12:
        h = 0
    return f"{h:02d}:{mi:02d}"


def parse_hours(path: Path):
    s = path.read_text(encoding="utf-8", errors="replace")
    parts = re.split(r'<h3 id="([^"]+)"', s)
    out = {}
    for i in range(1, len(parts), 2):
        sid, body = parts[i], parts[i + 1]
        body = body.split("<h3", 1)[0]
        title = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", body.split("</h3>", 1)[0]))).strip(" >")
        periods = []
        # split into tables; a label (BREAKFAST/LUNCH/...) may precede a table
        segs = re.split(r"<table", body)
        label = None
        for j, seg in enumerate(segs):
            if j > 0:
                # meal-period labels (BREAKFAST, LUNCH, ...) are in the first header cell of the table
                th = re.search(r"<thead>.*?<th[^>]*>(.*?)</th>", seg, re.S)
                th_txt = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", th.group(1)))).strip() if th else ""
                if th_txt and th_txt.upper() not in ("OPEN", "CLOSE"):
                    label = th_txt.title()
                rows = re.findall(r'<tr>\s*<th[^>]*>(.*?)</th>(.*?)</tr>', seg, re.S)
                week = {}
                for day, cells in rows:
                    day = re.sub(r"<[^>]+>", "", day).strip()
                    if day not in DAYS:
                        continue
                    tds = [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", c))).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", cells, re.S)]
                    tds = [c for c in tds if c]
                    if not tds or tds[0].upper().startswith("CLOSED"):
                        week[day[:3].lower()] = None
                    elif len(tds) >= 2 and to_24(tds[0]) and to_24(tds[1]):
                        week[day[:3].lower()] = [to_24(tds[0]), to_24(tds[1])]
                    else:
                        week[day[:3].lower()] = {"raw": " ".join(tds)}
                if week:
                    periods.append({"label": label, "week": week})
                tail = seg.split("</table>", 1)[1] if "</table>" in seg else ""
            else:
                tail = seg
            txt = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", tail))).strip()
            m = re.search(r"\b(BREAKFAST|LUNCH|DINNER|BRUNCH|LATE NIGHT)\s*$", txt)
            label = m.group(1).title() if m else None
        notes_txt = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", body.rsplit("</table>", 1)[-1]))).strip()
        notes = []
        if "Cashless" in notes_txt:
            notes.append("Cashless location")
        if "Transact" in notes_txt:
            notes.append("Transact Mobile Ordering available")
        m = re.search(r"Will be closed for home football games(.*)", notes_txt)
        if m:
            body = re.sub(r"(\d+)\s+(st|nd|rd|th)\b", r"\1\2", m.group(1))
            dates = re.findall(r"(January|February|March|April|May|June|July|August|September|October|November|December)((?:[\s,&]*\d+(?:st|nd|rd|th))+)", body)
            game_days = [f"{mon} {', '.join(re.findall(r'\d+(?:st|nd|rd|th)', ds))}" for mon, ds in dates]
            notes.append("Closed on home football game days" + (f": {'; '.join(game_days)}" if game_days else ""))
        out[sid] = {"title": title, "periods": periods, "notes": notes}
    return out


def main():
    dining_cur = load_json(CURATED / "dining.json")
    housing_cur = load_json(CURATED / "housing.json")
    notices = load_json(CURATED / "notices.json")
    bidx = load_json(PROCESSED / "buildings_index.json")
    transit = load_json(PUBLIC_DATA / "transit.json")
    bgeo = load_json(PUBLIC_DATA / "buildings.geojson")["features"]
    hours = parse_hours(RAW / "dining" / "dining_hours.html")

    named = [f for f in bgeo if f["properties"]["c"] != "context" and not f["properties"].get("sec")]  # sec = LiDAR roof section of a building
    polys = [shape(f["geometry"]) for f in named]
    tree = STRtree(polys)
    binfo = {b["id"]: b for b in bidx}

    # official map links -> coordinates
    coords = {}
    for line in (RAW / "dining" / "directory_maplinks_resolved.tsv").read_text(encoding="utf-8", errors="replace").splitlines():
        name, url = line.split("\t")
        m = re.search(r"search/(-?\d+\.\d+),\+?(-?\d+\.\d+)", url) or re.search(r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)", url)
        if m:
            coords[name.replace("�", "é")] = (float(m.group(2)), float(m.group(1)))

    def host_for(lon, lat, host_label):
        pt = Point(lon, lat)
        cands = [int(i) for i in tree.query(pt.buffer(0.0004))]
        inside = [i for i in cands if polys[i].contains(pt)]
        words = {w for w in re.split(r"[^a-z]+", host_label.lower()) if len(w) > 3 and w not in ("hall", "building", "center", "talkington", "complex")}
        def name_ok(i):
            n = (named[i]["properties"].get("n") or "").lower()
            return bool(words & set(re.split(r"[^a-z]+", n))) or not words
        if inside:
            i = min(inside, key=lambda k: polys[k].area)
            return named[i]["properties"]["id"], ("inside" if name_ok(i) else "inside-name-differs"), 0.0
        if cands:
            i = min(cands, key=lambda k: polys[k].distance(pt))
            d = hav(lon, lat, *polys[i].exterior.interpolate(polys[i].exterior.project(pt)).coords[0]) if polys[i].geom_type == "Polygon" else 0
            return named[i]["properties"]["id"], ("nearest" if name_ok(i) else "nearest-name-differs"), round(d, 1)
        return None, "none", None

    rep = ["# Dining outlet -> building matching", "", "Official coordinates are the Google Maps links published in the TTU dining directory.",
           "A match is **verified** when the official point lies inside the OSM footprint *and* the building name agrees with the host named in the listing.", "",
           "| Outlet | Listed host | Official point | OSM building | Result |", "|---|---|---|---|---|"]
    outlets = []
    for o in dining_cur["outlets"]:
        c = coords.get(o["directory_name"])
        bid, how, dist = (None, "no official coordinates", None)
        if c:
            bid, how, dist = host_for(c[0], c[1], o["host"])
        # Explicit override when OSM separates a named wing (e.g. The Commons food court attached to Talkington Hall)
        status = "verified" if how == "inside" else ("verified-nearby" if how == "nearest" and dist is not None and dist <= 15 else "needs-review")
        hrs = hours.get(o["hours_id"]) if o.get("hours_id") else None
        rec = {k: v for k, v in o.items() if k not in ("directory_name", "hours_id")}
        rec.update({
            "building": bid, "building_name": binfo.get(bid, {}).get("name") if bid else None,
            "location_status": status, "lonlat": [round(c[0], 6), round(c[1], 6)] if c else None,
            "hours": hrs["periods"] if hrs else None, "hours_notes": hrs["notes"] if hrs else [],
            "hours_source": dining_cur["sources"]["hours"] if hrs else None,
            "directory_source": dining_cur["sources"]["directory"], "collected": dining_cur["collected"],
            "floor": o.get("floor"),
        })
        outlets.append(rec)
        rep.append(f"| {o['name']} ({o['id']}) | {o['host']} | {c and f'{c[1]:.6f}, {c[0]:.6f}'} | {bid} {binfo.get(bid, {}).get('name', '') if bid else ''} | {how}{f' ({dist} m)' if dist else ''} → **{status}** |")
    missing_hours = [o["id"] for o in outlets if o["hours"] is None]
    rep += ["", f"Outlets without published weekly hours: {', '.join(missing_hours) or 'none'}.",
            f"Hours sections parsed: {len(hours)} ({', '.join(sorted(hours))})."]
    (REPORTS / "dining_matching.md").write_text("\n".join(rep) + "\n", encoding="utf-8")

    by_building = defaultdict(list)
    for o in outlets:
        if o["building"]:
            by_building[o["building"]].append(o["id"])
    save_json(PUBLIC_DATA / "dining.json", {"collected": dining_cur["collected"], "sources": dining_cur["sources"], "outlets": outlets,
                                             "by_building": by_building}, compact=True)

    # ---------- housing
    els = load_osm_elements()
    by_key = {osm_key(e): e for e in els}
    cand = {osm_key(e): e for e in load_json(RAW / "housing" / "osm_housing_candidates.json")["elements"]}
    stops = transit["stops"]
    campus_named = [b for b in bidx if b["on_campus"] and b["name"] and not b["is_part"]]
    houses = []
    area_feats = []
    from shapely.geometry import mapping
    for h in housing_cur["properties"]:
        rec = dict(h)
        loc = None
        if h.get("osm") and h["osm"] in by_key:
            p = element_polygon(by_key[h["osm"]])
            if p is not None:
                c = p.representative_point()
                loc = [round(c.x, 6), round(c.y, 6)]
                rec["bbox"] = [round(v, 6) for v in p.bounds]
                rec["outline"] = True
                if p.geom_type in ("Polygon", "MultiPolygon"):
                    g = mapping(p.simplify(0.000005))
                    area_feats.append({"type": "Feature", "properties": {"id": h["id"], "n": h["name"]}, "geometry": g})
        elif h.get("osm") and h["osm"] in cand:
            e = cand[h["osm"]]
            c = e.get("center") or {"lat": e.get("lat"), "lon": e.get("lon")}
            loc = [round(c["lon"], 6), round(c["lat"], 6)]
        rec["lonlat"] = loc
        if h.get("ttu_page"):
            rec["ttu_url"] = f"https://www.depts.ttu.edu/housing/Off_Campus_Housing/Housing_Property_Options/{h['ttu_page']}/index.php"
        if loc:
            ns = sorted(stops, key=lambda s: hav(loc[0], loc[1], s["lon"], s["lat"]))[:4]
            rec["nearest_stops"] = [{"stop": s["id"], "name": s["n"], "straight_m": round(hav(loc[0], loc[1], s["lon"], s["lat"]))} for s in ns]
            nb = sorted(campus_named, key=lambda b: hav(loc[0], loc[1], *b["center"]))[:1]
            rec["nearest_campus_building"] = {"id": nb[0]["id"], "name": nb[0]["name"], "straight_m": round(hav(loc[0], loc[1], *nb[0]["center"]))} if nb else None
            rec["buildings_3d"] = sum(1 for b in bidx if b.get("housing_id") == h["id"])
        houses.append(rec)
    save_json(PUBLIC_DATA / "housing_areas.geojson", {"type": "FeatureCollection", "features": area_feats}, compact=True)
    save_json(PUBLIC_DATA / "housing.json", {"collected": housing_cur["collected"], "source": "https://www.depts.ttu.edu/housing/Off_Campus_Housing/Housing_Property_Options/", "properties": houses}, compact=True)

    # ---------- facilities & nearby food from OSM
    FAC = {("amenity", "atm"): "ATM", ("amenity", "bank"): "Bank", ("amenity", "post_office"): "Post office", ("amenity", "pharmacy"): "Pharmacy",
           ("amenity", "police"): "Police", ("amenity", "clinic"): "Clinic", ("amenity", "doctors"): "Clinic", ("amenity", "hospital"): "Hospital",
           ("amenity", "library"): "Library", ("amenity", "bicycle_parking"): None, ("amenity", "charging_station"): "EV charging",
           ("amenity", "place_of_worship"): "Place of worship", ("amenity", "theatre"): "Theatre", ("amenity", "arts_centre"): "Arts centre",
           ("tourism", "museum"): "Museum", ("tourism", "artwork"): "Public art", ("tourism", "attraction"): "Landmark", ("historic", "memorial"): "Memorial",
           ("leisure", "stadium"): "Stadium", ("leisure", "sports_centre"): "Sports centre", ("amenity", "parking"): "Parking",
           ("shop", "supermarket"): "Grocery", ("shop", "convenience"): "Convenience store", ("amenity", "fuel"): None,
           ("amenity", "bicycle_rental"): "Bike/scooter rental", ("amenity", "toilets"): "Restroom", ("amenity", "drinking_water"): None,
           ("amenity", "fountain"): "Fountain", ("amenity", "studio"): None,
           ("leisure", "park"): "Park", ("leisure", "pitch"): "Sports field", ("leisure", "disc_golf_course"): "Disc golf course",
           ("leisure", "firepit"): "Bonfire pit", ("leisure", "track"): "Running track"}
    NAMED_ONLY = {"Park", "Sports field", "Running track"}  # unnamed fields and lawns would just be clutter
    place_info = load_json(CURATED / "places_info.json")["places"]
    FOOD = {"restaurant", "fast_food", "cafe", "food_court", "ice_cream", "bar", "pub"}
    from common import CAMPUS_WAY_ID
    campus_poly = element_polygon(next(e for e in els if e["type"] == "way" and e["id"] == CAMPUS_WAY_ID))
    facilities, food_osm = [], []
    for e in els:
        t = e.get("tags", {})
        name = t.get("name")
        if e["type"] == "node":
            lon, lat = e["lon"], e["lat"]
        else:
            b = e.get("bounds")
            if not b:
                continue
            lon, lat = (b["minlon"] + b["maxlon"]) / 2, (b["minlat"] + b["maxlat"]) / 2
        if not (-101.912 < lon < -101.845 and 33.565 < lat < 33.612):
            continue
        on_c = campus_poly.contains(Point(lon, lat))
        if t.get("amenity") in FOOD and name and not on_c:
            food_osm.append({"id": osm_key(e), "name": name, "kind": t.get("amenity"), "cuisine": t.get("cuisine"), "lonlat": [round(lon, 6), round(lat, 6)],
                             "address": " ".join(x for x in [t.get("addr:housenumber"), t.get("addr:street")] if x) or None,
                             "website": t.get("website"), "opening_hours": t.get("opening_hours")})
            continue
        for (k, v), label in FAC.items():
            if t.get(k) == v and label and (on_c or k in ("shop",) and False):
                if k == "amenity" and v == "parking" and not name and not t.get("ref"):
                    break
                if label in NAMED_ONLY and not name:
                    break
                rec = {"id": osm_key(e), "name": name or t.get("ref") or label, "kind": label, "lonlat": [round(lon, 6), round(lat, 6)],
                       "ref": t.get("ref"), "access": t.get("access")}
                info = place_info.get(osm_key(e))
                if info:
                    rec.update({"name": info.get("name") or rec["name"], "about": info["about"], "about_source": info["source"],
                                "website": info.get("website"), "map_note": info.get("map_note")})
                elif t.get("description") and label == "Disc golf course":
                    rec["about"] = [t["description"]]
                    rec["about_source"] = "OpenStreetMap description tag"
                if t.get("opening_hours"):
                    rec["opening_hours"] = t["opening_hours"]
                facilities.append({k2: v2 for k2, v2 in rec.items() if v2 is not None})
                break
    # off-campus places students use (food, groceries, stores, services) across Lubbock, with walk/bus reachability
    from around import build_around
    food_osm = build_around(campus_poly, transit, load_json(PUBLIC_DATA / "walk_graph.json"), bidx)
    save_json(PUBLIC_DATA / "facilities.json", {"source": "OpenStreetMap", "facilities": facilities, "nearby_food": food_osm}, compact=True)

    # ---------- per-building info & search index
    binfo_out = {}
    for b in bidx:
        if b["category"] == "context":
            continue
        binfo_out[b["id"]] = {k: v for k, v in b.items() if v not in (None, [], False) and k not in ("osm_name",)}
        if b.get("osm_name") and b["osm_name"] != b["name"]:
            binfo_out[b["id"]]["osm_name"] = b["osm_name"]
    save_json(PUBLIC_DATA / "buildings_info.json", binfo_out, compact=True)

    places = []
    for b in bidx:
        if b["name"] and not b["is_part"]:
            places.append({"t": "building", "id": b["id"], "n": b["name"], "s": b["category"], "ll": b["center"],
                           "k": " ".join(filter(None, [b.get("official_number") or "", " ".join(b.get("aliases", []))]))})
    for o in outlets:
        if o["lonlat"]:
            places.append({"t": "dining", "id": o["id"], "n": o["name"], "s": f"{o['category']} · {o['host']}", "ll": o["lonlat"], "b": o["building"],
                           "k": " ".join([o.get("brand") or "", " ".join(c["name"] for c in o.get("concepts", [])), " ".join(o.get("featured", []))])})
            for c in o.get("concepts", []):
                if "See separate" in c.get("note", ""):
                    continue
                places.append({"t": "concept", "id": o["id"], "n": c["name"], "s": f"inside {o['name']} · {o['host']}", "ll": o["lonlat"], "b": o["building"], "k": c.get("note", "")})
    for h in houses:
        if h["lonlat"]:
            places.append({"t": "housing", "id": h["id"], "n": h["name"], "s": h.get("address") or "Student housing", "ll": h["lonlat"]})
    for s in stops:
        places.append({"t": "stop", "id": s["id"], "n": s["n"], "s": "Citibus stop", "ll": [s["lon"], s["lat"]]})
    for f in facilities:
        if f["kind"] not in ("Parking",) or f.get("ref"):
            places.append({"t": "facility", "id": f["id"], "n": f["name"], "s": f["kind"], "ll": f["lonlat"]})
    for f in food_osm:
        sub = (f.get("cuisine") or f["kind"]).split(";")[0].replace("_", " ") if f["group"] == "food" else f["kind"]
        # the street tells apart chains with several branches (three Walmart Supercenters, many Sonics)
        where = f" · {f['address']}" if f.get("address") else ""
        places.append({"t": "food", "id": f["id"], "n": f["name"], "s": f"Off campus · {sub}{where}", "ll": f["lonlat"], "k": f["kind"]})
    save_json(PUBLIC_DATA / "places.json", places, compact=True)
    save_json(PUBLIC_DATA / "notices.json", notices, compact=True)

    print("outlets", len(outlets), {s: sum(o["location_status"] == s for o in outlets) for s in ("verified", "verified-nearby", "needs-review")})
    for o in outlets:
        if o["location_status"] != "verified":
            print("  ", o["id"], o["location_status"], o["building"], o["building_name"])
    print("housing located", sum(1 for h in houses if h["lonlat"]), "/", len(houses), "facilities", len(facilities), "nearby food", len(food_osm), "places", len(places))


if __name__ == "__main__":
    main()
