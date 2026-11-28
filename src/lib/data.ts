import type {
  BuildingInfo, DiningData, Facility, FoodOSM, HousingData, Notice, Place, RaiderRide, TransitData, WalkGraph,
} from './types';
import { Transit } from './transit';
import { WalkRouter } from './walk';
import { buildIndex, type Indexed } from './search';

export const DATA_BASE = `${import.meta.env.BASE_URL}data/`;

export interface ParkingLot {
  id: string; name: string | null; ref: string | null; kind: 'surface' | 'garage'; access: string | null; fee: string | null;
  capacity: string | null; operator: string | null; on_campus: boolean; lonlat: [number, number]; bbox: [number, number, number, number]; area_m2: number;
}
export interface ArtItem { id: string; name: string; type: string | null; artist: string | null; lonlat: [number, number] }

export interface AppData {
  parking: { official_maps: string; lots: ParkingLot[] };
  art: ArtItem[];
  buildings: Record<string, BuildingInfo>;
  dining: DiningData;
  housing: HousingData;
  places: Place[];
  index: Indexed[];
  facilities: Facility[];
  food: FoodOSM[];
  notices: Notice[];
  raiderRide: RaiderRide;
  transit: Transit | null;
  transitError?: string;
  walk: WalkRouter;
  shapes: Map<string, [number, number][]>; // shape id -> coords
}

async function j<T>(file: string): Promise<T> {
  const r = await fetch(`${DATA_BASE}${file}`);
  if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

export async function loadAll(): Promise<AppData> {
  const [parking, artData] = await Promise.all([
    j<{ official_maps: string; lots: ParkingLot[] }>('parking.json').catch(() => ({ official_maps: '', lots: [] })),
    j<{ items: ArtItem[] }>('art.json').catch(() => ({ items: [] as ArtItem[] })),
  ]);
  const [buildings, dining, housing, basePlaces, fac, notices, raiderRide, walk] = await Promise.all([
    j<Record<string, BuildingInfo>>('buildings_info.json'),
    j<DiningData>('dining.json'),
    j<HousingData>('housing.json'),
    j<Place[]>('places.json'),
    j<{ facilities: Facility[]; nearby_food: FoodOSM[] }>('facilities.json'),
    j<{ dining: Notice[] }>('notices.json'),
    j<RaiderRide>('raider_ride.json'),
    j<WalkGraph>('walk_graph.json'),
  ]);
  let transit: Transit | null = null;
  let transitError: string | undefined;
  const shapes = new Map<string, [number, number][]>();
  try {
    const [td, sh] = await Promise.all([
      j<TransitData>('transit.json'),
      j<GeoJSON.FeatureCollection<GeoJSON.LineString, { route: string; shape: string }>>('transit_shapes.geojson'),
    ]);
    transit = new Transit(td, walk.speed_mps);
    for (const f of sh.features) shapes.set(f.properties.shape, f.geometry.coordinates as [number, number][]);
  } catch (e) {
    transitError = String(e);
  }
  const places: Place[] = [
    ...basePlaces,
    ...parking.lots.filter((l) => l.name || l.ref).map((l): Place => ({ t: 'facility', id: `parking:${l.id}`, n: l.name ?? `Lot ${l.ref}`, s: l.kind === 'garage' ? 'Parking garage' : 'Parking lot', ll: l.lonlat, k: `parking ${l.ref ?? ''}` })),
    ...artData.items.map((a): Place => ({ t: 'facility', id: `art:${a.id}`, n: a.name, s: `Public art · ${a.type ?? 'artwork'}`, ll: a.lonlat, k: 'art statue sculpture landmark' })),
  ];
  return {
    parking, art: artData.items,
    buildings, dining, housing, places, index: buildIndex(places), facilities: fac.facilities, food: fac.nearby_food,
    notices: notices.dining, raiderRide, transit, transitError, walk: new WalkRouter(walk), shapes,
  };
}
