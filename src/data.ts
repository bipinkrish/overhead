/**
 * The only module that touches the network.
 * Orbits are never refetched within 2 hours, SATCAT within 24. Any answer other than 200 stops the fetch and falls back to the cache.
 */
import { CONFIG } from './config.ts';
import { GROUPS, buildSats, parseCsv, withNewest, type Sat } from './catalog.ts';
import type { Route } from './routes.ts';
import { decodeArcs, decodeTopo, type Country } from './geo.ts';

export class DataError extends Error {
  constructor(
    msg: string,
    readonly kind: 'offline' | 'refused' | 'missing',
  ) {
    super(msg);
  }
}

// ---------- cache ----------
interface Entry {
  key: string;
  at: number;
  body: any;
}
let dbp: Promise<IDBDatabase | null> | undefined;
const db = () =>
  (dbp ??= new Promise((ok) => {
    try {
      const r = indexedDB.open('overhead', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'key' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
      r.onblocked = () => ok(null);
    } catch {
      ok(null);
    }
  }));
const memory = new Map<string, Entry>();
async function read(key: string): Promise<Entry | undefined> {
  const d = await db();
  if (!d) return memory.get(key);
  return new Promise((ok) => {
    try {
      const q = d.transaction('files').objectStore('files').get(key);
      q.onsuccess = () => ok(q.result);
      q.onerror = () => ok(undefined);
    } catch {
      ok(undefined);
    }
  });
}
async function write(key: string, body: any, at = Date.now()): Promise<void> {
  memory.set(key, { key, at, body });
  const d = await db();
  if (d)
    try {
      d.transaction('files', 'readwrite').objectStore('files').put({ key, at, body });
    } catch {
      /* a full or private store is not an error for the visitor */
    }
}

// ---------- fetching ----------
export type Progress = (bytes: number) => void;
async function get(url: string, onBytes?: Progress): Promise<string> {
  let r: Response;
  try {
    r = await fetch(url, { cache: 'no-cache' });
  } catch {
    throw new DataError('No connection', navigator.onLine === false ? 'offline' : 'refused');
  }
  if (r.status !== 200) throw new DataError(`The server answered ${r.status}`, 'refused');
  if (!r.body || !onBytes) return r.text();
  const rd = r.body.getReader(),
    dec = new TextDecoder();
  let s = '',
    n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.length;
    onBytes(n);
    s += dec.decode(value, { stream: true });
  }
  return s + dec.decode();
}
/** A file from CelesTrak, no more often than its limit allows. Never asks twice after a refusal in the same visit. */
let refused = false;
async function polite(
  key: string,
  url: string,
  maxAge: number,
  onBytes?: Progress,
): Promise<{ body: string; at: number; stale: boolean }> {
  const c = await read(key);
  if (c && Date.now() - c.at < maxAge) return { ...c, stale: false };
  if (!refused) {
    try {
      const body = await get(url, onBytes);
      await write(key, body);
      return { body, at: Date.now(), stale: false };
    } catch (e) {
      refused = true;
      if (!c) throw e;
    }
  }
  if (c) return { ...c, stale: true };
  throw new DataError('CelesTrak did not answer', 'refused');
}

export interface Catalog {
  sats: Sat[];
  fetchedAt: number;
  source: string;
  via?: string;
  problem: '' | 'offline' | 'refused';
}

async function fromStatic(onBytes?: Progress): Promise<Catalog> {
  const p = CONFIG.staticPath;
  const meta = JSON.parse(await get(p + 'meta.json')),
    at = Date.parse(meta.orbits);
  let bundle = await read('static');
  let problem: Catalog['problem'] = '';
  // a copy saved before there was such a file has no `nw`
  if (!bundle || bundle.body.stamp !== meta.orbits || bundle.body.nw === undefined) {
    const [gp, sc, gr, nw] = await Promise.all([
      get(p + 'active.csv', onBytes),
      get(p + 'satcat.csv'),
      get(p + 'groups.json'),
      get(p + 'new.json').catch(() => ''),
    ]);
    bundle = { key: 'static', at, body: { stamp: meta.orbits, gp, sc, gr, nw } };
    void write('static', bundle.body, at);
  }
  return {
    sats: join(bundle.body.gp, bundle.body.sc, JSON.parse(bundle.body.gr), bundle.body.nw),
    fetchedAt: at,
    source: 'CelesTrak, saved copy',
    via: meta.via,
    problem,
  };
}
const join = (gp: string, sc: string, groups: Record<string, number[]>, newest = '') =>
  buildSats(withNewest(parseCsv(gp), newest, Date.now()), new Map(parseCsv(sc).map((r) => [+r.NORAD_CAT_ID, r])), groups);

