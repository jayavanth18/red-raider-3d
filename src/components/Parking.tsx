import { useMemo, useState } from 'react';
import type { AppData, ParkingLot } from '../lib/data';
import type { Endpoint, Selection } from '../lib/types';
import { haversine } from '../lib/walk';
import { fmtDistance } from '../lib/time';
import { Back, Chip, Ext, Section, SourceLine } from './ui';

const lotName = (l: ParkingLot) => l.name ?? (l.ref ? `Lot ${l.ref}` : l.kind === 'garage' ? 'Parking garage' : 'Parking lot');

export function ParkingTab({ d, onSelect, onBack }: { d: AppData; onSelect: (s: Selection) => void; onBack: () => void }) {
  const [q, setQ] = useState('');
  const lots = useMemo(() => {
    const named = d.parking.lots.filter((l) => l.on_campus && (l.name || l.ref || l.kind === 'garage'));
    const t = q.trim().toLowerCase();
    return t ? named.filter((l) => lotName(l).toLowerCase().includes(t)) : named;
  }, [d, q]);
  const garages = lots.filter((l) => l.kind === 'garage');
  const surface = lots.filter((l) => l.kind !== 'garage');
  const unnamed = d.parking.lots.filter((l) => l.on_campus && !l.name && !l.ref && l.kind !== 'garage').length;
  return (
    <div className="panel-body">
      <Back onClick={onBack} />
      <h2>Parking</h2>
      <p className="callout">
        Most campus lots need a TTU permit, and the zone rules change by lot and time of day. This map shows where the lots
        are; for which permit works where, use the <Ext href={d.parking.official_maps}>TTU Transportation &amp; Parking Services</Ext>.
      </p>
      <div className="filters">
        <input className="text-filter" type="search" value={q} placeholder="Filter by lot name or number" onChange={(e) => setQ(e.target.value)} aria-label="Filter parking lots" />
      </div>
      {garages.length > 0 && (
        <Section title="Garages">
          <ul className="list">{garages.map((l) => <LotRow key={l.id} l={l} onSelect={onSelect} />)}</ul>
        </Section>
      )}
      <Section title="Surface lots" aside={<small className="muted">{surface.length} labelled</small>}>
        <ul className="list lot-grid">{surface.map((l) => <LotRow key={l.id} l={l} onSelect={onSelect} />)}</ul>
        {unnamed > 0 && <p className="muted small">{unnamed} more lots on campus have no name or number in OpenStreetMap; tap them on the map.</p>}
      </Section>
      <SourceLine>Lot outlines, names and numbers come from OpenStreetMap, not from TTU. The cars drawn in the lots are decoration.</SourceLine>
    </div>
  );
}

function LotRow({ l, onSelect }: { l: ParkingLot; onSelect: (s: Selection) => void }) {
  return (
    <li>
      <button className="outlet-row" onClick={() => onSelect({ kind: 'parking', id: l.id })}>
        <span className="mono" style={{ background: '#3f5f9e', width: 34, height: 34, fontSize: 15 }}>P</span>
        <span className="or-main"><b>{lotName(l)}</b><small>{l.kind === 'garage' ? 'Garage' : 'Surface lot'}{l.access ? ` · ${l.access}` : ''}</small></span>
      </button>
    </li>
  );
}

export function ParkingPanel({ d, sel, onBack, onDirections, onSelect }: { d: AppData; sel: Selection; onBack: () => void; onDirections: (e: Endpoint, as: 'from' | 'to') => void; onSelect: (s: Selection) => void }) {
  const l = d.parking.lots.find((x) => x.id === sel.id);
  if (!l) return <div className="panel-body"><Back onClick={onBack} /><p>This lot is outside the area covered by the parking list.</p></div>;
  const near = Object.values(d.buildings)
    .filter((b) => b.on_campus && b.name && !b.is_part && b.category !== 'parking' && b.name !== l.name)
    .map((b) => ({ b, m: haversine(l.lonlat, b.center) }))
    .sort((a, b) => a.m - b.m)
    .slice(0, 3);
  return (
    <div className="panel-body">
      <Back onClick={onBack} />
      <h2>🅿️ {lotName(l)}</h2>
      <div className="chips">
        <Chip>{l.kind === 'garage' ? 'Parking garage' : 'Surface lot'}</Chip>
        {l.access && <Chip tone="warn">access: {l.access}</Chip>}
        {l.fee && <Chip>fee: {l.fee}</Chip>}
        {l.capacity && <Chip>{l.capacity} spaces</Chip>}
      </div>
      <div className="btn-row">
        <button className="btn primary" onClick={() => onDirections({ label: lotName(l), lonlat: l.lonlat, ref: sel }, 'to')}>Directions here</button>
        <button className="btn" onClick={() => onDirections({ label: lotName(l), lonlat: l.lonlat, ref: sel }, 'from')}>Walk from here</button>
      </div>
      <Section title="Closest buildings" aside={<small className="muted">straight-line</small>}>
        <ul className="list">
          {near.map(({ b, m }) => (
            <li key={b.id}><button className="linkish" onClick={() => onSelect({ kind: 'building', id: b.id })}><span>{b.name}</span><small className="muted">{fmtDistance(m)}</small></button></li>
          ))}
        </ul>
      </Section>
      <p className="muted small">Permit zones and hours aren't in the open data. Check <Ext href={d.parking.official_maps}>TTU Transportation &amp; Parking Services</Ext> before you park.</p>
      <SourceLine>From OpenStreetMap ({l.id}).</SourceLine>
    </div>
  );
}

export function ArtPanel({ d, sel, onBack, onDirections }: { d: AppData; sel: Selection; onBack: () => void; onDirections: (e: Endpoint, as: 'from' | 'to') => void }) {
  const a = d.art.find((x) => x.id === sel.id);
  if (!a) return <div className="panel-body"><Back onClick={onBack} /><p>Not found.</p></div>;
  return (
    <div className="panel-body">
      <Back onClick={onBack} />
      <h2>{a.name}</h2>
      <div className="chips"><Chip tone="info">Public art</Chip>{a.type && <Chip>{a.type}</Chip>}</div>
      {a.artist && <p>By {a.artist}</p>}
      <div className="btn-row"><button className="btn primary" onClick={() => onDirections({ label: a.name, lonlat: a.lonlat, ref: sel }, 'to')}>Directions here</button></div>
      <SourceLine>Location and name from OpenStreetMap ({a.id}).</SourceLine>
    </div>
  );
}
