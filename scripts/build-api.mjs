// Writes the open data API into the finished build: dist/api/v1 and a page about it, dist/api/index.html. Runs at the end of npm run build.
//   node scripts/build-api.mjs [OUT_DIR]        SITE_URL=https://… puts full addresses in the index
//
// The page itself uses its own packed files. These are the same facts in plain CSV and JSON, so the page can change without breaking anyone's code.
// Within v1, files and columns may be added but never renamed or removed. For that, start a v2 beside it.
import fs from 'node:fs';
import path from 'node:path';

const LIVE = process.env.LIVE_DIR ?? 'live',
  DAY = 86400,
  J2000 = 946728000,
  D = 180 / Math.PI;
const raw = (f) =>
    fs.readFileSync([LIVE, 'public'].map((d) => path.join(d, f)).find((p) => fs.existsSync(p)) ?? path.join(LIVE, f)),
  json = (f) => JSON.parse(raw(f).toString('utf8'));
const round = (v, n) => (v === null || v === undefined || v === '' ? null : +(+v).toFixed(n)),
  iso = (s) => new Date(s * 1000).toISOString().slice(0, 19) + 'Z';

// ---------- small tools ----------
/** Leap seconds. JPL counts in dynamical time, which runs 32.184 seconds plus these ahead of clocks. */
const LEAP =
  '1972-01 1972-07 1973-01 1974-01 1975-01 1976-01 1977-01 1978-01 1979-01 1980-01 1981-07 1982-07 1983-07 1985-07 1988-01 1990-01 1991-01 1992-07 1993-07 1994-07 1996-01 1997-07 1999-01 2006-01 2009-01 2012-07 2015-07 2017-01'
    .split(' ')
    .map((d, i) => [Date.parse(d + '-01T00:00:00Z') / 1000, 10 + i]);
export const unixFromTdb = (days) => {
  const t = days * DAY + J2000;
  let k = 10;
  for (const [at, n] of LEAP) if (t - 32.184 - n >= at) k = n;
  return t - 32.184 - k;
};
export const csv = (head, rows) =>
  [head, ...rows]
    .map((r) =>
      r
        .map((v) =>
          v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v),
        )
        .join(','),
    )
    .join('\n') + '\n';
const parse = (t) => {
  const [h, ...l] = t
    .trim()
    .split(/\r?\n/)
    .map((x) => x.split(','));
  return { head: h, rows: l };
};
/** Undo the page's packing: a direction in two numbers and a distance in one. Gives right ascension, declination and light-years. */
const CE = Math.cos(23.4392911 / D),
  SE = Math.sin(23.4392911 / D);
function place(u, j, d0, d1) {
  let x = (u[j] / 65535) * 2 - 1,
    z = (u[j + 1] / 65535) * 2 - 1;
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) {
    const a = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1),
      b = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
    x = a;
    z = b;
  }
  const L = Math.hypot(x, y, z),
    ex = x / L,
    ey = -z / L,
    ez = y / L,
    qy = ey * CE - ez * SE,
    qz = ey * SE + ez * CE;
  return { ra: (Math.atan2(qy, ex) * D + 360) % 360, de: Math.asin(qz) * D, ly: Math.exp(d0 + (u[j + 2] / 65535) * (d1 - d0)) };
}
const words = (b64) => new Uint16Array(Uint8Array.from(Buffer.from(b64, 'base64')).buffer),
  triples = (a, n = 3, k = 0) => Array.from({ length: a.length / n }, (_, i) => a.slice(n * i + k, n * i + k + 3));

