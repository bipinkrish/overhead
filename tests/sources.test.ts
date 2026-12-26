import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BODIES } from '../src/bodies.ts';
import { LANDERS } from '../src/landers.ts';
import { MISSIONS } from '../src/missions.ts';
import { ROUTES } from '../src/routes.ts';
import { PAGES, PATH_FROM, S, missionRecord, ofGalaxy, ofMission, ofSatellite, ofSite, ofStar, ofWorld, sourceLine } from '../src/sources.ts';

const good = (l: readonly (readonly [string, string])[], what: string) => {
  assert.ok(l.length > 0, `${what} has no source`);
  for (const [name, url] of l) assert.ok(name && new URL(url).protocol === 'https:', `${what}: ${url}`);
};
test('every page that the panel draws under a fixed name has sources', () => {
  const src = ['panel', 'happenings', 'history'].map((f) => fs.readFileSync(`src/${f}.ts`, 'utf8')).join('\n'),
    keys = [...src.matchAll(/^ {4,6}'([a-z0-9]+)',?\n {2,4}\)/gm)].map((m) => m[1]).filter((k) => k !== 'error' && !/load(ing)?$/.test(k));
  assert.ok(keys.length > 18, String(keys));
  for (const k of keys) good(PAGES[k] ?? [], k);
});
test('every world and mission has sources, and every path names who measured it', () => {
  for (const b of BODIES) good(ofWorld(b), b.id);
  for (const m of MISSIONS) good(ofMission(m, LANDERS.get(m.id)?.craft), m.id);
  assert.deepEqual(Object.keys(PATH_FROM).sort(), [...ROUTES].sort());
});
test('a mission leads to its own record', () => {
  assert.match(missionRecord({ id: 'apollo-11', n: 'Apollo 11' })[1], /id=1969-059C$/);
  assert.match(missionRecord({ id: 'luna-9', n: 'Luna 9' })[1], /wiki\/Luna_9$/);
});
test('satellites, stars, galaxies and nebulae lead to their own records where there is one', () => {
  assert.match(ofSatellite({ id: 25544 }, true)[0][1], /CATNR=25544$/);
  assert.equal(ofSatellite({ id: 799000001 }, false)[0], S.spacex);
  assert.match(ofStar('55 Cnc')[1][1], /overview\/55%20Cnc$/);
  assert.equal(ofStar().length, 1);
  assert.deepEqual(ofGalaxy({ dw: 1, how: 'm' }, false), [S.lvdb]);
  const rows = JSON.parse(fs.readFileSync('public/wonders/wonders.json', 'utf8')).rows;
  for (const r of rows) good(ofSite(r), r.id);
});
test('the line names each source once, and opens links apart from the map', () => {
  const t = sourceLine([S.hyg, S.hyg, S.exo]);
  assert.equal(t.match(/<a /g)!.length, 2);
  assert.ok(t.startsWith('Sources: ') && t.includes('rel="noopener"'));
  assert.equal(sourceLine([]), '');
});
