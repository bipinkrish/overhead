/** What a light in the sky may have been, from when and where it was seen and how it behaved. Worked out on the device. */
import { json2satrec } from 'satellite.js';
import { Body } from 'astronomy-engine';
import { compass, look, sunEcef, sunElevation, sunlit } from './astro.ts';
import type { Sat } from './catalog.ts';
import { active, radiant, SHOWERS, type Shower } from './meteors.ts';
import { WATCH, stateAt } from './sightings.ts';
import { BRIGHT, magnitude, where, whereStar } from './tonight.ts';
import { trains } from './trains.ts';

export type How = 'moving' | 'line' | 'still' | 'flash';
export interface Report {
  ms: number;
  lat: number;
  lon: number;
  how: How;
  /** Which way someone was looking, in degrees from north, if they remember. */
  az: number | null;
}
export interface Maybe {
  name: string;
  /** For a satellite, its number in the catalogue. */
  sat?: number;
  /** For a planet or star: its name in links, if it has one. */
  body?: string;
  /** When it stood highest in the minutes around that time, and where. */
  best: number;
  el: number;
  az: number;
  /** Where it came from and went to, for something that moved. */
  from?: string;
  to?: string;
  /** How bright it looks, lower being brighter. */
  mag?: number;
  /** For a line of lights: how many. */
  of?: number;
}
const MIN = 60000,
  AROUND = 5, // minutes: few people look at a clock when they see something
  STEP = 15000,
  WIDE = 60, // degrees to either side, because a direction from memory is rough
  LOW = 10;
/** The brightest stars, J2000, as right ascension and declination in degrees, and magnitude. */
const STARS: [name: string, ra: number, dec: number, mag: number][] = [
  ['Sirius', 101.29, -16.72, -1.46],
  ['Canopus', 95.99, -52.7, -0.74],
  ['Rigil Kentaurus', 219.9, -60.83, -0.27],
  ['Arcturus', 213.92, 19.18, -0.05],
  ['Vega', 279.23, 38.78, 0.03],
  ['Capella', 79.17, 46, 0.08],
  ['Rigel', 78.63, -8.2, 0.13],
  ['Procyon', 114.83, 5.22, 0.34],
  ['Achernar', 24.43, -57.24, 0.46],
  ['Betelgeuse', 88.79, 7.41, 0.5],
];

const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
const faces = (r: Report, az: number) => r.az === null || apart(az, r.az) <= WIDE;

/** One satellite's way across the sky around that time, or null if nobody could have seen it. */
function crossing(s: Sat, r: Report): Maybe | null {
  const rec = json2satrec(s.omm as any);
  let first: { az: number } | null = null,
    last: { az: number } | null = null,
    top: { t: number; el: number; az: number } | null = null,
    faced = false;
  for (let t = r.ms - AROUND * MIN; t <= r.ms + AROUND * MIN; t += STEP) {
    const p = stateAt(rec, s, t);
    if (!p) return null;
    const l = look(r.lat, r.lon, p);
    if (l.el < LOW || !sunlit(p, sunEcef(t))) continue;
    first ??= l;
    last = l;
    faced ||= faces(r, l.az);
    if (!top || l.el > top.el) top = { t, ...l };
  }
  if (!top || !faced) return null;
  return {
    name: s.name,
    sat: s.id,
    best: top.t,
    el: Math.round(top.el),
    az: top.az,
    from: compass(first!.az),
    to: compass(last!.az),
  };
}
/** Bright satellites that crossed the sky then: the famous ones first, then those nearest in time. */
function moving(sats: Sat[], r: Report): Maybe[] {
  const known = new Map(WATCH.map((w) => [w.id, w.name])),
    far = (m: Maybe) => (known.has(m.sat!) ? -1e9 : 0) + Math.abs(m.best - r.ms);
  return sats
    .filter((s) => s.bright || known.has(s.id))
    .flatMap((s) => {
      const m = crossing(s, r);
      return m ? [{ ...m, name: known.get(s.id) ?? m.name }] : [];
    })
    .sort((a, b) => far(a) - far(b));
}
const line = (sats: Sat[], r: Report): Maybe[] =>
  trains(sats, r.ms).flatMap((t) => {
    const m = crossing(t.mid, r);
    return m ? [{ ...m, name: 'Starlink train', of: t.sats.length }] : [];
  });
/** Planets, and the few stars bright enough to be taken for something else, the brightest first. */
function still(r: Report): Maybe[] {
  const at = (name: string, p: { el: number; az: number }, mag: number, body?: string): Maybe[] =>
    p.el > 2 && faces(r, p.az) ? [{ name, body, best: r.ms, el: Math.round(p.el), az: p.az, mag }] : [];
  return [
    ...[...BRIGHT, Body.Moon].flatMap((b) =>
      at(b === Body.Moon ? 'The Moon' : b, where(b, r.lat, r.lon, r.ms), magnitude(b, r.ms), b.toLowerCase()),
    ),
    ...STARS.flatMap(([n, ra, dec, mag]) => at(n, whereStar(ra, dec, r.lat, r.lon, r.ms), mag)),
  ].sort((a, b) => a.mag! - b.mag!);
}
/** Showers whose meteors could have been seen there then. */
export const falling = (r: Report): Shower[] => SHOWERS.filter((s) => active(s, r.ms) && radiant(s, r.lat, r.lon, r.ms).el > 0);

export const maybes = (sats: Sat[], r: Report): Maybe[] =>
  r.how === 'moving' ? moving(sats, r) : r.how === 'line' ? line(sats, r) : r.how === 'still' ? still(r) : [];
/** Satellites and stars only show against a sky this dark. Venus and the Moon can be seen earlier. */
export const bright = (r: Report) => sunElevation(r.lat, r.lon, r.ms) > -4;
