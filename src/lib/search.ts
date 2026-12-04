import type { Place } from './types';

const norm = (s: string) => s.toLowerCase().replace(/['\u2019]/g, '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9&]+/g, ' ').trim();

const TYPE_BOOST: Record<Place['t'], number> = { building: 6, dining: 7, concept: 2, housing: 5, stop: 1, facility: 2, food: 0 };

export interface Indexed { p: Place; name: string; words: string[]; extra: string; compact: string; alias: string }

export function buildIndex(places: Place[]): Indexed[] {
  return places.map((p) => {
    const name = norm(p.n);
    return { p, name, words: name.split(' '), extra: norm(`${p.k ?? ''} ${p.s}`), compact: name.replaceAll(' ', ''), alias: ` ${norm(p.k ?? '')} ` };
  });
}

/** Small, dependency-free ranked search: prefix > word-prefix > substring > keyword match. */
export function search(index: Indexed[], q: string, limit = 12): Place[] {
  const nq = norm(q);
  if (!nq) return [];
  const terms = nq.split(' ');
  const cq = nq.replaceAll(' ', '');
  const scored: [number, Place][] = [];
  for (const it of index) {
    let score = 0;
    if (it.name === nq) score += 100;
    else if (it.name.startsWith(nq)) score += 60;
    else if (cq.length >= 3 && it.compact.startsWith(cq)) score += 55; // "heb" finds H-E-B
    // a whole-word alias ("sub", "rec", "the rec", old names) counts nearly like the name itself
    if (it.p.t !== 'food' && it.alias.includes(` ${nq} `)) score += 75;
    let all = true;
    for (const t of terms) {
      if (it.words.some((w) => w.startsWith(t))) score += 15;
      else if (it.name.includes(t)) score += 8;
      else if (it.extra.includes(t)) score += 4;
      else if (cq.length >= 3 && it.compact.includes(cq)) score += 8;
      else { all = false; break; }
    }
    if (!all) continue;
    score += TYPE_BOOST[it.p.t];
    score -= it.name.length * 0.05;
    scored.push([score, it.p]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  // de-duplicate same name+type (e.g. multi-part buildings)
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const [, p] of scored) {
    // stops and off-campus places are separate spots even when they share a name (chain branches)
    const k = `${p.t}:${p.n}:${p.t === 'stop' || p.t === 'food' ? p.id : ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}
