/** Numbers for the pages' text, worked out from the same files and the same maths as the map, so the two agree. */
import fs from 'node:fs';
import path from 'node:path';
import { buildSats, parseCsv, withNewest, type Sat } from '../src/catalog.ts';
import type { Craft, Launch, Pass } from '../src/data.ts';
import { AU, DAY, J2000, bodyAu, craftAu, days } from '../src/ephem.ts';
import { coming } from '../src/launches.ts';
import { title } from '../src/paths.ts';

/** The file isn't in live/ yet. The page is built without these numbers. */
export class NoData extends Error {}
/** What a page's numbers come from, so the sitemap can say when they last changed. */
export type Source = 'orbits' | 'craft' | 'passes' | 'launches';
const LIGHT = 299792.458,
  FILE: Record<Source, string> = {
    orbits: 'data/meta.json',
    craft: 'deep/craft.json',
    passes: 'deep/close.json',
    launches: 'data/launches.json',
  };

export function readFacts(now = Date.now(), dir = 'live') {
  const cache = new Map<string, unknown>(),
    read = (f: string) => {
      const p = path.join(dir, f);
      if (!fs.existsSync(p)) throw new NoData(`${p} is missing`);
      return fs.readFileSync(p, 'utf8');
    },
    once = <T>(k: string, make: () => T): T => {
      if (!cache.has(k)) cache.set(k, make());
      return cache.get(k) as T;
    },
    json = <T>(f: string) => once(f, () => JSON.parse(read(f)) as T),
    sats = () =>
      once<Sat[]>('sats', () =>
        buildSats(
          withNewest(
            parseCsv(read('data/active.csv')),
            fs.existsSync(path.join(dir, 'data/new.json')) ? read('data/new.json') : '',
            now,
          ),
          new Map(parseCsv(read('data/satcat.csv')).map((r) => [+r.NORAD_CAT_ID, r])),
          json(`data/groups.json`),
        ),
      );
  return {
    now,
    /** The day the numbers were worked out, such as 23 December 2026. */
    day: new Date(now).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
    updated(s: Source): string {
      const m = json<Record<string, any>>(FILE[s]),
        t =
          s === 'orbits'
            ? m.orbits
            : s === 'passes' || s === 'launches'
              ? m.generated
              : m.craft
                  .map((c: Craft) => c.generated)
                  .sort()
                  .pop();
      return new Date(t).toISOString();
    },
    /** Distances in km, speed against the Sun in km/s, and how long light takes from here in seconds. */
    craft(id: string) {
      const c = json<{ craft: Craft[] }>('deep/craft.json').craft.find((x) => x.id === id);
      if (!c) throw new NoData(`${id} is not in ${FILE.craft}`);
      const at = (ms: number) => craftAu(c, days(ms)),
        p = at(now),
        a = at(now - 18e5),
        b = at(now + 18e5),
        e = bodyAu('Earth', now),
        earth = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]) * AU;
      return {
        earth,
        sun: Math.hypot(...p) * AU,
        speed: (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * AU) / 3600,
        light: earth / LIGHT,
      };
    },
    /** Every asteroid on NASA/JPL's list, from three days ago to the great passes years ahead. */
    asteroids: () => json<{ rows: Pass[] }>('deep/close.json').rows,
    /** Asteroids at their nearest within so many days from now, soonest first. */
    passes(within: number) {
      return this.asteroids()
        .map((r) => ({ ...r, name: title(r).name, when: J2000 + r.t * DAY }))
        .filter((r) => r.when >= now && r.when < now + within * DAY)
        .sort((a, b) => a.when - b.when);
    },
    /** Rocket launches still to come, soonest first. */
    launches: () => coming(json<{ rows: Launch[] }>('data/launches.json').rows, now),
    /** Active satellites, as the map counts them. */
    satellites: (constel?: string) => sats().filter((s) => !constel || s.constel === constel),
    satellite(id: number) {
      const s = sats().find((x) => x.id === id);
      if (!s) throw new NoData(`satellite ${id} is not in the catalogue`);
      return s;
    },
  };
}
export type Facts = ReturnType<typeof readFacts>;
