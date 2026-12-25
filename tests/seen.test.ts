import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildSats, parseCsv } from '../src/catalog.ts';
import { ahead, sightings } from '../src/sightings.ts';
import { falling, maybes, type Report } from '../src/seen.ts';
import { coverAt, cloudWords, rough } from '../src/clouds.ts';
import { magneticLatitude, near, needs, readAurora } from '../src/aurora.ts';
import { coming, whenOf } from '../src/launches.ts';
import type { Launch } from '../src/data.ts';

const read = (f: string) => fs.readFileSync(`tests/sample/${f}`, 'utf8'),
  sats = buildSats(parseCsv(read('stations.csv')), new Map(), {}),
  start = Math.max(...sats.map((s) => s.epoch)),
  at = (o: Partial<Report>): Report => ({ ms: Date.UTC(2026, 11, 24, 20), lat: 51.5, lon: -0.1, how: 'still', az: null, ...o });

test('a pass that was worth watching is named afterwards', () => {
  const all = [
      [51.5, -0.1],
      [40.7, -74],
      [28.6, 77.2],
      [-33.9, 151.2],
      [35.7, 139.7],
    ].flatMap(([lat, lon]) => sightings(ahead(sats, start), lat, lon).map((s) => ({ s, lat, lon }))),
    { s, lat, lon } = all[0];
  const got = maybes(sats, at({ how: 'moving', lat, lon, ms: s.from + 60000 }));
  assert.equal(got[0].name, s.name);
  assert.ok(Math.abs(got[0].el - s.high) < 6, `${got[0].el}, not ${s.high}`);
  assert.deepEqual(
    maybes(sats, at({ how: 'moving', lat, lon, ms: s.from + 40 * 60000 })).filter((m) => m.sat === s.id),
    [],
  );
});
test('a bright light that stood still is a planet or a star, in the direction given', () => {
  const all = maybes([], at({})),
    south = maybes([], at({ az: 180 }));
  assert.equal(all[0].name, 'The Moon');
  assert.ok(all.some((m) => m.name === 'Capella') && all.some((m) => m.name === 'Saturn'));
  assert.ok(south.length < all.length && south.every((m) => Math.abs(m.az - 180) <= 60));
});
test('a quick streak is put down to a shower that is on', () => {
  assert.ok(falling(at({ ms: Date.UTC(2027, 0, 3, 23) })).some((s) => s.id === 'quadrantids'));
  assert.deepEqual(falling(at({ ms: Date.UTC(2027, 2, 1, 23) })), []);
});
test('cloud is read between the hours, and never beyond the forecast', () => {
  const c = { from: 0, cover: [0, 100] };
  assert.equal(coverAt(c, 18e5), 50);
  assert.equal(coverAt(c, 72e5), null);
  assert.equal(coverAt(c, -1), null);
  assert.equal(cloudWords(3), 'Clear sky');
  assert.equal(rough(51.4779), 51.5);
});
test('aurora: the picture is read the right way round, and the far north needs no storm', () => {
  const a = readAurora({
    'Forecast Time': '2026-12-25T06:16:00Z',
    coordinates: [
      [20, 70, 40],
      [340, -65, 9],
    ],
  });
  assert.equal(near(a, 70, 20).here, 40);
  assert.deepEqual(near(a, 63, 20), { here: 0, sight: 40 });
  assert.equal(near(a, -65, -20).here, 9);
  assert.equal(needs(69.6, 18.9), 0, 'Tromsø');
  assert.ok(needs(51.5, 0) >= 4 && needs(51.5, 0) <= 6, `London needs ${needs(51.5, 0)}`);
  assert.ok(needs(28.6, 77.2) > 9, 'Delhi');
  assert.ok(Math.abs(magneticLatitude(80.8, -72.8) - 90) < 0.01);
});
test('a launch is given no finer than it is known', () => {
  const l = { t: Date.UTC(2027, 0, 5, 14, 30), sure: 'later' } as Launch;
  assert.equal(whenOf(l), 'January 2027');
  assert.match(whenOf({ ...l, sure: 'day' }), /5 Jan$/);
  assert.equal(coming([l], l.t + 36e5).length, 0);
  assert.equal(coming([l], l.t + 6e4).length, 1);
});
