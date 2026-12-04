import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CampusMap, type DiningGroup, type PlanDrawing } from './map/CampusMap';
import { DATA_BASE, loadAll, type AppData } from './lib/data';
import type { Category, Endpoint, NearbyGroup, Place, Selection } from './lib/types';
import { SearchBox } from './components/Search';
import { BuildingPanel, HousingPanel, OutletPanel, SimplePlacePanel, StopPanel } from './components/Panels';
import { ExploreTab, FoodTab, HousingTab, type LayerState } from './components/Tabs';
import { BusTab, RoutePanel } from './components/Bus';
import { DirectionsTab, type DirState } from './components/Directions';
import { AboutTab } from './components/About';
import { AroundTab } from './components/Nearby';
import { TodayTab } from './components/Today';
import { ArtPanel, ParkingPanel, ParkingTab } from './components/Parking';
import { initials } from './components/ui';
import { Icon, type IconName } from './components/icons';
import { decodeShare, loadSchedule, saveSchedule, type ClassItem, type Schedule } from './lib/schedule';

// Six tabs in the bar; housing, parking and about are views opened from Explore / Around / the header.
type Tab = 'today' | 'explore' | 'food' | 'around' | 'bus' | 'directions' | 'housing' | 'parking' | 'about';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'explore', label: 'Explore', icon: 'explore' },
  { id: 'food', label: 'Food', icon: 'food' },
  { id: 'around', label: 'Around', icon: 'around' },
  { id: 'bus', label: 'Bus', icon: 'bus' },
  { id: 'directions', label: 'Route', icon: 'route' },
];
const PARENT: Partial<Record<Tab, Tab>> = { housing: 'explore', parking: 'explore', about: 'explore' };

