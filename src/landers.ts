/**
 * The worlds with measured ground, and the places on them with a map of the ground close up and a craft to stand on it. The files are in
 * public/moon/ and public/mars/, made by scripts/build_ground.py.
 */
import { BODIES } from './bodies.ts';
import { MISSIONS } from './missions.ts';

export interface World {
  id: 'moon' | 'mars';
  /** Metres from the middle to the level that heights are counted from. */
  m: number;
  /** NASA's maps that load as you come near: one for the whole view, a sharper one from a level on, and the last level there is. */
  tiles: { from: string; wide: string; close: string; closeAt: number; last: number };
  /** Whether there is dusty air over the ground. */
  dust: boolean;
}
const world = (id: World['id'], o: Omit<World, 'id' | 'm'>): [string, World] => [id, { id, m: BODIES.find((b) => b.id === id)!.km * 1000, ...o }];
export const WORLDS = new Map<string, World>([
  world('moon', {
    tiles: {
      from: 'https://trek.nasa.gov/tiles/Moon/EQ/',
      wide: 'LRO_WAC_Mosaic_Global_303ppd_v02/1.0.0/default/default028mm/{at}.jpg',
      close: 'Kaguya_TCortho_Mosaic_Global_4096ppd/1.0.0/default/default028mm/{at}.png',
      closeAt: 9,
      last: 10,
    },
    dust: false,
  }),
  world('mars', {
    tiles: {
      from: 'https://trek.nasa.gov/tiles/Mars/EQ/',
      wide: 'Mars_Viking_MDIM21_ClrMosaic_global_232m/1.0.0/default/default028mm/{at}.jpg',
      close: 'THEMIS_DayIR_ControlledMosaics_100m_v2_oct2018/1.0.0/default/default028mm/{at}.png',
      closeAt: 8,
      last: 9,
    },
    dust: true,
  }),
]);

/** A craft that can stand on the ground: its file in public/models/, how far it reaches across and the height of its middle, in metres. */
export interface Craft {
  file: string;
  size: number;
  mid: number;
  /** How far round it the photograph is cleared of the real one, in metres. */
  clear: number;
  /** NASA has no free model of it, so it is one of ours (scripts/build_landers.mjs). */
  ours?: true;
}
const LM: Craft = { file: 'apollo-lander', size: 7, mid: 3, clear: 12 },
  MER: Craft = { file: 'mer', size: 2.6, mid: 0.8, clear: 0 },
  VIKING: Craft = { file: 'viking', size: 5, mid: 1.2, clear: 0 };
export interface Lander {
  id: string;
  on: World;
  lat: number;
  lon: number;
  /** When it touched down. */
  down: number;
  /** Height of the ground under it, in metres. */
  ground: number;
  craft: Craft;
}
const at = (id: string, down: string, ground: number, craft = LM): [string, Lander] => {
  const { site, at: on } = MISSIONS.find((m) => m.id === id)!;
  return [id, { id, on: WORLDS.get(on)!, lat: site![0], lon: site![1], down: Date.parse(down), ground, craft }];
};
export const LANDERS = new Map<string, Lander>([
  at('apollo-11', '1969-07-20T20:17:40Z', -1927.44),
  at('apollo-12', '1969-11-19T06:54:35Z', -1422.25),
  at('apollo-14', '1971-02-05T09:18:11Z', -1062.1),
  at('apollo-15', '1971-07-30T22:16:29Z', -1923.41),
  at('apollo-16', '1972-04-21T02:23:35Z', 8.06),
  at('apollo-17', '1972-12-11T19:54:57Z', -2626.35),
  at('viking-1', '1976-07-20T11:53:06Z', -3633.75, VIKING),
  at('viking-2', '1976-09-03T22:37:50Z', -4486.21, VIKING),
  at('spirit', '2004-01-04T04:26:00Z', -1977.45, MER),
  at('opportunity', '2004-01-25T04:54:00Z', -1375.24, MER),
  at('curiosity', '2012-08-06T05:17:57Z', -4489.47, { file: 'curiosity', size: 4, mid: 1.1, clear: 0 }),
  at('insight', '2018-11-26T19:44:52Z', -2616.72, { file: 'insight', size: 6, mid: 0.9, clear: 6 }),
  at('perseverance', '2021-02-18T20:43:49Z', -2570.29, { file: 'perseverance', size: 3.4, mid: 0.9, clear: 0 }),
  at('pathfinder', '1997-07-04T16:56:55Z', -3668.31, { file: 'pathfinder', size: 5, mid: 0.7, clear: 0, ours: true }),
  at('phoenix', '2008-05-25T23:38:24Z', -4127.46, { file: 'phoenix', size: 6, mid: 1, clear: 6, ours: true }),
  at('zhurong', '2021-05-14T23:18:00Z', -4100.69, { file: 'zhurong', size: 9, mid: 0.9, clear: 5, ours: true }),
  at('chandrayaan-3', '2023-08-23T12:33:00Z', 531.92, { file: 'vikram', size: 6.5, mid: 1.2, clear: 0, ours: true }),
]);
/** Links drop the hyphens. */
export const landerOf = (words: string): Lander | undefined =>
  LANDERS.get(words) ?? [...LANDERS.values()].find((l) => l.id.replace('-', '') === words);
