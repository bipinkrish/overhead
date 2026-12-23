/** Country geometry: decoding, point-in-country and distance-to-border. Shared by the page, the worker and the tests. */
import { D2R } from './astro.ts';

export type Ring = Float64Array; // lon,lat pairs in degrees, closed
export interface Country {
  a3: string;
  name: string;
  label: [number, number];
  rings: Ring[];
  bbox: [number, number, number, number];
}

interface Topo {
  transform: { scale: number[]; translate: number[] };
  arcs: number[][][];
  objects: Record<string, { geometries: any[] }>;
}

/** Shared border lines, each once, as lon/lat points. */
export function decodeArcs(t: Topo): number[][][] {
  const { scale: s, translate: o } = t.transform;
  return t.arcs.map((a) => {
    let x = 0,
      y = 0;
    return a.map((p) => {
      x += p[0];
      y += p[1];
      return [x * s[0] + o[0], y * s[1] + o[1]];
    });
  });
}
export function decodeTopo(t: Topo, arcs = decodeArcs(t)): Country[] {
  const ring = (ids: number[]) => {
    const pts: number[] = [];
    ids.forEach((id, k) => {
      const a = id < 0 ? [...arcs[~id]].reverse() : arcs[id];
      for (let i = k ? 1 : 0; i < a.length; i++) pts.push(a[i][0], a[i][1]);
    });
    return Float64Array.from(pts);
  };
  return Object.values(t.objects)[0]
    .geometries.filter((g) => g.arcs)
    .map((g) => {
      const polys: number[][][] = g.type === 'MultiPolygon' ? g.arcs : [g.arcs];
      const rings = polys.flatMap((p) => p.map(ring));
      return makeCountry(g.properties.ADM0_A3, g.properties.NAME_LONG || g.properties.NAME, rings, [
        g.properties.LABEL_X,
        g.properties.LABEL_Y,
      ]);
    });
}

export function makeCountry(a3: string, name: string, rings: Ring[], label?: [number, number]): Country {
  const b: [number, number, number, number] = [180, 90, -180, -90];
  for (const r of rings)
    for (let i = 0; i < r.length; i += 2) {
      b[0] = Math.min(b[0], r[i]);
      b[1] = Math.min(b[1], r[i + 1]);
      b[2] = Math.max(b[2], r[i]);
      b[3] = Math.max(b[3], r[i + 1]);
    }
  return { a3, name, rings, bbox: b, label: label ?? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] };
}

/** Edges that only exist because the file is cut at the antimeridian or closed at the pole. They are not borders. */
const isCut = (x0: number, y0: number, x1: number, y1: number) =>
  (Math.abs(x0) > 179.999 && Math.abs(x1) > 179.999) || (y0 < -89.9 && y1 < -89.9);

const EARTH_KM = 6371.0088;

export class Region {
  private bands: Int32Array[] = [];
  private e: Float64Array;
  private y0: number;
  private kd: Float64Array;
  readonly cap: [number, number, number];
  readonly capAngle: number;

