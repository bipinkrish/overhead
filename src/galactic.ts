/** Where the Milky Way lies in the page's own axes (ecliptic, y north), and how places beyond the stars are numbered. */
import * as THREE from 'three';

const V = THREE.Vector3,
  D = Math.PI / 180,
  EPS = 23.4392911 * D,
  CE = Math.cos(EPS),
  SE = Math.sin(EPS);
/** Equatorial J2000 to the page's axes. */
export const fromEq = (x: number, y: number, z: number) => new V(x, -y * SE + z * CE, -(y * CE + z * SE));
export const dirEq = (ra: number, de: number) =>
  fromEq(Math.cos(de * D) * Math.cos(ra * D), Math.cos(de * D) * Math.sin(ra * D), Math.sin(de * D));
/** Light-years to Sagittarius A* (GRAVITY Collaboration 2022: 8,277 parsecs). */
export const GC_LY = 26996;
export const GC_DIR = dirEq(266.41684, -29.00781),
  GC = GC_DIR.clone().multiplyScalar(GC_LY);
/** Galactic north, and the way the Galaxy turns past the Sun (longitude 90). */
export const GN = fromEq(-0.867666149, -0.1980763734, 0.4559837762),
  G90 = fromEq(0.4941094279, -0.44482963, 0.7469822445);
export const POLE = fromEq(0, 0, 1);
/** Half the width of the Milky Way's bright disc, light-years. */
export const MW_R = 50000;
/** Place numbers: below GAL a star, from GAL a galaxy, HOLE the centre of our own, from SPOT a nebula, a cluster, a quasar and so on. */
export const GAL = 1e6,
  HOLE = 2e6,
  SPOT = 3e6;
