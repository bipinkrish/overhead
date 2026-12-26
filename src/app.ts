/** The running app: clock, worker, membership and selection. Interface modules read from here. */
import { json2satrec, sgp4, type SatRec } from 'satellite.js';
import { D2R, R2D, RE, compass, geodetic, gmst, look, sunEcef, sunElevation, sunlit } from './astro.ts';
import { NASA_MODELS, type Sat } from './catalog.ts';
import { CONFIG } from './config.ts';
import { loadToday, loadBorders, loadCatalog, loadCities, loadSky, DataError, type City } from './data.ts';
import { countryAt, Region, type Country } from './geo.ts';
import { Cosmos, IN, LEAVE, OUT, RETURN } from './cosmos.ts';
import type { Stars } from './stars.ts';
import type { Thing } from './goal.ts';
import { GAL, HOLE, SPOT } from './galactic.ts';
import type { Wonders } from './wonders.ts';
import type { Galaxies } from './galaxies.ts';
import { SSTARS } from './hole.ts';
import { unpack, type Viewpoint } from './viewpoint.ts';
import { LANDERS, worldOf } from './landers.ts';
import { ROUTES, dates, extent } from './routes.ts';
import { MISSIONS, missionOf } from './missions.ts';
import type { Visits } from './visits.ts';
import { MOON_KM } from './paths.ts';
import type { Globe } from './globe.ts';
import { E, U, ease } from './scales.ts';
import { lastDay, isPast, type Space } from './space.ts';
import { days, J2000 } from './ephem.ts';
import { StarField } from './sky.ts';
import { EMBED } from './embed.ts';
import { loadAurora, type Aurora } from './aurora.ts';
import { ends, pairWords, setPair } from './compare.ts';
import { HERE, addressOf, titleOf } from './pages.ts';
import { stateAt } from './sightings.ts';
import { decode, encode, reach, roams, starLink, masks, passes as allPass, state, type Place } from './state.ts';

const STEP = 120000;
export interface Pass {
  above: [number, number][];
  reach: [number, number][];
}
export const app = {
  cosmos: null as unknown as Cosmos,
  globe: null as unknown as Globe,
  space: null as unknown as Space,
  stars: null as unknown as Stars,
  gal: null as unknown as Galaxies,
  won: null as unknown as Wonders,
  visits: null as unknown as Visits,
  countries: [] as Country[],
  cities: [] as City[],
  sats: [] as Sat[],
  byId: new Map<number, Sat>(),
  mask: new Uint8Array(0),
  dead: new Uint8Array(0),
  passes: new Map<number, Pass>(),
  passFrom: 0,
  passTo: 0,
  partial: true,
  fetchedAt: 0,
  via: '',
  problem: '' as string,
  error: null as null | { title: string; text: string },
  phase: 'loading' as 'loading' | 'ready' | 'error',
  bytes: 0,
  region: null as Country | null,
  regionShape: null as Region | null,
  geoAllowed: true,
  /** A spot in the sky with a name of its own while a page points to it. */
  mark: null as { name: string; at: () => { az: number; el: number } } | null,
  aurora: null as Aurora | null,
  auroraLost: false,
};
type Topic = 'data' | 'members' | 'selection' | 'scope' | 'filters' | 'view' | 'time' | 'progress';
const subs = new Map<Topic, (() => void)[]>();
export const on = (t: Topic | Topic[], f: () => void) => {
  for (const k of [t].flat()) subs.set(k, [...(subs.get(k) ?? []), f]);
};
export const emit = (t: Topic) => {
  for (const f of subs.get(t) ?? []) f();
};

// ---------- clock ----------
/** Speeds on offer near the Earth, and further out where nothing moves visibly until hours pass in a second. */
const NEAR_RATES = [1, 10, 60, 120, 300, 1000],
  FAR_RATES = [1, 60, 600, 1800, 7200, 21600, 86400, 259200, 864000, 2592000];
export const rates = () => (state.view !== 'earth' ? FAR_RATES : NEAR_RATES);
export const rateText = (r = state.rate) =>
  (r < 1000 && state.view === 'earth') || r === 1 || r === 1000
    ? `${r}×`
    : r < 3600
      ? `${r / 60} min/s`
      : r < 86400
        ? `${r / 3600} h/s`
        : `${r / 86400} ${r === 86400 ? 'day' : 'days'}/s`;
const range = () => [Date.now() - reach(), Date.now() + reach()];
let lastReal = Date.now(),
  pace = 1,
  glide: { off: number; t0: number; ms: number; to?: number } | null = null;
/** Where the clock is heading while it glides. */
const bound = () => glide?.to ?? Date.now();
/** Bring the clock back to the present without a jump. */
function comeBack(ms = 1100): void {
  const off = state.time - Date.now();
  if (Math.abs(off) < 1500 || app.globe?.reduced) {
    state.time = Date.now();
    glide = null;
    return;
  }
  glide = { off, t0: performance.now(), ms };
  if (Math.abs(off) > 4 * 60000) app.globe.away = true;
}
/** While a rover's years go by, the clock steps in whole days of its world, so the Sun stays where it is in the sky. */
let stride: { from: number; at: number; day: number } | null = null;
export function setTime(ms: number): void {
  const [a, b] = range();
  glide = stride = null;
  watchEnd = 0;
  watched = false;
  app.globe.away = false;
  state.time = Math.min(b, Math.max(a, ms));
  state.live = false;
  state.playing = false;
  emit('time');
  saveSoon();
}
/** Set the clock, with the Sun and the stars moving across to where they will stand. */
function glideTo(to: number, ms: number): void {
  const off = state.time - to;
  setTime(to);
  if (app.cosmos.reduced) return;
  state.time = to + off;
  glide = { off, to, t0: performance.now(), ms };
}
/** Where a replay should stop, and whether the clock is away from now only because of one. */
let watchEnd = 0,
  watched = false;
export function goLive(): void {
  stride = null;
  watchEnd = 0;
  if (watched) queueMicrotask(() => emit('selection'));
  watched = false;
  state.live = true;
  state.playing = true;
  state.rate = 1;
  pace = 1;
  comeBack();
  emit('time');
  saveSoon();
}
export function setRate(r: number): void {
  state.rate = r;
  state.live = false;
  state.playing = true;
  emit('time');
}
export function togglePlay(): void {
  state.playing = !state.playing;
  if (!state.playing) {
    state.live = false;
    glide = null;
  }
  emit('time');
  saveSoon();
}
/** Check the speed after the view changed. Satellite orbits are only good near the present, so coming back to the Earth from far away in time returns to now. */
function repace(fresh = false): void {
  if (state.live) return comeBack();
  if (!roams() && (state.rate > 1000 || Math.abs(state.time - Date.now()) > CONFIG.timeRangeMs * (fresh ? 0.9 : 1.01))) {
    state.live = state.playing = true;
    state.rate = 1;
    comeBack();
  } else if (!fresh) return;
  else state.rate = rates().reduce((a, r) => (Math.abs(Math.log(r / state.rate)) < Math.abs(Math.log(a / state.rate)) ? r : a));
  emit('time');
}
function tickClock(): void {
  const n = Date.now(),
    d = Math.min(500, n - lastReal);
  lastReal = n;
  if (glide) {
    const k = Math.min(1, (performance.now() - glide.t0) / glide.ms);
    state.time = bound() + glide.off * (1 - ease(k));
    if (k >= 1) {
      glide = null;
      app.globe.away = false;
      emit('time');
      saveSoon();
    }
    return;
  }
  if (state.live) {
    state.time = n;
    pace = 1;
    return;
  }
  if (!state.playing) return;
  pace *= Math.exp(Math.log(state.rate / pace) * Math.min(1, d / 260));
  const [a, b] = range(),
    t = (stride?.at ?? state.time) + d * pace;
  state.time = Math.min(b, Math.max(a, stride ? stride.from + Math.floor((t - stride.from) / stride.day) * stride.day : t));
  if (stride) stride.at = t;
  if (t >= b || t <= a) {
    state.playing = false;
    emit('time');
  }
  if (watchEnd && t >= watchEnd) {
    stride = null;
    state.time = watchEnd;
    watchEnd = 0;
    state.playing = false;
    emit('time');
    emit('selection');
  }
  const c = state.view === 'deep' && state.body && app.space.craft.find((k) => k.id === state.body);
  if (c && !isPast(c) && days(state.time) > lastDay(c) && days(state.time) < lastDay(c) + 90) {
    toast(
      `${c.name}’s saved path ends on ${new Date(J2000 + lastDay(c) * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}. Back to now.`,
    );
    goLive();
  }
}

