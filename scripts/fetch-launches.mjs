// Saves the next rocket launches as live/data/launches.json, from Launch Library 2 by The Space Devs. One request, never from a browser.
// Run by scripts/refresh.mjs, or by hand: node scripts/fetch-launches.mjs.
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=60&mode=normal&hide_recent_previous=true',
  /** Their scale of how well a time is known: second, minute, hour, then parts of a day, a day, and on to a year. */
  sure = (id) => (id <= 1 ? 'minute' : id === 2 ? 'hour' : id <= 5 ? 'day' : 'later');
export async function run({ dir = 'live/data', url = API, get = fetch, now = Date.now(), log = console.log } = {}) {
  const r = await get(url);
  if (r.status !== 200) {
    log(`Launch Library answered ${r.status}. The file already saved stays in use.`);
    return false;
  }
  const rows = (await r.json()).results.flatMap((l) => {
    const p = l.pad,
      t = Date.parse(l.net);
    if (!p || !Number.isFinite(t) || !Number.isFinite(+p.latitude) || !Number.isFinite(+p.longitude)) return [];
    const rocket = l.rocket?.configuration?.name ?? l.name.split(' | ')[0],
      name = l.mission?.name ?? l.name.split(' | ')[1] ?? 'Payload not announced';
    return {
      id: l.id,
      name: /^unknown payload$/i.test(name) ? 'Payload not announced' : name,
      rocket,
      by: l.launch_service_provider?.name ?? 'Not listed',
      orbit: /unknown/i.test(l.mission?.orbit?.name ?? 'unknown') ? '' : l.mission.orbit.name,
      pad: p.name,
      place: p.location?.name ?? '',
      lat: +(+p.latitude).toFixed(4),
      lon: +(+p.longitude).toFixed(4),
      t,
      sure: sure(l.net_precision?.id ?? 99),
      go: l.status?.id === 1,
    };
  });
  if (!rows.length) return false;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'launches.json'),
    JSON.stringify({ source: 'Launch Library 2, The Space Devs', generated: new Date(now).toISOString(), rows }),
  );
  log(`${rows.length} launches saved`);
  return true;
}
if (import.meta.url === `file://${process.argv[1]}`) await run();
