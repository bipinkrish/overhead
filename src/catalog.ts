/** What a satellite is for, who owns it, and how its orbit is classed. Everything here is derived from CelesTrak fields. */
export interface Purpose {
  id: string;
  name: string;
  color: string;
  groups: string[];
}

/** Purpose follows CelesTrak's own group pages. Order matters: the first match wins, most specific first. */
export const PURPOSES: Purpose[] = [
  { id: 'stations', name: 'Space stations', color: '#fffaf0', groups: ['stations'] },
  { id: 'navigation', name: 'Navigation', color: '#4fc2ae', groups: ['gnss', 'sbas', 'nnss', 'musson'] },
  { id: 'internet', name: 'Internet', color: '#8db9ee', groups: ['starlink', 'oneweb', 'kuiper', 'qianfan', 'hulianwang'] },
  {
    id: 'earth',
    name: 'Earth and weather',
    color: '#e0e58c',
    groups: ['weather', 'resource', 'planet', 'spire', 'dmc', 'goes', 'sarsat', 'argos'],
  },
  { id: 'science', name: 'Science', color: '#8d6bd6', groups: ['science', 'geodetic'] },
  {
    id: 'comms',
    name: 'Communications',
    color: '#dd8c38',
    groups: [
      'geo',
      'intelsat',
      'ses',
      'eutelsat',
      'telesat',
      'iridium-NEXT',
      'orbcomm',
      'globalstar',
      'x-comm',
      'other-comm',
      'tdrss',
      'amateur',
      'satnogs',
    ],
  },
  {
    id: 'tech',
    name: 'Technology and other',
    color: '#d9607c',
    groups: ['engineering', 'education', 'military', 'radar', 'cubesat'],
  },
  { id: 'none', name: 'Not listed', color: '#74839c', groups: [] },
];
export const GROUPS = PURPOSES.flatMap((p) => p.groups);

/** Constellations read from the catalogue name. The group file can lag behind new launches, the name does not. */
export const CONSTELLATIONS: [string, RegExp, string?][] = [
  ['Starlink', /^STARLINK/, 'internet'],
  ['OneWeb', /^ONEWEB/, 'internet'],
  ['Kuiper', /^KUIPER|^LEO-?\d/, 'internet'],
  ['Qianfan', /^QIANFAN/, 'internet'],
  ['Hulianwang', /^HULIANWANG/, 'internet'],
  ['Iridium', /^IRIDIUM/, 'comms'],
  ['Globalstar', /^GLOBALSTAR/, 'comms'],
  ['Orbcomm', /^ORBCOMM/, 'comms'],
  ['Intelsat', /^INTELSAT/, 'comms'],
  ['O3b', /^O3B/, 'comms'],
  ['GPS', /^GPS |^NAVSTAR/, 'navigation'],
  ['GLONASS', /^COSMOS.*\((7|8)\d\d[A-Z]?\)$|GLONASS/, 'navigation'],
  ['Galileo', /^GSAT0\d{3}/, 'navigation'],
  ['BeiDou', /^BEIDOU/, 'navigation'],
  ['NavIC', /^IRNSS|^NVS-/, 'navigation'],
  ['Planet', /^FLOCK|^SKYSAT|^PELICAN|^TANAGER/, 'earth'],
  ['Spire', /^LEMUR/, 'earth'],
  ['Sentinel', /^SENTINEL/, 'earth'],
  ['Jilin', /^JILIN/],
  ['Yaogan', /^YAOGAN/],
  ['ICEYE', /^ICEYE/],
  ['Cartosat', /^CARTOSAT/, 'earth'],
];

/** What people call them, where the catalogue says something else. */
export const ALSO: Record<number, string> = {
  25544: 'International Space Station',
  48274: 'Tiangong, Chinese Space Station',
  20580: 'Hubble Space Telescope',
};

export const STATUS: Record<string, string> = {
  '+': 'Operational',
  P: 'Partly operational',
  B: 'Standby',
  S: 'Spare',
  X: 'Extended mission',
  '-': 'Not operational',
  D: 'Decayed',
  '?': 'Unknown',
};
export const OBJECT_TYPE: Record<string, string> = { PAY: 'Satellite', 'R/B': 'Rocket body', DEB: 'Debris', UNK: 'Unknown' };
export const ORBITS = ['LEO', 'MEO', 'GEO', 'HEO'] as const;
export const ORBIT_NAME: Record<string, string> = {
  LEO: 'Low',
  MEO: 'Medium',
  GEO: 'Geosynchronous',
  HEO: 'Highly elliptical or higher',
};

