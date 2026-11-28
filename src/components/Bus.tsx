import { useMemo, useState } from 'react';
import type { AppData } from '../lib/data';
import type { Selection } from '../lib/types';
import { fmtSecs, isoToYmd, lubbockNow, prettyDate, ymdToIso } from '../lib/time';
import { Back, Chip, Ext, Section, SourceLine } from './ui';

export function FeedBanner({ d, ymd }: { d: AppData; ymd: string }) {
  const tr = d.transit!;
  const st = tr.dayStatus(ymd);
  const running = [...st.routes.values()].filter((r) => r.running).length;
  if (st.beyondFeed) {
    return <p className="notice">No Citibus schedule is published for {prettyDate(ymd)} yet. The current feed covers {prettyDate(tr.feedStart)} – {prettyDate(tr.feedEnd)}. Future semester schedules will appear when Citibus publishes them.</p>;
  }
  if (!running) return <p className="notice">No Citibus routes run on {prettyDate(ymd)} according to the published schedule.</p>;
  const ended = [...st.routes.entries()].filter(([, s]) => !s.running && (s.kind === 'ended' || s.kind === 'unpublished'));
  return (
    <>
      <p className="ok-note">{running} of {st.routes.size} routes run on {prettyDate(ymd)}.</p>
      {ended.length > 0 && <p className="notice">{ended.length} route{ended.length > 1 ? 's have' : ' has'} no schedule for this date in the current feed (its published service period has ended). Next-semester times have not been published yet.</p>}
    </>
  );
}

export function BusTab({ d, onSelect }: { d: AppData; onSelect: (s: Selection) => void }) {
  const now = lubbockNow();
  const [date, setDate] = useState(now.iso);
  const ymd = isoToYmd(date);
  if (!d.transit) return <div className="panel-body"><h2>Buses</h2><p className="notice">Citibus schedule data is not included in this build. {d.transitError}</p><RaiderRideCard d={d} /></div>;
  const tr = d.transit;
  const st = tr.dayStatus(ymd);
  return (
    <div className="panel-body">
      <h2>Citibus routes</h2>
      <div className="filters">
        <label>Service date <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        {date !== now.iso && <button className="linkish small" onClick={() => setDate(now.iso)}>Today</button>}
      </div>
      <FeedBanner d={d} ymd={ymd} />
      <ul className="route-list">
        {tr.d.routes.map((r) => {
          const s = st.routes.get(r.id)!;
          return (
            <li key={r.id}>
              <button onClick={() => onSelect({ kind: 'route', id: r.id, label: ymd })} className={s.running ? '' : 'not-running'}>
                <span className="rt-chip" style={{ background: r.color, color: r.text }}>{r.short}</span>
                <span className="or-main"><b>{r.long}</b><small>{s.running ? 'Runs on this date' : s.reason}</small></span>
              </button>
            </li>
          );
        })}
      </ul>
      <SourceLine>
        Scheduled data from the <Ext href={tr.d.meta.feed_url}>Citibus GTFS feed</Ext> (published by {tr.d.meta.feed_publisher}, version {tr.d.meta.feed_version}, downloaded {tr.d.meta.downloaded_at.slice(0, 10)}). Holidays and service exceptions in the feed are applied. Not live tracking — check <Ext href="https://citibus.com">citibus.com</Ext> for detours.
      </SourceLine>
      <RaiderRideCard d={d} />
    </div>
  );
}

export function RoutePanel({ d, sel, onSelect, onBack }: { d: AppData; sel: Selection; onSelect: (s: Selection) => void; onBack: () => void }) {
  const tr = d.transit!;
  const r = tr.routeById.get(sel.id)!;
  const [date, setDate] = useState(sel.label ? ymdToIso(sel.label) : lubbockNow().iso);
  const ymd = isoToYmd(date);
  const st = tr.dayStatus(ymd);
  const s = st.routes.get(r.id)!;
  const info = useMemo(() => {
    const pats = tr.d.patterns.map((p, i) => ({ p, i })).filter(({ p }) => p.r === r.id);
    const longest = pats.sort((a, b) => b.p.s.length - a.p.s.length)[0];
    let first = Infinity, last = -Infinity, count = 0;
    for (const { i } of pats) for (const t of tr.tripsByPattern[i]) {
      if (!st.activeServices.has(t.sv)) continue;
      count++; first = Math.min(first, t.dep[0]); last = Math.max(last, t.dep[0]);
    }
    const svcNames = [...(tr.routeServices.get(r.id) ?? [])].map((i) => tr.d.services[i]);
    return { longest, first, last, count, svcNames, directions: [...new Set(pats.map(({ p }) => (p.h === 'loop' ? 'Loop route' : p.h)).filter(Boolean))] };
  }, [tr, r.id, st]);
  const fare = tr.d.fares.find((f) => f.route === r.id);
  return (
    <div className="panel-body">
      <Back onClick={onBack} />
      <h2><span className="rt-chip big" style={{ background: r.color, color: r.text }}>{r.short}</span> {r.long}</h2>
      <div className="filters">
        <label>Date <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      </div>
      {s.running
        ? <p className="ok-note">{info.count} trips on {prettyDate(ymd)} · first departure {fmtSecs(info.first)}, last {fmtSecs(info.last)}.</p>
        : <p className="notice">{s.reason}</p>}
      {info.directions.length > 0 && <p className="muted small">Headsigns: {info.directions.join(' · ')}</p>}
      <div className="chips">
        {fare && <Chip title="From the GTFS fare tables">Fare in feed: ${fare.price}</Chip>}
        {info.svcNames.map((sv) => <Chip key={sv.id} tone="muted" title={`${prettyDate(sv.start)} – ${prettyDate(sv.end)}`}>{sv.name}</Chip>)}
      </div>
      {info.longest && (
        <Section title="Stops (main pattern)">
          <ol className="stop-seq">
            {info.longest.p.s.map((si, k) => {
              const stp = tr.stop(si);
              return <li key={`${si}-${k}`}><button className="linkish" onClick={() => onSelect({ kind: 'stop', id: stp.id })}>{stp.n}</button></li>;
            })}
          </ol>
        </Section>
      )}
      {r.url && <p><Ext href={r.url}>Official Citibus route page</Ext></p>}
    </div>
  );
}

export function RaiderRideCard({ d }: { d: AppData }) {
  const rr = d.raiderRide;
  return (
    <Section title="🌙 Raider Ride (night shuttle)">
      <p>{rr.summary} <b>{rr.hours}</b>.</p>
      <ol className="bullets">{rr.how_to.map((h) => <li key={h}>{h}</li>)}</ol>
      <p className="muted small">{rr.requirements} {rr.season}</p>
      <ul className="links">{rr.links.map((l) => <li key={l.url}><Ext href={l.url}>{l.label}</Ext></li>)}</ul>
      <p className="muted small">Questions: {rr.contact.phone} · <a href={`mailto:${rr.contact.email}`}>{rr.contact.email}</a></p>
      <SourceLine>Summarised from the official <Ext href={rr.source}>Transportation & Parking Services page</Ext> (checked {rr.verified}). Rides are booked only in the TechRide app; this site cannot book rides.</SourceLine>
    </Section>
  );
}
