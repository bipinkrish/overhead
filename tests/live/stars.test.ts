import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (f: string) =>
  JSON.parse(
    fs.readFileSync(f.startsWith('stars/') ? path.join(process.env.LIVE_DIR ?? 'live', f) : path.join('public', f), 'utf8'),
  );
const S = read('stars/stars.json'),
  N = read('stars/names.json').names as [number, string[], string, string, number][],
  P = read('stars/planets.json'),
  F = read('stars/figures.json'),
  sky = read('deep/sky.json');
const u = new Uint16Array(Uint8Array.from(Buffer.from(S.b64, 'base64')).buffer);
const at = (i: number) => {
  const j = (i - 1) * 6;
  let x = (u[j] / 65535) * 2 - 1,
    z = (u[j + 1] / 65535) * 2 - 1;
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) {
    const a = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1),
      b = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
    x = a;
    z = b;
  }
  const L = Math.hypot(x, y, z),
    d = Math.exp(S.d0 + (u[j + 2] / 65535) * (S.d1 - S.d0));
  return { v: [x / L, y / L, z / L], d };
};
const by = (n: string) => N.find((e) => e[1][0] === n)![0];
test('known stars are at their known distances', () => {
  for (const [n, d] of [
    ['Proxima Centauri', 4.24],
    ['Sirius', 8.6],
    ['Vega', 25.04],
    ['Aldebaran', 66.6],
    ['Polaris', 432.6],
  ] as const)
    assert.ok(Math.abs(at(by(n)).d / d - 1) < 0.01, `${n} ${at(by(n)).d}`);
  let best = 1e9,
    k = 0;
  for (let i = 1; i <= S.count; i++) {
    const { d } = at(i);
    if (d < best) {
      best = d;
      k = i;
    }
  }
  assert.equal(k, by('Proxima Centauri'));
});
test('the measured stars lie exactly behind the flat sky they replace', () => {
  const e = (23.4392911 * Math.PI) / 180,
    D = Math.PI / 180;
  let n = 0;
  for (const [name, ra, dec] of sky.names as [string, number, number, number][]) {
    const m = N.find((q) => q[1].includes(name));
    if (!m) continue;
    n++;
    const x = Math.cos(dec * D) * Math.cos(ra * D),
      y = Math.cos(dec * D) * Math.sin(ra * D),
      z = Math.sin(dec * D),
      v = [x, -y * Math.sin(e) + z * Math.cos(e), -(y * Math.cos(e) + z * Math.sin(e))],
      a = at(m[0]).v;
    const sep = Math.acos(Math.min(1, a[0] * v[0] + a[1] * v[1] + a[2] * v[2])) / D;
    assert.ok(sep < 0.05, `${name} is ${sep} degrees off`);
  }
  assert.ok(n > 40, `${n} names compared`);
});
test('every confirmed planet is there once, and guessed sizes are marked', () => {
  const all = P.systems.flatMap((s: any) => s.p.map((p: any) => (p[0].startsWith(' ') ? s.n + p[0] : p[0])));
  assert.ok(all.length >= 6400, `${all.length} planets`);
  assert.equal(new Set(all).size, all.length);
  for (const s of P.systems)
    for (const p of s.p) {
      if (p[2] !== 'T' && p[2] !== 'B') assert.equal(p[8], 0);
      if (p[2] === 'R') assert.equal(p[10], 2);
    }
  const t = P.systems.find((s: any) => s.n === 'TRAPPIST-1');
  assert.ok(t.p.length >= 7);
  assert.ok(Math.abs(at(t.i).d - 40.5) < 0.2);
  // Kepler's third law holds wherever the archive gives period, distance and star
  let bad = 0,
    n = 0;
  for (const s of P.systems)
    for (const p of s.p)
      if (s.M && p[4] && p[5] && !p[6]) {
        n++;
        const a = Math.cbrt(s.M * (p[4] / 365.25) ** 2);
        if (Math.abs(a / p[5] - 1) > 0.15) bad++;
      }
  assert.ok(bad / n < 0.06, `${bad} of ${n}`);
});
test('figures join the right stars', () => {
  const o = F.figures.find((f: any) => f[0] === 'Orion')[2];
  for (const n of ['Betelgeuse', 'Rigel', 'Bellatrix', 'Saiph']) assert.ok(o.includes(by(n)), n);
  assert.equal(F.figures.length, 89);
});
