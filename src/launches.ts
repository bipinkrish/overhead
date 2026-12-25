/** Rocket launches still to come: how to say when, and what to put in a calendar. */
import type { Entry } from './calendar.ts';
import type { Launch } from './data.ts';

/** A launch is worth a look for a while after it leaves. */
const LINGER = 30 * 60000;
export const coming = (rows: Launch[], now: number) => rows.filter((l) => l.t + LINGER > now).sort((a, b) => a.t - b.t);
/** No finer than it is known. */
export function whenOf(l: Launch): string {
  const d = new Date(l.t),
    day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
    hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return l.sure === 'minute'
    ? `${day}, ${hm}`
    : l.sure === 'hour'
      ? `${day}, about ${hm}`
      : l.sure === 'day'
        ? day
        : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}
export const launchEntry = (l: Launch, site: string): Entry => ({
  uid: `launch-${l.id}`,
  from: l.t,
  to: l.t + LINGER,
  what: `${l.rocket} launch`,
  more: l.name,
  place: l.place,
  about: `${l.by} launches ${l.name} from ${l.pad}, ${l.place}. Launches are often put off: look at the map for the latest time.\n${site}rocket-launches/`,
});
