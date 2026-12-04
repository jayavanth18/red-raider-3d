import type { LngLat } from './types';

/** One class (or any weekly thing: work shift, gym, lab). Stored only in this browser. */
export interface ClassItem {
  id: string;
  title: string;
  /** Building id (OSM way/relation id used across the app). */
  b: string;
  room?: string;
  /** 0 = Monday … 6 = Sunday, same as lubbockNow().weekday */
  days: number[];
  /** "HH:MM", 24-hour */
  start: string;
  end: string;
}

export interface HomeSpot { label: string; ll: LngLat }

export interface Schedule { v: 1; classes: ClassItem[]; home: HomeSpot | null }

const KEY = 'rr3d.schedule.v1';
export const EMPTY: Schedule = { v: 1, classes: [], home: null };
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_LETTER = ['M', 'T', 'W', 'R', 'F', 'S', 'U'];

const isTime = (s: unknown) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

function clean(raw: unknown): ClassItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((c): c is ClassItem => !!c && typeof c.title === 'string' && typeof c.b === 'string'
    && Array.isArray(c.days) && isTime(c.start) && isTime(c.end))
    .map((c) => ({
      id: typeof c.id === 'string' ? c.id : Math.random().toString(36).slice(2, 9),
      title: c.title.slice(0, 60), b: c.b, room: typeof c.room === 'string' ? c.room.slice(0, 20) : undefined,
      days: [...new Set(c.days.filter((x) => Number.isInteger(x) && x >= 0 && x < 7))].sort(), start: c.start, end: c.end,
    }))
    .filter((c) => c.days.length > 0 && c.end > c.start)
    .slice(0, 40);
}

export function loadSchedule(): Schedule {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!s) return EMPTY;
    const home = s.home && typeof s.home.label === 'string' && Array.isArray(s.home.ll) && s.home.ll.length === 2 && s.home.ll.every(Number.isFinite) ?{ label: s.home.label, ll: s.home.ll as LngLat } : null;
    return { v: 1, classes: clean(s.classes), home };
  } catch { return EMPTY; }
}

export function saveSchedule(s: Schedule) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode or storage full: keep it in memory */ }
}

/** Share link payload: classes only. Home is never put in a link. */
export function encodeShare(classes: ClassItem[]): string {
  const compact = classes.map((c) => [c.title, c.b, c.room ?? '', c.days.join(''), c.start, c.end]);
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(compact))));
  return b64.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function decodeShare(s: string): ClassItem[] {
  try {
    const json = decodeURIComponent(escape(atob(s.replaceAll('-', '+').replaceAll('_', '/'))));
    const arr = JSON.parse(json) as [string, string, string, string, string, string][];
    return clean(arr.map((a, i) => ({ id: `s${i}`, title: a[0], b: a[1], room: a[2] || undefined, days: String(a[3]).split('').map(Number), start: a[4], end: a[5] })));
  } catch { return []; }
}

export const hmToMin = (hm: string) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
