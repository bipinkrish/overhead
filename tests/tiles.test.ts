import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Shelf, across, levelFor, piecesAt, slotOf, toneOf } from '../src/tiles.ts';

const HAVE = 4096 / 360;

test('nothing is asked for while our own map is sharp enough', () => {
  assert.equal(levelFor(0, HAVE, 7), 0);
  assert.equal(levelFor(15, HAVE, 7), 0);
  assert.equal(levelFor(HAVE / 0.7, HAVE, 7), 0);
});
test('each level has enough dots for the screen, and no more than twice what it needs', () => {
  for (let perDeg = 17; perDeg < 300; perDeg += 7) {
    const z = levelFor(perDeg, HAVE, 7),
      dots = (across(z) * 512) / 360;
    assert.ok(dots >= perDeg * 0.7, `${perDeg} at ${z}`);
    assert.ok(z === 4 || dots < perDeg * 1.4 + 1e-9, `${perDeg} at ${z}`);
  }
  assert.equal(levelFor(5000, HAVE, 7), 7);
});
test('places fall in the squares NASA keeps them in', () => {
  // 7/32/100 is the square over 16 to 18 degrees north, 45 to 47.25 east
  assert.deepEqual(piecesAt(7, [[16.5, 46]], 9), [{ z: 7, r: 32, c: 100 }]);
  assert.deepEqual(piecesAt(4, [[90, -180]], 9), [{ z: 4, r: 0, c: 0 }]);
  assert.deepEqual(piecesAt(4, [[-90, 179.9]], 9), [{ z: 4, r: 9, c: 19 }]);
});
test('longitudes past the date line come round again, and the poles stay on the map', () => {
  assert.deepEqual(piecesAt(5, [[10, 190]], 9), piecesAt(5, [[10, -170]], 9));
  assert.deepEqual(piecesAt(5, [[10, -540]], 9), piecesAt(5, [[10, 180]], 9));
});
test('squares in view together never share a slot, not even across the date line', () => {
  for (const z of [4, 5, 6, 7])
    for (const mid of [0, 90, 179, -179]) {
      const spots: [number, number][] = [],
        step = 180 / across(z);
      for (let i = -9; i <= 9; i++) for (let j = -4; j <= 4; j++) spots.push([j * step, mid + i * step]);
      const list = piecesAt(z, spots, 999);
      assert.equal(new Set(list.map((p) => slotOf(p))).size, list.length, `level ${z} at ${mid}`);
    }
});
test('a square that slips between the sampled spots is still asked for', () => {
  const has = (spots: [number, number][], r: number, c: number) => piecesAt(7, spots, 99).some((p) => p.r === r && p.c === c);
  // rows 25 and 27 of column 85, and columns 84 and 86 of row 26, as seen from the Space Station over Algeria
  assert.ok(has([[33, 12], [28.5, 12]], 26, 85)); // prettier-ignore
  assert.ok(has([[31, 10], [31, 14]], 26, 85)); // prettier-ignore
  assert.ok(has([[31, 179], [31, -177]], 26, 0)); // prettier-ignore
  assert.ok(!has([[31, 10], [31, 20]], 26, 85)); // prettier-ignore
});
test('a square is asked for once, nearest first, and the list stops at its limit', () => {
  const spots: [number, number][] = [
    [0.5, 0.5],
    [0.6, 0.6],
    [0.5, 20],
    [0.5, 40],
  ];
  const got = piecesAt(4, spots, 2);
  assert.equal(got.length, 2);
  assert.deepEqual(got[0], { z: 4, r: 4, c: 10 });
});
test('the tone brings one map to the other on land, and a shore takes it from inland', () => {
  const w = 64,
    h = 32,
    ours = new Uint8Array(w * h * 4),
    theirs = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const land = x < 34;
      ours.set(land ? [188, 170, 140, 255] : [30, 60, 118, 255], (y * w + x) * 4);
      theirs.set(land ? [137, 120, 90, 255] : [2, 5, 20, 255], (y * w + x) * 4);
    }
  const t = toneOf(ours, theirs, w, h),
    row = (x: number) => t[(4 * (w / 4) + x) * 4];
  assert.equal(t.length, (w / 4) * (h / 4) * 4);
  assert.ok(Math.abs(row(2) - 2) < 0.05, `${row(2)}`); // 188 is twice as much light as 137
  assert.ok(Math.abs(row(8) - row(2)) < 0.05, 'the shore');
  assert.ok(t.every((v) => v >= 0.5 && v <= 6));
});
test('pictures seen are kept up to a total size, and the one unused for longest goes first', () => {
  const s = new Shelf<{ size: number }>(100);
  s.put('a', { size: 40 });
  s.put('b', { size: 40 });
  s.get('a');
  s.put('c', { size: 40 });
  assert.deepEqual(['a', 'b', 'c'].map((k) => s.has(k)), [true, false, true]);
  s.put('c', { size: 60 });
  assert.deepEqual(['a', 'c'].map((k) => s.has(k)), [true, true]);
});
