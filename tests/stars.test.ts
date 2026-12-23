import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lightYears } from '../src/scales.ts';
// @ts-expect-error plain JavaScript
import { run } from '../scripts/fetch-planets.mjs';
test('the way out never jolts or turns back', () => {
  const a = Math.log(130),
    b = Math.log(900);
  let last = 0,
    slope = 0;
  for (let l = 3; l < 14; l += 0.01) {
    const y = Math.log(lightYears(l, a, b));
    if (last) {
      const s = (y - last) / 0.01;
      assert.ok(s > 0.9 && s < 5.2, `${s} at ${l}`);
      if (slope) assert.ok(Math.abs(s - slope) < 0.2);
      slope = s;
    }
    last = y;
  }
});
test('a refused or odd planet list leaves the old one alone', async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pl-')), 'p.csv'),
    log = () => {};
  assert.equal(await run({ out, log, get: async () => ({ status: 503 }) as any }), false);
  assert.equal(await run({ out, log, get: async () => ({ status: 200, text: async () => 'pl_name\nx' }) as any }), false);
  assert.ok(!fs.existsSync(out));
});