// ---------- worker ----------
const worker = new Worker(new URL('./orbit.worker.ts', import.meta.url), { type: 'module' });
const frames = new Map<number, Float32Array>(),
  asked = new Set<number>();
let passId = 0,
  passBusy = false,
  passAt = 0;
const ask = (k: number) => {
  if (!frames.has(k) && !asked.has(k)) {
    asked.add(k);
    worker.postMessage({ type: 'sample', k });
  }
};
worker.onmessage = ({ data: m }) => {
  if (m.type === 'ready') {
    drop(m.dead);
    app.phase = 'ready';
    applyFilters();
    target();
    emit('data');
  } else if (m.type === 'sample') {
    asked.delete(m.k);
    frames.set(m.k, m.data);
    if (frames.size > 14)
      for (const k of frames.keys()) {
        if (frames.size <= 14) break;
        if (Math.abs(k * STEP - state.time) > 8 * STEP) frames.delete(k);
        else break;
      }
    if (m.dead) {
      drop(m.dead);
      applyFilters();
    }
  } else if (m.type === 'field') {
    app.globe.setField(m, state.scope === 'place');
  } else if (m.type === 'passes') {
    if (m.id !== passId) return;
    if (!m.partial) {
      passBusy = false;
      hold.took = performance.now() - passAt;
    }
    const p = new Map<number, Pass>(),
      d = m.data as Float64Array;
    for (let i = 0; i < d.length; i += 4) {
      let e = p.get(d[i]);
      if (!e) p.set(d[i], (e = { above: [], reach: [] }));
      (d[i + 1] === 2 ? e.above : e.reach).push([d[i + 2], d[i + 3]]);
    }
    app.passes = p;
    app.partial = m.partial;
    app.passFrom = m.from;
    app.passTo = m.to;
    members();
    emit('members');
  }
};
const drop = (ids: Int32Array) => {
  for (const i of ids) app.dead[i] = 1;
};
let wide = 0,
  lateAt = 0;
function wantFrames(): void {
  if (app.phase !== 'ready') return;
  if (glide) {
    const k = Math.floor((Date.now() + glide.ms) / STEP);
    ask(k);
    ask(k + 1);
    return;
  }
  if (app.globe.stale || (state.view !== 'earth' && app.cosmos.distR > 34)) return;
  // Fast playback uses wider steps, and wider still while the worker is behind, so motion never stalls.
  const cur0 = app.globe.bracket,
    t0 = state.time / STEP,
    late = !!cur0.a && (t0 < cur0.k - 0.05 || t0 > cur0.k + cur0.stride + 0.05),
    n0 = performance.now();
  if (!late) lateAt = n0;
  else if (n0 - lateAt > 350 && wide < 3) {
    wide++;
    lateAt = n0;
  }
  if (!state.playing || state.rate < 300) wide = 0;
  const st = (!state.playing || state.rate < 300 ? 1 : state.rate < 700 ? 2 : 3) << Math.min(wide, 1 + +(state.rate > 700)),
    k = Math.floor(t0 / st) * st,
    a = frames.get(k),
    b = frames.get(k + st),
    cur = app.globe.bracket;
  if (a && b) {
    if (cur.k !== k || cur.stride !== st || cur.a !== a) app.globe.setFrames(k, st, a, b);
  } else {
    ask(k);
    ask(k + st);
  }
  if (state.playing) {
    ask(k + 2 * st);
    if (state.rate >= 300) ask(k + 3 * st);
  }
}
function wantPasses(force = false): void {
  if (app.phase !== 'ready' || glide || state.scope === 'earth' || (state.scope === 'place' && !state.place)) return;
  const t = state.time,
    n = performance.now(),
    ahead = Math.max(4 * 60000, state.playing ? state.rate * 5000 : 0),
    ok = !app.partial && t >= app.passFrom + 60000 && t + 30 * 60000 <= app.passTo;
  if (!force && (ok || (passBusy && n - passAt < 30000) || n - passAt < 250)) return;
  passBusy = true;
  passAt = n;
  worker.postMessage({ type: 'passes', from: t - 14 * 60000, to: t + 30 * 60000 + ahead, now: t, id: ++passId });
}

// ---------- scope: the whole Earth, a country or a place ----------
function target(): void {
  app.passes = new Map();
  app.partial = true;
  const g = app.globe;
  app.cosmos.lock = state.scope !== 'earth';
  g.bordersOn = state.scope === 'country';
  g.setHover('', null);
  app.region = state.scope === 'country' ? (app.countries.find((c) => c.a3 === state.country) ?? null) : null;
  if (state.scope === 'country' && !app.region && app.countries.length) {
    state.scope = 'earth';
    state.country = '';
    return target();
  }
  if (app.region) {
    app.regionShape = new Region(app.region.rings);
    worker.postMessage({ type: 'target', rings: app.region.rings, range: state.range });
    g.setOutline(app.region.rings);
    g.setRange(state.range);
    g.setMarker();
  } else if (state.scope === 'place' && state.place) {
    worker.postMessage({ type: 'target', lat: state.place.lat, lon: state.place.lon, range: state.minEl });
    g.setOutline(null);
    g.setRange(footprint(550, state.minEl));
    g.setMarker(state.place.lat, state.place.lon);
  } else {
    worker.postMessage({ type: 'target', range: 0 });
    g.setOutline(null);
    g.setMarker();
  }
  members();
  wantPasses(true);
}
/** Ground distance at which a satellite of this height sits at this elevation. */
export const footprint = (h: number, el: number) => (Math.acos((6371 / (6371 + h)) * Math.cos(el * D2R)) - el * D2R) * 6371;
/** Nothing chosen: the complete Earth and everything in orbit. */
export function setWhole(fly = true): void {
  state.scope = 'earth';
  state.tonight = '';
  leaveSky();
  target();
  if (fly) frame();
  repace();
  emit('scope');
  saveSoon();
}
export function setCountry(a3: string, fly = true): void {
  state.scope = 'country';
  state.tonight = '';
  state.country = a3;
  state.tab = 0;
  leaveSky();
  arrive(fly);
}
export function setPlace(p: Place | null, fly = true): void {
  state.scope = 'place';
  state.place = p;
  state.tab = 0;
  app.globe.place = p;
  arrive(fly && !!p);
}
/** What is above you, or one of the pages about what there is to see. Most ask where you are if that isn't known. */
export function aboveMe(page: typeof state.tonight = ''): void {
  if (state.selected >= 0) select(-1);
  state.tonight = page;
  state.item = '';
  setPlace(state.place, !!state.place);
}
/** Fly along with the Space Station, as soon as its orbit is here. */
export function toStation(): void {
  const s = app.byId.get(25544);
  if (s && app.phase === 'ready') select(s.i, true);
  else if (app.phase === 'loading') setTimeout(toStation, 100);
}
/** A choice made out in the Solar System first winds the clock back, then flies in. */
function arrive(fly: boolean): void {
  const far = state.view !== 'earth';
  if (far) show('earth', '');
  repace();
  target();
  // left where it was, a camera at another world would soon bring that world's page back
  if (fly || far) {
    if (far && glide) {
      hush = performance.now() + glide.ms + 200;
      later(glide.ms, () => frame());
    } else frame();
  }
  emit('scope');
  saveSoon();
}
let rangeT = 0;
export function setRange(v: number): void {
  if (state.scope !== 'place') {
    state.range = v;
    app.globe.setRange(v);
  } else {
    state.minEl = v;
    app.globe.setRange(footprint(550, v));
  }
  worker.postMessage({ type: 'range', range: v });
  clearTimeout(rangeT);
  rangeT = window.setTimeout(() => {
    wantPasses(true);
    saveSoon();
  }, 90);
}
export const homeDist = () => (app.cosmos.width < app.cosmos.height ? 5 : 4.1);
/** Longitude to favour when showing the whole Earth: the visitor's side of the world, judged only by their clock. */
const homeLon = () => -new Date().getTimezoneOffset() / 4;
/** Glide to whatever is in focus, close enough to fill a good part of the view. */
export function frame(ms = 1600): void {
  const c = app.cosmos,
    tall = c.width < 761 ? 1.18 : 1,
    r = app.region;
  if (state.scope === 'place' && state.place) return c.toGround(state.place.lat, state.place.lon, 1 + 1.25 * tall, ms);
  if (!r || !app.regionShape) return c.toWhole(homeDist(), homeLon());
  const [x, y, z] = app.regionShape.cap,
    big = app.regionShape.capAngle > 0.5;
  const lat = big ? r.label[1] : Math.asin(z) * R2D,
    lon = big ? r.label[0] : Math.atan2(y, x) * R2D;
  c.toGround(Math.max(-78, Math.min(78, lat)), lon, 1 + Math.max(0.5, Math.min(2.35, app.regionShape.capAngle * 6.6)) * tall, ms);
}
export const centre = (): [number, number] =>
  state.scope === 'place' && state.place
    ? [state.place.lat, state.place.lon]
    : app.region
      ? [app.region.label[1], app.region.label[0]]
      : [0, homeLon()];
