/** Eclipses of the Sun and the Moon: when, where on the Earth, and what one place gets to see. Frame: Earth-fixed axes, in km. */
import {
  Body,
  EclipseKind,
  GeoVector,
  NextGlobalSolarEclipse,
  NextLunarEclipse,
  Observer,
  RotateVector,
  Rotation_EQJ_EQD,
  SearchGlobalSolarEclipse,
  SearchLocalSolarEclipse,
  SearchLunarEclipse,
  SiderealTime,
} from 'astronomy-engine';
import { D2R, R2D, RE, ecef, geodetic, look } from './astro.ts';
import type { Entry } from './calendar.ts';
import { AU, type V3n } from './ephem.ts';

const SUN_KM = 695700,
  MOON_KM = 1737.4,
  POLE = 6356.752 / RE,
  MIN = 60000,
  DAY = 864e5;

export interface Eclipse {
  of: 'sun' | 'moon';
  kind: 'total' | 'annular' | 'partial';
  /** The middle of it for the whole Earth. */
  peak: number;
  /** From the first bite to the last, anywhere on the Earth. */
  from: number;
  to: number;
  /** Where the Sun is covered longest. Missing when the middle of the shadow misses the Earth. */
  spot?: [lat: number, lon: number];
}
/** What a place gets of one. */
export interface Seen {
  from: number;
  to: number;
  /** When most is covered while it is above the horizon, and how high it then stands. */
  best: number;
  el: number;
  az: number;
  /** The part of its face that is covered then, from 0 to 1. */
  part: number;
  /** While all of it is covered, or a ring is left. */
  full?: [number, number];
}

const KIND: Partial<Record<EclipseKind, Eclipse['kind']>> = {
  [EclipseKind.Total]: 'total',
  [EclipseKind.Annular]: 'annular',
  [EclipseKind.Partial]: 'partial',
};
/** The next ones, soonest first. Those in which the Moon only dims a little are left out: hardly anyone notices them. */
export function eclipses(after: number, count: number): Eclipse[] {
  const out: Eclipse[] = [];
  let s = SearchGlobalSolarEclipse(new Date(after - 0.2 * DAY)),
    m = SearchLunarEclipse(new Date(after - 0.2 * DAY));
  for (let i = 0; i < count; i++, s = NextGlobalSolarEclipse(s.peak)) {
    const peak = s.peak.date.getTime();
    out.push({
      of: 'sun',
      kind: KIND[s.kind]!,
      peak,
      ...touches(peak),
      ...(s.latitude === undefined ? {} : { spot: [s.latitude, s.longitude!] }),
    });
  }
  for (let n = 0; n < count; m = NextLunarEclipse(m.peak)) {
    if (!KIND[m.kind]) continue;
    const peak = m.peak.date.getTime();
    out.push({ of: 'moon', kind: KIND[m.kind]!, peak, from: peak - m.sd_partial * MIN, to: peak + m.sd_partial * MIN });
    n++;
  }
  return out
    .filter((e) => e.to > after)
    .sort((a, b) => a.peak - b.peak)
    .slice(0, count);
}

function place(b: Body, ms: number): V3n {
  const d = new Date(ms),
    v = RotateVector(Rotation_EQJ_EQD(d), GeoVector(b, d, true)),
    t = SiderealTime(d) * 15 * D2R,
    c = Math.cos(t) * AU,
    s = Math.sin(t) * AU;
  return [c * v.x + s * v.y, -s * v.x + c * v.y, v.z * AU];
}
export const sunAt = (ms: number) => place(Body.Sun, ms);
export const moonAt = (ms: number) => place(Body.Moon, ms);

/** How near the shadow's middle comes to the middle of the Earth, in km, and which way it runs. */
function shadow(ms: number) {
  const s = sunAt(ms),
    m = moonAt(ms),
    d = m.map((v, i) => v - s[i]),
    L = Math.hypot(...d),
    u = d.map((v) => v / L),
    t = -(m[0] * u[0] + m[1] * u[1] + m[2] * u[2]);
  return { m, u, t, miss: Math.hypot(...m.map((v, i) => v + t * u[i])), half: ((SUN_KM + MOON_KM) / L) * t + MOON_KM };
}
/** When the outer shadow comes onto the Earth and leaves it. */
function touches(peak: number): { from: number; to: number } {
  const on = (ms: number) => {
      const s = shadow(ms);
      return s.miss < RE + s.half;
    },
    edge = (step: number) => {
      let a = peak,
        b = peak + step;
      while (on(b)) [a, b] = [b, b + step];
      while (Math.abs(b - a) > 1000) {
        const m = (a + b) / 2;
        if (on(m)) a = m;
        else b = m;
      }
      return a;
    };
  return { from: edge(-20 * MIN), to: edge(20 * MIN) };
}
/** Where the middle of the Moon's shadow falls, or null while it misses the Earth. */
export function centre(ms: number): [lat: number, lon: number] | null {
  const { m, u } = shadow(ms),
    p = [m[0], m[1], m[2] / POLE],
    q = [u[0], u[1], u[2] / POLE],
    a = q[0] ** 2 + q[1] ** 2 + q[2] ** 2,
    b = p[0] * q[0] + p[1] * q[1] + p[2] * q[2],
    k = b * b - a * (p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - RE * RE);
  if (k < 0) return null;
  const t = (-b - Math.sqrt(k)) / a,
    g = geodetic(m[0] + t * u[0], m[1] + t * u[1], m[2] + t * u[2]);
  return [g[0] * R2D, g[1] * R2D];
}
/** The line along which the Sun is covered in the middle, a point for every so many minutes. */
export function track(e: Eclipse, every = 1): [lat: number, lon: number][] {
  const out: [number, number][] = [];
  if (e.of === 'sun' && e.spot)
    for (let t = e.from; t <= e.to; t += every * MIN) {
      const p = centre(t);
      if (p) out.push(p);
    }
  return out;
}

