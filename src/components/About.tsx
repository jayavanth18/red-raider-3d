import type { AppData } from '../lib/data';
import { RiderArt } from './Splash';
import { Back, Ext, Section } from './ui';

const REPO = 'https://github.com/jayavanth18/red-raider-3d';

export function AboutTab({ d, onBack }: { d: AppData; onBack: () => void }) {
  return (
    <div className="panel-body about">
      <Back onClick={onBack} />
      <div className="about-hero"><RiderArt size={120} /></div>
      <h2>About this map</h2>
      <p>
        A fun page, vibe coded with Claude, that makes it easier to find your way around Texas Tech and get a feel for the
        campus. There's no login and nothing to install. Tap a building to see what's inside, find food on and off campus,
        and get walking or Citibus directions to anywhere nearby.
      </p>

      <Section title="How accurate is it?">
        <p>
          Close, but not exact. The 3D campus is built from OpenStreetMap building outlines, USGS laser-scan heights and
          Texas Tech's public pages (dining, housing, the Rec). Bus times are the published Citibus schedule
          {d.transit ? '' : ' (not loaded in this build)'}, not live tracking. Some heights are estimates, roofs are flat, and
          the cars and people are just for fun. Treat it as a friendly reference and double-check anything important.
        </p>
      </Section>

      <Section title="Code and data">
        <p>
          All the source code, and where every piece of data comes from, is on <Ext href={REPO}>GitHub</Ext>.
        </p>
        <p className="muted small">
          Map data © <Ext href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</Ext> (ODbL),
          background map by <Ext href="https://openfreemap.org">OpenFreeMap</Ext> © OpenMapTiles, bus schedules © City of
          Lubbock / Citibus, building heights from the USGS 3D Elevation Program.
        </p>
      </Section>

      <Section title="See something wrong?">
        <p>
          Let me know with an issue on <Ext href={`${REPO}/issues`}>GitHub</Ext>. Most of the map comes from OpenStreetMap, so
          you can also <Ext href="https://www.openstreetmap.org/edit">fix it there</Ext> and it'll show up here after the
          next data refresh.
        </p>
      </Section>

      <p className="muted small">
        Not affiliated with Texas Tech University, Citibus or any other organization. No accounts, no tracking, no cookies.
      </p>
    </div>
  );
}
