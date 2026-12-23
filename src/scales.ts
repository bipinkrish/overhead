/**
 * One world, two rulers. `tau` slides between them:
 *   0  squeezed: distances from the Sun shrink logarithmically so the whole system fits on a screen
 *   1  true: every distance and size in proportion
 * Beside any planet, moon or spacecraft the world is true. Pulling back slides tau to 0 along with the zoom.
 * Moons have a tau of their own: seen from a giant planet they stay squeezed, or they would nearly always be out of the picture.
 */
import { AU } from './ephem.ts';
export const E = 0.13; // scene units in one Earth radius
export const RKM = 6371;
export const U = E / RKM; // scene units per km at true scale
export const AUU = AU * U;
export const K = 10 / Math.log(1 + 1 / 0.3); // puts the Earth 10 units from the Sun, Neptune 31, Voyager 1 43
export const squeeze = (au: number) => K * Math.log(1 + au / 0.3);
export const mixLog = (a: number, b: number, t: number) => Math.exp(Math.log(a) * (1 - t) + Math.log(b) * t);
/** Scene distance from the Sun for a real distance in AU. */
export const helioLen = (au: number, tau: number) => mixLog(squeeze(Math.max(au, 1e-9)), Math.max(au, 1e-9) * AUU, tau);
/** Scene distance from a planet (display radius R, real radius km) for something `d` km from its centre. */
export const localLen = (R: number, km: number, d: number, tau: number, ringed = false) =>
  mixLog(R * ((ringed ? 2.05 : 1.4) + 1.15 * Math.log(1 + d / (4 * km))), Math.max(d, 1) * U, tau);
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** How true the scale is when looking at a world of radius R from `dist` units. For the Earth: fully within 34 of its radii, squeezed beyond 170. */
export const nearTau = (dist: number, R = E) => {
  const hi = Math.min(170 * R, 24),
    lo = Math.min(34 * R, 13);
  return 1 - smooth(Math.log(lo), Math.log(hi), Math.log(dist));
};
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