// ---------- where it comes from, and on what terms ----------
const S = {
  celestrak: { name: 'CelesTrak', url: 'https://celestrak.org' },
  horizons: { name: 'NASA/JPL Horizons', url: 'https://ssd.jpl.nasa.gov/horizons/' },
  cad: { name: 'NASA/JPL close-approach table', url: 'https://cneos.jpl.nasa.gov/ca/' },
  sbdb: { name: 'NASA/JPL Small-Body Database', url: 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html' },
  archive: { name: 'NASA Exoplanet Archive', url: 'https://exoplanetarchive.ipac.caltech.edu' },
  oec: { name: 'Open Exoplanet Catalogue', url: 'https://github.com/OpenExoplanetCatalogue/open_exoplanet_catalogue' },
  hyg: { name: 'HYG Database v4.1', url: 'https://github.com/astronexus/HYG-Database' },
  d3: { name: 'd3-celestial', url: 'https://github.com/ofrohn/d3-celestial' },
  ngc: { name: 'OpenNGC', url: 'https://github.com/mattiaverga/OpenNGC' },
  mrs: { name: '2MASS Redshift Survey', url: 'https://doi.org/10.1088/0067-0049/199/2/26' },
  cf4: { name: 'Cosmicflows-4', url: 'https://doi.org/10.3847/1538-4357/ac94d8' },
  lvdb: { name: 'Local Volume Database', url: 'https://github.com/apace7/local_volume_database' },
  gibs: { name: 'NASA GIBS', url: 'https://www.earthdata.nasa.gov/gibs' },
};
const BYSA = {
  name: 'CC BY-SA 4.0',
  url: 'https://creativecommons.org/licenses/by-sa/4.0/',
  note: 'Credit the source, say what you changed, and share what you make from it under the same licence.',
};
const JPL = {
  name: null,
  url: null,
  note: 'NASA/JPL states no licence for this data. It publishes it openly. Credit NASA/JPL, and don’t suggest that NASA endorses your work.',
};
const ARCHIVE =
  'This research has made use of the NASA Exoplanet Archive, which is operated by the California Institute of Technology, under contract with the National Aeronautics and Space Administration under the Exoplanet Exploration Program.';
const FRAME = 'J2000 ecliptic axes: x towards the March equinox, z towards the north pole of the ecliptic';
const PATH = {
    time: 'Unix seconds, UTC',
    position: 'x, y, z for each time',
    velocity: 'x, y, z for each time, where known',
    center: 'What positions are measured from',
  },
  BETWEEN =
    'Points are thinned out where the path is smooth. Between two of them, use a cubic Hermite curve through the positions and velocities.';

/** Each one: what it is, its terms, what its columns mean, and how to write it. `make` gets a function that saves a file and notes it in the index. */
export const DATASETS = [
  {
    id: 'satellites',
    title: 'Active satellites',
    renewed: 'every 6 hours',
    sources: [S.celestrak],
    credit: 'Orbits and satellite catalogue: CelesTrak (Dr T.S. Kelso), celestrak.org',
    licence: {
      name: null,
      url: 'https://celestrak.org/usage-policy.php',
      note: 'CelesTrak states no licence and makes its data freely available. The orbits are measured by the US Space Force. Credit CelesTrak. If you need newer data, or a lot of it, get it from CelesTrak under its usage policy.',
    },
    about:
      'One row for each active satellite: its orbit as an OMM record, exactly as CelesTrak gives it, with its owner, launch date and groups added. Feed a row to any SGP4 library that reads OMM.',
    fields: {
      'OBJECT_NAME to MEAN_MOTION_DDOT':
        'The OMM record, unchanged. Angles in degrees, MEAN_MOTION in turns per day, EPOCH in UTC',
      NORAD_CAT_ID: 'Catalogue number. Some have six digits',
      OBJECT_TYPE: 'PAY is a satellite, R/B a rocket stage, DEB debris',
      OPS_STATUS_CODE: '+ working, P partly, B on standby, S spare, X extended mission',
      OWNER: 'CelesTrak’s code for the owner',
      LAUNCH_DATE: 'YYYY-MM-DD',
      GROUPS: 'CelesTrak’s groups it belongs to, separated by spaces',
    },
    make: (save) => {
      const a = parse(raw('data/active.csv').toString()),
        c = parse(raw('data/satcat.csv').toString()),
        g = json('data/groups.json'),
        of = new Map(),
        id = a.head.indexOf('NORAD_CAT_ID'),
        K = ['OBJECT_TYPE', 'OPS_STATUS_CODE', 'OWNER', 'LAUNCH_DATE'],
        at = K.map((k) => c.head.indexOf(k)),
        cat = new Map(c.rows.map((r) => [+r[c.head.indexOf('NORAD_CAT_ID')], at.map((i) => r[i])]));
      for (const [k, v] of Object.entries(g)) for (const n of v) of.set(n, [...(of.get(n) ?? []), k]);
      save(
        'satellites.csv',
        csv(
          [...a.head, ...K, 'GROUPS'],
          a.rows.map((r) => [...r, ...(cat.get(+r[id]) ?? K.map(() => '')), (of.get(+r[id]) ?? []).join(' ')]),
        ),
        a.rows.length,
      );
      return json('data/meta.json').orbits;
    },
  },
  {
    id: 'spacecraft',
    title: 'Spacecraft beyond the Earth',
    renewed: 'once a day',
    sources: [S.horizons],
    credit: 'Spacecraft paths: NASA/JPL Horizons',
    licence: JPL,
    about: `Voyager, Webb, Juno and others: their whole flight so far, and where they are expected to be for about two years ahead. ${BETWEEN}`,
    fields: {
      ...PATH,
      position: 'x, y, z in AU, for each time',
      velocity: 'x, y, z in AU per day, for each time. Missing for two finished missions',
      until: 'Last moment that JPL gives',
    },
    make: (save) => {
      const c = json('deep/craft.json').craft,
        list = c.map((x) => ({
          id: x.id,
          name: x.name,
          agency: x.agency,
          launched: x.launch,
          about: x.note,
          horizons_id: x.hid,
          from: iso(unixFromTdb(x.t[0])),
          until: iso(unixFromTdb(x.t[x.t.length - 1])),
          file: `spacecraft/${x.id}.json`,
        }));
      save('spacecraft/index.json', { data: list }, list.length);
      c.forEach((x, i) =>
        save(
          `spacecraft/${x.id}.json`,
          {
            ...list[i],
            file: undefined,
            center: 'Sun',
            frame: FRAME,
            time: x.t.map((t) => Math.round(unixFromTdb(t))),
            position: triples(x.p),
            ...(x.v ? { velocity: triples(x.v) } : {}),
          },
          x.t.length,
          true,
        ),
      );
      return c
        .map((x) => x.generated)
        .sort()
        .pop();
    },
  },
  {
    id: 'orbiters',
    title: 'Craft circling the Moon, Mars, Mercury and Ceres',
    renewed: 'once a day',
    sources: [S.horizons],
    credit: 'Orbiter paths: NASA/JPL Horizons',
    licence: JPL,
    about: `Their paths for the next couple of days, good to 0.6 km. ${BETWEEN}`,
    fields: { ...PATH, position: 'x, y, z in km, for each time', velocity: 'x, y, z in km/s, for each time' },
    make: (save) => {
      const o = json('deep/orbiters.json'),
        W = { lro: 'Moon', danuri: 'Moon', capstone: 'Moon', 'chandrayaan-2': 'Moon', bepicolombo: 'Mercury', dawn: 'Ceres' };
      tracks(save, 'orbiters', o.rows, (r) => W[r.id] ?? 'Mars');
      return o.generated;
    },
  },
  {
    id: 'moon-flights',
    title: 'Flights to the Moon',
    renewed: 'never, they are history',
    sources: [S.horizons],
    credit: 'Flight paths: NASA/JPL Horizons',
    licence: JPL,
    about: `The paths really flown by Artemis I and II, Chandrayaan-2 and 3, SLIM, Danuri and CAPSTONE, and Mangalyaan’s arrival at Mars. ${BETWEEN}`,
    fields: { ...PATH, position: 'x, y, z in km, for each time', velocity: 'x, y, z in km/s, for each time' },
    make: (save) => {
      tracks(save, 'moon-flights', json('deep/journeys.json').rows, (r) => (r.round === 'mars' ? 'Mars' : 'Earth'));
      return null;
    },
  },
  {
    id: 'moons',
    title: 'Moons of the planets',
    renewed: 'once a day',
    sources: [S.horizons],
    credit: 'Moon orbits: NASA/JPL Horizons',
    licence: JPL,
    about:
      'Orbits of 24 large moons at one moment. Carried forward on a plain ellipse they drift by a few degrees, so take a new copy now and then.',
    fields: {
      semi_major_axis_km: 'km',
      eccentricity: '',
      inclination_deg: 'To the ecliptic',
      ascending_node_deg: '',
      argument_of_periapsis_deg: '',
      mean_anomaly_deg: 'At the epoch',
      epoch: 'UTC',
    },
    make: (save) => {
      const m = json('deep/moons.json').moons,
        P = {
          Moon: 'Earth',
          Phobos: 'Mars',
          Deimos: 'Mars',
          Triton: 'Neptune',
          Nereid: 'Neptune',
          Proteus: 'Neptune',
          Charon: 'Pluto',
          Amalthea: 'Jupiter',
          Io: 'Jupiter',
          Europa: 'Jupiter',
          Ganymede: 'Jupiter',
          Callisto: 'Jupiter',
          Ariel: 'Uranus',
          Umbriel: 'Uranus',
          Titania: 'Uranus',
          Oberon: 'Uranus',
          Miranda: 'Uranus',
        },
        ep = (x) => iso(unixFromTdb(x.ep - 2451545));
      save(
        'moons.json',
        {
          frame: FRAME,
          data: Object.entries(m).map(([name, x]) => ({
            name,
            circles: P[name] ?? 'Saturn',
            semi_major_axis_km: round(x.a, 1),
            eccentricity: round(x.e, 7),
            inclination_deg: round(x.i, 5),
            ascending_node_deg: round(x.om, 5),
            argument_of_periapsis_deg: round(x.w, 5),
            mean_anomaly_deg: round(x.ma, 5),
            epoch: ep(x),
          })),
        },
        Object.keys(m).length,
      );
      return ep(Object.values(m)[0]);
    },
  },
  {
    id: 'close-approaches',
    title: 'Asteroids passing close to the Earth',
    renewed: 'once a day',
    sources: [S.cad, S.horizons],
    credit: 'Close approaches: NASA/JPL CNEOS and Horizons',
    licence: JPL,
    about: `Known asteroids coming within 7.5 million km in the next 60 days, and the great passes up to 2060, each with its path for four days either side. ${BETWEEN}`,
    fields: {
      id: 'JPL’s designation',
      closest_at: 'UTC',
      distance_km: 'From the centre of the Earth',
      nearest_possible_km: 'The nearest that the measurements allow',
      speed_km_s: 'As it passes',
      absolute_magnitude: 'Brightness, from which size is guessed',
      diameter_km: 'Only where it was measured',
      path: 'time in Unix seconds, position in km and velocity in km/s from the centre of the Earth',
    },
    make: (save) => {
      const c = json('deep/close.json');
      save(
        'close-approaches.json',
        {
          frame: FRAME,
          from: c.from,
          to: c.to,
          data: c.rows.map((r) => ({
            id: r.id,
            name: r.n,
            closest_at: iso(Math.round(r.t * DAY + J2000)),
            distance_km: r.km,
            nearest_possible_km: r.lo,
            speed_km_s: r.v,
            absolute_magnitude: r.H,
            diameter_km: r.D,
            path: r.pt
              ? { time: r.pt.map((t) => Math.round(t * DAY + J2000)), position: triples(r.pv, 6), velocity: triples(r.pv, 6, 3) }
              : null,
          })),
        },
        c.rows.length,
      );
      return c.generated;
    },
  },
  {
    id: 'asteroids',
    title: 'Bright asteroids',
    renewed: 'by hand',
    sources: [S.sbdb],
    credit: 'Asteroid orbits: NASA/JPL Small-Body Database',
    licence: JPL,
    about: 'Orbits of 2,855 of the brightest asteroids and dwarf planets.',
    fields: {
      class: 'JPL’s orbit class: MBA is the main belt',
      a_au: 'Semi-major axis',
      eccentricity: '',
      inclination_deg: 'To the ecliptic',
      ascending_node_deg: '',
      argument_of_perihelion_deg: '',
      mean_anomaly_deg: 'At the epoch',
      epoch_mjd: 'Modified Julian date, dynamical time',
      absolute_magnitude: '',
      diameter_km: 'Only where it was measured',
    },
    make: (save) => {
      const a = json('deep/asteroids.json');
      save(
        'asteroids.csv',
        csv(
          [
            'name',
            'class',
            'a_au',
            'eccentricity',
            'inclination_deg',
            'ascending_node_deg',
            'argument_of_perihelion_deg',
            'mean_anomaly_deg',
            'epoch_mjd',
            'absolute_magnitude',
            'diameter_km',
          ],
          a.data,
        ),
        a.data.length,
      );
      return null;
    },
  },
  {
    id: 'stars',
    title: 'Stars at their measured distance',
    renewed: 'once a week',
    sources: [S.hyg, S.archive],
    credit: 'Stars: HYG Database v4.1, David Nash, CC BY-SA 4.0, with planet hosts from the NASA Exoplanet Archive',
    licence: BYSA,
    about:
      'About 113,000 stars. The Sun is number 0 and not in the list. Numbers can change from week to week as stars with new planets join, so use names or HIP numbers to keep track.',
    fields: {
      id: 'Row number, brightest first. Used by exoplanets.csv and constellations.json of the same date',
      name: 'Best-known name',
      other_names: 'Separated by |',
      constellation: 'Three-letter code',
      spectral_type: '',
      hip: 'Hipparcos number',
      ra_deg: 'Right ascension, J2000, to about 0.003°',
      dec_deg: 'Declination, J2000, to about 0.003°',
      distance_ly: 'Light-years, to about 0.01%',
      magnitude: 'Brightness from the Earth',
      absolute_magnitude: 'Brightness from 32.6 light-years',
      color_index: 'B−V, to about 0.01. Stars without one have 0.65',
    },
    make: (save) => {
      const s = json('stars/stars.json'),
        n = new Map(json('stars/names.json').names.map((x) => [x[0], x])),
        u = words(s.b64),
        rows = [];
      for (let i = 1; i <= s.count; i++) {
        const j = 6 * (i - 1),
          p = place(u, j, s.d0, s.d1),
          M = (u[j + 3] - 20000) / 1000,
          x = n.get(i),
          hip = u[j + 4] | ((u[j + 5] & 255) << 16);
        rows.push([
          i,
          x?.[1][0] ?? '',
          x?.[1].slice(1).join('|') ?? '',
          x?.[3] ?? '',
          x?.[2] ?? '',
          hip || '',
          round(p.ra, 4),
          round(p.de, 4),
          +p.ly.toPrecision(6),
          round(M + 5 * Math.log10(p.ly / 32.6156378), 2),
          round(M, 2),
          round(((u[j + 5] >> 8) / 255) * 2.9 - 0.5, 2),
        ]);
      }
      save(
        'stars.csv',
        csv(
          [
            'id',
            'name',
            'other_names',
            'constellation',
            'spectral_type',
            'hip',
            'ra_deg',
            'dec_deg',
            'distance_ly',
            'magnitude',
            'absolute_magnitude',
            'color_index',
          ],
          rows,
        ),
        rows.length,
      );
      return json('stars/planets.json').updated;
    },
  },
  {
    id: 'constellations',
    title: 'Constellation figures',
    renewed: 'once a week',
    sources: [S.d3, S.hyg],
    credit: 'Constellation figures: d3-celestial, Olaf Frohn, BSD 3-Clause; stars: HYG Database v4.1, CC BY-SA 4.0',
    licence: { ...BYSA, note: `${BYSA.note} The figures are also under d3-celestial’s BSD 3-Clause licence.` },
    about: 'The lines that join each constellation’s stars.',
    fields: { lines: 'Pairs of star ids from stars.csv of the same date' },
    make: (save) => {
      const f = json('stars/figures.json').figures;
      save(
        'constellations.json',
        {
          data: f.map(([name, , seg]) => ({
            name,
            lines: Array.from({ length: seg.length / 2 }, (_, i) => [seg[2 * i], seg[2 * i + 1]]),
          })),
        },
        f.length,
      );
      return json('stars/planets.json').updated;
    },
  },
  {
    id: 'exoplanets',
    title: 'Planets of other stars',
    renewed: 'once a week',
    sources: [S.archive, S.oec],
    credit: ARCHIVE + ' Transit times and some star names: Open Exoplanet Catalogue, © 2012 Hanno Rein, MIT.',
    licence: {
      name: null,
      url: 'https://exoplanetarchive.ipac.caltech.edu/docs/acknowledge.html',
      note: 'NASA’s archive states no licence and asks for the acknowledgement given here as the credit. Transit times and some star names are under the MIT licence.',
    },
    about: 'Every confirmed planet in NASA’s archive.',
    fields: {
      star_id: 'Its star in stars.csv of the same date. Empty where the distance is unknown',
      worked_out: 'orbit or period, where one was worked out from the other',
      radius_earths: '',
      radius_measured: 'yes if it was seen crossing its star. Otherwise the radius is an estimate',
      mass_earths: '',
      mass_kind: 'measured, minimum or estimate',
      temperature_k: 'If it had no air',
      transit_at: 'UTC, a measured moment when it crossed its star',
      transit_period_days: 'To carry that moment forward',
    },
    make: (save) => {
      const p = json('stars/planets.json'),
        M = {
          T: 'transit',
          R: 'radial velocity',
          M: 'microlensing',
          I: 'imaging',
          V: 'transit timing',
          E: 'eclipse timing',
          A: 'astrometry',
          B: 'brightness changes',
          P: 'pulsar or pulsation timing',
          D: 'disc motion',
        },
        rows = p.systems.flatMap((s) =>
          s.p.map((q) => [
            q[0].startsWith(' ') ? s.n + q[0] : q[0],
            s.n,
            s.i > 0 ? s.i : '',
            q[1],
            M[q[2]] ?? '',
            p.facilities[q[3]],
            q[4],
            q[5],
            ['', 'orbit', 'period'][q[6]],
            q[7],
            q[7] === null ? '' : q[8] ? 'yes' : 'no',
            q[9],
            q[9] === null ? '' : ['estimate', 'measured', 'minimum'][q[10]],
            q[11],
            q[12] === null ? '' : iso(Math.round(unixFromTdb(q[12]))),
            q[13],
            s.ns,
            s.T,
            s.R,
            s.M,
            s.sp,
          ]),
        );
      save(
        'exoplanets.csv',
        csv(
          [
            'name',
            'star',
            'star_id',
            'discovered',
            'method',
            'facility',
            'period_days',
            'orbit_au',
            'worked_out',
            'radius_earths',
            'radius_measured',
            'mass_earths',
            'mass_kind',
            'temperature_k',
            'transit_at',
            'transit_period_days',
            'stars_in_system',
            'star_temperature_k',
            'star_radius_suns',
            'star_mass_suns',
            'star_type',
          ],
          rows,
        ),
        rows.length,
      );
      return p.updated;
    },
  },
  {
    id: 'galaxies',
    title: 'Galaxies',
    renewed: 'by hand',
    sources: [S.ngc, S.mrs, S.cf4, S.lvdb],
    credit:
      'Galaxies: OpenNGC (Mattia Verga, CC BY-SA 4.0), 2MASS Redshift Survey (Huchra et al. 2012), Cosmicflows-4 (Tully et al. 2023), Local Volume Database (Andrew Pace)',
    licence: BYSA,
    about:
      '46,780 galaxies in three dimensions. The first 10,852 have names, sizes and types; the rest only a place and a brightness.',
    fields: {
      name: 'Catalogue name',
      common_name: '',
      messier: '',
      other_names: '',
      type: 'As catalogued',
      constellation: 'Three-letter code',
      ra_deg: 'J2000, to about 0.003°',
      dec_deg: 'J2000, to about 0.003°',
      distance_ly: 'Light-years',
      distance_from:
        'measured, group (measured for its group), virgo (placed in the Virgo Cluster) or redshift (from its speed, at 68 km/s per megaparsec)',
      radius_ly: 'Only where it was measured',
      log_luminosity: 'Light given off, as a power of ten of the Sun’s. In infrared where that was measured, otherwise visible',
      magnitude: 'Brightness from the Earth',
    },
    make: (save) => {
      const g = json('galaxies/galaxies.json'),
        u = words(g.b64),
        H = { m: 'measured', g: 'group', c: 'virgo', v: 'redshift' },
        rows = [];
      for (let i = 0; i < g.count; i++) {
        const p = place(u, 4 * i, g.d0, g.d1),
          r = g.rows[i];
        rows.push([
          r?.[0] ?? '',
          r?.[1] ?? '',
          r?.[2] ?? '',
          r?.[3] ?? '',
          r?.[4] ?? '',
          r?.[13] ?? '',
          round(p.ra, 4),
          round(p.de, 4),
          +p.ly.toPrecision(4),
          r ? (H[r[10]] ?? '') : 'redshift',
          r?.[6] ?? '',
          u[4 * i + 3] === 26214 && r && r[12] === null ? '' : round(3 + (u[4 * i + 3] / 65535) * 10, 2),
          r?.[12] ?? '',
        ]);
      }
      save(
        'galaxies.csv',
        csv(
          [
            'name',
            'common_name',
            'messier',
            'other_names',
            'type',
            'constellation',
            'ra_deg',
            'dec_deg',
            'distance_ly',
            'distance_from',
            'radius_ly',
            'log_luminosity',
            'magnitude',
          ],
          rows,
        ),
        rows.length,
      );
      return null;
    },
  },
  {
    id: 'earth',
    title: 'The Earth yesterday, from space',
    renewed: 'once a day',
    sources: [S.gibs],
    credit:
      'We acknowledge the use of imagery provided by services from NASA’s Global Imagery Browse Services (GIBS), part of NASA’s Earth Science Data and Information System (ESDIS).',
    licence: {
      name: null,
      url: 'https://www.earthdata.nasa.gov/learn/use-data/data-use-policy',
      note: 'NASA puts no restrictions on the use of this data and asks to be credited.',
    },
    about:
      'The whole Earth on one day, clouds included, put together from two satellites, NOAA-20 and NOAA-21. Longitude runs left to right from 180° west, latitude from the north pole down. Black means no daylight.',
    fields: { date: 'The day it shows, UTC' },
    make: (save) => {
      const t = json('tex/today.json'),
        im = [4, 8].map((k) => ({ file: `earth/latest-${k}k.webp`, width: 1024 * k, height: 512 * k }));
      save('earth/latest.json', { date: t.date, images: im }, 1);
      for (const k of [4, 8]) save(`earth/latest-${k}k.webp`, raw(`tex/today-${k}k.webp`), null);
      return t.date;
    },
  },
];
function tracks(save, id, rows, center) {
  const list = rows.map((r) => ({
    id: r.id,
    center: center(r),
    from: iso(Math.round(r.pt[0] * DAY + J2000)),
    until: iso(Math.round(r.pt[r.pt.length - 1] * DAY + J2000)),
    file: `${id}/${r.id}.json`,
  }));
  save(`${id}/index.json`, { data: list }, list.length);
  rows.forEach((r, i) =>
    save(
      `${id}/${r.id}.json`,
      {
        ...list[i],
        file: undefined,
        frame: FRAME,
        time: r.pt.map((t) => round(t * DAY + J2000, 1)),
        position: triples(r.pv, 6),
        velocity: triples(r.pv, 6, 3),
      },
      r.pt.length,
      true,
    ),
  );
}

// ---------- writing ----------
export function build({ out = 'dist', site = process.env.SITE_URL ?? '', log = console.log } = {}) {
  const dir = path.join(out, 'api/v1'),
    base = site ? site.replace(/\/+$/, '') + '/api/v1/' : '',
    full = (f) => base + f,
    index = [],
    left = [];
  fs.rmSync(path.join(out, 'api'), { recursive: true, force: true });
  for (const d of DATASETS) {
    const files = [],
      parts = [],
      kept = [],
      save = (f, body, rows, part) => kept.push([f, body, rows, part]);
    try {
      const made = d.make(save),
        updated = made ? new Date(made).toISOString().replace(/\.\d+Z$/, 'Z') : null;
      for (const [f, body, rows, part] of kept) {
        const t =
          Buffer.isBuffer(body) || typeof body === 'string'
            ? body
            : JSON.stringify({
                title: d.title,
                source: d.sources.map((s) => s.name).join(', '),
                credit: d.credit,
                licence: d.licence.name ?? d.licence.note,
                updated,
                ...body,
              });
        fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
        fs.writeFileSync(path.join(dir, f), t);
        (part ? parts : files).push({
          url: full(f),
          format: path.extname(f).slice(1),
          bytes: Buffer.byteLength(t),
          ...(rows === null ? {} : { rows }),
        });
      }
      index.push({
        id: d.id,
        title: d.title,
        about: d.about,
        updated,
        renewed: d.renewed,
        files,
        ...(parts.length ? { more_files: { count: parts.length, listed_in: files[0].url } } : {}),
        sources: d.sources,
        credit: d.credit,
        licence: d.licence,
        fields: d.fields,
      });
    } catch (e) {
      left.push(d.id);
      log(`${process.env.GITHUB_ACTIONS ? '::warning::' : ''}API: ${d.title} left out (${e.message.split('\n')[0]})`);
    }
  }
  const built = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'index.json'),
    JSON.stringify(
      {
        name: 'Overhead open data',
        version: 1,
        built,
        docs: site ? site.replace(/\/+$/, '') + '/api/' : '../',
        terms:
          'No key and no sign-up. Show each dataset’s credit and keep to its licence. Overhead adds no conditions of its own and gives no warranty. Not for collision avoidance or anything safety related.',
        licences: full('LICENSES.txt'),
        files_are_relative_to: base || 'this file',
        datasets: index,
      },
      null,
      1,
    ),
  );
  fs.writeFileSync(path.join(dir, 'LICENSES.txt'), licences(index));
  fs.writeFileSync(path.join(out, 'api/index.html'), page(index, base));
  const font = 'node_modules/@fontsource-variable/anek-latin/files/anek-latin-latin-wght-normal.woff2';
  if (fs.existsSync(font)) fs.copyFileSync(font, path.join(out, 'api/anek-latin.woff2'));
  log(`API: ${index.length} datasets in ${path.join(out, 'api/v1')}`);
  return { index, left };
}
const licences = (list) => `Overhead open data: whose it is, and on what terms

${list
  .map(
    (d) => `${d.title}  (${d.id})
  From:    ${d.sources.map((s) => `${s.name}, ${s.url}`).join('\n           ')}
  Credit:  ${d.credit}
  Licence: ${d.licence.name ? `${d.licence.name}, ${d.licence.url}` : `none stated${d.licence.url ? `, see ${d.licence.url}` : ''}`}
           ${d.licence.note}
