import type { LngLat, Pattern, Route, Service, Stop, TransitData, Trip } from './types';
import { haversine } from './walk';
import { prettyDate, weekdayOf } from './time';

export function serviceActive(s: Service, ymd: string): boolean {
  if (s.add.includes(ymd)) return true;
  if (s.remove.includes(ymd)) return false;
  return ymd >= s.start && ymd <= s.end && s.days[weekdayOf(ymd)] === 1;
}

export type RouteDayStatus =
  | { running: true }
  | { running: false; reason: string; kind: 'holiday' | 'weekday' | 'ended' | 'not-started' | 'unpublished' };

export interface DayStatus {
  ymd: string;
  activeServices: Set<number>;
  routes: Map<string, RouteDayStatus>;
  feedEnd: string;
  beyondFeed: boolean;
  anyService: boolean;
}

const DAY_NAMES = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];

export class Transit {
  readonly routeById = new Map<string, Route>();
  readonly stopPatterns: { p: number; i: number }[][];
  readonly tripsByPattern: Trip[][];
  readonly routeServices = new Map<string, Set<number>>();
  readonly footpaths: { to: number; secs: number }[][];
  readonly feedEnd: string;
  readonly feedStart: string;

  constructor(readonly d: TransitData, walkSpeed = 1.3) {
    for (const r of d.routes) {
      // some routes (205, 211, 214, 025) have no name of their own in the feed, only the number again
      if (!r.long.trim() || r.long.trim() === r.short.trim()) r.long = `Route ${r.short}`;
      this.routeById.set(r.id, r);
    }
    // Headsigns: some Citibus trips have none, and the campus loops all say "Loop Route". Show the last stop instead
    // of a blank (the UI used to fall back to the route name, giving "toward 205"), and "loop" for loops.
    for (const p of d.patterns) {
      if (/^loop route$/i.test(p.h.trim())) p.h = 'loop';
      else if (!p.h.trim() && p.s.length) p.h = d.stops[p.s[p.s.length - 1]].n;
    }
    this.stopPatterns = d.stops.map(() => []);
    d.patterns.forEach((p, pi) => p.s.forEach((s, i) => this.stopPatterns[s].push({ p: pi, i })));
    this.tripsByPattern = d.patterns.map(() => []);
    for (const t of d.trips) {
      this.tripsByPattern[t.p].push(t);
      const r = d.patterns[t.p].r;
      if (!this.routeServices.has(r)) this.routeServices.set(r, new Set());
      this.routeServices.get(r)!.add(t.sv);
    }
    for (const list of this.tripsByPattern) list.sort((a, b) => a.dep[0] - b.dep[0]);
    // stop-to-stop walking transfers (straight line x 1.3 detour factor), plus GTFS transfers.txt pairs
    this.footpaths = d.stops.map(() => []);
    const st = d.stops;
    for (let a = 0; a < st.length; a++) {
      for (let b = a + 1; b < st.length; b++) {
        if (Math.abs(st[a].lat - st[b].lat) > 0.004 || Math.abs(st[a].lon - st[b].lon) > 0.005) continue;
        const m = haversine([st[a].lon, st[a].lat], [st[b].lon, st[b].lat]) * 1.3;
        if (m <= 400) {
          const secs = Math.round(m / walkSpeed) + 30;
          this.footpaths[a].push({ to: b, secs });
          this.footpaths[b].push({ to: a, secs });
        }
      }
    }
    this.feedStart = d.services.reduce((m, s) => (s.start < m ? s.start : m), '99999999');
    this.feedEnd = d.services.reduce((m, s) => (s.end > m ? s.end : m), '00000000');
  }

  stop(i: number): Stop { return this.d.stops[i]; }
  stopIndex(id: string): number { return this.d.stops.findIndex((s) => s.id === id); }
  pattern(i: number): Pattern { return this.d.patterns[i]; }

