// Saves CelesTrak data as static files in live/data. Run by scripts/refresh.mjs, or by hand: node scripts/fetch-orbits.mjs
// One request at a time. Orbits at most every 2 hours, SATCAT and groups at most every 24. Any answer other than 200 stops the run
// and leaves the previous files as they were.
import fs from 'node:fs';
import path from 'node:path';

const GROUPS =
  'stations gnss sbas nnss musson starlink oneweb kuiper qianfan hulianwang weather resource planet spire dmc goes sarsat argos science geodetic geo intelsat ses eutelsat telesat iridium-NEXT orbcomm globalstar amateur x-comm other-comm tdrss satnogs engineering education military radar cubesat visual'.split(
    ' ',
  );
const KEEP = ['NORAD_CAT_ID', 'OBJECT_TYPE', 'OPS_STATUS_CODE', 'OWNER', 'LAUNCH_DATE', 'ORBIT_CENTER', 'ORBIT_TYPE'];
const H = 3600e3;

export async function run({
  dir = 'live/data',
  root = 'https://celestrak.org',
  get = fetch,
  now = Date.now(),
  wait = 1500,
  log = console.log,
} = {}) {
  const f = (n) => path.join(dir, n),
    read = (n, d) => {
      try {
        return JSON.parse(fs.readFileSync(f(n), 'utf8'));
      } catch {
        return d;
      }
    };
  const meta = read('meta.json', {}),
    age = (k) => now - (Date.parse(meta[k] ?? '') || 0),
    stamp = new Date(now).toISOString();
  const text = async (u) => {
    const r = await get(root + u, { headers: { 'user-agent': 'overhead-static-data (GitHub Action)' } });
    if (r.status !== 200) throw new Error(`${r.status} for ${u}`);
    const t = await r.text();
    await new Promise((k) => setTimeout(k, wait));
    return t;
  };
  fs.mkdirSync(dir, { recursive: true });
  let csv = fs.existsSync(f('active.csv')) ? fs.readFileSync(f('active.csv'), 'utf8') : '';
  try {
    if (age('orbits') >= 2 * H) {
      const t = await text('/NORAD/elements/gp.php?GROUP=active&FORMAT=csv');
      if (!t.startsWith('OBJECT_NAME') || t.split('\n').length < 1000)
        throw new Error('the active list looks wrong, keeping the old one');
      csv = t;
      fs.writeFileSync(f('active.csv'), t);
      meta.orbits = stamp;
      meta.count = t.trim().split('\n').length - 1;
      delete meta.via;
      meta.source = 'CelesTrak GP active group and SATCAT';
      fs.writeFileSync(f('meta.json'), JSON.stringify(meta));
      log(`orbits: ${meta.count}`);
    } else log('orbits are under 2 hours old, not asking again');
    const head = csv.split('\n')[0].split(','),
      col = head.indexOf('NORAD_CAT_ID'),
      ids = new Set(
        csv
          .split('\n')
          .slice(1)
          .map((l) => +l.split(',')[col]),
      );
    if (age('satcat') >= 24 * H) {
      const t = (await text('/pub/satcat.csv')).split(/\r?\n/),
        h = t[0].split(','),
        at = KEEP.map((k) => h.indexOf(k));
      if (at.includes(-1)) throw new Error('SATCAT columns have changed');
      const out = [KEEP.join(',')];
      for (const l of t.slice(1)) {
        const c = l.split(',');
        if (ids.has(+c[at[0]])) out.push(at.map((i) => c[i]).join(','));
      }
      fs.writeFileSync(f('satcat.csv'), out.join('\n') + '\n');
      meta.satcat = stamp;
      fs.writeFileSync(f('meta.json'), JSON.stringify(meta));
      log(`SATCAT rows kept: ${out.length - 1}`);
    }
    if (age('groups') >= 24 * H) {
      const g = read('groups.json', {});
      for (const n of GROUPS) {
        const t = await text(`/NORAD/elements/gp.php?GROUP=${n}&FORMAT=csv`),
          l = t.trim().split(/\r?\n/),
          c = l[0].split(',').indexOf('NORAD_CAT_ID');
        if (c < 0) {
          log(`group ${n}: no list, keeping the old one`);
          continue;
        }
        g[n] = l
          .slice(1)
          .map((x) => +x.split(',')[c])
          .filter((i) => ids.has(i))
          .sort((a, b) => a - b);
        fs.writeFileSync(f('groups.json'), JSON.stringify(g));
      }
      meta.groups = stamp;
      fs.writeFileSync(f('meta.json'), JSON.stringify(meta));
      log(`groups: ${Object.keys(g).length}`);
    }
    return true;
  } catch (e) {
    log(`stopped: ${e.message}. The files already saved stay in use.`);
    return false;
  }
}
if (import.meta.url === `file://${process.argv[1]}`) await run();