const THE =
  /^(United |Netherlands|Philippines|Bahamas|Maldives|Gambia|Democratic Republic|Republic of|Central African|Dominican Rep|Czech Rep|Federated|Vatican|Isle of|Turks)|(Islands|Is\.|Territory|Republic)$/;
/** "India", but "the United States". */
export function scopeName(): string {
  const n = app.region?.name;
  return state.scope === 'earth'
    ? 'the Earth'
    : state.scope === 'place'
      ? (state.place?.name ?? 'you')
      : n
        ? (THE.test(n) ? 'the ' : '') + n
        : '…';
}

// ---------- membership ----------
export interface Row {
  s: Sat;
  t0: number;
  t1: number;
  el?: number;
  az?: number;
  next?: 'in' | 'out';
  seen?: boolean;
}
const p3 = [0, 0, 0];
export function groups(): { a: Row[]; b: Row[]; next: Row[] } {
  const t = state.time,
    a: Row[] = [],
    b: Row[] = [],
    next: Row[] = [];
  if (state.scope === 'earth') return { a, b, next };
  const place = state.scope === 'place' ? state.place : null,
    dark = place ? sunElevation(place.lat, place.lon, t) < -6 : false,
    sun = place ? sunEcef(t) : null;
  for (const [i, p] of app.passes) {
    if (!allPass(app.mask[i]) || app.dead[i]) continue;
    const s = app.sats[i],
      up = p.above.find((q) => q[0] <= t && t < q[1]);
    if (up) {
      const r: Row = { s, t0: up[0], t1: up[1] };
      if (place && app.globe.at(i, t, p3)) {
        const l = look(place.lat, place.lon, p3);
        r.el = l.el;
        r.az = l.az;
        r.seen = dark && s.bright && sunlit(p3, sun!);
      }
      a.push(r);
      if (r.seen) b.push(r);
      continue;
    }
    const soon = p.above.find((q) => q[0] > t && q[0] <= t + 1800000);
    if (soon) next.push({ s, t0: soon[0], t1: soon[1] });
    if (!place) {
      const near = p.reach.find((q) => q[0] <= t && t < q[1]);
      if (near) {
        const inn = soon && soon[0] < near[1];
        b.push({ s, t0: near[0], t1: inn ? soon![0] : near[1], next: inn ? 'in' : 'out' });
      }
    }
  }
  if (place) {
    a.sort((x, y) => (y.el ?? 0) - (x.el ?? 0));
    b.sort((x, y) => (y.el ?? 0) - (x.el ?? 0));
  } else {
    a.sort((x, y) => x.t1 - y.t1 || x.s.id - y.s.id);
    b.sort((x, y) => x.t1 - y.t1 || x.s.id - y.s.id);
  }
  next.sort((x, y) => x.t0 - y.t0);
  return { a, b, next };
}
export let current: ReturnType<typeof groups> = { a: [], b: [], next: [] };
function members(): void {
  if (!app.sats.length) return;
  const e = app.globe.emphTo,
    place = state.scope === 'place',
    on = app.globe.showSats;
  current = groups();
  // for a country or a place, only what is above it, once that is worked out. Held up as a window, the whole sky counts.
  const all = state.scope === 'earth' || !app.passes.size || app.globe.clear;
  for (let i = 0; i < e.length; i++)
    e[i] = on && allPass(app.mask[i]) && !app.dead[i] && all ? (state.scope === 'earth' ? 1.2 : 1) : 0;
  if (on) {
    for (const r of current.a) e[r.s.i] = place ? 2.35 : 3;
    for (const r of current.b) e[r.s.i] = place ? 3.4 : 2;
  }
  if (state.selected >= 0) e[state.selected] = app.globe.mode === 'follow' ? 0.02 : 2.2;
}
export function applyFilters(): void {
  app.mask = masks(app.sats, state.filters);
  members();
  emit('filters');
  saveSoon();
}

// ---------- selection ----------
let rec: SatRec | null = null,
  pathAt = 0;
