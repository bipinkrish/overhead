import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { json2satrec, sgp4 } from 'satellite.js';
import { gmst, geodetic, look, R2D } from '../src/astro.ts';
import { buildSats, parseCsv } from '../src/catalog.ts';
import { decodeTopo, Region } from '../src/geo.ts';

/** Runs the real worker and checks its answer for each country against a plain count of every satellite. */
const rd = (f: string) => fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'),
  T = Date.UTC(2026, 11, 22, 19, 30);
let done: ((m: any) => void) | undefined;
(globalThis as any).self = {
  postMessage: (m: any) => {
    if (m.type !== 'passes' || !m.partial) done?.(m);
  },
};
await import('../src/orbit.worker.ts');
const run = (globalThis as any).self.onmessage,
  call = (m: any) =>
    new Promise<any>((ok) => {
      done = ok;
      run({ data: m });
    });
const sats = buildSats(
    parseCsv(rd('../tests/sample/active.csv')),
    new Map(parseCsv(rd('../tests/sample/satcat.csv')).map((r) => [+r.NORAD_CAT_ID, r])),
    JSON.parse(rd('../tests/sample/groups.json')),
  ),
  list = decodeTopo(JSON.parse(rd('borders/world-ind.json')));
await call({ type: 'init', omms: sats.map((s) => s.omm), now: T });
const pos = sats.map((s) => {
  const q = sgp4(json2satrec(s.omm as any), (T - s.epoch) / 60000) as any;
  if (!q?.position) return null;
  const g = gmst(T),
    c = Math.cos(g),
    k = Math.sin(g),
    p = q.position;
  return [c * p.x + k * p.y, -k * p.x + c * p.y, p.z];
});
let id = 0;
const now = async (m: any) => {
  const t0 = performance.now();
  await call(m);
  const t1 = performance.now(),
    r = await call({ type: 'passes', from: T - 14 * 60000, to: T + 34 * 60000, now: T, id: ++id }),
    t2 = performance.now(),
    d = r.data as Float64Array,
    a = new Set<number>(),
    b = new Set<number>();
  for (let i = 0; i < d.length; i += 4) if (d[i + 2] <= T && T < d[i + 3]) (d[i + 1] === 2 ? a : b).add(d[i]);
  return { a, b, ms: [t1 - t0, t2 - t1].map(Math.round) };
};

for (const a3 of ['IND', 'RUS', 'USA', 'FJI', 'NZL', 'SGP', 'VAT', 'ATA', 'CAN', 'BRA', 'ZAF', 'KIR'])
  for (const range of a3 === 'IND' ? [500, 2000] : [500])
    test(`${a3} within ${range} km matches a direct count`, async () => {
      const c = list.find((k) => k.a3 === a3)!,
        R = new Region(c.rings),
        w = await now({ type: 'target', rings: c.rings, range }),
        A = new Set<number>(),
        B = new Set<number>();
      pos.forEach((p, i) => {
        if (!p) return;
        const g = geodetic(p[0], p[1], p[2]),
          la = g[0] * R2D,
          lo = g[1] * R2D;
        if (R.contains(la, lo)) {
          A.add(i);
          B.add(i);
        } else if (R.borderKm(la, lo) <= range) B.add(i);
      });
      console.log(
        `  ${a3} ${A.size} above, ${B.size} within ${range} km; grid ${w.ms[0]} ms, 48 minutes of passes ${w.ms[1]} ms`,
      );
      assert.deepEqual([...w.a].sort(), [...A].sort());
      assert.deepEqual([...w.b].sort(), [...B].sort());
    });
test('in range of a place: elevation of at least 10 degrees', async () => {
  const w = await now({ type: 'target', lat: 12.97, lon: 77.59, range: 10 }),
    A = new Set<number>();
  pos.forEach((p, i) => {
    if (p && look(12.97, 77.59, p).el >= 10) A.add(i);
  });
  console.log(`  ${A.size} in range; ${w.ms[1]} ms`);
  const diff = [...A].filter((i) => !w.a.has(i)).length + [...w.a].filter((i) => !A.has(i)).length;
  assert.ok(diff <= 2, String(diff));
});
test.after(() => setTimeout(() => process.exit(), 50));
