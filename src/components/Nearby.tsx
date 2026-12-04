import { useMemo, useState } from 'react';
import type { AppData } from '../lib/data';
import type { FoodOSM, NearbyGroup, Selection } from '../lib/types';
import { Chip, Ext, SourceLine } from './ui';

export const NEARBY_GROUPS: { id: NearbyGroup; label: string; icon: string; color: string }[] = [
  { id: 'food', label: 'Food', icon: '🍔', color: '#e08a1e' },
  { id: 'grocery', label: 'Groceries', icon: '🛒', color: '#2f8f4e' },
  { id: 'shopping', label: 'Shopping', icon: '🛍', color: '#3d6fb8' },
  { id: 'health', label: 'Health', icon: '💊', color: '#c0392b' },
  { id: 'services', label: 'Banks & services', icon: '🏦', color: '#6b4fa3' },
  { id: 'fun', label: 'Things to do', icon: '🎳', color: '#b8860b' },
];
export const groupStyle = (g: NearbyGroup) => NEARBY_GROUPS.find((x) => x.id === g) ?? NEARBY_GROUPS[0];

/** Walking speed used by the app's walking graph (1.3 m/s). */
export const walkMin = (m: number) => Math.max(1, Math.round(m / 1.3 / 60));
export const WALKABLE_M = 1600; // about 20 minutes

type Reach = 'any' | 'walk' | 'bus';

export function ReachChip({ p, d }: { p: FoodOSM; d: AppData }) {
  if (p.walk_m != null && p.walk_m <= WALKABLE_M) return <Chip tone="info">🚶 {walkMin(p.walk_m)} min</Chip>;
  if (p.routes.length) {
    const r = d.transit?.d.routes.find((x) => x.short === p.routes[0]);
    return <Chip tone="muted">🚌 <span className="rt-chip" style={r ? { background: r.color, color: r.text } : undefined}>{p.routes[0]}</span>{p.routes.length > 1 ? ` +${p.routes.length - 1}` : ''}</Chip>;
  }
  return <Chip tone="muted">{(p.straight_m / 1609.344).toFixed(1)} mi</Chip>;
}

export function NearbyTab({ d, group, setGroup, onSelect }: { d: AppData; group: NearbyGroup; setGroup: (g: NearbyGroup) => void; onSelect: (s: Selection) => void }) {
  const [reach, setReach] = useState<Reach>('any');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(40);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of d.food) c[p.group] = (c[p.group] ?? 0) + 1;
    return c;
  }, [d]);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return d.food.filter((p) => p.group === group
      && (reach === 'any' || (reach === 'walk' ? p.walk_m != null && p.walk_m <= WALKABLE_M : p.routes.length > 0))
      && (!needle || `${p.name} ${p.kind} ${p.cuisine ?? ''} ${p.address ?? ''}`.toLowerCase().includes(needle)));
  }, [d, group, reach, q]);
  return (
    <div className="panel-body">
      <h2>Off campus</h2>
      <p className="muted small">
        Food, groceries, stores and errands around Lubbock. Walking times are from the Student Union along mapped
        sidewalks and paths. 🚌 shows Citibus routes that go from a campus stop to a stop near the place without changing buses.
      </p>
      <div className="legend nearby-groups">
        {NEARBY_GROUPS.map((g) => (
          <button key={g.id} className={`legend-item ${group === g.id ? 'on' : ''}`} aria-pressed={group === g.id} onClick={() => { setGroup(g.id); setLimit(40); }}>
            <span aria-hidden>{g.icon}</span>{g.label} <small className="muted">{counts[g.id] ?? 0}</small>
          </button>
        ))}
      </div>
      <div className="filters">
        <select value={reach} onChange={(e) => setReach(e.target.value as Reach)} aria-label="How you get there">
          <option value="any">Walk or bus</option>
          <option value="walk">Walkable (under 20 min)</option>
          <option value="bus">Citibus from campus, no transfer</option>
        </select>
        <input className="text-filter" type="search" value={q} placeholder="Filter by name" onChange={(e) => setQ(e.target.value)} aria-label="Filter places by name" />
      </div>
      {list.length === 0 && <p className="muted">Nothing matches.</p>}
      <ul className="list">
        {list.slice(0, limit).map((p) => (
          <li key={p.id}>
            <button className="outlet-row" onClick={() => onSelect({ kind: 'food', id: p.id })}>
              <span className="mono" style={{ background: groupStyle(p.group).color, width: 34, height: 34, fontSize: 15 }} aria-hidden>{groupStyle(p.group).icon}</span>
              <span className="or-main"><b>{p.name}</b><small>{p.group === 'food' && p.cuisine ? p.cuisine.split(';')[0].replaceAll('_', ' ') : p.kind}{p.address ? ` · ${p.address}` : ''}</small></span>
              <ReachChip p={p} d={d} />
            </button>
          </li>
        ))}
      </ul>
      {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 60)}>Show more ({list.length - limit})</button>}
      <SourceLine>
        Places, names and hours from <Ext href="https://www.openstreetmap.org/copyright">OpenStreetMap</Ext>, which can be out of date.
        Closest first. Listing a place isn't an endorsement.
      </SourceLine>
    </div>
  );
}
