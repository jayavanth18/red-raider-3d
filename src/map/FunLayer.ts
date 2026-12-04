/**
 * "Live campus" decoration rendered with Three.js inside MapLibre (custom 3D layer, shared depth buffer):
 * parked cars in real lots, cars driving on real streets, students walking real footpaths, Memorial Circle flags,
 * statues and stadium details. Everything moving is randomised decoration, not real-time data.
 * Loaded lazily (dynamic import) so the core map never waits for it.
 */
import * as THREE from 'three';
import { MercatorCoordinate, type CustomLayerInterface, type Map as MLMap } from 'maplibre-gl';

export interface FunData {
  origin: [number, number];
  trees: number[]; // x, y, height (repeated)
  bridges?: { id: string; name: string | null; c: number[]; h: number; w: number; len: number }[];
  parked: number[]; // x, y, angle, colourIndex (repeated)
  drive: { c: number[]; v: number; o: number; l: number; len: number }[];
  walk: { c: number[]; len: number; on: number }[];
  landmarks: {
    kind: 'flags' | 'horse' | 'person' | 'seal'; variant?: string; name: string; x: number; y: number; heading?: number; facing?: number; fountain?: number[];
    height_m?: number; plaza_r?: number; ring_r?: number; walls?: { rim: number[][][]; water: number[] }[];
    poles?: { flag: 'us' | 'texas' | 'ttu'; dx: number; dy: number; h: number }[];
  }[];
  stadium: { cx: number; cy: number; angle: number; length: number; width: number; outer: number[]; rim: number };
  /** single sport courts from OSM (oriented rectangle; a = long-axis angle) for nets and hoops */
  courts?: { sport: string; x: number; y: number; a: number; l: number; w: number; hoops: number | null }[];
}

const CAR_COLOURS = [0xf4f4f2, 0xc9ccd1, 0x1d1f22, 0x6d7278, 0xb3121b, 0xcc0000, 0x1f4fa3, 0x1c2a44, 0x5e1a1f, 0xd8cdb5, 0x2f5d3a, 0xe0b400];
const SHIRTS = [0xcc0000, 0xcc0000, 0x111111, 0x111111, 0xffffff, 0x8a8f98, 0x2a5db0, 0xcc0000, 0x3b3b3b, 0xe8d7b0];

interface Path { pts: Float32Array; cum: Float32Array; len: number }

function makePath(flat: number[]): Path {
  const n = flat.length / 2;
  const pts = new Float32Array(flat);
  const cum = new Float32Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(flat[i * 2] - flat[i * 2 - 2], flat[i * 2 + 1] - flat[i * 2 - 1]);
  return { pts, cum, len: cum[n - 1] };
}

/** Position + heading at distance d along a path. */
function sample(p: Path, d: number, out: { x: number; y: number; a: number }) {
  const { pts, cum } = p;
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
  const seg = cum[hi] - cum[lo] || 1;
  const t = Math.min(1, Math.max(0, (d - cum[lo]) / seg));
  const x0 = pts[lo * 2], y0 = pts[lo * 2 + 1], x1 = pts[hi * 2], y1 = pts[hi * 2 + 1];
  out.x = x0 + (x1 - x0) * t; out.y = y0 + (y1 - y0) * t; out.a = Math.atan2(y1 - y0, x1 - x0);
}

function weightedPicker<T extends { len: number }>(items: T[], rnd: () => number) {
  const cum: number[] = [];
  let s = 0;
  for (const it of items) { s += it.len; cum.push(s); }
  return () => { const r = rnd() * s; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < r) lo = m + 1; else hi = m; } return lo; };
}

function mulberry(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------ textures
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function usFlag() {
  return canvasTex(380, 200, (g) => {
    for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#b22234'; g.fillRect(0, (i * 200) / 13, 380, 200 / 13 + 1); }
    g.fillStyle = '#3c3b6e'; g.fillRect(0, 0, 152, 108);
    g.fillStyle = '#ffffff';
    for (let r = 0; r < 9; r++) for (let c = 0; c < (r % 2 ? 5 : 6); c++) { g.beginPath(); g.arc(13 + c * 25 + (r % 2 ? 12 : 0), 9 + r * 11, 3.2, 0, Math.PI * 2); g.fill(); }
  });
}

function star(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * 0.4 : r; g.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a)); }
  g.closePath(); g.fill();
}

function texasFlag() {
  return canvasTex(300, 200, (g) => {
    g.fillStyle = '#002868'; g.fillRect(0, 0, 100, 200);
    g.fillStyle = '#ffffff'; g.fillRect(100, 0, 200, 100);
    g.fillStyle = '#bf0a30'; g.fillRect(100, 100, 200, 100);
    g.fillStyle = '#ffffff'; star(g, 50, 100, 34);
  });
}

function ttFlag() {
  // the flag flown at Memorial Circle: black at the hoist, red at the fly, with a simplified seal across the join
  return canvasTex(300, 200, (g) => {
    g.fillStyle = '#111111'; g.fillRect(0, 0, 150, 200);
    g.fillStyle = '#cc0000'; g.fillRect(150, 0, 150, 200);
    g.fillStyle = '#f4f1ea'; g.beginPath(); g.arc(150, 100, 52, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#cc0000'; g.beginPath(); g.arc(150, 100, 42, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f4f1ea'; g.fillRect(136, 76, 28, 48); g.fillStyle = '#111111'; g.fillRect(142, 84, 16, 34);
  });
}

/** Memorial Circle paving: red brick, light spokes and rings, a grey compass circle in the middle (from photos). */
function plazaTex() {
  return canvasTex(1024, 1024, (g) => {
    const c = 512, R = 512;
    g.fillStyle = '#a65f4b'; g.fillRect(0, 0, 1024, 1024);
    // mottled brick
    let s = 7;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 9000; i++) { const v = r(); g.fillStyle = v < 0.33 ? '#9a5442' : v < 0.66 ? '#b26a54' : '#8f4c3c'; g.fillRect(r() * 1024, r() * 1024, 10, 5); }
    const ring = (rad: number, w: number, col: string) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(c, c, rad, 0, Math.PI * 2); g.stroke(); };
    // light spokes
    g.strokeStyle = '#d2bfa6'; g.lineWidth = 22;
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4 + Math.PI / 8; g.beginPath(); g.moveTo(c + Math.cos(a) * R * 0.2, c + Math.sin(a) * R * 0.2); g.lineTo(c + Math.cos(a) * R, c + Math.sin(a) * R); g.stroke(); }
    ring(R * 0.5, 34, '#d2bfa6');
    ring(R * 0.97, 26, '#d2bfa6');
    g.fillStyle = '#b97c66'; g.beginPath(); g.arc(c, c, R * 0.27, 0, Math.PI * 2); g.fill();
    ring(R * 0.27, 14, '#d2bfa6');
    g.fillStyle = '#5d6166'; g.beginPath(); g.arc(c, c, R * 0.16, 0, Math.PI * 2); g.fill();
    ring(R * 0.16, 8, '#c9c3b8');
  });
}