export function select(i: number, follow = false): void {
  const c = app.cosmos,
    g = app.globe;
  if (state.view !== 'earth') show('earth', '');
  state.selected = i;
  state.follow = false;
  rec = i >= 0 ? json2satrec(app.sats[i].omm as any) : null;
  pathAt = 0;
  g.select(i, i >= 0 ? NASA_MODELS[app.sats[i].id] : undefined);
  c.track = false;
  if (i < 0 && g.mode === 'follow') c.setMode('orbit');
  if (i < 0) repace();
  else {
    if (glide) state.time = bound();
    track(state.time);
    if (follow) setFollow(true);
    else {
      repace();
      if (g.mode === 'orbit') {
        const q = geodetic(g.satPos[0], g.satPos[1], g.satPos[2]),
          r = Math.hypot(...g.satPos) / RE;
        c.toGround(Math.max(-70, Math.min(70, q[0] * R2D)), q[1] * R2D, Math.max(2.5, r * 1.25 + 1.4), 1400);
        c.track = true;
      }
    }
  }
  members();
  emit('selection');
  saveSoon();
}
export function setFollow(v: boolean): void {
  const c = app.cosmos;
  state.follow = v;
  if (v) {
    if (c.distR > 12) c.toEarth(6, 10);
    c.setMode('follow', 1500);
  } else {
    c.setMode('orbit', 1200);
    c.toEarth(3, 1);
    c.track = true;
  }
  repace();
  members();
  emit('selection');
  saveSoon();
}
function track(t: number): void {
  if (!rec || state.selected < 0) return;
  const s = app.sats[state.selected],
    q = stateAt(rec, s, t);
  if (!q) return;
  app.globe.satPos.set(q.slice(0, 3));
  app.globe.satVel.set(q.slice(3, 6));
  live = { alt: 0, lat: 0, lon: 0, speed: q[6] };
  const g = geodetic(q[0], q[1], q[2]);
  live.lat = g[0] * R2D;
  live.lon = g[1] * R2D;
  live.alt = g[2];
  if (Math.abs(t - pathAt) > Math.min(s.period * 60000 * 0.012, 600000)) {
    pathAt = t;
    paths(s, t);
  }
}
export let live = { alt: 0, lat: 0, lon: 0, speed: 0 };
function paths(s: Sat, t: number): void {
  const P = s.period * 60000,
    n = 540,
    ring = new Float64Array((n + 1) * 3),
    g = gmst(t),
    c = Math.cos(g),
    k = Math.sin(g),
    past: number[] = [],
    next: number[] = [];
  for (let i = 0; i <= n; i++) {
    const ms = t + (i / n - 0.5) * P,
      pv = sgp4(rec!, (ms - s.epoch) / 60000) as any;
    if (!pv?.position) return;
    const p = pv.position;
    ring.set([c * p.x + k * p.y, -k * p.x + c * p.y, p.z], i * 3);
  }
  const push = (o: number[], ms: number) => {
    const q = stateAt(rec!, s, ms);
    if (!q) return;
    const f = (RE * 1.0016) / Math.hypot(q[0], q[1], q[2]);
    o.push(q[0] * f, q[1] * f, q[2] * f);
  };
  const lap = Math.min(P, 86400000);
  for (let i = 0; i <= 160; i++) {
    push(past, t - lap * 0.5 * (1 - i / 160));
    push(next, t + (lap * i) / 160);
  }
  app.globe.setPaths(ring, g, past, next);
}
export interface PassOver {
  rise: number;
  set: number;
  max: number;
  azRise: string;
  azSet: string;
  seen: boolean;
  always?: boolean;
}
/** Next time the selected satellite climbs above 10 degrees for a place, within two days. */
export function nextPass(lat: number, lon: number): PassOver | null {
  if (!rec) return null;
  const s = app.sats[state.selected],
    st = s.period < 200 ? 30000 : 120000,
    el = (t: number) => {
      const q = stateAt(rec!, s, t);
      return q ? { ...look(lat, lon, q), q } : null;
    };
  let t = state.time,
    on0 = false,
    rise = 0,
    max = -90,
    a0 = 0,
    seen = false;
  const first = el(t);
  if (!first) return null;
  const cross = (a: number, b: number, up: boolean) => {
    for (let i = 0; i < 16; i++) {
      const m = (a + b) / 2,
        e = el(m);
      if (!e) break;
      if (e.el >= 10 === up) b = m;
      else a = m;
    }
    return b;
  };
  on0 = first.el >= 10;
  if (on0) {
    rise = t;
    a0 = first.az;
  }
  for (const end = t + 2 * 86400000; t < end; t += st) {
    const e = el(t + st);
    if (!e) return null;
    if (!on0 && e.el >= 10) {
      rise = cross(t, t + st, true);
      const r = el(rise)!;
      a0 = r.az;
      on0 = true;
      max = r.el;
    }
    if (on0) {
      max = Math.max(max, e.el);
      if (sunElevation(lat, lon, t + st) < -6 && sunlit(e.q, sunEcef(t + st)) && e.el >= 10) seen = true;
      if (e.el < 10) {
        const set = cross(t, t + st, false),
          z = el(set)!;
        return {
          rise,
          set,
          max: Math.max(max, first.el >= 10 && rise === state.time ? first.el : -90),
          azRise: compass(a0),
          azSet: compass(z.az),
          seen,
        };
      }
    }
  }
  return on0 ? { rise, set: Infinity, max, azRise: compass(a0), azSet: compass(a0), seen, always: true } : null;
}
export const over = (lat: number, lon: number) => countryAt(app.countries, lat, lon)?.name;

// ---------- looking up ----------
/** Up at the sky from your place, towards `at` if given, else to where there is most to see. */
export function lookUp(v: boolean, at?: { az: number; el: number }): void {
  const g = app.globe;
  if (v && state.place && (app.cosmos.focus !== 'earth' || app.cosmos.distR > 14)) {
    setTimeout(() => {
      if (state.scope === 'place' && state.view === 'earth') lookUp(true, at);
    }, 400);
    return;
  }
  if (v && state.place) {
    if (state.selected >= 0) select(-1);
    g.place = state.place;
    const best = current.b[0] ?? current.a[0];
    g.look = { az: at?.az ?? best?.az ?? 180, el: at?.el ?? 42, fov: g.width < g.height ? 88 : 74, va: 0, ve: 0 };
    app.cosmos.setMode('sky', 1700);
  } else leaveSky(true);
  emit('view');
}
function leaveSky(back = false): void {
  if (app.globe.mode === 'sky') {
    app.cosmos.setMode('orbit', 1400);
    if (back) frame(1400);
    emit('view');
  }
}
export function nearestCity(lat: number, lon: number): string {
  let b = '',
    d = 70;
  for (const c of app.cities) {
    if (Math.abs(c[3] - lat) > 1) continue;
    const q = Math.hypot(c[3] - lat, (c[4] - lon) * Math.cos(lat * D2R)) * 111;
    if (q < d) {
      d = q;
      b = c[0];
    }
  }
  return b;
}
export function locate(): Promise<Place> {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('blocked'));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, name: 'you' }),
      (e) => no(new Error(e.code === 1 ? 'blocked' : 'failed')),
      { timeout: 12000, maximumAge: 600000 },
    );
  });
}

