import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { AppData } from '../lib/data';
import type { Endpoint, Place } from '../lib/types';
import { planTransit, walkDrawing, type TransitPlan } from '../lib/plan';
import type { PlanDrawing } from '../map/CampusMap';
import type { RideLeg } from '../lib/transit';
import { fmtDistance, fmtDuration, fmtSecs, hmToSecs, isoToYmd, lubbockNow, prettyDate } from '../lib/time';
import { SearchBox } from './Search';
import { FeedBanner } from './Bus';
import { Chip, SourceLine } from './ui';

/** `when` (YYYY-MM-DD, HH:MM) lets other tabs open a trip for a given day and time, e.g. a class next Monday. */
export interface DirState { from: Endpoint | null; to: Endpoint | null; mode: 'walk' | 'bus'; when?: { date: string; time: string } }

function placeToEndpoint(p: Place): Endpoint {
  return { label: p.n, lonlat: p.ll, ref: { kind: p.t === 'dining' || p.t === 'concept' ? 'outlet' : (p.t === 'food' ? 'food' : p.t) as never, id: p.id } };
}

export function DirectionsTab({ d, st, setSt, draw }: { d: AppData; st: DirState; setSt: (s: DirState) => void; draw: (p: PlanDrawing | null) => void }) {
  const now = lubbockNow();
  const [date, setDate] = useState(st.when?.date ?? now.iso);
  const [time, setTime] = useState(() => st.when?.time ?? `${String(Math.floor(now.seconds / 3600)).padStart(2, '0')}:${String(Math.floor((now.seconds % 3600) / 60)).padStart(2, '0')}`);
  useEffect(() => { if (st.when) { setDate(st.when.date); setTime(st.when.time); } }, [st.when]);
  const [chosen, setChosen] = useState(0);
  const [geoErr, setGeoErr] = useState<string | null>(null);

  const walk = useMemo(() => (st.from && st.to ? d.walk.route(st.from.lonlat, st.to.lonlat) : null), [d, st.from, st.to]);
  const plan: TransitPlan | null = useMemo(() => {
    if (st.mode !== 'bus' || !st.from || !st.to) return null;
    return planTransit(d, st.from.lonlat, st.to.lonlat, isoToYmd(date), hmToSecs(time));
  }, [d, st.mode, st.from, st.to, date, time]);

  useEffect(() => { setChosen(0); }, [plan]);
  useEffect(() => {
    if (!st.from || !st.to) { draw(null); return; }
    if (st.mode === 'walk') draw(walk ? walkDrawing(walk, st.from.lonlat, st.to.lonlat) : null);
    else if (plan?.options[chosen]) draw(plan.options[chosen].drawing);
    else draw(walk ? walkDrawing(walk, st.from.lonlat, st.to.lonlat) : null);
  }, [st, walk, plan, chosen, draw]);

  const useMyLocation = (which: 'from' | 'to') => {
    setGeoErr(null);
    if (!navigator.geolocation) { setGeoErr('Location is not available in this browser.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => setSt({ ...st, [which]: { label: 'My location', lonlat: [pos.coords.longitude, pos.coords.latitude] } }),
      () => setGeoErr('Could not get your location (permission denied or unavailable).'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const tr = d.transit;
  return (
    <div className="panel-body">
      <h2>Directions</h2>
      <div className="dir-inputs">
        <div className="dir-row"><span className="dot origin" aria-hidden /><SearchBox compact index={d.index} value={st.from?.label ?? ''} placeholder="Choose start (building, apartment, stop…)" onPick={(p) => setSt({ ...st, from: placeToEndpoint(p) })} />
          <button className="icon-btn" title="Use my location" aria-label="Use my location as start" onClick={() => useMyLocation('from')}>◎</button></div>
        <div className="dir-row"><span className="dot dest" aria-hidden /><SearchBox compact index={d.index} value={st.to?.label ?? ''} placeholder="Choose destination" onPick={(p) => setSt({ ...st, to: placeToEndpoint(p) })} />
          <button className="icon-btn" title="Swap" aria-label="Swap start and destination" onClick={() => setSt({ ...st, from: st.to, to: st.from })}>⇅</button></div>
      </div>
      {geoErr && <p className="notice">{geoErr}</p>}
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={st.mode === 'walk'} className={st.mode === 'walk' ? 'on' : ''} onClick={() => setSt({ ...st, mode: 'walk' })}>🚶 Walk</button>
        <button role="tab" aria-selected={st.mode === 'bus'} className={st.mode === 'bus' ? 'on' : ''} onClick={() => setSt({ ...st, mode: 'bus' })} disabled={!tr}>🚌 Bus + walk</button>
      </div>
      {st.mode === 'bus' && tr && (
        <div className="filters">
          <label>Date <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
          <label>Leave after <input type="time" value={time} onChange={(e) => e.target.value && setTime(e.target.value)} /></label>
        </div>
      )}

      {(!st.from || !st.to) && <p className="muted">Pick a start and a destination — or tap a building and choose “Directions here”.</p>}

      {st.from && st.to && st.mode === 'walk' && (walk ? (
        <div className="result">
          <div className="big-stat"><b>{fmtDuration(walk.seconds)}</b> walk · {fmtDistance(walk.distance)}</div>
          <WalkMix kinds={walk.kinds} total={walk.distance} />
          <SourceLine>Walking network from OpenStreetMap footpaths, sidewalks and streets at {Math.round(d.walk.speed * 3.6 * 10) / 10} km/h. Building entrances are not mapped, so routes start/end at the nearest path to the building centre.</SourceLine>
        </div>
      ) : <p className="notice">No walking route found between these points in the mapped network.</p>)}

      {st.from && st.to && st.mode === 'bus' && tr && plan && (
        <div className="result">
          <FeedBanner d={d} ymd={isoToYmd(date)} />
          {plan.note && <p className="notice">{plan.note}</p>}
          {!plan.options.length && !plan.note && <p className="notice">No scheduled Citibus journey found for {prettyDate(isoToYmd(date))} after {time}. Try another time or walk.</p>}
          {plan.walkOnly && plan.options[0] && plan.walkOnly.seconds < (plan.options[0].journey.arrive - hmToSecs(time)) && (
            <p className="ok-note">Walking ({fmtDuration(plan.walkOnly.seconds)}) gets you there sooner than the next bus option.</p>
          )}
          <ul className="options">
            {plan.options.map((o, i) => {
              const rides = o.journey.legs.filter((l): l is RideLeg => l.type === 'ride');
              return (
                <li key={i}>
                  <button className={`option ${i === chosen ? 'on' : ''}`} onClick={() => setChosen(i)}>
                    <span className="opt-times"><b>{fmtSecs(rides[0].dep)}</b> board → <b>{fmtSecs(o.journey.arrive)}</b> arrive</span>
                    <span className="routes-mini">{rides.map((r, k) => <span key={k} className="rt-chip" style={{ background: r.route.color, color: r.route.text }}>{r.route.short}</span>)}</span>
                    <small>{o.journey.transfers ? `${o.journey.transfers} transfer${o.journey.transfers > 1 ? 's' : ''}` : 'Direct'} · leave by {fmtSecs(o.journey.depart)}</small>
                  </button>
                  {i === chosen && <Itinerary d={d} o={o} fromLabel={st.from!.label} toLabel={st.to!.label} />}
                </li>
              );
            })}
          </ul>
          <SourceLine>Scheduled times only (no live tracking). Walking legs use OpenStreetMap paths at {Math.round(d.walk.speed * 3.6 * 10) / 10} km/h; allow extra time at stops.</SourceLine>
        </div>
      )}
    </div>
  );
}

function WalkMix({ kinds, total }: { kinds: Record<string, number>; total: number }) {
  const entries = Object.entries(kinds).sort((a, b) => b[1] - a[1]).filter(([, m]) => m / total > 0.04);
  return <div className="chips">{entries.map(([k, m]) => <Chip key={k} tone="muted">{Math.round((m / total) * 100)}% {k}</Chip>)}</div>;
}

function Itinerary({ d, o, fromLabel, toLabel }: { d: AppData; o: NonNullable<TransitPlan>['options'][number]; fromLabel: string; toLabel: string }) {
  const tr = d.transit!;
  const items: ReactElement[] = [];
  const legs = o.journey.legs;
  legs.forEach((l, i) => {
    if (l.type === 'walk') {
      const isFirst = i === 0, isLast = i === legs.length - 1;
      const dist = isFirst ? o.accessWalk?.distance : isLast ? o.egressWalk?.distance : undefined;
      const target = isLast ? toLabel : tr.stop(l.toStop).n;
      items.push(<li key={i} className="leg walk">🚶 Walk {fmtDuration(l.secs)}{dist ? ` · ${fmtDistance(dist)}` : ''}{isFirst ? ` from ${fromLabel}` : ''} to <b>{target}</b></li>);
    } else {
      const stops = l.toPos - l.fromPos;
      items.push(
        <li key={i} className="leg ride" style={{ borderColor: l.route.color }}>
          <span className="rt-chip" style={{ background: l.route.color, color: l.route.text }}>{l.route.short}</span>{' '}
          <b>{fmtSecs(l.dep)}</b> board at <b>{tr.stop(l.fromStop).n}</b>
          <br /><small className="muted">{l.headsign === 'loop' ? `${l.route.long} loop` : `toward ${l.headsign || l.route.long}`}{' · '}{stops} stop{stops === 1 ? '' : 's'}</small>
          <br /><b>{fmtSecs(l.arr)}</b> get off at <b>{tr.stop(l.toStop).n}</b>
        </li>,
      );
    }
  });
  return <ol className="itinerary">{items}<li className="leg end">🏁 Arrive about <b>{fmtSecs(o.journey.arrive)}</b></li></ol>;
}
