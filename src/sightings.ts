/**
 * Passes worth going outside for: a space station or Hubble, high up and in sunlight while the sky below is dark. The app works them out
 * for wherever you are, on your device. The build uses the same maths for the calendars that people can subscribe to (pages/calendars.ts).
 */
import { json2satrec, sgp4, type SatRec } from 'satellite.js';
import { D2R, OMEGA, compass, gmst, look, sunEcef, sunlit, up } from './astro.ts';
import type { Sat } from './catalog.ts';
import type { City } from './data.ts';

/** Bright enough to find without a chart. */
export const WATCH: { id: number; name: string; about: string }[] = [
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
  STEP = 60000;

export interface Sighting {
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
  /** Goes dark in the Earth's shadow before it reaches the horizon. */
  fades: boolean;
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
  id: number;
  name: string;
  at: (ms: number) => number[] | null;
  /** One for each minute, or null in the Earth's shadow. */
  lit: (number[] | null)[];
}
export interface Ahead {
  from: number;
  suns: number[][];
  courses: Course[];
}
export function ahead(sats: Sat[], from: number, days = DAYS): Ahead {
  const suns = Array.from({ length: days * 1440 + 1 }, (_, i) => sunEcef(from + i * STEP));
  return {
    from,
    suns,
    courses: WATCH.flatMap(({ id, name }) => {
      const s = sats.find((x) => x.id === id);
      if (!s) return [];
      const rec = json2satrec(s.omm as any),
        at = (ms: number) => stateAt(rec, s, ms);
      return {
        id,
        name,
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
  for (const { id, name, at, lit } of courses) {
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
      let best = look(lat, lon, at(t0)!);
      for (let t = t0; t <= t1; t += 5000) {
        const l = look(lat, lon, at(t)!);
        if (l.el > best.el) best = l;
      }
      if (best.el < HIGH) continue;
      const end = look(lat, lon, at(t1)!);
      out.push({
        id,
        name,
        from: t0,
        to: t1,
        high: Math.round(best.el),
        rise: compass(look(lat, lon, at(t0)!).az),
        best: compass(best.az),
        set: compass(end.az),
        fades: end.el > LOW + 1,
      });
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

// ---------- calendars ----------
/** The words for one pass, without a time of day: a calendar shows that itself, in the reader's own time zone. */
const tell = (s: Sighting) =>
  `It appears in the ${s.rise}, climbs to ${s.high}° in the ${s.best} and ${s.fades ? `fades into the Earth’s shadow in the ${s.set}` : `sinks in the ${s.set}`}.`;
/** Lines may be 75 bytes long at most, and go on after a line break and a space. */
function fold(line: string): string {
  let out = '',
    n = 0;
  for (const c of line) {
    const b = new TextEncoder().encode(c).length;
    if (n + b > 73) {
      out += '\r\n ';
      n = 1;
    }
    out += c;
    n += b;
  }
  return out;
}
/** A calendar file with a reminder ten minutes before each pass. `place` is empty when it has no name, `site` is the address of the map. */
export function calendar(list: Sighting[], place: string, site: string, made = Date.now()): string {
  const text = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n'),
    at = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, ''),
    host = new URL(site).host;
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Overhead//Passes to see//EN',
      `X-WR-CALNAME:${text(place ? `Space stations over ${place}` : 'Space stations to see')}`,
      'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
      'X-PUBLISHED-TTL:PT6H',
      ...list.flatMap((s) => [
        'BEGIN:VEVENT',
        // the same pass keeps its name when a newer orbit moves it by a few seconds
        `UID:${s.id}-${Math.round((s.from + s.to) / 72e5)}@${host}`,
        `DTSTAMP:${at(made)}`,
        `DTSTART:${at(s.from)}`,
        `DTEND:${at(s.to)}`,
        `SUMMARY:${text(`${s.name} passes over, ${s.high}° high`)}`,
        ...(place ? [`LOCATION:${text(place)}`] : []),
        `DESCRIPTION:${text(`${tell(s)}\n${WATCH.find((w) => w.id === s.id)!.about}\n${site}#n${s.id}-f`)}`,
        'TRANSP:TRANSPARENT',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${text(`${s.name} passes over in 10 minutes`)}`,
        'TRIGGER:-PT10M',
        'END:VALARM',
        'END:VEVENT',
      ]),
      'END:VCALENDAR',
    ]
      .map(fold)
      .join('\r\n') + '\r\n'
  );
}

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
