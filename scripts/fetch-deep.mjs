// Saves spacecraft paths and moon orbits from JPL Horizons as small static files in live/deep.
// Run by scripts/refresh.mjs once a day, or by hand: node scripts/fetch-deep.mjs. One request at a time, never from a browser.
import fs from 'node:fs';
import path from 'node:path';

/** Search word for the Horizons lookup, and what to say about each craft. The ID and date range always come from Horizons. */
export const CRAFT = [
  ['voyager-1', 'Voyager 1', '-31', 'NASA', '1977-09-05', 'Interstellar space, past the heliopause since 2012'],
  ['voyager-2', 'Voyager 2', '-32', 'NASA', '1977-08-20', 'Interstellar space, past the heliopause since 2018'],
  ['webb', 'James Webb', '-170', 'NASA, ESA, CSA', '2021-12-25', 'Observing from near the Sun–Earth L2 point'],
  ['new-horizons', 'New Horizons', '-98', 'NASA', '2006-01-19', 'Outbound through the Kuiper belt after passing Pluto in 2015'],
  ['juno', 'Juno', '-61', 'NASA', '2011-08-05', 'Orbiting Jupiter since 2016'],
  ['juice', 'JUICE', '-28', 'ESA', '2023-04-14', 'On its way to Jupiter’s icy moons'],
  ['europa-clipper', 'Europa Clipper', '-159', 'NASA', '2024-10-14', 'On its way to Jupiter’s moon Europa'],
  [
    'parker-solar-probe',
    'Parker Solar Probe',
    '-96',
    'NASA',
    '2018-08-12',
    'Diving repeatedly through the Sun’s outer atmosphere',
  ],
  [
    'aditya-l1',
    'Aditya-L1',
    '-156',
    'ISRO',
    '2023-09-02',
    'India’s first Sun observatory, looping round a point 1.5 million km towards the Sun',
  ],
  [
    'solar-orbiter',
    'Solar Orbiter',
    '-144',
    'ESA, NASA',
    '2020-02-10',
    'Taking the closest pictures ever made of the Sun, and tilting its path to see the poles',
  ],
  ['stereo-a', 'STEREO-A', '-234', 'NASA', '2006-10-26', 'Watching the Sun from along the Earth’s own path'],
  ['soho', 'SOHO', '-21', 'ESA, NASA', '1995-12-02', 'Watching the Sun from near the Sun–Earth L1 point since 1996'],
  ['wind', 'Wind', '-8', 'NASA', '1994-11-01', 'Measuring the stream of particles from the Sun, near the L1 point'],
  ['ace', 'ACE', '-92', 'NASA', '1997-08-25', 'Tasting particles from the Sun and beyond, near the L1 point'],
  ['dscovr', 'DSCOVR', '-78', 'NOAA, NASA', '2015-02-11', 'Near the L1 point, always facing the daylight side of the Earth'],
  ['imap', 'IMAP', '-43', 'NASA', '2025-09-24', 'Mapping the edge of the Sun’s bubble from near the L1 point'],
  [
    'carruthers',
    'Carruthers',
    '-171',
    'NASA',
    '2025-09-24',
    'Photographing the glow of the Earth’s outermost air from near the L1 point',
  ],
  ['euclid', 'Euclid', '-680', 'ESA', '2023-07-01', 'Mapping galaxies and dark matter from near the L2 point'],
  ['roman', 'Roman', '-211', 'NASA', '2026-08-30', 'A new wide-view space telescope, near the L2 point'],
  ['lucy', 'Lucy', '-49', 'NASA', '2021-10-16', 'On its way to the asteroids that share Jupiter’s path'],
  ['psyche', 'Psyche', '-255', 'NASA', '2023-10-13', 'On its way to the metal-rich asteroid Psyche'],
  ['hera', 'Hera', '-91', 'ESA', '2024-10-07', 'Sent to inspect the asteroid that NASA’s DART hit in 2022'],
  [
    'osiris-apex',
    'OSIRIS-APEX',
    '-64',
    'NASA',
    '2016-09-08',
    'Brought home pieces of the asteroid Bennu. Now on its way to Apophis',
  ],
  [
    'hayabusa-2',
    'Hayabusa2',
    '-37',
    'JAXA',
    '2014-12-03',
    'Brought home pieces of the asteroid Ryugu. Now on its way to a smaller one',
  ],
  ['mmx', 'MMX', '-239', 'JAXA', '2026-10-19', 'On its way to fetch a piece of Mars’s moon Phobos'],
  ['pioneer-10', 'Pioneer 10', '-23', 'NASA', '1972-03-03', 'Silent since 2003. Its path is a prediction'],
  ['pioneer-11', 'Pioneer 11', '-24', 'NASA', '1973-04-06', 'Silent since 1995. Its path is a prediction'],
  ['cassini', 'Cassini', '-82', 'NASA, ESA, ASI', '1997-10-15', 'Entered Saturn’s atmosphere to end its mission'],
  ['galileo', 'Galileo', '-77', 'NASA', '1989-10-18', 'Entered Jupiter’s atmosphere to end its mission'],
];
/** How often to ask, how far in AU the saved curve may stray from the answer, and for craft that only loop near the Earth how many days back to keep. */
const FINE = {
  juno: ['3h', 2e-5],
  'parker-solar-probe': ['3h', 1e-5],
  juice: ['12h', 4e-6],
  'europa-clipper': ['12h', 4e-6],
  'new-horizons': ['1d', 1e-5],
  webb: ['1d', 1e-6],
  'aditya-l1': ['1d', 1e-6],
  roman: ['12h', 1e-6],
  euclid: ['1d', 1e-6],
  soho: ['1d', 1e-6, 900],
  wind: ['12h', 1e-6, 900],
  ace: ['1d', 1e-6, 900],
  dscovr: ['12h', 1e-6, 900],
  'stereo-a': ['2d', 5e-6, 2200],
  imap: ['12h', 1e-6],
  carruthers: ['12h', 1e-6],
  'solar-orbiter': ['12h', 5e-6],
  lucy: ['1d', 5e-6],
  hera: ['1d', 5e-6],
  mmx: ['12h', 2e-6],
  'osiris-apex': ['1d', 5e-6],
  'hayabusa-2': ['1d', 5e-6],
};
/** Position between two rows of time, place and speed. `day` is how many of the speed's time units fit in a day. */
const between = (a, b, t, day) => {
  const h = (b[0] - a[0]) * day,
    s = (t - a[0]) / (b[0] - a[0]),
    s2 = s * s,
    s3 = s2 * s;
  return [1, 2, 3].map(
    (k) => (2 * s3 - 3 * s2 + 1) * a[k] + (s3 - 2 * s2 + s) * h * a[k + 3] + (3 * s2 - 2 * s3) * b[k] + (s3 - s2) * h * b[k + 3],
  );
};
/** Drop every row the curve doesn't need, keeping it within `tol` of all of them. */
export function thin(r, tol, day = 1) {
  const out = [r[0]];
  let i = 0;
  while (i < r.length - 1) {
    let j = i + 1,
      step = 1;
    const ok = (e) => {
      for (let k = i + 1; k < e; k++) {
        const p = between(r[i], r[e], r[k][0], day);
        if (Math.hypot(p[0] - r[k][1], p[1] - r[k][2], p[2] - r[k][3]) > tol) return false;
      }
      return true;
    };
    while (j + step < r.length && ok(j + step)) {
      j += step;
      step *= 2;
    }
    while (step > 1) {
      step >>= 1;
      if (j + step < r.length && ok(j + step)) j += step;
    }
    out.push(r[j]);
    i = j;
  }
  return out;
}
/** Craft circling the Moon or Mars. Some go round in two hours, so their paths are saved every few minutes, measured from the world they circle. */
const ORBITERS = [
  ['chandrayaan-2', '-152', 301],
  ['lro', '-85', 301],
  ['danuri', '-155', 301],
  ['capstone', '-1176', 301],
  ['mars-reconnaissance-orbiter', '-74', 499],
  ['mars-odyssey', '-53', 499],
  ['mars-express', '-41', 499],
  ['maven', '-202', 499],
  ['trace-gas-orbiter', '-143', 499],
  ['hope', '-62', 499],
  ['bepicolombo', '-121', 199],
  ['dawn', '-203', 2000001],
];
const MOONS = {
  Moon: [301, 399],
  Phobos: [401, 499],
  Deimos: [402, 499],
  Amalthea: [505, 599],
  Io: [501, 599],
  Europa: [502, 599],
  Ganymede: [503, 599],
  Callisto: [504, 599],
  Mimas: [601, 699],
  Enceladus: [602, 699],
  Tethys: [603, 699],
  Dione: [604, 699],
  Rhea: [605, 699],
  Titan: [606, 699],
  Iapetus: [608, 699],
  Ariel: [701, 799],
  Umbriel: [702, 799],
  Titania: [703, 799],
  Oberon: [704, 799],
  Miranda: [705, 799],
  Triton: [801, 899],
  Nereid: [802, 899],
  Proteus: [808, 899],
  Charon: [901, 999],
};
/** JPL counts in dynamical time, 69.184 seconds ahead of clocks. */
const J2000 = 2451545,
  DAY = 86400e3,
  TDB = 69.184 / 86400,
  jd = (ms) => ms / DAY + 2440587.5,
  iso = (j) => new Date((j - 2440587.5) * DAY).toISOString().slice(0, 16).replace('T', ' ');