/** A schedule shared by link (#day=...) is offered for import on the Today tab. */
function sharedFromHash(): ClassItem[] | null {
  const m = location.hash.match(/^#day=([A-Za-z0-9_-]+)$/);
  if (!m) return null;
  const c = decodeShare(m[1]);
  return c.length ? c : null;
}

function placeToSelection(p: Place): Selection {
  switch (p.t) {
    case 'building': return { kind: 'building', id: p.id };
    case 'dining': case 'concept': return { kind: 'outlet', id: p.id };
    case 'housing': return { kind: 'housing', id: p.id };
    case 'stop': return { kind: 'stop', id: p.id };
    case 'facility':
      if (p.id.startsWith('parking:')) return { kind: 'parking', id: p.id.slice(8) };
      if (p.id.startsWith('art:')) return { kind: 'art', id: p.id.slice(4) };
      return { kind: 'facility', id: p.id };
    default: return { kind: 'food', id: p.id };
  }
}

/** Read/write the current selection in the URL hash so places can be shared (#b=w123, #o=..., #h=..., #s=..., #p=...). */
const HASH_KEYS: Record<string, Selection['kind']> = { b: 'building', o: 'outlet', h: 'housing', s: 'stop', r: 'route', p: 'parking', a: 'art' };
function selFromHash(): Selection | null {
  const m = location.hash.match(/^#([bohsrpa])=(.+)$/);
  return m ? { kind: HASH_KEYS[m[1]], id: decodeURIComponent(m[2]) } : null;
}
function hashFor(sel: Selection | null) {
  const k = sel && Object.entries(HASH_KEYS).find(([, v]) => v === sel.kind)?.[0];
  return location.pathname + location.search + (k ? `#${k}=${encodeURIComponent(sel!.id)}` : '');
}

export default function App() {
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<CampusMap | null>(null);
  const [data, setData] = useState<AppData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [sched, setSchedState] = useState<Schedule>(loadSchedule);
  const setSched = useCallback((s: Schedule) => { setSchedState(s); saveSchedule(s); }, []);
  const [shared, setShared] = useState<ClassItem[] | null>(sharedFromHash);
  // returning students with a schedule land on Today; everyone else starts on Explore
  const [tab, setTab] = useState<Tab>(() => (shared || loadSchedule().classes.length ? 'today' : 'explore'));
  const [foodSeg, setFoodSeg] = useState<'campus' | 'off'>('campus');
  const [stack, setStack] = useState<Selection[]>([]);
  const [sheetOpen, setSheetOpen] = useState(true);
  const [is3D, setIs3D] = useState(true);
  const [uiHidden, setUiHidden] = useState(false);
  const [orbiting, setOrbiting] = useState(false);
  const [focus, setFocus] = useState<Set<Category>>(new Set());
  const [layers, setLayers] = useState<LayerState>({
    dining: true, stops: false, routes: false, facilities: false, food: false, trees: true, labels: true, art: false, parking: true, live: true,
  });
  const [aroundGroup, setAroundGroup] = useState<NearbyGroup | null>(null);
  const [dir, setDir] = useState<DirState>({ from: null, to: null, mode: 'walk' });
  const sel = stack[stack.length - 1] ?? null;
  const scrollRef = useRef<HTMLDivElement>(null);
  // a new selection or tab opens at the top of the panel, not wherever the previous list was scrolled to
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }); }, [sel?.kind, sel?.id, tab]);

  // ---------- boot
  useEffect(() => {
    loadAll().then(setData).catch((e) => setErr(String(e)));
    const cm = new CampusMap(mapEl.current!);
    mapRef.current = cm;
    cm.onReady = () => setMapReady(true);
    cm.onRendered = () => setRendered(true);
    cm.onOrbitStop = () => setOrbiting(false);
    cm.addData(DATA_BASE).catch((e) => setErr(String(e)));
    (window as unknown as { campusMap: CampusMap }).campusMap = cm; // handy for debugging in the console
    return () => cm.map.remove();
  }, []);

  const select = useCallback((s: Selection | null) => {
    if (!s) return;
    setStack((st) => [...st.filter((x) => !(x.kind === s.kind && x.id === s.id)), s].slice(-12));
    setSheetOpen(true);
  }, []);
  const back = useCallback(() => setStack((st) => st.slice(0, -1)), []);

  // ---------- data -> map sources
  useEffect(() => {
    const cm = mapRef.current;
    if (!data || !mapReady || !cm) return;
    cm.setLabels(Object.values(data.buildings).filter((b) => b.name && !b.is_part && b.category !== 'context').map((b) => ({ n: b.name, ll: b.center, a: b.area_m2 })));
    cm.setHousingPoints(data.housing.properties.filter((h) => h.lonlat).map((h) => ({ id: h.id, n: h.name, ll: h.lonlat! })));
    cm.setArt(data.art.map((a) => ({ id: a.id, n: a.name, ll: a.lonlat })));
    if (data.transit) cm.setPointSource('stops', data.transit.d.stops.map((s) => ({ id: s.id, n: s.n, ll: [s.lon, s.lat] })));
    cm.setPointSource('facilities', data.facilities.map((f) => ({ id: f.id, n: f.name, ll: f.lonlat })));
    if (data.transit) cm.setRouteColors(Object.fromEntries(data.transit.d.routes.map((r) => [r.id, r.color])));
    cm.onSelect = (s) => {
      if (!s) return;
      if (s.kind === 'point') { setStack([]); return; } // tapping empty ground closes details
      select(s);
    };
    const h = selFromHash();
    if (h) select(h);
  }, [data, mapReady, select]);

  // ---------- off-campus places: the Food and Around tabs show only what their list shows
  const offFood = tab === 'food' && foodSeg === 'off';
  const showFood = offFood || tab === 'around';
  useEffect(() => {
    const cm = mapRef.current;
    if (!data || !mapReady || !cm) return;
    const keep = offFood ? (g: NearbyGroup) => g === 'food'
      : tab === 'around' ? (g: NearbyGroup) => (aroundGroup ? g === aroundGroup : g !== 'food')
      : () => true;
    const pts = data.food.filter((f) => keep(f.group) || (sel?.kind === 'food' && sel.id === f.id));
    cm.setPointSource('food', pts.map((f) => ({ id: f.id, n: f.name, ll: f.lonlat, g: f.group })));
  }, [data, mapReady, tab, offFood, aroundGroup, sel]);

  // ---------- dining pins
  const groups: DiningGroup[] = useMemo(() => {
    if (!data) return [];
    return Object.entries(data.dining.by_building).map(([bid, ids]) => {
      const b = data.buildings[bid];
      const outlets = ids.map((id) => data.dining.outlets.find((o) => o.id === id)!).filter(Boolean);
      return { building: bid, lonlat: b.center, title: b.name, count: outlets.length, outlets: outlets.map((o) => ({ id: o.id, name: o.name, initials: initials(o.name), category: o.category })) };
    });
  }, [data]);
  useEffect(() => {
    const cm = mapRef.current;
    if (!cm || !mapReady) return;
    cm.setDiningGroups(groups, (g) => {
      setUiHidden(false);
      if (g.count === 1) select({ kind: 'outlet', id: g.outlets[0].id });
      else select({ kind: 'building', id: g.building });
    }, layers.dining);
  }, [groups, mapReady, layers.dining, select]);

  // ---------- layer toggles
  useEffect(() => {
    const cm = mapRef.current;
    if (!cm || !mapReady) return;
    const busy = tab === 'bus' || sel?.kind === 'stop' || sel?.kind === 'route';
    cm.setLayerGroupVisible('stops', layers.stops || busy);
    cm.setLayerGroupVisible('routes', layers.routes || sel?.kind === 'route');
    cm.setLayerGroupVisible('facilities', layers.facilities);
    cm.setLayerGroupVisible('food', layers.food || sel?.kind === 'food' || showFood);
    cm.setLayerGroupVisible('trees', layers.trees && is3D);
    cm.setLayerGroupVisible('labels', layers.labels);
    cm.setLayerGroupVisible('art', layers.art || sel?.kind === 'art');
    cm.setLayerGroupVisible('parking', layers.parking || tab === 'parking' || sel?.kind === 'parking');
  }, [layers, mapReady, tab, sel, is3D, showFood]);

  // live campus: wait until the campus itself has rendered so it never slows the first paint
  useEffect(() => {
    if (!rendered) return;
    mapRef.current?.setLiveCampus(is3D, layers.live, DATA_BASE).catch((e) => console.warn('3D models unavailable', e));
  }, [layers.live, rendered, is3D]);

  useEffect(() => { if (mapReady) mapRef.current?.setCategoryFocus(focus); }, [focus, mapReady]);

  // ---------- selection -> map
  useEffect(() => {
    const cm = mapRef.current;
    if (!cm || !mapReady || !data) return;
    history.replaceState(null, '', hashFor(sel));
    cm.selectHousingArea(null);
    cm.selectParking(null);
    cm.setPin(null);
    if (data.transit) cm.highlightStops([], null);
    if (data.transit && sel?.kind !== 'route') cm.setRouteColors(Object.fromEntries(data.transit.d.routes.map((r) => [r.id, r.color])), null);
    if (!sel) { cm.selectBuilding(null); return; }
    if (sel.kind === 'building') {
      const b = data.buildings[sel.id];
      cm.selectBuilding(sel.id);
      if (b) cm.flyToBounds(b.bbox, 18);
    } else if (sel.kind === 'outlet') {
      const o = data.dining.outlets.find((x) => x.id === sel.id);
      cm.selectBuilding(o?.building ?? null);
      const b = o?.building ? data.buildings[o.building] : null;
      if (b) cm.flyToBounds(b.bbox, 18); else if (o?.lonlat) cm.flyTo(o.lonlat);
    } else if (sel.kind === 'housing') {
      const h = data.housing.properties.find((x) => x.id === sel.id);
      cm.selectBuilding(null, Object.values(data.buildings).filter((b) => b.housing_id === sel.id).map((b) => b.id));
      cm.selectHousingArea(sel.id);
      if (h?.bbox) cm.flyToBounds(h.bbox, 17.5); else if (h?.lonlat) { cm.flyTo(h.lonlat, 16.5); cm.setPin(h.lonlat); }
    } else if (sel.kind === 'stop' && data.transit) {
      const i = data.transit.stopIndex(sel.id);
      const s = data.transit.stop(i);
      cm.selectBuilding(null);
      cm.highlightStops([], sel.id);
      if (s) cm.flyTo([s.lon, s.lat], 17.5);
    } else if (sel.kind === 'route' && data.transit) {
      cm.selectBuilding(null);
      cm.setRouteColors(Object.fromEntries(data.transit.d.routes.map((r) => [r.id, r.color])), sel.id);
      const ids = data.transit.routeStops(sel.id).map((i) => data.transit!.stop(i));
      cm.highlightStops(ids.map((s) => s.id), null);
      if (ids.length) {
        const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const s of ids) { b[0] = Math.min(b[0], s.lon); b[1] = Math.min(b[1], s.lat); b[2] = Math.max(b[2], s.lon); b[3] = Math.max(b[3], s.lat); }
        cm.flyToBounds(b, 15.5);
      }
    } else if (sel.kind === 'parking') {
      const l = data.parking.lots.find((x) => x.id === sel.id);
      cm.selectBuilding(null);
      cm.selectParking(sel.id);
      if (l) cm.flyToBounds(l.bbox, 17.6);
    } else if (sel.kind === 'art') {
      const a = data.art.find((x) => x.id === sel.id);
      cm.selectBuilding(null);
      if (a) { cm.setPin(a.lonlat); cm.flyTo(a.lonlat, 18); }
    } else if (sel.kind === 'facility' || sel.kind === 'food') {
      const p = sel.kind === 'facility' ? data.facilities.find((f) => f.id === sel.id)?.lonlat : data.food.find((f) => f.id === sel.id)?.lonlat;
      cm.selectBuilding(null);
      if (p) { cm.setPin(p); cm.flyTo(p, 17.5); }
    }
  }, [sel, mapReady, data]);

  // a selection made while the menus are hidden brings them back
  useEffect(() => { if (sel) setUiHidden(false); }, [sel]);
  useEffect(() => { mapRef.current?.setUiHidden(uiHidden); if (!uiHidden) { mapRef.current?.stopOrbit(); setOrbiting(false); } }, [uiHidden]);

  // the Today tab can ask for a drawing before the map style has loaded; keep it and draw once the map is ready
  const lastPlan = useRef<PlanDrawing | null>(null);
  const draw = useCallback((p: PlanDrawing | null) => { lastPlan.current = p; mapRef.current?.drawPlan(p); }, []);
  useEffect(() => { if (mapReady && lastPlan.current) mapRef.current?.drawPlan(lastPlan.current); }, [mapReady]);
  useEffect(() => { if (tab !== 'directions' && tab !== 'today') draw(null); }, [tab, draw]);

  const startDirections = useCallback((e: Endpoint, as: 'from' | 'to') => {
    setDir((d) => ({ ...d, [as]: e, mode: d.mode, when: undefined })); // "Directions here" plans for now, not a day picked on Today
    setStack([]);
    setTab('directions');
    setSheetOpen(true);
  }, []);
  const routeBetween = useCallback((from: Endpoint, to: Endpoint, mode: 'walk' | 'bus', when?: DirState['when']) => {
    setDir({ from, to, mode, when });
    setStack([]);
    setTab('directions');
    setSheetOpen(true);
  }, []);
  const openTab = useCallback((t: Tab) => { setStack([]); setTab(t); setSheetOpen(true); }, []);

  const toggle3D = () => { const v = !is3D; setIs3D(v); mapRef.current?.set3D(v); };
  const toggleOrbit = () => {
    const cm = mapRef.current;
    if (!cm) return;
    if (orbiting) { cm.stopOrbit(); setOrbiting(false); } else { cm.startOrbit(); setOrbiting(true); }
  };

  let body: React.ReactNode = null;
  if (!data) body = <div className="panel-body"><p className="muted">{err ? `Could not load campus data: ${err}` : 'Loading campus…'}</p></div>;
  else if (sel) {
    const props = { d: data, sel, onSelect: select, onBack: back, onDirections: startDirections };
    body = sel.kind === 'building' ? <BuildingPanel {...props} />
      : sel.kind === 'outlet' ? <OutletPanel {...props} />
      : sel.kind === 'housing' ? <HousingPanel {...props} />
      : sel.kind === 'stop' ? <StopPanel key={sel.id} {...props} />
      : sel.kind === 'route' && data.transit ? <RoutePanel key={sel.id} d={data} sel={sel} onSelect={select} onBack={back} />
      : sel.kind === 'parking' ? <ParkingPanel {...props} />
      : sel.kind === 'art' ? <ArtPanel {...props} />
      : <SimplePlacePanel {...props} />;
  } else {
    const up = () => openTab(PARENT[tab] ?? 'explore');
    body = tab === 'today' ? <TodayTab d={data} sched={sched} setSched={setSched} shared={shared} clearShared={() => { setShared(null); history.replaceState(null, '', location.pathname + location.search); }} onSelect={select} onDirections={routeBetween} draw={draw} />
      : tab === 'explore' ? <ExploreTab d={data} layers={layers} setLayers={setLayers} focus={focus} setFocus={setFocus} onSelect={select} onTab={(t) => openTab(t as Tab)} hasSchedule={sched.classes.length > 0} />
      : tab === 'food' ? <FoodTab d={data} seg={foodSeg} setSeg={setFoodSeg} onSelect={select} />
      : tab === 'around' ? <AroundTab d={data} group={aroundGroup} setGroup={setAroundGroup} onSelect={select} onOpen={(v) => openTab(v)} />
      : tab === 'housing' ? <HousingTab d={data} onSelect={select} onBack={up} />
      : tab === 'parking' ? <ParkingTab d={data} onSelect={select} onBack={up} />
      : tab === 'bus' ? <BusTab d={data} onSelect={select} />
      : tab === 'directions' ? <DirectionsTab d={data} st={dir} setSt={setDir} draw={draw} />
      : <AboutTab d={data} onBack={up} />;
  }
  const activeTab = PARENT[tab] ?? tab;

  return (
    <div className={`app ${uiHidden ? 'ui-hidden' : ''}`}>
      <div ref={mapEl} className="map" role="application" aria-label="3D map of the Texas Tech campus" />
      <header className="topbar">
        <div className="brand-row">
          <div className="brand" onClick={() => { setStack([]); setTab('explore'); mapRef.current?.resetView(); }} role="button" tabIndex={0} aria-label="Reset view">
            <span className="logo" aria-hidden>RR</span><span><b>Red Raider 3D</b><small>Unofficial Texas Tech campus guide</small></span>
          </div>
          <button className={`about-btn ${tab === 'about' && !sel ? 'on' : ''}`} onClick={() => openTab('about')} aria-label="About this map" title="About this map"><Icon name="info" /></button>
        </div>
        {data && <SearchBox index={data.index} onPick={(p) => { setTab(tab === 'directions' ? 'explore' : tab); select(placeToSelection(p)); }} />}
      </header>
      <aside className={`panel ${sheetOpen ? 'open' : 'collapsed'}`} aria-label="Information panel">
        <button className="sheet-handle" onClick={() => setSheetOpen((o) => !o)} aria-label={sheetOpen ? 'Collapse panel' : 'Expand panel'}><span /></button>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={!sel && activeTab === t.id} className={!sel && activeTab === t.id ? 'on' : ''}
              onClick={() => { if (t.id === 'around' && tab === 'around') setAroundGroup(null); openTab(t.id); }}>
              <Icon name={t.icon} />{t.label}
              {t.id === 'today' && sched.classes.length === 0 && <span className="tab-dot" aria-hidden />}
            </button>
          ))}
        </nav>
        <div className="panel-scroll" ref={scrollRef}>{body}</div>
      </aside>
      <div className="map-buttons">
        <button onClick={() => setUiHidden(true)} title="Hide the menus and just explore the map" aria-label="Hide menus">⤢</button>
        <button onClick={toggle3D} aria-pressed={is3D} title="Switch between 3D and 2D">{is3D ? '2D' : '3D'}</button>
        <button onClick={() => mapRef.current?.resetView()} title="Back to the whole campus" aria-label="Reset view">⌂</button>
      </div>
      {uiHidden && (
        <div className="free-roam">
          <button className="pill" onClick={() => setUiHidden(false)}>☰ Show menus</button>
          <button className={`pill ${orbiting ? 'on' : ''}`} onClick={toggleOrbit} aria-pressed={orbiting}>{orbiting ? '■ Stop spin' : '↻ Slow spin'}</button>
          <button className="pill" onClick={() => setLayers({ ...layers, live: !layers.live })} aria-pressed={layers.live}>{layers.live ? 'Hide cars & people' : 'Show cars & people'}</button>
        </div>
      )}
      {!rendered && !err && <div className="loading" role="status">Building the 3D campus…</div>}
      {err && <div className="toast">{err}</div>}
    </div>
  );
}
