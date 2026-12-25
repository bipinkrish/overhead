/** The Options menu: what is drawn and what isn't. */
import { app, auroraOn, setAurora, setSatellites, setToday, viewNow } from './app.ts';
import { $, icon } from './dom.ts';
import { words } from './labels.ts';
import { choices, keep } from './options.ts';
import { giveBack } from './fold.ts';
import { closeShare } from './overlays.ts';
import { draw } from './panel.ts';
import { state } from './state.ts';

/** The id is what a choice is saved under, so it stays the same when the name changes. */
type Switch = [id: string, name: string, on: () => boolean, set: (v: boolean) => void];
/** Every switch, always all of them. One that belongs to another view keeps its setting until you get there. */
const SWITCHES: [string, Switch[]][] = [
  [
    'General',
    [
      [
        'labels',
        'Text labels',
        () => words.on,
        (v) => {
          words.on = v;
        },
      ],
      [
        'constellations',
        'Constellations',
        () => (state.view === 'earth' ? app.cosmos.constellations : app.space.showCon),
        (v) => {
          app.space.showCon = app.cosmos.constellations = v;
        },
      ],
      [
        'orbits',
        'Orbits',
        () => app.space.showOrbits,
        (v) => {
          app.space.showOrbits = app.cosmos.exo.showOrbits = app.cosmos.hole.showOrbits = v;
        },
      ],
    ],
  ],
  [
    'Earth and Solar System',
    [
      ['satellites', 'Satellites', () => app.globe.showSats, (v) => setSatellites(v)],
      ['today', 'Latest Earth photo', () => app.globe.showToday, (v) => setToday(v)],
      ['aurora', 'Aurora', auroraOn, (v) => void setAurora('option', v)],
      [
        'asteroids',
        'Asteroids',
        () => app.space.showBelt,
        (v) => {
          app.space.showBelt = v;
        },
      ],
      [
        'passing',
        'Passing asteroids',
        () => app.visits.showPass,
        (v) => {
          app.visits.showPass = v;
        },
      ],
      [
        'landings',
        'Landing sites',
        () => app.visits.showSites,
        (v) => {
          app.visits.showSites = v;
        },
      ],
    ],
  ],
  [
    'Stars and Milky Way',
    [
      [
        'hosts',
        'With planets only',
        () => app.stars.only,
        (v) => {
          app.stars.only = v;
        },
      ],
      [
        'zone',
        'Habitable zone',
        () => app.cosmos.exo.showZone,
        (v) => {
          app.cosmos.exo.showZone = v;
        },
      ],
      [
        'nebulae',
        'Nebulae',
        () => app.won.showNeb,
        (v) => {
          app.won.showNeb = v;
        },
      ],
      [
        'clusters',
        'Star clusters',
        () => app.won.showClusters,
        (v) => {
          app.won.showClusters = v;
        },
      ],
      [
        'pulsars',
        'Pulsars',
        () => app.won.showPulsars,
        (v) => {
          app.won.showPulsars = v;
        },
      ],
    ],
  ],
];
/** Those that change what is seen from the ground. */
const SKY = ['labels', 'constellations', 'satellites', 'nebulae', 'clusters', 'pulsars'];
const swAt = (e: Element) => SWITCHES.flatMap(([, l]) => l).find(([id]) => id === (e as HTMLElement).dataset.s)!;
export function paint(): void {
  const o = $('opts');
  if (!o) return;
  for (const b of o.querySelectorAll('.sw')) b.setAttribute('aria-checked', String(swAt(b)[2]()));
}
const buttons = (l: Switch[]) =>
  l
    .map(
      ([id, n]) =>
        `<button type="button" class="sw" role="switch" data-s="${id}" aria-checked="false"><i></i><span>${n}</span></button>`,
    )
    .join('');
/** A small window that stays open, so each switch can be seen working. In the sky only what changes the sky is in it. */
export function options(opener = 't-opts', sky = false): void {
  if ($('opts')) return closeOptions();
  closeShare();
  const e = document.createElement('section');
  e.id = 'opts';
  e.setAttribute('role', 'dialog');
  e.setAttribute('aria-labelledby', 'opts-h');
  e.dataset.of = opener;
  const cols = sky
    ? `<div role="group" aria-label="The sky">${buttons(SWITCHES.flatMap(([, l]) => l).filter(([id]) => SKY.includes(id)))}</div>`
    : SWITCHES.map(([t, l]) => `<div role="group" aria-label="${t}"><h3>${t}</h3>${buttons(l)}</div>`).join('');
  e.innerHTML = `<header><h2 id="opts-h">Options</h2><button type="button" class="shut" aria-label="Close">${icon('x')}</button></header><div class="cols">${cols}</div>`;
  document.body.append(e);
  $(opener).setAttribute('aria-expanded', 'true');
  paint();
  (e.querySelector('.sw') as HTMLElement).focus({ preventScroll: true });
  e.onclick = (q) => {
    const b = (q.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.classList.contains('shut')) return closeOptions();
    const [id, , on, set] = swAt(b),
      v = !on();
    set(v);
    keep(id, v);
    paint();
    draw();
  };
}
/** Views that would look empty with a switch off. */
const NEEDS: Record<string, RegExp> = {
  satellites: /^(?!space|stars|galaxies)./,
  passing: /^spaceX(passes|near)/,
  landings: /^spaceXsites/,
  nebulae: /^galaxiesXw/,
};
/** Put back what was chosen on an earlier visit, except where it would hide what this link is about. */
export function recall(): void {
  const was = choices(),
    view = viewNow();
  for (const [, l] of SWITCHES)
    for (const [id, , on, set] of l) if (id in was && was[id] !== on() && !(on() && NEEDS[id]?.test(view))) set(was[id]);
}
/** How each switch stands before anyone touches it. */
let first: Record<string, boolean> = {};
export const noteFirst = (): void => {
  first = Object.fromEntries(SWITCHES.flatMap(([, l]) => l).map(([id, , on]) => [id, on()]));
};
/** Those that stand the other way now, as the embed code writes them: zlabels for labels turned off, zaurora for aurora turned on. */
export const changed = (): string[] =>
  SWITCHES.flatMap(([, l]) => l)
    .filter(([id, , on]) => on() !== first[id])
    .map(([id]) => `z${id}`);
/** Set a map on another website the way its code says. */
export function applyChanged(words: string): void {
  const all = SWITCHES.flatMap(([, l]) => l);
  for (const w of words.split('-')) {
    const s = w[0] === 'z' && all.find(([id]) => id === w.slice(1));
    if (s) s[3](!first[s[0]]);
  }
}
export function closeOptions(): void {
  const o = $('opts');
  if (!o) return;
  const had = o.contains(document.activeElement);
  o.remove();
  giveBack(o.dataset.of!, had);
}
