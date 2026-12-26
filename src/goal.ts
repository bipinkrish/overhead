/** Anything that can be looked for or chosen, by the words the views use for it: how to open it, and which way it lies from where you stand. */
import { Vector3 } from 'three';
import {
  app,
  openFigure,
  openGalaxy,
  openOrbiter,
  openSight,
  openStar,
  select,
  setCountry,
  setPlace,
  starOf,
  toDeep,
  toGalaxies,
  toHole,
  toMilkyWay,
} from './app.ts';
import { ecef, RE } from './astro.ts';
import { BODIES } from './bodies.ts';
import { PURPOSES } from './catalog.ts';
import { km, num } from './dom.ts';
import { days } from './ephem.ts';
import { GC } from './galactic.ts';
import { world } from './globe.ts';
import { missionOf } from './missions.ts';
import { lyLong } from './panel.ts';
import { along, title } from './paths.ts';
import { U } from './scales.ts';
import { state, type Place } from './state.ts';
import { KIND } from './wonders.ts';

/** `body` is what state.ts and the links call it, such as 'saturn', 's12' or 'hole'. */
export type Thing = { sat: number } | { land: string } | { spot: Place } | { view: 'deep' | 'stars' | 'galaxies'; body: string };

export function openThing(t: Thing): void {
  if ('sat' in t) return select(t.sat);
  if ('land' in t) return setCountry(t.land);
  if ('spot' in t) return setPlace(t.spot);
  const { view, body } = t,
    n = +body.slice(1);
  if (view === 'deep') return void toDeep(body);
  if (view === 'stars') {
    const o = starOf(body);
    return void (o ? openStar(o.i, o.j) : openFigure(n));
  }
  void (body === 'mw'
    ? toMilkyWay()
    : body === 'hole'
      ? toHole()
      : body.startsWith('hole:')
        ? openOrbiter(+body.slice(5))
        : body[0] === 'w'
          ? openSight(n)
          : body[0] === 'g'
            ? openGalaxy(n)
            : toGalaxies());
}
/** What is open now, if it is one particular thing. */
export function onShow(): Thing | null {
  if (state.view !== 'earth') return state.body ? { view: state.view, body: state.body } : null;
  if (state.selected >= 0) return { sat: state.selected };
  return state.scope === 'country' && state.country ? { land: state.country } : null;
}

