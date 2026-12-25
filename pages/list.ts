/**
 * Every page of its own that the site has. To add one, add an entry; to remove one, delete its entry. The rest follows by itself:
 * the page, its links on the opening view and on every other page, its share tags and its line in the sitemap.
 *
 * 1. `view`: open the view on the site and copy what comes after # in the address.
 * 2. `npm run cards -- <at>` makes its share picture, public/cards/<at>.jpg. Without one it uses the site's own.
 * 3. `npm test` checks the entry.
 */
import { esc, num, km, light } from '../src/dom.ts';
import { BODIES } from '../src/bodies.ts';
import { AU, bodyAu } from '../src/ephem.ts';
import { MISSIONS, type Host, type MissionKind } from '../src/missions.ts';
import { across } from '../src/paths.ts';
import { BRIGHT, brightness, magnitude, season } from '../src/tonight.ts';
import { trains } from '../src/trains.ts';
import { eclipses, title } from '../src/eclipses.ts';
import { showers } from '../src/meteors.ts';
import { SKIES } from '../src/dark.ts';
import type { Facts, Source } from './facts.ts';

export interface Page {
  /** Its address: voyager-1 is served at /voyager-1/. Changing it breaks links that people have shared. */
  at: string;
  /** What links to it say. */
  name: string;
  /** For the browser tab, search results and the share picture. */
  title: string;
  description: string;
  view: string;
  /** HTML that says what the live panel will say, until that takes its place. */
  first: (f: Facts) => string;
  /** Questions and answers in plain text. They stay under the live panel. */
  more: [question: string, answer: string][];
  /** The data its numbers come from, if any. */
  from?: Source;
  /** For the share picture, a script that goes from the page's view to a better one. */
  card?: string;
}

const MOON = 384400,
  table = (head: string[], rows: string[][]) =>
    `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`,
  day = (t: number, month: 'long' | 'short' = 'long') =>
    new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month, timeZone: 'UTC' });

const craft = (f: Facts, id: string, name: string) => {
  const c = f.craft(id);
  return `<p>On ${f.day}, ${name} is ${km(c.earth)} from the Earth. Its signal, moving as fast as light, takes ${light(c.light)} to get here.</p>`;
};
const voyager = (f: Facts, id: string, name: string) => {
  const v = f.craft(id).speed;
  return `${craft(f, id, name)}<p>It moves at ${num(v, 1)} km/s relative to the Sun, about ${num(Math.round((v * 3.6) / 0.1) * 100)} km/h.</p>`;
};
/** Landings and crashes on one world, newest first. */
const sites = (at: Host, name: string) => {
  const of = (...k: MissionKind[]) =>
      MISSIONS.filter((m) => m.at === at && m.site && k.includes(m.k)).sort((a, b) => b.when.localeCompare(a.when)),
    down = of('crew', 'land'),
    hit = of('crash');
  return `<p>The map marks ${down.length} landings on ${name} and ${hit.length} crashes. Tap a mark to see what happened there.</p>${table(
    ['Landed', 'By', 'Year'],
    down.map((m) => [m.n, m.by, m.when.slice(0, 4)]),
  )}`;
};

