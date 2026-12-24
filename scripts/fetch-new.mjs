// Starlink satellites too new for CelesTrak's list. SpaceX publishes where each of its satellites will be over the next three days, one
// file each, days before they are in the catalogue. This fits an ordinary orbit to each file and saves them in the same form as the rest, in
// live/data/new.json. Run by scripts/refresh.mjs, or by hand: node scripts/fetch-new.mjs
import fs from 'node:fs';
import path from 'node:path';
import { Rotation_EQJ_EQD, SiderealTime } from 'astronomy-engine';
import { gstime, json2satrec, sgp4 } from 'satellite.js';

const ROOT = 'https://api.starlink.com/public-files/ephemerides/',
  TAU = 2 * Math.PI,
  R2D = 360 / TAU,
  MU = 398600.8, // km3/s2, as SGP4 has it
  /** SpaceX gives a satellite a number like this until it has one in the catalogue. */
  TEMP = /^MEME_(\d{9})_(STARLINK-\d+)_/,
  /** Four launches at once is more than has ever happened. Anything longer means the names have changed. */
  MOST = 120;
export const HEAD =
  'OBJECT_NAME,OBJECT_ID,EPOCH,MEAN_MOTION,ECCENTRICITY,INCLINATION,RA_OF_ASC_NODE,ARG_OF_PERICENTER,MEAN_ANOMALY,EPHEMERIS_TYPE,CLASSIFICATION_TYPE,NORAD_CAT_ID,ELEMENT_SET_NO,REV_AT_EPOCH,BSTAR,MEAN_MOTION_DOT,MEAN_MOTION_DDOT';

/** The path in a file: time in ms, position in km, velocity in km/s, against the stars of the year 2000. */
export function readPath(text) {
  const out = [];
  for (const m of text.matchAll(/^(\d{4})(\d{3})(\d\d)(\d\d)(\d\d\.\d+) (.+)$/gm)) {
    const v = m[6].trim().split(/\s+/).map(Number);
    if (v.length === 6 && v.every(Number.isFinite)) out.push([Date.UTC(+m[1], 0, +m[2], +m[3], +m[4]) + m[5] * 1000, ...v]);
  }
  return out;
}
/** Turns a path to the axes that SGP4 works in: the Earth's equator of the day, and the mean equinox. */
export function toTeme(track) {
  const mid = new Date(track[track.length >> 1][0]),
    { rot } = Rotation_EQJ_EQD(mid),
    e = (SiderealTime(mid) / 24) * TAU - gstime(mid),
    c = Math.cos(e),
    s = Math.sin(e),
    turn = (x, y, z) => {
      const [a, b, d] = [0, 1, 2].map((k) => rot[0][k] * x + rot[1][k] * y + rot[2][k] * z);
      return [c * a + s * b, -s * a + c * b, d];
    };
  return track.map(([t, x, y, z, u, v, w]) => [t, ...turn(x, y, z), ...turn(u, v, w)]);
}

