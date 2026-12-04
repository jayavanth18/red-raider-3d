export type LngLat = [number, number];

export type Category =
  | 'academic' | 'residence' | 'library' | 'athletics' | 'student_life' | 'health' | 'services'
  | 'parking' | 'research' | 'admin' | 'offcampus_housing' | 'context';

export interface BuildingInfo {
  id: string;
  name: string;
  osm_name?: string;
  category: Category;
  on_campus?: boolean;
  housing_id?: string;
  center: LngLat;
  bbox: [number, number, number, number];
  area_m2: number;
  height_m: number;
  height_source: 'verified' | 'lidar' | 'osm_height' | 'floors' | 'placeholder' | 'modelled';
  height_top_m?: number;
  height_note: string;
  levels?: number;
  levels_source?: string;
  roof_shape?: string;
  roof_colour?: string;
  official_number?: string;
  official_number_confidence?: 'verified' | 'high' | 'medium';
  address?: string;
  website?: string;
  wikipedia?: string;
  operator?: string;
  building_type?: string;
  aliases?: string[];
  description?: string;
  override_source?: string;
  is_part?: boolean;
  about?: string[]; // hand-checked facts (data/curated/building_overrides.json), from about_source
  about_source?: string;
  opening_hours?: string; // OSM tag, may be outdated
}

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export interface HoursPeriod {
  label: string | null;
  week: Partial<Record<DayKey, [string, string] | null | { raw: string }>>;
}

export interface Outlet {
  id: string;
  name: string;
  brand?: string;
  host: string;
  category: string;
  area?: string;
  info_url?: string;
  menu_url?: string;
  brand_url?: string;
  featured: string[];
  concepts?: { name: string; note: string; floor?: string }[];
  note?: string;
  floor?: string | null;
  floor_source?: string;
  prices?: { source: string; label: string; items: [string, string][] };
  building: string | null;
  building_name: string | null;
  location_status: 'verified' | 'verified-nearby' | 'needs-review';
  lonlat: LngLat | null;
  hours: HoursPeriod[] | null;
  hours_notes: string[];
  hours_source: string | null;
  directory_source: string;
  collected: string;
}

export interface DiningData {
  collected: string;
  sources: Record<string, string>;
  outlets: Outlet[];
  by_building: Record<string, string[]>;
}

export interface HousingProperty {
  id: string;
  name: string;
  address: string | null;
  address_source?: string;
  osm: string | null;
  location_match: string | null;
  ttu_listed: boolean;
  ttu_url?: string;
  website?: string;
  note?: string;
  lonlat: LngLat | null;
  bbox?: [number, number, number, number];
  nearest_stops?: { stop: string; name: string; straight_m: number }[];
  nearest_campus_building?: { id: string; name: string; straight_m: number } | null;
  buildings_3d?: number;
}

export interface HousingData {
  collected: string;
  source: string;
  properties: HousingProperty[];
}

export interface Place {
  t: 'building' | 'dining' | 'concept' | 'housing' | 'stop' | 'facility' | 'food';
  id: string;
  n: string;
  s: string;
  ll: LngLat;
  b?: string | null;
  k?: string;
}

export interface Facility {
  id: string;
  name: string;
  kind: string;
  lonlat: LngLat;
  ref?: string;
  access?: string;
  about?: string[];
  about_source?: string;
  website?: string;
  map_note?: string;
  opening_hours?: string;
}

export type NearbyGroup = 'food' | 'grocery' | 'shopping' | 'health' | 'services' | 'fun';
/** An off-campus place from OpenStreetMap (food, stores, services), with reachability computed at build time. */
export interface FoodOSM {
  id: string;
  name: string;
  group: NearbyGroup;
  kind: string;
  cuisine?: string;
  lonlat: LngLat;
  address?: string;
  website?: string;
  opening_hours?: string;
  straight_m: number;
  walk_m?: number | null; // from the Student Union along the walking network; null when outside it
  stop: { id: string; name: string; straight_m: number };
  routes: string[]; // Citibus routes from a campus stop to a stop within 450 m, no transfer
}

export interface Notice { from: string; to: string; text: string; url: string }

export interface RaiderRide {
  verified: string;
  source: string;
  name: string;
  summary: string;
  hours: string;
  season: string;
  how_to: string[];
  requirements: string;
  vehicles: string;
  contact: { phone: string; email: string; office: string };
  links: { label: string; url: string }[];
}

// ---------------- transit
export interface Service {
  id: string;
  name: string;
  days: number[]; // mon..sun
  start: string; // YYYYMMDD
  end: string;
  add: string[];
  remove: string[];
  holidays: Record<string, string>;
}
export interface Route { id: string; short: string; long: string; color: string; text: string; url: string | null; type: number }
export interface Stop { id: string; n: string; lat: number; lon: number; code?: string; wc?: number }
export interface Pattern { r: string; d: number; h: string; sh: string; s: number[]; np?: number[]; nd?: number[] }
export interface Trip { p: number; sv: number; dep: number[]; arr?: number[]; id: string }
export interface TransitData {
  meta: {
    agency: string; agency_url: string; agency_phone: string; timezone: string; feed_url: string; downloaded_at: string;
    feed_publisher: string; feed_version: string; feed_start: string; feed_end: string; license: string | null;
    counts: Record<string, number>;
  };
  services: Service[];
  routes: Route[];
  stops: Stop[];
  patterns: Pattern[];
  trips: Trip[];
  transfers: [number, number, number, number | null][];
  fares: { route: string; price: string; currency: string }[];
}

export interface WalkGraph {
  nodes: number[];
  edges: number[];
  geom: number[];
  kinds: string[];
  speed_mps: number;
}

export interface Selection {
  kind: 'building' | 'outlet' | 'housing' | 'stop' | 'facility' | 'food' | 'route' | 'point' | 'art' | 'parking';
  id: string;
  lonlat?: LngLat;
  label?: string;
}

/** An origin or destination for directions. */
export interface Endpoint {
  label: string;
  lonlat: LngLat;
  ref?: Selection;
}
