/**
 * Where a compass points: the World Magnetic Model 2025 by NOAA NCEI and the British Geological Survey, which is in the public domain and good
 * until the end of 2029. A phone's compass finds magnetic north, and in places that is more than 20° from true north.
 */
import { D2R, R2D } from './astro.ts';

const EPOCH = 2025,
  N = 12;
/** One line for each degree n; in it, for each order m: g, h (nT) and how much they change in a year. */
const MODEL = `
-29351.8,0,12,0 -1410.8,4545.4,9.7,-21.5
-2556.6,0,-11.6,0 2951.1,-3133.6,-5.2,-27.7 1649.3,-815.1,-8,-12.1
1361,0,-1.3,0 -2404.1,-56.6,-4.2,4 1243.8,237.5,0.4,-0.3 453.6,-549.5,-15.6,-4.1
895,0,-1.6,0 799.5,278.6,-2.4,-1.1 55.7,-133.9,-6,4.1 -281.1,212,5.6,1.6 12.1,-375.6,-7,-4.4
-233.2,0,0.6,0 368.9,45.4,1.4,-0.5 187.2,220.2,0,2.2 -138.7,-122.9,0.6,0.4 -142,43,2.2,1.7 20.9,106.1,0.9,1.9
64.4,0,-0.2,0 63.8,-18.4,-0.4,0.3 76.9,16.8,0.9,-1.6 -115.7,48.8,1.2,-0.4 -40.9,-59.8,-0.9,0.9 14.9,10.9,0.3,0.7 -60.7,72.7,0.9,0.9
79.5,0,-0,0 -77,-48.9,-0.1,0.6 -8.8,-14.4,-0.1,0.5 59.3,-1,0.5,-0.8 15.8,23.4,-0.1,0 2.5,-7.4,-0.8,-1 -11.1,-25.1,-0.8,0.6 14.2,-2.3,0.8,-0.2
23.2,0,-0.1,0 10.8,7.1,0.2,-0.2 -17.5,-12.6,0,0.5 2,11.4,0.5,-0.4 -21.7,-9.7,-0.1,0.4 16.9,12.7,0.3,-0.5 15,0.7,0.2,-0.6 -16.8,-5.2,-0,0.3 0.9,3.9,0.2,0.2
4.6,0,-0,0 7.8,-24.8,-0.1,-0.3 3,12.2,0.1,0.3 -0.2,8.3,0.3,-0.3 -2.5,-3.3,-0.3,0.3 -13.1,-5.2,0,0.2 2.4,7.2,0.3,-0.1 8.6,-0.6,-0.1,-0.2 -8.7,0.8,0.1,0.4 -12.9,10,-0.1,0.1
-1.3,0,0.1,0 -6.4,3.3,0,0 0.2,0,0.1,-0 2,2.4,0.1,-0.2 -1,5.3,-0,0.1 -0.6,-9.1,-0.3,-0.1 -0.9,0.4,0,0.1 1.5,-4.2,-0.1,0 0.9,-3.8,-0.1,-0.1 -2.7,0.9,-0,0.2 -3.9,-9.1,-0,-0
2.9,0,0,0 -1.5,0,-0,-0 -2.5,2.9,0,0.1 2.4,-0.6,0,-0 -0.6,0.2,0,0.1 -0.1,0.5,-0.1,-0 -0.6,-0.3,0,-0 -0.1,-1.2,-0,0.1 1.1,-1.7,-0.1,-0 -1,-2.9,-0.1,0 -0.2,-1.8,-0.1,0 2.6,-2.3,-0.1,0
-2,0,0,0 -0.2,-1.3,0,-0 0.3,0.7,-0,0 1.2,1,-0,-0.1 -1.3,-1.4,-0,0.1 0.6,-0,-0,-0 0.6,0.6,0.1,-0 0.5,-0.1,-0,-0 -0.1,0.8,0,0 -0.4,0.1,0,-0 -0.2,-1,-0.1,-0 -1.3,0.1,-0,0 -0.7,0.2,-0.1,-0.1`
  .trim()
  .split('\n')
  .map((l) => l.split(' ').map((t) => t.split(',').map(Number)));

/** Degrees that magnetic north lies east of true north. */
export function declination(lat: number, lon: number, ms: number, km = 0): number {
  const years = Math.min(5, Math.max(0, ms / 31557600000 + 1970 - EPOCH)),
    s = Math.sin(lat * D2R),
    e2 = 0.00669437999014,
    c = 6378.137 / Math.sqrt(1 - e2 * s * s),
    x = (c + km) * Math.cos(lat * D2R),
    z = (c * (1 - e2) + km) * s,
    r = Math.hypot(x, z),
    ct = z / r,
    st = Math.max(1e-9, x / r),
    tilt = Math.asin(ct) - lat * D2R,
    P: number[][] = [[1]],
    Q: number[][] = [[0]]; // P's slope
  let north = 0,
    east = 0,
    down = 0;
  for (let n = 1; n <= N; n++) {
    P[n] = [];
    Q[n] = [];
    const size = (6371.2 / r) ** (n + 2);
    for (let m = 0; m <= n; m++) {
      if (m === n) {
        const k = n > 1 ? Math.sqrt((2 * n - 1) / (2 * n)) : 1;
        P[n][n] = k * st * P[n - 1][n - 1];
        Q[n][n] = k * (st * Q[n - 1][n - 1] + ct * P[n - 1][n - 1]);
      } else {
        const a = Math.sqrt((n - 1) ** 2 - m * m) || 0,
          b = Math.sqrt(n * n - m * m),
          p = P[n - 2]?.[m] ?? 0,
          q = Q[n - 2]?.[m] ?? 0;
        P[n][m] = ((2 * n - 1) * ct * P[n - 1][m] - a * p) / b;
        Q[n][m] = ((2 * n - 1) * (ct * Q[n - 1][m] - st * P[n - 1][m]) - a * q) / b;
      }
      const [g0, h0, dg, dh] = MODEL[n - 1][m],
        g = g0 + dg * years,
        h = h0 + dh * years,
        cm = Math.cos(m * lon * D2R),
        sm = Math.sin(m * lon * D2R),
        v = g * cm + h * sm;
      north += size * v * Q[n][m];
      east += (size * m * (g * sm - h * cm) * P[n][m]) / st;
      down -= size * (n + 1) * v * P[n][m];
    }
  }
  return Math.atan2(east, north * Math.cos(tilt) - down * Math.sin(tilt)) * R2D;
}
