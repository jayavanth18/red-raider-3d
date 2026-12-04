import { useMemo, useState } from 'react';
import type { AppData } from '../lib/data';
import type { Category, Selection } from '../lib/types';
import { CATEGORY_STYLE } from '../map/style';
import { activeNotices, openNow } from '../lib/hours';
import { Back, Chip, Ext, Section, SourceLine } from './ui';
import { OutletRow } from './Panels';
import { OffCampusFood } from './Nearby';

export interface LayerState { dining: boolean; stops: boolean; routes: boolean; facilities: boolean; food: boolean; trees: boolean; labels: boolean; art: boolean; parking: boolean; live: boolean }

const ESSENTIALS: { name: string; why: string }[] = [
  { name: 'Student Union', why: 'Student Union Building (SUB)' },
  { name: 'Texas Tech University Library', why: 'Main library' },
  { name: 'Student Recreation Center', why: 'University Recreation' },
  { name: 'Student Wellness Center', why: 'Student Wellness Center' },
  { name: 'Administration Building', why: 'Administration' },
  { name: 'International Cultural Center', why: 'International Cultural Center' },
  { name: 'Texas Tech Police Department', why: 'Campus police' },
  { name: 'Housing Services', why: 'University Student Housing' },
];

export function ExploreTab({ d, layers, setLayers, focus, setFocus, onSelect, onTab, hasSchedule }: {
  d: AppData; layers: LayerState; setLayers: (l: LayerState) => void; focus: Set<Category>; setFocus: (s: Set<Category>) => void;
  onSelect: (s: Selection) => void; onTab: (t: string) => void; hasSchedule?: boolean;
}) {
  const byName = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of Object.values(d.buildings)) if (b.name && !b.is_part && !m.has(b.name)) m.set(b.name, b.id);
    return m;
  }, [d]);
  const cats = (Object.keys(CATEGORY_STYLE) as Category[]).filter((c) => c !== 'context');
  const toggle = (c: Category) => { const n = new Set(focus); if (n.has(c)) n.delete(c); else n.add(c); setFocus(n); };
  const L = (k: keyof LayerState, label: string) => (
    <label className="toggle"><input type="checkbox" checked={layers[k]} onChange={(e) => setLayers({ ...layers, [k]: e.target.checked })} /> {label}</label>
  );
  const dineBuildings = Object.keys(d.dining.by_building).length;
  return (
    <div className="panel-body">
      {!hasSchedule && (
        <button className="promo" onClick={() => onTab('today')}>
          <b>Add your classes</b>
          <span>Get leave-by times, walks between buildings and food open in your breaks, every day. Saved only on this device.</span>
        </button>
      )}
      <Section title="New to Texas Tech? Start here">
        <ul className="essentials">
          {ESSENTIALS.map((e) => {
            const id = byName.get(e.name);
            if (!id) return null;
            const n = d.dining.by_building[id]?.length;
            return (
              <li key={e.name}><button onClick={() => onSelect({ kind: 'building', id })}>
                <b>{e.why}</b><small>{e.name}{n ? ` · ${n} dining outlet${n === 1 ? '' : 's'}` : ''}</small>
              </button></li>
            );
          })}
          <li><button onClick={() => onTab('food')}><b>Where to eat</b><small>{d.dining.outlets.length} official on-campus outlets in {dineBuildings} buildings</small></button></li>
          <li><button onClick={() => onTab('bus')}><b>Buses & night rides</b><small>Citibus routes, schedules and Raider Ride</small></button></li>
          <li><button onClick={() => onTab('housing')}><b>Student housing nearby</b><small>Apartments around campus and how to get to class</small></button></li>
          <li><button onClick={() => onTab('parking')}><b>Parking</b><small>Garages and numbered lots</small></button></li>
        </ul>
        <p className="muted small">Tip: drag to pan, right-drag (or two fingers) to rotate and tilt, scroll or pinch to zoom. Tap any building.</p>
      </Section>
      <Section title="Highlight building types" aside={focus.size ? <button className="linkish small" onClick={() => setFocus(new Set())}>Show all</button> : null}>
        <div className="legend">
          {cats.map((c) => (
            <button key={c} className={`legend-item ${focus.size && !focus.has(c) ? 'off' : ''} ${focus.has(c) ? 'on' : ''}`} onClick={() => toggle(c)} aria-pressed={focus.has(c)}>
              <span className="swatch" style={{ background: CATEGORY_STYLE[c].color }} />{CATEGORY_STYLE[c].label}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Map layers">
        <div className="toggles">
          {L('dining', 'Dining pins')}{L('labels', 'Names')}{L('stops', 'Bus stops')}{L('routes', 'Bus routes')}
          {L('parking', 'Parking lot numbers')}{L('art', 'Public art')}{L('facilities', 'Other facilities')}{L('food', 'Off-campus places')}
          {L('trees', 'Trees')}{L('live', 'Cars & people')}
        </div>
      </Section>
    </div>
  );
}

export function DiningTab({ d, onSelect }: { d: AppData; onSelect: (s: Selection) => void }) {
  const [openOnly, setOpenOnly] = useState(false);
  const [cat, setCat] = useState<string>('');
  const groups = useMemo(() => {
    const m = new Map<string, typeof d.dining.outlets>();
    for (const o of d.dining.outlets) {
      if (openOnly && openNow(o.hours, d.notices).state !== 'open') continue;
      if (cat && o.category !== cat) continue;
      const k = o.building_name ?? o.host;
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(o);
    }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  }, [d, openOnly, cat]);
  const cats = [...new Set(d.dining.outlets.map((o) => o.category))].sort();
  return (
    <>
      {activeNotices(d.notices).map((n) => <p key={n.text} className="notice">⚠ {n.text} <Ext href={n.url}>Official notice</Ext></p>)}
      <div className="filters">
        <label className="toggle"><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> Open now</label>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Food category">
          <option value="">All food types</option>
          {cats.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {groups.length === 0 && <p className="muted">Nothing matches right now.</p>}
      {groups.map(([bname, outs]) => (
        <Section key={bname} title={bname} aside={outs[0].building ? <button className="linkish small" onClick={() => onSelect({ kind: 'building', id: outs[0].building! })}>Show building</button> : null}>
          <ul className="list">{outs.map((o) => <OutletRow key={o.id} o={o} d={d} onClick={() => onSelect({ kind: 'outlet', id: o.id })} />)}</ul>
        </Section>
      ))}
      <SourceLine>Official TTU directory and Hospitality Services pages, collected {d.dining.collected}. Logos are shown as monograms; brand logos are trademarks of their owners.</SourceLine>
    </>
  );
}

export function FoodTab({ d, seg, setSeg, onSelect }: { d: AppData; seg: 'campus' | 'off'; setSeg: (s: 'campus' | 'off') => void; onSelect: (s: Selection) => void }) {
  const offCount = d.food.filter((p) => p.group === 'food').length;
  return (
    <div className="panel-body">
      <h2>Food</h2>
      <div className="seg" role="tablist" aria-label="On or off campus">
        <button role="tab" aria-selected={seg === 'campus'} className={seg === 'campus' ? 'on' : ''} onClick={() => setSeg('campus')}>On campus · {d.dining.outlets.length}</button>
        <button role="tab" aria-selected={seg === 'off'} className={seg === 'off' ? 'on' : ''} onClick={() => setSeg('off')}>Off campus · {offCount}</button>
      </div>
      {seg === 'campus' ? <DiningTab d={d} onSelect={onSelect} /> : <OffCampusFood d={d} onSelect={onSelect} />}
    </div>
  );
}

export function HousingTab({ d, onSelect, onBack }: { d: AppData; onSelect: (s: Selection) => void; onBack: () => void }) {
  const props = [...d.housing.properties].sort((a, b) => (a.nearest_campus_building?.straight_m ?? 1e9) - (b.nearest_campus_building?.straight_m ?? 1e9));
  return (
    <div className="panel-body">
      <Back onClick={onBack} />
      <h2>Student housing near campus</h2>
      <p className="muted small">Off-campus apartments (blue outlines on the map). Sorted by straight-line distance to the nearest campus building. On-campus residence halls are the brick-coloured buildings.</p>
      <ul className="list">
        {props.map((h) => (
          <li key={h.id}>
            <button className="outlet-row" onClick={() => onSelect({ kind: 'housing', id: h.id })} disabled={!h.lonlat && false}>
              <span className="mono" style={{ background: '#3d6fb8', width: 34, height: 34, fontSize: 13 }}>🏠</span>
              <span className="or-main"><b>{h.name}</b><small>{h.address ?? 'Address not published'}</small></span>
              {h.nearest_campus_building ? <Chip>{(h.nearest_campus_building.straight_m / 1609.344).toFixed(1)} mi</Chip> : <Chip tone="muted">not mapped</Chip>}
            </button>
          </li>
        ))}
      </ul>
      <SourceLine>Property list: <Ext href={d.housing.source}>TTU Off-Campus Housing options</Ext> (informational, not an endorsement) plus Heritage, The Bloc and other student complexes found in OpenStreetMap. Locations from OpenStreetMap; collected {d.housing.collected}.</SourceLine>
    </div>
  );
}
