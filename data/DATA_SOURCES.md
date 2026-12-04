# Data sources manifest

Every external dataset used by Red Raider 3D, where it came from, its licence/terms, when it was retrieved and its known limitations.
Raw downloads are kept in `data/raw/`; hand-curated, source-cited files are in `data/curated/`; generated outputs are in `public/data/`
(served to browsers) and `data/processed/`. Regenerate with `scripts/fetch_sources.py` then `scripts/build_all.py`.

## 1. OpenStreetMap (primary geography)
- **What:** building footprints, names, `building:levels`/`height`/roof tags, campus boundary (way 460896580), footpaths, sidewalks, service roads, parking, green spaces, water, trees, POIs, off-campus housing areas.
- **How:** Overpass API, query in `scripts/overpass_query.ql` (bbox 33.560,-101.915 → 33.606,-101.835) and `scripts/housing_geocode_query.ql`. One request per refresh, per the Overpass usage policy.
- **Retrieved:** 2026-11-27T20:22:10Z (OSM database timestamp 2026-11-27T20:11:23Z).
- **Licence:** © OpenStreetMap contributors, **Open Database License (ODbL 1.0)**. The GeoJSON files in `public/data/` that derive from OSM are a derivative database and are likewise made available under the ODbL; attribution is shown on the map and in the About panel.
- **Limitations:** heights/floors are mapped for few campus buildings; roof shapes almost never; building entrances rarely; restrooms not mapped. Names can be outdated.
- **Places around Lubbock** (Nearby tab): a second Overpass query, `scripts/overpass_around.ql` (bbox 33.46,-102.03 -> 33.66,-101.76), for named shops, food, banks, pharmacies, post offices and similar. Saved to `data/raw/osm/around_lubbock.json`. Walking distances (from the Student Union, over the app's own walking graph) and direct Citibus routes (a campus stop earlier on the same trip pattern as a stop within 450 m) are computed in `scripts/around.py`.

## 2. OpenFreeMap vector tiles (basemap)
- **What:** streets, land use, water and place labels around the campus; fonts (glyphs).
- **Endpoint:** `https://tiles.openfreemap.org/planet` (no API key, no registration).
- **Terms:** free public instance, donation-funded, provided as-is; terms may change (https://openfreemap.org/tos/). Attribution "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" is shown automatically.
- **Fallback:** all campus layers (buildings, paths, green areas, trees) are our own static files, so the campus still renders if the basemap is unavailable; only surrounding streets/labels would disappear. A self-hosted PMTiles extract is the documented $0 fallback.

## 3. Citibus static GTFS
- **URL:** https://data.trilliumtransit.com/gtfs/lubbock-tx-us/lubbock-tx-us.zip
- **Downloaded:** 2026-11-27T20:22:10Z · Last-Modified: Sat, 10 Oct 2026 00:29:06 GMT · ETag: "71f8f-65d718d7ac387"
- **Feed:** published by Trillium Solutions, Inc., version "UTC: 10-Oct-2026 00:22", feed_info dates 20261009–20270305.
- **Licence:** **none stated** (`feed_info.feed_license` is empty; no terms found on citibus.com or Trillium's site; transit.land page not readable). The feed is publicly posted for use by trip-planning apps, but redistribution permission is not explicit — see README "GTFS licence status".
- **Limitations:** schedules only (no real-time); Texas Tech semester routes end on the date in the calendar; next-semester schedules appear only when Citibus publishes a new feed.

## 4. Texas Tech University web pages (dining, Raider Ride, housing list)
| Dataset | Source | Retrieved |
|---|---|---|
| Dining outlet list + host buildings + map pins | https://www.ttu.edu/campus-locations/dining-locations/ | 2026-11-27T20:31:53Z |
| Weekly dining hours | https://www.depts.ttu.edu/hospitality/dining_hours.php | same |
| Holiday/finals notices | https://www.depts.ttu.edu/hospitality/Dining-Hours-Temporary.php | same |
| Outlet descriptions, menus, floors (The Commons) | https://www.depts.ttu.edu/hospitality/locations/*.php | same |
| Raider Ride | https://www.depts.ttu.edu/parking/Transportation/shuttle-services.php | 2026-11-27 |
| Off-campus housing list | https://www.depts.ttu.edu/housing/Off_Campus_Housing/Housing_Property_Options/ | 2026-11-27 |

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
| `Resources/Map-2021.pdf` | 2,404,441 bytes | `ac8887e2dcde13f1` |
| `Resources/T_LBB01.pdf` | 3,092,835 bytes | `7d51377bc1c8baea` |
| `Resources/texas-tech-u.json` | 259,991 bytes | `afa9e4be1248434b` |
| `Resources/TTU+Campus_LBK.3mf` | 4,369,545 bytes | `b8c9c1a8dcc66a9a` |

- `T_LBB01.pdf` — TTU Main Campus map (Operations Division, rev. 29 Jan 2018). Used only to read official building numbers and names, which are geo-matched to OSM footprints (`scripts/match_official_numbers.py`). The PDF itself is not published.
- `Map-2021.pdf` — 2021 University Student Housing & Hospitality map. Used to confirm the list of residence halls. Not published.
- `texas-tech-u.json` — Campus Crusher campus JSON (OSM-derived, ODbL). Used **only for comparison**; nothing from it is published (see `data/reports/campus_crusher_comparison.md`).
- `TTU+Campus_LBK.3mf` — 3D-print model of the campus. Inspected; not used (see data-quality report).