async function fromCelestrak(onBytes?: Progress): Promise<Catalog> {
  const root = CONFIG.celestrak,
    gp = await polite('gp', `${root}/NORAD/elements/gp.php?GROUP=active&FORMAT=csv`, CONFIG.orbitMaxAgeMs, onBytes);
  let sc = '',
    problem: Catalog['problem'] = gp.stale ? (navigator.onLine === false ? 'offline' : 'refused') : '';
  try {
    sc = (await polite('satcat', `${root}/pub/satcat.csv`, CONFIG.satcatMaxAgeMs)).body;
  } catch {
    /* owner and launch then read "Not listed" */
  }
  const groups: Record<string, number[]> = {};
  for (const g of [...GROUPS, 'visual']) {
    // one at a time, and only once a day: membership changes slowly
    try {
      const r = await polite('group:' + g, `${root}/NORAD/elements/gp.php?GROUP=${g}&FORMAT=csv`, CONFIG.satcatMaxAgeMs);
      groups[g] = parseCsv(r.body).map((x) => +x.NORAD_CAT_ID);
    } catch {
      break;
    }
  }
  return { sats: join(gp.body, sc || 'NORAD_CAT_ID', groups), fetchedAt: gp.at, source: 'CelesTrak', problem };
}

export async function loadCatalog(onBytes?: Progress): Promise<Catalog> {
  const src = CONFIG.orbitSource;
  const keep = async (c: Catalog) => c;
  if (src === 'celestrak') return fromCelestrak(onBytes);
  let fixed: Catalog | undefined, err: unknown;
  try {
    fixed = await fromStatic(onBytes);
  } catch (e) {
    err = e;
  }
  if (fixed && (src === 'static' || Date.now() - fixed.fetchedAt < 86400e3)) return keep(fixed);
  if (src === 'auto')
    try {
      return await fromCelestrak(fixed ? undefined : onBytes);
    } catch (e) {
      err ??= e;
    }
  if (fixed) return fixed;
  const c = await read('static');
  if (c)
    return {
      sats: join(c.body.gp, c.body.sc, JSON.parse(c.body.gr), c.body.nw),
      fetchedAt: c.at,
      source: 'CelesTrak, saved copy',
      problem: 'offline',
    };
  throw err ?? new DataError('No orbit data', 'missing');
}

export type City = [name: string, region: string, country: string, lat: number, lon: number, pop: number];
export async function loadBorders(): Promise<{ list: Country[]; arcs: number[][][] }> {
  const t = JSON.parse(await get(CONFIG.borders)),
    arcs = decodeArcs(t);
  return { list: decodeTopo(t, arcs), arcs };
}
let cities: Promise<City[]> | undefined;
export const loadCities = (): Promise<City[]> =>
  (cities ??= get(CONFIG.cities)
    .then(JSON.parse)
    .catch(() => {
      cities = undefined;
      return [];
    }));

/** The newest picture of the whole Earth: the saved copy, then NASA's own if that is newer and this host may ask for it. A day is complete a few hours after midnight UTC. */
export async function loadToday(show: (url: string, date: string) => Promise<void>, wide: number): Promise<void> {
  let have = '';
  try {
    const j = JSON.parse(await get(CONFIG.earthToday)) as { date: string };
    await show(`./tex/today-${wide > 4096 ? 8 : 4}k.webp`, j.date);
    have = j.date;
  } catch {
    /* the older picture stays */
  }
  const want = new Date(Date.now() - 34 * 3600e3).toISOString().slice(0, 10);
  if (CONFIG.earthLive && want > have)
    await show(`${CONFIG.gibs}&WIDTH=${wide}&HEIGHT=${wide / 2}&TIME=${want}`, want).catch(() => {});
}

