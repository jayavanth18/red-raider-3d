import { useEffect, useMemo, useRef, useState } from 'react';
import type { Indexed } from '../lib/search';
import { search } from '../lib/search';
import type { Place } from '../lib/types';

const TYPE_LABEL: Record<Place['t'], string> = {
  building: 'Building', dining: 'Dining', concept: 'Food concept', housing: 'Housing', stop: 'Bus stop', facility: 'Facility', food: 'Nearby food',
};
const TYPE_ICON: Record<Place['t'], string> = { building: '🏛', dining: '🍽', concept: '🍴', housing: '🏠', stop: '🚌', facility: '📍', food: '🥡' };

export function SearchBox({ index, onPick, placeholder = 'Search buildings, food, housing, bus stops…', autoFocus, compact, value }: {
  index: Indexed[]; onPick: (p: Place) => void; placeholder?: string; autoFocus?: boolean; compact?: boolean; value?: string;
}) {
  const [q, setQ] = useState(value ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const results = useMemo(() => search(index, q, compact ? 8 : 12), [index, q, compact]);
  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => { if (value !== undefined) setQ(value); }, [value]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const pick = (p: Place) => { onPick(p); setOpen(false); setQ(compact ? p.n : ''); (document.activeElement as HTMLElement)?.blur?.(); };
  return (
    <div className={`search ${compact ? 'compact' : ''}`} ref={ref}>
      <input
        type="search" value={q} placeholder={placeholder} autoFocus={autoFocus} aria-label={placeholder}
        role="combobox" aria-expanded={open && results.length > 0} aria-controls="search-results" aria-autocomplete="list"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { setActive((a) => Math.min(a + 1, results.length - 1)); e.preventDefault(); }
          else if (e.key === 'ArrowUp') { setActive((a) => Math.max(a - 1, 0)); e.preventDefault(); }
          else if (e.key === 'Enter' && results[active]) pick(results[active]);
          else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && q.trim() && (
        <ul className="results" id="search-results" role="listbox">
          {results.length === 0 && <li className="empty">No matches. Try a building name, a restaurant or a street.</li>}
          {results.map((p, i) => (
            <li key={`${p.t}-${p.id}-${p.n}`} role="option" aria-selected={i === active} className={i === active ? 'active' : ''}
              onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); pick(p); }}>
              <span className="ri" aria-hidden>{TYPE_ICON[p.t]}</span>
              <span className="rt"><b>{p.n}</b><small>{TYPE_LABEL[p.t]} · {p.s.replaceAll('_', ' ')}</small></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
