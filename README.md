# Red Raider 3D

A fun side project: a 3D map of the Texas Tech campus that also plans your day. Add your classes and it tells you when
to leave, how long the walk between buildings is, and what's open to eat in your breaks. It also covers the dining
spots, the apartments around campus, Citibus, and the stores and errands you need in Lubbock.

**Live site: https://red-raider-3d.pages.dev**

![Memorial Circle with the menus hidden](docs/free-roam.jpg)

> **Not official.** This is a personal, just-for-fun project by a student. It is not affiliated with, endorsed by or
> connected to Texas Tech University, Citibus, or any other company or organisation mentioned here. Names and
> trademarks belong to their owners. Double-check anything important (hours, schedules, parking rules) with the
> official sources.

It was vibe coded with [Claude](https://claude.ai) (Anthropic's AI) through Claude Code. I described what I wanted,
Claude wrote most of the code and the data scripts, and I tested it, pushed back, and decided what stayed.

## Why I built it

When I started at Tech, finding my way around was harder than it should have been. The PDF campus map tells you
roughly where a building is, but not what it looks like when you're standing in front of it. Apple Maps and Google
Maps got me confused more than once, and neither tells you which dining spot is in which hall. Google Maps does have
the Citibus times, but I still kept flipping between it, TTU's dining page and the campus map just to plan one trip
from the apartments.

So I wanted one place that looks like the actual campus, with the useful stuff attached to the buildings. Then I
realised a map is something you open once and forget, so it grew a Today tab: put your classes in once and it's
useful every morning.

It also had to cost nothing to run, so it can stay up after I graduate. It's a static site with no server, no
accounts and no tracking.

## How to use it

![The Today tab: next class, leave-by time, and the day's route on the map](docs/today.jpg)

There are six tabs, plus search at the top and an ⓘ button for the About page.

**Today.** Press *Add class*, type a name like `MATH 1451`, pick the building, the days and the times. Then set where
you start your day (your apartment, hall or a bus stop). After that the tab shows:

- what's next and how long until it starts
- when to leave home, on foot or by Citibus (it picks the latest bus that still gets you there in time)
- the walk between each pair of classes, with a warning when the break is shorter than the walk
- dining spots that are open and close by when you have a long break
- the whole day's route drawn on the 3D map

Your schedule is saved in your browser only. *Share schedule* makes a link with your classes so a friend can load
them; your start point is never put in the link.

**Explore.** The 3D campus. Drag to move, right-drag or two fingers to tilt and rotate, tap any building for what's
inside, its building number, measured height and nearest bus stops. This tab also has quick links for first-week
places, building-type highlights, map layers, student housing and parking.

**Food.** *On campus* lists the 27 dining spots from TTU's dining page, with hours and whether they're open now.
*Off campus* lists about 270 restaurants, fast food places and coffee shops. Narrow it down by taste (burgers,
Mexican, coffee and so on), or by how you'd get there: walking distance, or a Citibus route with no transfer.

**Around.** Errands off campus, sorted into cards: groceries (Walmart, H-E-B, United and others), shopping,
pharmacies and urgent care, banks and post offices, things to do, and apartments. Every place shows the walk time
from the Student Union and which buses go there directly.

**Bus.** All 16 Citibus routes, a departure board for any stop on any date, and Raider Ride info.

**Route.** Directions between any two places, walking or bus plus walking, with transfers. You can start it from any
building ("Directions here") or from a class on the Today tab, which fills in that class's day and time.

Search knows the common nicknames, so "SUB", "the Rec", "HEB" and "Sam's Club" find what you'd expect.

The ⤢ button on the map hides all the menus so you can just look around. It has a slow spin mode too.

| | |
|---|---|
| ![Student Union selected with its dining list](docs/building-dining.jpg) | ![Bus and walking directions](docs/bus-directions.jpg) |
| ![Around Lubbock: grocery, shopping, health and bank categories](docs/around.jpg) | ![The Rec Center, the Leisure Pool and Urbanovsky Park with its sand volleyball courts](docs/rec-urbanovsky.jpg) |
| ![The football stadium](docs/stadium.jpg) | <img src="docs/mobile-housing.jpg" alt="Heritage Apartments on a phone" width="260"> |

## What's in it

- **Every campus building in 3D**, from its real footprint, at the height a 2018 USGS laser scan measured. Towers
  and raised sections get their own height, so the Media & Communication tower and the Chitwood/Weymouth and Coleman
  towers stand up the way they do in real life.
- **Dining** pinned to the right building, with weekly hours, holiday closures and what TTU says each place serves.
- **The Rec and Urbanovsky Park**: what's inside the Rec, the sand volleyball and basketball courts (drawn with nets
  and hoops), disc golf, the bonfire pit and the Leisure Pool's season, from University Recreation's pages.
- **Housing**: 33 apartment complexes around campus, with their distance from campus and nearest stops.
- **Parking**: garages and numbered lots. Permit rules aren't in any open dataset, so it links to TTU Transportation &
  Parking Services for those.
- **Buses** that follow the calendar: holidays are applied, and when a semester's schedule ends the app says so
  instead of showing old times.
- **Walking directions** on real sidewalks and paths, including the footbridges over Marsha Sharp Freeway. When a
  place sits away from any mapped path (some stores and restaurants off campus), the short walk to or from the bus
  stop is an estimate: straight-line distance plus 30%, drawn as a straight line.
- **Decoration**: cars on the real streets, people on the paths, Memorial Circle with its flags, the seal at the
  Broadway entrance, the Will Rogers & Soapsuds and Masked Rider statues, and the stadium. The traffic is random, not
  live, and the statues are simple models.

## Accuracy

I tried hard not to make anything up. Every building's info panel says whether its height was measured or estimated.
Dining spots are only the ones on TTU's own list, and floors only appear when TTU publishes them. Bus times are the
published Citibus schedule, not live tracking. Off-campus places come from OpenStreetMap, so a brand-new or
recently closed place may be missing or still listed. The full breakdown is in
[data/reports/data_quality.md](data/reports/data_quality.md).

## How it's built

- [MapLibre GL JS](https://maplibre.org/) draws the map and the clickable 3D buildings.
- [Three.js](https://threejs.org/) draws what MapLibre can't: sloped footbridges, trees, statues, the stadium details,
  court nets, and the moving cars and people. It loads after the campus appears, so it never slows the map down.
- React, TypeScript and Vite for the interface.
- The background map is [OpenFreeMap](https://openfreemap.org/), which is free and needs no key.
- Python scripts do the heavy data work ahead of time; the browser only loads the results.
- Walking routes use Dijkstra's algorithm and bus trips use RAPTOR, both running in your browser.
- Hosted on Cloudflare Pages' free plan.

### A few decisions along the way

**MapLibre first, Three.js for extras.** A map library already handles coordinates, labels, clicking buildings, 2D
mode and phone gestures. Rebuilding that in Three.js would have taken longer than everything else, so Three.js only
draws the things MapLibre can't.

**OpenStreetMap as the base.** I compared it with a Campus Crusher export (which turned out to be OSM underneath), TTU's
campus map PDF and a 3D-print model with no coordinates. The PDF was useful for one thing: building numbers, matched
to footprints by position. The comparisons are in `data/reports/`.

**Heights from a laser scan.** OSM only has heights for 16 of the 238 campus buildings. Microsoft's machine-learning
heights put the 12-storey towers at 8 to 19 metres, so I left them out. The USGS 2018 LiDAR survey is public domain;
`scripts/fetch_lidar.py` downloads only the tiles over campus and measures each roof against the ground around it.
Checked against buildings with known floor counts, it comes out right (three-storey apartments at 10 to 12 m, the
12-storey towers at 36 m). Buildings finished after 2018, like the Womble Basketball Center (broke ground in 2019),
show bare ground in the scan and keep an estimate.

**Your schedule stays with you.** The Today tab uses the browser's local storage. There's no account, so there's
nothing to leak.

## Running it yourself

You need Node.js 20 or newer. The processed data is already in the repo, so you don't need Python just to run it.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm run preview    # serve the build on http://localhost:4173
```

### Updating the data

Dining hours and bus schedules change every semester. To refresh everything:

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt     # macOS/Linux: .venv/bin/python
.venv/Scripts/python scripts/fetch_sources.py              # downloads OSM, GTFS and TTU pages
.venv/Scripts/python scripts/fetch_lidar.py                # building heights (one-off ~320 MB download, cached)
.venv/Scripts/python scripts/build_all.py                  # rebuilds public/data
npm run build
```

After that, read `data/reports/dining_matching.md` to catch new or closed dining spots, and update the hand-written
files in `data/curated/` (dining list, holiday notices, housing list, building corrections). A new bus feed needs no
manual changes.

### Deploying

```bash
npx wrangler@4 login
npm run deploy
```

Any static host works; just upload `dist/`.

## Where the data comes from

| What | Source |
|---|---|
| Buildings, paths, footbridges, trees, parking lots, apartment outlines | OpenStreetMap (ODbL) |
| Building heights | USGS 3D Elevation Program LiDAR, 2018 (public domain) |
| Off-campus places (Food and Around tabs) | OpenStreetMap (ODbL); walk times and bus routes computed |
| Rec Center, Urbanovsky Park, Leisure Pool details | TTU University Recreation web pages |
| Positions of the seal, Entrance Fountain, Memorial Circle and statues | OpenStreetMap (Masked Rider: Wikipedia, approximate; flagpole spots estimated from photos) |
| Background map | OpenFreeMap / OpenMapTiles |
| Bus routes and schedules | Citibus GTFS feed via Trillium (no licence stated; used with credit) |
| Dining, Raider Ride, off-campus housing list | Texas Tech's public web pages |
| Building numbers | TTU Main Campus map, 2018 revision |

The full list with dates and caveats is in [data/DATA_SOURCES.md](data/DATA_SOURCES.md). The OpenStreetMap-derived
files in this repo are available under the ODbL, like the data they come from.

## Project layout

```
src/map/         map setup, the 3D fun layer, map style
src/components/  the panel: Today, Explore, Food, Around, Bus, Route, place panels, search
src/lib/         schedule storage, bus planner, walking router, opening hours, search, dates
scripts/         Python data pipeline
data/curated/    hand-checked facts (dining, notices, housing, corrections)
data/reports/    comparisons and the data quality report
public/data/     what the browser loads
```

## Ideas for later

- Heights for the buildings finished after 2018, once a newer scan is available.
- Building entrances, so directions end at a door instead of the middle of a building.
- Exporting your schedule to a phone calendar.
- Live bus locations, if Citibus ever publishes an open real-time feed.