`,
  )
  .join('\n')}
What was changed: orbits joined with owners and groups; spacecraft paths thinned out and given in UTC; star and galaxy positions rounded; planet hosts added to the stars; two satellite pictures of each day combined into one.

------------------------------------------------------------------------
Open Exoplanet Catalogue (transit times and some star names in exoplanets.csv and stars.csv). MIT licence.

Copyright (C) 2012 Hanno Rein

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

------------------------------------------------------------------------
d3-celestial (constellation figures in constellations.json). BSD 3-Clause licence.

${raw('deep/LICENSE.txt')
  .toString('utf8')
  .replace(/^[\s\S]*?(?=Copyright \(c\) 2015)/, '')
  .trim()}
`;
function page(list, base) {
  const e = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    size = (b) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1e3))} KB` : `${(b / 1e6).toFixed(1)} MB`),
    day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
    rel = (u) => 'v1/' + (base ? u.slice(base.length) : u),
    root = base || 'https://YOUR-SITE/api/v1/';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Overhead open data</title><meta name="description" content="Satellites, spacecraft, asteroids, stars, planets and galaxies as plain CSV and JSON. No key.">
<style>@font-face{font-family:Anek;src:url(anek-latin.woff2) format('woff2');font-weight:100 800;font-display:swap}
:root{color-scheme:dark;--bg:#04070f;--ink:#e8eefa;--ink2:#a9b7ce;--line:rgba(152,182,232,.17);--accent:#8fbcff}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink2);font:400 16px/1.55 Anek,'Segoe UI',system-ui,sans-serif}main{max-width:760px;margin:0 auto;padding:40px 20px 80px}
h1,h2,h3{color:var(--ink);font-weight:500;line-height:1.2;margin:0}h1{font-size:37px;font-weight:250;margin:34px 0 14px}h2{font-size:26px;font-weight:250;margin:48px 0 14px}h3{font-size:18px}.home{display:inline-flex;align-items:center;gap:10px;font-size:18px;color:var(--ink);text-decoration:none}.home svg{width:26px;height:26px;fill:none;stroke:var(--accent);stroke-width:2.4;stroke-linecap:round}.home circle{fill:#fff;stroke:none}p{margin:8px 0}a{color:var(--ink);text-decoration-color:rgba(152,182,232,.34);text-underline-offset:3px}a:hover,summary:hover{color:var(--accent)}a:focus-visible,summary:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:4px}
pre{overflow:auto;margin:14px 0;padding:14px 0;border-block:1px solid var(--line);color:var(--ink);font:14px/1.55 ui-monospace,Menlo,Consolas,monospace}code{font:.9em ui-monospace,Menlo,Consolas,monospace;color:var(--ink);overflow-wrap:anywhere}
section{border-top:1px solid var(--line);padding:24px 0 20px}dl{display:grid;grid-template-columns:88px 1fr;gap:6px 14px;margin:14px 0 0;font-size:15px}dt{color:var(--ink)}dd{margin:0;overflow-wrap:anywhere}summary{cursor:pointer;color:var(--ink);padding:10px 0;min-height:44px}details dl{grid-template-columns:minmax(120px,230px) 1fr;margin:0 0 8px}details dt{font:13.5px/1.65 ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
@media(max-width:560px){dl,details dl{grid-template-columns:1fr;gap:0}dd{margin-bottom:10px}}</style></head><body><main>
<a class="home" href="../"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 23a12 12 0 0 1 24 0"/><circle cx="21.5" cy="7.5" r="2.4"/></svg>Overhead</a>
<h1>Open data</h1>
<p>The data behind this site, as plain CSV and JSON. No key, no sign-up, and any website may read it.</p>
<p>In return, show each dataset’s credit and keep to its licence. Both are listed below, in <a href="v1/index.json">index.json</a> and in <a href="v1/LICENSES.txt">LICENSES.txt</a>.</p>
<pre tabindex="0">const root = '${e(root)}';
const { data } = await (await fetch(root + 'close-approaches.json')).json();
console.log(data[0].name, data[0].closest_at, data[0].distance_km);</pre>
<p>Files are renewed on a schedule, so keep your copy for a few hours instead of asking every time. Within v1 nothing is renamed or removed. An empty cell or null means the value isn’t known. Don’t use any of it for collision avoidance or anything safety related.</p>
<h2>Datasets</h2>
${list
  .map(
    (d) =>
      `<section id="${d.id}"><h3>${e(d.title)}</h3><p>${e(d.about)}</p><dl><dt>Files</dt><dd>${d.files.map((f) => `<a href="${e(rel(f.url))}">${e(rel(f.url).slice(3))}</a> (${size(f.bytes)}${f.rows > 1 ? `, ${f.rows.toLocaleString('en-GB')} ${f.url.endsWith('index.json') ? 'listed, one file each' : 'rows'}` : ''})`).join('<br>')}</dd><dt>Updated</dt><dd>${d.updated ? `${day(d.updated)}, renewed ${e(d.renewed)}` : `Renewed ${e(d.renewed)}`}</dd><dt>From</dt><dd>${d.sources.map((s) => `<a href="${e(s.url)}">${e(s.name)}</a>`).join(', ')}</dd><dt>Credit</dt><dd>${e(d.credit)}</dd><dt>Licence</dt><dd>${d.licence.name ? `<a href="${e(d.licence.url)}">${e(d.licence.name)}</a>. ` : ''}${e(d.licence.note)}${!d.licence.name && d.licence.url ? ` <a href="${e(d.licence.url)}">Their terms</a>` : ''}</dd></dl><details><summary>What the fields mean</summary><dl>${Object.entries(
        d.fields,
      )
        .map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v) || '&nbsp;'}</dd>`)
        .join('')}</dl></details></section>`,
  )
  .join('\n')}
<h2>Not here</h2><p>Nebulae, star clusters and their pictures come under many different licences, so they are not part of this. Each picture’s maker and licence is in <a href="../wonders/LICENSE.txt">this list</a>.</p>
</main></body></html>`;
}
if (import.meta.url === `file://${process.argv[1]}`) build({ out: process.argv[2] ?? 'dist' });
