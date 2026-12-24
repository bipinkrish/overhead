import assert from 'node:assert/strict';
import test from 'node:test';
import { Quaternion, Vector3 } from 'three';
import { North, aim, attitude, bearing, facing, fill, part, short, through, turning } from '../src/attitude.ts';

const near = (a: number, b: number, by = 0.01) => assert.ok(Math.abs(((a - b + 540) % 360) - 180) < by, `${a} is not ${b}`),
  points = (alpha: number, beta: number, gamma: number, screen: number, az: number, el: number) => {
    const f = facing(attitude(alpha, beta, gamma, screen));
    near(f.az, az);
    near(f.el, el);
  },
  top = (q: Quaternion) => new Vector3(0, 1, 0).applyQuaternion(q);

test('the back of the phone points where the angles say', () => {
  points(0, 90, 0, 0, 0, 0); // upright, top edge up, screen to the south: the camera looks north
  points(270, 90, 0, 0, 90, 0); // a quarter turn to the right: east
  points(180, 135, 0, 0, 180, 45); // raised halfway to the sky, to the south
  points(0, 45, 0, 0, 0, -45); // as when reading it: the ground ahead
  assert.ok(facing(attitude(0, 180, 0, 0)).el > 89.9); // screen down over your head: straight up
  assert.ok(facing(attitude(120, 0, 0, 0)).el < -89.9); // flat on a table: straight down
});
test('turning the phone on its side turns the picture, not the direction', () => {
  // upright on its left edge, looking north; the page has turned by 90° to match
  const side = attitude(90, 0, -90, 90),
    f = facing(side);
  near(f.az, 0);
  near(f.el, 0);
  assert.ok(top(side).z > 0.999, 'up on the screen is up');
  assert.ok(top(attitude(0, 90, 0, 0)).z > 0.999);
});
test('an iPhone’s compass counts only while the phone is tilted down', () => {
  const n = new North();
  n.see(200, 120, 77, 0.02);
  assert.equal(n.turn, null, 'held up to the sky');
  n.see(200, 40, 90, 0.02); // facing east, where alpha would be 270 counted from north
  near(200 + n.turn!, 270);
  for (let i = 0; i < 100; i++) n.see(200, 120, 270, 0.02); // the heading turns round overhead
  near(200 + n.turn!, 270);
  n.see(200, 40, 100, 0.02); // one odd reading hardly moves it
  near(200 + n.turn!, 270, 0.3);
  for (let i = 0; i < 500; i++) n.see(200, 40, 100, 0.02);
  near(200 + n.turn!, 260, 0.1);
});
test('the camera’s picture fills the screen, and zooms with the sky', () => {
  const phone = { w: 390, h: 844 },
    tall = { w: 1080, h: 1920 },
    wide = { w: 1920, h: 1080 };
  near(fill(tall, phone), 64);
  for (const [v, s] of [
    [tall, phone],
    [wide, { w: 844, h: 390 }],
    [wide, phone],
    [tall, { w: 800, h: 800 }],
  ] as const) {
    const [w, h] = part(v, s, fill(v, s));
    assert.ok(Math.abs(Math.max(w, h) - 1) < 1e-9 && Math.min(w, h) > 0.1, `${w} × ${h}`);
    // a pixel is as wide as it is tall
    assert.ok(Math.abs((w * v.w) / s.w - (h * v.h) / s.h) < 1e-9);
  }
  const [w, h] = part(tall, phone, 32);
  assert.ok(h < 0.47 && w < 0.4);
});
test('a line through the ground comes out in the right place', () => {
  const down = through(28.6, 77.2, 0, -90);
  near(down.lat, -28.6, 0.01);
  near(down.lon, 77.2 - 180, 0.01);
  assert.ok(Math.abs(down.km - 12742) < 1);
  // from the equator, 45° down to the east: a quarter of the way round
  const east = through(0, 10, 90, -45);
  near(east.lat, 0);
  near(east.lon, 100);
  const flat = through(51.5, -0.1, 90, -0.5);
  assert.ok(flat.km < 120 && flat.lon > 0);
});

/** A phone held upright, facing `az` and tilted up by `el`. */
const held = (az: number, el: number) => attitude(-az, 90 + el, 0, 0);
const along = (az: number, el: number) => {
  const a = (az * Math.PI) / 180,
    e = (el * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e));
};
test('a direction and its bearing agree', () => {
  for (const [az, el] of [
    [0, 0],
    [359, 20],
    [123, -60],
  ]) {
    const b = bearing(along(az, el));
    assert.ok(Math.abs(short(b.az - az)) < 1e-6 && Math.abs(b.el - el) < 1e-6);
  }
});
test('the way to something is the short way round, across north too', () => {
  const a = aim(held(350, 10), along(20, 40));
  assert.ok(Math.abs(a.right - 30) < 1e-6 && Math.abs(a.up - 30) < 1e-6);
  assert.equal(turning(a, 40), '30° to the right, 30° up');
  assert.equal(turning(aim(held(20, 0), along(350, -20)), -20), '30° to the left, 20° down');
});
test('the arrow points up, right, down and left on the screen', () => {
  for (const [az, el, arrow] of [
    [100, 15, 0],
    [115, 0, 90],
    [100, -15, 180],
    [85, 0, -90],
    [190, 0, 90],
    [10, 0, -90],
  ])
    assert.ok(Math.abs(short(aim(held(100, 0), along(az, el)).arrow - arrow)) < 3, `${az} ${el}`);
});
test('the words for behind, overhead, underfoot and nearly there', () => {
  const words = (az: number, el: number) => turning(aim(held(0, 0), along(az, el)), el);
  assert.equal(words(180, 0), 'Behind you');
  assert.equal(words(40, 88), 'Straight above you');
  assert.equal(words(40, -88), 'Straight below you');
  assert.equal(words(2, 1), 'Almost there');
});
