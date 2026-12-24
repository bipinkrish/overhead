/**
 * Passes worth going outside for: a space station or Hubble, high up and in sunlight while the sky below is dark. The app works them out
 * for wherever you are, on your device. The build uses the same maths for the calendars that people can subscribe to (pages/calendars.ts).
 */
import { json2satrec, sgp4, type SatRec } from 'satellite.js';
import { D2R, OMEGA, compass, gmst, look, sunEcef, sunlit, up } from './astro.ts';
import { ics, type Entry } from './calendar.ts';
import type { Sat } from './catalog.ts';
import type { City } from './data.ts';

export interface Watched {
  id: number;
  name: string;
  /** What it looks like, for the calendar. */
  about: string;
  /** Its page on the site. Without one, links open the craft itself. */
  page?: string;
  /** How many days ahead its orbit can be trusted, when that is fewer than usual. */
  days?: number;
  /** For several in a line: how many, and the seconds that the first is ahead of this one and the last behind it. */
  line?: { of: number; reach: (ms: number) => [number, number] };
}
/** Bright enough to find without a chart. */
export const WATCH: Watched[] = [
  {
    id: 25544,
    name: 'Space Station',
    about: 'The International Space Station looks like a very bright star that moves steadily and does not blink.',
  },
  {
    id: 48274,
    name: 'Tiangong',
    about: 'China’s space station looks like a bright star that moves steadily and does not blink.',
  },
  {
    id: 20580,
    name: 'Hubble',
    about: 'The Hubble Space Telescope looks like a fairly bright star that moves steadily and does not blink.',
  },
];
/** Further ahead, small errors in the orbit add up, and a station may have moved to a new one. */
export const DAYS = 5;
const HIGH = 30, // a pass that stays lower is easily lost behind houses and trees
  LOW = 10,
  DARK = Math.sin(-6 * D2R),
  LOOSE = 40, // seconds apart: with fewer than six in the sky at once it no longer looks like a line
  STEP = 60000;

export interface Sighting {
  what: Watched;
  id: number;
  name: string;
  /** When it can first and last be seen, in ms. */
  from: number;
  to: number;
  /** Height above the horizon at its best, in degrees. */
  high: number;
  /** Where to look at the start, at its best and at the end. */
  rise: string;
  best: string;
  set: string;
  /** Already at its highest when it comes out of the Earth's shadow, so it only sinks. */
  sinks: boolean;
  /** Goes dark in the Earth's shadow before it reaches the horizon. */
  fades: boolean;
  /** Seconds between one and the next, for several in a line. */
  gap?: number;
}

/** Earth-fixed position in km, velocity in km/s, and the speed against the stars. */
export function stateAt(r: SatRec, s: Sat, ms: number): number[] | null {
  const pv = sgp4(r, (ms - s.epoch) / 60000) as any;
  if (!pv?.position) return null;
  const p = pv.position,
    v = pv.velocity,
    g = gmst(ms),
    c = Math.cos(g),
    k = Math.sin(g),
    x = c * p.x + k * p.y,
    y = -k * p.x + c * p.y;
  return [x, y, p.z, c * v.x + k * v.y + OMEGA * y, -k * v.x + c * v.y - OMEGA * x, v.z, Math.hypot(v.x, v.y, v.z)];
}

