/** SGP4 for the whole catalogue, plus everything that asks "who is above this place, and when". */
import { json2satrec, sgp4, type SatRec } from 'satellite.js';
import { gmst, geodetic, OMEGA, RE, R2D, D2R, hermite, ecef, up } from './astro.ts';
import { Region, lonWindow, type Ring } from './geo.ts';

export const STEP = 120_000; // one state every two minutes; Hermite between them stays within metres of SGP4 for near-circular orbits
let recs: (SatRec | null)[] = [],
  epoch: Float64Array = new Float64Array(0),
  n = 0;
const cache = new Map<number, Float32Array>();

type Target =
  { kind: 'country'; region: Region; rings: Ring[] } | { kind: 'place'; lat: number; lon: number; o: number[]; u: number[] };
let target: Target | null = null,
  range = 500,
  job = 0;
let grid: {
  data: Float32Array;
  w: number;
  h: number;
  lon0: number;
  span: number;
  lat0: number;
  lat1: number;
  slack: number;
} | null = null;

function sample(k: number): Float32Array {
  const hit = cache.get(k);
  if (hit) {
    cache.delete(k);
    cache.set(k, hit);
    return hit;
  }
  const ms = k * STEP,
    g = gmst(ms),
    c = Math.cos(g),
    s = Math.sin(g),
    out = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const r = recs[i];
    if (!r) continue;
    const pv = sgp4(r, (ms - epoch[i]) / 60000) as any;
    if (!pv || !pv.position) {
      recs[i] = null;
      continue;
    }
    const p = pv.position,
      v = pv.velocity,
      x = c * p.x + s * p.y,
      y = -s * p.x + c * p.y,
      j = i * 6;
    if (!(p.x * p.x + p.y * p.y + p.z * p.z > 6471 * 6471)) {
      recs[i] = null;
      continue;
    } // below 100 km: it has come down
    out[j] = x;
    out[j + 1] = y;
    out[j + 2] = p.z;
    out[j + 3] = c * v.x + s * v.y + OMEGA * y;
    out[j + 4] = -s * v.x + c * v.y - OMEGA * x;
    out[j + 5] = v.z;
  }
  cache.set(k, out);
  if (cache.size > 72) cache.delete(cache.keys().next().value!);
  return out;
}

const g3 = [0, 0, 0],
  P = [0, 0, 0];
/** 0 out of range, 1 nearby, 2 directly above (or in view, for a place). */
function level(p: number[]): number {
  if (target!.kind === 'place') {
    const { o, u } = target as any,
      dx = p[0] - o[0],
      dy = p[1] - o[1],
      dz = p[2] - o[2];
    return (dx * u[0] + dy * u[1] + dz * u[2]) / Math.hypot(dx, dy, dz) >= Math.sin(range * D2R) ? 2 : 0;
  }
  geodetic(p[0], p[1], p[2], g3);
  const la = g3[0] * R2D,
    lo = g3[1] * R2D,
    r = (target as any).region as Region,
    G = grid!;
  // The distance grid settles nearly every point. A distance can't change faster than you move, so a cell's value
  // is right to within half its diagonal; only points closer than that to a decision need the exact test.
  let x = lo - G.lon0;
  x = (x - 360 * Math.floor(x / 360)) / G.span;
  const j = Math.floor(((la - G.lat0) / (G.lat1 - G.lat0)) * G.h),
    i = Math.floor(x * G.w);
  if (j < 0 || j >= G.h || i >= G.w) return 0;
  const sd = G.data[j * G.w + i],
    e = G.slack;
  if (sd < -e) return 2;
  if (sd > range + e) return 0;
  if (sd > e && sd < range - e) return 1;
  if (sd <= e && r.contains(la, lo)) return 2;
  return range > 0 && (sd < range - e || r.borderKm(la, lo, sd < 0 ? e - sd : sd + e) <= range) ? 1 : 0;
}

const pause = () =>
  new Promise<void>((ok) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => ok();
    c.port2.postMessage(0);
  });

