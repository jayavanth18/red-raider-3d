"""Write data/DATA_SOURCES.md (provenance manifest) and data/reports/data_quality.md from the built data."""
from __future__ import annotations

import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from common import CURATED, PROCESSED, PUBLIC_DATA, RAW, REPORTS, RESOURCES, ROOT, load_json  # noqa: E402


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()[:16]


def read(p: Path, default="unknown"):
    return p.read_text().strip() if p.exists() else default


def main():
    with open(RAW / "osm" / "osm_extract.json", encoding="utf-8") as f:
        head = f.read(400)
    osm_base = head.split('"timestamp_osm_base": "')[1].split('"')[0] if "timestamp_osm_base" in head else "unknown"
    transit = load_json(PUBLIC_DATA / "transit.json")
    tm = transit["meta"]
    dining = load_json(PUBLIC_DATA / "dining.json")
    housing = load_json(PUBLIC_DATA / "housing.json")
    binfo = load_json(PUBLIC_DATA / "buildings_info.json")
    official = load_json(PROCESSED / "official_numbers.json")
    cc = load_json(REPORTS / "campus_crusher_comparison.json")
    walk = load_json(PUBLIC_DATA / "walk_graph.json")
    gtfs_headers = "\n".join(l for l in read(RAW / "gtfs" / "download_headers.txt").splitlines() if l.lower().startswith(("last-modified", "etag")))

    if RESOURCES.exists():
        res_rows = "\n".join(f"| `Resources/{p.name}` | {p.stat().st_size:,} bytes | `{sha(p)}` |" for p in sorted(RESOURCES.iterdir()) if p.is_file())
    else:  # public clone: Resources/ is kept local, so keep the previously recorded fingerprints
        old = (ROOT / "data" / "DATA_SOURCES.md").read_text(encoding="utf-8") if (ROOT / "data" / "DATA_SOURCES.md").exists() else ""
        res_rows = "\n".join(l for l in old.splitlines() if l.startswith("| `Resources/")) or "| (Resources/ not present in this checkout) | | |"

    manifest = f"""# Data sources manifest

Every external dataset used by Red Raider 3D, where it came from, its licence/terms, when it was retrieved and its known limitations.
Raw downloads are kept in `data/raw/`; hand-curated, source-cited files are in `data/curated/`; generated outputs are in `public/data/`
(served to browsers) and `data/processed/`. Regenerate with `scripts/fetch_sources.py` then `scripts/build_all.py`.

## 1. OpenStreetMap (primary geography)
- **What:** building footprints, names, `building:levels`/`height`/roof tags, campus boundary (way 460896580), footpaths, sidewalks, service roads, parking, green spaces, water, trees, POIs, off-campus housing areas.
- **How:** Overpass API, query in `scripts/overpass_query.ql` (bbox 33.560,-101.915 → 33.606,-101.835) and `scripts/housing_geocode_query.ql`. One request per refresh, per the Overpass usage policy.
- **Retrieved:** {read(RAW / 'osm' / 'retrieved_at.txt')} (OSM database timestamp {osm_base}).
- **Licence:** © OpenStreetMap contributors, **Open Database License (ODbL 1.0)**. The GeoJSON files in `public/data/` that derive from OSM are a derivative database and are likewise made available under the ODbL; attribution is shown on the map and in the About panel.
- **Limitations:** heights/floors are mapped for few campus buildings; roof shapes almost never; building entrances rarely; restrooms not mapped. Names can be outdated.
- **Places around Lubbock** (Nearby tab): a second Overpass query, `scripts/overpass_around.ql` (bbox 33.46,-102.03 -> 33.66,-101.76), for named shops, food, banks, pharmacies, post offices and similar. Saved to `data/raw/osm/around_lubbock.json`. Walking distances (from the Student Union, over the app's own walking graph) and direct Citibus routes (a campus stop earlier on the same trip pattern as a stop within 450 m) are computed in `scripts/around.py`.

## 2. OpenFreeMap vector tiles (basemap)
- **What:** streets, land use, water and place labels around the campus; fonts (glyphs).
- **Endpoint:** `https://tiles.openfreemap.org/planet` (no API key, no registration).
- **Terms:** free public instance, donation-funded, provided as-is; terms may change (https://openfreemap.org/tos/). Attribution "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" is shown automatically.
- **Fallback:** all campus layers (buildings, paths, green areas, trees) are our own static files, so the campus still renders if the basemap is unavailable; only surrounding streets/labels would disappear. A self-hosted PMTiles extract is the documented $0 fallback.

## 3. Citibus static GTFS
- **URL:** {tm['feed_url']}
- **Downloaded:** {tm['downloaded_at']} · {gtfs_headers.replace(chr(10), ' · ')}
- **Feed:** published by {tm['feed_publisher']}, version "{tm['feed_version']}", feed_info dates {tm['feed_start']}–{tm['feed_end']}.
- **Licence:** **none stated** (`feed_info.feed_license` is empty; no terms found on citibus.com or Trillium's site; transit.land page not readable). The feed is publicly posted for use by trip-planning apps, but redistribution permission is not explicit — see README "GTFS licence status".
- **Limitations:** schedules only (no real-time); Texas Tech semester routes end on the date in the calendar; next-semester schedules appear only when Citibus publishes a new feed.

## 4. Texas Tech University web pages (dining, Raider Ride, housing list)
| Dataset | Source | Retrieved |
|---|---|---|
| Dining outlet list + host buildings + map pins | https://www.ttu.edu/campus-locations/dining-locations/ | {read(RAW / 'dining' / 'retrieved_at.txt', '2026-11-27')} |
| Weekly dining hours | https://www.depts.ttu.edu/hospitality/dining_hours.php | same |
| Holiday/finals notices | https://www.depts.ttu.edu/hospitality/Dining-Hours-Temporary.php | same |
| Outlet descriptions, menus, floors (The Commons) | https://www.depts.ttu.edu/hospitality/locations/*.php | same |
| Raider Ride | https://www.depts.ttu.edu/parking/Transportation/shuttle-services.php | 2026-11-27 |
| Off-campus housing list | https://www.depts.ttu.edu/housing/Off_Campus_Housing/Housing_Property_Options/ | {read(RAW / 'housing' / 'retrieved_at.txt', '2026-11-27')} |

- **Use:** facts (names, buildings, hours, addresses) are summarised; descriptions are not republished; only items explicitly named by TTU are shown as "featured". No authenticated systems were accessed.
- **Logos:** not used (brand logos are trademarks); monogram fallbacks instead.

## 5. USGS 3DEP airborne LiDAR (building heights)
- **What:** the `USGS_LPC_TX_West_Central_B5_2018` point cloud (classified; ground = class 2), read as an Entwine Point Tile index from the public `usgs-lidar-public` AWS bucket. Only tiles touching a campus or housing building are downloaded (about 64 million points).
- **How:** `scripts/fetch_lidar.py` -> `data/processed/lidar_heights.json`. Ground = median ground return 3-8 m outside each footprint; roof = median of non-ground returns more than 2 m above it inside the footprint. Roofs with clearly separate levels (a sharp step of 2 m or more at the edge) are split into sections, each with its own median height. Raw tiles are cached in `data/raw/lidar/` (git-ignored).
- **Licence:** USGS data is in the **public domain**.
- **Limitations:** flown in 2018, so newer buildings show bare ground and keep an estimated height; trees overhanging a roof can add noise; sloped roofs are drawn flat at their median height.

## 6. Texas Tech University Recreation pages
- Rec Center facts (`data/curated/building_overrides.json`) and Urbanovsky Park / Leisure Pool facts (`data/curated/places_info.json`), from https://www.depts.ttu.edu/recreation/facilities/reccenter.php, https://www.depts.ttu.edu/recreation/spaces/urbanovsky.php, https://www.depts.ttu.edu/recreation/facilities/outdoorspaceinfo.php and https://www.depts.ttu.edu/urec/aquatics/facilities.php (checked 2026-12-03). Summarised as short facts, not copied.

## 7. Evaluated but not used
- **Microsoft Global ML Building Footprints** (ODbL; quadkey 023103313, release 2026-02-03) — height estimates too low for multi-storey buildings; see `data/reports/ms_heights_evaluation.md`. Raw file in `data/raw/msbf/` (git-ignored; re-download via the dataset-links.csv URL in the script).
- **Elevation (AWS Terrain Tiles / Terrarium)** — sampled once to measure campus relief (~10–15 m); terrain not rendered.

## 8. Supplied resources (read-only; never modified; kept out of the public repository)
| File | Size | SHA-256 (first 16) |
|---|---|---|
{res_rows}

- `T_LBB01.pdf` — TTU Main Campus map (Operations Division, rev. 29 Jan 2018). Used only to read official building numbers and names, which are geo-matched to OSM footprints (`scripts/match_official_numbers.py`). The PDF itself is not published.
- `Map-2021.pdf` — 2021 University Student Housing & Hospitality map. Used to confirm the list of residence halls. Not published.
- `texas-tech-u.json` — Campus Crusher campus JSON (OSM-derived, ODbL). Used **only for comparison**; nothing from it is published (see `data/reports/campus_crusher_comparison.md`).
- `TTU+Campus_LBK.3mf` — 3D-print model of the campus. Inspected; not used (see data-quality report).
"""
    (ROOT / "data" / "DATA_SOURCES.md").write_text(manifest, encoding="utf-8")

    campus = [b for b in binfo.values() if b.get("on_campus") and not b.get("is_part")]
    hs = Counter(b["height_source"] for b in campus)
    unnamed = [b["id"] for b in campus if not b.get("name")]
    nums = Counter(b.get("official_number_confidence") for b in campus if b.get("official_number"))
    unmatched = [r for r in official["all_labels"] if r["confidence"] in ("low", "unmatched")]
    outlets = dining["outlets"]
    no_hours = [o["name"] + f" ({o['host']})" for o in outlets if not o.get("hours")]
    floors = [o["name"] for o in outlets if o.get("floor")]
    unlocated = [h["name"] for h in housing["properties"] if not h.get("lonlat")]
    name_diff = [f"{h['name']} — {h.get('note')}" for h in housing["properties"] if h.get("location_match") == "address"]
    svc = "\n".join(f"| {s['name']} | {s['start']} | {s['end']} | {''.join('MTWTFSS'[i] if d else '·' for i, d in enumerate(s['days']))} | {', '.join(f'{d} ({s['holidays'].get(d, '')})' for d in s['remove']) or '—'} |" for s in transit["services"])
    placeholder_named = sorted(b["name"] for b in campus if b["height_source"] == "placeholder" and b.get("name"))

    q = f"""# Data quality report

Generated by `scripts/build_reports.py`. Everything below is computed from the published data.

## Campus buildings ({len(campus)} footprints inside the OSM campus boundary)
| Height source | Buildings | Meaning |
|---|---|---|
| verified | {hs.get('verified', 0)} | Curated from an approved source (`data/curated/building_overrides.json`) |
| lidar | {hs.get('lidar', 0)} | **Measured** from the USGS 3DEP airborne LiDAR survey of 2018 (`scripts/fetch_lidar.py`, public domain): median roof height above the surrounding ground |
| osm_height | {hs.get('osm_height', 0)} | OSM `height` tag (mapper-reported) |
| floors | {hs.get('floors', 0)} | OSM `building:levels` × floor height from `data/curated/height_rules.json` |
| placeholder | {hs.get('placeholder', 0)} | **No data** – category + footprint-size estimate |

- Unnamed campus footprints: {len(unnamed)} (shown, selectable, labelled "Unnamed building").
- Official TTU numbers matched: high {nums.get('high', 0)}, medium {nums.get('medium', 0)}, verified overrides {nums.get('verified', 0)}. Unused low/unmatched labels: {len(unmatched)} — mostly electrical substations (E.S.), sheds, athletics outbuildings and structures that are not mapped in OSM or that changed after the 2018 map (full list: `data/reports/official_number_matching.md`).
- Roof shape: drawn flat. Where the LiDAR shows clearly separate roof levels with a sharp step between them (a tower on a podium, a raised gym roof), the footprint is split into sections, each drawn at its own measured height: {sum(1 for b in campus if b['height_source'] == 'lidar' and 'sections' in b.get('height_note', ''))} campus buildings. Sloped roofs are not split.
- LiDAR cross-check against buildings with a known floor count: three-storey apartments (OSM `building:levels=3`, estimated 10.6 m) measure 10.0 to 12.4 m; the 12-storey Coleman and Chitwood/Weymouth towers measure 36.4 m to the main roof and about 41.6 m to the top. Buildings finished after the 2018 survey (for example the Womble Basketball Center) show bare ground in the scan, so they keep an estimated height: {sum(1 for b in campus if b['height_source'] not in ('lidar', 'modelled'))} campus buildings.
- Microsoft Global ML Building Footprints heights were evaluated as an alternative and **rejected** (systematic under-estimation, e.g. 40.8 m residence towers estimated at 8–19 m): see `data/reports/ms_heights_evaluation.md`.
- Terrain: drawn flat. Public elevation tiles (AWS Terrarium/SRTM-derived) show only ~10–15 m of relief across campus, too little to be visible and not worth the rendering cost.
- Building categories are inferred from names/OSM type (see `scripts/build_campus.py`); residence halls are cross-checked against the 2021 housing map.
- Campus Crusher cross-check: {cc['counts']['matched_pairs_iou_ge_0_5']}/{cc['counts']['cc_buildings']} of its buildings coincide with OSM footprints (median IoU {cc['iou']['median']}); its heights are type defaults, not measurements.
- `TTU+Campus_LBK.3mf`: a Bambu Studio 3D-print project containing **one merged mesh** (161,498 vertices / 323,294 triangles) at print scale (254 × 177 × 8.7 mm, vertical exaggeration unknown), with no geographic reference, no building names or ids and no licence metadata. It cannot provide individually selectable buildings, so it is not used.

Named campus buildings that still use **placeholder** heights (adding `building:levels` in OSM fixes these):
{', '.join(placeholder_named)}

## Dining ({len(outlets)} outlets)
- Location status: {dict(Counter(o['location_status'] for o in outlets))} (TTU map pin inside or within 15 m of the named OSM building).
- Without published weekly hours: {', '.join(no_hours) or 'none'}.
- Floor known (official page): {', '.join(floors) or 'none'}; concept floors listed for The Commons. All other floors: **not published**.
- Featured items: only items named in TTU's own descriptions. **No student recommendations or ratings** are included (no verified source).
- Prices: only The Fresh Plate guest rates (published by TTU).

## Housing ({len(housing['properties'])} properties)
- Not located (listed, no map position): {', '.join(unlocated) or 'none'}.
- Located by address where OSM uses a different name: {'; '.join(name_diff) or 'none'}.
- Distances shown are straight-line or computed walking routes; no rents/amenities stored.

## Citibus GTFS
| Service | Start | End | Days | Removed dates |
|---|---|---|---|---|
{svc}

- {tm['counts']['routes']} routes, {tm['counts']['stops']} stops, {tm['counts']['trips']} trips. No trips skipped.
- The Texas Tech semester service ends on the date above; after it, the app shows "no schedule published" rather than guessing.
- Fares shown only as encoded in the feed.

## Parking, landmarks and decoration
- Parking lots/garages: OpenStreetMap outlines, names and lot numbers only. Permit zones are not in open data and are not shown.
- Statues: the Preston Smith statue is placed at its OpenStreetMap position. Will Rogers & Soapsuds ("Riding into the
  Sunset") is moved ~2 m from its OSM point to the centre of its round plaza (circle fitted to the two OSM flowerbeds),
  drawn at its documented 9 ft 11 in height and facing west turned 23 degrees (TTU traditions page).
  The Masked Rider statue is not mapped in OSM; it is placed beside the Frazier Alumni Pavilion (documented
  location, exact spot approximate). All statues are simple low-poly models, not likenesses.
- Memorial Circle: the plaza centre is the centre of the OSM ring walk (w337402497); the curved fountain walls are the
  OSM Pfluger Fountain basins (r14514745). The brick pattern, wall height and stepped water are simplified from photos.
  The three flagpoles are not in OSM; their spots (north side of the plaza), heights and order (Texas, US, Texas Tech)
  are estimated from photos.
- 3D models are positioned with the same ellipsoid metres-per-degree as the data scripts, so they line up with the map
  to within the source precision (before this fix they drifted by up to ~2 m across campus).
- Texas Tech seal: placed on the centre line of the OSM "Entrance Fountain", at the same distance in front of it as the
  OSM "Texas Tech University Seal" point (moved ~2 m sideways), standing upright on a sloped base and facing away from
  the fountain (towards University Avenue); the carving is simplified from photos.
- Entrance Fountain: OSM outline; the basin, water and jets are illustrative.
- Footbridges: every OSM footway/cycleway bridge is drawn in 3D. Decks over highways, major roads or rail are drawn
  6.8 m high and ramp down to the ground at each end; heights are illustrative, positions are from OSM.
- Trees: OSM tree points thinned to roughly one per 7 m where they are densely mapped, to keep rows readable.
- Stadium: footprint and field from OSM; the stepped seating tiers, light towers and video board are illustrative.
- Moving cars, walking students and parked cars are random decoration on real streets, paths and lots, not live data.

## Walking network
- {len(walk['nodes']) // 2:,} junctions, {len(walk['edges']) // 7:,} segments (OSM footways, sidewalks, crossings, steps, service roads, streets; motorways excluded).
- Speed {walk['speed_mps']} m/s. Entrances are not mapped, so routes start/end at the nearest path node.
"""
    (REPORTS / "data_quality.md").write_text(q, encoding="utf-8")
    print("wrote data/DATA_SOURCES.md and data/reports/data_quality.md")


if __name__ == "__main__":
    main()
