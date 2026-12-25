// Where the two rovers that are still driving on Mars have been, and the helicopter that flew with one of them: live/paths/*.json.
// NASA adds each drive to its public maps a few days later. The paths that no longer grow are made once, by scripts/build_paths.py, in the same form.
import fs from 'node:fs';
import path from 'node:path';

const MAPS = 'https://mars.nasa.gov/mmgis-maps/',
  M = (3396190 * Math.PI) / 180, // metres in a degree
  SOL = 88775244,
  /** NASA's clock on a spacecraft counts seconds from noon on 1 January 2000. */
  clock = (s) => Math.round(Date.UTC(2000, 0, 1, 12) + s * 1000);

const apart = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]) * M;
/** Leave out the points that lie within `off` metres of the line without them. */
export function thin(p, off) {
  if (p.length < 3) return p;
  const [a, z] = [p[0], p[p.length - 1]],
    k = Math.cos((a[1] * Math.PI) / 180),
    [dx, dy] = [(z[0] - a[0]) * k, z[1] - a[1]],
    l = dx * dx + dy * dy;
  let far = 0,
    at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const [x, y] = [(p[i][0] - a[0]) * k, p[i][1] - a[1]],
      t = l ? Math.min(1, Math.max(0, (x * dx + y * dy) / l)) : 0,
      d = Math.hypot(x - t * dx, y - t * dy) * M;
    if (d > far) [far, at] = [d, i];
  }
  return far > off ? [...thin(p.slice(0, at + 1), off).slice(0, -1), ...thin(p.slice(at), off)] : [a, z];
}
const leg = (how, lines, t, more = {}) => ({ how, t, ...more, p: thin(lines.flat(), 1).flatMap(([x, y]) => [+x.toFixed(6), +y.toFixed(6)]) });
const lines = (f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates);

async function layer(name) {
  const r = await fetch(`${MAPS}${name}.json`);
  if (r.status !== 200) throw new Error(`NASA's Mars maps answered ${r.status}`);
  return (await r.json()).features;
}
/** The whole distance, by the count at the last stop. The largest count won't do: a stop on sol 3708 has a wrong one. */
const total = (stops, k, order = 'sol') =>
  +stops.reduce((a, f) => (f.properties[order] >= a.properties[order] ? f : a)).properties[k].toFixed(2);
async function perseverance() {
  const [drives, stops, flights, landings] = await Promise.all(['M20_traverse', 'M20_waypoints', 'm20_heli_flight_path', 'm20_heli_waypoints'].map((f) => layer(`M20/Layers/json/${f}`))),
    last = new Map(drives.map((f) => [f.properties.SCLK_START, f])), // a drive that took more than a day is listed again, longer, each day
    high = new Map(landings.map((f) => [f.properties.Flight, f.properties.Max_Alt_m]));
  const legs = [
    ...[...last.values()].map((f) => leg('drive', lines(f), [clock(f.properties.SCLK_START), clock(f.properties.SCLK_END)])),
    ...flights.map((f) => leg('fly', lines(f), [clock(f.properties.SCLK_START), clock(f.properties.SCLK_END)], { up: high.get(f.properties.Flight) })),
  ].sort((a, b) => a.t[0] - b.t[0]);
  return { km: { drive: total(stops, 'dist_km'), fly: total(landings, 'Total_km', 'Flight') }, legs };
}
/** Its drives have no dates of their own. Each ends at a stop, and the stops do have one. */
async function curiosity() {
  const [drives, stops] = await Promise.all(['MSL_traverse', 'MSL_waypoints'].map((f) => layer(`MSL/Layers/json/${f}`))),
    down = Date.parse('2012-08-06T05:17:57Z');
  let k = 0;
  const legs = drives.flatMap(lines).map((l) => {
    let best = k,
      least = Infinity;
    for (let i = k; i < Math.min(stops.length, k + 60); i++) {
      const d = apart(stops[i].geometry.coordinates, l.at(-1));
      if (d < least - 0.05) [least, best] = [d, i];
    }
    if (least < 5) k = best;
    const t = down + stops[k].properties.sol * SOL;
    return leg('drive', [l], [t - 7200000, t]);
  });
  return { km: { drive: total(stops, 'dist_km') }, legs };
}
export async function run({ dir = 'live/paths', now = Date.now() } = {}) {
  const made = new Date(now).toISOString(),
    all = await Promise.all([perseverance(), curiosity()]);
  fs.mkdirSync(dir, { recursive: true });
  ['perseverance', 'curiosity'].forEach((id, i) => fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ made, ...all[i] })));
}
if (import.meta.url === `file://${process.argv[1]}`) await run();
