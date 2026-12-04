"""Download / refresh every external source into data/raw. Run before scripts/build_all.py.

    .venv/Scripts/python scripts/fetch_sources.py            # everything
    .venv/Scripts/python scripts/fetch_sources.py gtfs       # only one group: osm | gtfs | dining | housing

Be polite: Overpass is queried once per run (please don't run this in a loop); pages are fetched sequentially.
"""
from __future__ import annotations

import datetime as dt
import html
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from common import RAW, ROOT  # noqa: E402

UA = "RedRaider3D-data-pipeline/1.0 (personal student project; static site)"
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"]


def now():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get(url, data=None, timeout=300, follow=True):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
    if not follow:
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *a, **k):
                return None
        opener = urllib.request.build_opener(NoRedirect)
        try:
            with opener.open(req, timeout=timeout) as r:
                return r.headers.get("Location"), r.read()
        except urllib.error.HTTPError as e:  # 30x raises with no redirect handler
            return e.headers.get("Location"), b""
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.headers, r.read()


def overpass(query_file: Path, out: Path):
    q = query_file.read_text(encoding="utf-8")
    for url in OVERPASS:
        try:
            _, body = get(url, data=urllib.parse.urlencode({"data": q}).encode(), timeout=400)
            if body.lstrip().startswith(b"{"):
                out.write_bytes(body)
                print("overpass ok", url, len(body))
                return
        except Exception as e:  # noqa: BLE001
            print("overpass failed", url, e)
    raise SystemExit("All Overpass endpoints failed; try again later.")


def fetch_osm():
    (RAW / "osm").mkdir(parents=True, exist_ok=True)
    overpass(ROOT / "scripts" / "overpass_query.ql", RAW / "osm" / "osm_extract.json")
    (RAW / "osm" / "retrieved_at.txt").write_text(now())
    # student-useful places across Lubbock (stores, groceries, food, services) for the "Around town" tab
    overpass(ROOT / "scripts" / "overpass_around.ql", RAW / "osm" / "around_lubbock.json")


def fetch_gtfs():
    (RAW / "gtfs").mkdir(parents=True, exist_ok=True)
    headers, body = get("https://data.trilliumtransit.com/gtfs/lubbock-tx-us/lubbock-tx-us.zip")
    (RAW / "gtfs" / "lubbock-tx-us.zip").write_bytes(body)
    (RAW / "gtfs" / "downloaded_at.txt").write_text(now())
    (RAW / "gtfs" / "download_headers.txt").write_text(f"Last-Modified: {headers.get('Last-Modified')}\nETag: {headers.get('ETag')}\n")
    print("gtfs", len(body), headers.get("Last-Modified"))


DINING_PAGES = ["23atsneed", "expressholden", "starbucks", "expresslibrary", "chickfilarcoba", "einsteins", "Starbucks_SUB", "chickfila",
                "einsteins_Talkington", "chick-fil-aWiggins", "BoarsHeadDeli", "BurkhartCafe", "GhostRider", "OlReds", "PizzaHut",
                "raiderexchange", "raiderpitbbq", "samssub", "TheBreak", "commons", "freshplate", "market"]


def fetch_dining():
    d = RAW / "dining"
    (d / "locations").mkdir(parents=True, exist_ok=True)
    _, body = get("https://www.ttu.edu/campus-locations/dining-locations/")
    (d / "ttu_dining_locations.html").write_bytes(body)
    for url, name in [("https://www.depts.ttu.edu/hospitality/dining_hours.php", "dining_hours.html"),
                      ("https://www.depts.ttu.edu/hospitality/Dining-Hours-Temporary.php", "hours_temporary.html"),
                      ("https://www.depts.ttu.edu/hospitality/", "hospitality_home.html")]:
        _, b = get(url)
        (d / name).write_bytes(b)
    for p in DINING_PAGES:
        try:
            _, b = get(f"https://www.depts.ttu.edu/hospitality/locations/{p}.php")
            (d / "locations" / f"{p}.html").write_bytes(b)
        except Exception as e:  # noqa: BLE001
            print("dining page failed", p, e)
        time.sleep(0.5)
    # resolve the Google Maps short links published in the official directory -> coordinates
    s = body.decode("utf-8", errors="replace")
    rows = []
    for m in re.finditer(r'href="(https://maps\.app\.goo\.gl/[^"]+)"[^>]*>\s*(?:<[^>]+>\s*)*View (.*?) on Google Maps', s, re.S):
        name = re.sub(r"\s+", " ", html.unescape(re.sub("<[^>]+>", "", m.group(2)))).strip()
        loc, _ = get(m.group(1), follow=False)
        rows.append(f"{name}\t{loc or ''}")
        time.sleep(0.3)
    (d / "directory_maplinks_resolved.tsv").write_text("\n".join(rows) + "\n", encoding="utf-8")
    (d / "retrieved_at.txt").write_text(now())
    print("dining entries", len(rows))


def fetch_housing():
    d = RAW / "housing"
    d.mkdir(parents=True, exist_ok=True)
    base = "https://www.depts.ttu.edu/housing/Off_Campus_Housing/Housing_Property_Options/"
    _, body = get(base)
    (d / "offcampus_index.html").write_bytes(body)
    pages = sorted(set(re.findall(r"Housing_Property_Options/([^/\"]+)/index\.php", body.decode("utf-8", errors="replace"))))
    for p in pages:
        _, b = get(f"{base}{p}/index.php")
        (d / f"{p}.html").write_bytes(b)
        time.sleep(0.5)
    overpass(ROOT / "scripts" / "housing_geocode_query.ql", d / "osm_housing_candidates.json")
    (d / "retrieved_at.txt").write_text(now())
    print("housing pages", len(pages))


if __name__ == "__main__":
    groups = sys.argv[1:] or ["osm", "gtfs", "dining", "housing"]
    for g in groups:
        {"osm": fetch_osm, "gtfs": fetch_gtfs, "dining": fetch_dining, "housing": fetch_housing}[g]()
