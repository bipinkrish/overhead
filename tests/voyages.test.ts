import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore
import { WHO, rowsOf } from '../scripts/fetch-history.mjs';
// @ts-ignore
import { CRAFT } from '../scripts/fetch-deep.mjs';
import { MISSIONS } from '../src/missions.ts';
import { ofVoyage } from '../src/sources.ts';
import { COMPANIES, FATE, GOAL, VOYAGES } from '../src/voyages.ts';

const own = new Set([...MISSIONS.map((m) => m.id), ...CRAFT.map((c: string[]) => c[0])]);
test('every mission on the map is in the list, once, and every other has its own words', () => {
  assert.equal(new Set(VOYAGES.map((v) => v.id)).size, VOYAGES.length);
  assert.equal(new Set(VOYAGES.map((v) => v.id.replace(/[^a-z0-9]/g, ''))).size, VOYAGES.length, 'two share a link');
  const here = VOYAGES.filter((v) => !v.t).map((v) => v.id);
  assert.deepEqual([...here].sort(), [...own].sort());
  for (const v of VOYAGES) {
    assert.ok(v.n && v.by && GOAL[v.at] && FATE[v.how] && Date.parse(v.launch) < Date.now(), v.id);
    for (const b of v.by.split(', ')) assert.ok(COMPANIES.has(b) || Object.values(WHO).includes(b), `${v.n}: ${b}`);
    if (v.t) assert.match(v.id, /^flew:[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const [, url] of ofVoyage(v)) assert.equal(new URL(url).protocol, 'https:');
  }
});
test('the list starts with the first try for the Moon and says so when one failed', () => {
  assert.deepEqual([VOYAGES[0].n, VOYAGES[0].how], ['Pioneer 0', 'lost']);
  const of = (n: string) => VOYAGES.find((v) => v.n === n)!;
  assert.equal(of('Mariner 2').how, 'ok');
  assert.equal(of('Mars Climate Orbiter').how, 'lost');
  assert.equal(of('Mariner 4').at, 'mars');
});
test('the catalogue’s table becomes one row for each launch', () => {
  const head = '#Launch_Tag\tLaunch_Date\tType\tName\tPLName\tSatState\tLV_Type\tLaunch_Site\tLaunch_Code',
    rows = rowsOf(
      [
        head,
        '# Updated 2026 Dec 24',
        '2018-001\t2018 Jan  3 0100\tP\tBig\t-\tUS\tFalcon 9\tCC\tOS',
        '2018-001\t2018 Jan  3 0100\tP\tSmall\t-\tIN\tFalcon 9\tCC\tOS',
        '2018-001\t2018 Jan  3 0100\tP\tOther\t-\tIN\tFalcon 9\tCC\tOS',
        '1975-F02\t1975 Apr  5 1104\tPH\t[Soyuz-18]\t-\tSU\tSoyuz\tNIIP-5\tOF',
        '1969-U01\t1969 Jul 21 1754\tP\tEagle\t-\tUS\tApollo LM\tLUNA\tXS',
        '1967-F02\t1967 Jan  1\tP\t-\tZenit No. 1\tSU\tChang Zheng 2\tJQ\tOF20',
      ].join('\n'),
    );
  assert.deepEqual(rows, [
    ['1967-F02', '1967-01-01', 'Long March 2', 'Jiuquan, China', 0, 1, [['Soviet Union', 'Zenit No. 1', 0]]],
    ['1975-F02', '1975-04-05', 'Soyuz', 'Baikonur, Kazakhstan', 1, 0, [['Soviet Union', 'Soyuz 18a', 0]]],
    [
      '2018-001',
      '2018-01-03',
      'Falcon 9',
      'Cape Canaveral',
      0,
      2,
      [
        ['United States', 'Big', 0],
        ['India', 'Small', 1],
      ],
    ],
  ]);
});
