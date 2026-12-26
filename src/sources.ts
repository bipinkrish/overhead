/** Where each thing in the app comes from. The end of every page links to the sources of what is on it, and About lists them all. */
import { esc } from './dom.ts';
import type { Galaxy } from './galaxies.ts';
import type { Craft } from './landers.ts';
import type { Mission } from './missions.ts';
import type { Voyage } from './voyages.ts';
import type { Site } from './wonders.ts';

/** A name and an address. */
export type Source = readonly [name: string, url: string];
const doi = (id: string) => `https://doi.org/${id}`,
  wiki = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`,
  sheet = (id: string) => `https://nssdc.gsfc.nasa.gov/planetary/factsheet/${id}fact.html`,
  pia = (id: string): Source => ['NASA’s map', `https://photojournal.jpl.nasa.gov/catalog/${id}`];

export const S = {
  artifacts: ['NASA NSSDCA', 'https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_artifact_impacts.html'],
  astronomy: ['Astronomy Engine', 'https://github.com/cosinekitty/astronomy'],
  atnf: ['ATNF Pulsar Catalogue', 'https://www.atnf.csiro.au/research/pulsar/psrcat/'],
  aurora: ['NOAA Space Weather Prediction Center', 'https://www.swpc.noaa.gov/products/aurora-30-minute-forecast'],
  black: ['Black Marble', 'https://earthobservatory.nasa.gov/features/NightLights'],
  celestia: ['Celestia', 'https://github.com/CelestiaProject/CelestiaContent'],
  celestrak: ['CelesTrak', 'https://celestrak.org'],
  close: ['NASA/JPL close approaches', 'https://cneos.jpl.nasa.gov/ca/'],
  desi: ['DESI Data Release 1', 'https://data.desi.lbl.gov/doc/releases/dr1/'],
  eht: ['Event Horizon Telescope', doi('10.3847/2041-8213/ac6674')],
  exo: ['NASA Exoplanet Archive', 'https://exoplanetarchive.ipac.caltech.edu/'],
  figures: ['d3-celestial', 'https://github.com/ofrohn/d3-celestial'],
  flows: ['Cosmicflows-4', doi('10.3847/1538-4357/ac94d8')],
  gcat: ['Jonathan McDowell’s catalogue', 'https://planet4589.org/space/gcat'],
  gibs: ['NASA GIBS', 'https://earthdata.nasa.gov/gibs'],
  gillessen: ['Gillessen and others 2017', doi('10.3847/1538-4357/aa5c41')],
  globe: ['Globe at Night', 'https://globeatnight.org'],
  gravity: ['GRAVITY Collaboration', doi('10.1051/0004-6361/202142465')],
  horizons: ['NASA/JPL Horizons', 'https://ssd.jpl.nasa.gov/horizons/'],
  hirise: ['HiRISE', 'https://www.uahirise.org/dtm/'],
  hyg: ['HYG Database', 'https://www.astronexus.com/hyg'],
  imo: ['International Meteor Organization', 'https://www.imo.net'],
  landings: ['Wikipedia’s list of landings', wiki('List of landings on extraterrestrial bodies')],
  launches: ['Launch Library 2', 'https://thespacedevs.com/llapi'],
  lroc: ['NASA/GSFC/Arizona State University', 'https://www.lroc.asu.edu'],
  lvdb: ['Local Volume Database', 'https://github.com/apace7/local_volume_database'],
  mars: ['NASA Mars Trek', 'https://trek.nasa.gov/mars/'],
  marsHeights: ['USGS Astrogeology', 'https://astrogeology.usgs.gov/search/map/mars_mgs_mola_mex_hrsc_blended_dem_global_200m'],
  meteo: ['Open-Meteo', 'https://open-meteo.com'],
  murray: ['Murray Lab, Caltech', 'https://murray-lab.caltech.edu/CTX/'],
  models: ['NASA 3D Resources', 'https://github.com/nasa/NASA-3D-Resources'],
  moon: ['NASA CGI Moon Kit', 'https://svs.gsfc.nasa.gov/4720'],
  moonTrek: ['Moon Trek', 'https://trek.nasa.gov/moon/'],
  moons: ['NASA/JPL moons', 'https://ssd.jpl.nasa.gov/sats/phys_par/'],
  naturalEarth: ['Natural Earth', 'https://www.naturalearthdata.com'],
  nasaImages: ['NASA Image and Video Library', 'https://images.nasa.gov'],
  oec: ['Open Exoplanet Catalogue', 'https://github.com/OpenExoplanetCatalogue/open_exoplanet_catalogue'],
  openngc: ['OpenNGC', 'https://github.com/mattiaverga/OpenNGC'],
  probes: ['Wikipedia’s list of probes', wiki('List of Solar System probes')],
  planck: ['Planck map', 'https://images.nasa.gov/details/PIA16873'],
  redshifts: ['2MASS Redshift Survey', doi('10.1088/0067-0049/199/2/26')],
  reid: ['Reid and others 2019', doi('10.3847/1538-4357/ab4a11')],
  s301: ['Abd El Dayem and others 2026', 'https://arxiv.org/abs/2607.12664'],
  s2: ['GRAVITY Collaboration 2019', doi('10.1051/0004-6361/201935656')],
  skyMap: ['NASA SVS Deep Star Maps', 'https://svs.gsfc.nasa.gov/4851'],
  spacex: ['SpaceX', 'https://api.starlink.com/public-files/ephemerides/MANIFEST.txt'],
  stellarium: ['Stellarium', 'https://github.com/Stellarium/stellarium'],
  structures: ['Wikipedia’s list of structures', wiki('List of largest cosmic structures')],
  textures: ['Solar System Scope', 'https://www.solarsystemscope.com/textures/'],
  ucc: ['Unified Cluster Catalogue', 'https://ucc.ar'],
  web: ['Cosmic Web Atlas', 'https://github.com/pandakingpunc/cosmic-web-atlas'],
} satisfies Record<string, Source>;

