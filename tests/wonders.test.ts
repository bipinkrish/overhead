import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const J = JSON.parse(readFileSync('public/wonders/wonders.json', 'utf8')),
  R = J.rows as any[],
  by = (i: string) => R.find((r) => r.id === i),
  near = (a: number, b: number, f: number) => assert.ok(Math.abs(a / b - 1) < f, `${a} is not ${b}`);
test('every place has a name, a distance and a position', () => {
  const ids = new Set();
  for (const r of R) {
    assert.ok(r.n && r.t && r.ly > 0 && r.ra >= 0 && r.ra <= 360 && Math.abs(r.de) <= 90, r.id);
    assert.match(r.id, /^[a-z0-9]+$/);
    assert.ok(!ids.has(r.id), r.id);
    ids.add(r.id);
  }
});
test('every picture is there and says who made it, under what terms', () => {
  for (const r of R)
    if (r.pic) {
      assert.ok(existsSync(`public/wonders/pic/${r.pic}.webp`), r.pic);
      assert.ok(r.who && r.lic, r.id);
      assert.match(r.lic, /^(CC|public domain|NASA)/);
    }
});
test('pulsars turn at their published rates', () => {
  near(1 / by('crabpulsar').P, 29.9, 0.02);
  near(by('velapulsar').P, 0.0893, 0.01);
  near(by('first').P, 1.3373, 0.001);
  near(1 / by('heaviest').P, 707, 0.01);
  near(by('magnetar').P, 7.55, 0.02);
});
test('far things: distance today and the time their light took', () => {
  near(by('momz14').ly, 33.8e9, 0.02);
  near(by('momz14').back, 13.5e9, 0.02);
  near(by('ton618').ly, 18.2e9, 0.03);
  near(by('ton618').back, 10.8e9, 0.02);
  near(by('3c273').back, 2.0e9, 0.05);
  for (const r of R) if (r.z !== undefined) assert.ok(r.back < r.ly && r.back < 13.8e9, r.id);
});
test('the far web unpacks and stays inside the oldest light', () => {
  const w = JSON.parse(readFileSync('public/wonders/web.json', 'utf8')),
    q = new Uint16Array(Uint8Array.from(Buffer.from(w.b64, 'base64')).buffer);
  assert.equal(q.length, w.n * 3);
  let m = 0;
  for (let i = 0; i < 30000; i += 3) m = Math.max(m, Math.hypot(...[0, 1, 2].map((k) => ((q[i + k] / 65535) * 2 - 1) * w.R)));
  assert.ok(m > 10 && m < 45.1);
});
test('nebula sizes agree with published ones', () => {
  const width = (i: string, part: number) => 2 * by(i).r * part;
  near(width('bubble', 0.67), 7, 0.08);
  near(width('helix', 25 / 28), 5, 0.1);
  near((Math.atan(by('orion').r / by('orion').ly) * 360) / Math.PI, 3.22, 0.02);
});
