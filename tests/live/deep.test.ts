import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { motion } from '../../src/paths.ts';
import { MISSIONS } from '../../src/missions.ts';
import { BODIES } from '../../src/bodies.ts';

const read = (f: string) => fs.readFileSync(path.join(process.env.LIVE_DIR ?? 'live', f), 'utf8'),
  json = (f: string) => JSON.parse(read(f));
test('spacecraft have full paths, and Voyager 1 is where it should be', () => {
  const c = json('deep/craft.json').craft;
  assert.ok(c.length >= 20, `${c.length} craft`);
  for (const x of c) {
    assert.ok(x.t.length > 1 && x.p.length === x.t.length * 3 && (!x.v || x.v.length === x.p.length), x.id);
    assert.ok(
      x.t.every((t: number, i: number) => !i || t > x.t[i - 1]),
      x.id,
    );
    assert.ok([...x.p, ...(x.v ?? [])].every(Number.isFinite), x.id);
  }
  const v = c.find((x: any) => x.id === 'voyager-1'),
    far = Math.hypot(...v.p.slice(-3));
  assert.ok(far > 170 && far < 400, `${far} AU`);
});
test('craft in orbit stay above the ground of the world they circle', () => {
  const o = json('deep/orbiters.json');
  assert.ok(Date.parse(o.generated) > 0 && o.rows.length > 0);
  for (const r of o.rows) {
    const m = MISSIONS.find((x) => x.id === r.id)!,
      R = BODIES.find((b) => b.id === m.at)!.km;
    for (let t = r.pt[0]; t < r.pt[r.pt.length - 1]; t += 0.0131) {
      const h = motion(r, t)!.r - R;
      assert.ok(h > 0, `${r.id} ${h}`);
    }
  }
});
test('the moons are at their known distances', () => {
  const m = json('deep/moons.json').moons;
  assert.ok(Object.keys(m).length >= 20);
  for (const [n, km] of [
    ['Moon', 384400],
    ['Io', 421800],
    ['Titan', 1221900],
  ] as const)
    assert.ok(Math.abs(m[n].a / km - 1) < 0.03, `${n} ${m[n].a}`);
});
