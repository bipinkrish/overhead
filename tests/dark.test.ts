import test from 'node:test';
import assert from 'node:assert/strict';
import { SKIES, darker, skyOf, valueAt, type Patch } from '../src/dark.ts';
import { verdict } from '../src/verdict.ts';

/** A town in the middle of a square 4° wide, dark at its edges. */
const n = 80,
  town: Patch = {
    w: n,
    h: n,
    north: 52,
    west: 8,
    step: 4 / n,
    data: Uint8Array.from({ length: n * n }, (_, i) => Math.max(0, 200 - 8 * Math.hypot((i % n) - 40, Math.floor(i / n) - 40))),
  };
test('a value has a name, and darker is further along', () => {
  assert.equal(SKIES[skyOf(200)].name, 'City sky');
  assert.equal(SKIES[skyOf(0)].name, 'Dark sky');
  assert.ok(valueAt(town, 50, 10) > 190 && valueAt(town, 51.9, 8.1) === 0);
});
test('it sends people to the nearest darker place, never into the sea', () => {
  const all = darker(town, 50, 10, () => true),
    east = darker(town, 50, 10, (_, lon) => lon > 10.5);
  assert.deepEqual(
    all.map((s) => s.sky),
    [3, 4],
  );
  assert.ok(all[0].km < all[1].km);
  assert.ok(east.every((s) => s.lon > 10.5 && s.az > 0 && s.az < 180));
  assert.deepEqual(
    darker(town, 50, 10, () => false),
    [],
  );
  assert.deepEqual(
    darker(town, 51.9, 8.1, () => true),
    [],
    'it is dark there already',
  );
});
test('the verdict follows the cloud in the dark hours', () => {
  const H = 36e5,
    dark: [number, number] = [0, 10 * H];
  assert.deepEqual(
    verdict(dark, () => 5),
    { is: 'good', clear: [0, 10 * H] },
  );
  assert.deepEqual(
    verdict(dark, (t) => (t < 4 * H ? 90 : t < 8 * H ? 10 : 90)),
    { is: 'good', clear: [4 * H, 8 * H] },
  );
  assert.equal(verdict(dark, (t) => (t < H ? 10 : 90)).is, 'mixed');
  assert.equal(verdict(dark, () => 50).is, 'mixed');
  assert.deepEqual(
    verdict(dark, () => 98),
    { is: 'poor', clear: null },
  );
  assert.equal(verdict(dark, () => null).is, 'unknown');
  assert.equal(verdict(null, () => 0).is, 'none');
});
