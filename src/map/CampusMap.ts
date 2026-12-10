import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification, GeoJSONSource, LngLatBoundsLike, MapGeoJSONFeature } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 ships its web worker as a separate ES module. scripts/copy-maplibre-worker.mjs copies it to
// public/vendor (run automatically before dev/build) so it is served byte-for-byte.
maplibregl.setWorkerUrl(`${import.meta.env.BASE_URL}vendor/maplibre-gl-worker.mjs`);
import { baseStyle, CATEGORY_STYLE, SCARLET } from './style';
import type { Category, LngLat, Selection } from '../lib/types';

export const CAMPUS_CENTER: LngLat = [-101.8775, 33.5845];
export const MAX_BOUNDS: LngLatBoundsLike = [[-101.99, 33.50], [-101.78, 33.66]];

const empty = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] });

/** Height (m) of the lighter roof band drawn on top of campus buildings. */
const ROOF_BAND = 1.1;

function lighten(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(v + (255 - v) * amt).toString(16).padStart(2, '0');
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

/** Small seamless speckle texture for grass (generated, no image download). */
function grassPattern() {
  const s = 96;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * s, y = rnd() * s, light = rnd() < 0.5;
    g.fillStyle = light ? `rgba(255,255,235,${0.10 + rnd() * 0.12})` : `rgba(40,80,20,${0.08 + rnd() * 0.12})`;
    // short blades, drawn wrapped so the tile repeats without seams
    for (const [ox, oy] of [[0, 0], [-s, 0], [0, -s], [-s, -s]]) g.fillRect(x + ox, y + oy, 1, 2 + rnd() * 2);
  }
  return g.getImageData(0, 0, s, s);
}

export interface DiningGroup { building: string; lonlat: LngLat; title: string; count: number; outlets: { id: string; name: string; initials: string; category: string }[] }

export interface PlanDrawing {
  walk: LngLat[][];
  rides: { coords: LngLat[]; color: string }[];
  points: { lonlat: LngLat; kind: 'origin' | 'destination' | 'board' | 'alight' | 'transfer'; label?: string }[];
}

type Handler = (sel: Selection | null) => void;

export class CampusMap {
  readonly map: maplibregl.Map;
  private ready: Promise<void>;
  private selectedBuilding: string | null = null;
  private hoverBuilding: string | null = null;
  private diningMarkers: maplibregl.Marker[] = [];
  private pinMarker: maplibregl.Marker | null = null;
  private is3D = true;
  onSelect: Handler = () => {};
  onReady: () => void = () => {};
  onRendered: () => void = () => {};

  constructor(container: HTMLElement) {
    this.map = new maplibregl.Map({
      container,
      style: baseStyle(),
      center: CAMPUS_CENTER,
      zoom: 15.6,
      pitch: 58,
      bearing: -28,
      maxPitch: 75,
      minZoom: 12,
      maxZoom: 20,
      maxBounds: MAX_BOUNDS,
      attributionControl: false,
      canvasContextAttributes: { antialias: true },
    } as maplibregl.MapOptions);
    if (import.meta.env.DEV) (window as unknown as { __map: maplibregl.Map }).__map = this.map; // for checking views while developing
    this.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    this.map.addControl(new maplibregl.ScaleControl({ unit: 'imperial' }), 'bottom-right');
    this.map.addControl(new maplibregl.AttributionControl({
      compact: true,
      // OpenFreeMap's TileJSON already supplies "OpenFreeMap © OpenMapTiles Data from OpenStreetMap";
      // our own campus layers are OSM-derived too, so name the licence explicitly once.
      customAttribution: [
        'Campus data <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a> (ODbL)',
        'Schedules: Citibus GTFS',
        'Dining/housing info: Texas Tech University',
      ],
    }), 'bottom-right');
    this.ready = new Promise((res) => this.map.on('load', () => res()));
  }

  whenReady() { return this.ready; }