// ---------- in and out ----------
/** What the panel, clock and address should be about. The camera moves on its own. */
function show(view: 'earth' | 'deep' | 'stars' | 'galaxies', body: string): void {
  if (state.view === view && state.body === body) return;
  const crossed = state.view !== view;
  state.view = view;
  state.body = body;
  document.body.dataset.view = view;
  if (view === 'deep') {
    void app.space.load();
    void app.visits.load().catch(() => {});
  }
  if (view !== 'earth')
    void app.stars.load().catch(() => {
      if (state.view === 'stars') toast('The stars couldn’t load. Check your connection and try again.');
    });
  if (view === 'stars' || view === 'galaxies') void app.won.load().catch(() => {});
  if (view === 'galaxies')
    void app.gal.load().catch(() => {
      if (state.view === 'galaxies') toast('The galaxies couldn’t load. Check your connection and try again.');
    });
  const o = view === 'stars' ? starOf(body) : null;
  app.won.selected = view === 'galaxies' && /^w\d+$/.test(body) ? +body.slice(1) : -1;
  app.gal.selected = view === 'galaxies' && body[0] === 'g' ? +body.slice(1) : -1;
  app.cosmos.hole.selected = view === 'galaxies' && body.startsWith('hole:') ? +body.slice(5) : -1;
  app.stars.selected = o ? o.i : -1;
  if (body[0] !== 'c' || view !== 'stars') app.stars.figure = -1;
  document.body.dataset.still = String(
    view === 'galaxies' ? !body.startsWith('hole') : view === 'stars' && !(o && app.stars.sysOf.has(o.i)),
  );
  if (watched) goLive();
  app.visits.choose(view === 'deep' ? body : '');
  app.space.choose(view === 'deep' ? body : '');
  app.cosmos.link = view === 'deep' && body.startsWith('pair') ? ends() : null;
  if (view !== 'earth' && state.selected >= 0) {
    state.selected = -1;
    state.follow = false;
    rec = null;
    app.globe.select(-1);
    app.cosmos.track = false;
    members();
  }
  repace(crossed);
  emit('view');
  emit('selection');
  saveSoon();
}
/** Follow the camera when a visitor zooms by hand: past a certain distance the page is about the Solar System, and back inside it is about satellites. */
let hush = 0;
/** Whether the page was last drawn for a view from beside a lander. */
let wasDown = false;
/** Do something in a while, counted in drawn frames' time, so a slow device never gets ahead of itself. */
const due: { at: number; f: () => void }[] = [];
const later = (ms: number, f: () => void) => void due.push({ at: performance.now() + ms, f });
function follow(): void {
  const c = app.cosmos;
  if (c.flying || performance.now() < hush || app.globe.mode !== 'orbit') return;
  if (state.view === 'deep' && state.body.startsWith('pair')) return; // it is about both, wherever the camera is
  const ly = c.lightYears,
    out = ly < 4e5 ? 'mw' : ly > 2.5e10 ? 'all' : '';
  if (c.sysI >= SPOT) {
    const i = c.sysI - SPOT,
      s = app.won.list[i],
      u = app.won.unit(i);
    return show(
      'galaxies',
      ly < Math.max(u * 60, s.ly < 2.5e5 ? 40 : 0)
        ? `w${i}`
        : s.ly < 2.5e5
          ? ly < 6e4
            ? 'sights'
            : out
          : ly > 2.5e10
            ? 'all'
            : '',
    );
  }
  if (c.sysI >= HOLE) {
    if (ly > 400) show('galaxies', out);
    else if (state.view !== 'galaxies' || !state.body.startsWith('hole')) show('galaxies', 'hole');
    return;
  }
  if (c.sysI >= GAL) {
    const i = c.sysI - GAL;
    return show('galaxies', ly < 16 * app.gal.radius(i) ? `g${i}` : '');
  }
  if (state.view === 'galaxies' && state.body === 'sights' && ly > 400 && ly < 6e4) return;
  if (ly > (state.view === 'galaxies' ? 6000 : 9000)) return show('galaxies', out);
  const stars = c.lightYears > (state.view === 'stars' && !starOf(state.body) ? IN : OUT);
  if (stars) {
    if (state.view !== 'stars' || (starOf(state.body) && c.sysI !== starOf(state.body)!.i))
      show('stars', c.sysI ? `s${c.sysI}` : '');
    else if (state.body[0] === 's' && c.lightYears > 3 && !c.sysI) show('stars', '');
    return;
  }
  if (c.sysI) {
    const j = c.focus[0] === 'x' && c.out < 0.5 ? +c.focus.slice(1) : -1;
    return show('stars', `s${c.sysI}${j >= 0 ? `:${j}` : ''}`);
  }
  const down = LANDERS.has(c.focus);
  if (down && state.body !== c.focus) return show('deep', c.focus);
  if (down !== wasDown) {
    wasDown = down;
    emit('selection');
  }
  const host = state.view === 'deep' && app.visits.host(state.body);
  if (host && app.visits.wide(state.body) && c.out >= 0.5) return;
  if (host && worldOf(c.focus) === host && c.out < 0.5 && (host !== 'earth' || c.distR > Math.min(RETURN, holdR))) return;
  const deep = c.focus !== 'earth' || c.distR > (state.view !== 'earth' ? RETURN : LEAVE);
  show(deep ? 'deep' : 'earth', deep && c.out < 0.5 && !c.adrift ? c.focus : '');
}
/** 's123' is a star, 's123:2' its third planet. */
export function starOf(body: string): { i: number; j: number } | null {
  const m = body.match(/^s(\d+)(?::(\d+))?$/);
  return m ? { i: +m[1], j: m[2] === undefined ? -1 : +m[2] } : null;
}
const starsReady = async (): Promise<boolean> => {
  try {
    await app.stars.load();
    return true;
  } catch {
    toast('The stars couldn’t load. Check your connection and try again.');
    return false;
  }
};
export async function toStars(): Promise<void> {
  leaveSky();
  if (!(await starsReady())) return;
  const c = app.cosmos.sysI < GAL ? app.cosmos.sysI : 0;
  show('stars', '');
  app.stars.figure = -1;
  app.cosmos.toStars(0, c);
}
export async function openStar(i: number, j = -1): Promise<void> {
  leaveSky();
  if (!(await starsReady())) return;
  if (!i) return wholeSystem();
  show('stars', `s${i}${j >= 0 ? `:${j}` : ''}`);
  app.cosmos.toStar(i, j);
}
export async function openFigure(j: number): Promise<void> {
  leaveSky();
  if (!(await starsReady())) return;
  show('stars', `c${j}`);
  app.cosmos.toFigure(j);
  emit('selection');
}
const galaxiesReady = async (): Promise<boolean> => {
  if (!(await starsReady())) return false;
  try {
    await app.gal.load();
    return true;
  } catch {
    toast('The galaxies couldn’t load. Check your connection and try again.');
    return false;
  }
};
/** All the galaxies, or only our own neighbourhood. */
export async function toGalaxies(near = false): Promise<void> {
  leaveSky();
  if (!(await galaxiesReady())) return;
  show('galaxies', '');
  if (near) app.cosmos.toLocal();
  else app.cosmos.toGalaxies();
}
export async function toMilkyWay(): Promise<void> {
  leaveSky();
  if (!(await galaxiesReady())) return;
  show('galaxies', 'mw');
  app.cosmos.toMilkyWay();
}
export async function openGalaxy(i: number): Promise<void> {
  leaveSky();
  if (!(await galaxiesReady())) return;
  if (!app.gal.list[i]) return toGalaxies();
  show('galaxies', `g${i}`);
  app.cosmos.toGalaxy(i);
}
/** The black hole; with `stars`, far enough back to see what circles it. */
export async function toHole(stars = false): Promise<void> {
  leaveSky();
  if (!(await galaxiesReady())) return;
  show('galaxies', 'hole');
  app.cosmos.toHole(stars);
}
export async function openOrbiter(i: number): Promise<void> {
  leaveSky();
  if (!(await galaxiesReady())) return;
  const c = app.cosmos,
    far = c.sysI < HOLE || c.dist < 2500 || c.dist > 4e6;
  show('galaxies', `hole:${i}`);
  if (far) c.toHole(true);
}
const wondersReady = async (): Promise<boolean> => {
  if (!(await galaxiesReady())) return false;
  try {
    await app.won.load();
    return true;
  } catch {
    toast('The nebulae couldn’t load. Check your connection and try again.');
    return false;
  }
};
/** The list of nebulae, clusters and records, with our corner of the Milky Way behind it. */
export async function toSights(fly = true): Promise<void> {
  leaveSky();
  if (!(await wondersReady())) return;
  show('galaxies', 'sights');
  if (fly) app.cosmos.toNearby();
}
export async function openSight(i: number): Promise<void> {
  leaveSky();
  if (!(await wondersReady())) return;
  if (!app.won.list[i]) return toSights();
  show('galaxies', `w${i}`);
  app.cosmos.toSpot(i);
}
/** All the way out: everything that can be seen. */
export async function toEverything(): Promise<void> {
  leaveSky();
  if (!(await wondersReady())) return;
  show('galaxies', 'all');
  app.cosmos.toGalaxies(1.72e11);
}
starLink.far = (b) => {
  if (b === 'sights' || b === 'all') return b;
  if (/^w\d+$/.test(b)) return 'w' + (app.won.list[+b.slice(1)]?.id ?? '');
  const p = (t: string) => t.normalize('NFD').replace(/[^a-z0-9]/gi, '');
  return b === 'mw'
    ? 'milkyway'
    : b === 'hole'
      ? 'centre'
      : b.startsWith('hole:')
        ? 'centreQ' + SSTARS[+b.slice(5)].n
        : 'n' + p(app.gal.list[+b.slice(1)]?.n ?? '');
};
/** The body that a link's words stand for, '' when nothing is called that, or null when the list it is in didn't load. */
async function farWords(t: string): Promise<string | null> {
  const p = (x: string) => x.normalize('NFD').replace(/[^a-z0-9]/gi, '');
  if (t === 'milkyway') return 'mw';
  if (t === 'sights' || t === 'all') return t;
  if (t[0] === 'w') {
    if (!(await wondersReady())) return null;
    const i = app.won.id(t.slice(1));
    return i < 0 ? 'sights' : `w${i}`;
  }
  if (t.startsWith('centre')) {
    const i = SSTARS.findIndex((s) => s.n === t.slice(7));
    return i < 0 ? 'hole' : `hole:${i}`;
  }
  if (!(await galaxiesReady())) return null;
  const i = app.gal.list.findIndex((g) => p(g.n) === t.slice(1));
  return i < 0 ? '' : `g${i}`;
}
async function farBody(t: string): Promise<void> {
  const b = await farWords(t);
  if (b === null) return;
  if (b === 'mw') return toMilkyWay();
  if (b === 'sights') return toSights();
  if (b === 'all') return toEverything();
  if (b === 'hole') return toHole();
  if (b.startsWith('hole:')) return openOrbiter(+b.slice(5));
  return !b ? toGalaxies() : b[0] === 'w' ? openSight(+b.slice(1)) : openGalaxy(+b.slice(1));
}
starLink.write = (b) => {
  const o = starOf(b),
    st = app.stars,
    p = (t: string) => t.normalize('NFD').replace(/[^a-z0-9]/gi, '');
  if (b[0] === 'c') return 'c' + p(st.figures[+b.slice(1)]?.name ?? '');
  if (!o || !st.ready) return '';
  return (
    (st.sysOf.has(o.i) ? 'p' + p(st.sysOf.get(o.i)!.n) : st.hip[o.i] ? 'h' + st.hip[o.i] : 'n' + p(st.name(o.i))) +
    (o.j >= 0 ? `Q${o.j}` : '')
  );
};
/** Undo starLink, as farWords does. */
async function starWords(t: string): Promise<string | null> {
  if (!(await starsReady())) return null;
  const st = app.stars,
    p = (x: string) => x.normalize('NFD').replace(/[^a-z0-9]/gi, ''),
    m = t.match(/^(.)(.*?)(?:Q(\d+))?$/);
  if (!m) return '';
  const v = m[2];
  if (m[1] === 'c') {
    const k = st.figures.findIndex((f) => p(f.name) === v);
    return k < 0 ? '' : `c${k}`;
  }
  const i =
    m[1] === 'p'
      ? (st.systems.find((q) => p(q.n) === v)?.i ?? -1)
      : m[1] === 'h'
        ? st.hip.indexOf(+v)
        : ([...st.names].find(([, e]) => p(e.n[0] ?? '') === v)?.[0] ?? -1);
  return i > 0 ? `s${i}${m[3] ? `:${m[3]}` : ''}` : '';
}
async function starBody(t: string): Promise<void> {
  const b = await starWords(t);
  if (b === null) return;
  const o = starOf(b);
  return o ? openStar(o.i, o.j) : b ? openFigure(+b.slice(1)) : toStars();
}
/** Open a star or a galaxy by the words that a link has for it. */
export const openWords = (view: 'stars' | 'galaxies', words: string): Promise<void> =>
  view === 'stars' ? starBody(words) : farBody(words);