export const link = ([name, url]: Source, text = name) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
/** The line of links at the end of a page. */
export function sourceLine(l: readonly Source[]): string {
  const once = [...new Map(l.map((s) => [s[1], s])).values()];
  return once.length ? `${once.length > 1 ? 'Sources' : 'Source'}: ${once.map((s) => link(s)).join(', ')}` : '';
}

/** Pages that are always made from the same things, by their key in the panel. */
export const PAGES: Record<string, Source[]> = {
  whole: [S.celestrak, S.spacex, S.gibs],
  mainearth: [S.celestrak, S.spacex, S.gibs],
  maincountry: [S.celestrak, S.spacex, S.naturalEarth],
  mainplace: [S.celestrak, S.spacex, S.naturalEarth],
  filters: [S.celestrak],
  noplace: [S.naturalEarth],
  planets0: [S.astronomy],
  planets: [S.astronomy],
  trains0: [S.celestrak, S.spacex],
  trains: [S.celestrak, S.spacex],
  guide: [S.celestrak, S.astronomy, S.imo, S.launches],
  meteors: [['International Meteor Organization’s calendar', 'https://www.imo.net/files/meteor-shower/cal2027.pdf'], S.astronomy],
  eclipses: [S.astronomy],
  aurora: [S.aurora],
  launches: [S.launches],
  seen: [S.celestrak, S.astronomy],
  birthday: [S.astronomy, S.hyg],
  dark: [S.globe, S.black, S.naturalEarth],
  space: [S.horizons, S.close],
  passes: [S.close],
  missions: [S.gcat, S.probes],
  stars: [S.hyg, S.exo, S.figures],
  galaxies: [S.openngc, S.redshifts, S.flows, S.lvdb],
  mw: [S.reid, S.gravity, S.skyMap],
  sights: [S.nasaImages, S.stellarium, S.ucc, S.atnf, S.lvdb],
  all: [S.desi, S.web, S.planck, S.structures],
  hole: [S.gravity, S.gillessen, S.eht],
};