/** Something to be shown the way to. */
export interface Goal {
  thing: Thing;
  name: string;
  /** What it is and how far, from the vector `at` gave. */
  about: (d: Vector3) => string;
  /** From your eyes to it, in the page's own axes, or null while that isn't known. */
  at: () => Vector3 | null;
  /** Fetches what `at` needs. */
  ready?: () => Promise<unknown>;
  /** Why it stays unknown. */
  lost?: string;
}
const p3 = [0, 0, 0];
/** From your eyes to a point of the Earth's own axes. */
const near = (p: ArrayLike<number>) => {
  const { lat, lon } = app.globe.place!;
  return world(p, new Vector3())
    .sub(world(ecef(lat, lon), new Vector3()))
    .applyQuaternion(app.globe.root.quaternion);
};
const ground = (thing: Thing, name: string, lat: number, lon: number): Goal => ({
  thing,
  name,
  about: (d) => `Through the Earth, ${num(d.length() * RE)} km away`,
  at: () => near(ecef(lat, lon)),
});
const away = (what: string) => (d: Vector3) => `${what}, ${km(d.length() / U)} away`;
/** Null for lists and other pages that lie in no one direction. */
export function goalOf(thing: Thing): Goal | null {
  if ('spot' in thing) return ground(thing, thing.spot.name, thing.spot.lat, thing.spot.lon);
  if ('land' in thing) {
    const c = app.countries.find((k) => k.a3 === thing.land);
    return c ? ground(thing, c.name, c.label[1], c.label[0]) : null;
  }
  if ('sat' in thing) {
    const s = app.sats[thing.sat];
    if (!s) return null;
    return {
      thing,
      name: s.name,
      about: (d) => `${PURPOSES[s.purpose].name}, ${num(d.length() * RE)} km away`,
      at: () => (app.globe.at(thing.sat, state.time, p3) ? near(p3) : null),
      lost: 'Its orbit isn’t known well enough today',
    };
  }
  const { view, body } = thing,
    n = +body.slice(1);
  if (view === 'deep') return body === 'passes' || body === 'missions' || body.startsWith('flew:') ? null : deep(thing, body);
  if (view === 'stars') {
    const S = app.stars,
      o = starOf(body),
      ready = () => S.load();
    if (o)
      return {
        thing,
        name: S.name(o.i),
        about: (d) => `${S.sysOf.has(o.i) ? 'Star with planets' : 'Star'}, ${light(d.length())} away`,
        at: () => (S.ready ? S.at(o.i) : null),
        ready,
      };
    const f = S.figures[n];
    if (!f) return null;
    return {
      thing,
      name: f.name,
      about: () => 'Constellation',
      // the middle of the figure as it looks from here, however far each of its stars is
      at: () => f.stars.reduce((m, i) => m.add(S.at(i).normalize()), new Vector3()),
      ready,
    };
  }
  if (body[0] === 'w') {
    const s = app.won.list[n];
    return s ? { thing, name: s.n, about: () => `${KIND[s.k]}, ${light(s.ly)} away`, at: () => app.won.at(n) } : null;
  }
  if (body[0] === 'g')
    return app.gal.list[n]
      ? { thing, name: app.gal.name(n), about: (d) => `Galaxy, ${light(d.length())} away`, at: () => app.gal.at(n) }
      : null;
  if (body === 'mw' || body.startsWith('hole'))
    return {
      thing,
      name: body === 'mw' ? 'Middle of the Milky Way' : 'Sagittarius A*',
      about: (d) => `${body === 'mw' ? 'Where our galaxy is brightest' : 'Black hole'}, ${light(d.length())} away`,
      at: () => GC.clone(),
    };
  return null;
}
const light = (ly: number) => (ly < 100 ? `${num(ly, 1)} light-years` : lyLong(ly));
/** Worlds, spacecraft, asteroids, and what people have landed on or sent round other worlds. */
function deep(thing: Thing, body: string): Goal | null {
  const sp = app.space,
    v = app.visits,
    eye = app.cosmos.camera.position;
  if (body.startsWith('near:')) {
    const p = v.passOf(body);
    if (!p) return null;
    const when = new Date(v.when(p)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    return {
      thing,
      name: title(p).name,
      about: away('Asteroid'),
      at: () => {
        const q = along(p, days(state.time));
        return q && sp.beside('earth', q).sub(eye);
      },
      lost: `Its path is only known around ${when}`,
    };
  }
  const m = missionOf(body),
    id = m ? m.at : body.replace(/^sites:/, ''),
    b = BODIES.find((k) => k.id === id),
    c = sp.craft.find((k) => k.id === id);
  if (id === 'earth' || (!b && !c && sp.ready)) return null;
  const host = b && (b.id === 'moon' ? 'the Moon' : b.id === 'sun' ? 'the Sun' : b.name),
    kind = m
      ? `${m.site ? 'On' : 'At'} ${host}`
      : !b
        ? 'Spacecraft'
        : b.kind === 'star'
          ? 'Our star'
          : id === 'moon'
            ? 'Our Moon'
            : b.kind === 'moon'
              ? `Moon of ${BODIES.find((k) => k.id === b.parent)!.name}`
              : b.kind === 'dwarf'
                ? 'Dwarf planet'
                : 'Planet';
  return {
    thing,
    name: m?.n ?? b?.name ?? c?.name ?? body.replace(/-/g, ' ').replace(/\b\w/g, (x) => x.toUpperCase()), // its name is still on the way
    about: away(kind),
    at: () => (sp.placed(id) ? sp.rel(id).sub(eye) : null),
    ready: () => sp.load(),
    lost: 'Where it is today isn’t known',
  };
}
