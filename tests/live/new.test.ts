import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildSats, withNewest, type Newest } from '../../src/catalog.ts';

test('the newest Starlinks, if there are any, are low, recent and not mixed up with others', () => {
  const text = fs.readFileSync(path.join(process.env.LIVE_DIR ?? 'live', 'data/new.json'), 'utf8'),
    n = JSON.parse(text) as Newest,
    made = Date.parse(n.made),
    sats = buildSats(withNewest([], text, made), new Map(), {});
  assert.ok(made > 0);
  assert.equal(sats.length, n.rows.length);
  for (const s of sats) {
    assert.match(s.name, /^STARLINK-\d+$/);
    assert.ok(s.id >= 1e8, `${s.name} has a catalogue number`);
    assert.ok(s.perigee > 120 && s.apogee < 700, `${s.name} is ${s.perigee} to ${s.apogee} km up`);
    assert.ok(Math.abs(made - s.epoch) < 4 * 864e5, `${s.name}: the orbit is of ${s.omm.EPOCH}`);
  }
});
