import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { along, motion } from '../../src/paths.ts';

const read = (f: string) => fs.readFileSync(path.join(process.env.LIVE_DIR ?? 'live', f), 'utf8');
// The table and the paths come from two JPL services, which can briefly disagree about an asteroid found days ago. One in ten may.
test('asteroid paths are nearest the Earth when and where JPL’s table says', () => {
  const c = JSON.parse(read('deep/close.json')),
    rows = c.rows.filter((p: any) => p.pt);
  assert.ok(Date.parse(c.generated) > 0 && rows.length > 5, `${rows.length} paths`);
  const off: string[] = [];
  for (const p of rows) {
    let best = 1e12,
      at = 0;
    for (let t = p.t - 0.5; t <= p.t + 0.5; t += 1 / 1440) {
      const m = along(p, t);
      if (m) {
        const r = Math.hypot(...m);
        if (r < best) {
          best = r;
          at = t;
        }
      }
    }
    if (
      Math.abs(best - p.km) > Math.max(40, p.km * 0.002) ||
      Math.abs(at - p.t) > 0.02 ||
      !(Math.abs(motion(p, p.t)!.v - p.v) < 0.12)
    )
      off.push(`${p.id}: ${best} against ${p.km}`);
  }
  assert.ok(off.length <= rows.length / 10, off.join('; '));
});
test('Apophis passes 31,600 km above the ground on 13 April 2029', { skip: Date.now() > Date.UTC(2029, 3, 10) }, () => {
  const p = JSON.parse(read('deep/close.json')).rows.find((x: any) => x.id === '99942');
  assert.ok(Math.abs(p.km - 6371 - 31640) < 100, `${p.km}`);
});
