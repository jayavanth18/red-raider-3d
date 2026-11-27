import type { ReactNode } from 'react';
import type { HoursPeriod, Notice } from '../lib/types';
import { DAY_KEYS, DAY_LABEL, openNow } from '../lib/hours';
import { fmtHM, lubbockNow } from '../lib/time';

export function Ext({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="sec">
      <div className="sec-head"><h3>{title}</h3>{aside}</div>
      {children}
    </section>
  );
}

export function Chip({ children, tone = 'default', title }: { children: ReactNode; tone?: 'default' | 'good' | 'warn' | 'bad' | 'info' | 'muted'; title?: string }) {
  return <span className={`chip chip-${tone}`} title={title}>{children}</span>;
}

export function Back({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) {
  return <button className="back" onClick={onClick} aria-label={label}>‹ {label}</button>;
}

const CAT_COLORS: Record<string, string> = {
  'Food hall': '#b5442f', 'Chicken': '#c0392b', 'Coffee & bakery': '#7a4b2a', 'Sandwiches & deli': '#2f7d4f', 'Pizza & Italian': '#b8860b',
  'Mexican': '#d35400', 'BBQ': '#6e2c00', 'Smoothies & bowls': '#8e44ad', 'Grab & go / market': '#2c6e91', 'All-you-care-to-eat': '#a93226',
  'Grill & burgers': '#935116', 'Mobile-order only': '#34495e', 'Catering': '#5d6d7e',
};
export const catColor = (c: string) => CAT_COLORS[c] ?? '#6b5b4b';

export function initials(name: string) {
  const w = name.replace(/[^A-Za-z0-9' &-]/g, '').replace(/^The /, '').split(/[\s-]+/).filter(Boolean);
  if (/^\d/.test(w[0] ?? '')) return w[0].slice(0, 3);
  return (w.length === 1 ? w[0].slice(0, 2) : w.slice(0, 2).map((x) => x[0]).join('')).toUpperCase();
}

/** Text logo fallback: official brand logos are not redistributed (trademarks); we show a clean monogram instead. */
export function Monogram({ name, category, size = 40 }: { name: string; category: string; size?: number }) {
  return (
    <span className="mono" style={{ background: catColor(category), width: size, height: size, fontSize: size * 0.36 }} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function OpenBadge({ hours, notices }: { hours: HoursPeriod[] | null; notices: Notice[] }) {
  const s = openNow(hours, notices);
  return <Chip tone={s.state === 'open' ? 'good' : s.state === 'closed' ? 'bad' : 'muted'}>{s.text}</Chip>;
}

export function HoursTable({ hours }: { hours: HoursPeriod[] }) {
  const today = DAY_KEYS[lubbockNow().weekday];
  return (
    <div className="hours">
      {hours.map((p, i) => (
        <table key={i}>
          {p.label && <caption>{p.label}</caption>}
          <tbody>
            {DAY_KEYS.map((d) => {
              const v = p.week[d];
              return (
                <tr key={d} className={d === today ? 'today' : ''}>
                  <th>{DAY_LABEL[d]}</th>
                  <td>{v === undefined ? '—' : v === null ? 'Closed' : Array.isArray(v) ? `${fmtHM(v[0])} – ${fmtHM(v[1])}` : v.raw}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ))}
    </div>
  );
}

export function SourceLine({ children }: { children: ReactNode }) {
  return <p className="source">{children}</p>;
}
