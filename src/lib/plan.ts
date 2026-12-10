import type { AppData } from './data';
import type { LngLat } from './types';
import type { Journey, RideLeg } from './transit';
import { sliceShape } from './transit';
import type { WalkResult } from './walk';
import { haversine } from './walk';
import type { PlanDrawing } from '../map/CampusMap';

export const MAX_ACCESS_M = 1200; // longest walk to/from a stop we consider (~15 min)
/** Places further than this from the mapped walking network (much of Lubbock outside campus) use straight-line
 * distance to stops, padded for street detours, instead of the network. */
const OFF_NETWORK_M = 150;
const DETOUR = 1.3;
const NEAR_FALLBACK_M = 600;

export interface TransitOption {
  journey: Journey;
  accessWalk: WalkResult | null;
  egressWalk: WalkResult | null;
  drawing: PlanDrawing;
}

export interface TransitPlan {
  options: TransitOption[];
  walkOnly: WalkResult | null;
  note?: string;
}

let stopNodes: Int32Array | null = null;

function ensureStopNodes(d: AppData) {
  if (stopNodes || !d.transit) return stopNodes;
  const st = d.transit.d.stops;
  stopNodes = new Int32Array(st.length).fill(-1);
  st.forEach((s, i) => {
    const n = d.walk.nearest([s.lon, s.lat], 3);
    if (n && n.dist < 120) stopNodes![i] = n.node;
  });
  return stopNodes;
}

/** Walking seconds from a point to every stop within reach (network distance). */
function reach(d: AppData, p: LngLat) {
  const sn = ensureStopNodes(d)!;
  const a = d.walk.nearest(p);
  const out = new Map<number, number>();
  if (!a || a.dist > OFF_NETWORK_M) {
    d.transit!.d.stops.forEach((s, i) => {
      const m = haversine(p, [s.lon, s.lat]) * DETOUR;
      if (m <= MAX_ACCESS_M) out.set(i, Math.round(m / d.walk.speed));
    });
    return { out, sssp: null, node: -1, snap: 0 };
  }
  const sssp = d.walk.sssp(a.node, MAX_ACCESS_M * 10 * 1.4);
  for (let i = 0; i < sn.length; i++) {
    const n = sn[i];
    if (n < 0) continue;
    const c = sssp.dist[n];
    if (!isFinite(c)) continue;
    const metres = c / 10 + a.dist;
    if (metres <= MAX_ACCESS_M * 1.15) out.set(i, Math.round(metres / d.walk.speed));
  }
  // stops the network can't reach (stop or place on a disconnected scrap of path): close ones by straight line
  d.transit!.d.stops.forEach((s, i) => {
    if (out.has(i)) return;
    const m = haversine(p, [s.lon, s.lat]);
    if (m <= NEAR_FALLBACK_M) out.set(i, Math.round((m * DETOUR) / d.walk.speed));
  });
  return { out, sssp, node: a.node, snap: a.dist };
}

export function planTransit(d: AppData, from: LngLat, to: LngLat, ymd: string, departSecs: number): TransitPlan {
  const walkOnly = d.walk.route(from, to);
  if (!d.transit) return { options: [], walkOnly, note: 'Bus schedules are not available in this build.' };
  const A = reach(d, from), B = reach(d, to);
  if (!A.out.size || !B.out.size) {
    return { options: [], walkOnly, note: `No Citibus stop within about ${Math.round(MAX_ACCESS_M / 100) / 10} km walking of the ${!A.out.size ? 'start' : 'destination'}.` };
  }
  const options: TransitOption[] = [];
  const seen = new Set<string>();
  let t = departSecs;
  for (let attempt = 0; attempt < 6 && options.length < 3; attempt++) {
    const js = d.transit.plan({ ymd, departSecs: t, access: A.out, egress: B.out, maxRounds: 3 });
    if (!js.length) break;
    // prefer the fastest-arriving; also keep a fewer-transfer alternative if it exists
    js.sort((a, b) => a.arrive - b.arrive || a.transfers - b.transfers);
    let firstRide = Infinity;
    for (const j of js) {
      const rides = j.legs.filter((l): l is RideLeg => l.type === 'ride');
      firstRide = Math.min(firstRide, rides[0].dep);
      const key = rides.map((r) => `${r.trip.id}:${r.fromStop}:${r.toStop}`).join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      options.push(buildOption(d, j, from, to, A, B));
      if (options.length >= 3) break;
    }
    t = firstRide + 60;
  }
  options.sort((a, b) => a.journey.arrive - b.journey.arrive);
  return { options, walkOnly };
}

