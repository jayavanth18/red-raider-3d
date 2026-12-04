# Red Raider 3D

A 3D map of the Texas Tech campus in Lubbock that you can actually explore. Click any building to see what it is,
find out where the food is, look up the apartments around campus, and figure out which Citibus to take.

Live site: https://red-raider-3d.pages.dev

![Memorial Circle with the menus hidden](docs/free-roam.jpg)

This is a personal project. It isn't affiliated with Texas Tech or Citibus.

## Why I made it

When I started at Tech, finding my way around was harder than it should have been. The 2D campus map told me roughly
where a building was, but it didn't help me recognise it once I was standing outside. Even navigating with Apple Maps
or Google Maps was confusing at times, and neither tells you what's inside a building or which dining spot is in which
hall. Google Maps does have the Citibus times, but I still kept switching between it, TTU's dining page and the campus
map just to plan one trip from the apartments. New students run into this all the time, and international students
probably have it the hardest.

I wanted something that looks like the campus, so you recognise places before you get there, with the practical stuff
attached to the buildings themselves. Click the Student Union and see the eight places to eat inside it. Pick Heritage
Apartments and a class building and see which bus to catch, on that specific day.

I also wanted it to cost nothing to run, so it can stay up after I graduate.

## What it does

- **3D campus.** Every building on campus is drawn from its real footprint, at the height a 2018 USGS laser scan
  measured. Towers and raised sections get their own measured height, so the Media & Communication tower and the
  Chitwood/Weymouth and Coleman towers stand up the way they do in real life. You can rotate, tilt and zoom, search for
  anything, and click a building to see what it is, what's inside, and the closest bus stops.
- **Food.** The 27 dining spots from TTU's official list, each pinned to the building it's in, with weekly hours,
  whether it's open right now, holiday closures, and what TTU says each place serves.
- **Nearby.** Food, groceries, Walmart, Target, pharmacies, banks, the post office and other places students
  actually need, from OpenStreetMap. Each one shows how long the walk is from the Student Union and which Citibus
  routes go there from campus without changing buses, and the trip planner works for all of them.
- **The Rec and Urbanovsky Park.** What's inside the Rec Center, what's in the park (sand volleyball, basketball,
  disc golf, the bonfire pit), the Leisure Pool's season, all from University Recreation's own pages. The sand and
  basketball courts are drawn with nets and hoops.
- **Housing.** 33 apartment complexes around campus: the 28 on TTU's off-campus housing list, plus five that aren't on
  it, including Heritage and The Bloc. Their buildings are in 3D where the data exists, with the nearest
  stops and how far they are from campus.
- **Parking.** Garages and numbered lots from OpenStreetMap. Permit rules aren't in any open dataset, so the app sends
  you to TTU Transportation & Parking for those.
- **Buses.** All 16 Citibus routes with stops, departure boards for any date, and a trip planner that handles transfers
  and walking. Holidays are applied, and when a semester's schedule ends, the app says so instead of showing old times.
- **Walking directions** on actual sidewalks and footpaths, including the footbridges over Marsha Sharp Freeway
  (they're drawn in 3D too, so you can see where you'll cross).
- **Raider Ride** info, with a link to the TechRide app (no booking here).
- **Just-for-fun bits:** a hide-the-menus button with a slow spin mode, cars driving the real streets, cars parked in
  the real lots, students walking the paths, Memorial Circle with its brick plaza, fountain walls and three flags, the
  Texas Tech seal standing at the Broadway entrance with the fountain behind it, the Will Rogers & Soapsuds statue,
  the Masked Rider statue (its exact spot isn't mapped, so it's placed next to the Frazier Alumni Pavilion where it's
  documented to be), and a proper stadium with a marked field and a video board. The traffic is random, not live, and the statues and seal are simplified
  models rather than exact replicas.

| | |
|---|---|
| ![Student Union selected with its dining list](docs/building-dining.jpg) | ![Bus and walking directions](docs/bus-directions.jpg) |
| ![The football stadium](docs/stadium.jpg) | <img src="docs/mobile-housing.jpg" alt="Heritage Apartments on a phone" width="260"> |
| ![The Rec Center, the Leisure Pool and Urbanovsky Park with its sand volleyball courts](docs/rec-urbanovsky.jpg) | ![Walmart in the Nearby tab, with the walk time and the Citibus routes from campus](docs/nearby-walmart.jpg) |

## How it's built

It's a static website. There's no server, no database, no logins and no API keys.

