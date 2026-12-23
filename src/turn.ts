import * as THREE from 'three';
import { type Body, RotationAxis } from 'astronomy-engine';
import { D2R, gmst } from './astro.ts';
import { OBLIQUITY, days, ecl } from './ephem.ts';

/** The Earth's orientation in ecliptic J2000 scene axes: sidereal turn, tilt, then precession since 2000. */
const qa = new THREE.Quaternion(),
  X1 = new THREE.Vector3(1, 0, 0),
  Y1 = new THREE.Vector3(0, 1, 0);
export function earthTurn(ms: number, o = new THREE.Quaternion(), g = gmst(ms)): THREE.Quaternion {
  const p = ((50.288 / 3600) * D2R * days(ms)) / 365.25;
  return o.setFromAxisAngle(Y1, -p).multiply(qa.setFromAxisAngle(X1, -OBLIQUITY)).multiply(qa.setFromAxisAngle(Y1, g));
}

/** Which way a world's north pole and its zero longitude point, from the IAU's measured rotation. */
export function axes(id: Body, date: Date, n: THREE.Vector3, x: THREE.Vector3): void {
  const a = RotationAxis(id, date),
    ra = a.ra * 15 * D2R,
    P = ecl(a.north.x, a.north.y, a.north.z),
    Q = ecl(-Math.sin(ra), Math.cos(ra), 0),
    q = new THREE.Vector3(Q[0], Q[2], -Q[1]),
    W = a.spin * D2R;
  n.set(P[0], P[2], -P[1]);
  x.copy(q).multiplyScalar(Math.cos(W)).addScaledVector(new THREE.Vector3().crossVectors(n, q), Math.sin(W));
}