function boardTex() {
  return canvasTex(512, 160, (g) => {
    g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, 512, 160);
    g.strokeStyle = '#cc0000'; g.lineWidth = 10; g.strokeRect(6, 6, 500, 148);
    g.fillStyle = '#ffffff'; g.font = 'bold 56px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TEXAS TECH', 256, 62);
    g.fillStyle = '#cc0000'; g.font = 'bold 34px system-ui, sans-serif'; g.fillText('WRECK ’EM', 256, 118);
  });
}

/**
 * Carved-granite look of the Texas Tech seal monument at the Broadway/University entrance: ring lettering
 * ("TEXAS TECH UNIVERSITY" over the top, "LUBBOCK" along the bottom), an eagle, and the shield with its symbols.
 * Simplified from photos; not a reproduction of the official seal artwork.
 */
function sealTex() {
  return canvasTex(512, 512, (g) => {
    const c = 256;
    const stone = '#cdbca6', carve = '#8e7b66', light = '#e6d9c6';
    // speckled granite disc
    g.fillStyle = stone; g.beginPath(); g.arc(c, c, 255, 0, Math.PI * 2); g.fill();
    let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2500; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(90,70,55,0.18)' : 'rgba(255,250,240,0.25)'; g.fillRect(rnd() * 512, rnd() * 512, 1.5, 1.5); }
    // rings
    g.lineWidth = 6; g.strokeStyle = carve; g.beginPath(); g.arc(c, c, 246, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 4; g.beginPath(); g.arc(c, c, 176, 0, Math.PI * 2); g.stroke();
    // carved letters: dark groove with a light lower edge for relief
    const letter = (ch: string, x: number, y: number, rot: number) => {
      g.save(); g.translate(x, y); g.rotate(rot);
      g.font = 'bold 46px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = light; g.fillText(ch, 1.5, 2); g.fillStyle = carve; g.fillText(ch, 0, 0);
      g.restore();
    };
    const R = 212;
    const top = 'TEXAS TECH UNIVERSITY';
    const span = Math.PI * 1.28;
    for (let i = 0; i < top.length; i++) {
      const a = -Math.PI / 2 - span / 2 + (i * span) / (top.length - 1);
      letter(top[i], c + R * Math.cos(a), c + R * Math.sin(a), a + Math.PI / 2);
    }
    const bottom = 'LUBBOCK';
    const bspan = Math.PI * 0.5;
    for (let i = 0; i < bottom.length; i++) {
      const a = Math.PI / 2 + bspan / 2 - (i * bspan) / (bottom.length - 1);
      letter(bottom[i], c + R * Math.cos(a), c + R * Math.sin(a), a - Math.PI / 2);
    }
    // eagle with spread wings
    g.fillStyle = carve;
    g.beginPath();
    g.moveTo(c, c - 112); g.quadraticCurveTo(c - 60, c - 150, c - 122, c - 120); g.lineTo(c - 96, c - 104); g.lineTo(c - 112, c - 96);
    g.lineTo(c - 20, c - 84); g.lineTo(c, c - 70); g.lineTo(c + 20, c - 84); g.lineTo(c + 112, c - 96); g.lineTo(c + 96, c - 104);
    g.lineTo(c + 122, c - 120); g.quadraticCurveTo(c + 60, c - 150, c, c - 112); g.fill();
    g.beginPath(); g.arc(c, c - 122, 11, 0, Math.PI * 2); g.fill();
    // shield
    g.lineWidth = 5; g.strokeStyle = carve;
    g.beginPath();
    g.moveTo(c - 70, c - 62); g.lineTo(c + 70, c - 62); g.lineTo(c + 70, c + 30); g.quadraticCurveTo(c + 70, c + 92, c, c + 118);
    g.quadraticCurveTo(c - 70, c + 92, c - 70, c + 30); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(c, c - 62); g.lineTo(c, c + 116); g.moveTo(c - 70, c - 8); g.lineTo(c + 70, c - 8); g.stroke();
    // symbols: diamond, star, dots, key, lamp (simplified)
    g.fillStyle = carve;
    g.beginPath(); g.moveTo(c - 35, c - 52); g.lineTo(c - 20, c - 35); g.lineTo(c - 35, c - 18); g.lineTo(c - 50, c - 35); g.closePath(); g.fill();
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? 7 : 17; g.lineTo(c + 35 + r * Math.cos(a), c - 35 + r * Math.sin(a)); }
    g.closePath(); g.fill();
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(c - 50 + (i % 2) * 26, c + 6 + Math.floor(i / 2) * 22, 6, 0, Math.PI * 2); g.fill(); }
    for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(c + 22 + (i % 2) * 26, c + 6 + Math.floor(i / 2) * 22, 6, 0, Math.PI * 2); g.fill(); }
    g.fillRect(c - 38, c + 66, 6, 30); g.beginPath(); g.arc(c - 35, c + 62, 9, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(c + 35, c + 80, 20, 8, 0, 0, Math.PI * 2); g.fill(); g.fillRect(c + 31, c + 62, 8, 12);
  });
}

// ------------------------------------------------------------------ models
const bronze = () => new THREE.MeshLambertMaterial({ color: 0x8b6a3e });
const granite = () => new THREE.MeshLambertMaterial({ color: 0xb9b2a6 });

function cyl(r1: number, r2: number, h: number, mat: THREE.Material, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat);
  return m;
}

/** Cylinder standing along +z (world up). Tilt it with rotation.y (toward +x) or rotation.x (toward -y). */
function vcyl(r1: number, r2: number, h: number, mat: THREE.Material, seg = 10) {
  const m = cyl(r1, r2, h, mat, seg);
  m.geometry.rotateX(Math.PI / 2);
  return m;
}

