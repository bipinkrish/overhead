/** Frames and small astronomy. World frame for Earth work: ECEF kilometres (WGS84). */
export const RE = 6378.137;
const F = 1 / 298.257223563;
export const E2 = F * (2 - F);
export const OMEGA = 7.292115146706979e-5; // rad/s
export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
const TAU = Math.PI * 2;

const jdOf = (ms: number) => ms / 86400000 + 2440587.5;

/** Greenwich mean sidereal time (IAU 1982), the angle that takes TEME to Earth-fixed axes. */
export function gmst(ms: number): number {
  const jd = jdOf(ms),
    t = (jd - 2451545) / 36525;
  let s = -6.2e-6 * t * t * t + 0.093104 * t * t + (876600 * 3600 + 8640184.812866) * t + 67310.54841;
  s = ((s * D2R) / 240) % TAU;
  return s < 0 ? s + TAU : s;
}

/** Geodetic latitude, longitude (radians) and height (km) from ECEF km. Bowring, good to well under a metre at these heights. */
export function geodetic(x: number, y: number, z: number, out: number[] = [0, 0, 0]): number[] {
  const p = Math.hypot(x, y),
    b = RE * (1 - F),
    ep2 = E2 / (1 - E2);
  const th = Math.atan2(z * RE, p * b),
    st = Math.sin(th),
    ct = Math.cos(th);
  const lat = Math.atan2(z + ep2 * b * st * st * st, p - E2 * RE * ct * ct * ct);
  const sl = Math.sin(lat),
    n = RE / Math.sqrt(1 - E2 * sl * sl);
  out[0] = lat;
  out[1] = Math.atan2(y, x);
  out[2] = Math.abs(lat) < 1.3 ? p / Math.cos(lat) - n : z / sl - n * (1 - E2);
  return out;
}

export function ecef(latDeg: number, lonDeg: number, h = 0): [number, number, number] {
  const la = latDeg * D2R,
    lo = lonDeg * D2R,
    s = Math.sin(la),
    c = Math.cos(la),
    n = RE / Math.sqrt(1 - E2 * s * s);
  return [(n + h) * c * Math.cos(lo), (n + h) * c * Math.sin(lo), (n * (1 - E2) + h) * s];
}

/** Outward normal of the ellipsoid at a place. */
export function up(latDeg: number, lonDeg: number): [number, number, number] {
  const la = latDeg * D2R,
    lo = lonDeg * D2R;
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
}

/** Unit vector to the Sun in ECEF. Low-precision solar theory, about 0.01 degrees. */
export function sunEcef(ms: number): [number, number, number] {
  const n = jdOf(ms) - 2451545,
    L = (280.46 + 0.9856474 * n) * D2R,
    g = (357.528 + 0.9856003 * n) * D2R;
  const l = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R,
    e = (23.439 - 4e-7 * n) * D2R;
  const x = Math.cos(l),
    y = Math.cos(e) * Math.sin(l),
    z = Math.sin(e) * Math.sin(l),
    t = gmst(ms),
    c = Math.cos(t),
    s = Math.sin(t);
  return [c * x + s * y, -s * x + c * y, z];
}

export function sunElevation(latDeg: number, lonDeg: number, ms: number): number {
  const s = sunEcef(ms),
    u = up(latDeg, lonDeg);
  return Math.asin(s[0] * u[0] + s[1] * u[1] + s[2] * u[2]) * R2D;
}

/** Azimuth and elevation (degrees) and range (km) of an ECEF point from a place on the ground. */
export function look(latDeg: number, lonDeg: number, p: ArrayLike<number>): { az: number; el: number; range: number } {
  const o = ecef(latDeg, lonDeg),
    la = latDeg * D2R,
    lo = lonDeg * D2R;
  const dx = p[0] - o[0],
    dy = p[1] - o[1],
    dz = p[2] - o[2];
  const sl = Math.sin(la),
    cl = Math.cos(la),
    so = Math.sin(lo),
    co = Math.cos(lo);
  const e = -so * dx + co * dy,
    n = -sl * co * dx - sl * so * dy + cl * dz,
    u = cl * co * dx + cl * so * dy + sl * dz;
  const range = Math.hypot(dx, dy, dz);
  return { az: (Math.atan2(e, n) * R2D + 360) % 360, el: Math.asin(Math.max(-1, Math.min(1, u / range))) * R2D, range };
}

/** True when the point (ECEF km) is outside Earth's shadow, taken as a cylinder. */
export function sunlit(p: ArrayLike<number>, sun: ArrayLike<number>): boolean {
  const d = p[0] * sun[0] + p[1] * sun[1] + p[2] * sun[2];
  if (d > 0) return true;
  return p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - d * d > 6371 * 6371;
}

/** Cubic Hermite between two states [x,y,z,vx,vy,vz]; h in seconds, s in 0..1. */
export function hermite(
  a: ArrayLike<number>,
  ia: number,
  b: ArrayLike<number>,
  ib: number,
  s: number,
  h: number,
  out: Float64Array | number[],
): void {
  const s2 = s * s,
    s3 = s2 * s,
    h00 = 2 * s3 - 3 * s2 + 1,
    h10 = (s3 - 2 * s2 + s) * h,
    h01 = 3 * s2 - 2 * s3,
    h11 = (s3 - s2) * h;
  for (let k = 0; k < 3; k++) out[k] = h00 * a[ia + k] + h10 * a[ia + 3 + k] + h01 * b[ib + k] + h11 * b[ib + 3 + k];
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (az: number) => POINTS[Math.round(az / 45) % 8];
