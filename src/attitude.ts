/** Which way a phone points, from its motion sensors. Directions are x to the east, y to the north and z up, and angles are in degrees. */
import { Quaternion, Vector3 } from 'three';
import { D2R, R2D } from './astro.ts';

const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1),
  clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** An angle as the short way round, from -180 to 180. */
export const short = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/**
 * How the picture is held: the screen's right, its top and the way out of it towards you, as the standard for these events defines the angles.
 * `screen` is how far the page itself has been turned. The camera on the back looks the other way, along -z.
 */
export function attitude(alpha: number, beta: number, gamma: number, screen: number, out = new Quaternion()): Quaternion {
  const q = new Quaternion();
  return out
    .setFromAxisAngle(Z, alpha * D2R)
    .multiply(q.setFromAxisAngle(X, beta * D2R))
    .multiply(q.setFromAxisAngle(Y, gamma * D2R))
    .multiply(q.setFromAxisAngle(Z, -screen * D2R));
}
/** Degrees from north, turning to the east, and degrees above the horizon. */
export const bearing = (d: Vector3): { az: number; el: number } => ({
  az: (Math.atan2(d.x, d.y) * R2D + 360) % 360,
  el: Math.asin(clamp(d.z / (d.length() || 1), -1, 1)) * R2D,
});
/** Where the back of it points. */
export const facing = (q: Quaternion) => bearing(new Vector3(0, 0, -1).applyQuaternion(q));

export interface Aim {
  /** Degrees to turn on the spot, to the right, and to tilt up. */
  right: number;
  up: number;
  /** Which way that is on the screen, in degrees clockwise from its top. */
  arrow: number;
}
/** How to turn from where `q` points until it points along `d`. */
export function aim(q: Quaternion, d: Vector3): Aim {
  const back = q.clone().invert(),
    now = facing(q),
    to = bearing(d),
    right = short(to.az - now.az),
    up = to.el - now.el,
    near = d.clone().normalize().applyQuaternion(back),
    off = Math.acos(clamp(-near.z, -1, 1)) * R2D,
    a = now.az * D2R,
    e = now.el * D2R,
    // The shortest way to something far off can lead over your head. Turning on the spot and then tilting is easier to follow.
    turn = new Vector3(Math.cos(a), -Math.sin(a), 0)
      .multiplyScalar(right)
      .addScaledVector(new Vector3(-Math.sin(e) * Math.sin(a), -Math.sin(e) * Math.cos(a), Math.cos(e)), up)
      .applyQuaternion(back),
    far = Math.abs(now.el) > 75 ? 0 : clamp((off - 20) / 40, 0, 1),
    way = near
      .setZ(0)
      .normalize()
      .multiplyScalar(1 - far)
      .addScaledVector(turn.setZ(0).normalize(), far);
  return { right, up, arrow: Math.atan2(way.x, way.y) * R2D };
}
/** The same in words, such as "120° to the right, 20° up". */
export function turning({ right, up }: Aim, el: number): string {
  if (Math.abs(el) > 80) return el > 0 ? 'Straight above you' : 'Straight below you';
  const r = Math.round(Math.abs(right)),
    u = Math.round(Math.abs(up)),
    o = [
      r >= 150 ? 'Behind you' : r >= 4 ? `${r}° to the ${right > 0 ? 'right' : 'left'}` : '',
      u >= 4 ? `${u}° ${up > 0 ? 'up' : 'down'}` : '',
    ].filter(Boolean);
  return o.join(', ') || 'Almost there';
}

/**
 * Finds north for an iPhone or iPad. Their `alpha` is steady but starts from anywhere, and the compass comes beside it as the heading of the
 * phone's top edge. Held up to the sky the top edge leans back over your head and that heading can turn round, so it only counts while the
 * phone is tilted down, as when reading it. From there the gyroscope carries north along.
 */
export class North {
  /** What to add to alpha to count it from north, or null until the compass has been seen. */
  turn: number | null = null;
  see(alpha: number, beta: number, heading: number, seconds: number): void {
    const lies = Math.cos(beta * D2R);
    if (lies < 0.26) return;
    const turn = -heading - alpha;
    this.turn = this.turn === null ? short(turn) : short(this.turn + short(turn - this.turn) * (1 - Math.exp(-seconds * lies)));
  }
}

/** Half the angle a phone's main camera sees along the long side of a video. It isn't told to web pages; phones differ by a few degrees. */
const HALF = Math.tan(32 * D2R);
export interface Size {
  w: number;
  h: number;
}
/** The view, in degrees from top to bottom, at which the camera's picture just fills the screen and everything in it is its true size. */
export function fill(video: Size, screen: Size): number {
  const shown = screen.h / Math.max(screen.w / video.w, screen.h / video.h);
  return 2 * Math.atan((shown / Math.max(video.w, video.h)) * HALF) * R2D;
}
/** How much of the video's width and height the screen shows when the view is `fov` degrees from top to bottom. */
export function part(video: Size, screen: Size, fov: number): [number, number] {
  const h = (Math.tan((fov / 2) * D2R) / HALF) * Math.max(video.w, video.h);
  return [(h * screen.w) / screen.h / video.w, h / video.h];
}

/** Where a line through the ground comes out: from a place, in a direction that points below the horizon. */
export function through(lat: number, lon: number, az: number, el: number): { lat: number; lon: number; km: number } {
  const half = -Math.sin(el * D2R), // of the way through, measured in Earth radii
    arc = 2 * Math.asin(clamp(half, 0, 1)), // the angle at the Earth's centre between the two ends
    sl = Math.sin(lat * D2R),
    cl = Math.cos(lat * D2R),
    s = clamp(sl * Math.cos(arc) + cl * Math.sin(arc) * Math.cos(az * D2R), -1, 1),
    dl = Math.atan2(Math.sin(az * D2R) * Math.sin(arc) * cl, Math.cos(arc) - sl * s);
  return { lat: Math.asin(s) * R2D, lon: short(lon + dl * R2D), km: 2 * half * 6371 };
}