export const ofSatellite = (s: { id: number }, nasaModel: boolean): Source[] => [
  s.id < 1e8 ? ['CelesTrak’s record', `https://celestrak.org/satcat/table-satcat.php?CATNR=${s.id}`] : S.spacex,
  ...(nasaModel ? [S.models] : []),
];
export const ofAsteroid = (id: string): Source[] => [
  ['NASA/JPL’s record', `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=${encodeURIComponent(id)}`],
  S.close,
];
const horizons = (id: string): Source => [
  'NASA/JPL Horizons',
  `https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND='${id}'&OBJ_DATA='YES'&MAKE_EPHEM='NO'`,
];
export const ofCraft = (c: { hid: string }, nasaModel: boolean): Source[] => [horizons(c.hid), ...(nasaModel ? [S.models] : [])];

/** Whose map each world wears, where it isn't Solar System Scope's. */
const MAPS: Record<string, Source[]> = {
  earth: [S.gibs, S.textures],
  moon: [S.moon, S.moonTrek],
  mars: [S.textures, S.mars, S.marsHeights],
  pluto: [pia('PIA11707')],
  charon: [pia('PIA19866')],
  ceres: [pia('PIA20354')],
  vesta: [S.stellarium],
  europa: [S.stellarium],
  callisto: [S.stellarium],
  io: [S.celestia],
  ganymede: [S.celestia],
  ariel: [S.celestia],
  miranda: [S.celestia],
  titania: [S.celestia],
  oberon: [S.celestia],
  phobos: [S.models],
  deimos: [S.models],
  umbriel: [S.models],
  mimas: [pia('PIA18437')],
  enceladus: [pia('PIA18435')],
  tethys: [pia('PIA18439')],
  dione: [pia('PIA18434')],
  rhea: [pia('PIA18438')],
  iapetus: [pia('PIA18436')],
  titan: [pia('PIA19658')],
  triton: [pia('PIA18668')],
};
export function ofWorld(b: { id: string; name: string; kind: string; tex?: string }): Source[] {
  const facts: Source =
    b.kind === 'moon' && b.id !== 'moon'
      ? S.moons
      : b.id === 'ceres' || b.id === 'vesta'
        ? ['NASA’s asteroid facts', sheet('asteroid')]
        : [`NASA’s ${b.name} facts`, sheet(b.id)];
  return [facts, ...(MAPS[b.id] ?? (b.tex || b.id === 'sun' ? [S.textures] : []))];
}