/** Low-poly horse with rider in local metres, facing +x, standing on z=0. Not a likeness — a recognisable icon. */
function horseAndRider(mat: THREE.Material, variant: string) {
  const g = new THREE.Group();
  // barrel of the horse along x
  const body = cyl(0.42, 0.42, 1.6, mat); body.rotation.z = Math.PI / 2; body.position.set(0, 0, 1.35); g.add(body);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), mat); chest.position.set(0.78, 0, 1.4); g.add(chest);
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.47, 10, 8), mat); rump.position.set(-0.78, 0, 1.4); g.add(rump);
  const neck = vcyl(0.3, 0.2, 1.0, mat); neck.position.set(1.12, 0, 1.9); neck.rotation.y = 0.6; g.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.26, 0.3), mat); head.position.set(1.55, 0, 2.2); head.rotation.y = 0.7; g.add(head);
  for (const s of [1, -1]) { const ear = vcyl(0.06, 0.02, 0.2, mat, 6); ear.position.set(1.35, 0.08 * s, 2.5); g.add(ear); }
  const tail = vcyl(0.14, 0.04, 0.95, mat, 6); tail.position.set(-1.35, 0, 1.0); tail.rotation.y = 0.35; g.add(tail);
  // legs: front pair striding
  const legs: [number, number, number][] = [[0.72, 0.22, 0.25], [0.72, -0.22, -0.2], [-0.74, 0.22, -0.15], [-0.74, -0.22, 0.2]];
  for (const [x, y, tilt] of legs) { const l = vcyl(0.1, 0.07, 1.2, mat, 6); l.position.set(x, y, 0.6); l.rotation.y = tilt; g.add(l); }
  // rider
  const torso = vcyl(0.26, 0.2, 0.85, mat); torso.position.set(0.05, 0, 2.2); torso.rotation.y = -0.1; g.add(torso);
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), mat); hd.position.set(0.1, 0, 2.78); g.add(hd);
  for (const s of [1, -1]) { const leg = vcyl(0.08, 0.08, 0.85, mat, 6); leg.position.set(0.12, 0.42 * s, 1.62); leg.rotation.x = -0.35 * s; g.add(leg); }
  for (const s of [1, -1]) { const arm = vcyl(0.06, 0.06, 0.6, mat, 6); arm.position.set(0.3, 0.27 * s, 2.3); arm.rotation.y = 1.0; g.add(arm); }
  const brim = vcyl(variant === 'will-rogers' ? 0.32 : 0.3, variant === 'will-rogers' ? 0.32 : 0.3, 0.04, mat, 14); brim.position.set(0.1, 0, 2.9); g.add(brim);
  const crown = vcyl(0.15, 0.17, 0.18, mat, 10); crown.position.set(0.1, 0, 3.0); g.add(crown);
  if (variant !== 'will-rogers') {
    // the Masked Rider's cape streaming back
    const capeMat = (mat as THREE.MeshLambertMaterial).clone(); capeMat.side = THREE.DoubleSide;
    const cape = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.9), capeMat);
    cape.geometry.rotateX(Math.PI / 2); // vertical, spanning x
    cape.position.set(-0.55, 0, 2.35); cape.rotation.y = -0.35; g.add(cape);
  }
  return g;
}

function standingFigure(mat: THREE.Material) {
  const g = new THREE.Group();
  const legs = cyl(0.2, 0.24, 0.95, mat); legs.geometry.rotateX(Math.PI / 2); legs.position.z = 0.5; g.add(legs);
  const torso = cyl(0.24, 0.2, 0.75, mat); torso.geometry.rotateX(Math.PI / 2); torso.position.z = 1.35; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat); head.position.z = 1.88; g.add(head);
  return g;
}

function pedestal(w: number, d: number, h: number) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), granite());
  m.position.z = h / 2;
  return m;
}

// ------------------------------------------------------------------ layer
export interface FunLayer extends CustomLayerInterface {
  /** Moving things (cars, people, waving flags). Static models (bridges, trees, statues, stadium) always render. */
  setMoving(on: boolean): void;
  setTrees(on: boolean): void;
}

