import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Launch } from '../../src/data.ts';

test('each launch has a time, a pad on the Earth and a name', () => {
  const f = JSON.parse(fs.readFileSync(path.join(process.env.LIVE_DIR ?? 'live', 'data/launches.json'), 'utf8')),
    rows = f.rows as Launch[],
    made = Date.parse(f.generated);
  assert.ok(made > 0 && rows.length > 5, `${rows.length} launches`);
  assert.equal(new Set(rows.map((l) => l.id)).size, rows.length);
  for (const l of rows) {
    assert.ok(l.t > made - 2 * 864e5 && l.t < made + 6 * 365 * 864e5, `${l.name}: ${l.t}`);
    assert.ok(Math.abs(l.lat) <= 90 && Math.abs(l.lon) <= 180 && l.name && l.rocket && l.place, l.id);
    assert.match(l.sure, /^(minute|hour|day|later)$/);
  }
});
