import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { json2satrec, sgp4, gstime } from 'satellite.js';
import { gmst, hermite, OMEGA, geodetic, ecef, look, sunEcef, sunElevation, R2D } from '../src/astro.ts';
import { parseCsv, buildSats, classify } from '../src/catalog.ts';

const dir = new URL('./sample/', import.meta.url),
  rd = (f: string) => fs.readFileSync(new URL(f, dir), 'utf8');
const gp = parseCsv(rd('active.csv')),
  sats = buildSats(gp, new Map(parseCsv(rd('satcat.csv')).map((r) => [+r.NORAD_CAT_ID, r])), JSON.parse(rd('groups.json')));
const state = (s: (typeof sats)[0], ms: number) => {
  const { position: p, velocity: v } = sgp4(json2satrec(s.omm as any), (ms - s.epoch) / 60000) as any,
    g = gmst(ms),
    c = Math.cos(g),
    k = Math.sin(g),
    x = c * p.x + k * p.y,
    y = -k * p.x + c * p.y;
  return [x, y, p.z, c * v.x + k * v.y + OMEGA * y, -k * v.x + c * v.y - OMEGA * x, v.z];
};

test('six-digit catalogue numbers survive', () => assert.ok(sats.some((s) => s.id > 99999)));
test('sidereal time matches satellite.js', () => {
  for (const t of [Date.UTC(2026, 11, 22, 18), Date.UTC(2027, 5, 1, 3, 4, 5)])
    assert.ok(Math.abs(gmst(t) - gstime(new Date(t))) < 1e-9);
});
test('geodetic conversion is reversible', () => {
  const g = [0, 0, 0];
  for (const [la, lo, h] of [
    [8.5, 77, 420],
    [-89.9, 10, 700],
    [51.6, -179.9, 35786],
    [0, 180, 0],
  ]) {
    const p = ecef(la, lo, h);
    geodetic(p[0], p[1], p[2], g);
    assert.ok(Math.abs(g[0] * R2D - la) < 1e-6 && Math.abs(g[2] - h) < 1e-3, `${la} ${g}`);
  }
});
test('smooth motion stays on the SGP4 path', () => {
  const t0 = Date.UTC(2026, 11, 22, 18);
  let leo = 0,
    any = 0;
  const out = [0, 0, 0];
  for (let i = 0; i < sats.length; i += 37) {
    const a = state(sats[i], t0),
      b = state(sats[i], t0 + 120000),
      m = state(sats[i], t0 + 60000);
    hermite(a, 0, b, 0, 0.5, 120, out);
    const e = Math.hypot(out[0] - m[0], out[1] - m[1], out[2] - m[2]);
    any = Math.max(any, e);
    if (sats[i].orbit === 'LEO') leo = Math.max(leo, e);
  }
  console.log(`  largest gap: ${(leo * 1000).toFixed(1)} m in low orbit, ${(any * 1000).toFixed(1)} m overall`);
  assert.ok(leo < 0.03 && any < 0.2);
});
test('orbit classes', () => {
  assert.equal(classify(92, 0.001), 'LEO');
  assert.equal(classify(718, 0.01), 'MEO');
  assert.equal(classify(1436, 0.0002), 'GEO');
  assert.equal(classify(718, 0.7), 'HEO');
});
test('Sun: overhead at the Tropic of Capricorn at the December solstice, down at midnight in India', () => {
  const t = Date.UTC(2026, 11, 21, 20, 50),
    s = sunEcef(t);
  assert.ok(Math.abs(Math.asin(s[2]) * R2D + 23.44) < 0.02);
  assert.ok(sunElevation(28.6, 77.2, Date.UTC(2026, 11, 22, 18, 30)) < -60);
  assert.ok(sunElevation(28.6, 77.2, Date.UTC(2026, 11, 22, 6, 50)) > 35);
});
test('look angles: a satellite straight up is at 90 degrees', () => {
  const l = look(12, 77, ecef(12, 77, 500));
  assert.ok(l.el > 89.9 && Math.abs(l.range - 500) < 0.01);
  const e = look(0, 0, ecef(0, 10, 2000));
  assert.ok(Math.abs(e.az - 90) < 0.01);
});
