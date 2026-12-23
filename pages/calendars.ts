/** Calendars to subscribe to once: one of asteroids, and one of space stations for each big city. Every build brings them up to date. */
import fs from 'node:fs';
import type { City } from '../src/data.ts';
import { flybyCalendar } from '../src/flybys.ts';
import { ahead, calendar, cityCalendars, sightings } from '../src/sightings.ts';
import type { Facts } from './facts.ts';

type Files = Generator<[file: string, text: string]>;
/** The folder they are in. No page can have this address. */
export const CALENDARS = 'passes';
function* asteroids(f: Facts, site: string): Files {
  yield ['asteroids.ics', flybyCalendar(f.asteroids(), site, f.now)];
}
function* cities(f: Facts, site: string): Files {
  const sky = ahead(f.satellites(), f.now),
    all = JSON.parse(fs.readFileSync('public/borders/cities.json', 'utf8')) as City[];
  if (!sky.courses.length) return;
  for (const [name, c] of cityCalendars(all)) yield [`${name}.ics`, calendar(sightings(sky, c[3], c[4]), c[0], site, f.now)];
}
/** Apart, so that one still comes out when the data for the other is missing. */
export const KINDS: [what: string, make: (f: Facts, site: string) => Files][] = [
  ['asteroid calendar', asteroids],
  ['city calendars', cities],
];
