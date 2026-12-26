import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Flight } from '../../src/data.ts';
import { VOYAGES } from '../../src/voyages.ts';

const f = JSON.parse(fs.readFileSync(path.join(process.env.LIVE_DIR ?? 'live', 'data/history.json'), 'utf8')) as {
    generated: string;
    rows: Flight[];
  },
  of = new Map(f.rows.map((r) => [r[0], r]));

test('the list has every launch from Sputnik to this month, in order', () => {
  const made = Date.parse(f.generated);
  assert.ok(f.rows.length > 7400 && of.size === f.rows.length, `${f.rows.length} launches`);
  assert.deepEqual(f.rows[0].slice(0, 2), ['1957 ALP', '1957-10-04']);
  assert.ok(made - Date.parse(f.rows.at(-1)![1]) < 45 * 864e5, f.rows.at(-1)![1]);
  let last = '';
  for (const [tag, day, rocket, , crew, end, carried] of f.rows) {
    assert.match(day, /^\d{4}-\d\d-\d\d$/, tag);
    assert.ok(day >= last && rocket && carried.length > 0 && [0, 1].includes(crew) && [0, 1, 2].includes(end), tag);
    for (const [, name, more] of carried) assert.ok(name && more >= 0, tag);
    last = day;
  }
});
test('people flew on the launches where they did, and on no others', () => {
  const crewed = f.rows.filter((r) => r[4]);
  assert.ok(crewed.length >= 368, String(crewed.length));
  assert.equal(crewed.filter((r) => r[2] === 'Space Shuttle').length, 135);
  for (const t of ['1961 MU', '1962 GAM', '1986-F01', '2018-F01', '2024-109', '2026-069']) assert.equal(of.get(t)?.[4], 1, t);
  for (const t of ['1957 BET', '2022-156', '2025-272']) assert.equal(of.get(t)?.[4], 0, t);
});
test('missions beyond the Earth left on the day that the catalogue has', () => {
  for (const v of VOYAGES) assert.equal(of.get(v.tag)?.[1], v.launch, v.n);
});
