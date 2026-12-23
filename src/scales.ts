/** One ruler for the whole Solar System: every size and every distance is in proportion. */
import type { Vector3 } from 'three';
import { AU } from './ephem.ts';
export const E = 0.13; // scene units in one Earth radius
export const RKM = 6371;
export const U = E / RKM; // scene units per km
export const AUU = AU * U; // and per AU
/** A real position, z towards the north, as a scene one, y up. `k` is U for kilometres and AUU for AU. */
export const toScene = (p: ArrayLike<number>, k: number, o: Vector3) => o.set(p[0] * k, p[2] * k, -p[1] * k);
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/**
 * Light-years for a log camera distance `l`. Inside a system, up to `a`, distances creep; between `a` and `b` they race through the empty
 * four light-years; past `b` they keep step with the zoom again. The joins are smooth, so nothing jolts.
 */
export function lightYears(l: number, a: number, b: number): number {
  const y0 = Math.log(0.004),
    y1 = Math.log(2.2);
  if (l <= a) return Math.exp(y0 + l - a);
  if (l >= b) return Math.exp(y1 + l - b);
  const h = b - a,
    t = (l - a) / h,
    t2 = t * t,
    t3 = t2 * t;
  return Math.exp((2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * h);
}
