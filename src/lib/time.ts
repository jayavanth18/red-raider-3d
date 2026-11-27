// All schedule logic runs in Lubbock local time (America/Chicago), regardless of the visitor's own time zone.
export const TZ = 'America/Chicago';

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short',
});

export interface LocalNow { ymd: string; iso: string; seconds: number; weekday: number }

/** Current Lubbock date (YYYYMMDD and YYYY-MM-DD), seconds after local midnight, weekday 0=Mon..6=Sun. */
export function lubbockNow(d = new Date()): LocalNow {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
  const hour = p.hour === '24' ? 0 : Number(p.hour);
  const ymd = `${p.year}${p.month}${p.day}`;
  const wk = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday);
  return { ymd, iso: `${p.year}-${p.month}-${p.day}`, seconds: hour * 3600 + Number(p.minute) * 60, weekday: wk };
}

export function isoToYmd(iso: string): string { return iso.replaceAll('-', ''); }
export function ymdToIso(ymd: string): string { return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`; }

/** Weekday (0=Mon..6=Sun) of a calendar date, computed in UTC so it never shifts with the viewer's timezone. */
export function weekdayOf(ymd: string): number {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8)));
  return (d.getUTCDay() + 6) % 7;
}

export function addDays(ymd: string, n: number): string {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8) + n));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function prettyDate(ymd: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }): string {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8), 12));
  return d.toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

/** GTFS seconds (may exceed 24h) -> "7:05 PM" (+ "next day" marker if >= 24h). */
export function fmtSecs(s: number): string {
  const extra = s >= 86400 ? ' (+1 day)' : '';
  s = s % 86400;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ap}${extra}`;
}

export function fmtHM(hm: string): string {
  if (hm === '24:00') return 'midnight';
  const [h, m] = hm.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}${ap}` : `${h12}${ap}`;
}

export function fmtDuration(sec: number): string {
  const m = Math.max(1, Math.round(sec / 60));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Distance in miles (US) with metres/km in brackets for international students. */
export function fmtDistance(m: number): string {
  const mi = m / 1609.344;
  const metric = m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
  const imperial = mi < 0.1 ? `${Math.round(m * 3.28084 / 10) * 10} ft` : `${mi.toFixed(mi < 10 ? 2 : 1)} mi`;
  return `${imperial} (${metric})`;
}

export function hmToSecs(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  return h * 3600 + m * 60;
}