export interface Craft {
  id: string;
  name: string;
  hid: string;
  agency: string;
  launch: string;
  note: string;
  generated: string;
  end: number;
  t: number[];
  p: number[];
  v?: number[];
}
/** Places and speeds along a path: days since J2000, then x, y, z in km and km/s for each. */
export interface Track {
  pt: number[];
  pv: number[];
}
/** An asteroid going past the Earth: when it is nearest, how near in km, how near the measurements allow, its speed, brightness H and measured size D in km if there is one. `far` marks the great passes years ahead. */
export interface Pass extends Partial<Track> {
  id: string;
  n: string;
  t: number;
  km: number;
  lo: number | null;
  v: number;
  H: number | null;
  D: number | null;
  far: number;
}
export interface Sky {
  stars: number[];
  names: [string, number, number, number][];
  constellations: [string, number, number, number, [number, number][][]][];
}
const once = <T>(path: string) => {
  let p: Promise<T> | undefined;
  return () =>
    (p ??= get(path)
      .then((t) => JSON.parse(t) as T)
      .catch((e) => {
        p = undefined;
        throw e;
      }));
};
export const loadSky = once<Sky>('./deep/sky.json');
export const loadCraft = once<{ craft: Craft[]; source: string }>('./deep/craft.json');
export const loadClose = once<{ generated: string; from: string; to: string; total: number; rows: Pass[] }>('./deep/close.json');
/** A rocket launch still to come, from Launch Library. */
export interface Launch {
  id: string;
  /** What it carries, and on which rocket. */
  name: string;
  rocket: string;
  by: string;
  orbit: string;
  pad: string;
  place: string;
  lat: number;
  lon: number;
  /** In ms, and how well that is known. */
  t: number;
  sure: 'minute' | 'hour' | 'day' | 'later';
  /** Confirmed by whoever launches it. */
  go: boolean;
}
export const loadLaunches = once<{ generated: string; rows: Launch[] }>('./data/launches.json');
/** One launch: its number, day, rocket and place, whether people were aboard, how it went (0 failed, 1 in part, 2 worked), and for each country that had something on it, the first name and how many more. */
export type Flight = [
  tag: string,
  day: string,
  rocket: string,
  from: string,
  crew: 0 | 1,
  end: 0 | 1 | 2,
  carried: [by: string, name: string, more: number][],
];
export const loadHistory = once<{ generated: string; rows: Flight[] }>('./data/history.json');
export const loadOrbiters = once<{ generated: string; rows: ({ id: string } & Track)[] }>('./deep/orbiters.json');
/** A flight counted from the Earth, or from the world that it names. */
export type Trip = { id: string; round?: string } & Track;
export const loadTrips = once<{ rows: Trip[] }>('./deep/journeys.json');
/** Where a mission's rover drove or its people walked. The copy of one still driving changes with every fetch. */
export const loadRoute = (id: string) => once<Route>(`./paths/${id}.json`)();
export const loadMoons = once<{
  moons: Record<string, { a: number; e: number; i: number; om: number; w: number; ma: number; ep: number }>;
}>('./deep/moons.json');
export const loadAsteroids = once<{
  data: [string, string, number, number, number, number, number, number, number, number, number | null][];
}>('./deep/asteroids.json');
export const loadBelt = once<{ epoch: number; count: number; b64: string }>('./deep/belt.json');

// ---------- stars ----------
/** name, year, method, facility, period in days, distance in AU, whether one of those was worked out from the other, radius and mass in Earths with how they are known, temperature, last transit and its period. */
export type Planet = [
  string,
  number,
  string,
  number,
  number | null,
  number | null,
  0 | 1 | 2,
  number | null,
  0 | 1,
  number | null,
  0 | 1 | 2,
  number | null,
  number | null,
  number | null,
];
export interface System {
  i: number;
  n: string;
  alt: string[];
  ns: number;
  T: number | null;
  R: number | null;
  M: number | null;
  sp: string;
  p: Planet[];
}
export const loadStars = once<{ count: number; d0: number; d1: number; b64: string }>('./stars/stars.json');
export const loadNames = once<{ names: [number, string[], string, string, number][] }>('./stars/names.json');
export const loadPlanets = once<{ updated: string; facilities: string[]; systems: System[] }>('./stars/planets.json');
export const loadFigures = once<{ cons: Record<string, string>; left_out: number; figures: [string, number, number[]][] }>(
  './stars/figures.json',
);

// ---------- galaxies ----------
/** name, common name, Messier number, other names, type as catalogued, kind, radius in light-years, axis ratio, angle, which edge is nearer, how the distance is known (m measured, g for its group, c for the Virgo Cluster it is in, v from its speed), its error, magnitude, constellation, dwarf, whose companion. */
export type GalaxyRow = [
  string,
  string,
  string,
  string,
  string,
  number,
  number | null,
  number | null,
  number | null,
  number,
  string,
  number | null,
  number | null,
  string,
  number,
  string,
];
export const loadGalaxies = once<{
  named: number;
  count: number;
  leftOut: number;
  d0: number;
  d1: number;
  rows: GalaxyRow[];
  clusters: [string, number, number, number][];
  b64: string;
}>('./galaxies/galaxies.json');
export const loadPhotos = once<Record<string, [string, string, string, number, number]>>('./galaxies/map/photos.json');

// ---------- nebulae, clusters, quasars and the far universe ----------
export const loadWonders = once<{
  rows: import('./wonders.ts').Site[];
  count: { open: number; globular: number; pulsar: number };
  open: string;
  globular: string;
  pulsar: string;
}>('./wonders/wonders.json');
export const loadWeb = once<{ n: number; R: number; b64: string; kind: string }>('./wonders/web.json');
