import assert from 'node:assert/strict';
import test from 'node:test';
import { declination } from '../src/magnet.ts';

test('magnetic north lies where NOAA says', () => {
  // year, km up, latitude, longitude, declination: from the test values that come with the World Magnetic Model 2025
  for (const [year, km, lat, lon, want] of [
    [2025, 28, 89, -121, -99.77],
    [2025, 18, 0, 21, 1.29],
    [2025.5, 44, 33, -118, 11.1],
    [2026, 82, -64, 87, -81.74],
    [2026.5, 12, -79, 115, -137.58],
    [2027, 44, -43, -111, 24.31],
    [2027.5, 60, 27, 65, 1.85],
    [2029, 95, -70, 42, -55.06],
    [2029.5, 77, -18, 138, 4.45],
  ]) {
    const d = declination(lat, lon, (year - 1970) * 31557600000, km);
    assert.ok(Math.abs(d - want) < 0.01, `${lat}, ${lon}: ${d}, not ${want}`);
  }
});
