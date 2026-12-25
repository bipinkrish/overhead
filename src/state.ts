/** App state, filters and the shareable address. */
import { CONFIG } from './config.ts';
import { landerOf } from './landers.ts';
import { ROUTES } from './routes.ts';
import { CONSTELLATIONS, ORBITS, PURPOSES, STATUS, type Sat } from './catalog.ts';

export interface Filters {
  purpose: Set<number>;
  owner: Set<string>;
  orbit: Set<string>;
  constel: Set<string>;
  status: Set<string>;
  alt: [number, number];
  year: [number, number];
  hideStarlink: boolean;
}
const ALT: [number, number] = [0, 1000]; // slider steps on a log scale, see altOf
export const altOf = (s: number) => (s >= 1000 ? Infinity : s <= 0 ? 0 : Math.round(150 * Math.pow(400, s / 1000)));
export const YEAR: [number, number] = [1958, new Date().getFullYear()];
export const noFilters = (): Filters => ({
  purpose: new Set(),
  owner: new Set(),
  orbit: new Set(),
  constel: new Set(),
  status: new Set(),
  alt: [...ALT],
  year: [...YEAR],
  hideStarlink: false,
});

/** Pages about what there is to see from the ground, by their letter in links. Most are about your own place. */
export const PAGES = {
  g: 'guide',
  p: 'planets',
  t: 'trains',
  m: 'meteors',
  e: 'eclipses',
  s: 'seen',
  b: 'birthday',
  a: 'aurora',
  l: 'launches',
  d: 'dark',
} as const;
export type Page = (typeof PAGES)[keyof typeof PAGES];
/** Those about other times, where the clock may go as far as it does in the Solar System. */
const FAR = new Set<string>(['meteors', 'eclipses', 'birthday']);

export type Place = { lat: number; lon: number; name: string };
export const state = {
  view: 'earth' as 'earth' | 'deep' | 'stars' | 'galaxies',
  scope: 'earth' as 'earth' | 'country' | 'place',
  country: CONFIG.startCountry as string,
  place: null as Place | null,
  /** What there is to see from your place, on a view of its own. */
  tonight: '' as '' | Page,
  /** The one event on that page that someone opened, as links write it. */
  item: '',
  range: CONFIG.nearbyKm,
  minEl: CONFIG.minElevation,
  tab: 0 as 0 | 1,
  filters: noFilters(),
  selected: -1,
  follow: false,
  body: '',
  live: true,
  playing: true,
  rate: 1,
  time: Date.now(),
};

/** Whether the clock may leave the days for which satellites' orbits are known. */
export const roams = () => state.view !== 'earth' || (state.scope === 'place' && FAR.has(state.tonight) && state.selected < 0);
/** How far it may go. A birthday can be a long time ago, and so are the landings on the Moon and Mars. */
export const reach = (body = state.body) =>
  !roams()
    ? CONFIG.timeRangeMs
    : (state.view === 'earth' && state.tonight === 'birthday') || (state.view === 'deep' && (landerOf(body) || ROUTES.has(body)))
      ? CONFIG.birthRangeMs
      : CONFIG.spaceRangeMs;

/** One bit per facet. A satellite shows when every facet passes; a facet's own counts ignore that facet. */
const FACETS = ['purpose', 'owner', 'orbit', 'constel', 'status', 'alt', 'year', 'star'] as const;
export type Facet = (typeof FACETS)[number];
const ALL = (1 << FACETS.length) - 1;
export function masks(sats: Sat[], f: Filters): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(sats.length),
    lo = altOf(f.alt[0]),
    hi = altOf(f.alt[1]),
    anyYear = f.year[0] === YEAR[0] && f.year[1] === YEAR[1],
    anyAlt = f.alt[0] === 0 && f.alt[1] === 1000;
  for (let i = 0; i < sats.length; i++) {
    const s = sats[i];
    let m = 0;
    if (!f.purpose.size || f.purpose.has(s.purpose)) m |= 1;
    if (!f.owner.size || f.owner.has(s.owner)) m |= 2;
    if (!f.orbit.size || f.orbit.has(s.orbit)) m |= 4;
    if (!f.constel.size || f.constel.has(s.constel)) m |= 8;
    if (!f.status.size || f.status.has(s.status)) m |= 16;
    if (anyAlt || (s.apogee >= lo && s.perigee <= hi)) m |= 32;
    if (anyYear || (s.year >= f.year[0] && s.year <= f.year[1])) m |= 64;
    if (!f.hideStarlink || s.constel !== 'Starlink') m |= 128;
    out[i] = m;
  }
  return out;
}
export const passes = (m: number) => m === ALL;
export const passesBut = (m: number, f: Facet) => (m | (1 << FACETS.indexOf(f))) === ALL;
export const activeCount = (f: Filters) =>
  f.purpose.size +
  f.owner.size +
  f.orbit.size +
  f.constel.size +
  f.status.size +
  +(f.alt[0] !== 0 || f.alt[1] !== 1000) +
  +(f.year[0] !== YEAR[0] || f.year[1] !== YEAR[1]) +
  +f.hideStarlink;

