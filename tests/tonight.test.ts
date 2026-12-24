import test from 'node:test';
import assert from 'node:assert/strict';
import { Body } from 'astronomy-engine';
import { sunElevation } from '../src/astro.ts';
import { magnitude, night, season, tonight, where } from '../src/tonight.ts';

const at = (d: number, h: number, m = 0) => Date.UTC(2026, 11, d, h, m),
  LONDON = [51.5, -0.1] as const;

test('planets stand where NASA/JPL Horizons puts them, and shine as brightly', () => {
  // azimuth, height and magnitude, with refraction, asked for on 24 December 2026
  const rows: [Body, number, number, number, number, number, number][] = [
    [Body.Venus, 51.4779, 0, at(24, 6), 137.804, 15.682, -4.65],
    [Body.Mars, 51.4779, 0, at(24, 6), 210.982, 46.066, 0.018],
    [Body.Jupiter, 51.4779, 0, at(24, 6), 227.529, 43.42, -2.357],
    [Body.Saturn, 51.4779, 0, at(24, 18), 173.349, 39.285, 0.708],
    [Body.Mercury, 51.4779, 0, at(24, 12), 184.889, 13.905, -0.97],
    [Body.Venus, -33.87, 151.2, at(24, 18), 90.913, 23.677, -4.645],
    [Body.Mars, -33.87, 151.2, at(24, 18), 9.734, 44.558, 0.015],
    [Body.Saturn, -33.87, 151.2, at(24, 12), 291.543, 27.257, 0.707],
    [Body.Moon, -33.87, 151.2, at(24, 12), 33.963, 19.741, -12.72],
  ];
  for (const [b, lat, lon, t, az, el, mag] of rows) {
    const w = where(b, lat, lon, t);
    assert.ok(Math.abs(w.az - az) < 0.1 && Math.abs(w.el - el) < 0.1, `${b}: ${w.az}, ${w.el}, not ${az}, ${el}`);
    assert.ok(Math.abs(magnitude(b, t) - mag) < 0.2, `${b}: magnitude ${magnitude(b, t)}, not ${mag}`);
  }
});
test('the night is the next dark stretch, or the rest of this one', () => {
  const [a, b] = night(...LONDON, at(24, 12))!;
  for (const t of [a, b]) assert.ok(Math.abs(sunElevation(...LONDON, t) + 6) < 0.05);
  assert.ok(a > at(24, 16) && a < at(24, 17) && b > at(25, 7) && b < at(25, 8));
  assert.deepEqual(night(...LONDON, at(25, 2)), [at(25, 2), b]);
  assert.equal(night(-77.8, 166.7, at(24, 12)), null, 'the midnight Sun');
  const polar = night(85, 0, at(24, 12))!;
  assert.equal(polar[1] - polar[0], 864e5, 'a night without end shows its next 24 hours');
});
test('it lists what is up in the dark, brightest first with the Moon last, and says what is not', () => {
  const { up, not } = tonight(...LONDON, at(24, 12));
  assert.deepEqual(
    up.map((s) => s.id),
    ['venus', 'jupiter', 'mars', 'saturn', 'moon'],
  );
  assert.deepEqual(not, [{ name: 'Mercury', near: true }]);
  for (const s of up) {
    const b = (s.id[0].toUpperCase() + s.id.slice(1)) as Body;
    assert.ok(s.from <= s.best && s.best <= s.to);
    for (const t of [s.from, s.best, s.to]) {
      assert.ok(sunElevation(...LONDON, t) < -5.9, `${s.id} in daylight`);
      assert.ok(where(b, ...LONDON, t).el > 9.8, `${s.id} is only ${where(b, ...LONDON, t).el}° up`);
    }
  }
  assert.ok(up[4].lit! > 0.95, 'a full Moon');
});
test('without a sky that gets dark there is nothing to list', () => {
  assert.deepEqual(tonight(-77.8, 166.7, at(24, 12)), { night: null, up: [], not: [] });
});
test('the part of the night does not depend on where you are', () => {
  assert.equal(season(Body.Venus, at(24, 12)), 'Before dawn');
  assert.equal(season(Body.Jupiter, at(24, 12)), 'From late evening until dawn');
  assert.equal(season(Body.Saturn, at(24, 12)), 'From dusk until after midnight');
  assert.equal(season(Body.Mercury, at(24, 12)), 'Too close to the Sun');
});
