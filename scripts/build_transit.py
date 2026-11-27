"""Convert the Citibus static GTFS feed into a compact JSON for in-browser journey planning.

Input   data/raw/gtfs/lubbock-tx-us.zip (+ downloaded_at.txt)
Output  public/data/transit.json, public/data/transit_shapes.geojson

Nothing about the schedule is changed or assumed: calendars and calendar_dates are copied as-is and
the browser decides service per date. Times are kept in seconds after midnight (GTFS allows > 24:00).
"""
from __future__ import annotations

import csv
import io
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

from shapely.geometry import LineString

sys.path.insert(0, str(Path(__file__).parent))
from common import PUBLIC_DATA, RAW, save_json  # noqa: E402

GTFS_ZIP = RAW / "gtfs" / "lubbock-tx-us.zip"
FEED_URL = "https://data.trilliumtransit.com/gtfs/lubbock-tx-us/lubbock-tx-us.zip"


def read(z, name):
    if name not in z.namelist():
        return []
    with z.open(name) as f:
        return list(csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig")))


def secs(t):
    h, m, s = (int(x) for x in t.strip().split(":"))
    return h * 3600 + m * 60 + s


def main():
    z = zipfile.ZipFile(GTFS_ZIP)
    agency = read(z, "agency.txt")
    feed_info = (read(z, "feed_info.txt") or [{}])[0]
    routes = read(z, "routes.txt")
    stops = read(z, "stops.txt")
    trips = read(z, "trips.txt")
    stop_times = read(z, "stop_times.txt")
    calendar = read(z, "calendar.txt")
    cal_dates = read(z, "calendar_dates.txt")
    shapes = read(z, "shapes.txt")
    transfers = read(z, "transfers.txt")
    fare_attr = read(z, "fare_attributes.txt")
    fare_rules = read(z, "fare_rules.txt")
    downloaded = (RAW / "gtfs" / "downloaded_at.txt").read_text().strip() if (RAW / "gtfs" / "downloaded_at.txt").exists() else None

    services, svc_idx = [], {}
    for c in calendar:
        svc_idx[c["service_id"]] = len(services)
        services.append({
            "id": c["service_id"], "name": c.get("service_name") or c["service_id"],
            "days": [int(c[d]) for d in ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")],
            "start": c["start_date"], "end": c["end_date"], "add": [], "remove": [], "holidays": {},
        })
    for d in cal_dates:
        sid = d["service_id"]
        if sid not in svc_idx:  # service defined only by calendar_dates
            svc_idx[sid] = len(services)
            services.append({"id": sid, "name": sid, "days": [0] * 7, "start": d["date"], "end": d["date"], "add": [], "remove": [], "holidays": {}})
        s = services[svc_idx[sid]]
        (s["add"] if d["exception_type"] == "1" else s["remove"]).append(d["date"])
        if d.get("holiday_name"):
            s["holidays"][d["date"]] = d["holiday_name"]
        s["start"] = min(s["start"], d["date"]) if d["exception_type"] == "1" else s["start"]
        s["end"] = max(s["end"], d["date"]) if d["exception_type"] == "1" else s["end"]

    st_by_trip = defaultdict(list)
    for r in stop_times:
        st_by_trip[r["trip_id"]].append(r)
    used_stops = set()
    route_ids = {r["route_id"] for r in routes}

    pattern_key, patterns, out_trips = {}, [], []
    stop_index, stop_list = {}, []
    stops_by_id = {s["stop_id"]: s for s in stops}

    def sidx(stop_id):
        if stop_id not in stop_index:
            s = stops_by_id[stop_id]
            stop_index[stop_id] = len(stop_list)
            stop_list.append({"id": stop_id, "n": s["stop_name"].strip(), "lat": round(float(s["stop_lat"]), 6), "lon": round(float(s["stop_lon"]), 6),
                              **({"code": s["stop_code"]} if s.get("stop_code") else {}),
                              **({"wc": int(s["wheelchair_boarding"])} if s.get("wheelchair_boarding") not in (None, "", "0") else {})})
        return stop_index[stop_id]

    skipped = 0
    for t in trips:
        if t["route_id"] not in route_ids or t["service_id"] not in svc_idx:
            skipped += 1
            continue
        sts = sorted(st_by_trip[t["trip_id"]], key=lambda r: int(r["stop_sequence"]))
        if len(sts) < 2 or any(not r["departure_time"].strip() or not r["arrival_time"].strip() for r in sts):
            skipped += 1
            continue
        seq = tuple(r["stop_id"] for r in sts)
        pickup = tuple(int(r.get("pickup_type") or 0) for r in sts)
        drop = tuple(int(r.get("drop_off_type") or 0) for r in sts)
        key = (t["route_id"], t.get("direction_id", ""), seq, t.get("shape_id", ""), t.get("trip_headsign", ""), pickup, drop)
        if key not in pattern_key:
            pattern_key[key] = len(patterns)
            patterns.append({"r": t["route_id"], "d": int(t["direction_id"]) if t.get("direction_id") else 0,
                             "h": t.get("trip_headsign", "").strip(), "sh": t.get("shape_id", ""),
                             "s": [sidx(x) for x in seq],
                             **({"np": [i for i, v in enumerate(pickup) if v == 1]} if any(v == 1 for v in pickup) else {}),
                             **({"nd": [i for i, v in enumerate(drop) if v == 1]} if any(v == 1 for v in drop) else {})})
        arr = [secs(r["arrival_time"]) for r in sts]
        dep = [secs(r["departure_time"]) for r in sts]
        rec = {"p": pattern_key[key], "sv": svc_idx[t["service_id"]], "dep": dep, "id": t["trip_id"]}
        if arr != dep:
            rec["arr"] = arr
        out_trips.append(rec)
        used_stops.update(seq)

    # sort trips by pattern then first departure (the planner relies on this)
    out_trips.sort(key=lambda r: (r["p"], r["dep"][0]))

    out_routes = []
    used_routes = {p["r"] for p in patterns}
    for r in sorted(routes, key=lambda r: int(r.get("route_sort_order") or 999)):
        if r["route_id"] not in used_routes:
            continue
        out_routes.append({"id": r["route_id"], "short": r["route_short_name"].strip(), "long": r["route_long_name"].strip(),
                           "color": "#" + (r.get("route_color") or "666666"), "text": "#" + (r.get("route_text_color") or "ffffff"),
                           "url": r.get("route_url") or None, "type": int(r["route_type"])})

    # route shapes (one feature per shape used by a pattern)
    pts = defaultdict(list)
    for s in shapes:
        pts[s["shape_id"]].append((int(s["shape_pt_sequence"]), float(s["shape_pt_lon"]), float(s["shape_pt_lat"])))
    feats = []
    shape_routes = defaultdict(set)
    for p in patterns:
        if p["sh"]:
            shape_routes[p["sh"]].add(p["r"])
    for sh, rids in shape_routes.items():
        if sh not in pts:
            continue
        line = LineString([(x, y) for _, x, y in sorted(pts[sh])]).simplify(0.00001)
        for rid in sorted(rids):
            feats.append({"type": "Feature", "properties": {"route": rid, "shape": sh},
                          "geometry": {"type": "LineString", "coordinates": [[round(x, 6), round(y, 6)] for x, y in line.coords]}})
    save_json(PUBLIC_DATA / "transit_shapes.geojson", {"type": "FeatureCollection", "features": feats}, compact=True)

    tr = []
    for t in transfers:
        if t["from_stop_id"] in stop_index and t["to_stop_id"] in stop_index:
            tr.append([stop_index[t["from_stop_id"]], stop_index[t["to_stop_id"]], int(t.get("transfer_type") or 0),
                       int(t["min_transfer_time"]) if t.get("min_transfer_time") else None])

    fares = []
    fare_by_id = {f["fare_id"]: f for f in fare_attr}
    for fr in fare_rules:
        f = fare_by_id.get(fr["fare_id"])
        if f and fr.get("route_id"):
            fares.append({"route": fr["route_id"], "price": f["price"], "currency": f["currency_type"]})

    meta = {
        "agency": agency[0]["agency_name"] if agency else "Citibus",
        "agency_url": agency[0].get("agency_url") if agency else None,
        "agency_phone": agency[0].get("agency_phone") if agency else None,
        "timezone": agency[0].get("agency_timezone", "America/Chicago") if agency else "America/Chicago",
        "feed_url": FEED_URL, "downloaded_at": downloaded,
        "feed_publisher": feed_info.get("feed_publisher_name"), "feed_version": feed_info.get("feed_version"),
        "feed_start": feed_info.get("feed_start_date"), "feed_end": feed_info.get("feed_end_date"),
        "license": feed_info.get("feed_license") or None,
        "counts": {"routes": len(out_routes), "stops": len(stop_list), "patterns": len(patterns), "trips": len(out_trips), "skipped_trips": skipped},
    }
    save_json(PUBLIC_DATA / "transit.json", {"meta": meta, "services": services, "routes": out_routes, "stops": stop_list,
                                             "patterns": patterns, "trips": out_trips, "transfers": tr, "fares": fares}, compact=True)
    print(meta)
    for s in services:
        print(s["id"], s["name"], s["start"], s["end"], "days", s["days"], "removed", s["remove"])


if __name__ == "__main__":
    main()
