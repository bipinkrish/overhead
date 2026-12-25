/** Two things side by side: how big each is, how far apart they are, and how long the trip would take. */
import { Vector3 } from 'three';
import { app, toPair } from './app.ts';
import { BODIES } from './bodies.ts';
import { esc, icon, km, num } from './dom.ts';
import { GC } from './galactic.ts';
import { type Thing } from './goal.ts';
import { RS_KM } from './hole.ts';
import { openSearch } from './overlays.ts';
import { lyLong, swap } from './panel.ts';
import { U } from './scales.ts';
import { LY_KM, tempOf } from './stars.ts';
import { starLink, state } from './state.ts';

/** Something that can be measured. */
interface Measured {
  name: string;
  /** Across, in km, or null when nobody knows or it hardly has a size on this scale. */
  wide: number | null;
  /** Its colour in the drawing, or a map of its ground. */
  tint: string;
  map?: string;
  /** Where it is: in km from the Sun within the Solar System, in light-years from it beyond. */
  at: () => { near: Vector3 } | { far: Vector3 } | null;
}
const TINT: Record<string, string> = { sun: '#fff6e8' };
/** Null for anything without one place and one size, such as a list, a country or a satellite. */
export function measure(t: Thing): Measured | null {
  if (!('view' in t)) return null;
  const { body, view } = t,
    n = +body.slice(1);
  if (view === 'deep') {
    const b = BODIES.find((x) => x.id === body),
      c = app.space.craft.find((x) => x.id === body);
    if (!b && !c) return null;
    return {
      name: b ? (b.id === 'sun' || b.id === 'moon' ? `the ${b.name}` : b.name) : c!.name,
      wide: b ? b.km * 2 : null,
      tint: TINT[body] ?? '#9fb0c9',
      map: b?.tex,
      at: () => (app.space.placed(body) ? { near: app.space.abs(body).divideScalar(U) } : null),
    };
  }
  if (view === 'stars') {
    const S = app.stars;
    if (!/^s\d+$/.test(body) || !S.ready || !n) return null;
    const c = tempOf(S.ci[n]);
    return {
      name: S.name(n),
      wide: (S.sysOf.get(n)?.R ?? app.cosmos.radius(n)) * 1391400,
      tint: c < 3800 ? '#ffb27a' : c < 5200 ? '#ffd9a8' : c < 7500 ? '#fff6e8' : '#cfe0ff',
      at: () => ({ far: S.at(n) }),
    };
  }
  if (body === 'hole') return { name: 'Sagittarius A*', wide: 2 * RS_KM, tint: '#050505', at: () => ({ far: GC.clone() }) };
  if (body === 'mw') return { name: 'the Milky Way', wide: 1e5 * LY_KM, tint: '#c9d3ea', at: () => ({ far: GC.clone() }) };
  if (body[0] === 'g' && app.gal.list[n])
    return {
      name: app.gal.name(n),
      wide: app.gal.list[n].R ? 2 * app.gal.radius(n) * LY_KM : null,
      tint: '#c9d3ea',
      at: () => ({ far: app.gal.at(n) }),
    };
  if (body[0] === 'w' && app.won.list[n]) {
    const s = app.won.list[n];
    return { name: s.n, wide: s.r ? 2 * s.r * LY_KM : null, tint: '#e8b3c4', at: () => ({ far: app.won.at(n) }) };
  }
  return null;
}
/** In km, now. */
export function between(a: Measured, b: Measured): number | null {
  const [p, q] = [a.at(), b.at()];
  if (!p || !q) return null;
  if ('near' in p && 'near' in q) return p.near.distanceTo(q.near);
  // seen from another star, the whole Solar System is one point
  const far = (x: typeof p) => ('far' in x ? x.far : new Vector3());
  return far(p).distanceTo(far(q)) * LY_KM;
}

const YEAR = 31557600;
/** Any length of time, from seconds to billions of years. */
export function takes(sec: number): string {
  const y = sec / YEAR;
  if (sec < 90) return `${num(sec, sec < 10 ? 1 : 0)} seconds`;
  if (sec < 5400) return `${num(sec / 60)} minutes`;
  if (sec < 172800) return `${num(sec / 3600)} hours`;
  if (y < 2) return `${num(sec / 86400)} days`;
  return y < 1e4
    ? `${num(y)} years`
    : y < 1e6
      ? `${num(Math.round(y / 1000))} thousand years`
      : y < 1e9
        ? `${num(y / 1e6, y < 1e7 ? 1 : 0)} million years`
        : `${num(y / 1e9, y < 1e10 ? 1 : 0)} billion years`;
}
const far = (k: number) => {
  const ly = k / LY_KM;
  return ly < 0.1 ? km(k) : ly < 1000 ? `${num(ly, ly < 100 ? 1 : 0)} light-years` : lyLong(ly);
};
/** Light, Voyager 1 as it leaves the Solar System, and an airliner. */
export const SPEEDS: [name: string, kms: number][] = [
  ['Light', 299792.458],
  ['Voyager 1', 16.9],
  ['A passenger jet', 0.25],
];

const BOX = 288,
  GAP = 14;