/** CelesTrak SATCAT source codes. */
export const OWNERS: Record<string, string> = Object.fromEntries(
  `AB|Arabsat;ABS|Asia Broadcast Satellite;AC|AsiaSat;ALG|Algeria;ANG|Angola;ARGN|Argentina;ARM|Armenia;ASRA|Austria;AUS|Australia;AZER|Azerbaijan;BEL|Belgium;BELA|Belarus;BERM|Bermuda;BGD|Bangladesh;BHR|Bahrain;BHUT|Bhutan;BOL|Bolivia;BRAZ|Brazil;BUL|Bulgaria;BWA|Botswana;CA|Canada;CHBZ|China and Brazil;CHLE|Chile;CIS|Russia and former USSR;COL|Colombia;CRI|Costa Rica;CZCH|Czechia;DEN|Denmark;DJI|Djibouti;ECU|Ecuador;EGYP|Egypt;ESA|European Space Agency;EST|Estonia;ETH|Ethiopia;EUME|EUMETSAT;EUTE|Eutelsat;FGER|France and Germany;FIN|Finland;FR|France;FRIT|France and Italy;GER|Germany;GHA|Ghana;GLOB|Globalstar;GREC|Greece;GRSA|Greece and Saudi Arabia;GUAT|Guatemala;HRV|Croatia;HUN|Hungary;IM|Inmarsat;IND|India;INDO|Indonesia;IRAN|Iran;IRAQ|Iraq;IRID|Iridium;IRL|Ireland;ISRA|Israel;ISRO|ISRO;ISS|International Space Station;IT|Italy;ITSO|Intelsat;JOR|Jordan;JPN|Japan;KAZ|Kazakhstan;KEN|Kenya;KWT|Kuwait;LAOS|Laos;LTU|Lithuania;LUXE|Luxembourg;MA|Morocco;MALA|Malaysia;MCO|Monaco;MDA|Moldova;MEX|Mexico;MMR|Myanmar;MNE|Montenegro;MNG|Mongolia;MUS|Mauritius;NATO|NATO;NETH|Netherlands;NICO|New ICO;NIG|Nigeria;NKOR|North Korea;NOR|Norway;NPL|Nepal;NZ|New Zealand;O3B|O3b Networks;OMAN|Oman;ORB|ORBCOMM;PAKI|Pakistan;PERU|Peru;POL|Poland;POR|Portugal;PRC|China;PRES|China and ESA;PRY|Paraguay;QAT|Qatar;RASC|RascomStar-QAF;ROC|Taiwan;ROM|Romania;RP|Philippines;RWA|Rwanda;SAFR|South Africa;SAUD|Saudi Arabia;SDN|Sudan;SEN|Senegal;SES|SES;SGJP|Singapore and Japan;SING|Singapore;SKOR|South Korea;SLB|Solomon Islands;SPN|Spain;SRI|Sri Lanka;STCT|Singapore and Taiwan;SVK|Slovakia;SVN|Slovenia;SWED|Sweden;SWTZ|Switzerland;TBD|To be determined;THAI|Thailand;TMMC|Turkmenistan and Monaco;TUN|Tunisia;TURK|Türkiye;UAE|United Arab Emirates;UK|United Kingdom;UKR|Ukraine;UNK|Unknown;URY|Uruguay;US|United States;USBZ|United States and Brazil;VAT|Vatican City;VENZ|Venezuela;VTNM|Vietnam;ZWE|Zimbabwe`
    .split(';')
    .map((r) => r.split('|')),
);

/** NASA models that match a catalogued spacecraft. Everything else uses a representative model. */
export const NASA_MODELS: Record<number, string> = {
  25544: 'iss',
  20580: 'hubble',
  27424: 'aqua',
  28376: 'aura',
  39084: 'landsat8',
  39574: 'gpm',
  37849: 'npp',
  33053: 'fermi',
  28485: 'swift',
  25867: 'chandra',
  40059: 'oco2',
  43613: 'icesat2',
  46984: 'sentinel6',
  36395: 'sdo',
  43435: 'tess',
  40482: 'mms',
  40483: 'mms',
  40484: 'mms',
  40485: 'mms',
  29479: 'hinode',
  30580: 'themis',
  30797: 'themis',
  30798: 'themis',
};

