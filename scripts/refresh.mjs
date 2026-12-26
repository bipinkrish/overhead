// Fills live/ with every file that changes over time: orbits, spacecraft, passing asteroids, planets of other stars, NASA's daily picture.
// None of it belongs in the repository. .github/workflows/deploy.yml runs this, builds the site with the result and puts it online.
//
//   npm run data                              fetch what is missing or old
//   npm run data -- --from=https://my.site    start with the copy that site is showing, then fetch what is old
//   npm run data -- --only-missing            leave everything that is there alone
//
// Each group is checked by its own test in tests/live. If a source refuses, or what it sends fails the check, the last good copy stays.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { run as orbits } from './fetch-orbits.mjs';
import { run as newest } from './fetch-new.mjs';
import { run as deep } from './fetch-deep.mjs';
import { run as close } from './fetch-close.mjs';
import { run as drives } from './fetch-drives.mjs';
import { run as launches } from './fetch-launches.mjs';
import { run as history } from './fetch-history.mjs';
import { run as planets } from './fetch-planets.mjs';

const H = 3600e3,
  at = (dir, f) => path.join(dir, f),
  json = (dir, f) => JSON.parse(fs.readFileSync(at(dir, f), 'utf8'));
/** NASA's picture of a day is complete about ten hours after that day ends. */
const lastDay = (now) => new Date(now - 34 * H).toISOString().slice(0, 10);
const sh = (cmd, ...a) => execFileSync(cmd, a, { stdio: 'inherit' });

/** `made` is when the copy at hand was made, `every` how old it may get. A `whole` group is only good with all of its files from the same run. */
export const GROUPS = [
  {
    id: 'orbits',
    name: 'Satellites, from CelesTrak',
    every: 2 * H,
    files: ['data/active.csv', 'data/satcat.csv', 'data/groups.json', 'data/meta.json'],
    made: (d) => Date.parse(json(d, 'data/meta.json').orbits),
    fetch: (d, now) => orbits({ dir: at(d, 'data'), now }),
  },
  {
    id: 'new',
    name: 'Newest Starlink satellites, from SpaceX',
    every: 5 * H,
    files: ['data/new.json'],
    made: (d) => Date.parse(json(d, 'data/new.json').made),
    fetch: (d, now) => newest({ dir: at(d, 'data'), now }),
  },
  {
    id: 'launches',
    name: 'Rocket launches, from Launch Library',
    every: 5 * H,
    files: ['data/launches.json'],
    made: (d) => Date.parse(json(d, 'data/launches.json').generated),
    fetch: (d, now) => launches({ dir: at(d, 'data'), now }),
  },
  {
    id: 'history',
    name: 'Every launch since 1957, from Jonathan McDowell’s catalogue',
    every: 44 * H,
    files: ['data/history.json'],
    made: (d) => Date.parse(json(d, 'data/history.json').generated),
    fetch: (d, now) => history({ dir: at(d, 'data'), now }),
  },
  {
    id: 'deep',
    name: 'Spacecraft and moons, from JPL',
    every: 20 * H,
    files: ['deep/craft.json', 'deep/moons.json', 'deep/orbiters.json'],
    made: (d) => Date.parse(json(d, 'deep/orbiters.json').generated),
    fetch: (d, now) => deep({ dir: at(d, 'deep'), now }),
  },
  {
    id: 'drives',
    name: 'Drives of the Mars rovers, from NASA',
    every: 20 * H,
    files: ['paths/perseverance.json', 'paths/curiosity.json'],
    made: (d) => Date.parse(json(d, 'paths/curiosity.json').made),
    fetch: (d, now) => drives({ dir: at(d, 'paths'), now }),
  },
  {
    id: 'close',
    name: 'Passing asteroids, from JPL',
    every: 20 * H,
    files: ['deep/close.json'],
    made: (d) => Date.parse(json(d, 'deep/close.json').generated),
    fetch: (d, now) => close({ dir: at(d, 'deep'), now }),
  },
  {
    id: 'stars',
    name: 'Stars and their planets, from NASA and HYG',
    every: 156 * H,
    whole: true,
    files: ['stars/stars.json', 'stars/names.json', 'stars/planets.json', 'stars/figures.json'],
    made: (d) => Date.parse(json(d, 'stars/planets.json').updated),
    fetch: async (d) => {
      const t = fs.mkdtempSync(path.join(os.tmpdir(), 'stars-')),
        csv = path.join(t, 'planets.csv'),
        hyg = path.join(t, 'hyg.csv');
      if (!(await planets({ out: csv }))) return false;
      const r = await fetch('https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv');
      if (r.status !== 200) throw new Error(`the star catalogue answered ${r.status}`);
      fs.writeFileSync(hyg, Buffer.from(await r.arrayBuffer()));
      sh(
        'git',
        'clone',
        '-q',
        '--depth',
        '1',
        'https://github.com/OpenExoplanetCatalogue/open_exoplanet_catalogue.git',
        path.join(t, 'oec'),
      );
      sh('python3', 'scripts/build_stars.py', hyg, csv, 'public/deep/sky.json', at(d, 'stars'), path.join(t, 'oec'));
      return true;
    },
  },
  {
    id: 'earth',
    name: 'NASA’s daily picture of the Earth',
    every: 58 * H,
    whole: true,
    files: ['tex/today-4k.webp', 'tex/today-8k.webp', 'tex/today.json'],
    made: (d) => Date.parse(json(d, 'tex/today.json').date),
    fetch: (d, now) => {
      sh('python3', 'scripts/fetch_earth.py', at(d, 'tex'), lastDay(now));
      return true;
    },
  },
];

