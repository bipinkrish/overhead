import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sunEcef, ecef } from '../src/astro.ts';
import { AU, bodyAu, moonAu } from '../src/ephem.ts';
import { AUU, E, RKM, U, toScene } from '../src/scales.ts';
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
test('sizes and distances share one scale, for moons and planets alike', () => {
  const at = Date.UTC(2026, 11, 23),
    v = new THREE.Vector3(),
    near = (a: number, b: number) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${a} is not ${b}`),
    moon = moonAu(at),
    km = moon.map((x) => x * AU);
  near(toScene(km, U, v).length() / E, (Math.hypot(...moon) * AU) / RKM);
  near(toScene(moon, AUU, v).length() / E, (Math.hypot(...moon) * AU) / RKM);
  for (const p of ['Mercury', 'Earth', 'Jupiter', 'Neptune'] as const) {
    const q = bodyAu(p, at);
    near(toScene(q, AUU, v).length() / E, (Math.hypot(...q) * AU) / RKM);
  }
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