const MON = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const when = (s) => {
  const m = s.match(/A\.D\. (\d{4})-([A-Z]{3})-(\d{2}) (\d{2}):(\d{2})/i);
  return m ? jd(Date.UTC(+m[1], MON.indexOf(m[2].toUpperCase()), +m[3], +m[4], +m[5])) : null;
};
export const table = (t) => {
  const a = t.indexOf('$$SOE'),
    b = t.indexOf('$$EOE');
  return a < 0
    ? []
    : t
        .slice(a + 5, b)
        .trim()
        .split('\n')
        .map((l) => l.split(',').map((x) => x.trim()));
};

export async function run({
  dir = 'live/deep',
  api = 'https://ssd.jpl.nasa.gov/api',
  get = fetch,
  now = Date.now(),
  wait = 1000,
  log = console.log,
  moons = true,
  orbiters = 2.2,
} = {}) {
  const N = jd(now),
    nap = () => new Promise((k) => setTimeout(k, wait)),
    f = (n) => path.join(dir, n),
    old = (n, d) => {
      try {
        return JSON.parse(fs.readFileSync(f(n), 'utf8'));
      } catch {
        return d;
      }
    };
  const ask = async (p, q) => {
    const r = await get(`${api}/${p}?${new URLSearchParams(q)}`);
    if (r.status !== 200) throw new Error(`Horizons answered ${r.status}`);
    const t = await r.text();
    await nap();
    return t;
  };
  const vectors = (id, a, b, step, more = {}) =>
    ask('horizons.api', {
      format: 'text',
      COMMAND: `'${id}'`,
      OBJ_DATA: 'NO',
      MAKE_EPHEM: 'YES',
      EPHEM_TYPE: 'VECTORS',
      CENTER: "'500@10'",
      REF_PLANE: 'ECLIPTIC',
      REF_SYSTEM: 'ICRF',
      OUT_UNITS: 'AU-D',
      VEC_TABLE: "'1'",
      CSV_FORMAT: 'YES',
      START_TIME: `'${iso(a)}'`,
      STOP_TIME: `'${iso(b)}'`,
      STEP_SIZE: `'${step}'`,
      ...more,
    });
  /** Horizons says so when a span runs past its data. Move the edge to the date it names and ask once more. */
  const span = async (id, a, b, step, more) => {
    for (let k = 0; k < 3; k++) {
      const t = await vectors(id, a, b, step, more),
        rows = table(t);
      if (rows.length) return { rows, a, b };
      const pr = t.match(/No ephemeris for target.*?prior to (A\.D\. [^\n]*)/s),
        af = t.match(/No ephemeris for target.*?after (A\.D\. [^\n]*)/s);
      if (pr) a = when(pr[1]) + 0.01;
      else if (af) b = when(af[1]) - 0.01;
      else return null;
      if (!(b > a)) return null;
    }
    return null;
  };
  fs.mkdirSync(dir, { recursive: true });
  const before = old('craft.json', { craft: [] }),
    out = [];
  try {
    for (const [id, name, word, agency, launch, note] of CRAFT) {
      const keep = before.craft.find((c) => c.id === id),
        done = keep && keep.end < N - J2000 - 30;
      if (done && ['cassini', 'galileo'].includes(id)) {
        out.push(keep);
        continue;
      } // these missions are over and their files are final
      const look = JSON.parse(await ask('horizons_lookup.api', { sstr: word, group: 'sct' })),
        hit = (look.result ?? []).find((r) => String(r.spkid) === word) ?? (Number(word) ? { spkid: word } : look.result?.[0]); // a few are known by number only
      if (!hit) {
        log(`${name}: not in Horizons, left out`);
        continue;
      }
      const [step, tol, back = 1e6] = FINE[id] ?? ['2d', 1e-5],
        had = keep?.v && keep.hid === String(hit.spkid) ? keep : null,
        old2 = had?.t
          .map((t, i) => [t + J2000, ...had.p.slice(3 * i, 3 * i + 3), ...had.v.slice(3 * i, 3 * i + 3)])
          .filter((r) => r[0] < N - 20 && r[0] > N - back); // the past is already saved
      const long = await span(hit.spkid, old2?.length ? N - 20 : Math.max(N - back, jd(Date.parse(launch))), N + 800, step, {
        VEC_TABLE: "'2'",
      });
      if (!long) {
        log(`${name}: no path, left out`);
        if (keep) out.push(keep);
        continue;
      }
      if (long.b < N - 1 && !['cassini', 'galileo'].includes(id) && agency === 'ISRO') {
        log(`${name}: data ends ${iso(long.b)}, not current, left out`);
        continue;
      }
      const m = new Map(
          [...(old2 ?? []), ...long.rows.map((r) => [+r[0], ...r.slice(2, 8).map(Number)])].map((r) => [r[0].toFixed(4), r]),
        ),
        all = [...m.values()].sort((x, y) => x[0] - y[0]),
        rows = thin(all, tol);
      out.push({
        id,
        name,
        hid: String(hit.spkid),
        agency,
        launch,
        note,
        generated: new Date(now).toISOString().slice(0, 10),
        end: +(long.b - J2000).toFixed(3),
        t: rows.map((r) => +(r[0] - J2000).toFixed(4)),
        p: rows.flatMap((r) => r.slice(1, 4).map((k) => +k.toFixed(8))),
        v: rows.flatMap((r) => r.slice(4).map((k) => +k.toFixed(8))),
      });
      log(`${name}: ${rows.length} of ${all.length} points to ${iso(long.b)}`);
    }
    fs.writeFileSync(
      f('craft.json'),
      JSON.stringify({
        source: 'NASA/JPL Horizons',
        frame: 'Heliocentric ecliptic J2000, AU and AU per day; t is days since J2000',
        craft: out,
      }),
    );
    if (orbiters) {
      const rows = [];
      for (const [id, spk, c] of ORBITERS) {
        const v = await span(spk, N - 0.3, N + orbiters, '10m', { CENTER: `'500@${c}'`, OUT_UNITS: 'KM-S', VEC_TABLE: "'2'" });
        if (!v || v.b < N + 0.2) {
          log(`${id}: no path for today, left out`);
          continue;
        }
        const r = thin(
          v.rows.map((x) => [+x[0], ...x.slice(2, 8).map(Number)]),
          0.6,
          86400,
        );
        rows.push({
          id,
          pt: r.map((x) => +(x[0] - TDB - J2000).toFixed(6)),
          pv: r.flatMap((x) => [...x.slice(1, 4).map((k) => +k.toFixed(1)), ...x.slice(4).map((k) => +k.toFixed(5))]),
        });
        log(`${id}: ${r.length} points`);
      }
      fs.writeFileSync(
        f('orbiters.json'),
        JSON.stringify({ source: 'NASA/JPL Horizons', generated: new Date(now).toISOString(), rows }),
      );
    }
    if (moons) {
      const m = old('moons.json', { moons: {} });
      for (const [n, [id, c]] of Object.entries(MOONS)) {
        const t = await ask('horizons.api', {
            format: 'text',
            COMMAND: `'${id}'`,
            OBJ_DATA: 'NO',
            MAKE_EPHEM: 'YES',
            EPHEM_TYPE: 'ELEMENTS',
            CENTER: `'500@${c}'`,
            REF_PLANE: 'ECLIPTIC',
            OUT_UNITS: 'KM-D',
            CSV_FORMAT: 'YES',
            START_TIME: `'${iso(N)}'`,
            STOP_TIME: `'${iso(N + 1)}'`,
            STEP_SIZE: "'1d'",
          }),
          r = table(t)[0];
        if (!r) continue;
        const v = r.map(Number);
        m.moons[n] = { a: v[11], e: v[2], i: v[4], om: v[5], w: v[6], ma: v[9], ep: v[0] };
      } // JDTDB, date, EC, QR, IN, OM, W, Tp, N, MA, TA, A
      m.source = 'NASA/JPL Horizons osculating elements, ecliptic J2000, planet-centred';
      fs.writeFileSync(f('moons.json'), JSON.stringify(m));
      log('moons updated');
    }
    return true;
  } catch (e) {
    log(`stopped: ${e.message}. The files already saved stay in use.`);
    return false;
  }
}
// --days=12 saves the craft round the Moon and Mars for longer, for a copy that nothing refreshes.
if (import.meta.url === `file://${process.argv[1]}`)
  await run({ orbiters: +(process.argv.find((a) => a.startsWith('--days='))?.slice(7) ?? 2.2) });
