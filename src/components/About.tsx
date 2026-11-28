import { useMemo } from 'react';
import type { AppData } from '../lib/data';
import { prettyDate } from '../lib/time';
import { Ext, Section } from './ui';

export function AboutTab({ d }: { d: AppData }) {
  const q = useMemo(() => {
    const campus = Object.values(d.buildings).filter((b) => b.on_campus && !b.is_part);
    const measured = campus.filter((b) => b.height_source === 'osm_height' || b.height_source === 'floors' || b.height_source === 'verified').length;
    return { campus: campus.length, measured, numbered: campus.filter((b) => b.official_number).length, located: d.housing.properties.filter((h) => h.lonlat).length };
  }, [d]);
  const m = d.transit?.d.meta;
  return (
    <div className="panel-body about">
      <h2>About this map</h2>
      <p>
        I made this because finding my way around Texas Tech was harder than it should have been. The PDF campus map tells you
        where a building is, but not what it looks like or what's inside it. Even navigating with Apple Maps or Google Maps
        was confusing at times, and they don't tell you which dining spot is in which hall. Google Maps does have the Citibus
        times, but you end up flipping between that, the dining page and the campus map. So I put the campus, the food, the
        apartments nearby, parking and the Citibus schedules in one place.
      </p>
      <p>It's a student project. Texas Tech and Citibus have nothing to do with it, so double-check anything important with them.</p>

      <Section title="What's accurate and what isn't">
        <p>
          The building outlines are real ({q.campus} on campus, from OpenStreetMap). Heights mostly aren't: only {q.measured} buildings
          have a mapped height or floor count, and the rest are educated guesses based on the type and size of the building.
          Each building's info panel tells you which one it is.
        </p>
        <p>
          Building numbers come from TTU's 2018 campus map ({q.numbered} matched). Roofs are flat and the ground is flat because
          there's no good data for roofs, and campus only rises about 10 to 15 metres end to end anyway.
        </p>
        <p>
          The {d.dining.outlets.length} dining spots are the ones on TTU's dining page, pinned to the building TTU says they're in.
          I only list a floor when TTU publishes it. Housing locations come from OpenStreetMap; {d.housing.properties.length - q.located} of
          the {d.housing.properties.length} places on the list couldn't be located, so they show up in the list but not on the map.
        </p>
        <p>
          Bus times are the published schedule, not live tracking. The footbridges over the freeway are real (from
          OpenStreetMap) and walking directions use them. The cars, students, flags, statues, the seal at the Broadway entrance
          and the fountain behind it are there for fun: the traffic is random and the models are simplified, not replicas.
          The Masked Rider statue's exact spot isn't mapped, so it's placed by the Frazier Alumni Pavilion.
        </p>
      </Section>

      <Section title="Where the data comes from">
        <ul className="bullets">
          <li>Buildings, paths, trees and parking lots: © <Ext href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</Ext> (ODbL).</li>
          <li>Background map: <Ext href="https://openfreemap.org">OpenFreeMap</Ext>, © OpenMapTiles.</li>
          {m && <li>Bus schedules: the Citibus GTFS feed (version {m.feed_version}, covering {prettyDate(d.transit!.feedStart)} to {prettyDate(d.transit!.feedEnd)}, downloaded {m.downloaded_at.slice(0, 10)}). Schedule data © City of Lubbock / Citibus.</li>}
          <li>Dining, Raider Ride and the off-campus housing list: Texas Tech's public web pages, checked {d.dining.collected}.</li>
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