/** Both at the same scale, the larger filling most of the width. One too small to show is a dot, and says so. */
function drawn(a: Measured, b: Measured): string {
  if (!a.wide || !b.wide) return '';
  const big = Math.max(a.wide, b.wide),
    room = BOX - GAP,
    k = Math.min(170 / big, room / (a.wide + b.wide)),
    disc = (m: Measured) => {
      const d = m.wide! * k,
        s = Math.max(2, d);
      return `<i class="disc" style="width:${s.toFixed(1)}px;height:${s.toFixed(1)}px;background-color:${m.tint};${m.map && d > 8 ? `background-image:radial-gradient(circle at 34% 34%,#0000 35%,#000a 78%),url(./tex/${m.map}.webp);background-size:100% 100%,auto 100%` : d > 8 ? 'background-image:radial-gradient(circle at 34% 34%,#0000 45%,#0006 90%)' : ''}"></i>`;
    };
  return `<div class="pair" aria-hidden="true">${disc(a)}${disc(b)}</div>`;
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
function sizes(a: Measured, b: Measured): string {
  if (!a.wide || !b.wide) return '';
  const [l, s] = a.wide >= b.wide ? [a, b] : [b, a],
    r = l.wide! / s.wide!;
  return `<p class="note">${
    r < 1.05
      ? `${cap(a.name)} and ${b.name} are about the same size.`
      : `${cap(l.name)} is ${r < 10 ? num(r, 1) : r < 1e6 ? num(r) : `${num(r / (r < 1e9 ? 1e6 : 1e9), 1)} ${r < 1e9 ? 'million' : 'billion'}`} times as wide as ${s.name}.${r > 170 ? ` At this scale ${s.name} would be far smaller than the dot.` : ''}`
  }</p>`;
}
const DEFAULT: [Thing, Thing] = [
  { view: 'deep', body: 'earth' },
  { view: 'deep', body: 'jupiter' },
];
let pair: [Thing, Thing] = DEFAULT;
/** The two things on the page. */
export const pairNow = () => pair;
/** Take the pair that a link or a button named. Anything that can't be measured gives way to the one before. */
export function setPair(p: [Thing | null, Thing | null]): void {
  pair = [p[0] ?? DEFAULT[0], p[1] ?? DEFAULT[1]];
  if (JSON.stringify(pair[0]) === JSON.stringify(pair[1]))
    pair[1] = JSON.stringify(pair[0]) === JSON.stringify(DEFAULT[1]) ? DEFAULT[0] : DEFAULT[1];
}
export function comparePage(): void {
  const [a, b] = pair.map(measure);
  if (!a || !b) {
    setPair([null, null]);
    return comparePage();
  }
  const pick = (m: Measured, i: number) =>
    `<button class="pick" type="button" data-pair="${i}" data-f="pair${i}" aria-label="${esc(m.name)}. Change">${esc(cap(m.name))}${icon('down')}</button>`;
  swap(
    `<button class="back" type="button" data-page="guide" data-f="back">${icon('back')}What to see</button><h1 class="name pairs">${pick(a, 0)} and ${pick(b, 1)}</h1>${drawn(a, b)}<div class="scroll">${sizes(a, b)}<dl>${[
      a,
      b,
    ]
      .map(
        (m) =>
          `<dt>${esc(cap(m.name))}</dt><dd${m.wide ? '' : ' class="none"'}>${m.wide ? `${far(m.wide)} wide` : 'Size not listed'}</dd>`,
      )
      .join('')}</dl><div id="gap">${gap()}</div></div>`,
    `pair${JSON.stringify(pair)}`,
  );
}
/** What changes as they move. */
export function gap(): string {
  const [a, b] = pair.map(measure),
    d = a && b && between(a, b);
  if (!d) return '';
  return `<h2>The way between them</h2><dl><dt>Distance${state.live && ends() ? ' now' : ''}</dt><dd>${far(d)}</dd>${SPEEDS.map(([n, v]) => `<dt>${n}</dt><dd>${takes(d / v)}</dd>`).join('')}</dl>`;
}
/** Both ends when they are in the Solar System, for the line on the map and for links. */
export const ends = (): [string, string] | null => {
  const [a, b] = pair;
  return 'view' in a && 'view' in b && a.view === 'deep' && b.view === 'deep' ? [a.body, b.body] : null;
};
/** Both, as links write them. Two from the Solar System need no more than their names. */
export function pairWords(): string {
  const two = ends(),
    plain = (id: string) => id.replace(/[^a-z0-9]/gi, '');
  if (two) return two.map(plain).join('V');
  return pair
    .map((t) =>
      !('view' in t)
        ? ''
        : t.view === 'deep'
          ? `D${plain(t.body)}`
          : t.view === 'stars'
            ? `S${starLink.write(t.body)}`
            : `G${starLink.far(t.body)}`,
    )
    .join('-v');
}
/** Choose what stands at one end. */
export function choose(i: 0 | 1): void {
  openSearch(
    'all',
    (t) => {
      const p = [...pair] as [Thing, Thing];
      p[i] = t;
      if (JSON.stringify(p[0]) === JSON.stringify(p[1])) p[1 - i] = pair[i];
      setPair(p);
      toPair();
    },
    (t) => !!measure(t),
  );
}
