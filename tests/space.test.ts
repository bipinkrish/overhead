import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sunEcef, ecef } from '../src/astro.ts';
import { AU, bodyAu, moonAu } from '../src/ephem.ts';
import { AUU, E, RKM, helioLen, localLen, nearTau, squeeze } from '../src/scales.ts';
import { aces, light } from '../src/tone.ts';
import { earthTurn } from '../src/turn.ts';

const scene = (p: number[]) => new THREE.Vector3(p[0], p[2], -p[1]);
test('the Earth is turned so that the Sun stands where it should, in every season and at every hour', () => {
  for (let k = 0; k < 40; k++) {
    const ms = Date.UTC(2026, 0, 1) + k * 9.37 * 86400000,
      a = scene(sunEcef(ms)).normalize().applyQuaternion(earthTurn(ms)),
      b = scene(bodyAu('Earth', ms)).negate().normalize();
    assert.ok(
      (a.angleTo(b) * 180) / Math.PI < 0.03,
      `${(a.angleTo(b) * 180) / Math.PI} degrees at ${new Date(ms).toISOString()}`,
    );
  }
});
test('one sidereal day brings the ground back under the same stars', () => {
  const t = Date.UTC(2026, 11, 23, 3),
    p = scene(ecef(20, 77)),
    a = p.clone().applyQuaternion(earthTurn(t)),
    b = p.clone().applyQuaternion(earthTurn(t + 86164090.5)),
    c = p.clone().applyQuaternion(earthTurn(t + 21541022));
  assert.ok((a.angleTo(b) * 180) / Math.PI < 0.001);
  assert.ok((a.angleTo(c) * 180) / Math.PI > 80);
});
test('true scale is true, and squeezed keeps the order of the planets', () => {
  const m = Math.hypot(...moonAu(Date.UTC(2026, 11, 23))) * AU;
  assert.ok(Math.abs(localLen(E, RKM, m, 1) / E - m / RKM) < 1e-6);
  assert.ok(Math.abs(helioLen(5.2, 1) / helioLen(1, 1) - 5.2) < 1e-9);
  assert.ok(Math.abs(helioLen(1, 1) / AUU - 1) < 1e-9);
  const s = [0.39, 0.72, 1, 1.52, 2.8, 5.2, 9.5, 19.2, 30.1].map(squeeze);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1]);
  assert.ok(Math.abs(s[2] - 10) < 1e-9);
});
test('satellites and the Moon are always seen at true scale', () => {
  for (const r of [1.2, 4, 14, 30]) assert.equal(nearTau(r * E), 1);
  assert.equal(nearTau(170 * E), 0);
});
test('interface colours survive the film curve', () => {
  for (const c of [
    [0.28, 0.5, 1],
    [0.7, 0.7, 0.7],
    [0.8, 0.25, 0.05],
  ]) {
    const o = aces(light(c.map((v) => v * 0.9)));
    o.forEach((v, i) => assert.ok(Math.abs(v - c[i] * 0.9) < 0.06, `${o} for ${c}`));
  }
});