export async function toDeep(id = ''): Promise<void> {
  leaveSky();
  app.stars.figure = -1;
  const sp = app.space;
  if (id === 'earth') return toEarth();
  if (id.startsWith('pair')) return toPair();
  app.visits.listed = id === 'missions' || (app.visits.listed && !sp.bodies.has(id) && !id.startsWith('sites:'));
  if (app.visits.host(id)) return toVisit(id);
  if (id && !sp.bodies.has(id) && !sp.ready) {
    void sp.load();
    for (let i = 0; i < 60 && !sp.ready; i++) await new Promise((r) => setTimeout(r, 100));
  }
  show('deep', id);
  if (id) app.cosmos.toBody(id);
  else app.cosmos.overview();
}
/** The two things being compared, both in the picture when they are in the Solar System. */
export async function toPair(): Promise<void> {
  leaveSky();
  app.stars.figure = -1;
  const two = ends();
  await app.space.load().catch(() => {});
  show('deep', `pair:${pairWords()}`);
  emit('selection');
  if (two) app.cosmos.toPair(...two);
}
/** Asteroids going past, places on other worlds, craft circling them. */
const ORBITED = new Set<string>(MISSIONS.filter((m) => m.k === 'orbit').map((m) => m.at));
let holdR = 0;
/** A day on Mars, in ms. */
const SOL = 88775244;
const tall = () => innerWidth < innerHeight;
async function toVisit(id: string): Promise<void> {
  const v = app.visits,
    c = app.cosmos,
    lost = (what: string) => () => toast(`${what} couldn’t load. Check your connection and try again.`);
  if (id === state.body && v.trip) {
    v.trip = false;
    if (watched) goLive();
    emit('selection');
  }
  if (id === 'passes' || id.startsWith('near:')) await v.load().catch(lost('The asteroids'));
  if (id === 'missions' || id.startsWith('flew:')) await v.loadVoyages().catch(lost('The missions'));
  const m = missionOf(id);
  overPath = '';
  if (m?.trip) void v.loadTrips().catch(() => {});
  if (m && ROUTES.has(id)) void c.trail.load(id);
  if (m || id.startsWith('sites:')) {
    void app.space.load();
    void v.loadOrbiters().catch(() => {});
  }
  show('deep', id);
  if (v.wide(id)) return c.overview();
  if (glide) c.foresee(bound());
  const f = v.face(tall());
  if (id === 'passes' || (id.startsWith('near:') && !f)) {
    const d = MOON_KM * (tall() ? 6.6 : 4.4) * U;
    holdR = 0.3 * (d / E);
    return c.toView(c.dirAbove(), d);
  }
  if (f) {
    const d = Math.max(f.km * (tall() ? 6.4 : 5) * U, 9 * E);
    holdR = 0.4 * (d / E);
    return c.toView(f.dir, d);
  }
  if (m?.site) return c.toSite(m.at, v.above(m));
  if (id === 'sites:moon' || (m && m.at === 'moon' && m.k !== 'orbit')) return c.toSite('moon', v.nearSide());
  if (m?.k === 'orbit') {
    hush = performance.now() + 60000;
    await v.loadOrbiters().catch(() => {});
    hush = 0;
    if (state.body !== id) return;
    if (glide) c.foresee(bound());
    const o = v.over(m);
    if (o) return c.toSite(m.at, o.dir, o.km * U);
  }
  c.toBody(v.host(id));
}
/** Down to the lander that the page is about, or back up over it from there or from its path. */
export function toLander(): void {
  const c = app.cosmos;
  if (LANDERS.has(c.focus) || onPath()) return void toVisit(state.body);
  c.toLander(state.body);
  overPath = '';
  emit('selection');
}
/** The mission whose whole path the camera was last sent to. */
let overPath = '';
export const onPath = () => overPath !== '' && overPath === state.body && !LANDERS.has(app.cosmos.focus);
/** Up to where the whole path of the mission on the page is in view, by daylight. */
export async function toPath(): Promise<void> {
  const id = state.body,
    r = await app.cosmos.trail.load(id);
  if (state.body !== id) return;
  if (!r) return toast('The path couldn’t load. Check your connection and try again.');
  const e = extent(r),
    on = missionOf(id)!.at,
    t = app.cosmos.daylight(on, e.lat, e.lon, state.time);
  app.visits.trip = false;
  if (t !== state.time) {
    glideTo(t, 3500);
    watched = true;
  }
  overPath = id;
  app.cosmos.toPath(id, on, e);
  emit('selection');
}
/** Let the rover drive its whole way in about half a minute. */
export function watchDrive(): void {
  const r = app.cosmos.trail.routes.get(state.body),
    t = r && dates(r);
  if (!t) return;
  const e = extent(r),
    from = app.cosmos.daylight(missionOf(state.body)!.at, e.lat, e.lon, t[0]);
  replay(from, from + Math.ceil((t[1] - from) / SOL) * SOL, 32000);
  stride = { from, at: from, day: SOL };
}
/** The clock at the moment it touched down, so the Sun and the Earth stand where they stood, or back to now. */
export function toTouchdown(): void {
  if (watched) return goLive();
  setTime(LANDERS.get(state.body)!.down);
  watched = true;
  emit('selection');
}
export const away = () => watched;
/** Set the clock a little before, let it run fast, and stop a little after. */
export function watch(): void {
  const v = app.visits,
    w = v.path,
    f = v.face(tall());
  if (!w || !f) return;
  const a = J2000 + w.track.pt[0] * 86400000,
    z = J2000 + w.track.pt[w.track.pt.length - 1] * 86400000,
    p = v.passOf(state.body),
    lead = p ? ((f.km * 1.9) / p.v) * 1000 : 0,
    t0 = p ? Math.max(a, v.when(p) - lead) : a + 60000,
    t1 = p ? Math.min(z, v.when(p) + lead * 1.1) : z - 60000;
  replay(t0, t1, p ? 22000 : 32000);
}
/** Run the clock from one moment to another in about so many ms, and stop there. */
export function replay(t0: number, t1: number, ms: number): void {
  setTime(t0);
  const want = (t1 - t0) / ms;
  setRate(rates().reduce((x, r) => (Math.abs(Math.log(r / want)) < Math.abs(Math.log(x / want)) ? r : x)));
  watchEnd = t1;
  watched = true;
  emit('selection');
}
export const watching = () => watchEnd > 0;
/** Follow a flight from launch to arrival, or an arrival into its first orbits. */
export async function watchTrip(): Promise<void> {
  const v = app.visits,
    id = state.body;
  await v.loadTrips().catch(() => toast('The flight couldn’t load. Check your connection and try again.'));
  if (state.body !== id || !v.trips.has(id)) return;
  v.trip = true;
  const f = v.face(tall());
  if (!f) return;
  const d = f.km * (tall() ? 5.2 : 3.9) * U;
  holdR = 0.4 * (d / E);
  emit('selection');
  app.cosmos.toView(f.dir, d, 0, v.stage(id));
  later(app.cosmos.reduced ? 0 : 1600, () => {
    if (state.body === id && v.trip) watch();
  });
}
/** One step back from a page about any of these. */
export function upFrom(id: string): string {
  const v = app.visits,
    at = missionOf(id)?.at ?? (v.wide(id) ? '' : v.voyageOf(id)?.at);
  return id.startsWith('near:')
    ? 'passes'
    : v.listed && id !== 'missions'
      ? 'missions'
      : at
        ? `sites:${at}`
        : id.startsWith('sites:')
          ? id.slice(6)
          : id.startsWith('flew:')
            ? 'missions'
            : '';
}
export function wholeSystem(): void {
  leaveSky();
  app.stars.figure = -1;
  show('deep', '');
  app.cosmos.overview();
}
export async function toEarth(): Promise<void> {
  show('earth', '');
  hush = performance.now() + 900;
  if (glide) await new Promise<void>((r) => later(Math.min(600, glide?.ms ?? 0), r));
  frame();
}
/** NASA's newest day over the usual Earth. Fetched the first time someone asks for it. */
let todayBusy = false;
export function setToday(v: boolean): void {
  const g = app.globe;
  g.showToday = v;
  if (!v || g.today || todayBusy) return;
  todayBusy = true;
  void loadToday((u, d) => g.loadToday(u, d).then(() => emit('view')), g.fine ? 8192 : 4096).then(() => {
    todayBusy = false;
    if (!g.today) {
      g.showToday = false;
      toast('NASA’s picture couldn’t load. Check your connection and try again.');
    }
    emit('view');
  });
}
/** Aurora on the globe, for the switch in Options or while its page is open. NOAA makes a new picture every few minutes. */
const wants = { option: false, page: false };
let auroraAt = 0;
export async function setAurora(by: keyof typeof wants, v: boolean): Promise<void> {
  wants[by] = v;
  const on = () => wants.option || wants.page;
  app.globe.showAurora = on();
  if (!on() || Date.now() - auroraAt < 9 * 60000) return;
  auroraAt = Date.now();
  try {
    app.aurora = await loadAurora();
    app.auroraLost = false;
    app.globe.setAurora(app.aurora.chance);
    setTimeout(() => void setAurora(by, wants[by]), 10 * 60000);
  } catch {
    auroraAt = 0;
    app.auroraLost = !app.aurora;
    if (wants.option && !wants.page) toast('NOAA’s aurora forecast couldn’t load. Check your connection and try again.');
  }
  emit('view');
}
// a function of the old kind, because the list of switches names it before this file has run
export function auroraOn(): boolean {
  return wants.option;
}
/** Turn the satellites off for a clear view of the Earth. One you have chosen is still drawn. */
export function setSatellites(v: boolean): void {
  app.globe.showSats = v;
  members();
}

