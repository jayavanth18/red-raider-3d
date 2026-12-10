# Red Raider 3D

A fun, static 3D map of the Texas Tech campus in Lubbock. Look around campus, tap any building to see what's inside,
find food on and off campus, and get walking or Citibus directions. No login, nothing to install.

**Try it: https://red-raider-3d.pages.dev**

![The Texas Tech campus in 3D, with the stadium, Memorial Circle and the Student Union](docs/campus.jpg)

I vibe coded it with [Claude](https://claude.ai). I described what I wanted, Claude wrote the code, and I tested
it, pushed back and decided what stayed.

## Why I built it

I wanted a fun way to explore and find my way around campus. As an international student and someone new to Tech,
getting around in real life felt more complicated than it should: which building is which, where to eat between
classes, which bus goes where. So I built the map I wished I'd had in my first week.

## How to use it

Search at the top finds buildings, food, stores and bus stops, and it knows the nicknames ("SUB", "the Rec", "HEB").
The ⓘ button opens the About page. The ⤢ button on the map hides the menus so you can just look around, with a slow
spin if you like.

**Explore.** The 3D campus. Drag to move, right-drag or two fingers to tilt, and tap a building for what's inside,
its building number and the nearest bus stops. There are quick links for first-week places, housing and parking.

**Food.** The 27 on-campus dining spots with their hours, plus about 270 restaurants and coffee shops off campus. You
can filter by what you feel like eating or by how you'd get there.

**Around.** Errands off campus: groceries, shopping, pharmacies, banks, things to do and apartments, each with the
walk time and the buses that go there.

**Bus.** All 16 Citibus routes, departure times for any stop and day, and Raider Ride info.

**Route.** Walking or bus directions between any two places, transfers included.

**My day (optional).** Add the times you need to be on campus, like a class, a lab, a work shift or the gym, and where
you're coming from. It tells you when to be on campus, how much free time you have between blocks, which bus to board
on the way in and which one to catch home. It's saved only in your browser.

| | |
|---|---|
| ![Exploring the campus, with first-week places in the panel](docs/explore.jpg) | ![Galaxy Stadium selected, with its nearest bus stops](docs/stadium.jpg) |
| ![Bus directions from Heritage Apartments to the Student Union](docs/bus-directions.jpg) | ![My day: be on campus by, free time, and the bus in](docs/myday.jpg) |
| ![Around Lubbock: groceries, shopping, health and banks](docs/around.jpg) | ![The Rec Center and Urbanovsky Park with the menus hidden](docs/rec-urbanovsky.jpg) |
| <img src="docs/mobile-loading.jpg" alt="The loading screen on a phone" width="240"> | <img src="docs/mobile-explore.jpg" alt="Explore on a phone" width="240"> |

## What's in it

- Every campus building in 3D, from its real outline and at its measured height
- Dining pinned to the right building, with hours and holiday closures
- The Rec and Urbanovsky Park, with the courts, fields and the Leisure Pool
- 33 apartment complexes around campus, plus garages and parking lots
- Citibus schedules that follow the calendar, and walking directions on real paths and footbridges
- Some fun extras: cars and people moving around, Memorial Circle's flags, the statues and the stadium

## How it's built

The goal was a site that costs nothing to run, needs no server and loads fast, so it can stay up for free and nobody
has to sign in.

- [MapLibre GL JS](https://maplibre.org/) draws the map and the 3D buildings. It's free and open source and needs no
  API key.
- [Three.js](https://threejs.org/) adds the extras MapLibre can't draw, like trees, footbridges, statues and the
  moving cars.
- React, TypeScript and Vite for the interface.
- Python scripts prepare all the data ahead of time, so the browser only loads finished files.
- Walking and bus directions are worked out in your browser. Nothing is sent to a server.
- Hosted on Cloudflare Pages' free plan, with the free [OpenFreeMap](https://openfreemap.org/) background map.

To run it yourself you need Node.js 20 or newer:

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

Refreshing the data each semester needs Python; the steps are in [data/DATA_SOURCES.md](data/DATA_SOURCES.md) and
`scripts/build_all.py`.

## What's next

If enough people find it useful, I'd like to turn it into a dynamic site with a database, where people can leave
feedback on places, mark events on the map and similar things.

## Data and accuracy

Everything comes from public sources, and it's close but not exact. Treat it as a friendly reference and double-check
anything important with the official sources.

| What | Source |
|---|---|
| Buildings, paths, trees, parking lots, off-campus places | [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL) |
| Building heights | USGS 3D Elevation Program laser scan, 2018 (public domain) |
| Bus routes and schedules | Citibus GTFS feed |
| Dining, Raider Ride, housing list, Rec details | Texas Tech's public web pages |
| Building numbers | TTU main campus map, 2018 |
| Background map | OpenFreeMap / OpenMapTiles |

- Most heights are measured. Buildings finished after 2018 weren't in the scan, so they use an estimate, and each
  building's panel says which.
- Roofs are drawn flat, and the cars, people and statues are just for fun.
- Bus times are the published schedule, not live tracking.
- Off-campus places come from OpenStreetMap, so a new or closed place may be missing or still listed.

The full list, with dates and caveats, is in [data/DATA_SOURCES.md](data/DATA_SOURCES.md), and the checks are in
[data/reports/data_quality.md](data/reports/data_quality.md). The OpenStreetMap-derived files here are under the
ODbL, like the data they come from. Spot something wrong? Open an issue, or fix it in OpenStreetMap and it'll show up
after the next data refresh.

---

Not affiliated with Texas Tech University, Citibus or any other organization. Names and trademarks belong to their
owners. The horse-and-rider drawing on the loading screen was made for this project; it isn't an official logo.