- [MapLibre GL JS](https://maplibre.org/) draws the map and the 3D buildings.
- [Three.js](https://threejs.org/) draws what MapLibre can't: the sloped footbridges, rounded trees, statues, the seal
  and fountain, stadium details, and the moving cars and people. It loads only after the campus has appeared, so it
  never slows down the actual map, and the cars and people can be switched off.
- React and TypeScript for the interface, built with Vite.
- The background map comes from [OpenFreeMap](https://openfreemap.org/), which is free and doesn't need a key.
- A set of Python scripts does all the heavy data work ahead of time, and the browser just loads the results.
- Walking routes use Dijkstra's algorithm and bus trips use RAPTOR, both running in your browser.
- It's hosted on Cloudflare Pages' free plan.

### Decisions I made along the way

**MapLibre for the map, Three.js for the extras.** I started out thinking about doing everything in Three.js.
But a map library already handles real coordinates, labels, search-to-zoom, clicking buildings, 2D mode and phone
gestures, and rebuilding all of that would have taken longer than the rest of the project. MapLibre draws each
building as its own clickable 3D shape. Three.js only came in later for things MapLibre can't do: bridges that ramp
up over the freeway, statues, and anything that moves.

**OpenStreetMap as the base.** I compared four sources: fresh OpenStreetMap data, a processed campus file from Campus
Crusher, TTU's official campus map PDF, and a 3D-print model of campus. The Campus Crusher data turned out to be
OpenStreetMap underneath (all 217 of its buildings match OSM footprints) with default heights, so it added nothing new.
The 3D-print model was a single merged mesh with no coordinates. The official PDF was useful for one thing: building
numbers, which I matched to footprints by position (100 buildings). The reports are in `data/reports/`.

**Heights come from a laser scan.** OSM only has a height or floor count for 16 of the 238 campus buildings, so for
a long time everything else was an estimate. I tried Microsoft's machine-learning building heights, but they put the
12-storey residence towers at 8 to 19 metres, so I left them out. What finally worked was the USGS airborne LiDAR
survey of Lubbock from 2018. It's public domain, and `scripts/fetch_lidar.py` downloads only the tiles over campus
(about 64 million points) and measures each roof against the ground around it. Before trusting it I checked it
against buildings with a known floor count: three-storey apartments come out at 10 to 12 m and the 12-storey towers at
36 m to the main roof, which is about right. 219 campus buildings now have a measured height. The other 18 show bare
ground in the scan (the Womble Basketball Center, for one, broke ground in 2019), so they keep an estimate. The info panel says which is which.

**Food is tied to real buildings.** TTU's dining page has a map pin for every location. The build checks that each
pin lands on (or right next to) the building TTU names, and all 27 do. Floors are only shown when TTU lists them.
I didn't invent menu picks or prices; "featured" items are just what TTU's own descriptions mention.

**Schedules follow the calendar.** The Citibus feed includes service dates and holiday exceptions, and the app checks
them for whatever date you pick. The day after Thanksgiving, for example, only 7 of the 16 routes run.

**Old iPads.** The map library uses some newer JavaScript, so the build translates it down to work on iOS 15 and
later. If a device still can't run it, you get a message explaining why instead of a blank page.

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

Any static host works if you'd rather not use Cloudflare; just upload `dist/`.

## Where the data comes from

| What | Source |
|---|---|
| Buildings, paths, footbridges, trees, parking lots, apartment outlines | OpenStreetMap (ODbL) |
| Building heights | USGS 3D Elevation Program LiDAR, 2018 (public domain) |
| Off-campus places (Nearby tab) | OpenStreetMap (ODbL); walk times and bus routes computed |
| Rec Center, Urbanovsky Park, Leisure Pool details | TTU University Recreation web pages |
| Positions of the seal, Entrance Fountain, Memorial Circle and statues | OpenStreetMap (Masked Rider: Wikipedia, approximate; Memorial Circle flagpole spots: estimated from photos) |
| Background map | OpenFreeMap / OpenMapTiles |
| Bus routes and schedules | Citibus GTFS feed via Trillium (no licence stated; used with credit) |
| Dining, Raider Ride, off-campus housing list | Texas Tech's public web pages |
| Building numbers | TTU Main Campus map, 2018 revision |

The full list with dates and caveats is in [data/DATA_SOURCES.md](data/DATA_SOURCES.md), and
[data/reports/data_quality.md](data/reports/data_quality.md) lists exactly what's measured and what's estimated.

The OpenStreetMap-derived files in this repo are available under the ODbL, like the data they come from. The original
PDFs and other files I was given aren't included.

## Project layout

```
src/map/         map setup, the 3D fun layer, map style
src/components/  the side panel: search, building/food/housing/parking/bus panels, directions, about
src/lib/         bus planner, walking router, opening hours, search, date handling
scripts/         Python data pipeline
data/curated/    hand-checked facts (dining, notices, housing, corrections)
data/reports/    comparisons and the data quality report
public/data/     what the browser loads
```

## Things I'd like to add

- Heights for the buildings finished after 2018, once a newer scan or official numbers are available.
- Student food recommendations, once there's a sensible way to collect and check them.
- Building entrances, so walking directions end at a door instead of the middle of a building.
- Live bus locations, if Citibus ever publishes an open real-time feed.