/** Entry and exit times for every satellite that touches the target between two times. */
async function passes(from: number, to: number, now: number, id: number): Promise<void> {
  const my = ++job,
    k0 = Math.floor(from / STEP),
    k1 = Math.ceil(to / STEP),
    kn = Math.floor(now / STEP);
  if (!target) return;
  const T = target;
  let cx: number, cy: number, cz: number, cosPrune: number, sub: number;
  if (T.kind === 'country') {
    [cx, cy, cz] = T.region.cap;
    const a = T.region.capAngle + range / 6371 + 0.145;
    cosPrune = a >= Math.PI ? -1 : Math.cos(a);
    sub = T.region.capAngle < 0.06 ? 24 : T.region.capAngle < 0.3 ? 12 : 7;
  } else {
    [cx, cy, cz] = T.u;
    cosPrune = Math.cos(Math.PI / 2 + 0.05);
    sub = 8;
  }

  const scan = (a: number, b: number) => {
    const open = new Map<number, [number, number]>(); // sat -> start of current "above", start of current "in reach"
    const lv = new Uint8Array(n),
      out: number[] = [];
    let first = true;
    return {
      async run() {
        for (let k = a; k < b; k++) {
          const A = sample(k),
            B = sample(k + 1),
            h = STEP / 1000;
          for (let i = 0; i < n; i++) {
            const j = i * 6;
            const ra = Math.hypot(A[j], A[j + 1], A[j + 2]),
              rb = Math.hypot(B[j], B[j + 1], B[j + 2]);
            if (ra < 1 || rb < 1) continue;
            const near =
              (A[j] * cx + A[j + 1] * cy + A[j + 2] * cz) / ra > cosPrune ||
              (B[j] * cx + B[j + 1] * cy + B[j + 2] * cz) / rb > cosPrune;
            if (!near) {
              if (lv[i]) close(i, 0, k * STEP);
              continue;
            }
            if (first) {
              P[0] = A[j];
              P[1] = A[j + 1];
              P[2] = A[j + 2];
              const l = level(P);
              lv[i] = l;
              if (l) open.set(i, [l === 2 ? -Infinity : NaN, -Infinity]);
            }
            let prev = lv[i];
            for (let q = 1; q <= sub; q++) {
              hermite(A, j, B, j, q / sub, h, P);
              const l = level(P);
              if (l !== prev) {
                // Bisect each crossing to a few hundredths of a second.
                let lo = (q - 1) / sub,
                  hi = q / sub;
                for (let z = 0; z < 9; z++) {
                  const m = (lo + hi) / 2;
                  hermite(A, j, B, j, m, h, P);
                  if (level(P) === prev) lo = m;
                  else hi = m;
                }
                close(i, l, (k + hi) * STEP);
                prev = l;
              }
            }
          }
          first = false;
          await pause();
          if (my !== job) return false;
        }
        for (const [i, [ab, re]] of open) {
          if (!Number.isNaN(ab)) out.push(i, 2, ab, Infinity);
          out.push(i, 1, re, Infinity);
        }
        return true;
      },
      out,
    };
    function close(i: number, l: number, t: number) {
      const p = lv[i];
      lv[i] = l;
      let o = open.get(i);
      if (!o) open.set(i, (o = [NaN, NaN]));
      if (p === 2 && l !== 2) {
        out.push(i, 2, o[0], t);
        o[0] = NaN;
      }
      if (l === 2 && p !== 2) o[0] = t;
      if (p === 0 && l) o[1] = t;
      if (!l) {
        out.push(i, 1, o[1], t);
        open.delete(i);
      }
    }
  };
  const quick = scan(kn, kn + 1);
  if (await quick.run())
    post({ type: 'passes', id, partial: true, from: kn * STEP, to: (kn + 1) * STEP, data: Float64Array.from(quick.out) });
  const full = scan(k0, k1);
  if (my === job && (await full.run()))
    post({ type: 'passes', id, partial: false, from: k0 * STEP, to: k1 * STEP, data: Float64Array.from(full.out) });
}