const wrap = (a) => ((a % TAU) + TAU) % TAU;
/** n in rad/min, e·cos ω, e·sin ω, inclination, node, angle from the node, drag */
const omm = ([n, ex, ey, i, node, u, b], epoch, name = '', id = 0) => {
  const w = Math.atan2(ey, ex);
  return {
    OBJECT_NAME: name,
    OBJECT_ID: '',
    EPOCH: new Date(epoch).toISOString().slice(0, -1),
    MEAN_MOTION: (n * 1440) / TAU,
    ECCENTRICITY: Math.hypot(ex, ey),
    INCLINATION: i * R2D,
    RA_OF_ASC_NODE: wrap(node) * R2D,
    ARG_OF_PERICENTER: wrap(w) * R2D,
    MEAN_ANOMALY: wrap(u - w) * R2D,
    EPHEMERIS_TYPE: 0,
    CLASSIFICATION_TYPE: 'U',
    NORAD_CAT_ID: id,
    ELEMENT_SET_NO: 999,
    REV_AT_EPOCH: 0,
    BSTAR: b,
    MEAN_MOTION_DOT: 0,
    MEAN_MOTION_DDOT: 0,
  };
};
function start([, x, y, z, u, v, w]) {
  const r = Math.hypot(x, y, z),
    a = 1 / (2 / r - (u * u + v * v + w * w) / MU),
    h = [y * w - z * v, z * u - x * w, x * v - y * u],
    H = Math.hypot(...h),
    node = Math.atan2(h[0], -h[1]);
  return [
    Math.sqrt(MU / a ** 3) * 60,
    1e-4,
    1e-4,
    Math.acos(h[2] / H),
    node,
    Math.atan2(
      (-x * Math.sin(node) + y * Math.cos(node)) * (h[2] / H) + (z * Math.hypot(h[0], h[1])) / H,
      x * Math.cos(node) + y * Math.sin(node),
    ),
    0,
  ];
}
/** Solves A·x = b for a small matrix. */
function solve(A, b) {
  const n = b.length,
    M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    [M[i], M[p]] = [M[p], M[i]];
    for (let k = i + 1; k < n; k++) {
      const f = M[k][i] / M[i][i];
      for (let j = i; j <= n; j++) M[k][j] -= f * M[i][j];
    }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (M[i][n] - M[i].slice(i + 1, n).reduce((s, v, k) => s + v * x[i + 1 + k], 0)) / M[i][i];
  return x;
}
/** SGP4 takes any eccentricity under a millionth for the same one, so those steps are bigger. */
const STEPS = [1e-8, 1e-4, 1e-4, 1e-5, 1e-5, 1e-5, 1e-5];
/** The orbit that follows a path best, by least squares, and how far it strays from it in km: typically and at worst. */
export function fit(track, name, id) {
  const epoch = track[0][0],
    miss = (x, pts) => {
      const rec = json2satrec(omm(x, epoch)),
        out = [];
      for (const p of pts) {
        const q = sgp4(rec, (p[0] - epoch) / 6e4)?.position;
        if (!q) return null;
        out.push(p[1] - q.x, p[2] - q.y, p[3] - q.z);
      }
      return out;
    };
  let x = start(track[0]);
  // a short stretch first: over three days a poor first guess would be whole laps out
  for (const [hours, free, times] of [
    [3, 6, 8],
    [12, 6, 6],
    [30, 7, 6],
    [72, 7, 10],
  ]) {
    const all = track.filter((p) => p[0] - epoch <= hours * 36e5),
      every = Math.max(1, Math.floor(all.length / 240)),
      pts = all.filter((_, i) => i % every === 0);
    for (let k = 0; k < times; k++) {
      const r = miss(x, pts);
      if (!r) return null;
      const J = STEPS.slice(0, free).map((d, j) => {
        const q = miss(
          x.map((v, i) => (i === j ? v + d : v)),
          pts,
        );
        return q?.map((v, i) => (r[i] - v) / d);
      });
      if (J.some((c) => !c)) return null;
      const dx = solve(
        J.map((a) => J.map((b) => a.reduce((s, v, i) => s + v * b[i], 0))),
        J.map((a) => a.reduce((s, v, i) => s + v * r[i], 0)),
      );
      x = x.map((v, i) => v + (dx[i] ?? 0));
      if (!x.every(Number.isFinite)) return null;
    }
  }
  const r = miss(x, track);
  if (!r) return null;
  const off = track.map((_, i) => Math.hypot(r[3 * i], r[3 * i + 1], r[3 * i + 2]));
  return {
    omm: omm(x, epoch, name, id),
    rms: Math.sqrt(off.reduce((s, v) => s + v * v, 0) / off.length),
    worst: Math.max(...off),
  };
}

/** False when SpaceX refuses or the files make no sense, and then the previous copy stays. */
export async function run({ dir = 'live/data', root = ROOT, get = fetch, now = Date.now(), log = console.log } = {}) {
  const ask = async (f) => {
    const r = await get(root + f, { headers: { 'user-agent': 'overhead-static-data (GitHub Action)' } });
    if (r.status !== 200) throw new Error(`${r.status} for ${f}`);
    return r.text();
  };
  try {
    const list = (await ask('MANIFEST.txt')).trim().split(/\r?\n/),
      news = list.filter((f) => TEMP.test(f));
    if (list.filter((f) => /^MEME_\d+_STARLINK-\d+_/.test(f)).length < 1000) throw new Error('the list of files looks wrong');
    if (news.length > MOST) throw new Error(`${news.length} new satellites is too many to be true`);
    const rows = [];
    let next = 0;
    // four at a time, each file about 0.8 MB on the way
    await Promise.all(
      [0, 1, 2, 3].map(async () => {
        while (next < news.length) {
          const f = news[next++],
            [, id, name] = f.match(TEMP),
            track = readPath(await ask(f));
          // SpaceX also lists some before they are launched
          if (track.length < 600 || track[0][0] > now) continue;
          const r = fit(toTeme(track), name, +id);
          if (r && r.rms < 150) rows.push(r.omm);
          else log(`${name}: no orbit fits${r ? `, ${Math.round(r.rms)} km out` : ''}`);
        }
      }),
    );
    if (news.length && !rows.length) throw new Error('no orbit fits any of the files');
    rows.sort((a, b) => a.NORAD_CAT_ID - b.NORAD_CAT_ID);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'new.json'),
      JSON.stringify({ made: new Date(now).toISOString(), source: 'Fitted to the ephemerides SpaceX publishes', rows }),
    );
    log(`new satellites: ${rows.length}`);
    return true;
  } catch (e) {
    log(`stopped: ${e.message}. The file already saved stays in use.`);
    return false;
  }
}
if (import.meta.url === `file://${process.argv[1]}`) await run();
