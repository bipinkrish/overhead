/** A calendar of passes for each big city. People subscribe to it once, and every build brings it up to date. */
import fs from 'node:fs';
import type { City } from '../src/data.ts';
import { ahead, calendar, cityCalendars, sightings } from '../src/sightings.ts';
import type { Facts } from './facts.ts';

/** The folder they are in. No page can have this address. */
export const CALENDARS = 'passes';
export function* calendars(f: Facts, site: string): Generator<[file: string, text: string]> {
  const sky = ahead(f.satellites(), f.now),
    cities = JSON.parse(fs.readFileSync('public/borders/cities.json', 'utf8')) as City[];
  if (!sky.courses.length) return;
  for (const [name, c] of cityCalendars(cities)) yield [`${name}.ics`, calendar(sightings(sky, c[3], c[4]), c[0], site, f.now)];
}
