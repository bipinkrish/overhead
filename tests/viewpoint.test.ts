import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, encode, state } from '../src/state.ts';
import { pack, unpack, type Viewpoint } from '../src/viewpoint.ts';

test('a viewpoint comes back as it was, in letters and digits only', () => {
  const v: Viewpoint = { from: 'sun', yaw: 2.5, pitch: -0.7, far: 3.21, pan: [0.4, -1.2, 0], focus: 'voyager-1' },
    word = pack(v),
    back = unpack(word)!;
  assert.match(word, /^[a-z0-9]+$/);
  assert.equal(back.from, 'sun');
  assert.equal(back.focus, 'voyager1');
  for (const [a, b] of [[v.yaw, back.yaw], [v.pitch, back.pitch], [v.far, back.far], ...v.pan.map((x, i) => [x, back.pan[i]])])
    assert.ok(Math.abs(a - b) < 1e-4, `${a}, not ${b}`);
  assert.ok(Math.abs(unpack(pack({ ...v, yaw: 2.5 + 4 * Math.PI }))!.yaw - 2.5) < 1e-4, 'full turns don’t count');
  for (const bad of ['', 'q', 'n25544', 'qx' + '0'.repeat(24), 'qg123']) assert.equal(unpack(bad), null);
});
test('it does not get in the way of what a link opens', () => {
  const word = pack({ from: 'ground', yaw: 0, pitch: 0, far: 1, pan: [0, 0, 0], focus: 'earth' });
  assert.equal(decode(`n25544-f-zlabels-${word}`).norad, 25544);
  assert.equal(encode(25544, false), 'n25544-f');
  state.follow = false;
  assert.equal(decode(`spaceXsaturn-zorbits-${word}`).body, 'saturn');
  state.view = 'earth';
});