  async addData(base: string) {
    await this.ready;
    const m = this.map;
    const src = (id: string, file: string, extra: Record<string, unknown> = {}) =>
      m.addSource(id, { type: 'geojson', data: `${base}${file}`, ...extra } as maplibregl.GeoJSONSourceSpecification);
    src('ground', 'ground.geojson');
    src('campus', 'campus.geojson');
    src('housing_areas', 'housing_areas.geojson', { promoteId: 'id' });
    src('paths', 'lines.geojson');
    src('transit_shapes', 'transit_shapes.geojson');
    src('buildings', 'buildings.geojson', { promoteId: 'id' });
    src('trees', 'trees.geojson');
    src('stadium', 'stadium.geojson');
    m.addSource('housing_pts', { type: 'geojson', data: empty() });
    m.addSource('art', { type: 'geojson', data: empty() });
    m.addSource('labels', { type: 'geojson', data: empty() });
    m.addSource('stops', { type: 'geojson', data: empty(), promoteId: 'id' });
    m.addSource('facilities', { type: 'geojson', data: empty() });
    m.addSource('food', { type: 'geojson', data: empty() });
    m.addSource('plan', { type: 'geojson', data: empty() });

    m.addLayer({
      id: 'ground', type: 'fill', source: 'ground',
      paint: {
        'fill-color': ['match', ['get', 'k'],
          'grass', '#cfe2ad', 'park', '#c7df9f', 'garden', '#bfdc94', 'pitch', '#a9d38a', 'track', '#d9967a', 'parking', '#dad7d1',
          'water', '#94c6e6', 'sand', '#eedfb8', 'court', '#b7b2a8', 'wood', '#b5d397', 'scrub', '#cbd9a6', 'farmland', '#e7e2c6', 'plaza', '#ece2cf', 'wetland', '#c3dccb', '#dfe8c9'],
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 15, 0.95],
      },
    });
    m.addImage('grass-tex', grassPattern(), { pixelRatio: 2 });
    m.addLayer({
      id: 'ground-grass', type: 'fill', source: 'ground', minzoom: 15,
      filter: ['match', ['get', 'k'], ['grass', 'park', 'garden', 'pitch'], true, false],
      paint: { 'fill-pattern': 'grass-tex', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 16.5, 0.6] },
    });
    // paving, water and courts that sit inside a park (Memorial Circle's centre, fountain basins, sand volleyball) go back on top of the grass texture
    m.addLayer({
      id: 'ground-over', type: 'fill', source: 'ground', minzoom: 15, filter: ['match', ['get', 'k'], ['plaza', 'water', 'sand', 'court'], true, false],
      paint: { 'fill-color': ['match', ['get', 'k'], 'water', '#94c6e6', 'sand', '#eedfb8', 'court', '#b7b2a8', '#ece2cf'] },
    });
    m.addLayer({
      id: 'court-lines', type: 'line', source: 'ground', minzoom: 16.5, filter: ['match', ['get', 'k'], ['sand', 'court'], true, false],
      paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 16.5, 0.6, 19, 2], 'line-opacity': 0.9 },
    });
    m.addLayer({
      id: 'parking-outline', type: 'line', source: 'ground', minzoom: 16, filter: ['==', ['get', 'k'], 'parking'],
      paint: { 'line-color': '#c4c0b8', 'line-width': 0.8 },
    });
    m.addLayer({
      id: 'parking-hit', type: 'fill', source: 'ground', minzoom: 14, filter: ['==', ['get', 'k'], 'parking'],
      paint: { 'fill-color': '#000000', 'fill-opacity': 0.001 }, // invisible: only used for clicking lots
    });
    m.addLayer({ id: 'campus-tint', type: 'fill', source: 'campus', paint: { 'fill-color': '#cc0000', 'fill-opacity': 0.025 } });
    m.addLayer({
      id: 'campus-line', type: 'line', source: 'campus',
      paint: { 'line-color': SCARLET, 'line-opacity': 0.55, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 17, 2.5], 'line-dasharray': [3, 2] },
    });
    m.addLayer({
      id: 'housing-fill', type: 'fill', source: 'housing_areas',
      paint: { 'fill-color': '#5b8fd6', 'fill-opacity': ['case', ['boolean', ['feature-state', 'sel'], false], 0.18, 0.06] },
    });
    m.addLayer({
      id: 'housing-line', type: 'line', source: 'housing_areas',
      paint: { 'line-color': '#3d6fb8', 'line-width': ['case', ['boolean', ['feature-state', 'sel'], false], 2.5, 1.2], 'line-dasharray': [2, 1.5], 'line-opacity': 0.8 },
    });
    m.addLayer({
      id: 'paths', type: 'line', source: 'paths', minzoom: 14.5,
      filter: ['match', ['get', 'k'], ['path', 'sidewalk', 'crossing', 'steps', 'service'], true, false],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'k'], 'service', '#ffffff', 'steps', '#c9a88f', 'crossing', '#ffffff', '#fbf7ef'],
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 15, ['match', ['get', 'k'], 'service', 2, 1], 19, ['match', ['get', 'k'], 'service', 12, 'steps', 5, 6]],
        'line-opacity': 0.95,
      },
    });
    m.addLayer({
      id: 'paths-edge', type: 'line', source: 'paths', minzoom: 16.5,
      filter: ['match', ['get', 'k'], ['path', 'sidewalk'], true, false],
      paint: { 'line-color': '#d9cdb8', 'line-width': 0.6, 'line-gap-width': ['interpolate', ['exponential', 1.6], ['zoom'], 16.5, 2, 19, 6] },
    });
    // stadium field (ground level)
    const isK = (k: string) => ['==', ['get', 'k'], k] as ExpressionSpecification;
    m.addLayer({ id: 'field-turf', type: 'fill', source: 'stadium', filter: isK('turf'), paint: { 'fill-color': '#3f8f3a' } });
    m.addLayer({ id: 'field-endzone', type: 'fill', source: 'stadium', filter: isK('endzone'), paint: { 'fill-color': '#b80000' } });
    m.addLayer({ id: 'field-logo-back', type: 'fill', source: 'stadium', filter: isK('logo-back'), paint: { 'fill-color': '#111111' } });
    m.addLayer({ id: 'field-logo', type: 'fill', source: 'stadium', filter: isK('logo'), paint: { 'fill-color': '#cc0000' } });
    m.addLayer({
      id: 'field-lines', type: 'line', source: 'stadium', filter: ['any', isK('yardline'), isK('outline')],
      paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 16, 0.6, 19, ['match', ['get', 'w'], 2, 3, 1.6]], 'line-opacity': 0.9 },
    });
    m.addLayer({
      id: 'parking-sel', type: 'line', source: 'ground', filter: ['==', ['get', 'id'], ''],
      paint: { 'line-color': '#6b4fa3', 'line-width': 3 },
    });
    m.addLayer({
      id: 'transit-routes', type: 'line', source: 'transit_shapes', layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2, 17, 5], 'line-opacity': 0.85 },
    });
    // 2D footprints (used in 2D mode and as a crisp base under 3D)
    m.addLayer({
      id: 'buildings-2d', type: 'fill', source: 'buildings', layout: { visibility: 'none' },
      paint: { 'fill-color': this.colorExpr(), 'fill-outline-color': '#9b8f80' },
    });
    m.addLayer({
      id: 'trees', type: 'fill-extrusion', source: 'trees', minzoom: 14,
      paint: {
        'fill-extrusion-color': '#7fae5e', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'],
        'fill-extrusion-opacity': 0.92,
      },
    });
    m.addLayer({
      id: 'buildings-3d', type: 'fill-extrusion', source: 'buildings',
      paint: {
        'fill-extrusion-color': this.colorExpr(),
        // campus buildings stop ROOF_BAND below their height; the lighter roof band layer sits on top
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.2, ['case', ['==', ['get', 'c'], 'context'], ['get', 'h'], ['max', 1, ['-', ['get', 'h'], ROOF_BAND]]]],
        'fill-extrusion-base': ['coalesce', ['get', 'b'], 0],
        'fill-extrusion-opacity': 1,
        'fill-extrusion-vertical-gradient': true,
      },
    });
    m.addLayer({
      id: 'buildings-roof', type: 'fill-extrusion', source: 'buildings', minzoom: 14.2,
      filter: ['all', ['!=', ['get', 'c'], 'context'], ['>', ['get', 'h'], ROOF_BAND + 1]],
      paint: {
        'fill-extrusion-color': this.colorExpr(undefined, true),
        'fill-extrusion-height': ['get', 'h'],
        'fill-extrusion-base': ['max', 1, ['-', ['get', 'h'], ROOF_BAND]],
        'fill-extrusion-vertical-gradient': false,
      },
    });
    m.addLayer({
      id: 'stadium-tiers', type: 'fill-extrusion', source: 'stadium', filter: isK('tier'), minzoom: 13,
      paint: {
        'fill-extrusion-color': ['case', ['>=', ['get', 'i'], 7], '#c4bdb2', ['match', ['%', ['get', 'i'], 3], 0, '#b30d0d', 1, '#2a2a2a', '#d23a3a']],
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.2, ['get', 'h']],
        'fill-extrusion-base': 0,
        'fill-extrusion-vertical-gradient': true,
      },
    });
    m.addLayer({
      id: 'field-text', type: 'symbol', source: 'stadium', minzoom: 16.4, filter: ['any', isK('endzone'), isK('number')],
      layout: {
        'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-rotate': ['get', 'rot'],
        'text-rotation-alignment': 'map', 'text-pitch-alignment': 'map', 'text-allow-overlap': true, 'text-ignore-placement': true,
        'text-size': ['interpolate', ['exponential', 2], ['zoom'], 16.4, ['match', ['get', 'k'], 'endzone', 7, 4], 19, ['match', ['get', 'k'], 'endzone', 44, 26]],
        'text-letter-spacing': 0.1,
      },
      paint: { 'text-color': '#ffffff' },
    });
    m.addLayer({
      id: 'housing-labels', type: 'symbol', source: 'housing_pts', minzoom: 14,
      layout: {
        'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10.5, 18, 13.5],
        'text-max-width': 8, 'text-variable-anchor': ['center', 'top', 'bottom'], 'text-radial-offset': 0.3, 'text-padding': 3,
      },
      paint: { 'text-color': '#24508f', 'text-halo-color': 'rgba(255,255,255,0.95)', 'text-halo-width': 1.8 },
    });
    m.addLayer({
      id: 'parking-labels', type: 'symbol', source: 'ground', minzoom: 15.6,
      filter: ['all', ['==', ['get', 'k'], 'parking'], ['any', ['has', 'ref'], ['has', 'n']]],
      layout: {
        'text-field': ['concat', 'P ', ['coalesce', ['get', 'ref'], ['get', 'n']]], 'text-font': ['Noto Sans Bold'], 'text-size': 11,
        'text-max-width': 9, 'text-padding': 4,
      },
      paint: { 'text-color': '#3f5f9e', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
    });
    // names of parks, fields, pools and courts (label points made at build time)
    m.addLayer({
      id: 'area-labels', type: 'symbol', source: 'ground', minzoom: 15.4,
      filter: ['all', ['==', ['get', 'k'], 'label'], ['any', ['!', ['has', 'small']], ['>=', ['zoom'], 17.2]]],
      layout: {
        'text-field': ['get', 'n'], 'text-font': ['Noto Sans Italic'], 'text-size': ['case', ['has', 'small'], 10.5, 12],
        'text-max-width': 8, 'text-padding': 3,
      },
      paint: { 'text-color': '#3f6b2a', 'text-halo-color': 'rgba(255,255,255,0.9)', 'text-halo-width': 1.4 },
    });
    m.addLayer({
      id: 'art', type: 'circle', source: 'art', minzoom: 15, layout: { visibility: 'none' },
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 3, 18, 6.5], 'circle-color': '#0f8b8d', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 },
    });
    m.addLayer({
      id: 'art-labels', type: 'symbol', source: 'art', minzoom: 16.5, layout: {
        visibility: 'none', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-max-width': 8,
      },
      paint: { 'text-color': '#0b5f61', 'text-halo-color': '#fff', 'text-halo-width': 1.4 },
    });
    m.addLayer({
      id: 'building-labels', type: 'symbol', source: 'labels', minzoom: 15.3,
      layout: {
        'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 15.3, 10.5, 18, 13.5],
        'text-max-width': 9, 'symbol-sort-key': ['-', 0, ['get', 'a']], 'text-padding': 4, 'text-variable-anchor': ['center', 'top', 'bottom'],
        'text-radial-offset': 0.4,
      },
      paint: { 'text-color': '#3a3530', 'text-halo-color': 'rgba(255,255,255,0.92)', 'text-halo-width': 1.6 },
    });
    m.addLayer({
      id: 'stops', type: 'circle', source: 'stops', minzoom: 13.5, layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 13.5, 2.5, 18, 7],
        'circle-color': ['case', ['boolean', ['feature-state', 'sel'], false], SCARLET, ['boolean', ['feature-state', 'hl'], false], '#1f5fbf', '#ffffff'],
        'circle-stroke-color': '#1f5fbf', 'circle-stroke-width': 2,
      },
    });
    m.addLayer({
      id: 'stop-labels', type: 'symbol', source: 'stops', minzoom: 17, layout: {
        visibility: 'none', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 8,
      },
      paint: { 'text-color': '#1f4f99', 'text-halo-color': '#fff', 'text-halo-width': 1.4 },
    });
    m.addLayer({
      id: 'facilities', type: 'circle', source: 'facilities', minzoom: 14, layout: { visibility: 'none' },
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 3, 18, 6], 'circle-color': '#6b4fa3', 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 },
    });
    m.addLayer({
      id: 'facility-labels', type: 'symbol', source: 'facilities', minzoom: 16.5, layout: {
        visibility: 'none', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-max-width': 8,
      },
      paint: { 'text-color': '#4d3780', 'text-halo-color': '#fff', 'text-halo-width': 1.4 },
    });
    m.addLayer({
      id: 'food', type: 'circle', source: 'food', minzoom: 11, layout: { visibility: 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3, 18, 6.5],
        'circle-color': ['match', ['get', 'g'], 'grocery', '#2f8f4e', 'shopping', '#3d6fb8', 'health', '#c0392b', 'services', '#6b4fa3', 'fun', '#b8860b', '#e08a1e'],
        'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5,
      },
    });
    m.addLayer({
      id: 'food-labels', type: 'symbol', source: 'food', minzoom: 15.5, layout: {
        visibility: 'none', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-max-width': 8,
      },
      paint: { 'text-color': '#8a4d00', 'text-halo-color': '#fff', 'text-halo-width': 1.4 },
    });
    // journey drawing
    m.addLayer({
      id: 'plan-ride-casing', type: 'line', source: 'plan', filter: ['==', ['get', 'k'], 'ride'],
      layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9 },
    });
    m.addLayer({
      id: 'plan-ride', type: 'line', source: 'plan', filter: ['==', ['get', 'k'], 'ride'],
      layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 5.5 },
    });
    // walking legs: blue dots on a soft white band, sized up when zoomed out so the route stays easy to spot
    m.addLayer({
      id: 'plan-walk-casing', type: 'line', source: 'plan', filter: ['==', ['get', 'k'], 'walk'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 7, 17, 10] },
    });
    m.addLayer({
      id: 'plan-walk', type: 'line', source: 'plan', filter: ['==', ['get', 'k'], 'walk'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#1f5fbf', 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 5, 17, 6], 'line-dasharray': [0.1, 1.6] },
    });
    m.addLayer({
      id: 'plan-points', type: 'circle', source: 'plan', filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': ['match', ['get', 'k'], 'origin', 8, 'destination', 8, 6],
        'circle-color': ['match', ['get', 'k'], 'origin', '#1f5fbf', 'destination', SCARLET, '#ffffff'],
        'circle-stroke-color': ['match', ['get', 'k'], 'origin', '#fff', 'destination', '#fff', '#1f5fbf'], 'circle-stroke-width': 2.5,
      },
    });
    m.addLayer({
      id: 'plan-labels', type: 'symbol', source: 'plan', filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'label']],
      layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-max-width': 10, 'text-allow-overlap': false },
      paint: { 'text-color': '#1d3d6e', 'text-halo-color': '#fff', 'text-halo-width': 1.6 },
    });

    this.bindEvents();
    // keep the campus centred in the part of the map not covered by the panel
    this.map.jumpTo({ center: CAMPUS_CENTER, padding: this.padding() });
    window.addEventListener('resize', () => this.refreshPadding());
    // start with the compact attribution collapsed (it is still one tap away via the (i) button)
    // MapLibre re-opens it each time a source adds attribution text (the 3D extras load later), which on a phone
    // covers a strip of the map, so keep closing it until the user opens it themselves.
    const attrib = this.map.getContainer().querySelector('.maplibregl-ctrl-attrib');
    let userOpened = false;
    attrib?.querySelector('.maplibregl-ctrl-attrib-button')?.addEventListener('click', () => { userOpened = true; });
    const collapse = () => { if (!userOpened) attrib?.classList.remove('maplibregl-compact-show'); };
    collapse();
    this.map.on('sourcedata', collapse);
    setTimeout(() => this.map.off('sourcedata', collapse), 30000);
    this.map.once('idle', () => this.onRendered());
    this.onReady();
  }

  /** Building colour by category; `roof` gives the lighter tone used for the roof band. */
  private colorExpr(dimmed?: Set<Category>, roof = false): ExpressionSpecification {
    const pairs: (string | ExpressionSpecification)[] = [];
    for (const [k, v] of Object.entries(CATEGORY_STYLE)) {
      const base = dimmed && dimmed.size && !dimmed.has(k as Category) && k !== 'context' ? '#ebe8e3' : v.color;
      pairs.push(k, roof ? lighten(base, 0.35) : base);
    }
    return [
      'case',
      ['boolean', ['feature-state', 'sel'], false], roof ? '#ff5a5a' : SCARLET,
      ['boolean', ['feature-state', 'hover'], false], roof ? '#fff8e6' : '#fff1cf',
      ['boolean', ['feature-state', 'related'], false], roof ? '#fbcaca' : '#f6a6a6',
      ['has', 'rc'], ['to-color', ['get', 'rc'], '#dcd8d1'],
      ['match', ['get', 'c'], ...pairs, '#dcd8d1'],
    ] as unknown as ExpressionSpecification;
  }

  /** Highlight only the given categories (empty set = all normal). */
  setCategoryFocus(cats: Set<Category>) {
    const e = this.colorExpr(cats);
    this.map.setPaintProperty('buildings-3d', 'fill-extrusion-color', e);
    this.map.setPaintProperty('buildings-roof', 'fill-extrusion-color', this.colorExpr(cats, true));
    this.map.setPaintProperty('buildings-2d', 'fill-color', e);
  }

  private bindEvents() {
    const m = this.map;
    const pick = (f: MapGeoJSONFeature | undefined): Selection | null => {
      if (!f) return null;
      const lid = f.layer.id;
      const p = f.properties as Record<string, string>;
      if (lid === 'stops') return { kind: 'stop', id: String(p.id) };
      if (lid === 'facilities') return { kind: 'facility', id: String(p.id) };
      if (lid === 'food') return { kind: 'food', id: String(p.id) };
      if (lid === 'housing-fill') return { kind: 'housing', id: String(p.id) };
      if (lid === 'art') return { kind: 'art', id: String(p.id) };
      if (lid === 'stadium-tiers') return { kind: 'building', id: String(p.id) };
      if (lid === 'parking-hit') return { kind: 'parking', id: String(p.id) };
      if (lid === 'buildings-3d' || lid === 'buildings-2d' || lid === 'buildings-roof') {
        if (p.c === 'context') return null;
        return { kind: 'building', id: String(p.id) };
      }
      return null;
    };
    // first match wins; context buildings are skipped so you can click "through" them
    const order = ['stops', 'art', 'facilities', 'food', 'stadium-tiers', 'buildings-roof', 'buildings-3d', 'buildings-2d', 'housing-fill', 'parking-hit'];
    const usable = (f: MapGeoJSONFeature) => !(f.layer.id.startsWith('buildings') && (f.properties as { c?: string }).c === 'context');
    const query = (pt: maplibregl.PointLike) => {
      const layers = order.filter((l) => m.getLayer(l) && m.getLayoutProperty(l, 'visibility') !== 'none');
      return m.queryRenderedFeatures(pt, { layers }).sort((a, b) => order.indexOf(a.layer.id) - order.indexOf(b.layer.id)).find(usable);
    };
    m.on('click', (e) => {
      this.onSelect(pick(query(e.point)) ?? { kind: 'point', id: `${e.lngLat.lng},${e.lngLat.lat}`, lonlat: [e.lngLat.lng, e.lngLat.lat] });
    });
    m.on('mousemove', (e) => {
      const f = query(e.point);
      m.getCanvas().style.cursor = f ? 'pointer' : '';
      const id = f && f.layer.id.startsWith('buildings') ? String((f.properties as { id: string }).id) : null;
      if (id !== this.hoverBuilding) {
        if (this.hoverBuilding) m.setFeatureState({ source: 'buildings', id: this.hoverBuilding }, { hover: false });
        if (id) m.setFeatureState({ source: 'buildings', id }, { hover: true });
        this.hoverBuilding = id;
      }
    });
  }

  setLabels(points: { n: string; ll: LngLat; a: number }[]) {
    (this.map.getSource('labels') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: points.map((p) => ({ type: 'Feature', properties: { n: p.n, a: p.a }, geometry: { type: 'Point', coordinates: p.ll } })),
    });
  }

  setPointSource(id: 'stops' | 'facilities' | 'food', pts: { id: string; n: string; ll: LngLat; g?: string }[]) {
    (this.map.getSource(id) as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: pts.map((p) => ({ type: 'Feature', id: undefined, properties: { id: p.id, n: p.n, g: p.g ?? '' }, geometry: { type: 'Point', coordinates: p.ll } })),
    });
  }

  setLayerGroupVisible(group: 'stops' | 'facilities' | 'food' | 'routes' | 'trees' | 'labels' | 'art' | 'parking', on: boolean) {
    const ids = {
      stops: ['stops', 'stop-labels'], facilities: ['facilities', 'facility-labels'], food: ['food', 'food-labels'], routes: ['transit-routes'],
      trees: ['trees'], labels: ['building-labels', 'housing-labels', 'area-labels'], art: ['art', 'art-labels'], parking: ['parking-labels'],
    }[group];
    if (group === 'trees') {
      // while the live layer is on it draws nicer rounded trees, so the flat extrusions stay hidden
      this.treesOn = on;
      this.fun?.setTrees(on && this.liveOn);
      on = on && !(this.fun && this.liveOn);
    }
    for (const id of ids) if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  }

  private treesOn = true;
  private liveOn = false;

  setHousingPoints(pts: { id: string; n: string; ll: LngLat }[]) {
    (this.map.getSource('housing_pts') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection', features: pts.map((p) => ({ type: 'Feature', properties: { id: p.id, n: p.n }, geometry: { type: 'Point', coordinates: p.ll } })),
    });
  }

  setArt(pts: { id: string; n: string; ll: LngLat }[]) {
    (this.map.getSource('art') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection', features: pts.map((p) => ({ type: 'Feature', properties: { id: p.id, n: p.n }, geometry: { type: 'Point', coordinates: p.ll } })),
    });
  }

  selectParking(id: string | null) {
    this.map.setFilter('parking-sel', ['==', ['get', 'id'], id ?? '']);
  }

  // ---------------------------------------------------------------- live campus (Three.js, lazy)
  private fun: import('./FunLayer').FunLayer | null = null;
  private funLoading: Promise<void> | null = null;

  /**
   * show3d: draw the Three.js models (bridges, rounded trees, statues, stadium extras) — on whenever the map is in 3D.
   * moving: animate cars and people on top of that.
   */
  async setLiveCampus(show3d: boolean, moving: boolean, base: string) {
    const on = show3d;
    if (on && !this.fun) {
      this.funLoading ??= (async () => {
        const [{ createFunLayer }, data] = await Promise.all([import('./FunLayer'), fetch(`${base}fun.json`).then((r) => r.json())]);
        const lite = window.innerWidth < 760 || (navigator.hardwareConcurrency ?? 8) <= 4;
        this.fun = createFunLayer(this.map, data, { lite });
        this.map.addLayer(this.fun, 'field-text');
      })();
      await this.funLoading;
    }
    this.liveOn = on;
    if (this.fun) {
      this.fun.setMoving(on && moving);
      this.map.setLayoutProperty(this.fun.id, 'visibility', on ? 'visible' : 'none');
    }
    this.setLayerGroupVisible('trees', this.treesOn);
  }

  setRouteColors(colors: Record<string, string>, only?: string | null) {
    const pairs: string[] = [];
    for (const [k, v] of Object.entries(colors)) pairs.push(k, v);
    this.map.setPaintProperty('transit-routes', 'line-color', ['match', ['get', 'route'], ...pairs, '#888'] as unknown as ExpressionSpecification);
    this.map.setFilter('transit-routes', only ? ['==', ['get', 'route'], only] : null);
    this.map.setPaintProperty('transit-routes', 'line-width', ['interpolate', ['linear'], ['zoom'], 12, only ? 4 : 2, 17, only ? 8 : 5]);
  }

  highlightStops(ids: string[], selected?: string | null) {
    const src = this.map.getSource('stops') as GeoJSONSource;
    if (!src) return;
    this.map.removeFeatureState({ source: 'stops' });
    for (const id of ids) this.map.setFeatureState({ source: 'stops', id }, { hl: true });
    if (selected) this.map.setFeatureState({ source: 'stops', id: selected }, { sel: true });
  }

  selectBuilding(id: string | null, related: string[] = []) {
    const m = this.map;
    m.removeFeatureState({ source: 'buildings' });
    this.hoverBuilding = null;
    this.selectedBuilding = id;
    for (const r of related) m.setFeatureState({ source: 'buildings', id: r }, { related: true });
    if (id) m.setFeatureState({ source: 'buildings', id }, { sel: true });
  }

  selectHousingArea(id: string | null) {
    this.map.removeFeatureState({ source: 'housing_areas' });
    if (id) this.map.setFeatureState({ source: 'housing_areas', id }, { sel: true });
  }

  get selected() { return this.selectedBuilding; }

  private uiHidden = false;
  private orbitRaf = 0;
  onOrbitStop: () => void = () => {};

  setUiHidden(hidden: boolean) {
    this.uiHidden = hidden;
    this.map.easeTo({ padding: this.padding(), duration: 600 });
  }

  /** Slow cinematic rotation around the current centre; stops as soon as the user touches the map. */
  startOrbit() {
    this.stopOrbit();
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      this.map.setBearing(this.map.getBearing() + dt * 4);
      this.orbitRaf = requestAnimationFrame(tick);
    };
    if (this.map.getPitch() < 40 && this.is3D) this.map.easeTo({ pitch: 60, duration: 800 });
    this.orbitRaf = requestAnimationFrame(tick);
    const stop = () => { this.stopOrbit(); this.onOrbitStop(); };
    this.map.once('mousedown', stop);
    this.map.once('touchstart', stop);
    this.map.once('wheel', stop);
  }

  stopOrbit() {
    if (this.orbitRaf) cancelAnimationFrame(this.orbitRaf);
    this.orbitRaf = 0;
  }

  padding() {
    if (this.uiHidden) return { top: 0, bottom: 0, left: 0, right: 0 };
    const mobile = window.innerWidth < 760;
    return mobile ? { top: 70, bottom: Math.round(window.innerHeight * 0.52), left: 20, right: 20 } : { top: 60, bottom: 40, left: 420, right: 60 };
  }

  // The panel area is kept as persistent map padding (set at load and on resize); MapLibre adds any
  // per-call padding on top of it, so camera moves only add a small margin.
  flyToBounds(b: [number, number, number, number], maxZoom = 17.7) {
    // fitBounds with a pitch option is very conservative (zooms far out), so compute a top-down fit and tilt after.
    const cam = this.map.cameraForBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 50 });
    if (!cam) return;
    const zoom = Math.min(maxZoom, (cam.zoom ?? 16) - (this.is3D ? 0.35 : 0));
    this.map.flyTo({ center: cam.center, zoom, pitch: this.is3D ? 55 : 0, bearing: this.map.getBearing(), duration: 1400, essential: true });
  }

  flyTo(ll: LngLat, zoom = 17.5) {
    this.map.flyTo({ center: ll, zoom, pitch: this.is3D ? 55 : 0, duration: 1400, essential: true });
  }

  refreshPadding() { this.map.setPadding(this.padding()); }

  setPin(ll: LngLat | null) {
    this.pinMarker?.remove();
    this.pinMarker = null;
    if (ll) this.pinMarker = new maplibregl.Marker({ color: SCARLET }).setLngLat(ll).addTo(this.map);
  }

  set3D(on: boolean) {
    this.is3D = on;
    const m = this.map;
    m.setLayoutProperty('buildings-3d', 'visibility', on ? 'visible' : 'none');
    m.setLayoutProperty('buildings-roof', 'visibility', on ? 'visible' : 'none');
    m.setLayoutProperty('trees', 'visibility', on ? 'visible' : 'none');
    m.setLayoutProperty('buildings-2d', 'visibility', on ? 'none' : 'visible');
    m.easeTo({ pitch: on ? 55 : 0, bearing: on ? m.getBearing() || -28 : 0, duration: 900 });
    if (!on) m.dragRotate.disable(); else m.dragRotate.enable();
  }

  resetView() {
    this.map.flyTo({ center: CAMPUS_CENTER, zoom: 15.6, pitch: this.is3D ? 58 : 0, bearing: this.is3D ? -28 : 0, duration: 1500 });
  }

  setDiningGroups(groups: DiningGroup[], onClick: (g: DiningGroup) => void, visible: boolean) {
    for (const mk of this.diningMarkers) mk.remove();
    this.diningMarkers = [];
    if (!visible) return;
    for (const g of groups) {
      const el = document.createElement('button');
      el.className = 'dine-pin';
      el.setAttribute('aria-label', `${g.title}: ${g.count} dining ${g.count === 1 ? 'outlet' : 'outlets'}`);
      const badges = g.outlets.slice(0, 3).map((o) => `<span class="dine-badge" data-cat="${o.category}">${o.initials}</span>`).join('');
      el.innerHTML = `<span class="dine-head">${badges}${g.count > 3 ? `<span class="dine-more">+${g.count - 3}</span>` : ''}</span><span class="dine-stem"></span>`;
      el.addEventListener('click', (ev) => { ev.stopPropagation(); onClick(g); });
      const mk = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(g.lonlat).addTo(this.map);
      this.diningMarkers.push(mk);
    }
    this.updateDiningScale();
    this.map.off('zoom', this.updateDiningScale);
    this.map.on('zoom', this.updateDiningScale);
  }

  private updateDiningScale = () => {
    const z = this.map.getZoom();
    for (const mk of this.diningMarkers) {
      const el = mk.getElement();
      el.style.display = z < 14 ? 'none' : '';
      el.classList.toggle('compact', z < 16);
    }
  };

  drawPlan(d: PlanDrawing | null) {
    if (!this.map.getSource('plan')) return; // not loaded yet
    const feats: GeoJSON.Feature[] = [];
    if (d) {
      for (const w of d.walk) if (w.length > 1) feats.push({ type: 'Feature', properties: { k: 'walk' }, geometry: { type: 'LineString', coordinates: w } });
      for (const r of d.rides) if (r.coords.length > 1) feats.push({ type: 'Feature', properties: { k: 'ride', color: r.color }, geometry: { type: 'LineString', coordinates: r.coords } });
      for (const p of d.points) feats.push({ type: 'Feature', properties: { k: p.kind, ...(p.label ? { label: p.label } : {}) }, geometry: { type: 'Point', coordinates: p.lonlat } });
    }
    (this.map.getSource('plan') as GeoJSONSource).setData({ type: 'FeatureCollection', features: feats });
    if (d) {
      const all = [...d.walk.flat(), ...d.rides.flatMap((r) => r.coords), ...d.points.map((p) => p.lonlat)];
      if (all.length) {
        const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const c of all) { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); }
        this.flyToBounds(b, 17);
      }
    }
  }
}