const passes = (g, dir) =>
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', '--test', `tests/live/${g.id}.test.ts`], {
    env: { ...process.env, LIVE_DIR: path.resolve(dir) },
    stdio: 'ignore',
  }).status === 0;

/** Copies what a running site is showing. A file it doesn't have is left out. Any other answer stops everything: carrying on would put a site online with less than it has now. */
async function copy({ from, dir, groups, get, now, wait, log }) {
  const root = from.replace(/\/+$/, '');
  for (const g of groups) {
    let gone = 0;
    for (const f of g.files) {
      let r,
        why = '';
      for (let k = 0; k < 3; k++) {
        if (k) await new Promise((ok) => setTimeout(ok, wait));
        try {
          r = await get(`${root}/${f}?${now}`, { headers: { 'cache-control': 'no-cache' } });
          why = `answered ${r.status}`;
        } catch (e) {
          r = undefined;
          why = `could not be reached (${e.cause?.code ?? e.message})`;
        }
        if (r?.status === 200 || r?.status === 404) break;
      }
      if (r?.status === 200) {
        fs.mkdirSync(path.dirname(at(dir, f)), { recursive: true });
        fs.writeFileSync(at(dir, f), Buffer.from(await r.arrayBuffer()));
      } else if (r?.status === 404) gone++;
      else throw new Error(`${root}/${f} ${why}. Stopped, so the site stays as it is.`);
    }
    if (gone && g.whole) for (const f of g.files) fs.rmSync(at(dir, f), { force: true });
    log(
      `${g.name}: ${gone === g.files.length ? 'not on the site yet' : gone ? `${g.files.length - gone} of ${g.files.length} files on the site` : 'copied from the site'}`,
    );
  }
}

export async function run({
  dir = 'live',
  from = '',
  onlyMissing = false,
  groups = GROUPS,
  get = fetch,
  now = Date.now(),
  wait = 10000,
  check = passes,
  log = console.log,
} = {}) {
  if (from) await copy({ from, dir, groups, get, now, wait, log });
  const out = [];
  for (const g of groups) {
    const here = () => g.files.filter((f) => fs.existsSync(at(dir, f))),
      all = () => here().length === g.files.length,
      made = () => {
        try {
          return g.made(dir) || 0;
        } catch {
          return 0;
        }
      };
    const good = all() && check(g, dir);
    if (good && (onlyMissing || now - made() < g.every)) {
      out.push({ name: g.name, state: 'kept', made: made() });
      continue;
    }
    log(`\n${g.name}: ${good ? 'old' : here().length ? 'incomplete or not as expected' : 'missing'}, asking for it`);
    const was = here().map((f) => [f, fs.readFileSync(at(dir, f))]);
    let why = '';
    try {
      if ((await g.fetch(dir, now)) === false) why = 'the source refused';
    } catch (e) {
      why = e.message.split('\n')[0];
    }
    const ok = all() && check(g, dir);
    if (!ok) why ||= 'what came failed its check';
    if (!ok && (good || g.whole)) {
      for (const f of g.files) fs.rmSync(at(dir, f), { force: true });
      for (const [f, b] of was) fs.writeFileSync(at(dir, f), b);
    }
    out.push({
      name: g.name,
      state: !why ? 'renewed' : ok || good ? 'kept' : here().length ? 'incomplete' : 'missing',
      made: made(),
      why,
    });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? '',
    hub = !!process.env.GITHUB_ACTIONS;
  try {
    const out = await run({ from: arg('from'), onlyMissing: process.argv.includes('--only-missing') }),
      day = (t) => (t ? new Date(t).toISOString().slice(0, 16).replace('T', ' ') : 'none');
    console.log('');
    for (const o of out) {
      console.log(`${o.state.padEnd(11)}${day(o.made).padEnd(18)}${o.name}${o.why ? `  (${o.why})` : ''}`);
      if (o.why && hub)
        console.log(
          `::warning::${o.name}: ${o.why}. ${o.state === 'kept' ? 'The last good copy stays in use.' : 'The site goes out without it, and the next run tries again.'}`,
        );
    }
    if (process.env.GITHUB_STEP_SUMMARY)
      fs.appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `| Data | This run | Made (UTC) | Problem |\n| --- | --- | --- | --- |\n${out.map((o) => `| ${o.name} | ${o.state} | ${day(o.made)} | ${o.why ?? ''} |`).join('\n')}\n`,
      );
  } catch (e) {
    console.log(`${hub ? '::error::' : ''}${e.message}`);
    process.exitCode = 1;
  }
}
