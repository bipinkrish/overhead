import test from 'node:test';
import assert from 'node:assert/strict';
import { sunElevation } from '../src/astro.ts';
import { SHOWERS, active, bestNight, peak, radiant, showers } from '../src/meteors.ts';

const of = (id: string) => SHOWERS.find((s) => s.id === id)!,
  now = Date.UTC(2026, 11, 25);

test('each peak falls when the International Meteor Organization says', () => {
  for (const [id, at, hours] of [
    ['quadrantids', Date.UTC(2027, 0, 4, 3, 25), 0.5],
    ['ursids', Date.UTC(2027, 11, 23, 4), 1],
    ['geminids', Date.UTC(2027, 11, 14, 20), 1],
    ['perseids', Date.UTC(2027, 7, 13, 9), 1.5],
  ] as const) {
    const p = peak(of(id), Date.UTC(2027, 0, 1));
    assert.ok(Math.abs(p - at) < hours * 36e5, `${id}: ${new Date(p).toISOString()}`);
  }
});
test('the next one comes first, and stays for two nights after its peak', () => {
  assert.equal(showers(now)[0].s.id, 'quadrantids');
  assert.equal(showers(Date.UTC(2027, 0, 5))[0].s.id, 'quadrantids');
  assert.equal(showers(Date.UTC(2027, 0, 8))[0].s.id, 'lyrids');
});
test('a shower that runs over New Year is on in both years', () => {
  assert.ok(active(of('quadrantids'), Date.UTC(2026, 11, 30)) && active(of('quadrantids'), Date.UTC(2027, 0, 3)));
  assert.ok(!active(of('quadrantids'), Date.UTC(2027, 1, 1)) && !active(of('perseids'), now));
});
test('the radiant turns with the stars', () => {
  // Polaris is near enough the pole that a point at +90 stands as high as the latitude
  const pole = { ...of('ursids'), dec: 89.99 };
  assert.ok(Math.abs(radiant(pole, 51.5, 0, now).el - 51.5) < 0.3);
});
test('the best night is dark, and the count is a sensible one', () => {
  const [q] = showers(now),
    london = bestNight(q, 51.5, -0.1)!;
  assert.ok(Math.abs(london.best - q.peak) < 6 * 36e5);
  assert.ok(sunElevation(51.5, -0.1, london.best) < -6);
  assert.ok(london.rate > 25 && london.rate < 80, `${london.rate}`);
  assert.equal(bestNight(q, -45, 170), null, 'its radiant never rises there');
  const g = showers(Date.UTC(2027, 11, 1))[0],
    moonlit = bestNight(g, 40, -4)!;
  assert.equal(g.s.id, 'geminids');
  assert.ok(moonlit.moon! > 0.9 && moonlit.rate < 60, 'a full Moon hides most of the Geminids of 2027');
});