/** Points all over the strip where the Sun is covered as fully as it gets, not only along its middle. */
export function strip(e: Eclipse): [lat: number, lon: number][] {
  const out: [number, number][] = [];
  if (e.of === 'sun' && e.spot)
    for (let t = e.from; t <= e.to; t += MIN) {
      const p = centre(t);
      if (!p) continue;
      const full = covered(...p, t) - 0.001;
      out.push(p);
      for (let k = 0; k < 8; k++)
        for (let d = 0.25; d <= 4; d += 0.25) {
          const a = (k * Math.PI) / 4,
            q: [number, number] = [p[0] + d * Math.cos(a), p[1] + (d * Math.sin(a)) / Math.max(0.2, Math.cos(p[0] * D2R))];
          if (Math.abs(q[0]) > 90 || covered(...q, t) < full) break;
          out.push(q);
        }
    }
  return out;
}

/** The part of a disc of radius r that one of radius R hides, with their middles d apart. */
export function hidden(r: number, R: number, d: number): number {
  if (d >= r + R) return 0;
  if (d <= Math.abs(R - r)) return R >= r ? 1 : (R / r) ** 2;
  const a = Math.acos((d * d + r * r - R * R) / (2 * d * r)),
    b = Math.acos((d * d + R * R - r * r) / (2 * d * R));
  return (r * r * (a - Math.sin(2 * a) / 2) + R * R * (b - Math.sin(2 * b) / 2)) / (Math.PI * r * r);
}
/** How much of the Sun the Moon covers from a place, below the horizon or not. */
export function covered(lat: number, lon: number, ms: number): number {
  const o = ecef(lat, lon),
    to = (p: V3n) => {
      const v = p.map((x, i) => x - o[i]),
        L = Math.hypot(...v);
      return { v: v.map((x) => x / L), L };
    },
    s = to(sunAt(ms)),
    m = to(moonAt(ms)),
    gap = 2 * Math.asin(Math.hypot(...s.v.map((x, i) => x - m.v[i])) / 2);
  return hidden(Math.asin(SUN_KM / s.L), Math.asin(MOON_KM / m.L), gap);
}
/** Null when it can't be seen from there. */
export function seenFrom(e: Eclipse, lat: number, lon: number): Seen | null {
  const at = e.of === 'sun' ? sunAt : moonAt,
    high = (t: number) => look(lat, lon, at(t)).el;
  let from = e.from,
    to = e.to,
    best = e.peak,
    full: Seen['full'],
    whole = 1;
  if (e.of === 'sun') {
    const l = SearchLocalSolarEclipse(new Date(e.from - DAY / 4), new Observer(lat, lon, 0)),
      ms = (x: { time: { date: Date } }) => x.time.date.getTime();
    if (Math.abs(ms(l.peak) - e.peak) > DAY / 2) return null;
    [from, to, best] = [ms(l.partial_begin), ms(l.partial_end), ms(l.peak)];
    if (l.total_begin && l.total_end) full = [ms(l.total_begin), ms(l.total_end)];
  } else {
    const m = SearchLunarEclipse(new Date(e.peak - DAY));
    whole = m.obscuration;
    if (m.sd_total) full = [e.peak - m.sd_total * MIN, e.peak + m.sd_total * MIN];
  }
  // only what is above the horizon counts
  const up: number[] = [];
  for (let t = from; t <= to; t += MIN) if (high(t) > 0) up.push(t);
  if (!up.length) return null;
  if (best < up[0] || best > up[up.length - 1])
    best = Math.abs(best - up[0]) < Math.abs(best - up[up.length - 1]) ? up[0] : up[up.length - 1];
  if (full && (full[1] < up[0] || full[0] > up[up.length - 1])) full = undefined;
  const { el, az } = look(lat, lon, at(best)),
    part =
      e.of === 'sun'
        ? covered(lat, lon, best)
        : best === e.peak || full
          ? whole
          : whole * (1 - Math.abs(best - e.peak) / (e.to - e.peak));
  return { from: Math.max(from, up[0]), to: Math.min(to, up[up.length - 1]), best, el, az, part, ...(full ? { full } : {}) };
}

/** What people call each kind. */
export const title = (e: Eclipse) =>
  `${{ total: 'Total', annular: 'Annular', partial: 'Partial' }[e.kind]} ${e.of === 'sun' ? 'solar' : 'lunar'} eclipse`;
/** How much of it is gone, in words that never round up to all of it. */
export const share = (part: number) =>
  part >= 0.9995 ? 'all of it' : `${Math.min(99, Math.max(1, Math.round(part * 100)))}% of it`;
export const eclipseEntry = (e: Eclipse, s: Seen | null, site: string): Entry => ({
  uid: `eclipse-${e.of}-${new Date(e.peak).toISOString().slice(0, 10)}`,
  from: s?.from ?? e.from,
  to: s?.to ?? e.to,
  what: title(e),
  more: s ? `${share(s.part)} covered` : 'not everywhere',
  about: [
    s
      ? `At its height, ${share(s.part)} is covered, and the ${e.of === 'sun' ? 'Sun' : 'Moon'} stands ${Math.round(s.el)}° high.`
      : '',
    e.of === 'sun'
      ? 'Never look at the Sun without eclipse glasses, not even when most of it is covered.'
      : 'It is safe to watch with your own eyes.',
    `${site}eclipses/`,
  ]
    .filter(Boolean)
    .join('\n'),
});