  constructor(rings: Ring[]) {
    // Latitude bands of one degree hold the edges a ray at that latitude can cross.
    const edges: number[] = [],
      pts: number[] = [];
    let lo = 90,
      hi = -90;
    for (const r of rings)
      for (let i = 0; i + 3 < r.length; i += 2) {
        const [x0, y0, x1, y1] = [r[i], r[i + 1], r[i + 2], r[i + 3]];
        edges.push(x0, y0, x1, y1);
        lo = Math.min(lo, y0, y1);
        hi = Math.max(hi, y0, y1);
        if (isCut(x0, y0, x1, y1)) continue;
        // Border points no more than about 8 km apart, so nearest point is nearest border.
        const len = Math.hypot((x1 - x0) * Math.cos(((y0 + y1) / 2) * D2R), y1 - y0) * 111.2,
          n = Math.max(1, Math.ceil(len / 8));
        for (let k = 0; k < n; k++) pts.push(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n);
      }
    this.e = Float64Array.from(edges);
    this.y0 = Math.floor(lo);
    const lists: number[][] = Array.from({ length: Math.max(1, Math.floor(hi) - this.y0 + 1) }, () => []);
    for (let k = 0; k < edges.length; k += 4) {
      const a = Math.floor(Math.min(edges[k + 1], edges[k + 3])) - this.y0,
        b = Math.floor(Math.max(edges[k + 1], edges[k + 3])) - this.y0;
      for (let j = a; j <= b; j++) lists[j].push(k);
    }
    this.bands = lists.map((l) => Int32Array.from(l));
    // Balanced k-d tree on the unit sphere, stored in place.
    const n = pts.length / 2,
      x = new Float64Array(n),
      y = new Float64Array(n),
      z = new Float64Array(n),
      id = Uint32Array.from({ length: n }, (_, i) => i);
    let cx = 0,
      cy = 0,
      cz = 0;
    for (let i = 0; i < n; i++) {
      const la = pts[2 * i + 1] * D2R,
        l = pts[2 * i] * D2R;
      x[i] = Math.cos(la) * Math.cos(l);
      y[i] = Math.cos(la) * Math.sin(l);
      z[i] = Math.sin(la);
      cx += x[i];
      cy += y[i];
      cz += z[i];
    }
    const build = (a: number, b: number, ax: number) => {
      if (b - a < 2) return;
      const v = ax === 0 ? x : ax === 1 ? y : z;
      id.subarray(a, b).sort((p, q) => v[p] - v[q]);
      const m = (a + b) >> 1;
      build(a, m, (ax + 1) % 3);
      build(m + 1, b, (ax + 1) % 3);
    };
    build(0, n, 0);
    this.kd = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      this.kd[3 * i] = x[id[i]];
      this.kd[3 * i + 1] = y[id[i]];
      this.kd[3 * i + 2] = z[id[i]];
    }
    const m = Math.hypot(cx, cy, cz) || 1;
    this.cap = [cx / m, cy / m, cz / m];
    let min = 1;
    for (let i = 0; i < n; i++) min = Math.min(min, x[i] * this.cap[0] + y[i] * this.cap[1] + z[i] * this.cap[2]);
    this.capAngle = Math.acos(Math.max(-1, min));
  }

  /** Even-odd ray cast. Holes, enclaves and separate parts all fall out of the same count. */
  contains(lat: number, lon: number): boolean {
    const band = this.bands[Math.floor(lat) - this.y0];
    if (!band) return false;
    const e = this.e;
    let inside = false;
    for (let j = 0; j < band.length; j++) {
      const k = band[j],
        y0 = e[k + 1],
        y1 = e[k + 3];
      if (y0 > lat !== y1 > lat && lon < ((e[k + 2] - e[k]) * (lat - y0)) / (y1 - y0) + e[k]) inside = !inside;
    }
    return inside;
  }

  /**
   * Great-circle distance in km from a point to the nearest border or coast.
   * `within` is a distance already known to be large enough; it only makes the search quicker.
   */
  borderKm(lat: number, lon: number, within = Infinity): number {
    const la = lat * D2R,
      lo = lon * D2R,
      c = Math.cos(la),
      px = c * Math.cos(lo),
      py = c * Math.sin(lo),
      pz = Math.sin(la),
      k = this.kd,
      st = STACK;
    const w = Math.min(within / EARTH_KM, Math.PI),
      h = 2 * Math.sin(w / 2) + 1e-9;
    let best = h * h,
      top = 0,
      a = 0,
      b = k.length / 3,
      ax = 0;
    for (;;) {
      if (a < b) {
        const m = (a + b) >> 1,
          j = m * 3,
          dx = px - k[j],
          dy = py - k[j + 1],
          dz = pz - k[j + 2],
          d = dx * dx + dy * dy + dz * dz;
        if (d < best) best = d;
        const s = ax === 0 ? dx : ax === 1 ? dy : dz;
        ax = ax === 2 ? 0 : ax + 1;
        // Visit the near side first, keep the far side for later with its distance.
        if (s < 0) {
          if (m + 1 < b) {
            st[top++] = m + 1;
            st[top++] = b;
            st[top++] = ax;
            st[top++] = s * s;
          }
          b = m;
        } else {
          if (a < m) {
            st[top++] = a;
            st[top++] = m;
            st[top++] = ax;
            st[top++] = s * s;
          }
          a = m + 1;
        }
        continue;
      }
      do {
        if (!top) return 2 * Math.asin(Math.min(1, Math.sqrt(best) / 2)) * EARTH_KM;
        top -= 4;
      } while (st[top + 3] >= best);
      a = st[top];
      b = st[top + 1];
      ax = st[top + 2];
    }
  }
}
const STACK = new Float64Array(512);

/** Which country is at this spot, if any. */
export function countryAt(list: Country[], lat: number, lon: number): Country | undefined {
  return list.find((c) => {
    const b = c.bbox;
    if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) return false;
    let inside = false;
    for (const r of c.rings)
      for (let i = 0; i + 3 < r.length; i += 2) {
        const y0 = r[i + 1],
          y1 = r[i + 3];
        if (y0 > lat !== y1 > lat && lon < ((r[i + 2] - r[i]) * (lat - y0)) / (y1 - y0) + r[i]) inside = !inside;
      }
    return inside;
  });
}

/** Longitude window (west edge, span) that holds a country without splitting it at 180 degrees. */
export function lonWindow(rings: Ring[]): [number, number] {
  const used = new Uint8Array(360);
  for (const r of rings)
    for (let i = 0; i + 3 < r.length; i += 2) {
      const a = Math.floor(Math.min(r[i], r[i + 2]) + 180),
        b = Math.floor(Math.max(r[i], r[i + 2]) + 180);
      for (let k = a; k <= Math.min(b, a + 359); k++) used[((k % 360) + 360) % 360] = 1;
    }
  let best = 0,
    end = 0,
    run = 0;
  for (let k = 0; k < 720; k++) {
    if (used[k % 360]) run = 0;
    else if (++run > best && run <= 360) {
      best = run;
      end = k;
    }
  }
  if (!best) return [-180, 360];
  return [((end + 1) % 360) - 180, 360 - best];
}
