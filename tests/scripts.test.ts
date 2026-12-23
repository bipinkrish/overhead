import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-ignore plain JavaScript
import { run as orbits } from '../scripts/fetch-orbits.mjs';
// @ts-ignore plain JavaScript
import { run as deep } from '../scripts/fetch-deep.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'oh-')),
  quiet = { wait: 0, log: () => {} };
const GP =
  'OBJECT_NAME,OBJECT_ID,EPOCH,NORAD_CAT_ID\n' +
  Array.from({ length: 1200 }, (_, i) => `SAT ${i},2020-001A,2026-12-22T00:00:00,${100000 + i}`).join('\n');
const CAT =
  'OBJECT_NAME,OBJECT_ID,NORAD_CAT_ID,OBJECT_TYPE,OPS_STATUS_CODE,OWNER,LAUNCH_DATE,ORBIT_CENTER,ORBIT_TYPE\nSAT 0,2020-001A,100000,PAY,+,IND,2020-01-01,EA,ORB\nOLD,1957-001A,1,R/B,D,CIS,1957-10-04,EA,IMP';
const web = (code: (n: number) => number) => {
  const seen: string[] = [];
  return {
    seen,
    get: async (u: string) => {
      seen.push(u);
      const s = code(seen.length);
      return { status: s, text: async () => (u.includes('satcat') ? CAT : GP) };
    },
  };
};

test('orbits: saves, then does not ask again within the limits', async () => {
  const dir = tmp(),
    w = web(() => 200),
    now = Date.now();
  assert.equal(await orbits({ dir, get: w.get, now, ...quiet }), true);
  assert.equal(fs.readFileSync(path.join(dir, 'satcat.csv'), 'utf8').trim().split('\n').length, 2);
  const n = w.seen.length;
  await orbits({ dir, get: w.get, now: now + 3600e3, ...quiet });
  assert.equal(w.seen.length, n, 'nothing within 2 hours');
  await orbits({ dir, get: w.get, now: now + 3 * 3600e3, ...quiet });
  assert.equal(w.seen.length, n + 1, 'only orbits after 3 hours');
});
test('orbits: a 403 stops the run and keeps the old files', async () => {
  const dir = tmp(),
    now = Date.now();
  await orbits({ dir, get: web(() => 200).get, now, ...quiet });
  const before = fs.readFileSync(path.join(dir, 'active.csv'), 'utf8'),
    w = web(() => 403);
  assert.equal(await orbits({ dir, get: w.get, now: now + 30 * 3600e3, ...quiet }), false);
  assert.equal(w.seen.length, 1);
  assert.equal(fs.readFileSync(path.join(dir, 'active.csv'), 'utf8'), before);
});
test('deep space: confirms IDs, trims to the data that exists, leaves out craft without current data', async () => {
  const dir = tmp(),
    now = Date.UTC(2026, 11, 23),
    asked: URLSearchParams[] = [];
  let open = 0;
  const get = async (u: string) => {
    assert.equal(++open, 1, 'one request at a time');
    await new Promise((k) => setTimeout(k, 0));
    open--;
    const q = new URL(u).searchParams;
    asked.push(q);
    if (u.includes('lookup')) {
      const s = q.get('sstr')!;
      return {
        status: 200,
        text: async () => JSON.stringify(s === '-156' ? { count: '0' } : { result: [{ name: s, spkid: s }] }),
      };
    }
    const id = q.get('COMMAND')!,
      a = Date.parse(q.get('START_TIME')!.replace(/'/g, '').replace(' ', 'T') + 'Z'),
      b = Date.parse(q.get('STOP_TIME')!.replace(/'/g, '').replace(' ', 'T') + 'Z');
    if ((id === "'-152'" || id === "'-156'") && b > Date.UTC(2026, 5, 1))
      return { status: 200, text: async () => 'No ephemeris for target "X" after A.D. 2026-JUN-01 00:00:00.0000 TDB' };
    if (id === "'-31'" && a < Date.UTC(1977, 8, 5, 14))
      return { status: 200, text: async () => 'No ephemeris for target "Voyager 1" prior to A.D. 1977-SEP-05 14:00:00.0000 TDB' };
    const sz = q.get('STEP_SIZE')!.match(/(\d+)([dhm])/)!,
      st = +sz[1] * { d: 86400e3, h: 3600e3, m: 60e3 }[sz[2] as 'd'],
      L: string[] = [];
    for (let t = a; t <= b; t += st)
      L.push(`${(t / 86400e3 + 2440587.5).toFixed(9)}, A.D. x, 1.5E+00, -2.5E-01, 3.0E-02, 0, 0, 0,`);
    return { status: 200, text: async () => `head\n$$SOE\n${L.join('\n')}\n$$EOE\ntail` };
  };
  assert.equal(await deep({ dir, get, now, moons: false, ...quiet }), true);
  const c = JSON.parse(fs.readFileSync(path.join(dir, 'craft.json'), 'utf8')).craft,
    v = c.find((x: any) => x.id === 'voyager-1');
  assert.ok(v && v.p.length === v.t.length * 3 && v.t.every((t: number, i: number) => !i || t > v.t[i - 1]));
  const n = now / 86400e3 + 2440587.5 - 2451545;
  assert.ok(v.t[v.t.length - 1] > n + 700 && v.v.length === v.p.length, 'reaches years ahead, with speeds');
  assert.equal(
    c.some((x: any) => x.id === 'aditya-l1'),
    false,
    'its data has run out',
  );
  const o = JSON.parse(fs.readFileSync(path.join(dir, 'orbiters.json'), 'utf8')).rows.map((x: any) => x.id);
  assert.ok(o.includes('lro') && !o.includes('chandrayaan-2'));
});