/** The world that something in focus belongs to: a lander stands on one. */
export const worldOf = (id: string): string => LANDERS.get(id)?.on.id ?? id;

const D2R = Math.PI / 180;
type N3 = [number, number, number];
/** East, north and up at a place, on its world's own axes: x through longitude 0 on the equator, y north. */
export function axesAt(lat: number, lon: number): { east: N3; north: N3; up: N3 } {
  const [a, o] = [lat * D2R, lon * D2R],
    [sa, ca, so, co] = [Math.sin(a), Math.cos(a), Math.sin(o), Math.cos(o)];
  return { east: [-so, 0, -co], north: [-sa * co, ca, sa * so], up: [ca * co, sa, -ca * so] };
}

/** Heights in metres on a grid, the first row in the north. */
export interface Grid {
  w: number;
  h: number;
  z: Float32Array;
  /** Whether the last column meets the first. */
  round: boolean;
}
/** Undo the two bytes that a height is packed in: red is the high one, green the low one. */
export function unpackHeights(rgba: ArrayLike<number>, w: number, h: number, low: number, step: number, round = false): Grid {
  const z = new Float32Array(w * h);
  for (let i = 0; i < z.length; i++) z[i] = low + step * (rgba[i * 4] * 256 + rgba[i * 4 + 1]);
  return { w, h, z, round };
}
/** The height at a spot given in parts of the width and of the height from the top. */
export function heightAt(g: Grid, u: number, v: number): number {
  const x = u * g.w - 0.5,
    y = Math.min(g.h - 1, Math.max(0, v * g.h - 0.5)),
    i = Math.floor(x),
    j = Math.min(g.h - 2, Math.floor(y)),
    p = x - i,
    q = y - j,
    c = (k: number) => (g.round ? ((k % g.w) + g.w) % g.w : Math.min(g.w - 1, Math.max(0, k))),
    z = (a: number, b: number) => g.z[b * g.w + c(a)];
  return (z(i, j) * (1 - p) + z(i + 1, j) * p) * (1 - q) + (z(i, j + 1) * (1 - p) + z(i + 1, j + 1) * p) * q;
}
/** How steeply the ground climbs towards the east and the north at each dot, two numbers a dot. `step` is the distance between dots in metres. */
export function slopes(g: Grid, step: number): Float32Array {
  const o = new Float32Array(g.w * g.h * 2);
  for (let y = 0; y < g.h; y++) {
    const up = Math.max(0, y - 1) * g.w,
      dn = Math.min(g.h - 1, y + 1) * g.w;
    for (let x = 0; x < g.w; x++) {
      const a = Math.max(0, x - 1),
        b = Math.min(g.w - 1, x + 1),
        i = y * g.w + x;
      o[2 * i] = (g.z[y * g.w + b] - g.z[y * g.w + a]) / ((b - a) * step);
      o[2 * i + 1] = (g.z[up + x] - g.z[dn + x]) / (((dn - up) / g.w) * step);
    }
  }
  return o;
}
/** How much a square map counts at a spot: fully inside, not at all from its edge on. `r` is the larger of the two distances from its middle, in parts of its half width. */
export const inSquare = (r: number): number => {
  const t = Math.min(1, Math.max(0, (1 - r) / 0.22));
  return t * t * (3 - 2 * t);
};
