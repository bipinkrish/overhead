import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { json2satrec, sgp4 } from 'satellite.js';
import { buildSats, parseCsv, withNewest } from '../src/catalog.ts';
import { ahead, passEntries, sightings } from '../src/sightings.ts';
import { trains, watched } from '../src/trains.ts';
// @ts-ignore plain JavaScript
import { fit, readPath, run, toTeme } from '../scripts/fetch-new.mjs';

/** The 24 satellites that Starship released on 21 December 2026, three days later, and a file like the ones SpaceX publishes. */
const text = fs.readFileSync('tests/sample/new-starlinks.json', 'utf8'),
  now = Date.UTC(2026, 11, 24, 10),
  sats = buildSats(withNewest([], text, now), new Map(), {});

test('a launch that still flies in a line is one train, first to last', () => {
  const all = trains(sats, now);
  assert.equal(all.length, 1);
  assert.equal(all[0].sats.length, 24);
  assert.ok(all[0].gap > 9 && all[0].gap < 14, `${all[0].gap} seconds apart`);
  const [lead, tail] = all[0].reach(now);
  assert.ok(Math.abs(lead + tail - all[0].gap * 23) < 2, 'the ends are as far apart as the gaps add up to');
});
test('satellites that have spread out are not a train', () => {
  const gp = parseCsv(fs.readFileSync('tests/sample/active.csv', 'utf8'));
  assert.deepEqual(trains(buildSats(gp, new Map(), {}), now), []);
  assert.deepEqual(trains(sats.slice(0, 7), now), [], 'too few');
  assert.deepEqual(trains(sats, now + 6 * 864e5), [], 'the same ones a week later');
});
test('its passes match the path SpaceX published', () => {
  // the middle one peaks over Singapore at 22:08:29 UTC, 79 degrees high, by SpaceX's own file
  const [t] = trains(sats, now),
    list = sightings(ahead(sats, now, 5, [watched(t)]), 1.35, 103.8),
    s = list[0];
  assert.equal(s.high, 79);
  const peak = Date.UTC(2026, 11, 24, 22, 8, 29);
  assert.ok(s.from < peak - 3 * 60e3 && s.to > peak + 3 * 60e3, 'the whole line, not only its middle');
  assert.ok(s.gap! > 15 && s.gap! < 25);
  for (const x of list) assert.ok(x.gap! <= 40 && x.from < now + 3.1 * 864e5);
  const [e] = passEntries(list, 'Singapore', 'https://example.org/map/');
  assert.match(e.about, /^24 lights, about \d+ seconds apart\. The line appears in the /);
  assert.match(e.about, /https:\/\/example\.org\/map\/starlink-trains\/$/);
});
test('the newest join the list once, and not when their orbits are old', () => {
  const gp = [{ OBJECT_NAME: 'STARLINK-40106', NORAD_CAT_ID: '101400' }];
  assert.equal(withNewest(gp, text, now).length, 24, 'one of them has reached the catalogue');
  assert.equal(withNewest(gp, text, now + 6 * 864e5).length, 1);
  for (const bad of ['', '<!doctype html>', 'null', '{}']) assert.equal(withNewest(gp, bad, now), gp);
});
test('positions turn to the axes that SGP4 uses', () => {
  // D. Vallado, Fundamentals of Astrodynamics and Applications, example 3-15
  const [[, x, y, z]] = toTeme([[Date.UTC(2004, 3, 6, 7, 51, 28, 386), 5102.5096, 6123.01152, 6378.1363, 0, 0, 0]]);
  assert.ok(Math.hypot(x - 5094.1801621, y - 6127.6446595, z - 6380.3445327) < 0.1);
});
test('the fitted orbit follows a path it was made from', () => {
  const o = sats[3].omm,
    rec = json2satrec(o as any),
    track = Array.from({ length: 4321 }, (_, i) => {
      const { position: p, velocity: v } = sgp4(rec, i) as any;
      return [sats[3].epoch + i * 6e4, p.x, p.y, p.z, v.x, v.y, v.z];
    }),
    r = fit(track, 'X', 1);
  assert.ok(r.worst < 1, `${r.worst} km out`);
  assert.ok(Math.abs(r.omm.MEAN_MOTION - o.MEAN_MOTION) < 1e-4);
});

const file = (id: number, name: string) => `MEME_${id}_${name}_3580159_Operational_1482372000_UNCLASSIFIED.txt`,
  old = Array.from({ length: 1200 }, (_, i) => file(50000 + i, `STARLINK-${i}`));
const source = (files: string[], status = 200) => {
  const asked: string[] = [];
  return {
    asked,
    get: async (u: string) => {
      asked.push(u.split('/').pop()!);
      return { status, text: async () => (u.endsWith('MANIFEST.txt') ? files.join('\n') : 'created:2026-12-24\nUVW\n') };
    },
  };
};
test('only satellites without a catalogue number are asked for, and none is fine', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nw-')),
    s = source(old);
  assert.equal(await run({ dir, get: s.get, now, log: () => {} }), true);
  assert.deepEqual(s.asked, ['MANIFEST.txt']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'new.json'), 'utf8')).rows, []);
});
test('a refusal, a strange list or files that make no sense leave the last copy alone', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nw-')),
    f = path.join(dir, 'new.json');
  fs.writeFileSync(f, text);
  for (const s of [
    source(old, 403),
    source(['<html>']),
    source([...old, file(799501835, 'STARLINK-40106')]),
    source([...old, ...Array.from({ length: 200 }, (_, i) => file(799501835 + i, `STARLINK-${40106 + i}`))]),
  ])
    assert.equal(await run({ dir, get: s.get, now, log: () => {} }), false);
  assert.equal(fs.readFileSync(f, 'utf8'), text);
});
test('a file is read line by line, with its day of the year', () => {
  const [p] = readPath(
    'created:2026-12-24 02:01:55 UTC\nUVW\n2026358015942.000 6476.0359402315 1011.5272128734 -1133.0150617561 -1.6743948737 6.5898175823 -3.7079955252\n4.9e-07 -4.0e-07 8.2e-07 6.2e-11 9.7e-11 1.2e-06 8.9e-10\n',
  );
  assert.equal(new Date(p[0]).toISOString(), '2026-12-24T01:59:42.000Z');
  assert.deepEqual(p.slice(1, 3), [6476.0359402315, 1011.5272128734]);
});
