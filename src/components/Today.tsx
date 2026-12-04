import { useEffect, useMemo, useState } from 'react';
import type { AppData } from '../lib/data';
import type { Endpoint, LngLat, Selection } from '../lib/types';
import type { PlanDrawing } from '../map/CampusMap';
import { busLeaveBy, type TransitOption } from '../lib/plan';
import { openAt } from '../lib/hours';
import { addDays, fmtDistance, fmtDuration, fmtSecs, lubbockNow, ymdToIso } from '../lib/time';
import { DAY_LETTER, DAY_SHORT, encodeShare, hmToMin, type ClassItem, type Schedule } from '../lib/schedule';
import { SearchBox } from './Search';
import { Chip, Monogram, Section, SourceLine } from './ui';
import { haversine } from '../lib/walk';

const fmtMin = (m: number) => fmtSecs(m * 60);
const BUFFER_MIN = 5; // time to find the room
const MAX_WALK_M = 3200; // past about 40 minutes we stop suggesting the walk

export function TodayTab({ d, sched, setSched, shared, clearShared, onSelect, onDirections, draw }: {
  d: AppData; sched: Schedule; setSched: (s: Schedule) => void;
  shared: ClassItem[] | null; clearShared: () => void;
  onSelect: (s: Selection) => void; onDirections: (from: Endpoint, to: Endpoint, mode: 'walk' | 'bus', when?: { date: string; time: string }) => void;
  draw: (p: PlanDrawing | null) => void;
}) {
  const now = lubbockNow();
  const [day, setDay] = useState(() => {
    // weekends with nothing on: show Monday
    if (sched.classes.some((c) => c.days.includes(now.weekday)) || now.weekday < 5) return now.weekday;
    return 0;
  });
  const [editing, setEditing] = useState<ClassItem | 'new' | null>(null);
  const [homeEdit, setHomeEdit] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(t); }, []);

  const center = (b: string): LngLat | null => d.buildings[b]?.center ?? null;
  const bname = (b: string) => d.buildings[b]?.name ?? 'Unknown building';
  const ep = (b: string): Endpoint => ({ label: bname(b), lonlat: center(b)!, ref: { kind: 'building', id: b } });

  const isToday = day === now.weekday;
  const ymd = addDays(now.ymd, (day - now.weekday + 7) % 7);
  const whenFor = (min: number) => ({ date: ymdToIso(ymd), time: `${String(Math.floor(Math.max(0, min) / 60)).padStart(2, '0')}:${String(Math.max(0, min) % 60).padStart(2, '0')}` });
  const nowMin = Math.floor(now.seconds / 60);
  const list = useMemo(() => sched.classes.filter((c) => c.days.includes(day) && center(c.b)).sort((a, b) => a.start.localeCompare(b.start)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sched.classes, day, d]);

  // walking between consecutive classes
  const legs = useMemo(() => list.map((c, i) => {
    if (i === 0) return null;
    const p = list[i - 1];
    const gap = hmToMin(c.start) - hmToMin(p.end);
    if (p.b === c.b) return { same: true, gap, walk: null };
    return { same: false, gap, walk: d.walk.route(center(p.b)!, center(c.b)!) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [list, d]);

  // getting to the first class from home
  const first = list[0];
  const fromHome = useMemo(() => {
    if (!first || !sched.home) return null;
    const w0 = d.walk.route(sched.home.ll, center(first.b)!);
    const walk = w0 && w0.distance <= MAX_WALK_M ? w0 : null;
    const startS = hmToMin(first.start) * 60 - BUFFER_MIN * 60;
    const r = d.transit && (!walk || walk.distance > 1300) ? busLeaveBy(d, sched.home.ll, center(first.b)!, ymd, startS + BUFFER_MIN * 60, BUFFER_MIN * 60) : null;
    return { walk, bus: r?.best ?? null, busNote: r?.note, tooFar: w0 && !walk ? w0.distance : null, walkLeave: walk ? Math.floor((startS - walk.seconds) / 60) : null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, sched.home, first?.b, first?.start, ymd]);

  // draw the day on the map
  useEffect(() => {
    if (!list.length) { draw(null); return; }
    const pts: PlanDrawing['points'] = [];
    const walk: LngLat[][] = [];
    const rides: PlanDrawing['rides'] = [];
    if (sched.home && fromHome) {
      const byBus = fromHome.bus && (!fromHome.walk || fromHome.walk.distance > 2400);
      if (byBus) { pts.push({ lonlat: sched.home.ll, kind: 'origin', label: 'Start' }); walk.push(...fromHome.bus!.drawing.walk); rides.push(...fromHome.bus!.drawing.rides); }
      else if (fromHome.walk) { pts.push({ lonlat: sched.home.ll, kind: 'origin', label: 'Start' }); walk.push(fromHome.walk.coords); }
    }
    const seen = new Map<string, number>();
    list.forEach((c, i) => {
      const k = seen.get(c.b);
      if (k !== undefined) { pts[k].label += ` · ${i + 1}`; return; }
      seen.set(c.b, pts.length);
      pts.push({ lonlat: center(c.b)!, kind: 'destination', label: `${i + 1}. ${c.title}` });
      const w = legs[i]?.walk;
      if (w) walk.push(w.coords);
    });
    draw({ walk, rides, points: pts });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, legs, fromHome, draw]);
  useEffect(() => () => draw(null), [draw]);

  const save = (c: ClassItem) => {
    const others = sched.classes.filter((x) => x.id !== c.id);
    setSched({ ...sched, classes: [...others, c] });
    setEditing(null);
  };
  const remove = (id: string) => { setSched({ ...sched, classes: sched.classes.filter((x) => x.id !== id) }); setEditing(null); };

  const share = async () => {
    const url = `${location.origin}${location.pathname}#day=${encodeShare(sched.classes)}`;
    try { await navigator.clipboard.writeText(url); setCopied('Link copied. It has your classes but not your start point.'); }
    catch { setCopied(url); }
  };

  const status = (c: ClassItem) => {
    if (!isToday) return null;
    const s = hmToMin(c.start), e = hmToMin(c.end);
    if (nowMin >= e) return 'done';
    if (nowMin >= s) return 'now';
    return 'later';
  };
  const nextIdx = isToday ? list.findIndex((c) => hmToMin(c.start) > nowMin) : -1;
  const current = isToday ? list.find((c) => status(c) === 'now') : undefined;

  if (editing) {
    return <ClassForm d={d} initial={editing === 'new' ? null : editing} defaultDay={day} onSave={save} onCancel={() => setEditing(null)} onDelete={editing !== 'new' ? () => remove(editing.id) : undefined} />;
  }

  const totalWalk = legs.reduce((s, l) => s + (l?.walk?.distance ?? 0), 0);
  const daysWithClasses = new Set(sched.classes.flatMap((c) => c.days));
  const lost = sched.classes.filter((c) => c.days.includes(day) && !center(c.b));

  return (
    <div className="panel-body today">
      {shared && (
        <div className="callout import">
          <b>Someone shared a schedule with {shared.length} class{shared.length === 1 ? '' : 'es'}.</b>
          <div className="btn-row">
            <button className="btn primary small" onClick={() => { setSched({ ...sched, classes: shared.map((c, i) => ({ ...c, id: `${Date.now().toString(36)}${i}` })) }); clearShared(); }}>Use it</button>
            {sched.classes.length > 0 && <button className="btn small" onClick={() => { setSched({ ...sched, classes: [...sched.classes, ...shared.map((c, i) => ({ ...c, id: `${Date.now().toString(36)}${i}` }))] }); clearShared(); }}>Add to mine</button>}
            <button className="btn small" onClick={clearShared}>Ignore</button>
          </div>
        </div>
      )}

      {sched.classes.length === 0 ? (
        <div className="empty-state">
          <h2>Your day on campus</h2>
          <p>Add your classes once and this tab becomes your daily plan: what's next, when to leave, how long the walk is
            between buildings, and which dining spots are open in your breaks.</p>
          <ul className="bullets">
            <li>Leave-by times from your apartment or hall, by foot or by Citibus</li>
            <li>A warning when a break is shorter than the walk</li>
            <li>Your route for the day drawn on the 3D map</li>
          </ul>
          <div className="btn-row"><button className="btn primary" onClick={() => setEditing('new')}>Add your first class</button></div>
          <p className="muted small">Everything you enter stays in this browser. Nothing is sent anywhere.</p>
        </div>
      ) : (
        <>
          <div className="day-strip" role="tablist" aria-label="Day of the week">
            {DAY_SHORT.map((n, i) => (i < 5 || daysWithClasses.has(i)) && (
              <button key={n} role="tab" aria-selected={day === i} className={`${day === i ? 'on' : ''} ${daysWithClasses.has(i) ? 'has' : ''}`} onClick={() => setDay(i)}>
                {n}{i === now.weekday && <small>today</small>}
              </button>
            ))}
          </div>

          <NowCard isToday={isToday} list={list} current={current} nextIdx={nextIdx} nowMin={nowMin} bname={bname}
            fromHome={fromHome} homeLabel={sched.home?.label} legs={legs} />

          {list.length > 0 && (
            <p className="muted small day-sum">
              {list.length} class{list.length === 1 ? '' : 'es'} · {fmtMin(hmToMin(list[0].start))} to {fmtMin(hmToMin(list[list.length - 1].end))}
              {totalWalk > 0 && ` · ${fmtDistance(totalWalk)} walking between them`}
            </p>
          )}

          <ol className="timeline">
            {sched.home && first && fromHome && (
              <li className="tl-home">
                <span className="tl-dot home" aria-hidden />
                <div className="tl-body">
                  <b>From {sched.home.label}</b>
                  <HomeLeg fromHome={fromHome} onGo={(mode) => onDirections({ label: sched.home!.label, lonlat: sched.home!.ll }, ep(first.b), mode, whenFor(mode === 'bus' && fromHome.bus ? Math.floor(fromHome.bus.journey.depart / 60) - 10 : (fromHome.walkLeave ?? hmToMin(first.start) - 30)))} />
                </div>
              </li>
            )}
            {list.map((c, i) => {
              const st = status(c);
              const leg = legs[i];
              return (
                <li key={c.id} className={`tl-class ${st ?? ''} ${i === nextIdx ? 'next' : ''}`}>
                  {leg && <Gap d={d} leg={leg} prev={list[i - 1]} day={day} onSelect={onSelect} onGo={() => onDirections(ep(list[i - 1].b), ep(c.b), 'walk', whenFor(hmToMin(list[i - 1].end)))} />}
                  <span className="tl-dot" aria-hidden>{i + 1}</span>
                  <div className="tl-body">
                    <div className="tl-head">
                      <span className="tl-time">{fmtMin(hmToMin(c.start))}<small>to {fmtMin(hmToMin(c.end))}</small></span>
                      {st === 'now' && <Chip tone="good">Now</Chip>}
                      {i === nextIdx && <Chip tone="info">Next</Chip>}
                      {st === 'done' && <Chip tone="muted">Done</Chip>}
                    </div>
                    <b className="tl-title">{c.title}</b>
                    <div className="tl-where">
                      <button className="linkish" onClick={() => onSelect({ kind: 'building', id: c.b })}>{bname(c.b)}</button>
                      {c.room && <span className="muted"> · Room {c.room}</span>}
                    </div>
                    <div className="tl-actions">
                      <button className="linkish small" onClick={() => setEditing(c)}>Edit</button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          {list.length === 0 && <p className="muted">Nothing on {DAY_SHORT[day]}.</p>}
          {lost.length > 0 && (
            <div className="notice">
              {lost.length === 1 ? 'This class points' : 'These classes point'} to a building the map doesn't have (maybe from an old share link):
              {lost.map((c) => <div key={c.id}><b>{c.title}</b> <button className="linkish small" onClick={() => setEditing(c)}>Fix building</button></div>)}
            </div>
          )}

          <div className="btn-row">
            <button className="btn primary small" onClick={() => setEditing('new')}>+ Add class</button>
            <button className="btn small" onClick={() => setHomeEdit((v) => !v)}>{sched.home ? 'Change start point' : 'Set where you start'}</button>
            <button className="btn small" onClick={share}>Share schedule</button>
          </div>
          {copied && <p className="ok-note small copy-box">{copied}</p>}
        </>
      )}

      {(homeEdit || (sched.classes.length > 0 && !sched.home)) && (
        <Section title="Where do you start the day?">
          <p className="muted small">Your apartment, residence hall or bus stop. Used for leave-by times; it stays on this device.</p>
          <div className="dir-row">
            <SearchBox compact index={d.index} value={sched.home?.label ?? ''} placeholder="Search apartments, halls, stops…"
              onPick={(p) => { setSched({ ...sched, home: { label: p.n, ll: p.ll } }); setHomeEdit(false); }} />
            <button className="icon-btn" title="Use my location" aria-label="Use my current location" onClick={() => navigator.geolocation?.getCurrentPosition(
              (pos) => { setSched({ ...sched, home: { label: 'My location', ll: [pos.coords.longitude, pos.coords.latitude] } }); setHomeEdit(false); },
              () => setCopied('Could not get your location.'), { enableHighAccuracy: true, timeout: 10000 })}>◎</button>
          </div>
          {sched.home && <button className="linkish small" onClick={() => { setSched({ ...sched, home: null }); setHomeEdit(false); }}>Remove start point</button>}
        </Section>
      )}

      {sched.classes.length > 0 && (
        <SourceLine>
          Walking times use mapped paths at a normal pace, plus {BUFFER_MIN} minutes to find the room. Bus times are the
          published Citibus schedule, not live tracking. Your schedule is saved only in this browser.
        </SourceLine>
      )}
    </div>
  );
}

type Leg = { same: boolean; gap: number; walk: ReturnType<AppData['walk']['route']> } | null;
type FromHome = { walk: ReturnType<AppData['walk']['route']>; bus: TransitOption | null; busNote?: string; tooFar: number | null; walkLeave: number | null } | null;

function NowCard({ isToday, list, current, nextIdx, nowMin, bname, fromHome, homeLabel, legs }: {
  isToday: boolean; list: ClassItem[]; current?: ClassItem; nextIdx: number; nowMin: number; bname: (b: string) => string;
  fromHome: FromHome; homeLabel?: string; legs: Leg[];
}) {
  if (!isToday || !list.length) return null;
  const next = nextIdx >= 0 ? list[nextIdx] : null;
  if (!next && !current) return <div className="now-card done"><b>That's it for today.</b><span>No more classes on your list.</span></div>;
  let leave: string | null = null;
  if (next) {
    const startMin = hmToMin(next.start);
    if (nextIdx === 0 && fromHome) {
      const walkLeave = fromHome.walkLeave;
      const busDep = fromHome.bus ? Math.floor(fromHome.bus.journey.depart / 60) : null;
      const by = (m: number, how: string) => (m <= nowMin ? `Leave ${homeLabel} now ${how}` : `Leave ${homeLabel} by ${fmtMin(m)} ${how}`);
      if (fromHome.bus && (walkLeave == null || (fromHome.walk && fromHome.walk.distance > 2400))) leave = busDep! <= nowMin ? `The ${fmtMin(busDep!)} bus has left; see Route for later ones` : by(busDep!, 'for the bus');
      else if (walkLeave != null) leave = by(walkLeave, 'to walk');
    } else if (nextIdx > 0) {
      const w = legs[nextIdx]?.walk;
      if (w) leave = `${fmtDuration(w.seconds)} walk from ${bname(list[nextIdx - 1].b)}`;
    }
    const inMin = startMin - nowMin;
    return (
      <div className="now-card">
        {current && <span className="now-now">In class: <b>{current.title}</b> until {fmtMin(hmToMin(current.end))}</span>}
        <span className="now-label">Next {inMin <= 90 ? `in ${fmtDuration(inMin * 60)}` : `at ${fmtMin(startMin)}`}</span>
        <b className="now-title">{next.title}</b>
        <span>{bname(next.b)}{next.room ? `, room ${next.room}` : ''}</span>
        {leave && <span className="now-leave">{leave}</span>}
      </div>
    );
  }
  return <div className="now-card"><span className="now-now">In class: <b>{current!.title}</b> until {fmtMin(hmToMin(current!.end))}</span><span>Last one today.</span></div>;
}

function HomeLeg({ fromHome, onGo }: { fromHome: NonNullable<FromHome>; onGo: (m: 'walk' | 'bus') => void }) {
  const { walk, bus, walkLeave, tooFar, busNote } = fromHome;
  return (
    <div className="tl-leg">
      {walk && walkLeave != null && (
        <span>Walk {fmtDuration(walk.seconds)} ({fmtDistance(walk.distance)}): leave by <b>{fmtMin(walkLeave)}</b>{' '}
          <button className="linkish small" onClick={() => onGo('walk')}>Route</button></span>
      )}
      {bus && (() => {
        const rides = bus.journey.legs.filter((l) => l.type === 'ride');
        return (
          <span>Bus: leave by <b>{fmtSecs(bus.journey.depart)}</b>, arrive {fmtSecs(bus.journey.arrive)}{' '}
            <span className="routes-mini">{rides.map((r, k) => r.type === 'ride' && <span key={k} className="rt-chip" style={{ background: r.route.color, color: r.route.text }}>{r.route.short}</span>)}</span>{' '}
            <button className="linkish small" onClick={() => onGo('bus')}>Trip</button></span>
        );
      })()}
      {tooFar != null && <span className="muted">{fmtDistance(tooFar)} away, too far to walk.</span>}
      {!bus && busNote && (tooFar != null || !walk) && <span className="muted">{busNote}</span>}
      {!walk && !bus && tooFar == null && !busNote && <span className="muted">No route found from there.</span>}
    </div>
  );
}

function Gap({ d, leg, prev, day, onSelect, onGo }: {
  d: AppData; leg: NonNullable<Leg>; prev: ClassItem; day: number; onSelect: (s: Selection) => void; onGo: () => void;
}) {
  const walkMin = leg.walk ? Math.max(1, Math.round(leg.walk.seconds / 60)) : 0;
  const tight = !leg.same && leg.walk && walkMin + 2 > leg.gap;
  const free = leg.gap - walkMin;
  // food that's open during a long break, close to the class you just left
  const food = useMemo(() => {
    if (free < 30) return [];
    const from = d.buildings[prev.b]?.center;
    if (!from) return [];
    const at = hmToMin(prev.end) * 60 + 300;
    return d.dining.outlets
      .filter((o) => o.building && d.buildings[o.building] && openAt(o.hours, day, at))
      .map((o) => ({ o, m: haversine(from, d.buildings[o.building!].center) }))
      .filter((x) => x.m < 650)
      .sort((a, b) => a.m - b.m)
      .slice(0, 3);
  }, [d, prev, day, free]);
  return (
    <div className={`tl-gap ${tight ? 'tight' : ''}`}>
      {leg.gap < 0 ? <span className="warn-text">Overlaps the previous class</span>
        : leg.same ? <span>{leg.gap} min break · same building</span>
        : leg.walk ? (
          <span>{tight ? <b className="warn-text">Tight: </b> : null}{walkMin} min walk, {leg.gap} min break{' '}
            <button className="linkish small" onClick={onGo}>Route</button></span>
        ) : <span>{leg.gap} min break</span>}
      {food.length > 0 && (
        <div className="gap-food">
          <small className="muted">Open nearby in this break:</small>
          {food.map(({ o, m }) => (
            <button key={o.id} className="gap-food-item" onClick={() => onSelect({ kind: 'outlet', id: o.id })}>
              <Monogram name={o.name} category={o.category} size={22} /><span>{o.name}</span><small>{fmtDistance(m).split(' (')[0]}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ClassForm({ d, initial, defaultDay, onSave, onCancel, onDelete }: {
  d: AppData; initial: ClassItem | null; defaultDay: number; onSave: (c: ClassItem) => void; onCancel: () => void; onDelete?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [b, setB] = useState(initial?.b ?? '');
  const [room, setRoom] = useState(initial?.room ?? '');
  const [days, setDays] = useState<number[]>(initial?.days ?? [defaultDay < 5 ? defaultDay : 0]);
  const [start, setStart] = useState(initial?.start ?? '09:00');
  const [end, setEnd] = useState(initial?.end ?? '09:50');
  const [err, setErr] = useState<string | null>(null);
  const buildingsOnly = useMemo(() => d.index.filter((i) => i.p.t === 'building'), [d]);
  const submit = () => {
    if (!title.trim()) return setErr('Give it a name, like MATH 1451.');
    if (!b) return setErr('Pick the building from the list.');
    if (!days.length) return setErr('Pick at least one day.');
    if (hmToMin(end) <= hmToMin(start)) return setErr('The end time has to be after the start.');
    onSave({ id: initial?.id ?? Date.now().toString(36), title: title.trim(), b, room: room.trim() || undefined, days: [...days].sort(), start, end });
  };
  return (
    <div className="panel-body class-form">
      <button className="back" onClick={onCancel}>‹ Back</button>
      <h2>{initial ? 'Edit class' : 'Add a class'}</h2>
      <label className="field"><span>Class</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. MATH 1451 or Work shift" maxLength={60} autoFocus /></label>
      <div className="field"><span>Building</span>
        <SearchBox compact index={buildingsOnly} value={b ? d.buildings[b]?.name ?? '' : ''} placeholder="Search buildings" onPick={(p) => setB(p.id)} /></div>
      <label className="field"><span>Room <small className="muted">(optional)</small></span>
        <input value={room} onChange={(e) => setRoom(e.target.value)} placeholder="e.g. 104" maxLength={20} /></label>
      <div className="field"><span>Days</span>
        <div className="day-pick">
          {DAY_LETTER.map((l, i) => (
            <button key={i} type="button" aria-pressed={days.includes(i)} aria-label={DAY_SHORT[i]} className={days.includes(i) ? 'on' : ''}
              onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}>{l}</button>
          ))}
        </div>
      </div>
      <div className="field-row">
        <label className="field"><span>Starts</span><input type="time" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></label>
        <label className="field"><span>Ends</span><input type="time" value={end} onChange={(e) => e.target.value && setEnd(e.target.value)} /></label>
      </div>
      {err && <p className="notice">{err}</p>}
      <div className="btn-row">
        <button className="btn primary" onClick={submit}>Save</button>
        <button className="btn" onClick={onCancel}>Cancel</button>
        {onDelete && <button className="btn danger" onClick={onDelete}>Delete</button>}
      </div>
      <p className="muted small">R is Thursday and U is Sunday.</p>
    </div>
  );
}
