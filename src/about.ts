/** About, as a page of the panel: what is real, what isn't, the keys, and whose data and pictures these are. */
import { app, viewNow } from './app.ts';
import { $, esc, icon, num, span } from './dom.ts';
import { giveBack } from './fold.ts';
import { SSTARS } from './hole.ts';
import { install, installable } from './install.ts';
import { draw, foldRow, swap } from './panel.ts';
import { phone, sheetTo } from './sheet.ts';
import { PATH_FROM, S, TURNS, link } from './sources.ts';

/** Each line is a name and what it gave. The full list, with every file's terms, is in CREDITS.md. */
const credits = (): [string, string][] => [
  [
    link(S.gibs),
    ', Worldview: the daily picture of the Earth, from VIIRS on NOAA-20 and NOAA-21, and sharper land and clouds close up, from MODIS on Terra',
  ],
  [
    link(S.nasaImages),
    ': Hubble, Webb, Spitzer and Chandra pictures of nebulae and supernovas, and the Planck map of the oldest light (ESA, NASA, JPL-Caltech). Each page names who made its picture',
  ],
  [
    link(['ESA/Hubble', 'https://esahubble.org/images/heic2608a/']),
    ': the close-up of the Trifid Nebula (NASA, ESA, STScI, J. DePasquale), CC BY 4.0',
  ],
  [
    link(S.stellarium),
    ': other nebula pictures, each credited with its licence on its own page, and sizes',
  ],
  [
    link(S.ucc),
    ' and the ' +
      link(S.atnf) +
      ': star clusters and pulsars, CC BY 4.0, by way of ' +
      link(S.celestia),
  ],
  [
    link(S.desi),
    ', CC BY 4.0: the far web, thinned out by ' +
      link(S.web) +
      '. This research used data obtained with the Dark Energy Spectroscopic Instrument (DESI)',
  ],
  [
    link(S.celestrak),
    `, Dr T.S. Kelso: orbits and satellite catalogue${app.via ? `, by way of ${esc(app.via)}` : ''}`,
  ],
  [link(S.launches), ' by The Space Devs: rocket launches'],
  [link(S.gcat), ' (CC BY) and ' + link(S.probes) + ': every mission since 1957'],
  [link(['NOAA Space Weather Prediction Center', 'https://www.swpc.noaa.gov']), ': aurora and storm forecasts'],
  [link(S.meteo), ', CC BY 4.0: cloud forecasts'],
  [
    link(S.globe),
    ', NSF NOIRLab, CC BY 4.0: measurements of the night sky, which the map of its glow is fitted to',
  ],
  [link(S.imo), ': when meteor showers peak, and how strong they are'],
  [link(S.spacex), ': paths of the newest Starlink satellites'],
  [
    link(['NASA Blue Marble', 'https://visibleearth.nasa.gov/collection/1484/blue-marble']),
    ' and ' + link(S.black) + ': Earth by day and night',
  ],
  [
    link(['World Magnetic Model 2025', 'https://www.ncei.noaa.gov/products/world-magnetic-model']),
    ', NOAA NCEI and the British Geological Survey: true north from a phone’s compass',
  ],
  [link(S.naturalEarth), ': borders, India point of view, and cities'],
  [
    link(S.artifacts),
    ', HiRISE and the Planetary Data System, and ' +
      link(S.landings, 'Wikipedia') +
      ': where missions landed',
  ],
  [
    link(S.horizons),
    ', Small-Body Database and ' + link(S.close, 'close-approach table') + ': spacecraft, moons, asteroids',
  ],
  [
    link(S.models),
    ': spacecraft models, simplified for the web. NASA does not endorse this site. The models of Vikram, Pathfinder, Phoenix and Zhurong are our own',
  ],
  [
    link(S.lroc),
    ': the ground at the Apollo and Chandrayaan-3 landing places, its heights and photographs, from the Lunar Reconnaissance Orbiter',
  ],
  [
    link(S.moon) +
      ', LOLA and ' +
      link(S.moonTrek),
    ': the Moon’s colours and heights, and sharper pictures as you come near, with the Terrain Camera of JAXA’s Kaguya (JAXA/SELENE)',
  ],
  [
    link(S.mars) +
      ' and ' +
      link(S.marsHeights),
    ': the heights of Mars and pictures of it as you come near, from MOLA (NASA/GSFC), HRSC (ESA/DLR/FU Berlin), THEMIS (NASA/JPL-Caltech/ASU), CTX (NASA/JPL-Caltech/MSSS, partly by way of ' +
      link(S.murray, 'the Murray Lab') +
      ') and HiRISE (NASA/JPL-Caltech/University of Arizona)',
  ],
  [
    'Paths on the ground',
    `: ${link(PATH_FROM.perseverance, 'NASA’s maps')} for Perseverance, Ingenuity and Curiosity; Washington University for ${link(PATH_FROM.spirit, 'Spirit and Opportunity')} and ${link(PATH_FROM['apollo-17'], 'Apollo 15 to 17')}; ${link(PATH_FROM['apollo-11'], 'Arizona State University')} for Apollo 11, 12 and 14; Moscow State University of Geodesy and Cartography for ${link(PATH_FROM['luna-17'], 'Lunokhod 1')} and ${link(PATH_FROM['luna-21'], 'Lunokhod 2')}; ${link(PATH_FROM.zhurong, 'azmth.space')} for Zhurong, CC BY 4.0; ${link(PATH_FROM['chandrayaan-3'], 'Philip Stooke')} and ${link(TURNS, 'ISRO')} for Pragyan`,
  ],
  [
    link(S.textures),
    ': Earth by day and night, clouds and planet maps, CC BY 4.0, resized',
  ],
  [
    link(S.hyg),
    ' v4.1, David Nash: star distances and names, CC BY-SA 4.0. The star files made from it carry the same licence',
  ],
  [
    link(S.exo),
    ', operated by Caltech under contract with NASA: planets of other stars',
  ],
  [
    link(S.oec),
    ': transit times and alternative names, MIT licence',
  ],
  [
    link(S.openngc),
    ', Mattia Verga: galaxy names, types, sizes and tilts, CC BY-SA 4.0. The galaxy file made from it carries the same licence',
  ],
  [
    link(S.redshifts),
    ', Huchra and others 2012, and ' +
      link(S.flows) +
      ', Tully and others 2023: galaxy positions and distances',
  ],
  [
    link(S.lvdb),
    ', Andrew Pace: small nearby galaxies and globular clusters, CC0',
  ],
  [
    'Galaxy photographs',
    `: ${[...new Set(Object.values(app.gal.photos).map((p) => `${esc(p[1])} (${p[2]})`))].join('; ') || 'named on each galaxy’s page'}. By way of ${link(['Stellarium', 'https://stellarium.org'])}, tilted back to face-on and reshaped in 3D`,
  ],
  [
    'Milky Way arms: ' + link(S.reid) + '. Black hole: ' + link(S.gravity) + ', ' + link(S.gillessen),
    ` and ${link(S.eht)} 2022`,
  ],
  [
    'NASA’s Cassini, New Horizons, Voyager and Dawn teams',
    ': maps of Saturn’s moons, Pluto, Charon, Triton, Titan, Ceres and Umbriel, with false colours calmed and unseen parts left plain',
  ],
  [
    'Celestia',
    ': maps of Io (ItzImcool and AstroChara, CC BY 4.0), Ganymede (Askaniy Anpilogov, CC BY 3.0) and four moons of Uranus (ItzImcool, Paul Schenk and Ted Stryk, CC BY-SA 4.0)',
  ],
  [
    'Stellarium',
    ': maps of Europa and Vesta (Oleg Pluton, CC BY 4.0) and Callisto (John van Vliet, CC BY-SA), sharpened with NASA’s',
  ],
  [link(S.skyMap), ' and the Yale Bright Star Catalogue: the sky'],
  ['Constellation figures: ' + link(S.figures) + ', Olaf Frohn', ', BSD licence'],
  ['satellite.js, three.js, ' + link(S.astronomy), ', MIT licence'],
  ['Anek by Ek Type', ', Open Font Licence'],
];

