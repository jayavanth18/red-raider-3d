import type { DayKey, HoursPeriod, Notice } from './types';
import { fmtHM, hmToSecs, lubbockNow } from './time';

export const DAY_KEYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_LABEL: Record<DayKey, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

export interface OpenState { state: 'open' | 'closed' | 'unknown'; text: string }

/** Open/closed right now according to the published *regular* weekly hours (dated notices are shown separately). */
export function openNow(hours: HoursPeriod[] | null, notices: Notice[] = []): OpenState {
  const now = lubbockNow();
  const active = notices.find((n) => n.from <= now.iso && now.iso <= n.to && /closed/i.test(n.text) && /all/i.test(n.text));
  if (active) return { state: 'closed', text: 'Closed (holiday notice)' };
  if (!hours || !hours.length) return { state: 'unknown', text: 'Hours not published' };
  const day = DAY_KEYS[now.weekday];
  let nextOpen: string | null = null;
  for (const p of hours) {
    const v = p.week[day];
    if (Array.isArray(v)) {
      const o = hmToSecs(v[0]), c = hmToSecs(v[1]);
      const close = c <= o ? c + 86400 : c;
      if (now.seconds >= o && now.seconds < close) return { state: 'open', text: `Open until ${fmtHM(v[1])}${p.label ? ` (${p.label.toLowerCase()})` : ''}` };
      if (now.seconds < o && (!nextOpen || v[0] < nextOpen)) nextOpen = v[0];
    }
  }
  return { state: 'closed', text: nextOpen ? `Closed · opens ${fmtHM(nextOpen)}` : 'Closed today' };
}

/** Whether regular hours say a place is open on a weekday (0=Mon) at a time (seconds after midnight). null = no hours. */
export function openAt(hours: HoursPeriod[] | null, weekday: number, secs: number): boolean | null {
  if (!hours || !hours.length) return null;
  const v0 = DAY_KEYS[weekday];
  for (const p of hours) {
    const v = p.week[v0];
    if (!Array.isArray(v)) continue;
    const o = hmToSecs(v[0]), c = hmToSecs(v[1]);
    if (secs >= o && secs < (c <= o ? c + 86400 : c)) return true;
  }
  return false;
}

export function activeNotices(notices: Notice[]): Notice[] {
  const now = lubbockNow();
  return notices.filter((n) => n.from <= now.iso && now.iso <= n.to);
}
