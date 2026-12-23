/** Reading a saved path, and what is known about a passing asteroid. */
import type { Pass, Track } from './data.ts';

export type N3 = [number, number, number];
/** Place at a moment (days since J2000), or null outside the table. Both ends' speeds are known, so the curve between them is faithful. */
export function along(t: Partial<Track> | undefined, d: number): N3 | null {
  const p = t?.pt,
    q = t?.pv;
  if (!p || !q || d < p[0] || d > p[p.length - 1]) return null;
  let lo = 0,
    hi = p.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (p[m] > d) hi = m;
    else lo = m;
  }
  const h = (p[hi] - p[lo]) * 86400,
    s = (d - p[lo]) / (p[hi] - p[lo]),
    s2 = s * s,
    s3 = s2 * s,
    o = (k: number) =>
      (2 * s3 - 3 * s2 + 1) * q[6 * lo + k] +
      (s3 - 2 * s2 + s) * h * q[6 * lo + 3 + k] +
      (3 * s2 - 2 * s3) * q[6 * hi + k] +
      (s3 - s2) * h * q[6 * hi + 3 + k];
  return [o(0), o(1), o(2)];
}
/** Distance from the middle in km, and speed in km/s. */
export function motion(t: Partial<Track> | undefined, d: number): { r: number; v: number; p: N3 } | null {
  const h = 20 / 86400,
    p = along(t, d),
    a = along(t, d - h) ?? p,
    b = along(t, d + h) ?? p;
  if (!p || !a || !b) return null;
  const n = (a === p ? 0 : 20) + (b === p ? 0 : 20);
  return { r: Math.hypot(...p), v: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / n, p };
}
/** What to call one, and what else it is known by. */
export function title(p: Pass): { name: string; other: string } {
  if (/^\d{4} [A-Z]{2}\d*$/.test(p.n)) return { name: p.n, other: '' };
  const m = p.n.match(/^(\d+)?\s*([^()]*?)\s*(?:\(([^)]+)\))?$/),
    name = m?.[2] || m?.[3] || p.n;
  return { name, other: [m?.[1] ? `number ${m[1]}` : '', m?.[2] && m[3] ? m[3] : ''].filter(Boolean).join(', ') };
}
/** Metres across: measured, or judged from how bright it is, which leaves a factor of about two because dark and pale rock look different. */
export function across(p: Pass): { lo: number; hi: number; sure: boolean } | null {
  if (p.D) return { lo: p.D * 1000, hi: p.D * 1000, sure: true };
  if (p.H === null) return null;
  const d = (a: number) => (1329000 / Math.sqrt(a)) * 10 ** (-p.H! / 5);
  return { lo: d(0.25), hi: d(0.05), sure: false };
}
