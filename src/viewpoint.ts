/** Where the camera stands, in a few letters and digits for the code of an embedded map. */
export interface Viewpoint {
  /**
   * What the angles are counted from. `ground`: the Earth's own surface, so the same country stays in front. `sun`: the way to the Sun,
   * so a world stays lit from the same side. `space`: fixed directions. `craft`: the satellite being followed.
   */
  from: 'ground' | 'sun' | 'space' | 'craft';
  /** In radians. */
  yaw: number;
  pitch: number;
  /** Logarithm of the distance. */
  far: number;
  /** How far the middle is moved off the thing in view: to the right, up and towards the camera, in parts of the distance. */
  pan: [number, number, number];
  /** The world it hangs from, as links write it. */
  focus: string;
}
const FROM = { g: 'ground', s: 'sun', a: 'space', f: 'craft' } as const,
  WIDE = 4, // characters for each number
  MOST = 36 ** WIDE - 1,
  RANGE: [number, number][] = [
    [-Math.PI, Math.PI],
    [-Math.PI / 2, Math.PI / 2],
    [-20, 60],
    [-20, 20],
    [-20, 20],
    [-20, 20],
  ];
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function pack(v: Viewpoint): string {
  const kind = Object.entries(FROM).find(([, f]) => f === v.from)![0];
  return (
    'q' +
    kind +
    [turn(v.yaw), v.pitch, v.far, ...v.pan]
      .map((x, i) => {
        const [a, b] = RANGE[i];
        return Math.round(((Math.min(b, Math.max(a, x)) - a) / (b - a)) * MOST)
          .toString(36)
          .padStart(WIDE, '0');
      })
      .join('') +
    v.focus.replace(/[^a-z0-9]/gi, '')
  );
}
/** Null for anything that isn't one. */
export function unpack(word: string): Viewpoint | null {
  const m = word.match(/^q([gsaf])([0-9a-z]{24})([a-z0-9]*)$/);
  if (!m) return null;
  const n = RANGE.map(([a, b], i) => a + (parseInt(m[2].slice(i * WIDE, (i + 1) * WIDE), 36) / MOST) * (b - a));
  return { from: FROM[m[1] as keyof typeof FROM], yaw: n[0], pitch: n[1], far: n[2], pan: [n[3], n[4], n[5]], focus: m[3] };
}
