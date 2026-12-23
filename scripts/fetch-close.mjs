// Saves the asteroids about to pass close to the Earth, with their real paths, as live/deep/close.json.
// Which, when and how near: JPL's close-approach table. The paths: JPL Horizons. One request at a time, never from a browser.
// Run by scripts/refresh.mjs once a day, or by hand: node scripts/fetch-close.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { table, thin } from './fetch-deep.mjs';

const DAY = 86400e3,
  AU = 149597870.7,
  J2000 = 2451545,
  jd = (ms) => ms / DAY + 2440587.5,
  iso = (j) => new Date((j - 2440587.5) * DAY).toISOString().slice(0, 16).replace('T', ' '),
  date = (ms) => new Date(ms).toISOString().slice(0, 10);
/** JPL counts in dynamical time, 69.2 seconds ahead of clocks. */
const TDB = 69.184 / 86400;
export async function run({
  dir = 'live/deep',
  cad = 'https://ssd-api.jpl.nasa.gov/cad.api',
  hor = 'https://ssd.jpl.nasa.gov/api/horizons.api',
  get = fetch,
  now = Date.now(),
  wait = 1000,
  log = console.log,
  limit = 60,
} = {}) {
  const nap = () => new Promise((k) => setTimeout(k, wait)),
    ask = async (u, q) => {
      const r = await get(`${u}?${new URLSearchParams(q)}`);
      if (r.status !== 200) throw new Error(`${new URL(u).host} answered ${r.status}`);
      const t = await r.text();
      await nap();
      return t;
    };
  const list = async (q) => {
    const j = JSON.parse(await ask(cad, { diameter: 'true', fullname: 'true', sort: 'date', ...q })),
      F = j.fields ?? [];
    return (j.data ?? []).map((r) => Object.fromEntries(F.map((f, i) => [f, r[i]])));
  };
  try {
    const from = now - 3 * DAY,
      to = now + 60 * DAY,
      soon = await list({ 'date-min': date(from), 'date-max': date(to), 'dist-max': '0.05' });
    const pick = soon.sort((a, b) => +a.dist - +b.dist).slice(0, limit),
      big = await list({ 'date-min': date(to), 'date-max': '2060-01-01', 'dist-max': '0.00257', 'h-max': '22.5' });
    const rows = [];
    for (const [r, far] of [...pick.map((r) => [r, 0]), ...big.map((r) => [r, 1])]) {
      const T = +r.jd,
        cmd = /^\d+$/.test(r.des) ? `'${r.des};'` : `'DES=${r.des};'`;
      let p = null;
      const v = table(
        await ask(hor, {
          format: 'text',
          COMMAND: cmd,
          OBJ_DATA: 'NO',
          MAKE_EPHEM: 'YES',
          EPHEM_TYPE: 'VECTORS',
          CENTER: "'500@399'",
          REF_PLANE: 'ECLIPTIC',
          REF_SYSTEM: 'ICRF',
          OUT_UNITS: 'KM-S',
          VEC_TABLE: "'2'",
          CSV_FORMAT: 'YES',
          START_TIME: `'${iso(T - 4)}'`,
          STOP_TIME: `'${iso(T + 4)}'`,
          STEP_SIZE: "'20m'",
        }),
      )
        .map((x) => [+x[0], ...x.slice(2, 8).map(Number)])
        .filter((x) => x.every(Number.isFinite));
      if (v.length > 20) p = thin(v, 5, 86400);
      else log(`${r.des}: no path from Horizons, listed without one`);
      const k = (x) => (x === null || x === undefined || x === '' ? null : +x);
      rows.push({
        id: r.des,
        n: (r.fullname ?? r.des).trim().replace(/^\((.*)\)$/, '$1'),
        t: +(T - TDB - J2000).toFixed(5),
        km: Math.round(+r.dist * AU),
        lo: Math.round(+r.dist_min * AU),
        v: +(+r.v_rel).toFixed(2),
        H: k(r.h),
        D: k(r.diameter),
        far,
        ...(p
          ? {
              pt: p.map((x) => +(x[0] - TDB - J2000).toFixed(5)),
              pv: p.flatMap((x) => [...x.slice(1, 4).map((q) => Math.round(q)), ...x.slice(4).map((q) => +q.toFixed(4))]),
            }
          : {}),
      });
    }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'close.json'),
      JSON.stringify({
        source: 'NASA/JPL close-approach table and Horizons',
        generated: new Date(now).toISOString(),
        from: date(from),
        to: date(to),
        within: 0.05,
        total: soon.length,
        rows: rows.sort((a, b) => a.t - b.t),
      }),
    );
    log(`${rows.length} passes saved, of ${soon.length} known before ${date(to)}`);
    return true;
  } catch (e) {
    log(`stopped: ${e.message}. The file already saved stays in use.`);
    return false;
  }
}
if (import.meta.url === `file://${process.argv[1]}`) await run();