  dayStatus(ymd: string): DayStatus {
    const active = new Set<number>();
    this.d.services.forEach((s, i) => { if (serviceActive(s, ymd)) active.add(i); });
    const routes = new Map<string, RouteDayStatus>();
    for (const r of this.d.routes) {
      const svcs = [...(this.routeServices.get(r.id) ?? [])];
      if (svcs.some((i) => active.has(i))) { routes.set(r.id, { running: true }); continue; }
      const ss = svcs.map((i) => this.d.services[i]);
      const removed = ss.find((s) => s.remove.includes(ymd));
      const maxEnd = ss.reduce((m, s) => (s.end > m ? s.end : m), '0');
      const minStart = ss.reduce((m, s) => (s.start < m ? s.start : m), '99999999');
      if (removed) {
        routes.set(r.id, { running: false, kind: 'holiday', reason: removed.holidays[ymd] ? `No service: ${removed.holidays[ymd]}` : 'No service on this date (service exception)' });
      } else if (ymd > maxEnd) {
        routes.set(r.id, {
          running: false, kind: ymd > this.feedEnd ? 'unpublished' : 'ended',
          reason: `The current schedule for this route ends ${prettyDate(maxEnd)}. A later schedule has not been published in the feed yet.`,
        });
      } else if (ymd < minStart) {
        routes.set(r.id, { running: false, kind: 'not-started', reason: `Service starts ${prettyDate(minStart)}` });
      } else {
        routes.set(r.id, { running: false, kind: 'weekday', reason: `No service on ${DAY_NAMES[weekdayOf(ymd)]}` });
      }
    }
    return { ymd, activeServices: active, routes, feedEnd: this.feedEnd, beyondFeed: ymd > this.feedEnd, anyService: active.size > 0 };
  }

  /** Scheduled departures from a stop on a date at/after a time. */
  departures(stopIdx: number, ymd: string, fromSecs: number, limit = 40) {
    const { activeServices } = this.dayStatus(ymd);
    const out: { route: Route; headsign: string; secs: number; trip: Trip; last: boolean }[] = [];
    for (const { p, i } of this.stopPatterns[stopIdx]) {
      const pat = this.d.patterns[p];
      const last = i === pat.s.length - 1;
      if (pat.np?.includes(i)) continue;
      for (const t of this.tripsByPattern[p]) {
        if (!activeServices.has(t.sv)) continue;
        const s = t.dep[i];
        if (s >= fromSecs) out.push({ route: this.routeById.get(pat.r)!, headsign: pat.h, secs: s, trip: t, last });
      }
    }
    out.sort((a, b) => a.secs - b.secs);
    return out.slice(0, limit);
  }

  routesAtStop(stopIdx: number): Route[] {
    const ids = new Set(this.stopPatterns[stopIdx].map(({ p }) => this.d.patterns[p].r));
    return this.d.routes.filter((r) => ids.has(r.id));
  }

  /** Stops served by a route (all patterns), for highlighting. */
  routeStops(routeId: string): number[] {
    const set = new Set<number>();
    this.d.patterns.forEach((p) => { if (p.r === routeId) p.s.forEach((s) => set.add(s)); });
    return [...set];
  }