export interface Sat {
  i: number;
  id: number;
  name: string;
  cospar: string;
  epoch: number;
  inc: number;
  ecc: number;
  period: number;
  perigee: number;
  apogee: number;
  omm: Record<string, any>;
  purpose: number;
  constel: string;
  orbit: string;
  owner: string;
  launch: string;
  year: number;
  status: string;
  type: string;
  bright: boolean;
  key: string;
  docked: string[];
}

export function classify(period: number, e: number): string {
  if (e >= 0.25) return 'HEO';
  if (period < 128) return 'LEO';
  if (period < 1400) return 'MEO';
  return period <= 1500 ? 'GEO' : 'HEO';
}

export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/),
    head = lines[0].split(',');
  const out: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const l = lines[i];
    if (!l) continue;
    const c = l.includes('"')
      ? [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'))
      : l.split(',');
    const o: Record<string, string> = {};
    for (let k = 0; k < head.length; k++) o[head[k]] = c[k] ?? '';
    out.push(o);
  }
  return out;
}

/** Satellites too new for the list, from scripts/fetch-new.mjs. Their orbits are no good after a few days. */
export interface Newest {
  made: string;
  rows: Record<string, any>[];
}
/** The list with those added that it doesn't have yet. */
export function withNewest(gp: Record<string, string>[], text: string, now: number): Record<string, any>[] {
  let n: Newest;
  try {
    n = JSON.parse(text);
  } catch {
    return gp; // no such file
  }
  if (!(now - Date.parse(n?.made) < 5 * 864e5) || !Array.isArray(n.rows)) return gp;
  const have = new Set(gp.map((r) => r.OBJECT_NAME));
  return [...gp, ...n.rows.filter((r) => !have.has(r.OBJECT_NAME))];
}

const MU = 398600.4418;
export function buildSats(
  gp: Record<string, any>[],
  satcat: Map<number, Record<string, string>>,
  groups: Record<string, number[]>,
): Sat[] {
  const by = new Map<number, number>();
  for (let p = PURPOSES.length - 1; p >= 0; p--)
    for (const g of PURPOSES[p].groups) for (const id of groups[g] ?? []) by.set(id, p);
  const bright = new Set(groups.visual ?? []),
    none = PURPOSES.length - 1;
  const pid = (id: string) => PURPOSES.findIndex((p) => p.id === id);
  const out: Sat[] = [],
    have = new Set(gp.map((r) => +r.NORAD_CAT_ID)),
    guests = new Map<number, string[]>();
  for (const r of gp) {
    const id = +r.NORAD_CAT_ID,
      n = +r.MEAN_MOTION,
      e = +r.ECCENTRICITY;
    if (!id || !n || !r.EPOCH) continue;
    const host = +(satcat.get(id)?.ORBIT_CENTER ?? 0),
      dock = satcat.get(id)?.ORBIT_TYPE === 'DOC';
    if (dock && host && have.has(host)) {
      guests.set(host, [...(guests.get(host) ?? []), r.OBJECT_NAME]);
      continue;
    } // docked to something already listed
    const omm: Record<string, any> = {};
    for (const k in r) omm[k] = /^(OBJECT_|EPOCH$|CLASS)/.test(k) ? r[k] : +r[k];
    const con = CONSTELLATIONS.find((c) => c[1].test(r.OBJECT_NAME)),
      a = Math.cbrt(MU / ((n * 2 * Math.PI) / 86400) ** 2),
      sc = satcat.get(id),
      period = 1440 / n;
    const launch = sc?.LAUNCH_DATE ?? '';
    out.push({
      i: out.length,
      id,
      name: r.OBJECT_NAME,
      cospar: r.OBJECT_ID,
      epoch: Date.parse(r.EPOCH.replace(/Z?$/, 'Z')),
      inc: +r.INCLINATION,
      ecc: e,
      period,
      perigee: a * (1 - e) - 6378.137,
      apogee: a * (1 + e) - 6378.137,
      omm,
      purpose: by.get(id) ?? (con?.[2] ? pid(con[2]) : none),
      constel: con?.[0] ?? '',
      orbit: classify(period, e),
      owner: sc?.OWNER ?? '',
      launch,
      year: launch ? +launch.slice(0, 4) : 0,
      status: sc?.OPS_STATUS_CODE ?? '',
      type: sc?.OBJECT_TYPE ?? '',
      bright: bright.has(id),
      key: `${r.OBJECT_NAME} ${id} ${r.OBJECT_ID} ${ALSO[id] ?? ''}`.toLowerCase(),
      docked: [],
    });
  }
  for (const s of out) s.docked = guests.get(s.id) ?? [];
  return out;
}
