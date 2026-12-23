import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { RS_AU, RS_KM, SSTARS, SUNS, bend, sNow, sPos, yearOf } from '../src/hole.ts';
import { GC, GC_DIR, GC_LY, GN, G90 } from '../src/galactic.ts';

const J = JSON.parse(readFileSync('public/galaxies/galaxies.json', 'utf8')),
  rows = J.rows as any[][],
  u = new Uint16Array(Uint8Array.from(Buffer.from(J.b64, 'base64')).buffer);
const ly = (i: number) => Math.exp(J.d0 + (u[4 * i + 2] / 65535) * (J.d1 - J.d0)),
  find = (n: string) => rows.findIndex((r) => r[0] === n || r[1] === n);
test('well-known galaxies lie where the literature puts them', () => {
  for (const [n, lo, hi] of [
    ['NGC 224', 2.4e6, 2.6e6],
    ['NGC 598', 2.6e6, 3.1e6],
    ['Large Magellanic Cloud', 1.55e5, 1.68e5],
    ['Small Magellanic Cloud', 1.9e5, 2.15e5],
    ['NGC 4486', 5.1e7, 5.7e7],
    ['NGC 5194', 2.2e7, 3.1e7],
    ['NGC 5457', 2.0e7, 2.4e7],
    ['NGC 5128', 1.1e7, 1.3e7],
    ['NGC 4594', 2.8e7, 3.4e7],
    ['NGC 4321', 4.9e7, 6.0e7],
    ['NGC 4889', 2.8e8, 3.5e8],
  ] as const) {
    const i = find(n);
    assert.ok(i >= 0, n);
    assert.ok(ly(i) > lo && ly(i) < hi, `${n}: ${ly(i)}`);
  }
});
test('every galaxy has one row, a finite place and a known way of getting its distance', () => {
  assert.equal(rows.length, J.named);
  assert.equal(u.length, 4 * J.count);
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length);
  assert.ok(J.count > 46000);
  for (let i = 0; i < J.count; i++) assert.ok(ly(i) > 2e4 && ly(i) < 4e9);
  for (const r of rows) assert.ok('mgcv'.includes(r[10]));
});
test('each photograph credited is there, and each belongs to a listed galaxy', () => {
  const P = JSON.parse(readFileSync('public/galaxies/map/photos.json', 'utf8'));
  assert.equal(Object.keys(P).length, 24);
  for (const [n, p] of Object.entries<any[]>(P)) {
    assert.ok(find(n) >= 0, n);
    assert.ok(existsSync(`public/galaxies/map/${p[0]}.webp`), p[0]);
    assert.ok(p[1] && p[2]);
  }
});
test('the galactic axes are square to each other and the centre is in the plane', () => {
  assert.ok(Math.abs(GN.dot(G90)) < 1e-6);
  assert.ok(Math.abs(GN.length() - 1) < 1e-6);
  assert.ok(Math.abs(GC_DIR.dot(GN)) < 0.002);
  assert.ok(Math.abs(GC.length() - GC_LY) < 1e-6);
});
test('every orbit weighs the black hole the same', () => {
  for (const s of SSTARS) {
    const a = s.a * RS_AU,
      m = a ** 3 / s.P ** 2;
    assert.ok(Math.abs(m / SUNS - 1) < 0.035, `${s.n}: ${m}`);
  }
});
test('S2 passes the hole when and how it was seen to', () => {
  const s = SSTARS[0],
    t = 2018.379,
    now = sNow(s, t);
  assert.ok(Math.abs(now.r * RS_AU - 120) < 3, `${now.r * RS_AU} AU`);
  assert.ok(now.v > 7600 && now.v < 7900, `${now.v} km/s`);
  let top = -1e9,
    at = 0;
  for (let y = 2017.5; y < 2019; y += 0.002) {
    const v = ((sPos(s, y + 5e-4).dot(GC_DIR) - sPos(s, y - 5e-4).dot(GC_DIR)) * RS_KM) / (1e-3 * 31557600);
    if (v > top) {
      top = v;
      at = y;
    }
  }
  assert.ok(top > 3800 && top < 4150, `${top}`);
  assert.ok(at < t && t - at < 0.15); // it was racing away from us just before it turned
});
test('light bends as Einstein said', () => {
  const row = new Float32Array(256),
    psi = bend(1e5, row),
    span = Math.log(Math.PI / psi);
  assert.ok(Math.abs((psi * 1e5) / 2.598 - 1) < 0.002); // the edge of the shadow
  for (const i of [150, 190]) {
    const a = psi * Math.exp(span * ((i + 0.02) / 255) ** 3),
      b = 1e5 * Math.sin(a);
    if (b > 60 && b < 5000) assert.ok(Math.abs(row[i] / (2 / b) - 1) < 0.06, `b ${b}: ${row[i]} against ${2 / b}`);
  }
  assert.ok(row[2] > 1.5); // close to the edge, right round
});
test('the clock turns into the right year', () => {
  assert.ok(Math.abs(yearOf(Date.UTC(2018, 4, 19)) - 2018.379) < 0.003);
});
