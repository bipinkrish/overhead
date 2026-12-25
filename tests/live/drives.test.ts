import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LANDERS } from '../../src/landers.ts';
import { dates, steps, whereAt, type Route } from '../../src/routes.ts';

const read = (id: string): Route => JSON.parse(fs.readFileSync(path.join(process.env.LIVE_DIR ?? 'live', `paths/${id}.json`), 'utf8'));
for (const [id, least] of [
  ['perseverance', 45],
  ['curiosity', 38],
] as const)
  test(`${id} starts at its landing place and drives as far as NASA counts`, () => {
    const r = read(id),
      l = LANDERS.get(id)!,
      km = r.legs.filter((q) => q.how === 'drive').reduce((s, q) => s + steps(q.p).reduce((a, b) => a + b, 0), 0) * 59.2747,
      at = whereAt(r, 'drive', l.down)!;
    assert.ok(Date.parse(r.made!) > 0 && r.km!.drive! >= least);
    assert.ok(Math.abs(km / r.km!.drive! - 1) < 0.02, `${km} km drawn`);
    assert.ok(Math.hypot(at.lat - l.lat, at.lon - l.lon) * 59275 < 20);
    assert.ok(r.legs.every((q) => q.p.length >= 4));
    assert.ok(dates(r)![1] > Date.parse('2026-12-01'));
  });
test('the helicopter made 72 flights, none higher than 24 metres', () => {
  const f = read('perseverance').legs.filter((l) => l.how === 'fly');
  assert.equal(f.length, 72);
  assert.ok(f.every((l) => l.up! > 0 && l.up! <= 24));
});
