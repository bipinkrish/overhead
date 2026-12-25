/** The northern and southern lights: NOAA's picture of where they are now, and how far they may reach in the nights ahead. */
import { D2R, R2D, compass } from './astro.ts';

const NOAA = 'https://services.swpc.noaa.gov/';
export interface Aurora {
  /** The moment it is for, about half an hour ahead. */
  at: number;
  /** Chance of aurora overhead, 0 to 100, for each whole degree: 360 across from longitude 0, 181 up from the south pole. */
  chance: Uint8Array<ArrayBuffer>;
}
/** Expected strength over three hours, on the scale of 0 to 9 that magnetometers use. */
export interface Storm {
  t: number;
  kp: number;
}
const get = async (path: string) => {
  const r = await fetch(NOAA + path);
  if (!r.ok) throw new Error(`NOAA answered ${r.status}`);
  return r.json();
};
export function readAurora(j: { 'Forecast Time': string; coordinates: [number, number, number][] }): Aurora {
  const chance = new Uint8Array(360 * 181);
  for (const [lon, lat, p] of j.coordinates) chance[(lat + 90) * 360 + (lon % 360)] = p;
  return { at: Date.parse(j['Forecast Time']), chance };
}
export const loadAurora = async (): Promise<Aurora> => readAurora(await get('json/ovation_aurora_latest.json'));
export const loadStorms = async (): Promise<Storm[]> =>
  ((await get('products/noaa-planetary-k-index-forecast.json')) as { time_tag: string; kp: number }[]).map((r) => ({
    t: Date.parse(r.time_tag + 'Z'),
    kp: +r.kp,
  }));

/** Overhead at a place, and the most within sight of it: aurora 100 km up shows low over the horizon from some 8° away. */
export function near(a: Aurora, lat: number, lon: number): { here: number; sight: number } {
  const at = (la: number, lo: number) =>
    a.chance[(Math.max(-90, Math.min(90, Math.round(la))) + 90) * 360 + (((Math.round(lo) % 360) + 360) % 360)];
  let sight = 0;
  for (let d = 0; d <= 8; d++) sight = Math.max(sight, at(lat + Math.sign(lat || 1) * d, lon));
  return { here: at(lat, lon), sight };
}
/** The Earth's magnetic north pole as a plain bar magnet has it, IGRF for 2025. */
const POLE = [80.8, -72.8] as const;
export function magneticLatitude(lat: number, lon: number): number {
  const [p, q] = POLE;
  return (
    Math.asin(Math.sin(lat * D2R) * Math.sin(p * D2R) + Math.cos(lat * D2R) * Math.cos(p * D2R) * Math.cos((lon - q) * D2R)) * R2D
  );
}
/** The weakest storm that may show from a place, low over the horizon. NOAA puts the edge at 66.5° for 0 and 2° nearer the equator for each step. */
export const needs = (lat: number, lon: number) =>
  Math.max(0, Math.ceil((66.5 - 5 - Math.abs(magneticLatitude(lat, lon))) / 2.04));
/** Towards the nearer magnetic pole. */
export const towards = (lat: number) => compass(lat >= 0 ? 0 : 180);
