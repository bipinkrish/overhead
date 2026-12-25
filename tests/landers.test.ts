import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Body } from 'astronomy-engine';
import * as THREE from 'three';
import { AUU, toScene } from '../src/scales.ts';
import { bodyAu, moonAu } from '../src/ephem.ts';
import { LANDERS, axesAt, heightAt, inSquare, landerOf, slopes, unpackHeights, worldOf } from '../src/landers.ts';
import { decode, encode, reach, state } from '../src/state.ts';
import { axes } from '../src/turn.ts';

const V = THREE.Vector3;
/** Height of the Sun over a place on the Moon, in degrees. */
function sunUp(lat: number, lon: number, ms: number): number {
  const e = bodyAu('Earth', ms),
    m = moonAu(ms),
    moon = toScene([e[0] + m[0], e[1] + m[1], e[2] + m[2]], AUU, new V()),
    x = toScene(m, AUU, new V()).negate().normalize(),
    n = new V();
  axes(Body.Moon, new Date(ms), n, x);
  const up = new V(...axesAt(lat, lon).up).applyMatrix4(new THREE.Matrix4().makeBasis(x, n, new V().crossVectors(x, n)));
  return 90 - (up.angleTo(moon.negate()) * 180) / Math.PI;
}
test('the Sun stands where it stood when each crew landed', () => {
  // NASA SP-4029, "LM Lunar Landing". Apollo 16 is listed as planned, 11.9, and came down 5.75 hours late, in which the Sun climbs 2.9.
  const said: Record<string, number> = { 'apollo-11': 10.8, 'apollo-12': 5.1, 'apollo-14': 10.3, 'apollo-15': 12.2, 'apollo-16': 14.8, 'apollo-17': 13 }; // prettier-ignore
  for (const id in said) {
    const l = LANDERS.get(id)!,
      got = sunUp(l.lat, l.lon, l.down);
    assert.ok(Math.abs(got - said[id]) < 0.6, `${id}: ${got.toFixed(2)} for ${said[id]}`);
  }
});
/** Local time by the Sun at a place on Mars, in hours of a day of 24. Clocks there keep the year's average, up to 50 minutes off. */
function marsHour(lon: number, ms: number): number {
  const mars = toScene(bodyAu('Mars', ms), AUU, new V()),
    n = new V(),
    x = new V();
  axes(Body.Mars, new Date(ms), n, x);
  const sun = mars.negate().applyMatrix4(new THREE.Matrix4().makeBasis(x, n, new V().crossVectors(x, n)).invert());
  return (((lon - (Math.atan2(-sun.z, sun.x) * 180) / Math.PI) / 15 + 12) % 24 + 24) % 24;
}
test('each Mars landing was at the time of day that was reported', () => {
  const said: Record<string, number> = { 'viking-1': 16.2, 'viking-2': 9.8, spirit: 14.4, opportunity: 13.2, curiosity: 15.05, insight: 14, perseverance: 15.9, pathfinder: 3, phoenix: 16.5 }; // prettier-ignore
  for (const id in said) {
    const l = LANDERS.get(id)!,
      got = marsHour(l.lon, l.down);
    assert.ok(Math.abs(got - said[id]) < 0.75, `${id}: ${got.toFixed(2)} for ${said[id]}`);
  }
});
test('the height in the code is the one in the map under each lander', () => {
  for (const [id, l] of LANDERS) {
    const g = JSON.parse(readFileSync(`public/${l.on.id}/${id}/ground.json`, 'utf8'));
    assert.equal(l.ground, g.ground, id);
    assert.ok(Math.abs(g.gap) < 5, `${id}: the two maps disagree by ${g.gap} m`);
  }
});
test('east, north and up are square to each other', () => {
  const { east, north, up } = axesAt(20, 30),
    c = new V().crossVectors(new V(...east), new V(...north));
  assert.ok(c.distanceTo(new V(...up)) < 1e-12);
  assert.ok(new V(...axesAt(0, 0).up).distanceTo(new V(1, 0, 0)) < 1e-12);
});
test('heights unpack, blend between dots and join round the back of the Moon', () => {
  const g = unpackHeights([0, 0, 0, 0, 1, 0, 0, 0, 0, 10, 0, 0, 0, 20, 0, 0], 2, 2, -100, 0.5, true);
  assert.deepEqual([...g.z], [-100, 28, -95, -90]);
  assert.equal(heightAt(g, 0.25, 0.25), -100);
  assert.equal(heightAt(g, 0.5, 0.25), -36);
  assert.equal(heightAt(g, 0, 0.25), -36);
  assert.equal(heightAt({ ...g, round: false }, 0, 0.25), -100);
});
test('ground that climbs to the north-east says so', () => {
  const z = new Float32Array(9);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) z[y * 3 + x] = x * 4 + (2 - y) * 6;
  const s = slopes({ w: 3, h: 3, z, round: false }, 2);
  for (let i = 0; i < 9; i++) assert.deepEqual([s[2 * i], s[2 * i + 1]], [2, 3]);
});
test('a map fades out before its edge', () => {
  assert.equal(inSquare(0), 1);
  assert.equal(inSquare(0.7), 1);
  assert.equal(inSquare(1), 0);
});
test('a lander belongs to its world, and links find it', () => {
  assert.equal(worldOf('apollo-11'), 'moon');
  assert.equal(worldOf('spirit'), 'mars');
  assert.equal(worldOf('mars'), 'mars');
  assert.equal(landerOf('apollo11'), LANDERS.get('apollo-11'));
  assert.equal(landerOf('viking1'), LANDERS.get('viking-1'));
  assert.equal(landerOf('spirit'), LANDERS.get('spirit'));
  assert.equal(landerOf('apollo-10'), undefined);
});
test('a link may be about the day of a landing, but only on its own page', () => {
  for (const [id, l] of LANDERS) {
    Object.assign(state, { view: 'deep', body: id, time: l.down, live: false });
    const link = encode(null);
    assert.match(link, /^[a-zA-Z0-9-]+$/);
    state.time = 0;
    assert.equal(decode(link).late, false, link);
    assert.ok(Math.abs(state.time - l.down) <= 30000, link);
    const old = Date.now() - l.down > reach('mars');
    assert.equal(decode(link.replace(/X[a-z0-9]+/, 'Xmars')).late, old, link);
  }
  assert.ok(reach('apollo-17') > reach('mars'));
});
