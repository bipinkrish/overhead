/** Meteor showers: when each peaks, where its meteors seem to come from, and which night is best from one place. */
import { Body, Illumination, SearchSunLongitude, SunPosition } from 'astronomy-engine';
import { compass, sunElevation } from './astro.ts';
import type { Entry } from './calendar.ts';
import { night, where, whereStar } from './tonight.ts';

export interface Shower {
  id: string;
  name: string;
  /** The Sun's longitude at its peak, J2000, in degrees. The same each year, while the date moves by a day. */
  sun: number;
  /** First and last day, as month and day. */
  days: [string, string];
  /** Where the meteors seem to come from, J2000, in degrees. */
  ra: number;
  dec: number;
  /** Meteors an hour at the peak, with that point overhead in a perfect sky. */
  most: number;
  /** How many more there are for each magnitude fainter. */
  grow: number;
  /** How fast it fades on either side of the peak, in powers of ten for each degree of the Sun. */
  fade: number;
  /** km/s. */
  speed: number;
  from: string;
}
/** Peaks, radiants, rates and speeds: International Meteor Organization, 2027 calendar. `fade`: Jenniskens 1994. */
export const SHOWERS: Shower[] = [
  {
    id: 'quadrantids',
    name: 'Quadrantids',
    sun: 283.15,
    days: ['12-28', '01-12'],
    ra: 230,
    dec: 49,
    most: 80,
    grow: 2.1,
    fade: 2.5,
    speed: 41,
    from: 'asteroid 2003 EH1',
  },
  {
    id: 'lyrids',
    name: 'Lyrids',
    sun: 32.32,
    days: ['04-14', '04-30'],
    ra: 271,
    dec: 34,
    most: 18,
    grow: 2.1,
    fade: 0.22,
    speed: 49,
    from: 'comet Thatcher',
  },
  {
    id: 'eta-aquariids',
    name: 'Eta Aquariids',
    sun: 45.5,
    days: ['04-19', '05-28'],
    ra: 338,
    dec: -1,
    most: 50,
    grow: 2.4,
    fade: 0.08,
    speed: 66,
    from: 'Halley’s Comet',
  },
  {
    id: 'delta-aquariids',
    name: 'Delta Aquariids',
    sun: 128,
    days: ['07-12', '08-23'],
    ra: 340,
    dec: -16,
    most: 25,
    grow: 2.5,
    fade: 0.09,
    speed: 41,
    from: 'probably comet Machholz',
  },
  {
    id: 'perseids',
    name: 'Perseids',
    sun: 140,
    days: ['07-17', '08-24'],
    ra: 48,
    dec: 58,
    most: 110,
    grow: 2.2,
    fade: 0.2,
    speed: 59,
    from: 'comet Swift–Tuttle',
  },
  {
    id: 'orionids',
    name: 'Orionids',
    sun: 208,
    days: ['10-02', '11-07'],
    ra: 95,
    dec: 16,
    most: 20,
    grow: 2.5,
    fade: 0.12,
    speed: 66,
    from: 'Halley’s Comet',
  },
  {
    id: 'leonids',
    name: 'Leonids',
    sun: 235.27,
    days: ['11-06', '11-30'],
    ra: 152,
    dec: 22,
    most: 15,
    grow: 2.5,
    fade: 0.39,
    speed: 71,
    from: 'comet Tempel–Tuttle',
  },
  {
    id: 'geminids',
    name: 'Geminids',
    sun: 262.2,
    days: ['12-04', '12-20'],
    ra: 112,
    dec: 33,
    most: 150,
    grow: 2.6,
    fade: 0.6,
    speed: 35,
    from: 'asteroid Phaethon',
  },
  {
    id: 'ursids',
    name: 'Ursids',
    sun: 270.7,
    days: ['12-17', '12-26'],
    ra: 217,
    dec: 76,
    most: 10,
    grow: 2.8,
    fade: 0.61,
    speed: 33,
    from: 'comet Tuttle',
  },
];
const DAY = 864e5,
  STEP = 15 * 60000,
  /** Degrees the Sun moves in a day. */
  PACE = 0.98565;