// ---------- address ----------
let st = 0,
  /** The view that the address asked for, until it is on show. Until then the address and the page's own text stay as they are. */
  wanted = '';
const chosen = () => (state.selected >= 0 ? app.sats[state.selected].id : pending);
/** The view on show, written as in a link but without the time. */
export const viewNow = () => wanted || encode(chosen(), false);
/** What follows # in a link to the view on show. */
export const linkWords = () => wanted || encode(chosen());
/** The address of the view on show, or of the one it is on the way to. */
export const linkNow = () => addressOf(linkWords());
/** Still on the way to the view this page is for. */
export const arriving = () => !!wanted && wanted === HERE;
function arrived(): void {
  if (!wanted) return;
  wanted = '';
  emit('view');
  emit('selection');
  saveSoon();
}
/** Bring the address up to date with what is on show. */
export function saveSoon(): void {
  clearTimeout(st);
  st = window.setTimeout(() => {
    if (wanted || EMBED) return;
    document.title = titleOf(viewNow());
    try {
      history.replaceState(null, '', linkNow());
    } catch {
      /* a locked-down frame keeps its address */
    }
  }, 350);
}
let pending: number | null = null;
/** A word at the bottom of the screen. With a button at its end it stays long enough to be pressed. */
export const toast = (t: string, more?: { name: string; go: () => void }) => {
  const e = document.getElementById('toast')!;
  e.textContent = t;
  if (more) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = more.name;
    b.onclick = more.go;
    e.append(' ', b, '.');
  }
  e.classList.add('on');
  clearTimeout(toastT);
  // still there for someone who comes back from another tab
  const off = () => (document.hidden ? void (toastT = window.setTimeout(off, 5000)) : e.classList.remove('on'));
  toastT = window.setTimeout(off, more ? 10000 : 3200);
};
let toastT = 0;