const day = (d: string | number) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const KEYS: [string, string][] = [
  ['/', 'Search'],
  ['Arrows', 'Turn the view'],
  ['Shift and arrows', 'Move sideways'],
  ['+ and −', 'Zoom'],
  ['Space', 'Play or pause'],
  ['N', 'Back to now'],
  ['S', 'Solar System or Earth'],
  ['T', 'Stars'],
  ['G', 'Milky Way and galaxies'],
  ['B', 'Nebulae and more'],
  ['V', 'Options'],
  ['H', 'Hide or show the controls'],
  ['P', 'Save a picture'],
  ['F', 'Follow the chosen satellite'],
  ['Esc', 'Close or go back'],
];
const p = (...t: string[]) => t.map((x) => `<p class="note">${x}</p>`).join('');
/** Each question with its answer, which is only written out while it is open. */
const PARTS: [heading: string, rows: [id: string, question: string, answer: () => string][]][] = [
  [
    'Good to know',
    [
      [
        'live',
        'Is it live?',
        () =>
          p(
            'Yes. Everything is where it is at this second. Real motion is slow, so press + beside the clock to speed it up, and “Back to live” to return.',
          ),
      ],
      [
        'scale',
        'Is it to scale?',
        () =>
          p(
            'Yes. Every world and every distance is in true proportion, which is why far planets are only dots with a name. Satellites and spacecraft are the exception. At their true size you could never see them.',
          ),
      ],
      [
        'exact',
        'How exact is it?',
        () =>
          p(
            `${app.fetchedAt ? `These orbits were collected ${span(Date.now() - app.fetchedAt)} ago${app.problem === 'offline' ? ', and you’re offline, so this is the saved copy' : ''}.` : 'No orbits are loaded.'} After a day, most low satellites are off by about 0.3 km, and Starlink by 5 km because it steers so often. After three days it is about 1 km and 20 km.`,
            'These are estimates from public data. Don’t use them for collision avoidance or anything to do with safety.',
          ),
      ],
      [
        'place',
        'What happens to my location?',
        () =>
          p(
            'It stays on your device. Links and embed codes leave it out. Your last three searches are kept in this browser, and Clear in the search box removes them.',
            'The cloud forecast is the one exception. If you turn it on, your location goes to Open-Meteo, rounded to about 10 km.',
          ),
      ],
      [
        'pov',
        'How does POV work?',
        () =>
          p(
            'Hold up your phone and it draws the sky in that direction over the camera picture. Point it down to see through the Earth. Search for something and an arrow shows which way to turn. Nothing leaves your phone.',
            'Compasses are often 5 or 10° off. Drag sideways until the drawn Moon sits on the real one.',
          ),
      ],
    ],
  ],
  [
    'What is real',
    [
      [
        'earth',
        'The Earth',
        () =>
          p(
            `NASA photographs. The clouds you see first are real too, but mostly from 29 July 2001. Turn on “Latest Earth photo” in Options for the newest full day${app.globe.today ? `, ${day(app.globe.today + 'T12:00:00Z')}` : ''}.`,
          ),
      ],
      [
        'worlds',
        'Planets, moons and asteroids',
        () =>
          p(
            'Planets and our own Moon are where they really are. Other moons may be a few degrees off along their orbits.',
            'Every asteroid dot is a real one: about 40,000 of some 1.5 million known. The 2,855 brightest follow their own orbits. The rest are carried forward on circles from where they were on 23 October 2026.',
            'Those that pass us follow the paths NASA/JPL worked out. Few have been measured, so most sizes are a range judged from brightness.',
          ),
      ],
      [
        'craft',
        'Spacecraft and landing sites',
        () =>
          p(
            'Craft and flights follow NASA/JPL’s paths. Landing sites are the published ones, and “about” means the exact spot isn’t known. Some countries don’t say where their craft are, so those are missing.',
          ),
      ],
      [
        'stars',
        'Stars',
        () =>
          p(
            'Every one is real, with its true direction, colour and measured distance: about 113,000 in all. A bigger dot only means a brighter star.',
          ),
      ],
      [
        'exo',
        'Planets of other stars',
        () =>
          p(
            `${app.stars.ready ? `All ${num(app.stars.planets)} planets confirmed by ${day(app.stars.updated)} are here` : 'Every confirmed planet is here'}, apart from a few whose star has no known distance. Orbits are to scale. Sizes that were never measured are estimates, and marked.`,
            'Nobody has seen these worlds up close, so how they look is imagined.',
          ),
      ],
      [
        'galaxies',
        'Galaxies and the black hole',
        () =>
          p(
            `${app.gal.ready ? `All ${num(app.gal.count)} are real.` : 'Every dot is a real galaxy.'} Near ones have measured distances. The rest are placed by how fast they move away from us. Twenty-four are drawn from photographs, and the others from their type, size and tilt.`,
            `The Milky Way is a model, because nobody has seen it from outside. The black hole’s size and the way it bends light follow from its measured mass, but its glow and colour are a guess. The ${SSTARS.length} stars round it move on their measured orbits.`,
          ),
      ],
      [
        'nebulae',
        'Nebulae and quasars',
        () =>
          p(
            'All are real, at their published distances and true size. From our side a nebula matches its photograph. Nobody has seen the other sides, so its depth is made up. Your eye would see all of them far fainter, and often without colour.',
            `Neutron stars, black holes and quasars are drawings based on measurements. The far web is ${app.won.web ? num(app.won.web) : '600,000'} galaxies and quasars from the DESI survey.`,
          ),
      ],
    ],
  ],
  [
    'More',
    [
      ['keys', 'Keyboard shortcuts', () => `<dl>${KEYS.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`],
      [
        'data',
        'Can I use the data?',
        () =>
          p(
            `Yes. ${link(['Download it', './api/'])} as CSV or JSON, with no key. Show each dataset’s credit and keep to its licence.`,
          ),
      ],
      [
        'credits',
        'Who made this possible?',
        () =>
          `<ul class="credits">${credits()
            .map(([who, what]) => `<li>${who}${what}</li>`)
            .join('')}</ul>`,
      ],
    ],
  ],
];

