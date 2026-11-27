import { useMemo } from 'react';
import type { AppData } from '../lib/data';
import { prettyDate } from '../lib/time';
import { Ext, Section } from './ui';

export function AboutTab({ d }: { d: AppData }) {
  const q = useMemo(() => {
    const campus = Object.values(d.buildings).filter((b) => b.on_campus && !b.is_part);
    const hs = { verified: 0, osm_height: 0, floors: 0, placeholder: 0 } as Record<string, number>;
    for (const b of campus) hs[b.height_source]++;
    const named = campus.filter((b) => b.name).length;
    const numbered = campus.filter((b) => b.official_number).length;
    const located = d.housing.properties.filter((h) => h.lonlat).length;
    return { campus: campus.length, hs, named, numbered, located };
  }, [d]);
  const m = d.transit?.d.meta;
  return (
    <div className="panel-body about">
      <h2>About Red Raider 3D</h2>
      <p>An unofficial, student-made 3D guide to the Texas Tech University main campus in Lubbock. It is <b>not affiliated with or endorsed by Texas Tech University or Citibus</b>. Always confirm important details with the official sources linked throughout.</p>
      <Section title="How accurate is it?">
        <ul className="bullets">
          <li><b>Footprints</b> of all {q.campus} campus buildings are real OpenStreetMap outlines ({q.named} named).</li>
          <li><b>Heights</b>: {q.hs.osm_height} from mapped heights, {q.hs.floors} from mapped floor counts, {q.hs.verified} verified manually, and <b>{q.hs.placeholder} are placeholders</b> estimated from building type and size. Each building panel says which.</li>
          <li><b>Official TTU building numbers</b> matched for {q.numbered} buildings from the 2018 TTU Main Campus map; unmatched numbers are listed in the data report.</li>
          <li><b>Roofs</b> are drawn flat: OpenStreetMap has almost no roof-shape data for campus.</li>
          <li><b>Terrain</b> is drawn flat: the campus rises only ~10–15 m over 2 km.</li>
          <li><b>Dining</b>: {d.dining.outlets.length} outlets from the official TTU directory, each matched to its building using TTU's own map pins. Floors only where TTU publishes them.</li>
          <li><b>Housing</b>: {q.located} of {d.housing.properties.length} properties located in OpenStreetMap; the rest are listed without a map position.</li>
          <li><b>Buses</b>: scheduled times only; no live tracking.</li>
        </ul>
      </Section>
      <Section title="Data sources & licences">
        <ul className="bullets">
          <li>Map data © <Ext href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</Ext>, available under the Open Database License (ODbL). Campus data extracted via Overpass API.</li>
          <li>Basemap tiles: <Ext href="https://openfreemap.org">OpenFreeMap</Ext> © <Ext href="https://www.openmaptiles.org/">OpenMapTiles</Ext>, data © OpenStreetMap contributors.</li>
          {m && <li>Bus schedules: Citibus GTFS feed published by {m.feed_publisher} (version {m.feed_version}; covers {prettyDate(d.transit!.feedStart)} – {prettyDate(d.transit!.feedEnd)}; downloaded {m.downloaded_at.slice(0, 10)}). The feed states no licence; schedule data © City of Lubbock / Citibus.</li>}
          <li>Dining, residence halls, Raider Ride and off-campus housing list: Texas Tech University public web pages (collected {d.dining.collected}). Building numbers: TTU Main Campus map (Operations Division, rev. Jan 2018).</li>
          <li>Restaurant brand names are trademarks of their owners; this site shows text monograms instead of logos.</li>
        </ul>
      </Section>
      <Section title="Found a mistake?">
        <p>Building names, footprints, heights and paths come from OpenStreetMap — anyone can <Ext href="https://www.openstreetmap.org/edit">correct them</Ext>, and fixes appear after the next data refresh. Adding <code>building:levels</code> to campus buildings directly improves this 3D view.</p>
      </Section>
      <p className="muted small">Built with MapLibre GL JS and React. Hosted as a static site; no accounts, tracking or cookies.</p>
    </div>
  );
}
