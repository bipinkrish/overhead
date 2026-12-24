import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { D2R, look, sunElevation, sunEcef, sunlit } from '../src/astro.ts';
import { buildSats, parseCsv } from '../src/catalog.ts';
import type { City } from '../src/data.ts';
import { ahead, calendar, cityCalendars, sightings } from '../src/sightings.ts';

// Orbits of 23 December 2026, as CelesTrak gave them.
const sats = buildSats(parseCsv(fs.readFileSync('tests/sample/stations.csv', 'utf8')), new Map(), {}),
  from = Date.UTC(2026, 11, 23, 16, 30),
  sky = ahead(sats, from),
  NEW_YORK = [40.722, -73.996] as const,
  site = 'https://example.org/map/';

test('passes agree with Heavens-Above to within ten seconds', () => {
  const theirs: [number, string, string, number][] = [
      [48274, '2026-12-23T22:53:52Z', '2026-12-23T22:58:33Z', 64],
      [48274, '2026-12-25T22:34:33Z', '2026-12-25T22:40:34Z', 40],
      [25544, '2026-12-27T11:06:25Z', '2026-12-27T11:11:34Z', 36],
    ],
    ours = sightings(sky, ...NEW_YORK).filter((s) => s.id !== 20580);
  assert.equal(ours.length, theirs.length);
  theirs.forEach(([id, a, b, high], i) => {
    assert.equal(ours[i].id, id);
    assert.ok(Math.abs(ours[i].from - Date.parse(a)) < 1e4, `starts ${new Date(ours[i].from).toISOString()}, not ${a}`);
    assert.ok(Math.abs(ours[i].to - Date.parse(b)) < 1e4, `ends ${new Date(ours[i].to).toISOString()}, not ${b}`);
    assert.ok(Math.abs(ours[i].high - high) <= 1);
  });
});
test('it can be seen all through a pass, and not just before or after', () => {
  let n = 0;
  for (const [lat, lon] of [NEW_YORK, [12.97, 77.56], [-33.87, 151.21], [51.5, -0.12], [64.1, -21.9]] as const)
    for (const s of sightings(sky, lat, lon)) {
      const at = sky.courses.find((c) => c.what.id === s.id)!.at,
        seen = (t: number) => {
          const p = at(t)!;
          return look(lat, lon, p).el >= 10 && sunlit(p, sunEcef(t)) && sunElevation(lat, lon, t) < -6;
        };
      for (let t = s.from + 1000; t < s.to - 1000; t += 5000) assert.ok(seen(t), `${s.name} at ${new Date(t).toISOString()}`);
      assert.ok(!seen(s.from - 2000) && !seen(s.to + 2000));
      assert.ok(s.high >= 30);
      n++;
    }
  assert.ok(n > 8);
});
test('a calendar follows the format that calendar apps insist on', () => {
  const list = sightings(sky, ...NEW_YORK),
    text = calendar(list, 'Foz do Iguaçu, Brazil; north', site, from),
    lines = text.split('\r\n');
  assert.ok(!text.replace(/\r\n/g, '').includes('\n'), 'every line ends in CR LF');
  for (const l of lines) assert.ok(Buffer.byteLength(l) <= 75, l);
  const whole = text.replace(/\r\n /g, '').split('\r\n');
  assert.equal(whole.filter((l) => l === 'BEGIN:VEVENT').length, list.length);
  assert.equal(whole.filter((l) => l === 'TRIGGER:-PT10M').length, list.length);
  assert.ok(whole.includes('LOCATION:Foz do Iguaçu\\, Brazil\\; north'));
  assert.ok(whole.includes('DTSTART:20261223T225352Z') || whole.includes('DTSTART:20261223T225353Z'));
  assert.equal(new Set(whole.filter((l) => l.startsWith('UID:'))).size, list.length, 'each pass has a name of its own');
});
test('a pass that starts at its highest isn’t said to climb', () => {
  const said = [false, false];
  for (const [lat, lon] of [NEW_YORK, [51.5, -0.12], [12.97, 77.56], [-33.87, 151.21]] as const)
    for (const s of sightings(sky, lat, lon)) {
      const climbs = calendar([s], '', site, from).replace(/\r\n /g, '').includes('climbs to'),
        first = look(lat, lon, sky.courses.find((c) => c.what.id === s.id)!.at(s.from)!).el;
      assert.ok(climbs ? first < s.high : first > s.high - 1.5, `${s.name}, from ${first}° to ${s.high}°`);
      said[+climbs] = true;
    }
  assert.deepEqual(said, [true, true], 'the sample has both kinds');
});
test('a calendar made for your own location doesn’t say where it is', () => {
  const text = calendar(sightings(sky, ...NEW_YORK), '', site, from);
  assert.doesNotMatch(text, /LOCATION|GEO|40\.7|73\.9/);
});
test('without the orbits there is nothing to predict, and nothing breaks', () => {
  assert.deepEqual(ahead([], from).courses, []);
  assert.deepEqual(sightings(ahead([], from), ...NEW_YORK), []);
});
test('every big city has a calendar, and no two share a file', () => {
  const cities = JSON.parse(fs.readFileSync('public/borders/cities.json', 'utf8')) as City[],
    all = cityCalendars(cities);
  assert.equal(all.size, cities.filter((c) => c[5] >= 1e6).length);
  for (const f of all.keys()) assert.match(f, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.equal(all.get('hyderabad')![2], 'India');
  assert.equal(all.get('hyderabad-pakistan')![2], 'Pakistan');
  assert.ok(Math.abs(all.get('sao-paulo')![3] * D2R + 0.41) < 0.02);
});
