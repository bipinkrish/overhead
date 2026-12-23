import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseCsv } from '../../src/catalog.ts';
// @ts-ignore plain JavaScript
import { DATASETS, build, unixFromTdb } from '../../scripts/build-api.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'api-')),
  out = tmp(),
  said: string[] = [],
  v1 = path.join(out, 'api/v1'),
  site = 'https://me.example/overhead';
build({ out, site, log: (s: string) => said.push(s) });
const read = (f: string) => fs.readFileSync(path.join(v1, f), 'utf8'),
  index = JSON.parse(read('index.json')),
  of = (u: string) => u.slice(`${site}/api/v1/`.length);
/** The page's own CSV reader has no use for quotes, so this one is for the tests. */
const table = (f: string) => {
  const rows: string[][] = [[]];
  let cell = '',
    q = false;
  const t = read(f);
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === '\n') {
      rows[rows.length - 1].push(cell);
      cell = '';
      if (c === '\n') rows.push([]);
    } else cell += c;
  }
  rows.pop();
  return { head: rows[0], rows: rows.slice(1) };
};

test('every dataset is listed with its files, credit and terms', () => {
  assert.deepEqual(
    index.datasets.map((d: any) => d.id),
    DATASETS.map((d: any) => d.id),
    said.join('; '),
  );
  for (const d of index.datasets) {
    assert.ok(d.credit && d.licence.note && d.sources.every((s: any) => /^https:/.test(s.url)), d.id);
    for (const f of d.files) {
      const b = fs.statSync(path.join(v1, of(f.url))).size;
      assert.equal(b, f.bytes, f.url);
      if (f.format === 'csv') {
        const t = table(of(f.url));
        assert.equal(t.rows.length, f.rows, f.url);
        assert.ok(
          t.rows.every((r) => r.length === t.head.length),
          f.url,
        );
        for (const k of Object.keys(d.fields)) if (!k.includes(' ')) assert.ok(t.head.includes(k), `${f.url} has no ${k}`);
      }
      if (f.url.endsWith('index.json')) {
        const l = JSON.parse(read(of(f.url))).data;
        assert.equal(l.length, d.more_files.count);
        for (const x of l) assert.ok(fs.existsSync(path.join(v1, x.file)), x.file);
      }
    }
  }
});
test('nothing in it is broken: no NaN, no undefined', () => {
  for (const f of fs.readdirSync(v1, { recursive: true }) as string[])
    if (/\.(csv|json)$/.test(f)) assert.ok(!/\b(NaN|undefined|Infinity)\b/.test(read(f)), f);
});
test('satellite rows can go straight into an OMM reader', () => {
  const r = parseCsv(read('satellites.csv')).find((x) => x.NORAD_CAT_ID === '25544')!;
  assert.ok(Math.abs(+r.INCLINATION - 51.63) < 0.1);
  assert.equal(r.LAUNCH_DATE, '1998-11-20');
  assert.ok(r.GROUPS.split(' ').includes('stations'));
});
test('stars, planets and galaxies are where the sky has them', () => {
  const s = table('stars.csv').rows,
    near = (r: string[], ra: number, de: number, ly: number) => {
      assert.ok(Math.abs(+r[6] - ra) < 0.02 && Math.abs(+r[7] - de) < 0.02 && Math.abs(+r[8] / ly - 1) < 0.03, r.join());
    };
  near(
    s.find((r) => r[1] === 'Vega')!,
    279.235,
    38.784,
    25.04,
  );
  near(
    s.find((r) => r[1] === 'Sirius')!,
    101.287,
    -16.716,
    8.6,
  );
  assert.ok(Math.abs(+s.find((r) => r[1] === 'Vega')![9] - 0.03) < 0.03);
  const p = table('exoplanets.csv').rows,
    t = p.filter((r) => r[1] === 'TRAPPIST-1');
  assert.ok(t.length >= 7);
  assert.ok(Math.abs(+s[+t[0][2] - 1][8] - 40.5) < 0.3);
  near(
    table('galaxies.csv').rows.find((r) => r[0] === 'NGC 224')!,
    10.685,
    41.269,
    2.5e6,
  );
});
test('paths give a time, a place and a speed for every point', () => {
  const v = JSON.parse(read('spacecraft/voyager-1.json')),
    own = JSON.parse(fs.readFileSync(path.join(process.env.LIVE_DIR ?? 'live', 'deep/craft.json'), 'utf8')).craft.find(
      (c: any) => c.id === 'voyager-1',
    );
  assert.equal(v.time.length, v.position.length);
  assert.equal(v.velocity.length, v.time.length);
  assert.deepEqual(v.position[5], own.p.slice(15, 18));
  const c = JSON.parse(read('close-approaches.json')).data.find((x: any) => x.path);
  assert.equal(c.path.time.length, c.path.velocity.length);
  assert.equal(c.path.position[0].length, 3);
  assert.match(c.closest_at, /^20\d\d-\d\d-\d\dT/);
});
test('JPL’s time is turned into clock time', () => {
  assert.equal(new Date(unixFromTdb(0) * 1000).toISOString(), '2000-01-01T11:58:55.816Z');
  assert.ok(Math.abs(unixFromTdb(9853) - (946728000 + 9853 * 86400 - 69.184)) < 1e-6);
});
test('without any fetched data, the rest still goes out', () => {
  const o = tmp();
  execFileSync(process.execPath, ['scripts/build-api.mjs', o], { env: { ...process.env, LIVE_DIR: tmp(), SITE_URL: '' } });
  const i = JSON.parse(fs.readFileSync(path.join(o, 'api/v1/index.json'), 'utf8'));
  assert.deepEqual(
    i.datasets.map((d: any) => d.id),
    ['moon-flights', 'asteroids', 'galaxies'],
  );
  assert.equal(i.datasets[1].files[0].url, 'asteroids.csv');
});