  // ------------------------------------------------------------------ RAPTOR journey planner
  plan(opts: {
    ymd: string; departSecs: number;
    access: Map<number, number>; // stop -> walk seconds from origin
    egress: Map<number, number>; // stop -> walk seconds to destination
    maxRounds?: number; minTransferSecs?: number;
  }): Journey[] {
    const { ymd, departSecs, access, egress } = opts;
    const K = opts.maxRounds ?? 3;
    const minTr = opts.minTransferSecs ?? 60;
    const { activeServices } = this.dayStatus(ymd);
    const nS = this.d.stops.length;
    const INF = Number.POSITIVE_INFINITY;
    const best = new Float64Array(nS).fill(INF);
    const tau: Float64Array[] = [];
    type Ptr = { type: 'access'; walk: number } | { type: 'ride'; trip: Trip; pat: number; from: number; to: number } | { type: 'walk'; fromStop: number; secs: number };
    const ptr: (Ptr | undefined)[][] = [];
    tau[0] = new Float64Array(nS).fill(INF);
    ptr[0] = new Array(nS);
    let marked = new Set<number>();
    for (const [s, w] of access) {
      const t = departSecs + w;
      if (t < tau[0][s]) { tau[0][s] = t; best[s] = t; ptr[0][s] = { type: 'access', walk: w }; marked.add(s); }
    }
    const results: Journey[] = [];
    let bestTarget = INF;
    for (let k = 1; k <= K; k++) {
      tau[k] = Float64Array.from(tau[k - 1]);
      ptr[k] = new Array(nS);
      // patterns to scan: earliest marked stop position per pattern
      const Q = new Map<number, number>();
      for (const s of marked) for (const { p, i } of this.stopPatterns[s]) {
        const cur = Q.get(p);
        if (cur === undefined || i < cur) Q.set(p, i);
      }
      const newMarked = new Set<number>();
      for (const [p, i0] of Q) {
        const pat = this.d.patterns[p];
        const trips = this.tripsByPattern[p];
        let trip: Trip | null = null;
        let boardPos = -1;
        for (let i = i0; i < pat.s.length; i++) {
          const s = pat.s[i];
          if (trip) {
            const arr = (trip.arr ?? trip.dep)[i];
            if (!pat.nd?.includes(i) && arr < Math.min(best[s], bestTarget)) {
              tau[k][s] = arr; best[s] = arr;
              ptr[k][s] = { type: 'ride', trip, pat: p, from: boardPos, to: i };
              newMarked.add(s);
            }
          }
          // can we catch an earlier trip here?
          const ready = tau[k - 1][s] + (k > 1 && ptr[k - 1][s]?.type === 'ride' ? minTr : 0);
          if (ready < INF && !pat.np?.includes(i) && i < pat.s.length - 1 && (!trip || ready <= trip.dep[i])) {
            let cand: Trip | null = null;
            for (const t of trips) {
              if (!activeServices.has(t.sv)) continue;
              if (t.dep[i] >= ready && (!cand || t.dep[i] < cand.dep[i])) cand = t;
            }
            if (cand && (!trip || cand.dep[i] < trip.dep[i])) { trip = cand; boardPos = i; }
          }
        }
      }
      // footpath transfers
      for (const s of [...newMarked]) {
        const base = tau[k][s];
        for (const f of this.footpaths[s]) {
          const t = base + f.secs;
          if (t < tau[k][f.to] && t < best[f.to]) {
            tau[k][f.to] = t; best[f.to] = t;
            ptr[k][f.to] = { type: 'walk', fromStop: s, secs: f.secs };
            newMarked.add(f.to);
          }
        }
      }
      // destination check
      let roundBest = INF, roundStop = -1;
      for (const [s, w] of egress) {
        if (ptr[k][s] && tau[k][s] + w < roundBest) { roundBest = tau[k][s] + w; roundStop = s; }
      }
      if (roundStop >= 0 && roundBest < bestTarget) {
        bestTarget = roundBest;
        // reconstruct
        const legs: TransitLeg[] = [];
        let s = roundStop, kk = k;
        let guard = 0;
        while (kk >= 0 && guard++ < 50) {
          const pp = ptr[kk][s];
          if (!pp) { kk--; continue; }
          if (pp.type === 'access') { legs.unshift({ type: 'walk', fromStop: -1, toStop: s, secs: pp.walk }); break; }
          if (pp.type === 'walk') { legs.unshift({ type: 'walk', fromStop: pp.fromStop, toStop: s, secs: pp.secs }); s = pp.fromStop; continue; }
          const pat = this.d.patterns[pp.pat];
          legs.unshift({
            type: 'ride', route: this.routeById.get(pat.r)!, headsign: pat.h, trip: pp.trip, pattern: pp.pat,
            fromStop: pat.s[pp.from], toStop: pat.s[pp.to], fromPos: pp.from, toPos: pp.to,
            dep: pp.trip.dep[pp.from], arr: (pp.trip.arr ?? pp.trip.dep)[pp.to],
          });
          s = pat.s[pp.from];
          kk--;
        }
        const egressSecs = egress.get(roundStop)!;
        legs.push({ type: 'walk', fromStop: roundStop, toStop: -1, secs: egressSecs });
        const rides = legs.filter((l): l is RideLeg => l.type === 'ride');
        if (rides.length) {
          const firstWalk = legs[0].type === 'walk' ? legs[0].secs : 0;
          results.push({ legs, depart: rides[0].dep - firstWalk, arrive: roundBest, transfers: rides.length - 1 });
        }
      }
      marked = newMarked;
      if (!marked.size) break;
    }
    return results;
  }
}

export interface WalkLeg { type: 'walk'; fromStop: number; toStop: number; secs: number }
export interface RideLeg {
  type: 'ride'; route: Route; headsign: string; trip: Trip; pattern: number;
  fromStop: number; toStop: number; fromPos: number; toPos: number; dep: number; arr: number;
}
export type TransitLeg = WalkLeg | RideLeg;
export interface Journey { legs: TransitLeg[]; depart: number; arrive: number; transfers: number }

/** Slice a route shape between two stops (nearest-vertex projection). */
export function sliceShape(shape: LngLat[], a: LngLat, b: LngLat): LngLat[] {
  if (!shape.length) return [a, b];
  const near = (p: LngLat, from = 0) => {
    let bi = from, bd = Infinity;
    for (let i = from; i < shape.length; i++) {
      const d = (shape[i][0] - p[0]) ** 2 + (shape[i][1] - p[1]) ** 2;
      if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  };
  const i = near(a);
  const j = near(b, i);
  if (j <= i) return [a, b];
  return [a, ...shape.slice(i, j + 1), b];
}
