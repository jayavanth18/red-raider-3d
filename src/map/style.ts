import type { StyleSpecification } from 'maplibre-gl';
import type { Category } from '../lib/types';

/** Building colours by category (sandstone campus palette, TTU scarlet reserved for selection). */
export const CATEGORY_STYLE: Record<Category, { color: string; label: string }> = {
  academic: { color: '#e3cfa8', label: 'Academic' },
  residence: { color: '#d39a74', label: 'Residence halls' },
  library: { color: '#c7b3e0', label: 'Libraries' },
  student_life: { color: '#f0bd62', label: 'Student life & dining' },
  athletics: { color: '#9cc0d8', label: 'Athletics' },
  health: { color: '#a9d3b0', label: 'Health' },
  research: { color: '#c6cf98', label: 'Research & agriculture' },
  admin: { color: '#d8c4c4', label: 'Administration' },
  services: { color: '#bdb8b0', label: 'Campus services' },
  parking: { color: '#9aa0a8', label: 'Parking garages' },
  offcampus_housing: { color: '#a9c3e8', label: 'Off-campus student housing' },
  context: { color: '#dcd8d1', label: 'Other buildings' },
};

export const SCARLET = '#cc0000';

const OFM = 'https://tiles.openfreemap.org';

export function baseStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      openmaptiles: { type: 'vector', url: `${OFM}/planet` },
    },
    sky: {
      'sky-color': '#b9d3ea',
      'horizon-color': '#eef3f6',
      'fog-color': '#f2efe9',
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.6,
      'fog-ground-blend': 0.85,
    },
    light: { anchor: 'map', position: [1.4, 215, 35], color: '#ffffff', intensity: 0.45 },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#f1ede4' } },
      {
        id: 'base-landcover', type: 'fill', source: 'openmaptiles', 'source-layer': 'landcover',
        paint: { 'fill-color': ['match', ['get', 'class'], ['grass'], '#dfe8c9', ['wood'], '#cfe0bd', ['farmland'], '#ebe6d3', ['sand'], '#efe4c8', '#e6e6d6'], 'fill-opacity': 0.7 },
      },
      {
        id: 'base-landuse', type: 'fill', source: 'openmaptiles', 'source-layer': 'landuse',
        paint: { 'fill-color': ['match', ['get', 'class'], ['residential', 'suburb', 'neighbourhood'], '#ece7de', ['commercial', 'retail'], '#efe3dc', ['industrial', 'railway'], '#e6e1e3', ['school', 'university', 'college', 'hospital'], '#f3e9d8', ['stadium', 'pitch'], '#dceccb', '#ece8df'], 'fill-opacity': 0.8 },
      },
      { id: 'base-park', type: 'fill', source: 'openmaptiles', 'source-layer': 'park', paint: { 'fill-color': '#d7e8c2', 'fill-opacity': 0.8 } },
      { id: 'base-water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': '#a9cfe8' } },
      {
        id: 'base-road-casing', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation',
        filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#d4cdc1',
          'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 12, ['match', ['get', 'class'], ['motorway', 'trunk'], 3, ['primary', 'secondary'], 2.4, 1], 18, ['match', ['get', 'class'], ['motorway', 'trunk'], 34, ['primary', 'secondary'], 26, ['tertiary', 'minor'], 18, 10]],
        },
      },
      {
        id: 'base-road', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation',
        filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#f6dcae', ['primary', 'secondary'], '#fbf3e1', '#ffffff'],
          'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 12, ['match', ['get', 'class'], ['motorway', 'trunk'], 2, ['primary', 'secondary'], 1.6, 0.6], 18, ['match', ['get', 'class'], ['motorway', 'trunk'], 30, ['primary', 'secondary'], 22, ['tertiary', 'minor'], 15, 8]],
        },
      },
      {
        id: 'base-rail', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation',
        filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': '#b9b3ab', 'line-width': 1.2, 'line-dasharray': [3, 2] },
      },
      {
        id: 'base-road-label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', minzoom: 14,
        filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'], true, false],
        layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-max-angle': 30 },
        paint: { 'text-color': '#6f6a62', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 },
      },
      {
        id: 'base-place-label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', maxzoom: 15,
        filter: ['match', ['get', 'class'], ['city', 'town', 'suburb', 'neighbourhood'], true, false],
        layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': ['match', ['get', 'class'], 'city', 16, 12] },
        paint: { 'text-color': '#7a746b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
      },
    ],
  };
}