/** Each mission's page: its number in NASA's catalogue, which now holds American ones only, or the title of its Wikipedia article. */
const RECORD: Record<string, string> = {
  'apollo-11': '1969-059C',
  'apollo-12': '1969-099C',
  'apollo-14': '1971-008C',
  'apollo-15': '1971-063C',
  'apollo-16': '1972-031C',
  'apollo-17': '1972-096C',
  'artemis-1': '2022-156A',
  'artemis-2': '2026-069A',
  'blue-ghost-1': '2025-010A',
  capstone: '2022-070A',
  curiosity: '2011-070A',
  dawn: '2007-043A',
  grail: '2011-046A',
  insight: '2018-042A',
  ladee: '2013-047A',
  lcross: '2009-031B',
  lro: '2009-031A',
  'lunar-prospector': '1998-001A',
  'mars-odyssey': '2001-013A',
  'mars-reconnaissance-orbiter': '2005-029A',
  messenger: '2004-030A',
  opportunity: '2003-032A',
  pathfinder: '1996-068A',
  perseverance: '2020-052A',
  phoenix: '2007-034A',
  'pioneer-venus-day': '1978-078G',
  'ranger-7': '1964-041A',
  'ranger-8': '1965-010A',
  'ranger-9': '1965-023A',
  spirit: '2003-027A',
  'surveyor-1': '1966-045A',
  'surveyor-3': '1967-035A',
  'surveyor-5': '1967-084A',
  'surveyor-6': '1967-112A',
  'surveyor-7': '1968-001A',
  'viking-1': '1975-075C',
  'viking-2': '1975-083C',
  akatsuki: 'Akatsuki (spacecraft)',
  'change-1': "Chang'e 1",
  'change-3': "Chang'e 3",
  'change-4': "Chang'e 4",
  'change-5': "Chang'e 5",
  'change-6': "Chang'e 6",
  'galileo-probe': 'Galileo (spacecraft)',
  'hakuto-r-1': 'Hakuto-R Mission 1',
  'hakuto-r-2': 'Hakuto-R Mission 2',
  hiten: 'Hiten (spacecraft)',
  hope: 'Emirates Mars Mission',
  huygens: 'Huygens (spacecraft)',
  'im-1': 'IM-1',
  'im-2': 'IM-2',
  kaguya: 'SELENE',
  'luna-17': 'Luna 17',
  'luna-21': 'Luna 21',
  mangalyaan: 'Mars Orbiter Mission',
  schiaparelli: 'Schiaparelli EDM',
  slim: 'Smart Lander for Investigating Moon',
  'vikram-2': 'Chandrayaan-2',
  zhurong: 'Zhurong (rover)',
};
export function missionRecord(m: { id: string; n: string }): Source {
  const r = RECORD[m.id] ?? m.n;
  return /^\d{4}-/.test(r)
    ? ['NASA’s record', `https://nssdc.gsfc.nasa.gov/nmc/spacecraft/display.action?id=${r}`]
    : ['Wikipedia', wiki(r)];
}
export const ofVoyage = (v: Pick<Voyage, 'wiki'>): Source[] => [...(v.wiki ? [['Wikipedia', wiki(v.wiki)] as const] : []), S.gcat];
const apollo = (n: number): Source => ['Arizona State University’s path', `https://data.lroc.im-ldi.com/lroc/view_rdr/SHAPEFILE_APOLLO_${n}`],
  notebook: Source = ['Washington University’s path', 'https://an.rsl.wustl.edu/apollo/data/userguide/map.htm'],
  mer: Source = ['Washington University’s path', 'https://an.rsl.wustl.edu/mera/AN/pages/mer/mer_traverse.htm'],
  now = (id: string): Source => ['NASA’s path', `https://science.nasa.gov/mission/${id}/location-map/`];
/** Who measured the path that each rover, buggy or astronaut took. */
export const PATH_FROM: Record<string, Source> = {
  'apollo-11': apollo(11),
  'apollo-12': apollo(12),
  'apollo-14': apollo(14),
  'apollo-15': notebook,
  'apollo-16': notebook,
  'apollo-17': notebook,
  'luna-17': [
    'MIIGAiK’s path map',
    'https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/Lunar/Lunokhod-1_traverse_map_Luna_17.pdf',
  ],
  'luna-21': ['Karachevtseva and others’ path map', doi('10.1016/j.icarus.2016.05.021')],
  'chandrayaan-3': ['Philip Stooke’s path map', 'https://www.hou.usra.edu/meetings/lpsc2025/pdf/1025.pdf'],
  spirit: mer,
  opportunity: mer,
  zhurong: ['azmth.space’s path', 'https://azmth.space/mars/data'],
  curiosity: now('msl-curiosity'),
  perseverance: now('mars-2020-perseverance'),
};
/** Pragyan's middle stretch comes from ISRO's own map. */
export const TURNS: Source = ['ISRO’s path map', 'https://www.currentscience.ac.in/Volumes/128/06/0558.pdf'];
/** `craft`: what stands on its ground, where that has been measured close up. */
export function ofMission(m: Mission, craft?: Craft): Source[] {
  const at = m.site ? (m.at === 'moon' ? [S.artifacts] : m.at === 'venus' || m.at === 'mars' ? [S.landings] : []) : [],
    ground = !craft
      ? []
      : [
          ...(m.at === 'moon' ? [S.lroc] : [S.hirise, S.marsHeights]),
          ...(!craft.ours ? [S.models] : m.at === 'mars' ? [S.murray] : []), // the later sites on Mars have their wide photograph from there
        ];
  return [
    missionRecord(m),
    ...(PATH_FROM[m.id] ? [PATH_FROM[m.id]] : []),
    ...(m.id === 'chandrayaan-3' ? [TURNS] : []),
    ...(m.trip || m.k === 'orbit' ? [S.horizons] : []),
    ...(craft ? [] : at),
    ...ground,
  ];
}
export const ofMissions = (at: string): Source[] =>
  at === 'moon' ? [S.artifacts, S.landings, S.horizons, S.gcat] : at === 'sun' ? [S.horizons, S.gcat] : [S.landings, S.horizons, S.gcat];

