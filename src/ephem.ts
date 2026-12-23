/** Where everything is. Pure functions, all in heliocentric ecliptic J2000 unless said otherwise. */
import { Body, GeoMoon, HelioVector } from 'astronomy-engine';
import { D2R } from './astro.ts';

export type V3n = [number, number, number];
export const AU = 149597870.7,
  DAY = 86400000,
  J2000 = Date.UTC(2000, 0, 1, 12);
const EPS = 23.4392911 * D2R,
  CE = Math.cos(EPS),
  SE = Math.sin(EPS);
export const OBLIQUITY = EPS;
export const days = (ms: number) => (ms - J2000) / DAY;
/** Equatorial J2000 to ecliptic J2000. */
export const ecl = (x: number, y: number, z: number): V3n => [x, y * CE + z * SE, -y * SE + z * CE];
export function bodyAu(ae: string, ms: number): V3n {
  const v = HelioVector(Body[ae as keyof typeof Body], new Date(ms));
  return ecl(v.x, v.y, v.z);
}
export function moonAu(ms: number): V3n {
  const v = GeoMoon(new Date(ms));
  return ecl(v.x, v.y, v.z);
}

export function kepler(a: number, e: number, i: number, om: number, w: number, M: number): V3n {
  M = (((M % 360) + 360) % 360) * D2R;
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 12; k++) {
    const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-10) break;
  }
  const x = a * (Math.cos(E) - e),
    y = a * Math.sqrt(1 - e * e) * Math.sin(E),
    cO = Math.cos(om * D2R),
    sO = Math.sin(om * D2R),
    ci = Math.cos(i * D2R),
    si = Math.sin(i * D2R),
    cw = Math.cos(w * D2R),
    sw = Math.sin(w * D2R);
  return [
    (cw * cO - sw * sO * ci) * x + (-sw * cO - cw * sO * ci) * y,
    (cw * sO + sw * cO * ci) * x + (-sw * sO + cw * cO * ci) * y,
    sw * si * x + cw * si * y,
  ];
}

/** Spacecraft position between saved points: cubic, with the saved speeds, or slopes from the neighbouring points. */
export function craftAu(c: { t: number[]; p: number[]; v?: number[] }, d: number): V3n {
  const t = c.t,
    p = c.p,
    n = t.length;
  d = Math.min(t[n - 1], Math.max(t[0], d));
  let lo = 0,
    hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (t[m] > d) hi = m;
    else lo = m;
  }
  const h = t[hi] - t[lo] || 1,
    s = (d - t[lo]) / h,
    s2 = s * s,
    s3 = s2 * s,
    o: V3n = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    const P = (i: number) => p[3 * i + k],
      sl = (i: number) => {
        if (c.v) return c.v[3 * i + k];
        if (i === 0) return (P(1) - P(0)) / (t[1] - t[0]);
        if (i === n - 1) return (P(n - 1) - P(n - 2)) / (t[n - 1] - t[n - 2]);
        const a = t[i] - t[i - 1],
          b = t[i + 1] - t[i];
        return (((P(i) - P(i - 1)) / a) * b + ((P(i + 1) - P(i)) / b) * a) / (a + b);
      };
    o[k] = (2 * s3 - 3 * s2 + 1) * P(lo) + (s3 - 2 * s2 + s) * h * sl(lo) + (3 * s2 - 2 * s3) * P(hi) + (s3 - s2) * h * sl(hi);
  }
  return o;
}