/** Where the craft worth watching will be, minute by minute. Worked out once for any number of places. */
export interface Course {
  what: Watched;
  at: (ms: number) => number[] | null;
  /** One for each minute, or null in the Earth's shadow. */
  lit: (number[] | null)[];
}
export interface Ahead {
  from: number;
  suns: number[][];
  courses: Course[];
}
export function ahead(sats: Sat[], from: number, days = DAYS, watch = WATCH): Ahead {
  const suns = Array.from({ length: days * 1440 + 1 }, (_, i) => sunEcef(from + i * STEP));
  return {
    from,
    suns,
    courses: watch.flatMap((what) => {
      const s = sats.find((x) => x.id === what.id);
      if (!s) return [];
      const rec = json2satrec(s.omm as any),
        at = (ms: number) => stateAt(rec, s, ms);
      return {
        what,
        at,
        lit: suns.map((sun, i) => {
          const p = at(from + i * STEP);
          return p && sunlit(p, sun) ? p : null;
        }),
      };
    }),
  };
}
/** Every pass worth going out for at a place, soonest first. */
export function sightings({ from, suns, courses }: Ahead, lat: number, lon: number): Sighting[] {
  const zenith = up(lat, lon),
    dark = (sun: number[]) => sun[0] * zenith[0] + sun[1] * zenith[1] + sun[2] * zenith[2] < DARK,
    out: Sighting[] = [];
  for (const { what, at, lit } of courses) {
    const height = (p: number[]) => look(lat, lon, p).el,
      seen = (ms: number) => {
        const p = at(ms),
          sun = sunEcef(ms);
        return !!p && dark(sun) && sunlit(p, sun) && height(p) >= LOW;
      },
      /** The moment between two times when it comes into view, or goes. */
      edge = (no: number, yes: number) => {
        while (Math.abs(yes - no) > 500) {
          const m = (no + yes) / 2;
          if (seen(m)) yes = m;
          else no = m;
        }
        return yes;
      };
    for (let i = 0, start = -1; i < lit.length; i++) {
      const p = lit[i],
        on = !!p && dark(suns[i]) && height(p) >= LOW;
      if (on && start < 0) start = i;
      if (start < 0 || (on && i < lit.length - 1)) continue;
      const last = on ? i : i - 1,
        t0 = start ? edge(from + (start - 1) * STEP, from + start * STEP) : from,
        t1 = on ? from + i * STEP : edge(from + i * STEP, from + last * STEP);
      start = -1;
      const first = look(lat, lon, at(t0)!);
      let best = first;
      for (let t = t0; t <= t1; t += 5000) {
        const l = look(lat, lon, at(t)!);
        if (l.el > best.el) best = l;
      }
      if (best.el < HIGH || t0 > from + (what.days ?? Infinity) * 864e5) continue;
      const end = look(lat, lon, at(t1)!);
      const [lead, tail] = what.line?.reach((t0 + t1) / 2) ?? [0, 0],
        gap = what.line && (lead + tail) / (what.line.of - 1);
      if (gap && gap > LOOSE) continue;
      out.push({
        what,
        id: what.id,
        name: what.name,
        from: t0 - lead * 1000,
        to: t1 + tail * 1000,
        high: Math.round(best.el),
        rise: compass(first.az),
        best: compass(best.az),
        set: compass(end.az),
        sinks: first.el > best.el - 1,
        fades: end.el > LOW + 1,
        gap,
      });
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

// ---------- calendars ----------
/** The words for one pass, without a time of day: a calendar shows that itself, in the reader's own time zone. */
const tell = (s: Sighting) =>
  `${s.what.line ? `${s.what.line.of} lights, about ${Math.round(s.gap!)} seconds apart. ` : ''}${s.what.line ? 'The line' : 'It'} appears in the ${s.rise}, ${s.sinks ? `already ${s.high}° up,` : `climbs to ${s.high}° in the ${s.best}`} and ${s.fades ? `fades into the Earth’s shadow in the ${s.set}` : `sinks in the ${s.set}`}.`;
/** The passes as calendar entries. `place` is empty when it has no name, `site` is the address of the map. */
export const passEntries = (list: Sighting[], place: string, site: string): Entry[] =>
  list.map((s) => ({
    // the same pass keeps its name when a newer orbit moves it by a few seconds
    uid: `${s.what.page?.replace('/', '') ?? s.id}-${Math.round((s.from + s.to) / 72e5)}`,
    from: s.from,
    to: s.to,
    what: `${s.name} passes over`,
    more: `${s.high}° high`,
    place,
    about: `${tell(s)}\n${s.what.about}\n${site}${s.what.page ?? `#n${s.id}-f`}`,
  }));
export const calendar = (list: Sighting[], place: string, site: string, made = Date.now()): string =>
  ics(place ? `Space stations over ${place}` : 'Space stations to see', passEntries(list, place, site), site, made);

/** Cities of over a million people have a calendar that anyone can subscribe to, by file name. */
export function cityCalendars(cities: City[]): Map<string, City> {
  const out = new Map<string, City>(),
    plain = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
  for (const c of [...cities].filter((x) => x[5] >= 1e6).sort((a, b) => b[5] - a[5])) {
    const name = [plain(c[0]), plain(`${c[0]} ${c[2]}`), plain(`${c[0]} ${c[1]} ${c[2]}`)].find((n) => n && !out.has(n));
    if (name) out.set(name, c);
  }
  return out;
}
