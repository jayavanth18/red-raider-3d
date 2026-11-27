import type { LngLat, WalkGraph } from './types';

/** Binary min-heap keyed by number. */
class Heap {
  private k: number[] = [];
  private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop(): [number, number] {
    const k = this.k, v = this.v;
    const rk = k[0], rv = v[0];
    const lk = k.pop()!, lv = v.pop()!;
    if (k.length) {
      let i = 0;
      const n = k.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return [rk, rv];
  }
}

const R = 6371008.8;
export function haversine(a: LngLat, b: LngLat): number {
  const toR = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toR, dLon = (b[0] - a[0]) * toR;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toR) * Math.cos(b[1] * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export interface WalkResult {
  distance: number; // metres actually walked along the network (+ straight connectors)
  seconds: number;
  coords: LngLat[];
  kinds: Record<string, number>; // metres per way kind
}

export class WalkRouter {
  readonly n: number;
  private adjStart: Int32Array;
  private adjEdge: Int32Array;
  private grid = new Map<string, number[]>();
  private cell = 0.002;
  readonly speed: number;

  constructor(readonly g: WalkGraph) {
    this.n = g.nodes.length / 2;
    this.speed = g.speed_mps;
    const deg = new Int32Array(this.n + 1);
    const E = g.edges.length / 7;
    for (let e = 0; e < E; e++) { deg[g.edges[e * 7]]++; deg[g.edges[e * 7 + 1]]++; }
    this.adjStart = new Int32Array(this.n + 1);
    for (let i = 0; i < this.n; i++) this.adjStart[i + 1] = this.adjStart[i] + deg[i];
    const fill = this.adjStart.slice();
    this.adjEdge = new Int32Array(this.adjStart[this.n]);
    for (let e = 0; e < E; e++) {
      this.adjEdge[fill[g.edges[e * 7]]++] = e;
      this.adjEdge[fill[g.edges[e * 7 + 1]]++] = e;
    }
    for (let i = 0; i < this.n; i++) {
      if (this.adjStart[i + 1] === this.adjStart[i]) continue; // isolated (dropped component)
      const key = this.key(g.nodes[i * 2], g.nodes[i * 2 + 1]);
      let arr = this.grid.get(key);
      if (!arr) this.grid.set(key, (arr = []));
      arr.push(i);
    }
  }

  private key(lon: number, lat: number) { return `${Math.floor(lon / this.cell)}:${Math.floor(lat / this.cell)}`; }
  coord(i: number): LngLat { return [this.g.nodes[i * 2], this.g.nodes[i * 2 + 1]]; }

  /** Nearest network node to a point (searches growing rings of grid cells). */
  nearest(p: LngLat, maxRings = 6): { node: number; dist: number } | null {
    const cx = Math.floor(p[0] / this.cell), cy = Math.floor(p[1] / this.cell);
    let best = -1, bd = Infinity;
    for (let r = 0; r <= maxRings; r++) {
      for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) {
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue;
        for (const i of this.grid.get(`${x}:${y}`) ?? []) {
          const d = haversine(p, this.coord(i));
          if (d < bd) { bd = d; best = i; }
        }
      }
      if (best >= 0 && r >= 1) break;
    }
    return best >= 0 ? { node: best, dist: bd } : null;
  }

  /** Dijkstra from one node. Returns cost (decimetres, weighted) and predecessor edge per node, up to maxCost. */
  sssp(src: number, maxCostDm = Infinity, target = -1) {
    const dist = new Float64Array(this.n).fill(Infinity);
    const prev = new Int32Array(this.n).fill(-1);
    const h = new Heap();
    dist[src] = 0;
    h.push(0, src);
    const E = this.g.edges;
    while (h.size) {
      const [d, u] = h.pop();
      if (d > dist[u]) continue;
      if (u === target || d > maxCostDm) break;
      for (let j = this.adjStart[u]; j < this.adjStart[u + 1]; j++) {
        const e = this.adjEdge[j];
        const v = E[e * 7] === u ? E[e * 7 + 1] : E[e * 7];
        const nd = d + E[e * 7 + 3];
        if (nd < dist[v]) { dist[v] = nd; prev[v] = e; h.push(nd, v); }
      }
    }
    return { dist, prev };
  }

  /** Real length (m) of the cheapest path to node t from an sssp result. */
  pathTo(prev: Int32Array, src: number, t: number): { coords: LngLat[]; distance: number; kinds: Record<string, number> } {
    const E = this.g.edges, G = this.g.geom;
    const coords: LngLat[] = [this.coord(t)];
    const kinds: Record<string, number> = {};
    let distance = 0;
    let v = t;
    let guard = 0;
    while (v !== src && prev[v] >= 0 && guard++ < 100000) {
      const e = prev[v];
      const a = E[e * 7], b = E[e * 7 + 1];
      const len = E[e * 7 + 2] / 10;
      distance += len;
      const kind = this.g.kinds[E[e * 7 + 4]];
      kinds[kind] = (kinds[kind] ?? 0) + len;
      const gs = E[e * 7 + 5], gc = E[e * 7 + 6];
      const mid: LngLat[] = [];
      for (let k = 0; k < gc; k++) mid.push([G[(gs + k) * 2], G[(gs + k) * 2 + 1]]);
      // geometry is stored a -> b; we walk backwards from v
      if (v === b) mid.reverse();
      const u = v === b ? a : b;
      coords.push(...mid, this.coord(u));
      v = u;
    }
    coords.reverse();
    return { coords, distance, kinds };
  }

  route(from: LngLat, to: LngLat): WalkResult | null {
    const a = this.nearest(from), b = this.nearest(to);
    if (!a || !b) return null;
    const { prev, dist } = this.sssp(a.node, Infinity, b.node);
    if (!isFinite(dist[b.node])) return null;
    const p = this.pathTo(prev, a.node, b.node);
    const total = p.distance + a.dist + b.dist;
    return { distance: total, seconds: total / this.speed, coords: [from, ...p.coords, to], kinds: p.kinds };
  }
}