/** Signed distance to the border on a small longitude/latitude grid. The globe draws the glow and the range line from it. */
function field(): void {
  if (!target) return;
  let lon0 = -180,
    span = 360,
    lat0 = -90,
    lat1 = 90;
  const T = target;
  if (T.kind === 'country') {
    const pad = 24;
    let a = 90,
      b = -90;
    for (const r of T.rings)
      for (let i = 1; i < r.length; i += 2) {
        a = Math.min(a, r[i]);
        b = Math.max(b, r[i]);
      }
    lat0 = Math.max(-90, a - pad);
    lat1 = Math.min(90, b + pad);
    const [w, s] = lonWindow(T.rings),
      pl = pad / Math.max(0.15, Math.cos(Math.min(89, Math.max(Math.abs(lat0), Math.abs(lat1))) * D2R));
    if (s + 2 * pl < 340) {
      lon0 = w - pl;
      span = s + 2 * pl;
    }
  }
  const N = 52000,
    ar = span / (lat1 - lat0),
    w = Math.min(512, Math.round(Math.sqrt(N * ar))),
    h = Math.min(512, Math.round(N / w)),
    d = new Float32Array(w * h),
    dy = (lat1 - lat0) / h,
    dx = span / w;
  const FAR = 2600; // beyond the widest range on offer, the exact distance no longer matters
  const u = T.kind === 'place' ? up(T.lat, T.lon) : null,
    step = dy * 111.7;
  for (let y = 0; y < h; y++) {
    let last = Infinity;
    const la = lat0 + (y + 0.5) * dy,
      sx = dx * 111.4 * Math.cos(la * D2R) + 0.01;
    for (let x = 0; x < w; x++) {
      let lo = lon0 + (x + 0.5) * dx;
      lo -= 360 * Math.floor((lo + 180) / 360);
      if (T.kind === 'place') {
        const v = up(la, lo);
        d[y * w + x] = Math.acos(Math.max(-1, Math.min(1, u![0] * v[0] + u![1] * v[1] + u![2] * v[2]))) * 6371;
        continue;
      }
      // The neighbour's distance plus the step between them bounds this one.
      const near = Math.min(last + sx, y ? Math.abs(d[(y - 1) * w + x]) + step : FAR, FAR),
        k = T.region.borderKm(la, lo, near);
      last = k;
      d[y * w + x] = T.region.contains(la, lo) ? -k : k;
    }
  }
  grid = { data: d.slice(), w, h, lon0, span, lat0, lat1, slack: Math.hypot(dy * 111.7, dx * 111.4) / 2 + 1 };
  post({ type: 'field', w, h, lon0, span, lat0, lat1, data: d });
}

const post = (m: any) =>
  (self as any).postMessage(
    m,
    Object.values(m)
      .filter((v): v is any => ArrayBuffer.isView(v))
      .map((v: any) => v.buffer),
  );

self.onmessage = async ({ data: m }: MessageEvent) => {
  if (m.type === 'init') {
    n = m.omms.length;
    recs = new Array(n);
    epoch = new Float64Array(n);
    cache.clear();
    for (let i = 0; i < n; i++) {
      try {
        const r = json2satrec(m.omms[i]);
        recs[i] = r.error ? null : r;
      } catch {
        recs[i] = null;
      }
      epoch[i] = Date.parse(m.omms[i].EPOCH.replace(/Z?$/, 'Z'));
    }
    sample(Math.floor(m.now / STEP));
    post({ type: 'ready', dead: Int32Array.from(recs.flatMap((r, i) => (r ? [] : [i]))) });
  } else if (m.type === 'sample') {
    const before = recs.reduce((a, r) => a + (r ? 0 : 1), 0),
      s = sample(m.k).slice(),
      after = recs.reduce((a, r) => a + (r ? 0 : 1), 0);
    post({
      type: 'sample',
      k: m.k,
      data: s,
      dead: after > before ? Int32Array.from(recs.flatMap((r, i) => (r ? [] : [i]))) : null,
    });
  } else if (m.type === 'target') {
    job++;
    target = m.rings
      ? { kind: 'country', region: new Region(m.rings), rings: m.rings }
      : m.lat !== undefined
        ? { kind: 'place', lat: m.lat, lon: m.lon, o: ecef(m.lat, m.lon), u: up(m.lat, m.lon) }
        : null;
    range = m.range;
    field();
  } else if (m.type === 'range') range = m.range;
  else if (m.type === 'passes') void passes(m.from, m.to, m.now, m.id);
};
void RE;