/** Stand where the code of an embedded map says, once what it is about has been reached. */
export function standAsAsked(words: string): void {
  const v = words.split('-').reduce<Viewpoint | null>((a, w) => a ?? unpack(w), null);
  if (!v) return;
  const c = app.cosmos,
    // an event first shows itself, which moves the camera too
    since = performance.now() + (state.item ? 3400 : 700);
  const wait = setInterval(() => {
    if (wanted || c.flying || glide || performance.now() < since || (state.follow && c.globe.mode !== 'follow')) return;
    clearInterval(wait);
    const id = [...app.space.bodies.keys(), ...LANDERS.keys(), ...app.space.craft.map((k) => k.id)].find(
      (k) => k.replace(/[^a-z0-9]/gi, '') === v.focus,
    );
    c.stand(v, c.sysI ? undefined : id);
  }, 100);
}
// ---------- start ----------
export async function start(): Promise<void> {
  wanted = location.hash.slice(1) || HERE;
  const link = decode(wanted);
  if (link.late) toast('That moment is too far from today to work out, so this is now.');
  pending = link.norad;
  const wantDeep = state.view === 'deep',
    wantStars = state.view === 'stars',
    wantFar = state.view === 'galaxies',
    phone = matchMedia('(pointer: coarse)').matches || innerWidth < 761;
  state.view = 'earth';
  const c = (app.cosmos = new Cosmos(document.getElementById('gl') as HTMLCanvasElement, phone)),
    g = (app.globe = c.globe);
  app.space = c.space;
  app.stars = c.stars;
  app.gal = c.gal;
  app.won = c.won;
  app.visits = c.visits;
  app.visits.onChange = () => emit('selection');
  app.cosmos.trail.onChange = () => emit('selection');
  app.won.onChange = () => {
    void c.renderer.compileAsync(c.scene, c.camera).catch(() => {});
    emit('selection');
  };
  app.gal.onChange = () => {
    void c.renderer.compileAsync(c.scene, c.camera).catch(() => {});
    emit('selection');
  };
  app.stars.onChange = () => {
    void c.renderer.compileAsync(c.scene, c.camera).catch(() => {});
    emit('selection');
  };
  c.reduced = g.reduced = c.space.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  app.space.onChange = () => emit('selection');
  try {
    app.geoAllowed = !!navigator.geolocation && ((document as any).featurePolicy?.allowsFeature?.('geolocation') ?? true);
  } catch {
    app.geoAllowed = false;
  }
  c.update(state.time, 0.016, performance.now());
  c.open(g.reduced ? homeDist() : 11, homeLon());
  emit('view');
  const earth = g.loadEarth().catch(() => {});
  void loadSky()
    .then(async (s) => {
      const m = await c.texture('./tex/milkyway.webp').catch(() => null);
      c.setStars(new StarField(s, m, c.px));
    })
    .catch(() => {});
  void loadCities().then((k) => {
    app.cities = k;
    emit('scope');
  });
  await loadBorders()
    .then(({ list, arcs }) => {
      app.countries = list.sort((a, b) => a.name.localeCompare(b.name));
      g.setBorders(arcs);
      if (state.scope === 'country') {
        target();
        repace();
      }
      emit('scope');
    })
    .catch(() => {});
  if (wantStars) {
    hush = performance.now() + 60000;
    void starBody(link.body).finally(() => {
      hush = 0;
      arrived();
    });
  }
  if (wantFar) {
    hush = performance.now() + 60000;
    void farBody(link.body).finally(() => {
      hush = 0;
      arrived();
    });
  }
  if (!wantDeep && !wantStars && !wantFar && !g.reduced)
    void earth.then(() => {
      if (!c.flying && c.focus === 'earth' && c.distR > 10.9) frame(2600);
    });
  else if (!wantDeep && !wantStars && !wantFar) frame();
  await fetchOrbits();
  if (wantDeep) void toDeep(link.body && !c.space.bodies.has(link.body) ? await craftId(link.body) : link.body).finally(arrived);
  else if (!wantStars && !wantFar && (!pending || app.error)) arrived();
  if (phone) g.nearMost = 110;
  const warm = (k = 6) => {
    if (!k) return;
    g.readyNear();
    setTimeout(() => warm(k - 1), 350);
  };
  setTimeout(warm, 2600);
  await earth;
  setTimeout(() => {
    void app.space.load();
    setTimeout(
      () =>
        void g
          .loadFine()
          .then(() => c.loadSkyFine())
          .catch(() => {}),
      1500,
    );
  }, 1200);
}
/** Links drop the hyphens from names such as voyager-1. */
async function craftId(plain: string): Promise<string> {
  const sp = app.space;
  void sp.load();
  for (let i = 0; i < 80 && !sp.ready; i++) await new Promise((r) => setTimeout(r, 100));
  const id = (p: string) => [...sp.bodies.keys(), ...sp.craft.map((k) => k.id)].find((k) => k.replace(/[^a-z0-9]/gi, '') === p);
  if (plain.startsWith('pair')) {
    // stars and galaxies come with a letter for their list, and then the second one stands apart
    const words = plain.includes('-v')
        ? plain.slice(4).split('-v')
        : plain
            .slice(4)
            .split('V')
            .map((w) => 'D' + w),
      end = async (w = ''): Promise<Thing | null> => {
        const view = ({ D: 'deep', S: 'stars', G: 'galaxies' } as const)[w[0]],
          t = w.slice(1),
          body = view === 'deep' ? id(t) : view === 'stars' ? await starWords(t) : view ? await farWords(t) : '';
        return view && body ? { view, body } : null;
      };
    setPair([await end(words[0]), await end(words[1])]);
    return 'pair';
  }
  const c = id(plain);
  if (c) return c;
  if (plain.startsWith('near')) await app.visits.load().catch(() => {});
  if (plain.startsWith('flew')) await app.visits.loadVoyages().catch(() => {});
  return app.visits.fromLink(plain);
}
export async function fetchOrbits(): Promise<void> {
  app.phase = 'loading';
  app.error = null;
  emit('data');
  try {
    const c = await loadCatalog((b) => {
      app.bytes = b;
      emit('progress');
    });
    app.sats = c.sats;
    app.byId = new Map(c.sats.map((s) => [s.id, s]));
    app.fetchedAt = c.fetchedAt;
    app.via = c.via ?? '';
    app.problem = c.problem || (navigator.onLine === false ? 'offline' : '');
    app.dead = new Uint8Array(c.sats.length);
    app.mask = masks(c.sats, state.filters);
    app.globe.setSats(c.sats);
    worker.postMessage({ type: 'init', omms: c.sats.map((s) => s.omm), now: state.time });
    if (pending) {
      const s = app.byId.get(pending),
        f = state.follow;
      const stop = setInterval(() => {
        if (app.phase !== 'ready') return;
        clearInterval(stop);
        pending = null;
        if (s) select(s.i, f);
        arrived();
      }, 60);
    }
  } catch (e) {
    app.phase = 'error';
    const d = e as DataError;
    app.error =
      d.kind === 'offline'
        ? {
            title: 'You’re offline',
            text: 'Orbits load once and are then kept on this device. Connect to the internet and try again.',
          }
        : {
            title: 'Orbits didn’t load',
            text: `${d.message || 'The data source did not answer'}. The globe still works, but there are no satellites to show yet.`,
          };
    emit('data');
  }
}

// ---------- frame loop ----------
/** Test hook: draw no more often than this, so a software renderer leaves time for everything else. */
export const hold = { every: 0, took: 0 };
let prev = 0,
  ui = 0,
  acc = 0,
  cnt = 0,
  quality = 0;
export function loop(now: number): void {
  requestAnimationFrame(loop);
  if (document.hidden) {
    prev = now;
    lastReal = Date.now();
    return;
  }
  if (hold.every && now - prev < hold.every) return;
  const raw = (now - prev) / 1000,
    dt = Math.min(0.1, raw),
    c = app.cosmos;
  prev = now;
  for (let i = due.length - 1; i >= 0; i--) if (performance.now() >= due[i].at) due.splice(i, 1)[0].f();
  tickClock();
  const t = state.time;
  wantFrames();
  if (state.selected >= 0) track(t);
  app.globe.stale = Math.abs(t - Date.now()) > CONFIG.timeRangeMs * 1.05;
  c.update(t, dt, now);
  c.render();
  follow();
  if (c.distR > 20 || c.focus !== 'earth') void app.space.load();
  if (c.out > 0.6) void app.stars.load().catch(() => {});
  if (c.focus === 'earth' && c.distR > 30 && c.out < 0.5) void app.visits.load().catch(() => {});
  if (ORBITED.has(worldOf(c.focus)) && c.out < 0.5) void app.visits.loadOrbiters().catch(() => {});
  if (now - ui > 240) {
    ui = now;
    if (state.view === 'earth' && state.scope !== 'earth') {
      wantPasses();
      if (app.phase === 'ready' && !glide) members();
    }
    emit('time');
  }
  // Drop detail when frames run long, restore nothing: a steady picture beats a flickering one.
  if (hold.every) return;
  if (raw < 0.25) {
    slow = 0;
    acc += raw;
    if (++cnt >= 50) {
      const ms = (acc / cnt) * 1000;
      acc = cnt = 0;
      if (ms > 27) lighter();
    }
  } else if (raw < 4 && ++slow >= 5) {
    slow = 0;
    lighter();
  }
}
let slow = 0;
function lighter(): void {
  if (quality >= 5) return;
  quality++;
  const px = app.globe.px;
  if (quality === 1) resize(Math.max(1, px * 0.75));
  else if (quality === 2) app.globe.showNear = false;
  else if (quality === 3) resize(Math.max(0.8, px * 0.75));
  else if (quality === 4) app.cosmos.glow = false;
  else resize(Math.max(0.6, px * 0.75));
}
let dprCap = 2;
export function resize(cap = dprCap): void {
  dprCap = cap;
  const w = innerWidth,
    h = innerHeight,
    d = Math.min(devicePixelRatio || 1, cap);
  app.cosmos.resize(w, h, d);
}