/** The view it was opened over. Going anywhere else closes it. */
let over: string | null = null,
  open = '';
export const aboutOpen = () => over !== null && over === viewNow();
export function openAbout(): void {
  if (aboutOpen()) return closeAbout();
  over = viewNow();
  open = '';
  $('t-about').setAttribute('aria-expanded', 'true');
  if (phone()) sheetTo('full');
  draw();
  $('view').querySelector<HTMLElement>('.back')?.focus({ preventScroll: true });
}
export function closeAbout(): void {
  const had = $('view').contains(document.activeElement);
  over = null;
  if (phone()) sheetTo('half');
  draw();
  giveBack('t-about', had);
}
/** Draws it if it is open. */
export function aboutPage(): boolean {
  if (!aboutOpen()) {
    if (over !== null) $('t-about')?.setAttribute('aria-expanded', 'false');
    over = null;
    return false;
  }
  swap(
    `<button class="back" type="button" data-about="" data-f="back">${icon('back')}Back</button><h1 class="name">About Overhead</h1><p class="sub">A live map of space, free, with no ads and no account. The code is on ${link(['GitHub', 'https://github.com/bipinkrish/overhead'])}.</p><div class="scroll">${
      installable()
        ? `<div class="acts"><button class="btn main" type="button" data-about="install" data-f="install">${icon('install')}Install as an app</button></div>`
        : ''
    }${PARTS.map(
      ([h, rows]) =>
        `<h2>${h}</h2>${rows
          .filter(([id]) => id !== 'keys' || matchMedia('(hover: hover)').matches)
          .map(([id, q, answer]) => foldRow(`data-about="${id}" data-f="ab${id}"`, 'plain', q, '', open === id, answer))
          .join('')}`,
    ).join('')}<div style="height:24px"></div></div>`,
    'about',
  );
  return true;
}
/** A click on one of its buttons. */
export function aboutClick(id: string): void {
  if (!id) return closeAbout();
  if (id === 'install') {
    closeAbout();
    return install();
  }
  open = open === id ? '' : id;
  draw();
}
