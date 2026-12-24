/** The About panel: what is real, what isn't, the keys, and whose data and pictures these are. */
import { app } from './app.ts';
import { $, esc, icon, num, span } from './dom.ts';
import { SSTARS } from './hole.ts';
import { install, installable } from './install.ts';
import { hold, release } from './overlays.ts';

const a = (url: string, text: string) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;

/** Each line is a name and what it gave. The full list, with every file's terms, is in CREDITS.md. */
const credits = (): [string, string][] => [
  [
    a('https://earthdata.nasa.gov/gibs', 'NASA GIBS'),
    ', Worldview: the daily picture of the Earth, from VIIRS on NOAA-20 and NOAA-21, and sharper land and clouds close up, from MODIS on Terra',
  ],
  [
    a('https://images.nasa.gov', 'NASA Image and Video Library'),
    ': Hubble, Webb, Spitzer and Chandra pictures of nebulae and supernovas, and the Planck map of the oldest light (ESA, NASA, JPL-Caltech). Each page names who made its picture',
  ],
  [
    a('https://esahubble.org/images/heic2608a/', 'ESA/Hubble'),
    ': the close-up of the Trifid Nebula (NASA, ESA, STScI, J. DePasquale), CC BY 4.0',
  ],
  [
    a('https://github.com/Stellarium/stellarium', 'Stellarium'),
    ': other nebula pictures, each credited with its licence on its own page, and sizes',
  ],
  [
    a('https://ucc.ar', 'Unified Cluster Catalogue'),
    ' and the ' +
      a('https://www.atnf.csiro.au/research/pulsar/psrcat/', 'ATNF Pulsar Catalogue') +
      ': star clusters and pulsars, CC BY 4.0, by way of ' +
      a('https://github.com/CelestiaProject/CelestiaContent', 'Celestia'),
  ],
  [
    a('https://data.desi.lbl.gov/doc/releases/dr1/', 'DESI Data Release 1'),
    ', CC BY 4.0: the far web, thinned out by ' +
      a('https://github.com/pandakingpunc/cosmic-web-atlas', 'Cosmic Web Atlas') +
      '. This research used data obtained with the Dark Energy Spectroscopic Instrument (DESI)',
  ],
  [
    a('https://celestrak.org', 'CelesTrak'),
    `, Dr T.S. Kelso: orbits and satellite catalogue${app.via ? `, by way of ${esc(app.via)}` : ''}`,
  ],
  [a('https://api.starlink.com/public-files/ephemerides/MANIFEST.txt', 'SpaceX'), ': paths of the newest Starlink satellites'],
  [
    a('https://visibleearth.nasa.gov/collection/1484/blue-marble', 'NASA Blue Marble'),
    ' and ' + a('https://earthobservatory.nasa.gov/features/NightLights', 'Black Marble') + ': Earth by day and night',
  ],
  [
    a('https://www.ncei.noaa.gov/products/world-magnetic-model', 'World Magnetic Model 2025'),
    ', NOAA NCEI and the British Geological Survey: true north from a phone’s compass',
  ],
  [a('https://www.naturalearthdata.com', 'Natural Earth'), ': borders, India point of view, and cities'],
  [
    a('https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_artifact_impacts.html', 'NASA NSSDCA'),
    ', HiRISE and the Planetary Data System, and ' +
      a('https://en.wikipedia.org/wiki/List_of_landings_on_extraterrestrial_bodies', 'Wikipedia') +
      ': where missions landed',
  ],
  [
    a('https://ssd.jpl.nasa.gov/horizons/', 'NASA/JPL Horizons'),
    ', Small-Body Database and ' + a('https://cneos.jpl.nasa.gov/ca/', 'close-approach table') + ': spacecraft, moons, asteroids',
  ],
  [
    a('https://github.com/nasa/NASA-3D-Resources', 'NASA 3D Resources'),
    ': spacecraft models, simplified for the web. NASA does not endorse this site',
  ],
  [
    a('https://www.solarsystemscope.com/textures/', 'Solar System Scope'),
    ': Earth by day and night, clouds and planet maps, CC BY 4.0, resized',
  ],
  [
    a('https://www.astronexus.com/hyg', 'HYG Database'),
    ' v4.1, David Nash: star distances and names, CC BY-SA 4.0. The star files made from it carry the same licence',
  ],
  [
    a('https://exoplanetarchive.ipac.caltech.edu/', 'NASA Exoplanet Archive'),
    ', operated by Caltech under contract with NASA: planets of other stars',
  ],
  [
    a('https://github.com/OpenExoplanetCatalogue/open_exoplanet_catalogue', 'Open Exoplanet Catalogue'),
    ': transit times and alternative names, MIT licence',
  ],
  [
    a('https://github.com/mattiaverga/OpenNGC', 'OpenNGC'),
    ', Mattia Verga: galaxy names, types, sizes and tilts, CC BY-SA 4.0. The galaxy file made from it carries the same licence',
  ],
  [
    a('https://doi.org/10.1088/0067-0049/199/2/26', '2MASS Redshift Survey'),
    ', Huchra and others 2012, and ' +
      a('https://doi.org/10.3847/1538-4357/ac94d8', 'Cosmicflows-4') +
      ', Tully and others 2023: galaxy positions and distances',
  ],
  [
    a('https://github.com/apace7/local_volume_database', 'Local Volume Database'),
    ', Andrew Pace: small nearby galaxies and globular clusters, CC0',
  ],
  [
    'Galaxy photographs',
    `: ${[...new Set(Object.values(app.gal.photos).map((p) => `${esc(p[1])} (${p[2]})`))].join('; ') || 'named on each galaxy’s page'}. By way of ${a('https://stellarium.org', 'Stellarium')}, changed as described above`,
  ],
  [
    'Milky Way arms: Reid and others 2019. Black hole: ' +
      a('https://doi.org/10.1051/0004-6361/202142465', 'GRAVITY Collaboration') +
      ', Gillessen and others 2017',
    ', and the Event Horizon Telescope Collaboration 2022',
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
  [a('https://svs.gsfc.nasa.gov/4851', 'NASA SVS Deep Star Maps'), ' and the Yale Bright Star Catalogue: the sky'],
  ['Constellation figures: d3-celestial, Olaf Frohn', ', BSD licence'],
  ['satellite.js, three.js, Astronomy Engine', ', MIT licence'],
  ['Anek by Ek Type', ', Open Font Licence'],
];

export function openAbout(): void {
  const d = $<HTMLDialogElement>('about');
  d.innerHTML = `<button class="x" type="button" aria-label="Close">${icon('x')}</button>
  <h1 class="name" id="about-h">About Overhead</h1>
  <p class="sub">Overhead is open source. The code is on ${a('https://github.com/bipinkrish/overhead', 'GitHub')}.</p>
  ${installable() ? `<button class="btn" id="a-install" type="button">${icon('install')}Install as an app</button>` : ''}
  <h2>How fresh is this?</h2>
  <p>${app.fetchedAt ? `These orbits were collected ${span(Date.now() - app.fetchedAt)} ago${app.problem === 'offline' ? '. You’re offline, so this is the saved copy' : ''}.` : 'No orbits are loaded.'}
    Each satellite’s own page says when its orbit was last measured. The older an orbit is, the further off the position.
    Measured on this data: a day-old orbit is typically off by about 0.3 km for most low satellites and 5 km for Starlink,
    which steers often. After three days it is about 1 km and 20 km.</p>
  <p>Positions are estimates from public data. Do not use them for collision avoidance or anything safety related.</p>
  <h2>What you’re seeing</h2>
  <p>Positions come from the SGP4 model, turned with the Earth using sidereal time. Purpose follows CelesTrak’s own groups;
    where a satellite is in none of them it says “Not listed”.</p>
  <h2>Is it to scale?</h2>
  <p>Yes. In the Solar System and around other stars every size and every distance is in true proportion, so far-off planets
    shrink to dots with a name beside them. Satellites and spacecraft are the exception: their models are drawn far larger
    than life, or you could not see them.</p>
  <h2>Is it live?</h2>
  <p>Every position is worked out for the exact moment on the clock, and the page opens on the present second at normal speed.
    Real motion is slow: use + beside the clock to speed it up, and “Back to live” to return. A chosen country or place is
    always live. The Earth you see first is cloud-free NASA imagery with a real cloud picture over it, most of it taken
    on 29 July 2001, so it isn’t today’s weather. As you zoom in, sharper land and clouds load straight from NASA. Turn on “Latest Earth photo” in Options for NASA’s newest full
    day${app.globe.today ? `, ${new Date(app.globe.today + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''},
    clouds included. Each strip was taken around midday there. Near a pole in winter there is no daylight to take a picture
    in, so the usual one shows.</p>
  <h2>How does POV work?</h2>
  <p>It takes your location, the way your phone is turned, and its compass, and draws the sky that lies in that direction over
    the picture from its camera. All of it happens on your phone: nothing is sent or kept, unless you save a picture. Compasses
    are often 5 or 10° off, more near metal, so drag sideways to line the sky up with something you know, such as the Moon.
    Point it below the horizon to see through the Earth. Search for something, or have it open when you start, and an arrow
    shows which way to turn.</p>
  <h2>Are the stars and asteroids real?</h2>
  <p>Every star is. Seen from the Solar System they come from the Yale Bright Star Catalogue: everything the naked eye can
    see, with its true direction, brightness and colour. Zoom out and about 113,000 stars take over, each at its measured
    distance. A bigger dot only means a brighter star, and far out all are brightened alike so that they can be seen. The
    Milky Way behind them is NASA’s all-sky map, until you leave it.</p>
  <p>Every asteroid dot is a real one, but not all of them: about 40,000 of some 1.5 million known. The 2,855 brightest move
    on their own JPL orbits. The other 38,000 start from real positions on 23 October 2026 and are carried forward on circular
    paths. The dots are far larger than the asteroids.</p>
  <p>Moons keep the orbits Horizons gave, carried forward at a steady pace, so allow a few degrees. Our own Moon is far closer
    than that.</p>
  <h2>And the asteroids that pass us, and the missions?</h2>
  <p>Passing asteroids are NASA/JPL’s list of known ones coming within 7.5 million km, each on its real path. Few have been
    measured, so most sizes are judged from brightness and given as a range. Craft circling the Moon, Mars, Mercury and Ceres
    are drawn where NASA/JPL’s paths put them at the moment on the clock, and flights to the Moon are the paths really flown.
    Landing places are the published ones; “about” means the exact spot isn’t known. Some countries don’t publish where their
    craft are, so those are missing.</p>
  <h2>And the planets of other stars?</h2>
  <p>${app.stars.ready ? `All ${num(app.stars.planets)} confirmed planets in NASA’s Exoplanet Archive on ${new Date(app.stars.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} are listed` : 'Every confirmed planet in NASA’s Exoplanet Archive is listed'}.
    A few of their stars have no known distance and can’t be placed. Years and distances from the star are measured or worked
    out from each other. Only planets seen crossing their star have a measured size; other sizes are estimates from mass, and
    are marked. Star, planets and orbits are in true proportion. An orbit’s tilt is often unknown, orbits are drawn round, and
    how each planet looks is imagined, because nobody has seen one up close.</p>
  <h2>And the galaxies?</h2>
  <p>${app.gal.ready ? `All ${num(app.gal.count)} are real, and ${num(app.gal.named)} have a page.` : 'Every dot is a real galaxy.'}
    The nearer ones have measured distances. The rest are placed by how fast they move away, taking space to stretch 68 km/s
    for every 3.26 million light-years. Twenty-four are drawn from photographs, tilted back to face-on; the others from their
    type, size and tilt, with a made-up pattern. Our own Milky Way is a model: its arms follow measured distances on our side
    of the centre.</p>
  <p>The black hole’s size and the bending of light around it are worked out from its measured mass. Its glow is a model, and
    its colour a choice, because the only picture of it was made with radio waves. The ${SSTARS.length} stars that circle it
    move on their measured orbits.</p>
  <h2>And the nebulae, neutron stars and quasars?</h2>
  <p>All are real and stand at their published distances. Nebulae are drawn at their true size from everywhere, or as a dot
    when they are too small to show a shape. They are far brighter here than your eye would see them, as in any long
    photograph. Nebulae are built from photographs: from our side they match the picture. Nobody has seen their other sides,
    so they are drawn much the same all round. Colours are those of the photograph, which often stand for light the eye can’t
    see. Neutron stars, black holes and the gas round them are drawings made to the measured size, weight and spin. The far
    web is ${app.won.web ? num(app.won.web) : '600,000'} galaxies and quasars from the DESI survey, placed by redshift.</p>
  <h2>Keys</h2><ul>${[
    ['/', 'Search'],
    ['Arrows', 'Turn the view'],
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
    ['Esc', 'Close, go back, or clear the country'],
  ]
    .map(([k, v]) => `<li><kbd>${k}</kbd>${v}</li>`)
    .join('')}</ul>
  <h2>Can I use this data?</h2>
  <p>Yes. ${a('./api/', 'The data behind this site')} is there as plain CSV and JSON, with no key. Show each dataset’s credit and keep
    to its licence.</p>
  <h2>Credits</h2><ul>${credits()
    .map(([who, what]) => `<li>${who}${what}</li>`)
    .join('')}</ul>`;
  hold();
  d.showModal();
  (d.querySelector('.x') as HTMLElement).onclick = () => d.close();
  const add = d.querySelector<HTMLElement>('#a-install');
  if (add)
    add.onclick = () => {
      d.close();
      install();
    };
  d.onclick = (e) => {
    if (e.target === d) d.close();
  };
  d.onclose = release;
}
