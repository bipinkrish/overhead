/** How dark the night sky is from place to place, and where the nearest darker one lies. The map is made by scripts/build_dark.py. */
import { D2R, R2D } from './astro.ts';

/** Part of the map: each value is how much brighter than a perfect sky it is, in fortieths of a magnitude. */
export interface Patch {
  data: Uint8Array;
  w: number;
  h: number;
  /** Its top left corner, and degrees for each value. */
  north: number;
  west: number;
  step: number;
}
const URL = './dark/sky.webp',
  WIDE = 8192,
  STEP = 360 / WIDE,
  KM = 111.2;
/** As far as anyone is sent, in km as the crow flies. */
export const REACH = 200;

let file: Promise<Blob> | null = null;
const picture = () =>
  (file ??= fetch(URL)
    .then((r) => {
      if (!r.ok) throw new Error(URL);
      return r.blob();
    })
    .catch((e) => {
      file = null;
      throw e;
    }));
/** All of it, for the globe. */
export const skyMap = async (wide: number): Promise<ImageBitmap> =>
  createImageBitmap(await picture(), {
    resizeWidth: wide,
    resizeQuality: 'high',
    imageOrientation: 'flipY',
    colorSpaceConversion: 'none',
  });
/** The country round a place. Only this much is held as numbers: the whole map would take 130 MB. */
export async function around(lat: number, lon: number): Promise<Patch> {
  const up = REACH / KM,
    side = Math.min(20, up / Math.max(0.1, Math.cos(lat * D2R))),
    x = Math.floor((lon + 180 - side) / STEP),
    y = Math.max(0, Math.floor((90 - lat - up) / STEP)),
    w = Math.ceil((2 * side) / STEP),
    h = Math.min(WIDE / 2 - y, Math.ceil((2 * up) / STEP)),
    b = await createImageBitmap(await picture(), { colorSpaceConversion: 'none' }),
    c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  // twice, for a place near the date line
  for (const o of [-WIDE, 0, WIDE]) c.drawImage(b, o - x, -y);
  b.close();
  const d = c.getImageData(0, 0, w, h).data,
    data = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = d[i * 4];
  return { data, w, h, north: 90 - y * STEP, west: x * STEP - 180, step: STEP };
}

/** From a city to a sky with nothing in the way, in the order they darken. */
export const SKIES = [
  { to: Infinity, name: 'City sky', see: 'The Moon, the bright planets and a few dozen stars.' },
  { to: 120, name: 'Suburban sky', see: 'A few hundred stars, and the main constellations.' },
  { to: 80, name: 'Small-town sky', see: 'Many stars, and a hint of the Milky Way overhead.' },
  { to: 44, name: 'Country sky', see: 'The Milky Way shows clearly on a moonless night.' },
  { to: 26, name: 'Dark sky', see: 'Thousands of stars, and the Milky Way in detail.' },
];
/** Which of those a value is, from 0 for a city to 4. */
export const skyOf = (v: number) => SKIES.reduce((k, s, i) => (v <= s.to ? i : k), 0);
export function valueAt(p: Patch, lat: number, lon: number): number {
  const x = Math.floor(((((lon - p.west) % 360) + 360) % 360) / p.step),
    y = Math.floor((p.north - lat) / p.step);
  return p.data[Math.min(p.h - 1, Math.max(0, y)) * p.w + Math.min(p.w - 1, x)];
}
export interface Spot {
  lat: number;
  lon: number;
  km: number;
  /** Degrees from north. */
  az: number;
  /** Number in SKIES. */
  sky: number;
}
/** The nearest place on land for each kind of sky that is darker than the one here. `land` says whether a point is on it. */
export function darker(p: Patch, lat: number, lon: number, land: (lat: number, lon: number) => boolean): Spot[] {
  const here = skyOf(valueAt(p, lat, lon)),
    all: Spot[] = [],
    out: Spot[] = [];
  /** The sky there, or the worst of those around it: a gap between two towns is no place to go. */
  const calm = (x: number, y: number) => {
    let sky = SKIES.length - 1;
    for (let j = Math.max(0, y - 1); j <= Math.min(p.h - 1, y + 1) && sky > here; j++)
      for (let i = Math.max(0, x - 1); i <= Math.min(p.w - 1, x + 1); i++) sky = Math.min(sky, skyOf(p.data[j * p.w + i]));
    return sky;
  };
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const sky = calm(x, y);
      if (sky <= here || sky < 3) continue; // a slightly better town isn't worth a journey
      const la = p.north - (y + 0.5) * p.step,
        lo = p.west + (x + 0.5) * p.step,
        n = (la - lat) * KM,
        e = (lo - lon) * KM * Math.cos(((la + lat) / 2) * D2R),
        km = Math.hypot(n, e);
      if (km <= REACH) all.push({ lat: la, lon: ((lo + 540) % 360) - 180, km, az: (Math.atan2(e, n) * R2D + 360) % 360, sky });
    }
  all.sort((a, b) => a.km - b.km);
  let best = here;
  for (const s of all) if (s.sky > best && land(s.lat, s.lon)) out.push(((best = s.sky), s));
  return out;
}
