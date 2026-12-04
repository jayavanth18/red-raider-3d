import { Fragment, useMemo, useState } from 'react';
import type { AppData } from '../lib/data';
import type { Endpoint, LngLat, Outlet, Selection } from '../lib/types';
import { CATEGORY_STYLE } from '../map/style';
import { haversine } from '../lib/walk';
import { activeNotices } from '../lib/hours';
import { addDays, fmtDistance, fmtSecs, isoToYmd, lubbockNow, prettyDate, ymdToIso } from '../lib/time';
import { Back, Chip, Ext, HoursTable, Monogram, OpenBadge, Section, SourceLine } from './ui';
import { groupStyle, walkMin } from './Nearby';

interface P {
  d: AppData;
  sel: Selection;
  onSelect: (s: Selection) => void;
  onBack: () => void;
  onDirections: (e: Endpoint, as: 'from' | 'to') => void;
}

const osmUrl = (id: string) => `https://www.openstreetmap.org/${({ w: 'way', r: 'relation', n: 'node' } as Record<string, string>)[id[0]]}/${id.slice(1)}`;

function nearestStops(d: AppData, ll: LngLat, n = 3) {
  if (!d.transit) return [];
  return d.transit.d.stops
    .map((s, i) => ({ i, s, m: haversine(ll, [s.lon, s.lat]) }))
    .sort((a, b) => a.m - b.m)
    .slice(0, n);
}

function DirButtons({ e, onDirections }: { e: Endpoint; onDirections: P['onDirections'] }) {
  return (
    <div className="btn-row">
      <button className="btn primary" onClick={() => onDirections(e, 'to')}>Directions here</button>
      <button className="btn" onClick={() => onDirections(e, 'from')}>Start from here</button>
    </div>
  );
}

