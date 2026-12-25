/** The planets that can be seen without a telescope from one place on the coming night, or in what is left of this one. */
import {
  AngleFromSun,
  Body,
  Equator,
  EquatorFromVector,
  Horizon,
  Illumination,
  MakeTime,
  Observer,
  PairLongitude,
  RotateVector,
  Rotation_EQJ_EQD,
  Spherical,
  VectorFromSphere,
  type EquatorialCoordinates,
} from 'astronomy-engine';
import { compass, sunElevation } from './astro.ts';

export const BRIGHT = [Body.Venus, Body.Jupiter, Body.Mars, Body.Saturn, Body.Mercury] as const;
const LOW = 10, // lower down, houses, trees and haze are in the way
  DARK = -6,
  STEP = 5 * 60000,
  DAY = 864e5;

export interface Showing {
  id: string;
  name: string;
  mag: number;
  /** How much of the Moon's face is lit, from 0 to 1. */
  lit?: number;
  /** When it is up in a dark sky, in ms. */
  from: number;
  to: number;
  /** The moment it stands highest in that time, and where. */
  best: number;
  high: number;
  az: number;
  side: string;
}
export interface Tonight {
  /** Null when the sky doesn't get dark in the next 24 hours. */
  night: [number, number] | null;
  up: Showing[];
  not: { name: string; near: boolean }[];
}

/** Height above the horizon and compass direction, in degrees. */
export function where(body: Body, lat: number, lon: number, ms: number): { el: number; az: number } {
  const o = new Observer(lat, lon, 0),
    t = new Date(ms),
    q: EquatorialCoordinates = Equator(body, t, o, true, true),
    h = Horizon(t, o, q.ra, q.dec, 'normal');
  return { el: h.altitude, az: h.azimuth };
}
/** The same for a point fixed among the stars, given in J2000 degrees. */
export function whereStar(ra: number, dec: number, lat: number, lon: number, ms: number): { el: number; az: number } {
  const t = MakeTime(new Date(ms)),
    q = EquatorFromVector(RotateVector(Rotation_EQJ_EQD(t), VectorFromSphere(new Spherical(dec, ra, 1), t))),
    h = Horizon(t, new Observer(lat, lon, 0), q.ra, q.dec, 'normal');
  return { el: h.altitude, az: h.azimuth };
}
/** The dark hours that come next, or what is left of them. */
export function night(lat: number, lon: number, now: number): [number, number] | null {
  const dark = (t: number) => sunElevation(lat, lon, t) < DARK,
    edge = (a: number, b: number) => {
      const was = dark(a);
      while (b - a > 1000) {
        const m = (a + b) / 2;
        if (dark(m) === was) a = m;
        else b = m;
      }
      return b;
    };
  let from = now;
  if (!dark(now)) {
    let t = now;
    while (!dark(t)) if ((t += STEP) > now + DAY) return null;
    from = edge(t - STEP, t);
  }
  let t = from + STEP;
  while (dark(t)) if ((t += STEP) > from + DAY) return [from, from + DAY];
  return [from, edge(t - STEP, t)];
}
export function tonight(lat: number, lon: number, now: number): Tonight {
  const n = night(lat, lon, now),
    out: Tonight = { night: n, up: [], not: [] };
  if (!n) return out;
  const steps = Math.max(1, Math.ceil((n[1] - n[0]) / STEP)),
    at = Array.from({ length: steps + 1 }, (_, i) => n[0] + ((n[1] - n[0]) * i) / steps);
  for (const b of [...BRIGHT, Body.Moon]) {
    const el = at.map((t) => where(b, lat, lon, t).el);
    let i = 0;
    el.forEach((e, k) => e > el[i] && (i = k));
    if (el[i] < LOW) {
      if (b !== Body.Moon) out.not.push({ name: b, near: AngleFromSun(b, new Date(at[0])) < 18 });
      continue;
    }
    // the stretch around its best: a planet can also be up at dusk, set, and come back before dawn
    let a = i,
      z = i;
    while (a > 0 && el[a - 1] >= LOW) a--;
    while (z < steps && el[z + 1] >= LOW) z++;
    const cross = (lo: number, hi: number) => at[lo] + ((LOW - el[lo]) / (el[hi] - el[lo])) * (at[hi] - at[lo]),
      w = where(b, lat, lon, at[i]),
      l = Illumination(b, new Date(at[i]));
    out.up.push({
      id: b.toLowerCase(),
      name: b === Body.Moon ? 'The Moon' : b,
      mag: l.mag,
      ...(b === Body.Moon ? { lit: l.phase_fraction } : {}),
      from: a ? cross(a - 1, a) : at[0],
      to: z < steps ? cross(z, z + 1) : at[steps],
      best: at[i],
      high: Math.round(w.el),
      az: w.az,
      side: compass(w.az),
    });
  }
  const moon = (s: Showing) => +(s.lit !== undefined);
  out.up.sort((a, b) => moon(a) - moon(b) || a.mag - b.mag);
  return out;
}
/** In words, against the stars around it. */
export const brightness = (mag: number) =>
  mag < -3
    ? 'Far brighter than any star'
    : mag < -1.4
      ? 'Brighter than any star'
      : mag < 0.6
        ? 'Like the brightest stars'
        : 'Like an ordinary star';
export const magnitude = (b: Body, ms: number) => Illumination(b, new Date(ms)).mag;
/** Which part of the night a planet belongs to at a date, wherever you are. */
export function season(b: Body, ms: number): string {
  const t = new Date(ms),
    a = AngleFromSun(b, t);
  if (a < 15) return 'Too close to the Sun';
  if (a > 150) return 'Most of the night';
  const evening = PairLongitude(b, Body.Sun, t) < 180;
  if (a > 90) return evening ? 'From dusk until after midnight' : 'From late evening until dawn';
  return evening ? 'After dusk' : 'Before dawn';
}