function buildOption(d: AppData, j: Journey, from: LngLat, to: LngLat, A: ReturnType<typeof reach>, B: ReturnType<typeof reach>): TransitOption {
  const tr = d.transit!;
  const sn = ensureStopNodes(d)!;
  const drawing: PlanDrawing = { walk: [], rides: [], points: [{ lonlat: from, kind: 'origin' }, { lonlat: to, kind: 'destination' }] };
  const rides = j.legs.filter((l): l is RideLeg => l.type === 'ride');
  const first = rides[0], last = rides[rides.length - 1];
  const sll = (i: number): LngLat => [tr.stop(i).lon, tr.stop(i).lat];
  let accessWalk: WalkResult | null = null, egressWalk: WalkResult | null = null;
  if (A.sssp && sn[first.fromStop] >= 0 && isFinite(A.sssp.dist[sn[first.fromStop]])) {
    const p = d.walk.pathTo(A.sssp.prev, A.node, sn[first.fromStop]);
    const dist = p.distance + A.snap;
    accessWalk = { distance: dist, seconds: dist / d.walk.speed, coords: [from, ...p.coords, sll(first.fromStop)], kinds: p.kinds };
    drawing.walk.push(accessWalk.coords);
  } else {
    const dist = haversine(from, sll(first.fromStop)) * DETOUR;
    accessWalk = { distance: dist, seconds: dist / d.walk.speed, coords: [from, sll(first.fromStop)], kinds: {} };
    drawing.walk.push(accessWalk.coords);
  }
  if (B.sssp && sn[last.toStop] >= 0 && isFinite(B.sssp.dist[sn[last.toStop]])) {
    const p = d.walk.pathTo(B.sssp.prev, B.node, sn[last.toStop]);
    const dist = p.distance + B.snap;
    const coords = [to, ...p.coords, sll(last.toStop)].reverse() as LngLat[];
    egressWalk = { distance: dist, seconds: dist / d.walk.speed, coords, kinds: p.kinds };
    drawing.walk.push(coords);
  } else {
    const dist = haversine(to, sll(last.toStop)) * DETOUR;
    egressWalk = { distance: dist, seconds: dist / d.walk.speed, coords: [sll(last.toStop), to], kinds: {} };
    drawing.walk.push(egressWalk.coords);
  }
  rides.forEach((r, k) => {
    const pat = tr.pattern(r.pattern);
    const shape = d.shapes.get(pat.sh) ?? [];
    drawing.rides.push({ coords: sliceShape(shape, sll(r.fromStop), sll(r.toStop)), color: r.route.color });
    drawing.points.push({ lonlat: sll(r.fromStop), kind: k === 0 ? 'board' : 'transfer', label: `Board ${r.route.short}` });
    drawing.points.push({ lonlat: sll(r.toStop), kind: 'alight', label: k === rides.length - 1 ? `Get off` : undefined });
    if (k > 0 && rides[k - 1].toStop !== r.fromStop) {
      const w = d.walk.route(sll(rides[k - 1].toStop), sll(r.fromStop));
      if (w) drawing.walk.push(w.coords);
    }
  });
  return { journey: j, accessWalk, egressWalk, drawing };
}

/** Latest scheduled bus trip that still arrives `margin` seconds before `arriveBy`. Searches a few departure windows. */
export function busLeaveBy(d: AppData, from: LngLat, to: LngLat, ymd: string, arriveBy: number, margin = 180): { best: TransitOption | null; note?: string } {
  let best: TransitOption | null = null;
  for (const back of [150, 120, 90, 65, 45, 30]) { // long trips with transfers can take well over an hour
    const p = planTransit(d, from, to, ymd, arriveBy - back * 60);
    if (p.note) return { best: null, note: p.note };
    for (const o of p.options) {
      if (o.journey.arrive <= arriveBy - margin && (!best || o.journey.depart > best.journey.depart)) best = o;
    }
  }
  return { best, note: best ? undefined : 'No scheduled Citibus trip gets there in time.' };
}

export function walkDrawing(w: WalkResult, from: LngLat, to: LngLat): PlanDrawing {
  return { walk: [w.coords], rides: [], points: [{ lonlat: from, kind: 'origin' }, { lonlat: to, kind: 'destination' }] };
}
