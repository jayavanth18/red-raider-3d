<div align="center">

# 🏛️ Red Raider 3D

**An interactive 3D campus navigator for Texas Tech University, Lubbock, Texas**

Explore every campus building in 3D · find the food inside each building · locate student housing ·
plan Citibus trips by date · get walking directions. Free, static and open-data.

### [▶ Open the live site — red-raider-3d.pages.dev](https://red-raider-3d.pages.dev/)

![3D view of the Texas Tech campus](docs/campus-overview.jpg)

*Unofficial student project — not affiliated with or endorsed by Texas Tech University or Citibus.*

</div>

---

## Contents
- [Why I built this](#why-i-built-this)
- [The idea in one picture](#the-idea-in-one-picture)
- [What it does](#what-it-does)
- [Tech stack](#tech-stack)
- [Design decisions](#design-decisions)
- [Where the data comes from](#where-the-data-comes-from)
- [Accuracy: what is real and what is estimated](#accuracy-what-is-real-and-what-is-estimated)
- [Architecture](#architecture)
- [Run it locally](#run-it-locally)
- [Refresh the data each semester](#refresh-the-data-each-semester)
- [Deploy for $0](#deploy-for-0)
- [Project structure](#project-structure)
- [Data & licensing](#data--licensing)
- [Roadmap](#roadmap)

---

## Why I built this

Texas Tech's main campus is huge — well over 200 buildings — and as a student I found it genuinely hard to find my way
around. Flat 2D maps tell you *where* a building is, but not *what it looks like*, which is what you actually need when
you are standing on a street corner trying to work out which building your class is in. New students, and **international students in particular**, run into the same problems:

- recognising buildings and knowing which one is which,
- finding out **what is inside** a building — especially where you can get food between classes,
- understanding how the **student apartments** around campus connect to classes, and
- figuring out the **Citibus** routes — which bus to take, from which stop, and on which days it even runs.

That information exists, but it is scattered across a campus map PDF, Hospitality Services pages, a housing list, a
transit feed and a ride app. Red Raider 3D puts it in **one place, on a 3D model of the real campus**, so you can explore
the university the way you would explore it in person — and it costs nothing to run, so it can stay online for future
students.

## The idea in one picture

> *"A miniature, explorable version of the actual campus — not a 2D map with a 3D effect on top."*

Three principles shaped every decision:

1. **Geographic accuracy over looks.** Every building is its real footprint at its real location. When something is an
   estimate (most building heights are), the app says so instead of pretending.
2. **Never invent data.** Restaurants, hours, floors, prices, bus times and housing locations come from official or
   open sources, each with its source and collection date. If a fact is unknown, the app shows "not published".
3. **$0 forever.** No paid APIs, no backend, no database, no API keys. A static site plus free open data.

## What it does

| | |
|---|---|
| ![Building selected with dining outlets](docs/building-dining.jpg) | ![Bus + walk directions](docs/bus-directions.jpg) |
| **Buildings & dining** — tap the Student Union and it lights up, listing its 8 food outlets with live open/closed status. | **Scheduled bus journeys** — Heritage Apartments → Student Union, with the walk to the stop, the bus, and the walk to class. |

- 🏛️ **3D campus** — all 238 campus buildings (plus nearby housing and neighbourhood context) individually extruded,
  coloured by type, selectable and searchable; real paths, sidewalks, green spaces, sports fields, parking lots and
  1,500+ trees from OpenStreetMap. Rotate, tilt, zoom, 2D/3D toggle, building names at close zoom, shareable links.
- 🍽️ **Dining inside buildings** — the 27 outlets in TTU's official dining directory, each attached to the building it is
  in (verified against TTU's own map pins). Weekly hours, "open now", holiday/finals notices, items TTU features,
  food-hall concepts (with floors for The Commons), menu links. Pins on the map group the outlets per building.
- 🏠 **Student housing** — 33 properties (TTU's off-campus list plus Heritage, Raiders Pass, The Bloc and others); 25 are
  placed from OpenStreetMap with their buildings in 3D, nearest bus stops and closest campus building.
- 🚌 **Citibus** — 16 routes and 578 stops with route shapes, departure boards for any date, holiday exceptions, and
  clear messages when a semester's schedule has ended or the next one has not been published yet.
- 🧭 **Directions** — walking routes on the real pedestrian network, and a **date-aware bus + walk planner** (up to two
  transfers) that shows boarding stop, departure, exit stop and arrival.
- 🌙 **Raider Ride** — how the night shuttle works, with links to the official page and the TechRide app.
- 🧑‍🎓 **New-student shortcuts** — one tap to the SUB, library, rec center, wellness center, police, housing services,
  food and buses. Works on phones (bottom-sheet layout) and desktops.

<p align="center"><img src="docs/mobile-housing.jpg" alt="Mobile layout showing Heritage Apartments" width="300"></p>

## Tech stack

| Layer | Choice | Why it is there |
|---|---|---|
| Map & 3D rendering | **[MapLibre GL JS](https://maplibre.org/) 6** | Open-source WebGL map engine: exact geographic placement, per-building 3D extrusions, picking & highlighting, labels, 2D/3D switching, smooth on phones. |
| UI | **React 19 + TypeScript** | Panels, search, planner state; typed data models for every dataset. |
| Build | **Vite** | Fast dev server and a small static production bundle. |
| Basemap | **[OpenFreeMap](https://openfreemap.org/)** vector tiles | Free, no API key, no account — streets and labels around campus. |
| Data pipeline | **Python** (Shapely, PyMuPDF, NumPy) | Run once per refresh on a laptop: cleans OSM, matches datasets, converts GTFS, builds the walking graph. |
| Routing | **In-browser**: Dijkstra (walking) + RAPTOR (transit) | No routing service, no server — the whole network is ~1.5 MB of JSON. |
| Hosting | **Cloudflare Pages** (free plan) | Static files on a global CDN, unlimited bandwidth, free `*.pages.dev` address. |

Runtime dependencies: just `maplibre-gl`, `react` and `react-dom`.

## Design decisions

<details open>
<summary><b>MapLibre instead of Three.js</b></summary>

I evaluated both. Three.js gives total visual freedom, but I would have had to rebuild everything a map already does:
projections, a basemap, labels, camera controls, picking, 2D mode, mobile gestures. MapLibre's `fill-extrusion` layers
render **each footprint as its own selectable 3D building**, directly in real coordinates. Three.js would only pay off
for detailed landmark models or pitched roofs — and that data does not exist (OSM has almost no roof or height data for
campus), so it would add complexity without adding truth. One rendering engine, no hybrid.
</details>

<details open>
<summary><b>OpenStreetMap as the foundation — and what happened to the other datasets</b></summary>

I gathered four campus sources and compared them systematically before deciding (reports in `data/reports/`):

- **Fresh OpenStreetMap** (Overpass API) — real footprints, names, paths, trees, parking. → **the foundation.**
- **Campus Crusher JSON** — looked like a richer processed dataset. I reverse-engineered its coordinate system (local
  metres, y-axis flipped; a similarity fit over 115 buildings recovers it to **0.74 m median error**) and matched it
  footprint-by-footprint: **all 217 of its buildings are OSM footprints** (median overlap 0.97) and its heights are type
  defaults (14 m for "university", 13 m for "dormitory"). It adds nothing independent, so it is used only as a cross-check.
- **Official TTU campus map (PDF)** — a vector CAD plot with 4-digit building numbers. I georeferenced it with an affine
  fit and assigned numbers to footprints by position + name agreement → **100 buildings carry official TTU numbers**
  (69 high-confidence, 31 "probable").
- **A 3D-print model (.3mf)** — one merged mesh at print scale with no coordinates or building identities, so it cannot
  provide selectable buildings. Not used.

Every building keeps its **OSM id** as a stable identifier; official names and numbers are layered on top, never
replacing geometry. Nothing is duplicated.
</details>

<details>
<summary><b>Honest building heights</b></summary>

Only 16 of 238 campus buildings have a mapped height or floor count. Heights follow a strict priority:
**verified height → OSM height → floor count × floor height → category placeholder**, and every building panel says
which one it got. I also tested Microsoft's ML building heights as a shortcut and **rejected** them: they put the
12-storey residence towers (40.8 m) at 8–19 m. A labelled placeholder is more truthful than a confident wrong number.
Rules live in `data/curated/height_rules.json`, and verified values can be added in
`data/curated/building_overrides.json` without touching code.
</details>

<details>
<summary><b>Dining tied to real buildings</b></summary>

TTU's dining directory publishes a Google Maps pin for every outlet. The pipeline resolves those pins and checks that
each one falls inside (or within 15 m of) the OSM footprint *and* that the building names agree — all 27 pass. Floors are
shown **only** where TTU publishes them (The Commons lists its concepts by floor); everything else says "floor not
published" rather than guessing an indoor position. "Featured items" are only items named in TTU's own descriptions —
no invented recommendations or prices. Brand logos are trademarks, so outlets get clean monogram badges instead.
</details>

<details>
<summary><b>Date-aware transit that never shows stale schedules</b></summary>

The Citibus GTFS feed is converted as-is: calendars, holiday exceptions and service end dates are evaluated in the
browser for whichever date you pick. On the day after Thanksgiving, only 7 of 16 routes run (the Texas Tech routes have a
holiday exception) — and the app shows exactly that. When a semester's service ends, the app says the next schedule
"has not been published yet" instead of reusing old times. The planner is a RAPTOR implementation with walking
access/egress computed on the real sidewalk network, plus walking transfers between nearby stops.
</details>

<details>
<summary><b>Static-first, $0 architecture</b></summary>

All heavy work (cleaning OSM, matching datasets, building the walking graph, converting GTFS) happens ahead of time in
Python. The browser downloads ~1.5 MB of compressed data and does the rest locally. No servers, accounts, cookies or
API keys — nothing that can start costing money or break when a free tier changes. The only external runtime service is
the OpenFreeMap basemap, and the campus layers are self-hosted, so the campus still renders even if the basemap is down.
</details>

<details>
<summary><b>Small things that matter</b></summary>

- All schedule and opening-hours logic runs in **Lubbock time** (America/Chicago), whatever the visitor's timezone.
- Distances in **miles with metres in brackets**, for US and international students alike.
- Flat terrain on purpose: public elevation data shows only ~10–15 m of relief across campus.
- Search ranks buildings, outlets, food-hall concepts, apartments, stops and facilities together.
- Deep links (`#b=<osm id>`, `#o=<outlet>`, `#h=<property>`, `#s=<stop>`) make any place shareable.
</details>

## Where the data comes from

| Data | Source | Licence / terms |
|---|---|---|
| Buildings, paths, green spaces, trees, parking, housing areas | [OpenStreetMap](https://www.openstreetmap.org/) via Overpass API | © OSM contributors, **ODbL** |
| Basemap tiles & fonts | [OpenFreeMap](https://openfreemap.org/) | Free public instance, © OpenMapTiles |
| Bus routes, stops, schedules | [Citibus GTFS](https://data.trilliumtransit.com/gtfs/lubbock-tx-us/lubbock-tx-us.zip) (Trillium) | No licence stated; published with attribution |
| Dining outlets, hours, notices | [TTU dining directory](https://www.ttu.edu/campus-locations/dining-locations/), [Hospitality Services](https://www.depts.ttu.edu/hospitality/) | Facts summarised with links |
| Off-campus housing list | [TTU Off-Campus Housing](https://www.depts.ttu.edu/housing/Off_Campus_Housing/Housing_Property_Options/) | Facts summarised with links |
| Raider Ride | [TTU Transportation & Parking](https://www.depts.ttu.edu/parking/Transportation/shuttle-services.php) | Facts summarised with links |
| Building numbers | TTU Main Campus map (Operations Division, rev. 2018) | Numbers/names only; PDF not redistributed |

Full provenance, retrieval dates and limitations: **[data/DATA_SOURCES.md](data/DATA_SOURCES.md)**.

## Accuracy: what is real and what is estimated

| Real / verified | Estimated or missing |
|---|---|
| Building footprints and locations | Most building heights (labelled placeholders) |
| Dining outlet ↔ building links | Exact indoor positions and most floors (not published) |
| Hours, notices, bus calendars and times (scheduled) | Roof shapes (drawn flat), terrain (flat) |
| Housing locations (25 of 33) | 8 properties without a verifiable map location |

Generated report: **[data/reports/data_quality.md](data/reports/data_quality.md)** · comparisons:
[Campus Crusher vs OSM](data/reports/campus_crusher_comparison.md) ·
[official building numbers](data/reports/official_number_matching.md) ·
[dining matching](data/reports/dining_matching.md) ·
[ML height evaluation](data/reports/ms_heights_evaluation.md).

## Architecture

```
            ┌──────────── build time (Python, on a laptop) ────────────┐
Overpass ──►│ fetch_sources.py ─► data/raw/ ─► build_all.py ─► public/data/*.json/geojson │
GTFS zip ──►│        data/curated/*.json (hand-verified facts) ──┘                      │
TTU pages ─►└───────────────────────────────────────────────────────────┘
                                         │ static files (Cloudflare Pages CDN)
                                         ▼
            ┌──────────────────── browser ────────────────────┐
            │ React UI ─ search, panels, directions            │
            │ CampusMap.ts ─ MapLibre 3D layers + dining pins  │
            │ walk.ts (Dijkstra) · transit.ts (RAPTOR)         │
            │ OpenFreeMap basemap tiles (only external call)   │
            └──────────────────────────────────────────────────┘
```

## Run it locally

Requires **Node.js ≥ 20**. The processed data is committed, so Python is only needed to rebuild data.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production bundle in dist/
npm run preview    # serve dist/ on http://localhost:4173
```

## Refresh the data each semester

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt      # (macOS/Linux: .venv/bin/python)
.venv/Scripts/python scripts/fetch_sources.py               # OSM, GTFS, TTU dining & housing pages
.venv/Scripts/python scripts/build_all.py                   # rebuild everything in public/data
npm run build
```

Then review `data/reports/dining_matching.md` and `data/reports/data_quality.md`, and update the hand-curated files:
`data/curated/dining.json` (outlets), `notices.json` (dated closures), `housing.json` (properties),
`building_overrides.json` (verified building facts). A new GTFS feed needs no edits — its dates are read automatically.
The single best accuracy improvement anyone can make is adding `building:levels` to campus buildings in OpenStreetMap.

> The two steps that read the original campus-map PDF and the Campus Crusher file are skipped when those local files are
> absent; their committed outputs are reused.

## Deploy for $0

Hosted on **Cloudflare Pages** (free: unlimited bandwidth and requests, 500 builds/month).

```bash
npx wrangler@4 login     # once
npm run deploy           # build + wrangler pages deploy dist --project-name red-raider-3d --branch main
```

Any static host works (GitHub Pages, Netlify) — upload `dist/`. Note: Wrangler 4 may offer to convert the Vite project
into a Cloudflare Workers app; this project deliberately stays a plain static site.

## Project structure

```
src/
  map/          CampusMap.ts (MapLibre layers, picking, camera, dining pins) · style.ts (basemap + palette)
  components/   Search, Panels (building/outlet/housing/stop), Tabs, Bus, Directions, About
  lib/          transit.ts (GTFS calendars + RAPTOR) · walk.ts (Dijkstra) · plan.ts · hours.ts · search.ts · time.ts
scripts/        Python data pipeline (fetch_sources, compare_campus_crusher, match_official_numbers,
                build_campus, build_transit, build_walk_graph, build_places, build_reports, build_all)
data/
  curated/      hand-maintained, source-cited facts (dining, housing, notices, overrides, height rules)
  raw/          downloaded OSM, GTFS and derived lookups
  processed/    intermediate outputs (building index, official numbers)
  reports/      comparison and data-quality reports
public/data/    the data the browser loads
docs/           screenshots
```

## Data & licensing

- **Map data** © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The OSM-derived files in
  `public/data/` and `data/` are made available under the **Open Database License (ODbL)**.
- **Citibus** schedules are © City of Lubbock / Citibus; the feed states no licence and is used with attribution.
- **TTU information** is summarised with links to the official pages; raw copies of TTU web pages, the official PDFs and
  other supplied originals are kept out of this repository.
- Restaurant names and brands are trademarks of their owners.

## Roadmap

- Floor counts for the main academic buildings (from approved TTU sources or OSM contributions) → realistic heights.
- Verified student food recommendations through a moderated submission process.
- Building entrances for more precise walking routes.
- Self-hosted PMTiles basemap as a fallback for OpenFreeMap.
- Live bus positions, if Citibus ever offers a free, open real-time feed.

---

<div align="center">
Built for Red Raiders, by a Red Raider. 🔴⚫ Wreck 'em!
</div>
