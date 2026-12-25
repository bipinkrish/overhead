/** Cloud cover for one place, from Open-Meteo. The only thing here that sends a location anywhere, so it waits to be asked. */
export interface Clouds {
  /** Percent of the sky covered, by the hour, from `from` on. */
  from: number;
  cover: number[];
}
const HOUR = 36e5;
/** About 10 km: enough for a forecast, and no one's address. */
export const rough = (deg: number) => Math.round(deg * 10) / 10;

const had = new Map<string, Promise<Clouds>>();
export function clouds(lat: number, lon: number, now = Date.now()): Promise<Clouds> {
  const key = [rough(lat), rough(lon), Math.floor(now / HOUR)].join();
  let p = had.get(key);
  if (!p) {
    p = ask(rough(lat), rough(lon));
    p.catch(() => had.delete(key));
    had.set(key, p);
  }
  return p;
}
async function ask(lat: number, lon: number): Promise<Clouds> {
  const r = await fetch(
    `https://api.open-meteo.com/v1/forecast?${new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      hourly: 'cloud_cover',
      forecast_days: '7',
      timeformat: 'unixtime',
    })}`,
    { referrerPolicy: 'no-referrer' },
  );
  if (!r.ok) throw new Error(`Open-Meteo answered ${r.status}`);
  const { hourly } = (await r.json()) as { hourly: { time: number[]; cloud_cover: number[] } };
  return { from: hourly.time[0] * 1000, cover: hourly.cloud_cover };
}
/** Percent of the sky under cloud at a moment, or null beyond the forecast. */
export function coverAt(c: Clouds, ms: number): number | null {
  const h = (ms - c.from) / HOUR,
    i = Math.floor(h),
    [a, b] = [c.cover[i], c.cover[i + 1] ?? c.cover[i]];
  return a === undefined || a === null ? null : Math.round(a + (b - a) * (h - i));
}
export const cloudWords = (p: number) =>
  p < 15 ? 'Clear sky' : p < 45 ? 'A little cloud' : p < 75 ? 'Broken cloud' : p < 95 ? 'Mostly cloudy' : 'Overcast';
