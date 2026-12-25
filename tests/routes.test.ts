import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MISSIONS } from '../src/missions.ts';
import { ROUTES, dates, extent, steps, whereAt, type Route } from '../src/routes.ts';

const KM: Record<string, number> = { moon: 30.3234, mars: 59.2747 },
  still = [...ROUTES].filter((id) => fs.existsSync(`public/paths/${id}.json`)),
  read = (id: string): Route => JSON.parse(fs.readFileSync(`public/paths/${id}.json`, 'utf8')),
  long = (r: Route) => r.legs.reduce((s, l) => s + steps(l.p).reduce((a, b) => a + b, 0), 0);

test('every path is in the site or fetched with the live data', () => {
  assert.deepEqual([...ROUTES].filter((id) => !still.includes(id)), ['curiosity', 'perseverance']);
});
for (const id of still)
  test(`${id}: the path passes its landing place`, () => {
    for (const { p } of read(id).legs) assert.ok(p.length >= 4 && p.every(Number.isFinite), 'a leg that goes nowhere');
    const m = MISSIONS.find((q) => q.id === id)!,
      [lat, lon] = m.site!,
      k = Math.cos((lat * Math.PI) / 180);
    let near = Infinity;
    for (const { p } of read(id).legs)
      for (let i = 0; i < p.length; i += 2) near = Math.min(near, Math.hypot((p[i] - lon) * k, p[i + 1] - lat) * KM[m.at] * 1000);
    assert.ok(near < 40, `${near} m away`);
  });
test('lengths agree with the published ones', () => {
  for (const [id, km, off] of [
    ['apollo-17', 31.1, 1],
    ['opportunity', 45.16, 1],
    ['spirit', 7.73, 1],
    ['zhurong', 1.92, 0.05],
    ['chandrayaan-3', 0.1014, 0.005],
  ] as const) {
    const n = long(read(id)) * KM[MISSIONS.find((m) => m.id === id)!.at];
    assert.ok(Math.abs(n - km) < off, `${id}: ${n}`);
  }
});
const two: Route = {
  legs: [
    { how: 'drive', t: [0, 100], p: [0, 0, 1, 0, 1, 1] },
    { how: 'fly', t: [50, 60], up: 10, p: [0, 0, 2, 0] },
    { how: 'drive', t: [200, 300], p: [1, 1, 1, 3] },
  ],
};
test('a rover is on its way during a drive, and stands still between two', () => {
  assert.deepEqual(whereAt(two, 'drive', -5), { lat: 0, lon: 0, up: 0, part: 0 });
  assert.deepEqual(whereAt(two, 'drive', 25), { lat: 0, lon: 0.5, up: 0, part: 0.125 });
  const between = whereAt(two, 'drive', 150)!;
  assert.deepEqual([between.lat, between.lon], [1, 1]);
  assert.equal(whereAt(two, 'drive', 999)!.lat, 3);
  assert.equal(whereAt(two, 'fly', 55)!.up, 10);
  assert.equal(whereAt(two, 'fly', 70)!.up, 0);
  assert.equal(whereAt({ legs: [{ how: 'walk', p: [0, 0, 1, 1] }] }, 'walk', 5), null);
});
test('the whole of a path fits round its middle', () => {
  const e = extent(two);
  assert.deepEqual([e.lat, e.lon, e.up], [1.5, 1, 1.5]);
  assert.deepEqual(dates(two), [0, 300]);
});