/** `host` is the name that the archive files a star's planets under. */
export const ofStar = (host?: string): Source[] => [
  S.hyg,
  ...(host ? [['NASA Exoplanet Archive', `${S.exo[1]}overview/${encodeURIComponent(host)}`] as const] : []),
];
export const ofGalaxy = (g: Pick<Galaxy, 'dw' | 'how'>, photo: boolean): Source[] => [
  ...(g.dw ? [S.lvdb] : [S.openngc, g.how === 'm' || g.how === 'g' ? S.flows : S.redshifts]),
  ...(photo ? [S.stellarium] : []),
];
/** Pictures that came straight from who made them. The others came by way of Stellarium. */
const PICTURE: Record<string, string> = {
  helix: 'PIA18164',
  ring: 'PIA14443',
  catseye: 'GSFC_20171208_Archive_e002155',
  southernring: 'southern_ring_nebula',
  spiralplanetary: 'GSFC_20171208_Archive_e001578',
  bubble: 'GSFC_20171208_Archive_e000383',
  cliffs: 'carina_nebula',
  crab: 'PIA03606',
  casa: 'PIA03519',
  tycho: 'PIA11435',
  kepler: 'PIA06907',
  sn1987a: 'stsci-h-p1708c-m-2000x2000',
};
/** Wikipedia articles that go by another name than ours. */
const ARTICLE: Record<string, string> = {
  butterfly: 'NGC 6302',
  cliffs: 'NGC 3324',
  hyades: 'Hyades (star cluster)',
  first: 'PSR B1919+21',
  heaviest: 'PSR J0952−0607',
  magnetar: 'SGR 1806−20',
  fastest: 'PSR J1748−2446ad',
  elgordo: 'El Gordo (galaxy cluster)',
  earendel: 'Earendel (astronomical object)',
  sealemon: 'Trifid Nebula',
  ghidorah: 'List of largest cosmic structures',
};
export function ofSite(s: Pick<Site, 'id' | 'n' | 'k' | 'pic'>): Source[] {
  const from = { o: S.ucc, g: S.lvdb, p: S.atnf } as Partial<Record<Site['k'], Source>>,
    pic: Source[] = !s.pic
      ? []
      : s.pic === 'sealemon'
        ? [['ESA/Hubble’s picture', 'https://esahubble.org/images/heic2608a/']]
        : PICTURE[s.pic]
          ? [['NASA’s picture', `https://images.nasa.gov/details/${PICTURE[s.pic]}`]]
          : [['Stellarium’s picture', S.stellarium[1]]];
  return [...pic, ...(from[s.k] ? [from[s.k]!] : []), ['Wikipedia', wiki(ARTICLE[s.id] ?? s.n.replaceAll('’', "'"))]];
}
export const ofOrbit = (n: string): Source[] => (n === 'S2' ? [S.s2] : n === 'S301' ? [S.s301] : [S.gillessen]);