/** The peak nearest after a moment. */
export function peak(s: Shower, after: number): number {
  // longitudes are counted from an equinox that creeps along by a degree every 72 years
  const now = s.sun + (after - Date.UTC(2000, 0, 1)) / DAY / 365.25 / 71.6;
  const to = ((now % 360) + 360) % 360,
    ahead = (to - SunPosition(new Date(after)).elon + 360) % 360;
  // searched for around its own date, because over a whole year the search can settle on the next one
  return SearchSunLongitude(to, new Date(after + (ahead / PACE - 4) * DAY), 8)!.date.getTime();
}
export interface Coming {
  s: Shower;
  peak: number;
}
/** All of them, the soonest first. One stays on the list for two nights after its peak. */
export const showers = (now: number): Coming[] =>
  SHOWERS.map((s) => ({ s, peak: peak(s, now - 2 * DAY) })).sort((a, b) => a.peak - b.peak);
/** Whether some of its meteors fall on this day. */
export function active(s: Shower, ms: number): boolean {
  const d = new Date(ms).toISOString().slice(5, 10),
    [a, b] = s.days;
  return a <= b ? d >= a && d <= b : d >= a || d <= b;
}

/** Height and direction of the point its meteors seem to come from. */
export function radiant(s: Shower, lat: number, lon: number, ms: number): { el: number; az: number } {
  return whereStar(s.ra, s.dec, lat, lon, ms);
}
/** How many magnitudes of faint meteors moonlight and twilight take away. */
function glare(lat: number, lon: number, ms: number): number {
  const el = where(Body.Moon, lat, lon, ms).el,
    dusk = Math.max(0, sunElevation(lat, lon, ms) + 18) / 3; // the sky is as dark as it gets once the Sun is 18° down
  return dusk + (el <= 0 ? 0 : 2.4 * Illumination(Body.Moon, new Date(ms)).phase_fraction ** 1.5 * Math.min(1, 0.4 + el / 50));
}
/** Meteors an hour for someone in the dark countryside, at best. */
export function rate(c: Coming, lat: number, lon: number, ms: number, el = radiant(c.s, lat, lon, ms).el): number {
  if (el <= 0) return 0;
  const off = (Math.abs(ms - c.peak) / DAY) * PACE;
  return c.s.most * 10 ** (-c.s.fade * off) * Math.sin((el * Math.PI) / 180) * c.s.grow ** -glare(lat, lon, ms);
}
export interface Best {
  /** The part of the night with at least half as many as its best hour. */
  from: number;
  to: number;
  best: number;
  rate: number;
  el: number;
  az: number;
  side: string;
  /** How much of the Moon is lit, if it is up at the best time. */
  moon: number | null;
}
/** The best of the nights round its peak, or null when hardly any can be seen from there. */
export function bestNight(c: Coming, lat: number, lon: number, now = 0): Best | null {
  let top: Best | null = null;
  for (const k of [-1, 0, 1]) {
    // from noon to noon there, so that a night is never cut in two
    const noon = Math.floor((c.peak + (lon / 360) * DAY) / DAY - 0.5) * DAY + DAY / 2 - (lon / 360) * DAY + k * DAY,
      n = night(lat, lon, noon);
    if (!n || n[1] < now) continue;
    const at: { t: number; r: number }[] = [];
    for (let t = Math.max(n[0], now); t <= n[1]; t += STEP) at.push({ t, r: rate(c, lat, lon, t) });
    if (!at.length) continue;
    const b = at.reduce((x, y) => (y.r > x.r ? y : x));
    if (b.r < 1.5 || (top && b.r <= top.rate)) continue;
    const good = at.filter((x) => x.r >= b.r / 2),
      p = radiant(c.s, lat, lon, b.t);
    top = {
      from: good[0].t,
      to: good[good.length - 1].t,
      best: b.t,
      rate: b.r,
      ...p,
      side: compass(p.az),
      moon: where(Body.Moon, lat, lon, b.t).el > 0 ? Illumination(Body.Moon, new Date(b.t)).phase_fraction : null,
    };
  }
  return top;
}
/** A count nobody could mistake for a promise. */
export const about = (n: number) => (n < 10 ? `about ${Math.max(2, Math.round(n))}` : `about ${Math.round(n / 5) * 5}`);
export const showerEntry = (c: Coming, b: Best, site: string): Entry => ({
  uid: `meteors-${c.s.id}-${new Date(c.peak).getUTCFullYear()}`,
  from: b.from,
  to: Math.max(b.to, b.from + 36e5),
  what: `${c.s.name} meteor shower`,
  more: `${about(b.rate)} an hour`,
  about: `Best on this night. Find a dark place, lie back and look up. They can appear anywhere, and seem to come from the ${b.side}. Give your eyes 20 minutes to get used to the dark.\n${site}meteor-showers/`,
});
