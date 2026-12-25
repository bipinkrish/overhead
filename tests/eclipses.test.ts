import test from 'node:test';
import assert from 'node:assert/strict';
import { centre, covered, eclipses, hidden, seenFrom, share, strip, track } from '../src/eclipses.ts';

const from = Date.UTC(2026, 11, 25),
  day = (t: number) => new Date(t).toISOString().slice(0, 10),
  list = eclipses(from, 8),
  big = list.find((e) => day(e.peak) === '2027-08-02')!;

test('the next eclipses are the ones on NASA’s list', () => {
  assert.deepEqual(
    list.map((e) => `${day(e.peak)} ${e.kind} ${e.of}`),
    [
      '2027-02-06 annular sun',
      '2027-08-02 total sun',
      '2028-01-12 partial moon',
      '2028-01-26 annular sun',
      '2028-07-06 partial moon',
      '2028-07-22 total sun',
      '2028-12-31 total moon',
      '2029-01-14 partial sun',
    ],
  );
});
test('the shadow of August 2027 runs where NASA’s table says', () => {
  // the central line at three moments, from eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html
  for (const [h, m, lat, lon] of [
    [8, 46, 35 + 39.6 / 60, -(6 + 43.3 / 60)],
    [9, 30, 32 + 14.4 / 60, 19 + 41 / 60],
    [10, 0, 26 + 53.3 / 60, 31 + 0.8 / 60],
  ]) {
    const t = Date.UTC(2027, 7, 2, h, m),
      p = centre(t)!;
    assert.ok(Math.abs(p[0] - lat) < 0.1 && Math.abs(p[1] - lon) < 0.1, `${p}, not ${lat}, ${lon}`);
    assert.equal(covered(lat, lon, t), 1);
  }
  assert.ok(track(big).length > 150);
});
test('the strip of darkness takes in places beside its middle line', () => {
  const by = (lat: number, lon: number) => Math.min(...strip(big).map((p) => Math.hypot(p[0] - lat, p[1] - lon)));
  assert.ok(by(36.5, -5.5) < 0.4, 'the south of Spain');
  assert.ok(by(35.6, -5.4) < 0.4, 'the north of Morocco');
  assert.ok(by(40.4, -3.7) > 2, 'not Madrid');
});
test('a place sees its own part of it', () => {
  const luxor = seenFrom(big, 25.69, 32.64)!,
    paris = seenFrom(big, 48.86, 2.35)!,
    total = (luxor.full![1] - luxor.full![0]) / 1000;
  assert.ok(total > 374 && total < 390, `${total} s of darkness at Luxor`);
  assert.equal(share(luxor.part), 'all of it');
  assert.ok(luxor.el > 80);
  assert.ok(!paris.full && paris.part > 0.3 && paris.part < 0.6, `${paris.part}`);
  assert.equal(seenFrom(big, -33.9, 151.2), null, 'night in Sydney');
});
test('a lunar eclipse needs the Moon above the horizon', () => {
  const moon = list.find((e) => day(e.peak) === '2028-12-31')!;
  assert.equal(seenFrom(moon, 28.6, 77.2)?.part, 1);
  assert.equal(seenFrom(moon, 40.7, -74), null);
});
test('the covered part of a disc', () => {
  assert.equal(hidden(1, 1, 2), 0);
  assert.equal(hidden(1, 1.1, 0.05), 1);
  assert.ok(Math.abs(hidden(1, 0.9, 0) - 0.81) < 1e-9);
  assert.ok(Math.abs(hidden(1, 1, 1) - 0.391) < 0.001);
  assert.equal(share(0.998), '99% of it');
});