// ---------- address ----------
// Letters, digits and hyphens only, so the link survives every host. Your own location is never written here.
const ST = Object.keys(STATUS);
/** Star numbers change whenever the catalogue is rebuilt, so links use names. The app fills this in. */
export const starLink = { write: (_body: string) => '', far: (_body: string) => '' };
export function encode(norad: number | null, timed = !state.live): string {
  const f = state.filters,
    t: string[] = [];
  // a pair is already written the way a link needs it, and may have a second part
  if (state.view === 'deep')
    t.push(
      'space' +
        (state.body
          ? 'X' + (state.body.startsWith('pair') ? state.body.replace(':', '') : state.body.replace(/[^a-z0-9]/gi, ''))
          : ''),
    );
  else if (state.view === 'stars') t.push('stars' + (state.body ? 'X' + starLink.write(state.body) : ''));
  else if (state.view === 'galaxies') t.push('galaxies' + (state.body ? 'X' + starLink.far(state.body) : ''));
  else {
    if (state.scope === 'country' && state.country) t.push('c' + state.country);
    if (state.range !== CONFIG.nearbyKm) t.push('r' + state.range);
    if (f.purpose.size) t.push('p' + [...f.purpose].sort().join(''));
    if (f.orbit.size)
      t.push(
        'o' +
          [...f.orbit]
            .map((o) => ORBITS.indexOf(o as any))
            .sort()
            .join(''),
      );
    for (const o of f.owner) t.push('w' + (o || 'none'));
    for (const k of f.constel) t.push('k' + CONSTELLATIONS.findIndex((c) => c[0] === k));
    if (f.status.size)
      t.push(
        's' +
          [...f.status]
            .map((s) => ST.indexOf(s))
            .sort()
            .join(''),
      );
    if (f.alt[0] !== 0 || f.alt[1] !== 1000) t.push(`a${f.alt[0]}to${f.alt[1]}`);
    if (f.year[0] !== YEAR[0] || f.year[1] !== YEAR[1]) t.push(`y${f.year[0]}to${f.year[1]}`);
    if (f.hideStarlink) t.push('x');
    if (norad) t.push('n' + norad);
    if (norad && state.follow) t.push('f');
    if (state.scope === 'place' && !norad)
      t.push('m' + (Object.entries(PAGES).find(([, p]) => p === state.tonight)?.[0] ?? '') + (state.tonight && state.item)); // that it is about you, never where you are
  }
  // someone's date of birth is theirs to share
  if (timed && !(state.view === 'earth' && state.tonight === 'birthday'))
  {
    // minutes from the start of 1970, forward after t and back after u
    const n = Math.round(state.time / 60000);
    t.push((n < 0 ? 'u' : 't') + Math.abs(n).toString(36));
  }
  return t.join('-');
}
/** `late` when it is about a moment too far from now to show. */
export function decode(hash: string): { norad: number | null; body: string; late: boolean } {
  const f = noFilters();
  let norad: number | null = null,
    body = '',
    late = false;
  for (const k of hash.replace(/^#/, '').split('-')) {
    const v = k.slice(1);
    if (k.startsWith('stars')) {
      state.view = 'stars';
      body = k.slice(6);
      continue;
    }
    if (k.startsWith('galaxies')) {
      state.view = 'galaxies';
      body = k.slice(9);
      continue;
    }
    if (k.startsWith('space')) {
      state.view = 'deep';
      body = k.slice(6);
      continue;
    }
    switch (k[0]) {
      case 'c':
        if (/^[A-Z]{3}$/.test(v)) {
          state.country = v;
          state.scope = 'country';
        }
        break;
      case 'm':
        state.scope = 'place';
        state.tonight = PAGES[v[0] as keyof typeof PAGES] ?? '';
        state.item = state.tonight ? v.slice(1).replace(/[^a-z0-9]/g, '') : '';
        break;
      case 'r':
        if (+v >= 0 && +v <= 2000) state.range = +v;
        break;
      case 'p':
        for (const d of v) if (PURPOSES[+d]) f.purpose.add(+d);
        break;
      case 'o':
        for (const d of v) if (ORBITS[+d]) f.orbit.add(ORBITS[+d]);
        break;
      case 'w':
        f.owner.add(v === 'none' ? '' : v);
        break;
      case 'k':
        if (CONSTELLATIONS[+v]) f.constel.add(CONSTELLATIONS[+v][0]);
        break;
      case 's':
        for (const d of v) if (ST[+d] !== undefined) f.status.add(ST[+d]);
        break;
      case 'a': {
        const m = v.match(/^(\d+)to(\d+)$/);
        if (m) f.alt = [Math.min(+m[1], 1000), Math.min(+m[2], 1000)];
        break;
      }
      case 'y': {
        const m = v.match(/^(\d{4})to(\d{4})$/);
        if (m) f.year = [Math.max(+m[1], YEAR[0]), Math.min(+m[2], YEAR[1])];
        break;
      }
      case 'v': // the second of two things to compare
        if (body.startsWith('pair')) body += `-v${v}`;
        break;
      case 'x':
        f.hideStarlink = true;
        break;
      case 'n':
        if (+v) norad = +v;
        break;
      case 'f':
        state.follow = true;
        break;
      case 't':
      case 'u': {
        const t = parseInt(v, 36) * (k[0] === 'u' ? -60000 : 60000);
        late = !(Math.abs(t - Date.now()) < reach(body));
        if (!late) {
          state.time = t;
          state.live = false;
          state.playing = false;
        }
        break;
      }
    }
  }
  state.filters = f;
  return { norad, body, late };
}
