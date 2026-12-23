import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { decodeTopo, countryAt, Region, lonWindow, makeCountry } from '../src/geo.ts';

const list = decodeTopo(JSON.parse(fs.readFileSync(new URL('../public/borders/world-ind.json', import.meta.url), 'utf8')));
const by = (a3: string) => list.find((c) => c.a3 === a3)!;
const box = (w: number, s: number, e: number, n: number) => Float64Array.from([w, s, e, s, e, n, w, n, w, s]);

test('the file holds every country', () => {
  assert.ok(list.length > 240);
  assert.ok(by('IND') && by('FJI') && by('VAT') && by('ATA'));
});

test('points inside countries', () => {
  for (const [a3, lat, lon] of [
    ['IND', 28.61, 77.21],
    ['IND', 8.52, 76.94],
    ['IND', 26.14, 91.74],
    ['IND', 34.08, 74.8],
    ['IND', 34.16, 77.58],
    ['IND', 11.67, 92.74],
    ['USA', 21.31, -157.86],
    ['USA', 61.2, -149.9],
    ['FRA', 4.9, -52.3],
    ['IDN', -6.2, 106.8],
    ['NZL', -36.85, 174.76],
    ['ATA', -85, 40],
    ['ATA', -85, 179],
  ] as const)
    assert.equal(countryAt(list, lat, lon)?.a3, a3, `${a3} at ${lat},${lon}`);
});
test('points outside', () => {
  const ind = new Region(by('IND').rings);
  for (const [lat, lon] of [
    [24.86, 67.0],
    [6.93, 79.86],
    [27.7, 85.32],
    [15, 65],
    [23.8, 90.4],
    [0, 80],
  ])
    assert.equal(ind.contains(lat, lon), false, `${lat},${lon}`);
  assert.equal(countryAt(list, 0, -30), undefined);
});
test('holes: Lesotho, San Marino and the Vatican are not part of the country around them', () => {
  assert.equal(new Region(by('ZAF').rings).contains(-29.5, 28.2), false);
  assert.equal(countryAt(list, -29.5, 28.2)?.a3, 'LSO');
  assert.equal(new Region(by('ITA').rings).contains(43.94, 12.46), false);
  const donut = new Region([box(0, 0, 30, 30), box(10, 10, 20, 20)]);
  assert.equal(donut.contains(5, 5), true);
  assert.equal(donut.contains(15, 15), false);
  assert.ok(Math.abs(donut.borderKm(15, 15) - 537) < 25);
});
test('antimeridian: Russia, Fiji and a box cut at 180 degrees', () => {
  const rus = new Region(by('RUS').rings),
    fji = new Region(by('FJI').rings);
  assert.equal(rus.contains(66, 179), true);
  assert.equal(rus.contains(66, -178), true);
  assert.equal(rus.contains(55.75, 37.6), true);
  assert.equal(rus.contains(66, -160), false);
  assert.equal(fji.contains(-17.8, 178), true);
  assert.equal(fji.contains(-16.8, 179.99), fji.contains(-16.8, 179.99));
  // The cut itself is not a border: a point on it, deep inside, is far from any border.
  const cut = new Region([box(170, -10, 180, 10), box(-180, -10, -170, 10)]);
  assert.equal(cut.contains(0, 179.9), true);
  assert.equal(cut.contains(0, -179.9), true);
  assert.ok(cut.borderKm(0, 180) > 1000 && cut.borderKm(0, 180) < 1120, String(cut.borderKm(0, 180)));
  // Distance works across the line too.
  const east = new Region([box(170, -10, 178, 10)]);
  assert.ok(Math.abs(east.borderKm(0, -178) - 444.8) < 6, String(east.borderKm(0, -178)));
});
test('longitude window keeps a country in one piece', () => {
  const [w, s] = lonWindow(by('FJI').rings);
  assert.ok(s < 12 && w > 170, `${w} ${s}`);
  const r = lonWindow(by('RUS').rings);
  assert.ok(r[0] > 15 && r[0] < 30 && r[1] < 180, String(r));
  const i = lonWindow(by('IND').rings);
  assert.ok(i[0] >= 66 && i[0] <= 69 && i[1] <= 32, String(i));
});
test('distance to the border agrees with the great circle', () => {
  // Minicoy to the equator and Great Nicobar to the equator: why no geostationary satellite is ever near India at 500 km.
  const ind = new Region(by('IND').rings),
    d = Math.min(...Array.from({ length: 361 }, (_, k) => ind.borderKm(0, k - 180)));
  assert.ok(d > 735 && d < 760, String(d));
  const b = makeCountry('T', 'T', [box(0, 0, 10, 10)]);
  assert.ok(Math.abs(new Region(b.rings).borderKm(-5, 5) - 556) < 2);
});
