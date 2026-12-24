/**
 * Starlink trains: the satellites of one launch, still close behind each other in the days before they spread out. Each one is worked
 * out from the orbits, so a train is only called one while it really is.
 */
import { json2satrec, type SatRec } from 'satellite.js';
import type { Sat } from './catalog.ts';
import { stateAt, type Watched } from './sightings.ts';

/** Fewer, or further apart, and nobody would see a line. The gap is in degrees along the orbit: 1.6 is 24 seconds. */
const LEAST = 8,
  GAP = 1.6,
  LOW = 450, // km: they climb out of this in a few weeks
  R2D = 180 / Math.PI;
/** They steer all the time, so a pass further ahead than this is a guess. */
export const TRAIN_DAYS = 3;

export interface Train {
  /** From the first in line to the last. */
  sats: Sat[];
  mid: Sat;
  /** Seconds between one and the next. */
  gap: number;
  /** km above the ground. */
  height: number;
  /** Seconds that the first is ahead of the middle one, and the last behind it. */
  reach: (ms: number) => [number, number];
}

type Flyer = { s: Sat; rec: SatRec };
/** How far each is ahead of the first of them along its orbit, in degrees, and how fast that one goes round. */
function line(all: Flyer[], ms: number): { s: Flyer; deg: number }[] {
  const at = all.flatMap((s) => {
    const p = stateAt(s.rec, s.s, ms);
    return p ? [{ s, p }] : [];
  });
  if (!at.length) return [];
  const [a, b, c, u, v, w] = at[0].p,
    n = [b * w - c * v, c * u - a * w, a * v - b * u],
    N = Math.hypot(...n);
  return at.map(({ s, p: [x, y, z] }) => ({
    s,
    deg: Math.atan2(((b * z - c * y) * n[0] + (c * x - a * z) * n[1] + (a * y - b * x) * n[2]) / N, a * x + b * y + c * z) * R2D,
  }));
}
export function trains(sats: Sat[], ms: number): Train[] {
  const by = new Map<string, Sat[]>(),
    fresh: Sat[][] = [];
  for (const s of sats) {
    if (s.constel !== 'Starlink' || s.perigee > LOW) continue;
    const k = s.cospar.slice(0, 8);
    if (k) {
      by.set(k, [...(by.get(k) ?? []), s]);
      continue;
    }
    // the newest have no launch number yet: those of one launch share the plane of their orbit
    const g = fresh.find(
      ([a]) => Math.abs(a.inc - s.inc) < 0.5 && Math.abs(((s.omm.RA_OF_ASC_NODE - a.omm.RA_OF_ASC_NODE + 540) % 360) - 180) < 3,
    );
    if (g) g.push(s);
    else fresh.push([s]);
  }
  const out: Train[] = [];
  for (const g of [...by.values(), ...fresh]) {
    if (g.length < LEAST) continue;
    const l = line(
      g.map((s) => ({ s, rec: json2satrec(s.omm as any) })),
      ms,
    ).sort((a, b) => b.deg - a.deg);
    // a circle has no first one: start after the widest gap
    let cut = 0,
      wide = -1;
    l.forEach((q, i) => {
      const d = i ? l[i - 1].deg - q.deg : l[l.length - 1].deg + 360 - q.deg;
      if (d > wide) [wide, cut] = [d, i];
    });
    const r = [...l.slice(cut), ...l.slice(0, cut).map((q) => ({ ...q, deg: q.deg - 360 }))];
    let from = 0,
      best = [0, 0];
    for (let i = 1; i <= r.length; i++)
      if (i === r.length || r[i - 1].deg - r[i].deg > GAP) {
        if (i - from > best[1] - best[0]) best = [from, i];
        from = i;
      }
    const row = r.slice(...best);
    if (row.length < LEAST) continue;
    const m = row[row.length >> 1].s,
      ends = [m, row[0].s, row[row.length - 1].s],
      slow = (m.s.period * 60) / 360; // seconds for a degree
    out.push({
      sats: row.map((q) => q.s.s),
      mid: m.s,
      gap: ((row[0].deg - row[row.length - 1].deg) / (row.length - 1)) * slow,
      height: (m.s.perigee + m.s.apogee) / 2,
      reach: (t) => {
        const [, a, z] = line(ends, t);
        return a && z ? [a.deg * slow, -z.deg * slow] : [0, 0];
      },
    });
  }
  return out.sort((a, b) => a.gap - b.gap);
}
/** A train as something to watch for, like a space station. */
export const watched = (t: Train): Watched => ({
  id: t.mid.id,
  name: 'Starlink train',
  about:
    'Starlink satellites from one launch, still flying in a line. They look like a row of moving stars. They steer as they climb, so be ready a few minutes early.',
  page: 'starlink-trains/',
  days: TRAIN_DAYS,
  line: { of: t.sats.length, reach: t.reach },
});
