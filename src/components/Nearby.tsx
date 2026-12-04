import { useMemo, useState } from 'react';
import type { AppData } from '../lib/data';
import type { FoodOSM, NearbyGroup, Selection } from '../lib/types';
import { Chip, Ext, SourceLine } from './ui';
import { Icon } from './icons';

export const NEARBY_GROUPS: { id: NearbyGroup; label: string; icon: string; color: string; blurb: string }[] = [
  { id: 'food', label: 'Food', icon: '🍔', color: '#e08a1e', blurb: 'Restaurants, fast food and coffee' },
  { id: 'grocery', label: 'Groceries', icon: '🛒', color: '#2f8f4e', blurb: 'Supermarkets, Walmart, H‑E‑B' },
  { id: 'shopping', label: 'Shopping', icon: '🛍', color: '#3d6fb8', blurb: 'Target, phones, furniture, dollar stores' },
  { id: 'health', label: 'Health', icon: '💊', color: '#c0392b', blurb: 'Pharmacies, hospitals, urgent care' },
  { id: 'services', label: 'Banks & services', icon: '🏦', color: '#6b4fa3', blurb: 'Banks, post offices, laundromats' },
  { id: 'fun', label: 'Things to do', icon: '🎳', color: '#b8860b', blurb: 'Museums, cinemas, bowling' },
];
export const groupStyle = (g: NearbyGroup) => NEARBY_GROUPS.find((x) => x.id === g) ?? NEARBY_GROUPS[0];

/** Walking speed used by the app's walking graph (1.3 m/s). */
export const walkMin = (m: number) => Math.max(1, Math.round(m / 1.3 / 60));
export const WALKABLE_M = 1600; // about 20 minutes

type Reach = 'any' | 'walk' | 'bus';
const isWalkable = (p: FoodOSM) => p.walk_m != null && p.walk_m <= WALKABLE_M;

export function ReachChip({ p, d }: { p: FoodOSM; d: AppData }) {
  if (isWalkable(p)) return <Chip tone="info">🚶 {walkMin(p.walk_m!)} min</Chip>;
  if (p.routes.length) {
    const r = d.transit?.d.routes.find((x) => x.short === p.routes[0]);
    return <Chip tone="muted">🚌 <span className="rt-chip" style={r ? { background: r.color, color: r.text } : undefined}>{p.routes[0]}</span>{p.routes.length > 1 ? ` +${p.routes.length - 1}` : ''}</Chip>;
  }
  return <Chip tone="muted">{(p.straight_m / 1609.344).toFixed(1)} mi</Chip>;
}

/** Food is filtered by taste, which OSM spreads across many cuisine tags. */
const TASTES: { label: string; test: (p: FoodOSM, c: string) => boolean }[] = [
  { label: 'Burgers', test: (_, c) => /burger/.test(c) },
  { label: 'Mexican', test: (_, c) => /mexican|tex-mex|taco|burrito/.test(c) },
  { label: 'Chicken', test: (_, c) => /chicken|wings/.test(c) },
  { label: 'Pizza', test: (_, c) => /pizza/.test(c) },
  { label: 'Coffee', test: (p, c) => p.kind === 'Cafe' || /coffee/.test(c) },
  { label: 'Sandwiches', test: (_, c) => /sandwich|sub|deli|hot_dog/.test(c) },
  { label: 'BBQ', test: (_, c) => /barbecue|bbq/.test(c) },
  { label: 'Asian', test: (_, c) => /chinese|japanese|asian|thai|vietnamese|korean|sushi|indian|ramen|pho/.test(c) },
  { label: 'Sweets', test: (p, c) => p.kind === 'Ice cream' || /donut|ice_cream|dessert|frozen_yogurt|bakery/.test(c) },
];