export const PAGES: Page[] = [
  {
    at: 'above-me',
    name: 'What’s above me',
    title: 'What’s above me right now?',
    description:
      'See every satellite above you right now on a live 3D map, and when the Space Station, Tiangong and Hubble will next cross your sky.',
    view: 'm',
    from: 'orbits',
    first: (f) =>
      `<p>On ${f.day}, the map follows ${num(f.satellites().length)} active satellites. Share your location or search for your city to see which ones are above you.</p>`,
    more: [
      [
        'What can I see without a telescope?',
        'The International Space Station is the easiest, then China’s Tiangong station and the Hubble telescope. Each looks like a star that moves steadily and does not blink. The map lists the good passes over you in the next 5 days, to add to your calendar with a reminder.',
      ],
      [
        'When should I look?',
        'In the two hours after dusk or before dawn. Your sky is dark then, but the satellites are high enough to be in sunlight.',
      ],
      ['Where does my location go?', 'It stays on your device. Links you share from the map leave it out.'],
    ],
  },
  {
    at: 'iss',
    name: 'International Space Station',
    title: 'Where is the ISS now?',
    description:
      'Follow the International Space Station live on a 3D globe: what it is over, how high and how fast it is, and when it next passes above you.',
    view: 'n25544-f',
    from: 'orbits',
    first: (f) => {
      const s = f.satellite(25544),
        up = (s.perigee + s.apogee) / 2;
      return `<p>The International Space Station goes round the Earth every ${num(s.period)} minutes, about ${num(Math.round(up / 10) * 10)} km up, at ${num((2 * Math.PI * (6378 + up)) / (s.period * 60), 1)} km/s. That is ${num(1440 / s.period, 1)} laps a day.</p>`;
    },
    more: [
      [
        'When can I see it?',
        'Press “Next pass over me” and give your location, which stays on your device. “Passes you can see” then lists the good ones in the next 5 days, to add to your calendar with a reminder. The station looks like a bright star that crosses the sky without blinking, in the hours after dusk or before dawn.',
      ],
      [
        'Why does its path move west?',
        'The Earth turns underneath it. By the time the station has gone round once, the ground has turned about 23 degrees to the east.',
      ],
      ['Is anyone on board?', 'Yes. People have lived there without a break since 2 November 2000.'],
    ],
  },
  {
    at: 'planets-tonight',
    name: 'Planets you can see tonight',
    title: 'Planets you can see tonight',
    description:
      'Which planets are up tonight where you are, when to go out and where to look. Tap one to see where it stands among the stars.',
    view: 'mp',
    card: `window.app.toDeep('saturn')`,
    first: (f) =>
      `<p>Share your location or search for your city to see which planets are up tonight, when, and in which direction. This is where they are on ${f.day}, wherever you live.</p>${table(
        ['Planet', 'Up in a dark sky', 'How bright'],
        BRIGHT.map((b) => [b, season(b, f.now), brightness(magnitude(b, f.now))]),
      )}`,
    more: [
      [
        'Which planets can I see without a telescope?',
        'Five of them: Mercury, Venus, Mars, Jupiter and Saturn. Uranus and Neptune need binoculars or a telescope, so they are left out here.',
      ],
      [
        'How do I tell a planet from a star?',
        'Stars twinkle and planets mostly shine with a steady light. Venus and Jupiter are also brighter than any star in the night sky.',
      ],
      [
        'Why is a planet sometimes missing?',
        'Every planet spends part of the year close to the Sun in our sky, and is then up only in daylight or twilight. Mercury never moves far from the Sun, so it shows for a few weeks at a time, low after sunset or before sunrise.',
      ],
    ],
  },
  {
    at: 'meteor-showers',
    name: 'Meteor showers',
    title: 'Next meteor shower: when and where to look',
    description:
      'When the next meteor shower peaks, how many you could count from where you are, how bright the Moon will be, and which way to look.',
    view: 'mm',
    card: `window.app.toMilkyWay()`,
    first: (f) =>
      `<p>Share your location or search for your city to see the best hours where you are. These are the peaks after ${f.day}.</p>${table(
        ['Shower', 'Peak', 'An hour, at most'],
        showers(f.now).map((c) => [c.s.name, day(c.peak, 'short'), String(c.s.most)]),
      )}`,
    more: [
      [
        'How do I watch a meteor shower?',
        'Go somewhere dark, lie back and look at as much sky as you can. Give your eyes 20 minutes to get used to the dark, and leave your phone alone. You need no telescope.',
      ],
      [
        'Why will I see fewer than the number says?',
        'That number is for a perfect sky with the shower straight overhead. The Moon, street lights and a low radiant all take some away. The map allows for the Moon and the height, not for street lights.',
      ],
      [
        'What are they?',
        'Grains of dust that a comet or asteroid left along its path. The Earth runs through the same trail at the same time each year, and the grains burn up about 100 km above the ground.',
      ],
    ],
  },
  {
    at: 'eclipses',
    name: 'Eclipses',
    title: 'Next eclipses: what you will see from home',
    description:
      'The next solar and lunar eclipses, how much of each you will see from your own place and when, with the Moon’s shadow crossing a 3D Earth.',
    view: 'me',
    card: `(window.app.aboveMe('eclipses'), window.app.app.cosmos.toGround(34, 8, 3.4, 600), (window.app.state.time = Date.UTC(2027, 7, 2, 9, 5)), (window.app.state.live = window.app.state.playing = false))`,
    first: (f) =>
      `<p>Share your location or search for your city to see how each one looks from there. These are the eclipses after ${f.day}.</p>${table(
        ['Eclipse', 'Date'],
        eclipses(f.now, 8).map((e) => [
          title(e),
          new Date(e.peak).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
        ]),
      )}`,
    more: [
      [
        'Where is the total solar eclipse of 2 August 2027?',
        'The dark path starts in the Atlantic and crosses southern Spain, Morocco, Algeria, Tunisia, Libya, Egypt, Saudi Arabia, Yemen and Somalia. Near Luxor in Egypt it stays dark for over six minutes.',
      ],
      [
        'Is it safe to look?',
        'Never look at the Sun without proper eclipse glasses, even when most of it is covered. Sunglasses are not enough. Only while the Sun is completely covered can you look without them. A lunar eclipse is always safe.',
      ],
      [
        'What is an annular eclipse?',
        'The Moon is a little further away than usual, so it looks too small to cover the whole Sun and leaves a bright ring. You need eclipse glasses the whole time.',
      ],
    ],
  },
  {
    at: 'dark-sky',
    name: 'Find a dark sky',
    title: 'Find a dark sky near you for stargazing',
    description:
      'See how dark your night sky is and where the nearest place lies that shows the Milky Way, on a 3D map of the glow from towns and cities.',
    view: 'md',
    card: `(window.app.aboveMe('dark'), window.app.app.cosmos.toGround(46, 9, 2.1, 600))`,
    first: () =>
      `<p>Share your location or search for your city to see how dark your sky is, and the nearest places that are darker.</p>${table(
        ['Sky', 'What you can see'],
        SKIES.map((s) => [s.name, s.see]),
      )}`,
    more: [
      [
        'Why can’t I see the Milky Way from town?',
        'Street lamps light up the air itself. That glow is brighter than the faint stars, so they disappear. A large city can spoil the sky more than 100 km away.',
      ],
      [
        'How is the map made?',
        'From NASA’s picture of city lights. Each point adds up the light that reaches its sky from towns up to 200 km away. The result was fitted to over 1,000 places where people measured their sky for Globe at Night. It can’t know about a single lamp, a hill in the way, or lights that are newer than the picture.',
      ],
      [
        'When should I go?',
        'On a clear night around new Moon, when the sky has been dark for an hour. Give your eyes 20 minutes, and use a red light if you need one.',
      ],
      ['Where does my location go?', 'It stays on your device. The map is downloaded and searched there.'],
    ],
  },
  {
    at: 'aurora',
    name: 'Aurora forecast',
    title: 'Aurora forecast: could you see it tonight?',
    description:
      'Where the northern and southern lights are right now on a live 3D globe, and whether you could see them from your place in the next few nights.',
    view: 'ma',
    // over the north where it is midnight
    card: `window.app.app.cosmos.toGround(58, -((Date.now() / 240000) % 360), 2.5, 600)`,
    first: () =>
      '<p>The globe shows where NOAA expects aurora in the next half hour. Share your location or search for your city to see how strong a storm it would take there, and whether one is forecast.</p>',
    more: [
      [
        'What does the storm strength mean?',
        'It is the Kp index, from 0 for calm to 9 for the greatest storms. The higher it is, the further from the poles aurora can be seen. Around 5 it reaches Scotland and the northern United States.',
      ],
      [
        'When should I look?',
        'On a clear, dark night, best in the hours around midnight. Look towards the nearer pole, away from town lights. A phone’s night mode often shows colour that your eyes don’t.',
      ],
      [
        'How sure is the forecast?',
        'The next hour is fairly good. Beyond a day it is a guess, because it depends on when gas thrown out by the Sun arrives and how it hits.',
      ],
    ],
  },
  {
    at: 'rocket-launches',
    name: 'Rocket launches',
    title: 'Next rocket launches on a live map',
    description:
      'The next rocket launches around the world: what flies, when and from where, on a 3D globe, with a reminder for your calendar.',
    view: 'ml',
    from: 'launches',
    first: (f) => {
      const l = f.launches().slice(0, 10);
      return `<p>These come next after ${f.day}. Times change often.</p>${table(
        ['Launch', 'Rocket', 'Date (UTC)'],
        l.map((x) => [
          esc(x.name),
          esc(x.rocket),
          x.sure === 'later' ? new Date(x.t).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }) : day(x.t, 'short'),
        ]),
      )}`;
    },
    more: [
      [
        'Why do launch times keep changing?',
        'Weather, technical checks and boats or aircraft in the way all put launches off, often in the last minutes. The list is renewed every six hours, so check the operator’s own page before you travel.',
      ],
      [
        'What happens to the satellites afterwards?',
        'They show up on the map once their orbits are published, usually within a day or two. New Starlink satellites fly in a line at first, and the map says when such a train crosses your sky.',
      ],
    ],
  },
  {
    at: 'what-did-i-see',
    name: 'What was that light?',
    title: 'What was that light in the sky?',
    description:
      'Saw a strange light in the sky? Say when, which way and how it moved, and see which satellites, planets or meteors it may have been.',
    view: 'ms',
    from: 'orbits',
    card: `window.app.select(window.app.app.byId.get(25544).i, true)`,
    first: () =>
      '<p>Give your place, the time, the direction and how the light behaved. The map works out which bright satellites, Starlink trains, planets and stars were there. It reaches back three days.</p>',
    more: [
      [
        'What was the light that moved steadily and didn’t blink?',
        'Most likely a satellite. It shines because sunlight still reaches it high up while the ground is dark. It takes a few minutes to cross the sky, and can fade out halfway when it enters the Earth’s shadow.',
      ],
      [
        'What was the line of lights?',
        'Probably a Starlink train: satellites released together that still fly one behind the other in the days after a launch.',
      ],
      [
        'What was the bright light that didn’t move?',
        'Usually Venus or Jupiter. Both outshine every star. A star or planet low down can flicker red and green, because its light passes through a lot of moving air.',
      ],
      [
        'What if it blinked?',
        'Blinking, or red and green lights, mean an aircraft or a drone. The map doesn’t know about those.',
      ],
    ],
  },
  {
    at: 'birthday-sky',
    name: 'The sky on your birthday',
    title: 'The sky on the night you were born',
    description:
      'See the stars and planets as they stood over your birthplace on the night you were born, find your birthday star, and save the picture.',
    view: 'mb',
    card: `window.app.app.stars.load().then(() => window.app.openFigure(window.app.app.stars.figures.findIndex((f) => f.name === 'Orion')))`,
    first: () =>
      '<p>Pick a place, a date and an hour to see that sky: the planets that were up, the Moon’s phase, and a star whose light set out about when you were born.</p>',
    more: [
      [
        'What is a birthday star?',
        'A star about as many light-years away as you are years old. The light you see from it tonight left when you were born. It changes as you get older.',
      ],
      [
        'How far back does it go?',
        'About 119 years. The planets and the Moon are worked out for that exact moment. The stars hardly move in a lifetime.',
      ],
      ['Is my date of birth kept?', 'No. It stays on your device, and a link to the page leaves it out.'],
    ],
  },
  {
    at: 'starlink-trains',
    name: 'Starlink trains tonight',
    title: 'Starlink trains tonight: when to look',
    description:
      'See if a Starlink train passes over you tonight: the row of moving lights in the days after a launch. Get the time, the direction and a reminder.',
    view: 'mt',
    from: 'orbits',
    // along with the train, if one is up that day
    card: `new Promise((ok) => { let n = 0; const t = setInterval(() => { const b = document.querySelector('[data-do="train"]'); b?.click(); if (b || ++n > 60) ok(clearInterval(t)); }, 250); })`,
    first: (f) => {
      const [t] = trains(f.satellites(), f.now);
      return `<p>${t ? `On ${f.day}, ${t.sats.length} Starlink satellites are flying in a line, about ${Math.round(t.gap)} seconds apart and ${num(Math.round(t.height / 10) * 10)} km high.` : `On ${f.day} no Starlink train is up. The next one appears here after a launch.`} Share your location or search for your city to see when one passes over you.</p>`;
    },
    more: [
      [
        'What is a Starlink train?',
        'A rocket releases a couple of dozen Starlink satellites together. For the first days they follow each other closely. After dusk or before dawn they look like a row of lights moving across the sky.',
      ],
      [
        'How long does a train last?',
        'A few days. The satellites climb at slightly different speeds, so the gaps between them grow each day until it no longer looks like a line.',
      ],
      [
        'How exact are the times?',
        'To about a minute. New satellites steer all the time, so the times cover the next 3 days only and are worked out again several times a day.',
      ],
    ],
  },
  {
    at: 'asteroids',
    name: 'Asteroids passing Earth',
    title: 'Asteroids passing Earth this week',
    description:
      'Every known asteroid passing close to the Earth this week, with its date, distance and size, on a live 3D map. From NASA/JPL data, renewed daily.',
    view: 'spaceXpasses',
    from: 'passes',
    first: (f) => {
      const l = f.passes(7),
        n = [...l].sort((a, b) => a.km - b.km)[0];
      if (!n) return `<p>No known asteroid passes within 7.5 million km of the Earth in the seven days from ${f.day}.</p>`;
      return `<p>${l.length === 1 ? 'One known asteroid passes' : `${num(l.length)} known asteroids pass`} within 7.5 million km of the Earth in the seven days from ${f.day}. The nearest is ${n.name} on ${day(n.when)}, at ${km(Math.round(n.km / 1000) * 1000)}.${l.every((p) => (p.lo ?? 0) > 6500) ? ' None of them can hit the Earth on these passes.' : ''}</p>${table(
        ['Asteroid', 'Nearest (UTC)', 'Moon distances', 'Size'],
        l.map((p) => {
          const s = across(p);
          return [
            p.name,
            day(p.when, 'short'),
            num(p.km / MOON, 1),
            s ? (s.sure ? `${num(s.lo)} m` : `${num(s.lo)} to ${num(s.hi)} m`) : '',
          ];
        }),
      )}`;
    },
    more: [
      [
        'How close is close?',
        'The list goes out to 7.5 million km, about 20 times as far as the Moon. Some small asteroids pass nearer than the Moon.',
      ],
      [
        'How big are they?',
        'Few have been measured. Most sizes are judged from how bright the asteroid looks. Dark and pale rock look different, so the largest guess is about twice the smallest.',
      ],
      [
        'Can I get a reminder?',
        'Choose an asteroid on the map and press “Remind me” to put it in your calendar. The list also has a calendar to subscribe to, which adds new ones by itself.',
      ],
      [
        'Which big ones are coming?',
        '2001 WN5, almost 1 km wide, passes nearer than the Moon on 26 June 2028. Apophis, about 340 m wide, passes on 13 April 2029, about 32,000 km above the ground. That is lower than the satellites that carry television.',
      ],
    ],
  },
  {
    at: 'voyager-1',
    name: 'Voyager 1',
    title: 'Where is Voyager 1 now?',
    description:
      'See where Voyager 1 is right now on a live 3D map: how far it is from the Earth, how fast it is going and how long its signal takes to reach us.',
    view: 'spaceXvoyager1',
    from: 'craft',
    first: (f) => voyager(f, 'voyager-1', 'Voyager 1'),
    more: [
      [
        'Has it left the Solar System?',
        'It has left the bubble of thin gas that the Sun blows around itself, and has been in interstellar space since 25 August 2012. The Sun’s gravity reaches much further, so in that sense it is still inside.',
      ],
      [
        'What did it visit?',
        'It was launched on 5 September 1977 and flew past Jupiter on 5 March 1979 and Saturn on 12 November 1980. Its path close to Saturn’s moon Titan bent it up and away from the plane of the planets.',
      ],
      [
        'Where is it going?',
        'It isn’t aimed at a star. In about 38,000 years it will pass within 1.7 light-years of a small one called Gliese 445.',
      ],
    ],
  },
  {
    at: 'voyager-2',
    name: 'Voyager 2',
    title: 'Where is Voyager 2 now?',
    description:
      'See where Voyager 2 is right now on a live 3D map: how far it is from the Earth, how fast it is going and how long its signal takes to reach us.',
    view: 'spaceXvoyager2',
    from: 'craft',
    first: (f) => voyager(f, 'voyager-2', 'Voyager 2'),
    more: [
      [
        'What did it visit?',
        'Jupiter on 9 July 1979, Saturn on 25 August 1981, Uranus on 24 January 1986 and Neptune on 25 August 1989. No other craft has been to Uranus or Neptune.',
      ],
      [
        'Why is it behind Voyager 1?',
        'It was launched first, on 20 August 1977, but on a slower path. Voyager 1 followed 16 days later and overtook it before the end of the year.',
      ],
      [
        'Has it left the Solar System?',
        'It has been in interstellar space since 5 November 2018, outside the bubble of thin gas that the Sun blows around itself. The Sun’s gravity reaches much further.',
      ],
      [
        'Where is it going?',
        'It isn’t aimed at a star. In about 40,000 years it will pass within 1.7 light-years of a small one called Ross 248.',
      ],
    ],
  },
  {
    at: 'moon-landings',
    name: 'Moon landing sites',
    title: 'Moon landing sites on a 3D map',
    description:
      'Where people and robots have landed on the Moon, from Luna 9 and Apollo 11 to the latest landers, marked on a 3D Moon you can turn and zoom.',
    view: 'spaceXsitesmoon',
    first: () => sites('moon', 'the Moon'),
    more: [
      [
        'Where did Apollo 11 land?',
        'On the Sea of Tranquility, just north of the Moon’s equator, on 20 July 1969. Five more crews landed by December 1972, all on the side that faces the Earth.',
      ],
      ['What landed first?', 'Luna 9, from the Soviet Union, on 3 February 1966. It sent the first pictures from the surface.'],
      [
        'Has anything landed on the far side?',
        'Yes. China’s Chang’e 4 was the first, on 3 January 2019. Chang’e 6 brought home the first samples from there in 2024.',
      ],
    ],
  },
  {
    at: 'mars-landings',
    name: 'Mars landing sites',
    title: 'Mars landing sites on a 3D map',
    description:
      'Where landers and rovers have touched down on Mars, from Viking 1 to Perseverance, marked on a 3D Mars you can turn and zoom.',
    view: 'spaceXsitesmars',
    first: () => sites('mars', 'Mars'),
    more: [
      [
        'Where are the rovers?',
        'Perseverance landed in Jezero crater in 2021 and Curiosity in Gale crater in 2012. Spirit, Opportunity, Pathfinder’s Sojourner and China’s Zhurong have stopped working.',
      ],
      [
        'What landed first?',
        'The Soviet Union’s Mars 3, on 2 December 1971, but it fell silent within two minutes. Viking 1, in 1976, was the first to work there for long.',
      ],
    ],
  },
  {
    at: 'solar-system',
    name: 'Solar System to scale',
    title: 'The Solar System to scale, live in 3D',
    description:
      'Fly through a live 3D Solar System where every size and distance is in true proportion, with each planet where it really is right now.',
    view: 'space',
    first: (f) =>
      `<p>Every size and distance here is in true proportion, and each planet is where it really is on ${f.day}.</p>${table(
        ['Planet', 'Width', 'From the Sun'],
        BODIES.filter((b) => b.kind === 'planet').map((b) => [
          b.name,
          `${num(b.km * 2)} km`,
          km(Math.hypot(...bodyAu(b.ae!, f.now)) * AU),
        ]),
      )}`,
    more: [
      [
        'How big is it, really?',
        'If the Sun were a ball 1 m wide, the Earth would be a 9 mm bead 107 m away, and Neptune would be more than 3 km away.',
      ],
      [
        'Why are the planets only dots?',
        'Most pictures draw the planets much bigger, or much closer together. Here nothing is changed, so from far out they shrink to dots with a name. Tap a name to fly there.',
      ],
      [
        'Can I see them move?',
        'Yes. They move at their real speed, which is slow to watch. Press + beside the clock to speed time up.',
      ],
    ],
  },
  {
    at: 'james-webb',
    name: 'James Webb telescope',
    title: 'Where is the James Webb telescope now?',
    description:
      'See where the James Webb Space Telescope is right now on a live 3D map, how far it is from the Earth, and why it circles a point called L2.',
    view: 'spaceXwebb',
    from: 'craft',
    first: (f) =>
      `${craft(f, 'webb', 'the James Webb Space Telescope')}<p>That is ${num(f.craft('webb').earth / MOON, 1)} times as far as the Moon.</p>`,
    more: [
      [
        'Why is it so far away?',
        'It circles L2, a point about 1.5 million km from the Earth on the side away from the Sun. From there the Sun, the Earth and the Moon are all in the same direction, so one sunshield keeps out the light and heat of all three.',
      ],
      [
        'Does it stay in one place?',
        'No. It loops around L2 about once every six months, while L2 itself goes round the Sun with the Earth. So its distance from us keeps changing.',
      ],
      [
        'How big is it?',
        'Its main mirror is about 6.5 m across, made of 18 pieces. The sunshield is about the size of a tennis court. It was launched on 25 December 2021.',
      ],
    ],
  },
  {
    at: 'starlink',
    name: 'Starlink satellites',
    title: 'Live map of the Starlink satellites',
    description:
      'Every active Starlink satellite on a live 3D globe, each at its real position right now. See how many there are and which are above your country.',
    view: 'k0',
    from: 'orbits',
    first: (f) => {
      const s = f.satellites('Starlink'),
        up = s.map((x) => (x.perigee + x.apogee) / 2).sort((a, b) => a - b),
        at = (q: number) => num(Math.round(up[Math.floor(q * up.length)] / 10) * 10);
      return `<p>On ${f.day} the map shows ${num(s.length)} Starlink satellites. That is ${num((100 * s.length) / f.satellites().length)}% of all the active satellites it knows. Most of them are between ${at(0.05)} and ${at(0.95)} km up.</p>`;
    },
    more: [
      [
        'Why do some fly in a line?',
        'New ones are released together, so at first they follow each other in a row. They spread out as they climb to their working height.',
      ],
      ['Which ones are above me?', 'Choose “My location” or “A country”. The list shows each one overhead and when it leaves.'],
      [
        'How exact are the positions?',
        'Starlink satellites steer often. A position worked out from a day-old orbit is typically off by about 5 km.',
      ],
    ],
  },
  {
    at: 'trifid-nebula',
    name: 'Trifid Nebula',
    title: 'Fly to the Trifid Nebula',
    description:
      'See the Trifid Nebula where it really is, 4,100 light-years away, and the Cosmic Sea Lemon that Hubble photographed inside it.',
    view: 'galaxiesXwtrifid',
    first: () =>
      '<p>The Trifid Nebula, or Messier 20, is a cloud of gas and dust about 4,100 light-years away in the constellation Sagittarius. Dark lanes of dust seem to split it in three, which gave it its name.</p>',
    more: [
      [
        'What are the colours?',
        'The pink is gas glowing in the light of hot young stars. The blue is starlight reflected by dust. Your eye would see it far fainter than a long photograph does.',
      ],
      [
        'What is the Cosmic Sea Lemon?',
        'Dust at the heart of the nebula, worn away by the light of nearby stars. Its wavy horn is a jet from a star still forming inside. Hubble photographed it in 1997 and again in 2026, so the jet’s growth can be measured.',
      ],
      [
        'Is the shape real?',
        'From our side it matches the photograph. Nobody has seen it from anywhere else, so its depth is a guess.',
      ],
    ],
  },
];
