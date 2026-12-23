import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const dir = process.env.LIVE_DIR ?? 'live';
test('the daily picture is there in both sizes and carries its date', () => {
  assert.match(JSON.parse(fs.readFileSync(path.join(dir, 'tex/today.json'), 'utf8')).date, /^20\d\d-\d\d-\d\d$/);
  for (const f of ['tex/today-4k.webp', 'tex/today-8k.webp']) {
    const b = fs.readFileSync(path.join(dir, f));
    assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP', f);
    assert.equal(b.readUInt32LE(4) + 8, b.length, `${f} is cut short`);
    assert.ok(b.length > 400_000, f);
  }
});