function StopList({ d, ll, onSelect }: { d: AppData; ll: LngLat; onSelect: P['onSelect'] }) {
  const stops = nearestStops(d, ll);
  if (!stops.length) return null;
  return (
    <Section title="Nearest Citibus stops" aside={<small className="muted">straight-line</small>}>
      <ul className="list">
        {stops.map(({ i, s, m }) => (
          <li key={s.id}>
            <button className="linkish" onClick={() => onSelect({ kind: 'stop', id: s.id })}>
              <span>🚌 {s.n}</span>
              <span className="routes-mini">{d.transit!.routesAtStop(i).map((r) => <span key={r.id} className="rt-chip" style={{ background: r.color, color: r.text }}>{r.short}</span>)}</span>
              <small className="muted">{fmtDistance(m)}</small>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function OutletRow({ o, d, onClick }: { o: Outlet; d: AppData; onClick: () => void }) {
  return (
    <li>
      <button className="outlet-row" onClick={onClick}>
        <Monogram name={o.name} category={o.category} size={36} />
        <span className="or-main">
          <b>{o.name}</b>
          <small>{o.category}{o.area ? ` · ${o.area}` : ''}{o.floor ? ` · ${o.floor}` : ''}</small>
        </span>
        <OpenBadge hours={o.hours} notices={d.notices} />
      </button>
    </li>
  );
}

function AboutList({ about, source, note }: { about: string[]; source?: string; note?: string }) {
  const urls = (source ?? '').match(/https?:\/\/\S+/g) ?? [];
  const short = (u: string) => { const p = u.replace(/^https?:\/\/(www\.)?/, '').split('/').filter(Boolean); return p.length > 2 ? `${p[0]}/…/${p[p.length - 1]}` : p.join('/'); };
  return (
    <Section title="What's here">
      <ul className="bullets">{about.map((a) => <li key={a}>{a}</li>)}</ul>
      {note && <p className="muted small">{note}</p>}
      <SourceLine>From {urls.length ? urls.map((u, i) => <span key={u}>{i ? ' and ' : ''}<Ext href={u}>{short(u)}</Ext></span>) : source}.</SourceLine>
    </Section>
  );
}

export function BuildingPanel({ d, sel, onSelect, onBack, onDirections }: P) {
  const b = d.buildings[sel.id];
  const [showData, setShowData] = useState(false);
  if (!b) return <div className="panel-body"><Back onClick={onBack} /><p>Building not found.</p></div>;
  const outlets = (d.dining.by_building[b.id] ?? []).map((id) => d.dining.outlets.find((o) => o.id === id)!).filter(Boolean);
  const housing = b.housing_id ? d.housing.properties.find((h) => h.id === b.housing_id) : null;
  const cat = CATEGORY_STYLE[b.category];
  const hsLabel = { verified: 'verified height', lidar: 'measured, USGS LiDAR 2018', osm_height: 'OSM height tag', floors: 'estimated from floor count', placeholder: 'placeholder estimate', modelled: 'drawn as a separate model' }[b.height_source];
  return (
    <div className="panel-body">
      <Back onClick={onBack} />
      <h2>{b.name || 'Unnamed building'}</h2>
      <div className="chips">
        <Chip><span className="swatch" style={{ background: cat.color }} />{cat.label}</Chip>
        {b.official_number && (
          <Chip tone={b.official_number_confidence === 'medium' ? 'muted' : 'info'}
            title={b.official_number_confidence === 'medium' ? 'Matched by position on the official TTU campus map; the printed name could not be compared automatically.' : 'Matched by position and name on the official TTU campus map (2018 revision).'}>
            TTU bldg #{b.official_number}{b.official_number_confidence === 'medium' ? ' (probable)' : ''}
          </Chip>
        )}
        {outlets.length > 0 && <Chip tone="warn">🍽 {outlets.length} dining {outlets.length === 1 ? 'outlet' : 'outlets'}</Chip>}
      </div>
      {housing && (
        <p className="callout">Part of <button className="linkish inline" onClick={() => onSelect({ kind: 'housing', id: housing.id })}>{housing.name}</button> (off-campus student housing).</p>
      )}
      {b.address && <p className="muted">📍 {b.address}</p>}
      <DirButtons e={{ label: b.name || 'Selected building', lonlat: b.center, ref: sel }} onDirections={onDirections} />

      {outlets.length > 0 && (
        <Section title="Dining inside">
          {activeNotices(d.notices).map((n) => <p key={n.text} className="notice">⚠ {n.text} <Ext href={n.url}>Details</Ext></p>)}
          <ul className="list">{outlets.map((o) => <OutletRow key={o.id} o={o} d={d} onClick={() => onSelect({ kind: 'outlet', id: o.id })} />)}</ul>
          <SourceLine>Outlets from the official TTU dining directory ({d.dining.collected}). Floors are shown only where TTU publishes them.</SourceLine>
        </Section>
      )}

      {b.about && <AboutList about={b.about} source={b.about_source} />}
      {b.opening_hours && <p className="muted small">Hours on OpenStreetMap: {b.opening_hours}. These may be out of date{b.website ? <>; check the <Ext href={b.website}>official page</Ext></> : ''}.</p>}

      <StopList d={d} ll={b.center} onSelect={onSelect} />

      <Section title="About this building">
        <dl className="facts">
          {b.height_source === 'modelled'
            ? <><dt>Shape</dt><dd>Seating bowl drawn as stepped tiers (illustrative heights)</dd></>
            : <><dt>Height</dt><dd>≈ {Math.round(b.height_m)} m <small className="muted">({hsLabel})</small></dd></>}
          {b.levels ? <><dt>Floors</dt><dd>{b.levels} <small className="muted">({b.levels_source === 'curated' ? 'curated' : 'OpenStreetMap'})</small></dd></> : null}
          <dt>Footprint</dt><dd>{b.area_m2.toLocaleString()} m²</dd>
          {b.roof_shape && <><dt>Roof</dt><dd>{b.roof_shape}</dd></>}
          {b.website && <><dt>Website</dt><dd><Ext href={b.website}>{b.website.replace(/^https?:\/\//, '').slice(0, 40)}</Ext></dd></>}
          {b.wikipedia && <><dt>Wikipedia</dt><dd><Ext href={`https://en.wikipedia.org/wiki/${b.wikipedia.replace(/^en:/, '')}`}>{b.wikipedia.replace(/^en:/, '')}</Ext></dd></>}
        </dl>
        <button className="linkish small" onClick={() => setShowData((v) => !v)}>{showData ? 'Hide' : 'Show'} data sources</button>
        {showData && (
          <div className="provenance">
            <p><b>Footprint & name:</b> OpenStreetMap <Ext href={osmUrl(b.id)}>{b.id}</Ext>{b.osm_name && b.osm_name !== b.name ? ` (OSM name: ${b.osm_name})` : ''}.</p>
            <p><b>Height:</b> {b.height_note}.</p>
            <p><b>Official number:</b> {b.official_number ? `from the TTU Main Campus map (T_LBB01, rev. 2018), ${b.official_number_confidence} confidence.` : 'not matched to the official map.'}</p>
            <p><b>Category:</b> inferred from the building name/OSM type.</p>
            {b.override_source && <p><b>Manual correction:</b> {b.override_source}</p>}
            <p className="muted">Spotted an error? Fix it on <Ext href={osmUrl(b.id)}>OpenStreetMap</Ext> and it will appear after the next data refresh.</p>
          </div>
        )}
      </Section>
    </div>
  );
}

export function OutletPanel({ d, sel, onSelect, onBack, onDirections }: P) {
  const o = d.dining.outlets.find((x) => x.id === sel.id);
  if (!o) return <div className="panel-body"><Back onClick={onBack} /><p>Outlet not found.</p></div>;
  const notices = activeNotices(d.notices);
  const floorsKnown = o.concepts?.some((c) => c.floor);
  return (
    <div className="panel-body">
      <Back onClick={onBack} />
      <div className="outlet-head">
        <Monogram name={o.name} category={o.category} size={56} />
        <div>
          <h2>{o.name}</h2>
          <p className="muted">{o.category}</p>
        </div>
      </div>
      <div className="chips">
        <OpenBadge hours={o.hours} notices={d.notices} />
        <Chip tone={o.location_status === 'needs-review' ? 'warn' : 'good'} title="The official TTU map pin falls inside/next to this OSM building and the names agree.">
          {o.location_status === 'needs-review' ? 'Location needs review' : 'Location verified'}
        </Chip>
      </div>
      <p className="where">
        📍 {o.building ? <button className="linkish inline" onClick={() => onSelect({ kind: 'building', id: o.building! })}>{o.host}</button> : o.host}
        {o.area ? ` · ${o.area}` : ''}
        <br /><small className="muted">{o.floor ? `${o.floor} (official TTU page)` : floorsKnown ? 'Each counter’s floor is listed below (official TTU page)' : 'Floor / exact spot inside the building: not published'}</small>
      </p>
      {o.note && <p className="callout">{o.note}</p>}
      {o.lonlat && <DirButtons e={{ label: o.name + ' — ' + o.host, lonlat: o.lonlat, ref: sel }} onDirections={onDirections} />}
      {notices.map((n) => <p key={n.text} className="notice">⚠ {n.text} <Ext href={n.url}>Official notice</Ext></p>)}
      {o.hours ? (
        <Section title="Regular weekly hours" aside={<small className="muted">Fall/Spring</small>}>
          <HoursTable hours={o.hours} />
          {o.hours_notes.map((n) => <p key={n} className="muted small">• {n}</p>)}
        </Section>
      ) : (
        <Section title="Hours"><p className="muted">TTU does not publish weekly hours for this outlet on its hours page.</p></Section>
      )}
      {o.featured.length > 0 && (
        <Section title="Featured items">
          <ul className="bullets">{o.featured.map((f) => <li key={f}>{f}</li>)}</ul>
          <SourceLine>Items named in the official TTU Hospitality description. No student ratings are shown because no verified source is available yet.</SourceLine>
        </Section>
      )}
      {o.concepts && (
        <Section title={floorsKnown ? 'Inside, by floor' : 'Concepts inside'}>
          <ul className="concepts">
            {o.concepts.map((c) => <li key={c.name}><b>{c.name}</b>{c.note && <span> — {c.note}</span>}{c.floor && <Chip tone="info">{c.floor}</Chip>}</li>)}
          </ul>
        </Section>
      )}
      {o.prices && (
        <Section title="Verified prices">
          <p className="muted small">{o.prices.label}</p>
          <dl className="facts">{o.prices.items.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
          <SourceLine><Ext href={o.prices.source}>Source</Ext></SourceLine>
        </Section>
      )}
      <Section title="Links">
        <ul className="links">
          {o.info_url && <li><Ext href={o.info_url}>Official TTU page</Ext></li>}
          {o.menu_url && <li><Ext href={o.menu_url}>Menu (TTU Hospitality)</Ext></li>}
          {o.brand_url && <li><Ext href={o.brand_url}>{o.brand ?? o.name} website</Ext></li>}
        </ul>
      </Section>
      <SourceLine>Collected {o.collected} from the <Ext href={o.directory_source}>TTU dining directory</Ext>{o.hours_source ? <> and <Ext href={o.hours_source}>dining hours page</Ext></> : null}. Hours and concepts change by semester — check the official page.</SourceLine>
    </div>
  );
}

export function HousingPanel({ d, sel, onSelect, onBack, onDirections }: P) {
  const h = d.housing.properties.find((x) => x.id === sel.id);
  if (!h) return <div className="panel-body"><Back onClick={onBack} /><p>Property not found.</p></div>;
  return (
    <div className="panel-body">
      <Back onClick={onBack} />
      <h2>{h.name}</h2>
      <div className="chips">
        <Chip tone="info">Off-campus housing</Chip>
        {h.ttu_listed ? <Chip tone="good" title="Listed on TTU's off-campus housing options page (informational, not an endorsement).">Listed by TTU Housing</Chip> : <Chip tone="muted">Not on TTU's list</Chip>}
        {h.buildings_3d ? <Chip>{h.buildings_3d} buildings in 3D</Chip> : null}
      </div>
      {h.address && <p>📍 {h.address}{h.address_source ? <small className="muted"> ({h.address_source})</small> : null}</p>}
      {h.note && <p className="callout">{h.note}</p>}
      {!h.lonlat && <p className="notice">The location of this property could not be verified in OpenStreetMap, so it is not placed on the map.</p>}
      {h.lonlat && <DirButtons e={{ label: h.name, lonlat: h.lonlat, ref: sel }} onDirections={onDirections} />}
      {h.nearest_campus_building && (
        <p className="muted">Closest campus building: <button className="linkish inline" onClick={() => onSelect({ kind: 'building', id: h.nearest_campus_building!.id })}>{h.nearest_campus_building.name}</button> · {fmtDistance(h.nearest_campus_building.straight_m)} straight-line</p>
      )}
      {h.lonlat && <StopList d={d} ll={h.lonlat} onSelect={onSelect} />}
      <Section title="Links">
        <ul className="links">
          {h.website && <li><Ext href={h.website}>Property website</Ext></li>}
          {h.ttu_url && <li><Ext href={h.ttu_url}>TTU off-campus housing listing</Ext></li>}
        </ul>
        <SourceLine>Location: OpenStreetMap ({h.location_match ?? 'not matched'}). Rents, amenities and availability are not shown — check with the property.</SourceLine>
      </Section>
    </div>
  );
}

export function StopPanel({ d, sel, onSelect, onBack, onDirections }: P) {
  const tr = d.transit;
  const now = lubbockNow();
  const [date, setDate] = useState(now.iso);
  const idx = tr ? tr.stopIndex(sel.id) : -1;
  const ymd = isoToYmd(date);
  const status = useMemo(() => (tr ? tr.dayStatus(ymd) : null), [tr, ymd]);
  const deps = useMemo(() => (tr && idx >= 0 ? tr.departures(idx, ymd, ymd === now.ymd ? now.seconds - 60 : 0, 30) : []), [tr, idx, ymd, now.ymd, now.seconds]);
  if (!tr || idx < 0) return <div className="panel-body"><Back onClick={onBack} /><p>Bus data unavailable.</p></div>;
  const s = tr.stop(idx);
  const routes = tr.routesAtStop(idx);
  const notRunning = routes.filter((r) => status && status.routes.get(r.id)?.running === false);
  return (
    <div className="panel-body">
      <Back onClick={onBack} />
      <h2>🚌 {s.n}</h2>
      <div className="routes-mini big">
        {routes.map((r) => <button key={r.id} className="rt-chip" style={{ background: r.color, color: r.text }} onClick={() => onSelect({ kind: 'route', id: r.id })} title={r.long}>{r.short}</button>)}
      </div>
      <DirButtons e={{ label: s.n, lonlat: [s.lon, s.lat], ref: sel }} onDirections={onDirections} />
      <Section title="Scheduled departures" aside={
        <input type="date" value={date} min={ymdToIso(tr.feedStart)} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Service date" />
      }>
        <p className="muted small">{prettyDate(ymd)}{ymd === now.ymd ? ' · from now' : ''}</p>
        {status?.beyondFeed && <p className="notice">No Citibus schedule has been published for this date yet (current feed ends {prettyDate(tr.feedEnd)}).</p>}
        {notRunning.length > 0 && !status?.beyondFeed && (
          <ul className="status-list">
            {notRunning.map((r) => { const st = status!.routes.get(r.id)!; return st.running ? null : <li key={r.id}><span className="rt-chip" style={{ background: r.color, color: r.text }}>{r.short}</span> {st.reason}</li>; })}
          </ul>
        )}
        {deps.length === 0 && !status?.beyondFeed && <p className="muted">No more scheduled departures from this stop on this date.</p>}
        <ul className="deps">
          {deps.map((x, i) => (
            <li key={i}>
              <span className="dep-time">{fmtSecs(x.secs)}</span>
              <span className="rt-chip" style={{ background: x.route.color, color: x.route.text }}>{x.route.short}</span>
              <span className="dep-head">{x.last ? 'Arrives (end of trip)' : x.headsign === 'loop' ? `${x.route.long} loop` : x.headsign || x.route.long}</span>
            </li>
          ))}
        </ul>
        <div className="btn-row">
          <button className="btn small" onClick={() => setDate(ymdToIso(addDays(ymd, -1)))}>‹ Previous day</button>
          <button className="btn small" onClick={() => setDate(ymdToIso(addDays(ymd, 1)))}>Next day ›</button>
        </div>
        <SourceLine>Scheduled times from the Citibus GTFS feed (downloaded {tr.d.meta.downloaded_at.slice(0, 10)}). Not live tracking.</SourceLine>
      </Section>
    </div>
  );
}

export function SimplePlacePanel({ d, sel, onSelect, onBack, onDirections }: P) {
  const f = sel.kind === 'facility' ? d.facilities.find((x) => x.id === sel.id) : null;
  const food = sel.kind === 'food' ? d.food.find((x) => x.id === sel.id) : null;
  const ll = f?.lonlat ?? food?.lonlat ?? sel.lonlat;
  const name = f?.name ?? food?.name ?? sel.label ?? 'Dropped pin';
  return (
    <div className="panel-body">
      <Back onClick={onBack} />
      <h2>{name}</h2>
      {f && <div className="chips"><Chip>{f.kind}</Chip>{f.access && <Chip tone="muted">access: {f.access}</Chip>}</div>}
      {f?.about && <AboutList about={f.about} source={f.about_source} note={f.map_note} />}
      {f?.website && !f.about_source?.includes(f.website) && <p><Ext href={f.website}>Website</Ext></p>}
      {food && (
        <>
          <div className="chips">
            <Chip><span aria-hidden>{groupStyle(food.group).icon}</span> {food.kind}</Chip>
            {food.cuisine && <Chip tone="muted">{food.cuisine.replaceAll(';', ', ').replaceAll('_', ' ')}</Chip>}
          </div>
          {food.address && <p>📍 {food.address}</p>}
          <dl className="facts">
            <dt>From campus</dt>
            <dd>{fmtDistance(food.straight_m)} from the Student Union in a straight line</dd>
            {food.walk_m != null && <><dt>Walk</dt><dd>about {walkMin(food.walk_m)} min from the Student Union, {fmtDistance(food.walk_m)}</dd></>}
            <dt>Citibus</dt>
            <dd>
              {food.stop.straight_m > 800
                ? <>No stop close by (nearest is {fmtDistance(food.stop.straight_m)} away)</>
                : food.routes.length
                  ? <>Direct from campus on {food.routes.map((s) => { const r = d.transit?.d.routes.find((x) => x.short === s); return <span key={s} className="rt-chip" style={r ? { background: r.color, color: r.text } : undefined} title={r?.long}>{s}</span>; })}, getting off at {food.stop.name}</>
                  : <>No direct route from campus. Nearest stop: {food.stop.name}; tap Directions here to plan a trip with a transfer.</>}
            </dd>
          </dl>
          {food.opening_hours && <p className="muted small">Hours (OpenStreetMap, may be outdated): {food.opening_hours}</p>}
          {food.website && <p><Ext href={food.website}>Website</Ext></p>}
        </>
      )}
      {!f && !food && ll && <p className="muted">{ll[1].toFixed(5)}, {ll[0].toFixed(5)}</p>}
      {ll && <DirButtons e={{ label: name, lonlat: ll, ref: sel }} onDirections={onDirections} />}
      {ll && <StopList d={d} ll={ll} onSelect={onSelect} />}
      {(f || food) && <SourceLine>{f?.about ? 'Location from' : 'From'} <Ext href={osmUrl(sel.id)}>OpenStreetMap</Ext> ({sel.id}).{f?.about ? '' : ' Not verified by TTU.'}{food ? ' Walk and bus details are computed from the map data and the Citibus schedule; check times in Directions.' : ''}</SourceLine>}
    </div>
  );
}
