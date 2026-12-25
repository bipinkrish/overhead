/**
 * Where rovers drove, people walked and a helicopter flew: public/paths/ for those that have ended (scripts/build_paths.py) and
 * live/paths/ for the two rovers still driving (scripts/fetch-drives.mjs).
 */
export type How = 'walk' | 'drive' | 'fly';
export interface Leg {
  how: How;
  /** When it began and ended, where the source says. */
  t?: [from: number, to: number];
  /** How high it flew, in metres. */
  up?: number;
  /** Longitudes and latitudes one after the other. */
  p: number[];
}
export interface Route {
  /** When this copy was fetched, for a rover that is still driving. */
  made?: string;
  /** The whole distance by the mission's own count. */
  km?: Partial<Record<How, number>>;
  legs: Leg[];
}
/** The missions with a published path. */
export const ROUTES = new Set([
  'apollo-11', 'apollo-12', 'apollo-14', 'apollo-15', 'apollo-16', 'apollo-17', 'luna-17', 'luna-21',
  'chandrayaan-3', 'spirit', 'opportunity', 'curiosity', 'perseverance', 'zhurong',
]); // prettier-ignore

const D2R = Math.PI / 180;
/** Steps from point to point of a leg, in degrees of the world's girth. */
export function steps(p: number[]): number[] {
  const o: number[] = [],
    k = Math.cos(p[1] * D2R);
  for (let i = 2; i < p.length; i += 2) o.push(Math.hypot((p[i] - p[i - 2]) * k, p[i + 1] - p[i - 1]));
  return o;
}
const long = (l: Leg) => steps(l.p).reduce((a, b) => a + b, 0);

/** Where one of them was at a moment, how high, and how much of its whole way it had behind it. Null when the source gives no dates. */
export function whereAt(r: Route, how: How, ms: number): { lat: number; lon: number; up: number; part: number } | null {
  const legs = r.legs.filter((l) => l.how === how && l.t);
  if (!legs.length) return null;
  let done = 0,
    all = 0,
    at = { lat: legs[0].p[1], lon: legs[0].p[0], up: 0 };
  for (const l of legs) {
    const n = long(l),
      [a, b] = l.t!;
    all += n;
    if (ms <= a) continue;
    const k = Math.min(1, (ms - a) / Math.max(b - a, 1)),
      s = steps(l.p);
    done += n * k;
    let left = n * k,
      i = 0;
    while (i < s.length - 1 && left > s[i]) left -= s[i++];
    const f = s[i] ? Math.min(1, left / s[i]) : 1,
      q = l.p.slice(2 * i, 2 * i + 4);
    at = { lon: q[0] + (q[2] - q[0]) * f, lat: q[1] + (q[3] - q[1]) * f, up: k < 1 ? (l.up ?? 0) : 0 };
  }
  return { ...at, part: all ? done / all : 0 };
}
/** When the first dated leg began and the last one ended. */
export function dates(r: Route): [number, number] | null {
  const t = r.legs.flatMap((l) => l.t ?? []);
  return t.length ? [Math.min(...t), Math.max(...t)] : null;
}
/** The middle of it all, and how far it reaches from there, in degrees of the world's girth. */
export function extent(r: Route): { lat: number; lon: number; across: number; up: number } {
  let [w, e, s, n] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { p } of r.legs)
    for (let i = 0; i < p.length; i += 2) {
      w = Math.min(w, p[i]);
      e = Math.max(e, p[i]);
      s = Math.min(s, p[i + 1]);
      n = Math.max(n, p[i + 1]);
    }
  const lat = (s + n) / 2;
  return { lat, lon: (w + e) / 2, across: ((e - w) / 2) * Math.cos(lat * D2R), up: (n - s) / 2 };
}