export function createFunLayer(map: MLMap, data: FunData, opts: { lite: boolean }): FunLayer {
  const rnd = mulberry(1923);
  const origin = MercatorCoordinate.fromLngLat(data.origin, 0);
  const s = origin.meterInMercatorCoordinateUnits();
  // fun.json positions are local metres from scripts/common.py, which uses ellipsoid metres-per-degree at the origin.
  // Invert exactly that (metres -> degrees -> Mercator) rather than MapLibre's spherical metre, otherwise models
  // drift from the map by ~0.1% east-west and ~0.4% north-south (0.5 m at Memorial Circle, 2 m+ across campus).
  const lat0 = (data.origin[1] * Math.PI) / 180;
  const mPerDegLon = 111412.84 * Math.cos(lat0);
  const mPerDegLat = 111132.954 - 559.822 * Math.cos(2 * lat0);
  const sx = 1 / (mPerDegLon * 360);
  const sy = 1 / (mPerDegLat * 360 * Math.cos(lat0)); // d(mercator y)/d(lat deg) = sec(lat)/360
  const modelMatrix = new THREE.Matrix4().makeTranslation(origin.x, origin.y, origin.z).scale(new THREE.Vector3(sx, -sy, s));
  const camera = new THREE.Camera();
  const scene = new THREE.Scene();
  let renderer: THREE.WebGLRenderer | null = null;
  let moving = true;
  const movingMeshes: THREE.Object3D[] = [];
  let last = performance.now();
  const dummy = new THREE.Object3D();
  const tmp = { x: 0, y: 0, a: 0 };

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f70, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-0.5, -0.8, 1.2);
  scene.add(sun);

  // ---- parked cars
  const parkedN = Math.floor(data.parked.length / 4);
  const bodyGeo = new THREE.BoxGeometry(4.4, 1.8, 0.9); bodyGeo.translate(0, 0, 0.75);
  const cabinGeo = new THREE.BoxGeometry(2.3, 1.62, 0.62); cabinGeo.translate(-0.25, 0, 1.5);
  const bodyMat = new THREE.MeshLambertMaterial();
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x2a3340 });
  const parkedBody = new THREE.InstancedMesh(bodyGeo, bodyMat, parkedN);
  const parkedCab = new THREE.InstancedMesh(cabinGeo, glassMat, parkedN);
  const col = new THREE.Color();
  for (let i = 0; i < parkedN; i++) {
    const x = data.parked[i * 4], y = data.parked[i * 4 + 1], a = data.parked[i * 4 + 2], ci = data.parked[i * 4 + 3];
    dummy.position.set(x, y, 0); dummy.rotation.set(0, 0, a); dummy.updateMatrix();
    parkedBody.setMatrixAt(i, dummy.matrix); parkedCab.setMatrixAt(i, dummy.matrix);
    parkedBody.setColorAt(i, col.setHex(CAR_COLOURS[ci % CAR_COLOURS.length]));
  }
  scene.add(parkedBody, parkedCab);
  movingMeshes.push(parkedBody, parkedCab);

  // ---- trees (rounded crowns; replaces the flat octagon extrusions while this layer is on)
  // Thin out dense clusters: keep at most one tree per ~7 m so rows of mapped trees read as trees, not a hedge.
  const allTrees = Math.floor((data.trees?.length ?? 0) / 3);
  const kept: number[] = [];
  {
    const cell = 7;
    const taken = new Set<string>();
    for (let i = 0; i < allTrees; i++) {
      const cx = Math.floor(data.trees[i * 3] / cell), cy = Math.floor(data.trees[i * 3 + 1] / cell);
      // skip the tree if this cell or a directly adjacent one already has a tree
      const clash = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => taken.has(`${cx + dx}:${cy + dy}`));
      if (!clash) { taken.add(`${cx}:${cy}`); kept.push(i); }
    }
  }
  const treeN = kept.length;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 6); trunkGeo.rotateX(Math.PI / 2); trunkGeo.translate(0, 0, 0.5);
  const crownGeo = new THREE.IcosahedronGeometry(1, 1);
  const coneGeo = new THREE.ConeGeometry(1, 1, 7); coneGeo.rotateX(Math.PI / 2); coneGeo.translate(0, 0, 0.5);
  const isConifer = kept.map(() => rnd() < 0.18);
  const nConifer = isConifer.filter(Boolean).length;
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x6e5338 }), treeN);
  const crownsA = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial(), treeN - nConifer);
  const crownsB = new THREE.InstancedMesh(crownGeo, new THREE.MeshLambertMaterial(), treeN - nConifer);
  const cones = new THREE.InstancedMesh(coneGeo, new THREE.MeshLambertMaterial(), Math.max(1, nConifer));
  cones.count = nConifer;
  const greens = [0x6f9e4c, 0x63934a, 0x7aa957, 0x5c8a42, 0x86b062, 0x8fae5a];
  const pines = [0x3f6b3a, 0x48764a, 0x365f34];
  let ai = 0, ci = 0;
  kept.forEach((i, n) => {
    const x = data.trees[i * 3], y = data.trees[i * 3 + 1], h = data.trees[i * 3 + 2] * (0.75 + rnd() * 0.45);
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(x, y, 0); dummy.scale.set(1, 1, h * (isConifer[n] ? 0.25 : 0.45)); dummy.updateMatrix(); trunks.setMatrixAt(n, dummy.matrix);
    if (isConifer[n]) {
      const r = h * (0.22 + rnd() * 0.06);
      dummy.position.set(x, y, h * 0.18); dummy.scale.set(r, r, h * 0.85); dummy.updateMatrix(); cones.setMatrixAt(ci, dummy.matrix);
      cones.setColorAt(ci++, col.setHex(pines[Math.floor(rnd() * pines.length)]));
      return;
    }
    const r = h * (0.26 + rnd() * 0.09);
    dummy.position.set(x, y, h * 0.62); dummy.rotation.set(0, 0, rnd() * 6.28); dummy.scale.set(r, r, r * 0.85); dummy.updateMatrix(); crownsA.setMatrixAt(ai, dummy.matrix);
    dummy.position.set(x + (rnd() - 0.5) * r * 0.5, y + (rnd() - 0.5) * r * 0.5, h * 0.8); dummy.scale.set(r * 0.68, r * 0.68, r * 0.6); dummy.updateMatrix(); crownsB.setMatrixAt(ai, dummy.matrix);
    const g = greens[Math.floor(rnd() * greens.length)];
    crownsA.setColorAt(ai, col.setHex(g)); crownsB.setColorAt(ai++, col.setHex(g).offsetHSL(0, -0.04, 0.06));
  });
  dummy.scale.set(1, 1, 1);
  const treeGroup = new THREE.Group();
  treeGroup.add(trunks, crownsA, crownsB, cones);
  scene.add(treeGroup);

  // ---- footway / cycle bridges: deck ramps up from the ground, railings both sides, piers underneath
  {
    const deckMat = new THREE.MeshLambertMaterial({ color: 0xd9d2c5 });
    const sideMat = new THREE.MeshLambertMaterial({ color: 0xb8afa2 });
    const railMat = new THREE.MeshLambertMaterial({ color: 0x8c2a2a });
    const pierMat = new THREE.MeshLambertMaterial({ color: 0xa69d90 });
    const deckPos: number[] = [], sidePos: number[] = [], railPos: number[] = [];
    const piers: [number, number, number][] = [];
    const quad = (arr: number[], a: number[], b: number[], c: number[], d: number[]) => arr.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (const br of data.bridges ?? []) {
      const n = br.c.length / 2;
      const cum = [0];
      for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(br.c[i * 2] - br.c[i * 2 - 2], br.c[i * 2 + 1] - br.c[i * 2 - 1]));
      const L = cum[n - 1];
      const ramp = Math.min(L * 0.38, br.h > 3 ? 45 : 8);
      const z = (s: number) => { const t = Math.min(1, Math.min(s, L - s) / ramp); return 0.25 + (br.h - 0.25) * t * t * (3 - 2 * t); };
      const half = br.w / 2;
      const left: number[][] = [], right: number[][] = [];
      for (let i = 0; i < n; i++) {
        const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
        const dx = br.c[i1 * 2] - br.c[i0 * 2], dy = br.c[i1 * 2 + 1] - br.c[i0 * 2 + 1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const x = br.c[i * 2], y = br.c[i * 2 + 1], zz = z(cum[i]);
        left.push([x + nx * half, y + ny * half, zz]); right.push([x - nx * half, y - ny * half, zz]);
        if (br.h > 3 && zz > 3 && i % 5 === 2) piers.push([x, y, zz - 0.5]);
      }
      for (let i = 0; i < n - 1; i++) {
        const L0 = left[i], L1 = left[i + 1], R0 = right[i], R1 = right[i + 1];
        quad(deckPos, L0, R0, R1, L1);                                     // walking surface
        const dn = (p: number[]) => [p[0], p[1], p[2] - 0.6];
        quad(deckPos, dn(R0), dn(L0), dn(L1), dn(R1));                      // underside
        quad(sidePos, L0, L1, dn(L1), dn(L0)); quad(sidePos, R1, R0, dn(R0), dn(R1)); // fascia
        const up = (p: number[]) => [p[0], p[1], p[2] + 1.1];
        quad(railPos, L0, L1, up(L1), up(L0)); quad(railPos, R1, R0, up(R0), up(R1));  // railings
      }
    }
    const mk = (pos: number[], mat: THREE.Material) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      (m.material as THREE.Material).side = THREE.DoubleSide;
      return m;
    };
    if (deckPos.length) {
      scene.add(mk(deckPos, deckMat), mk(sidePos, sideMat));
      const rail = mk(railPos, railMat); (rail.material as THREE.MeshLambertMaterial).transparent = true; (rail.material as THREE.MeshLambertMaterial).opacity = 0.75; scene.add(rail);
      const pierGeo = new THREE.CylinderGeometry(0.45, 0.55, 1, 8); pierGeo.rotateX(Math.PI / 2); pierGeo.translate(0, 0, 0.5);
      const pierMesh = new THREE.InstancedMesh(pierGeo, pierMat, piers.length || 1);
      pierMesh.count = piers.length;
      piers.forEach(([x, y, h], i) => { dummy.position.set(x, y, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, h); dummy.updateMatrix(); pierMesh.setMatrixAt(i, dummy.matrix); });
      dummy.scale.set(1, 1, 1);
      scene.add(pierMesh);
    }
  }

  // ---- moving cars
  const drivePaths = data.drive.map((d) => ({ ...makePath(d.c), v: d.v, o: d.o, l: d.l }));
  const pickDrive = weightedPicker(data.drive, rnd);
  // connect path ends so cars continue onto the next street instead of teleporting
  const endKey = (x: number, y: number) => `${Math.round(x / 6)}:${Math.round(y / 6)}`;
  const starts = new Map<string, { p: number; dir: 1 | -1 }[]>();
  drivePaths.forEach((p, i) => {
    const n = p.pts.length / 2;
    const add = (k: string, v: { p: number; dir: 1 | -1 }) => { if (!starts.has(k)) starts.set(k, []); starts.get(k)!.push(v); };
    add(endKey(p.pts[0], p.pts[1]), { p: i, dir: 1 });
    if (!p.o) add(endKey(p.pts[n * 2 - 2], p.pts[n * 2 - 1]), { p: i, dir: -1 });
  });
  const carN = opts.lite ? 70 : 150;
  const cars = Array.from({ length: carN }, () => {
    const p = pickDrive();
    const dp = drivePaths[p];
    return { p, d: rnd() * dp.len, dir: (dp.o || rnd() < 0.5 ? 1 : -1) as 1 | -1, v: dp.v * (0.8 + rnd() * 0.4), lane: Math.floor(rnd() * dp.l), c: Math.floor(rnd() * CAR_COLOURS.length) };
  });
  const carBody = new THREE.InstancedMesh(bodyGeo, new THREE.MeshLambertMaterial(), carN);
  const carCab = new THREE.InstancedMesh(cabinGeo, glassMat, carN);
  cars.forEach((c, i) => carBody.setColorAt(i, col.setHex(CAR_COLOURS[c.c])));
  carBody.instanceMatrix.setUsage(THREE.DynamicDrawUsage); carCab.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(carBody, carCab);
  movingMeshes.push(carBody, carCab);

  // ---- people
  const walkPaths = data.walk.map((w) => makePath(w.c));
  const campusWalks = data.walk.map((w, i) => ({ i, len: w.len * (w.on ? 4 : 1) }));
  const pickWalk = weightedPicker(campusWalks, rnd);
  const pplN = opts.lite ? 140 : 320;
  const people = Array.from({ length: pplN }, () => {
    const p = campusWalks[pickWalk()].i;
    return { p, d: rnd() * walkPaths[p].len, dir: rnd() < 0.5 ? 1 : -1, v: 1.1 + rnd() * 0.6, side: (rnd() - 0.5) * 1.6, phase: rnd() * 6.28 };
  });
  const PS = 1.6; // people are drawn 1.6x life size so they are visible from typical map zoom levels
  const torsoGeo = new THREE.CylinderGeometry(0.2 * PS, 0.24 * PS, 0.75 * PS, 7); torsoGeo.rotateX(Math.PI / 2); torsoGeo.translate(0, 0, 1.2 * PS);
  const legsGeo = new THREE.CylinderGeometry(0.16 * PS, 0.14 * PS, 0.85 * PS, 6); legsGeo.rotateX(Math.PI / 2); legsGeo.translate(0, 0, 0.42 * PS);
  const headGeo = new THREE.SphereGeometry(0.15 * PS, 8, 6); headGeo.translate(0, 0, 1.75 * PS);
  const shirtMesh = new THREE.InstancedMesh(torsoGeo, new THREE.MeshLambertMaterial(), pplN);
  const legsMesh = new THREE.InstancedMesh(legsGeo, new THREE.MeshLambertMaterial({ color: 0x2b3448 }), pplN);
  const headMesh = new THREE.InstancedMesh(headGeo, new THREE.MeshLambertMaterial(), pplN);
  const skins = [0xf1c9a5, 0xd9a47a, 0xa86b45, 0x6b4128, 0xe8b98e];
  people.forEach((_, i) => { shirtMesh.setColorAt(i, col.setHex(SHIRTS[Math.floor(rnd() * SHIRTS.length)])); headMesh.setColorAt(i, col.setHex(skins[Math.floor(rnd() * skins.length)])); });
  for (const m of [shirtMesh, legsMesh, headMesh]) m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(shirtMesh, legsMesh, headMesh);
  movingMeshes.push(shirtMesh, legsMesh, headMesh);

  // ---- landmarks
  const flags: { mesh: THREE.Mesh; base: Float32Array; len: number }[] = [];
  function flag(tex: THREE.Texture, w: number, h: number) {
    const geo = new THREE.PlaneGeometry(w, h, 16, 6);
    geo.rotateX(Math.PI / 2); // plane in x-z (vertical)
    geo.translate(w / 2, 0, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    flags.push({ mesh, base: Float32Array.from(geo.attributes.position.array as Float32Array), len: w });
    return mesh;
  }
  function flagpole(x: number, y: number, h: number, tex: THREE.Texture, fw: number) {
    const g = new THREE.Group();
    const pole = cyl(0.12, 0.18, h, new THREE.MeshLambertMaterial({ color: 0xdedede }), 8); pole.geometry.rotateX(Math.PI / 2); pole.position.z = h / 2; g.add(pole);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshLambertMaterial({ color: 0xd4af37 })); ball.position.z = h + 0.2; g.add(ball);
    const f = flag(tex, fw, fw * 0.55); f.position.set(0.15, 0, h - fw * 0.3); g.add(f);
    g.position.set(x, y, 0);
    g.rotation.z = Math.PI / 2 + 0.25; // Lubbock's prevailing southerly wind blows the flags roughly north
    return g;
  }
  const jets: { jet: THREE.Mesh; spray: THREE.Mesh; phase: number }[] = [];
  const setJets = (t: number) => {
    for (const j of jets) {
      const h = 1.7 + 0.45 * Math.sin(t * 2.3 + j.phase) + 0.15 * Math.sin(t * 5.1 + j.phase * 2);
      j.jet.scale.set(1, 1, h);
      j.spray.position.set(j.jet.position.x, j.jet.position.y, 0.57 + h);
    }
  };
  for (const lm of data.landmarks) {
    if (lm.kind === 'flags') {
      // brick plaza inside the fountain walls, lighter pavers out to the ring walk
      const pr = lm.plaza_r ?? 13, rr = lm.ring_r ?? 17;
      const walk = new THREE.Mesh(new THREE.RingGeometry(pr - 0.2, rr, 72), new THREE.MeshLambertMaterial({ color: 0xcdb8a2 }));
      walk.position.set(lm.x, lm.y, 0.03); scene.add(walk);
      const plaza = new THREE.Mesh(new THREE.CircleGeometry(pr, 72), new THREE.MeshLambertMaterial({ map: plazaTex() }));
      plaza.position.set(lm.x, lm.y, 0.05); scene.add(plaza);
      // Pfluger Fountain: curved stone walls holding water, on the OSM basin outlines (stepped cascades simplified)
      const stoneMat = new THREE.MeshLambertMaterial({ color: 0x9c7458 });
      const capMat = new THREE.MeshLambertMaterial({ color: 0xd9c7ab });
      const waterMat = new THREE.MeshLambertMaterial({ color: 0x6fa9d0 });
      const ringPts = (a: number[]) => { const p: THREE.Vector2[] = []; for (let i = 0; i < a.length - 2; i += 2) p.push(new THREE.Vector2(a[i], a[i + 1])); return p; };
      for (const w of lm.walls ?? []) {
        for (const r of w.rim) {
          const shape = new THREE.Shape(ringPts(r[0]));
          for (const hole of r.slice(1)) shape.holes.push(new THREE.Path(ringPts(hole)));
          const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.95, bevelEnabled: false }), stoneMat); scene.add(body);
          const cap = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false }), capMat); cap.position.z = 0.95; scene.add(cap);
        }
        if (w.water.length) {
          const ws = new THREE.Shape(ringPts(w.water));
          const floor = new THREE.Mesh(new THREE.ExtrudeGeometry(ws, { depth: 0.45, bevelEnabled: false }), stoneMat); scene.add(floor);
          const water = new THREE.Mesh(new THREE.ShapeGeometry(ws), waterMat); water.position.z = 0.6; scene.add(water);
        }
      }
      const flagTex = { us: usFlag, texas: texasFlag, ttu: ttFlag };
      for (const p of lm.poles ?? []) scene.add(flagpole(lm.x + p.dx, lm.y + p.dy, p.h, flagTex[p.flag](), p.flag === 'us' ? 4.8 : 4.0));
    } else if (lm.kind === 'horse') {
      const g = new THREE.Group();
      const h = horseAndRider(bronze(), lm.variant ?? '');
      // the model is 3.1 units tall; scale to the documented height where known
      h.scale.setScalar(lm.height_m ? lm.height_m / 3.1 : 1.7);
      const s = h.scale.x;
      g.add(pedestal(3.3 * s + 0.4, 1.2 * s + 0.4, lm.variant === 'will-rogers' ? 2.4 : 1.2));
      // centre the horse's footprint on the pedestal (the model is built from the hooves, so its head and tail stick out unevenly)
      const hb = new THREE.Box3().setFromObject(h);
      h.position.set(-(hb.min.x + hb.max.x) / 2, -(hb.min.y + hb.max.y) / 2, lm.variant === 'will-rogers' ? 2.4 : 1.2);
      g.add(h);
      g.position.set(lm.x, lm.y, 0);
      g.rotation.z = THREE.MathUtils.degToRad(90 - (lm.heading ?? 0));
      scene.add(g);
    } else if (lm.kind === 'seal') {
      // Upright granite disc on a sloped base (like the monument at the Broadway/University entrance).
      // Local frame: +x is the direction the seal faces, z up.
      const g = new THREE.Group();
      const stone = new THREE.MeshLambertMaterial({ color: 0xcbb9a2 });
      const R = 2.6, T = 0.55, baseH = 1.3;
      // sloped base: trapezoid (wide at the ground, narrower on top) extruded across the seal's width
      const shape = new THREE.Shape([new THREE.Vector2(-1.5, 0), new THREE.Vector2(1.5, 0), new THREE.Vector2(0.55, baseH), new THREE.Vector2(-0.55, baseH)]);
      const baseGeo = new THREE.ExtrudeGeometry(shape, { depth: 3.6, bevelEnabled: false });
      baseGeo.translate(0, 0, -1.8); baseGeo.rotateX(Math.PI / 2); // profile in x-z, extruded along y
      const base = new THREE.Mesh(baseGeo, stone); g.add(base);
      const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.7, 0.45), new THREE.MeshLambertMaterial({ color: 0x4a3b2a }));
      plaque.position.set(1.02, 0, 0.55); plaque.rotation.y = -0.85; g.add(plaque);
      // disc
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(R, R, T, 48), stone);
      disc.geometry.rotateZ(Math.PI / 2); // axis along x
      disc.position.set(0, 0, baseH + R - 0.15); g.add(disc);
      const faceGeo = new THREE.CircleGeometry(R * 0.985, 48);
      faceGeo.rotateX(Math.PI / 2); faceGeo.rotateZ(Math.PI / 2); // facing +x, text upright (+z)
      const face = new THREE.Mesh(faceGeo, new THREE.MeshLambertMaterial({ map: sealTex() }));
      face.position.set(T / 2 + 0.01, 0, baseH + R - 0.15); g.add(face);
      const backGeo = faceGeo.clone(); backGeo.rotateZ(Math.PI); // back face, same carving (mirrored placement)
      const back = new THREE.Mesh(backGeo, new THREE.MeshLambertMaterial({ map: sealTex() }));
      back.position.set(-T / 2 - 0.01, 0, baseH + R - 0.15); g.add(back);
      g.position.set(lm.x, lm.y, 0);
      g.rotation.z = lm.facing ?? 0;
      scene.add(g);

      // Entrance Fountain (OSM outline): brick rim, water, and a row of jets down the middle
      if (lm.fountain && lm.fountain.length >= 8) {
        const pts: THREE.Vector2[] = [];
        for (let i = 0; i < lm.fountain.length - 2; i += 2) pts.push(new THREE.Vector2(lm.fountain[i], lm.fountain[i + 1]));
        const outer = new THREE.Shape(pts);
        const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.55, bevelEnabled: false }), new THREE.MeshLambertMaterial({ color: 0xa3523a }));
        scene.add(rim);
        // water surface slightly inset: shrink towards the centroid
        const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
        const water = new THREE.Mesh(
          new THREE.ShapeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(cx + (p.x - cx) * 0.86, cy + (p.y - cy) * 0.93)))),
          new THREE.MeshLambertMaterial({ color: 0x6fb3d8, emissive: 0x1b4a66, emissiveIntensity: 0.25 }),
        );
        water.position.z = 0.57; scene.add(water);
        // jets along the long axis of the basin
        let best = 0, ax = 0, ay = 1;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len > best) { best = len; ax = (b.x - a.x) / len; ay = (b.y - a.y) / len; }
        }
        const jetMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xbfe6ff, emissiveIntensity: 0.35, transparent: true, opacity: 0.85 });
        const nJets = 7;
        for (let k = 0; k < nJets; k++) {
          const t = (k / (nJets - 1) - 0.5) * best * 0.75;
          const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 1, 8), jetMat);
          jet.geometry.rotateX(Math.PI / 2); jet.geometry.translate(0, 0, 0.5);
          jet.position.set(cx + ax * t, cy + ay * t, 0.57);
          const spray = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), jetMat);
          scene.add(jet, spray);
          jets.push({ jet, spray, phase: k * 0.9 });
        }
        setJets(0);
      }
    } else if (lm.kind === 'person') {
      const g = new THREE.Group();
      g.add(pedestal(1.6, 1.6, 1.6));
      const f = standingFigure(bronze()); f.scale.setScalar(1.6); f.position.z = 1.6; g.add(f);
      g.position.set(lm.x, lm.y, 0);
      scene.add(g);
    }
  }

  // ---- stadium extras (positions from the OSM field rectangle)
  {
    const st = data.stadium;
    const ux = Math.cos(st.angle), uy = Math.sin(st.angle);
    const vx = -uy, vy = ux;
    const at = (u: number, v: number): [number, number] => [st.cx + u * ux + v * vx, st.cy + u * uy + v * vy];
    const yellow = new THREE.MeshLambertMaterial({ color: 0xf2c200 });
    for (const end of [-1, 1]) {
      const [gx, gy] = at(end * (st.length / 2 - 0.5), 0);
      const g = new THREE.Group();
      const base = cyl(0.15, 0.15, 3, yellow, 8); base.geometry.rotateX(Math.PI / 2); base.position.z = 1.5; g.add(base);
      const bar = cyl(0.12, 0.12, 5.6, yellow, 8); bar.position.z = 3.05; g.add(bar); // cylinder axis is y = across the field
      for (const sgn of [-1, 1]) { const up = cyl(0.1, 0.1, 9, yellow, 8); up.geometry.rotateX(Math.PI / 2); up.position.set(0, sgn * 2.8, 7.5); g.add(up); }
      g.position.set(gx, gy, 0); g.rotation.z = st.angle;
      scene.add(g);
    }
    // light towers on the rim corners
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i < st.outer.length; i += 2) { xs.push(st.outer[i]); ys.push(st.outer[i + 1]); }
    const proj = xs.map((x, i) => ({ u: (x - st.cx) * ux + (ys[i] - st.cy) * uy, v: (x - st.cx) * vx + (ys[i] - st.cy) * vy }));
    const umax = Math.max(...proj.map((p) => p.u)), umin = Math.min(...proj.map((p) => p.u));
    const vmax = Math.max(...proj.map((p) => p.v)), vmin = Math.min(...proj.map((p) => p.v));
    const steel = new THREE.MeshLambertMaterial({ color: 0x9aa0a6 });
    const lamp = new THREE.MeshLambertMaterial({ color: 0xfff6d8, emissive: 0xfff2c0, emissiveIntensity: 0.6 });
    for (const [u, v] of [[umax * 0.55, vmax * 0.92], [umax * 0.55, vmin * 0.92], [umin * 0.55, vmax * 0.92], [umin * 0.55, vmin * 0.92]]) {
      const [x, y] = at(u, v);
      const mast = cyl(0.45, 0.7, 52, steel, 8); mast.geometry.rotateX(Math.PI / 2); mast.position.set(x, y, 26); scene.add(mast);
      const head = new THREE.Mesh(new THREE.BoxGeometry(8, 1.2, 4), lamp); head.position.set(x, y, 52); head.rotation.z = st.angle; scene.add(head);
    }
    // video board above the south end
    const southEnd = Math.abs(Math.sin(st.angle)) > 0.7 ? (uy > 0 ? umin : umax) : umin;
    const [bx, by] = at(southEnd * 0.9, 0);
    // video board: steel box plus a screen plane facing +x (towards the field after rotation)
    const boardGroup = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2, 34, 12), steel);
    boardGroup.add(frame);
    const screenGeo = new THREE.PlaneGeometry(32, 10.5);
    screenGeo.rotateX(Math.PI / 2); screenGeo.rotateZ(Math.PI / 2); // readable from +x: text runs along +y, up is +z
    const screen = new THREE.Mesh(screenGeo, new THREE.MeshBasicMaterial({ map: boardTex() }));
    screen.position.x = 1.05;
    boardGroup.add(screen);
    boardGroup.position.set(bx, by, st.rim + 10);
    boardGroup.rotation.z = st.angle + (southEnd < 0 ? 0 : Math.PI); // board at +u end must face -u
    scene.add(boardGroup);
    for (const sgn of [-1, 1]) { const leg = cyl(0.5, 0.5, st.rim + 4, steel, 6); leg.geometry.rotateX(Math.PI / 2); const [lx, ly] = at(southEnd * 0.9, sgn * 12); leg.position.set(lx, ly, (st.rim + 4) / 2); scene.add(leg); }
  }

  // ---- sport courts: nets across the middle, hoops at the ends (standard layouts on the real court outlines)
  if (data.courts?.length) {
    const post = new THREE.MeshLambertMaterial({ color: 0x6f747a });
    const netMat = new THREE.MeshLambertMaterial({ color: 0xf2f2f2, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
    const board = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const rimMat = new THREE.MeshLambertMaterial({ color: 0xe0561b });
    for (const c of data.courts) {
      const g = new THREE.Group();
      g.position.set(c.x, c.y, 0);
      g.rotation.z = c.a; // local +x runs along the court's long side
      if (c.sport === 'beachvolleyball' || c.sport === 'volleyball' || c.sport === 'tennis') {
        const volley = c.sport !== 'tennis';
        const top = volley ? 2.43 : 1.07, band = volley ? 1.0 : 0.9;
        const span = Math.min(c.w, volley ? 10 : 12.8) + 0.6;
        for (const s of [-1, 1]) {
          const p = cyl(0.05, 0.05, top + 0.05, post, 6); p.geometry.rotateX(Math.PI / 2); p.position.set(0, (s * span) / 2, (top + 0.05) / 2); g.add(p);
        }
        const net = new THREE.Mesh(new THREE.PlaneGeometry(span, band), netMat);
        net.geometry.rotateX(Math.PI / 2); net.geometry.rotateZ(Math.PI / 2);
        net.position.set(0, 0, top - band / 2); g.add(net);
      } else if (c.sport === 'basketball') {
        const ends = c.hoops === 1 ? [1] : [-1, 1];
        for (const s of ends) {
          const x = s * (c.l / 2 - 0.6);
          const pole = cyl(0.08, 0.08, 3.4, post, 6); pole.geometry.rotateX(Math.PI / 2); pole.position.set(x, 0, 1.7); g.add(pole);
          const bb = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.8, 1.05), board); bb.position.set(x - s * 0.45, 0, 3.4); g.add(bb);
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 4, 12), rimMat); rim.position.set(x - s * 0.75, 0, 3.05); g.add(rim);
        }
      }
      scene.add(g);
    }
  }

  function step(dt: number, t: number) {
    // cars
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      let p = drivePaths[c.p];
      c.d += c.v * dt;
      if (c.d > p.len) {
        // arrive at the end -> continue on a connected street if possible
        const n = p.pts.length / 2;
        const ex = c.dir === 1 ? p.pts[n * 2 - 2] : p.pts[0], ey = c.dir === 1 ? p.pts[n * 2 - 1] : p.pts[1];
        const options = (starts.get(endKey(ex, ey)) ?? []).filter((o) => o.p !== c.p);
        if (options.length) { const o = options[Math.floor(rnd() * options.length)]; c.p = o.p; c.dir = o.dir; }
        else { c.p = pickDrive(); c.dir = (drivePaths[c.p].o || rnd() < 0.5 ? 1 : -1) as 1 | -1; }
        p = drivePaths[c.p];
        c.d = 0; c.v = p.v * (0.8 + rnd() * 0.4); c.lane = Math.floor(rnd() * p.l);
      }
      sample(p, c.dir === 1 ? c.d : p.len - c.d, tmp);
      const a = c.dir === 1 ? tmp.a : tmp.a + Math.PI;
      const off = 1.9 + c.lane * 3.4; // drive on the right
      dummy.position.set(tmp.x + Math.sin(a) * off, tmp.y - Math.cos(a) * off, 0);
      dummy.rotation.set(0, 0, a); dummy.updateMatrix();
      carBody.setMatrixAt(i, dummy.matrix); carCab.setMatrixAt(i, dummy.matrix);
    }
    carBody.instanceMatrix.needsUpdate = true; carCab.instanceMatrix.needsUpdate = true;
    // people
    for (let i = 0; i < people.length; i++) {
      const w = people[i];
      const p = walkPaths[w.p];
      w.d += w.v * dt;
      if (w.d > p.len) { w.p = campusWalks[pickWalk()].i; w.d = 0; w.dir = rnd() < 0.5 ? 1 : -1; }
      const q = walkPaths[w.p];
      sample(q, w.dir === 1 ? w.d : q.len - w.d, tmp);
      const a = w.dir === 1 ? tmp.a : tmp.a + Math.PI;
      const bob = Math.abs(Math.sin(t * 6 * w.v + w.phase)) * 0.08;
      dummy.position.set(tmp.x + Math.sin(a) * w.side, tmp.y - Math.cos(a) * w.side, bob);
      dummy.rotation.set(0, 0, a); dummy.updateMatrix();
      shirtMesh.setMatrixAt(i, dummy.matrix); legsMesh.setMatrixAt(i, dummy.matrix); headMesh.setMatrixAt(i, dummy.matrix);
    }
    shirtMesh.instanceMatrix.needsUpdate = true; legsMesh.instanceMatrix.needsUpdate = true; headMesh.instanceMatrix.needsUpdate = true;
    setJets(t);
    // flags
    for (const f of flags) {
      const pos = f.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let k = 0; k < arr.length; k += 3) {
        const x = f.base[k];
        const w = x / f.len;
        arr[k + 1] = f.base[k + 1] + Math.sin(x * 0.9 - t * 4.2) * 0.45 * w + Math.sin(x * 2.1 - t * 6.5) * 0.12 * w;
      }
      pos.needsUpdate = true;
      f.mesh.geometry.computeVertexNormals();
    }
  }

  const layer: FunLayer = {
    id: 'fun-3d',
    type: 'custom',
    renderingMode: '3d',
    onAdd(_m, gl) {
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
      renderer.autoClear = false;
    },
    render(_gl, args) {
      if (!renderer) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (moving && map.getZoom() >= 14) step(dt, now / 1000);
      // MapLibre 6: defaultProjectionData.mainMatrix works in 0..1 Mercator units (modelViewProjectionMatrix is in pixels)
      const main = (args.defaultProjectionData?.mainMatrix ?? args.modelViewProjectionMatrix) as unknown as number[];
      camera.projectionMatrix = new THREE.Matrix4().fromArray(main).multiply(modelMatrix);
      renderer.resetState();
      renderer.render(scene, camera);
      if (moving) map.triggerRepaint(); // keep animating only while things move; static models need no extra frames
    },
    onRemove() { renderer?.dispose(); renderer = null; },
    setMoving(on: boolean) {
      moving = on;
      for (const m of movingMeshes) m.visible = on;
      last = performance.now();
      map.triggerRepaint();
    },
    setTrees(on: boolean) { treeGroup.visible = on; map.triggerRepaint(); },
  };
  return layer;
}
