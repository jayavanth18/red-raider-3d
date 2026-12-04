import { useMemo } from 'react';
import type { AppData } from '../lib/data';
import { prettyDate } from '../lib/time';
import { Back, Ext, Section } from './ui';

export function AboutTab({ d, onBack }: { d: AppData; onBack: () => void }) {
  const q = useMemo(() => {
    const campus = Object.values(d.buildings).filter((b) => b.on_campus && !b.is_part);
    const lidar = campus.filter((b) => b.height_source === 'lidar').length;
    const estimated = campus.filter((b) => b.height_source !== 'lidar' && b.height_source !== 'modelled').length;
    return { campus: campus.length, lidar, estimated, numbered: campus.filter((b) => b.official_number).length, located: d.housing.properties.filter((h) => h.lonlat).length };
  }, [d]);
  const m = d.transit?.d.meta;
  return (
    <div className="panel-body about">
      <Back onClick={onBack} />
      <h2>About this map</h2>
      <p>
        I made this because finding my way around Texas Tech was harder than it should have been. The PDF campus map tells you
        where a building is, but not what it looks like or what's inside it. Even navigating with Apple Maps or Google Maps
        was confusing at times, and they don't tell you which dining spot is in which hall. Google Maps does have the Citibus
        times, but you end up flipping between that, the dining page and the campus map. So I put the campus, the food, the
        apartments nearby, parking and the Citibus schedules in one place.
      </p>
      <p>
        It's a just-for-fun student project, vibe coded with Claude. It isn't affiliated with Texas Tech, Citibus or any
        other company, so double-check anything important with them.
      </p>
      <p>
        There's no account and no server. The classes you add on the Today tab are saved in your browser's local storage and
        never leave your device, unless you press Share, which puts them (not your start point) into the link.
      </p>

      <Section title="What's accurate and what isn't">
        <p>
          The building outlines are real ({q.campus} on campus, from OpenStreetMap). So are most of the heights: {q.lidar} campus
          buildings are measured from a 2018 USGS airborne laser scan (LiDAR) of Lubbock, and where a building has a tower or a
          raised section, that part is drawn at its own measured height. Buildings finished after 2018 weren't in the scan,
          so {q.estimated} still use an estimate from their type and size. Each building's info panel tells you which one it is.
        </p>
        <p>
          Building numbers come from TTU's 2018 campus map ({q.numbered} matched). Roofs are drawn flat, sloped ones included,
          and the ground is flat because campus only rises about 10 to 15 metres end to end.
        </p>
        <p>
          The {d.dining.outlets.length} dining spots are the ones on TTU's dining page, pinned to the building TTU says they're in.
          I only list a floor when TTU publishes it. Housing locations come from OpenStreetMap; {d.housing.properties.length - q.located} of
          the {d.housing.properties.length} places on the list couldn't be located, so they show up in the list but not on the map.
        </p>
        <p>
          The {d.food.length} places off campus (the Food and Around tabs: restaurants, groceries, stores, banks and so on) are whatever
          OpenStreetMap has around Lubbock, so a new or closed place may be missing or still listed. The walking times and
          bus routes next to them are worked out from the map and the Citibus schedule, not copied from anywhere.
        </p>
        <p>
          Bus times are the published schedule, not live tracking. The footbridges over the freeway are real (from
          OpenStreetMap) and walking directions use them. Where a place isn't near any mapped path, the walk to or from its
          bus stop is estimated as the straight-line distance plus 30%. The cars, students, flags, statues, the seal at the Broadway entrance
          and the fountain behind it are there for fun: the traffic is random and the models are simplified, not replicas.
          The Masked Rider statue's exact spot isn't mapped, so it's placed by the Frazier Alumni Pavilion.
        </p>
      </Section>

      <Section title="Where the data comes from">
        <ul className="bullets">
          <li>Buildings, paths, trees and parking lots: © <Ext href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</Ext> (ODbL).</li>
          <li>Background map: <Ext href="https://openfreemap.org">OpenFreeMap</Ext>, © OpenMapTiles.</li>
          {m && <li>Bus schedules: the Citibus GTFS feed (covering {prettyDate(d.transit!.feedStart)} to {prettyDate(d.transit!.feedEnd)}, downloaded {m.downloaded_at.slice(0, 10)}). Schedule data © City of Lubbock / Citibus.</li>}
          <li>Building heights: the <Ext href="https://www.usgs.gov/3d-elevation-program">USGS 3D Elevation Program</Ext> LiDAR survey of 2018 (public domain).</li>
          <li>Dining, Raider Ride and the off-campus housing list: Texas Tech's public web pages, checked {d.dining.collected}.</li>
          <li>Rec Center, Urbanovsky Park and Leisure Pool details: University Recreation's web pages.</li>
          <li>Restaurant names are trademarks of their owners, so I used letter badges instead of logos.</li>
        </ul>
      </Section>

      <Section title="See something wrong?">
        <p>
          Most of the map data comes from OpenStreetMap, which anyone can <Ext href="https://www.openstreetmap.org/edit">edit</Ext>.
          If you fix a building name there, or add how many floors it has, it'll show up here after the next data refresh.
          The code is on <Ext href="https://github.com/jayavanth18/red-raider-3d">GitHub</Ext>.
        </p>
      </Section>
      <p className="muted small">No accounts, no tracking, no cookies. Built with MapLibre, Three.js and React.</p>
    </div>
  );
}
