/** Calendar entries for asteroids going past the Earth. The panel saves one, and the build makes a calendar of all of them to subscribe to. */
import { ics, type Entry } from './calendar.ts';
import type { Pass } from './data.ts';
import { num } from './dom.ts';
import { AU, DAY, J2000 } from './ephem.ts';
import { across, loose, moonWise, near, title, width } from './paths.ts';

const LASTS = 15 * 60000;
/** The brightest it can look at its nearest, lit full on. Beyond 10 even binoculars don't show it. */
const faint = (p: Pass) => p.H !== null && p.H + 5 * Math.log10(p.km / AU) > 10;

export const flybyEntry = (p: Pass, site: string): Entry => {
  const from = J2000 + p.t * DAY,
    s = across(p),
    plain = p.id.replace(/[^a-z0-9]/gi, '');
  return {
    uid: `asteroid-${plain.toLowerCase()}-${new Date(from).getUTCFullYear()}`,
    from,
    to: from + LASTS,
    what: `Asteroid ${title(p).name} passes the Earth`,
    more: `${near(p.km)} away`,
    about: [
      `It is nearest when this starts: ${moonWise(p.km)}, going past at ${num(p.v, 1)} km/s.${s ? ` It is ${width(s)} across${s.sure ? '' : ', judged from how bright it is'}.` : ''}`,
      loose(p) ? `Its path isn’t well known yet. It could come as near as ${near(p.lo!)}, and the time may change.` : '',
      `${faint(p) ? 'It is too faint to see without a telescope, but you can watch it' : 'Watch it'} on the map:`,
      `${site}#spaceXnear${plain}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
};
export const flybyCalendar = (list: Pass[], site: string, made = Date.now()): string =>
  ics(
    'Asteroids passing close to the Earth',
    list.map((p) => flybyEntry(p, site)),
    site,
    made,
  );