export function PlaceList({ d, places, onSelect, tastes }: { d: AppData; places: FoodOSM[]; onSelect: (s: Selection) => void; tastes?: boolean }) {
  const [reach, setReach] = useState<Reach>('any');
  const [sub, setSub] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(30);
  const subs = useMemo(() => {
    if (tastes) return TASTES.map((t) => ({ label: t.label, n: places.filter((p) => t.test(p, (p.cuisine ?? '').toLowerCase())).length })).filter((x) => x.n > 0);
    const m = new Map<string, number>();
    for (const p of places) m.set(p.kind, (m.get(p.kind) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, n }));
  }, [places, tastes]);
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const taste = tastes ? TASTES.find((t) => t.label === sub) : null;
    return places.filter((p) => (reach === 'any' || (reach === 'walk' ? isWalkable(p) : p.routes.length > 0))
      && (!sub || (taste ? taste.test(p, (p.cuisine ?? '').toLowerCase()) : p.kind === sub))
      && (!needle || `${p.name} ${p.kind} ${p.cuisine ?? ''} ${p.address ?? ''}`.toLowerCase().includes(needle)));
  }, [places, reach, sub, q, tastes]);
  const nWalk = places.filter(isWalkable).length, nBus = places.filter((p) => p.routes.length).length;
  return (
    <>
      <div className="seg small" role="tablist" aria-label="How you get there">
        <button role="tab" aria-selected={reach === 'any'} className={reach === 'any' ? 'on' : ''} onClick={() => setReach('any')}>All {places.length}</button>
        <button role="tab" aria-selected={reach === 'walk'} className={reach === 'walk' ? 'on' : ''} onClick={() => setReach('walk')}>🚶 Walk {nWalk}</button>
        <button role="tab" aria-selected={reach === 'bus'} className={reach === 'bus' ? 'on' : ''} onClick={() => setReach('bus')}>🚌 Direct bus {nBus}</button>
      </div>
      {subs.length > 1 && (
        <div className="chip-scroll" role="group" aria-label="Narrow down">
          {subs.map((s) => (
            <button key={s.label} className={`fchip ${sub === s.label ? 'on' : ''}`} aria-pressed={sub === s.label} onClick={() => setSub(sub === s.label ? '' : s.label)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      <input className="text-filter" type="search" value={q} placeholder="Filter by name or street" onChange={(e) => setQ(e.target.value)} aria-label="Filter places by name" />
      {list.length === 0 && <p className="muted">Nothing matches.</p>}
      <ul className="list compact-list">
        {list.slice(0, limit).map((p) => (
          <li key={p.id}>
            <button className="outlet-row" onClick={() => onSelect({ kind: 'food', id: p.id })}>
              <span className="or-main"><b>{p.name}</b><small>{p.group === 'food' && p.cuisine ? p.cuisine.split(';')[0].replaceAll('_', ' ') : p.kind}{p.address ? ` · ${p.address}` : ''}</small></span>
              <ReachChip p={p} d={d} />
            </button>
          </li>
        ))}
      </ul>
      {list.length > limit && <button className="btn small more" onClick={() => setLimit(limit + 60)}>Show {Math.min(60, list.length - limit)} more of {list.length - limit}</button>}
    </>
  );
}

export function OffCampusFood({ d, onSelect }: { d: AppData; onSelect: (s: Selection) => void }) {
  const places = useMemo(() => d.food.filter((p) => p.group === 'food'), [d]);
  return (
    <>
      <p className="muted small">Closest first. Walk times are from the Student Union; 🚌 means a Citibus route goes there from campus without changing buses.</p>
      <PlaceList d={d} places={places} onSelect={onSelect} tastes />
      <SourceLine>Places, names and hours from <Ext href="https://www.openstreetmap.org/copyright">OpenStreetMap</Ext>, which can be out of date. Listing a place isn't an endorsement.</SourceLine>
    </>
  );
}

export function AroundTab({ d, group, setGroup, onSelect, onOpen }: {
  d: AppData; group: NearbyGroup | null; setGroup: (g: NearbyGroup | null) => void; onSelect: (s: Selection) => void; onOpen: (view: 'housing' | 'parking') => void;
}) {
  const stats = useMemo(() => Object.fromEntries(NEARBY_GROUPS.map((g) => {
    const ps = d.food.filter((p) => p.group === g.id);
    const walk = ps.filter((p) => p.walk_m != null && p.kind !== 'Convenience store').sort((a, b) => a.walk_m! - b.walk_m!)[0];
    return [g.id, { n: ps.length, nearest: walk && isWalkable(walk) ? walk : null }];
  })) as Record<NearbyGroup, { n: number; nearest: FoodOSM | null }>, [d]);
  const places = useMemo(() => (group ? d.food.filter((p) => p.group === group) : []), [d, group]);

  if (group) {
    const g = groupStyle(group);
    return (
      <div className="panel-body">
        <button className="back" onClick={() => setGroup(null)}>‹ Around Lubbock</button>
        <h2 className="with-icon"><span className="cat-dot" style={{ background: g.color }} aria-hidden>{g.icon}</span>{g.label}</h2>
        <PlaceList key={group} d={d} places={places} onSelect={onSelect} />
        <SourceLine>From <Ext href="https://www.openstreetmap.org/copyright">OpenStreetMap</Ext>, closest first. Hours and names can be out of date. Listing a place isn't an endorsement.</SourceLine>
      </div>
    );
  }
  return (
    <div className="panel-body">
      <h2>Around Lubbock</h2>
      <p className="muted small">Errands and places off campus, with walking times from the Student Union and the Citibus routes that go there directly.</p>
      <ul className="cat-grid">
        {NEARBY_GROUPS.filter((g) => g.id !== 'food').map((g) => {
          const s = stats[g.id];
          return (
            <li key={g.id}>
              <button className="cat-card" onClick={() => setGroup(g.id)} style={{ ['--cat' as string]: g.color }}>
                <span className="cat-dot" aria-hidden>{g.icon}</span>
                <b>{g.label}</b>
                <small>{g.blurb}</small>
                <span className="cat-meta">{s.n} places{s.nearest ? ` · ${s.nearest.name}, ${walkMin(s.nearest.walk_m!)} min walk` : ''}</span>
              </button>
            </li>
          );
        })}
        <li>
          <button className="cat-card" onClick={() => onOpen('housing')} style={{ ['--cat' as string]: '#3d6fb8' }}>
            <span className="cat-dot" aria-hidden><Icon name="home" size={18} /></span>
            <b>Apartments</b><small>Student housing around campus</small>
            <span className="cat-meta">{d.housing.properties.length} complexes</span>
          </button>
        </li>
      </ul>
      <p className="muted small">Looking for food? It's under the Food tab, next to the on-campus dining.</p>
    </div>
  );
}
