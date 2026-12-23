import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSats, parseCsv } from '../../src/catalog.ts';

const read = (f: string) => fs.readFileSync(path.join(process.env.LIVE_DIR ?? 'live', f), 'utf8');
test('the catalogue is whole, recent and joined', () => {
  const rows = parseCsv(read('data/active.csv')),
    sats = buildSats(
      rows,
      new Map(parseCsv(read('data/satcat.csv')).map((r) => [+r.NORAD_CAT_ID, r])),
      JSON.parse(read('data/groups.json')),
    ),
    meta = JSON.parse(read('data/meta.json')),
    made = Date.parse(meta.orbits);
  assert.ok(rows.length > 8000 && sats.length > rows.length * 0.99, `${rows.length} rows, ${sats.length} satellites`);
  assert.ok(made > 0);
  assert.ok(
    sats.some((s) => s.id === 25544),
    'the Space Station',
  );
  const age = sats.map((s) => (made - s.epoch) / 86400e3).sort((a, b) => a - b);
  assert.ok(age[age.length >> 1] < 5, `half the orbits are over ${age[age.length >> 1]} days old`);
  assert.ok(parseCsv(read('data/satcat.csv')).length > rows.length * 0.9, 'owners and launch dates');
  assert.ok(JSON.parse(read('data/groups.json')).starlink.length > 1000);
});
