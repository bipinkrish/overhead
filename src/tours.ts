/** Guided tours: a row of places with a sentence on each. They move on by themselves until someone takes hold of the view. */
import {
  app,
  openGalaxy,
  openSight,
  openStar,
  select,
  setSatellites,
  toDeep,
  toEverything,
  toGalaxies,
  toHole,
  toMilkyWay,
  wholeSystem,
} from './app.ts';
import { esc, icon } from './dom.ts';
import { phone, sheetTo } from './sheet.ts';

interface Step {
  name: string;
  say: string;
  go: () => void | Promise<void>;
}
export interface Tour {
  id: string;
  name: string;
  steps: Step[];
}
const sight = (id: string) => async () => {
    await app.won.load();
    await openSight(app.won.id(id));
  },
  star = (name: string) => async () => {
    await app.stars.load();
    const i = app.stars.systems.find((s) => s.n === name)?.i ?? [...app.stars.names].find(([, e]) => e.n[0] === name)?.[0] ?? -1;
    if (i > 0) await openStar(i);
  },
  galaxy = (name: string) => async () => {
    await app.gal.load();
    await openGalaxy(app.gal.id(name));
  },
  world = (id: string) => () => toDeep(id);
export const TOURS: Tour[] = [
  {
    id: 'home',
    name: 'From the edge to home',
    steps: [
      {
        name: 'Everything we can see',
        say: 'Each dot is a galaxy or a quasar. The light at the edge has travelled for most of the age of the universe.',
        go: () => toEverything(),
      },
      {
        name: 'Our neighbourhood',
        say: 'Over 46,000 galaxies, gathered in clusters and long threads with great empty spaces between them.',
        go: () => toGalaxies(),
      },
      {
        name: 'Andromeda',
        say: 'The nearest large galaxy, 2.5 million light-years away. On a dark night you can see it without a telescope.',
        go: galaxy('NGC 224'),
      },
      {
        name: 'The Milky Way',
        say: 'Our own galaxy, with at least 100 billion stars. The Sun is a little over halfway out from the middle.',
        go: () => toMilkyWay(),
      },
      {
        name: 'Sagittarius A*',
        say: 'The black hole at the centre, as heavy as 4 million Suns. Its gravity bends the light of the gas around it.',
        go: () => toHole(),
      },
      {
        name: 'Carina Nebula',
        say: 'A cloud of gas where stars are being born, over 400 light-years wide.',
        go: sight('carina'),
      },
      {
        name: 'The Solar System',
        say: 'Every size and distance here is true, so the planets are only dots.',
        go: () => wholeSystem(),
      },
      {
        name: 'Saturn',
        say: 'Its rings are wider than most of the way to the Moon, and in most places only tens of metres thick.',
        go: world('saturn'),
      },
      {
        name: 'The Moon',
        say: 'The only other world people have walked on. The marks show where craft have landed.',
        go: world('sites:moon'),
      },
      {
        name: 'The Space Station',
        say: 'Home to people since November 2000. It goes round the Earth about every 93 minutes.',
        go: () => {
          const s = app.byId.get(25544);
          setSatellites(true);
          if (s) select(s.i, true);
        },
      },
    ],
  },
  {
    id: 'planets',
    name: 'The eight planets',
    steps: [
      { name: 'Mercury', say: 'The smallest planet and the fastest: its year lasts 88 days.', go: world('mercury') },
      { name: 'Venus', say: 'Hidden under cloud, and hot enough at the ground to melt lead.', go: world('venus') },
      { name: 'Earth', say: 'The only place we know of with life, and with oceans open to the sky.', go: world('earth') },
      { name: 'Mars', say: 'A cold desert with the largest volcano known, about 22 km high.', go: world('mars') },
      {
        name: 'Jupiter',
        say: 'Heavier than all the other planets together. The Great Red Spot is a storm wider than the Earth.',
        go: world('jupiter'),
      },
      { name: 'Saturn', say: 'Less dense than water. Its rings are almost pure ice.', go: world('saturn') },
      {
        name: 'Uranus',
        say: 'It lies on its side, so each pole has 42 years of light and then 42 of dark.',
        go: world('uranus'),
      },
      {
        name: 'Neptune',
        say: 'The farthest, with the fastest winds. It has been round the Sun once since it was found in 1846.',
        go: world('neptune'),
      },
    ],
  },
  {
    id: 'stars',
    name: 'Strange stars and worlds',
    steps: [
      {
        name: 'Proxima Centauri',
        say: 'The nearest star after the Sun, 4.2 light-years away, too faint to see without a telescope.',
        go: star('Proxima Cen'),
      },
      {
        name: 'TRAPPIST-1',
        say: 'Seven worlds about the size of the Earth, all closer to their star than Mercury is to the Sun.',
        go: star('TRAPPIST-1'),
      },
      {
        name: 'Betelgeuse',
        say: 'Hundreds of times as wide as the Sun. One day it will explode, perhaps within 100,000 years.',
        go: star('Betelgeuse'),
      },
      { name: 'Crab Nebula', say: 'What is left of a star that people saw explode in 1054.', go: sight('crab') },
      { name: 'Cassiopeia A', say: 'Another exploded star, only about 350 years old as we see it.', go: sight('casa') },
      { name: 'Sagittarius A*', say: 'And the black hole in the middle of it all.', go: () => toHole() },
    ],
  },
];

/** While one runs, the bottom sheet leaves the picture alone. */
export const touring = () => !!on;
let on: { t: Tour; i: number; timer: number; still: number } | null = null;
/** Long enough to read it twice, once the view is at rest. */
const READ = (s: string) => 2500 + s.length * 75;
function bar(): HTMLElement {
  let e = document.getElementById('tour');
  if (!e) {
    e = document.createElement('section');
    e.id = 'tour';
    e.setAttribute('aria-label', 'Guided tour');
    document.body.append(e);
    e.addEventListener('click', (q) => {
      const d = (q.target as HTMLElement).closest('button')?.dataset.t;
      if (d === 'x') stopTour();
      else if (d === 'pause') pause();
      else if (d) void to(on!.i + +d);
    });
  }
  return e;
}
function paint(): void {
  if (!on) return;
  const { t, i } = on,
    s = t.steps[i],
    b = (d: string, ic: string, name: string, off = false) =>
      `<button type="button" data-t="${d}" aria-label="${name}" title="${name}"${off ? ' disabled' : ''}>${icon(ic)}</button>`,
    e = bar(),
    had = (document.activeElement as HTMLElement | null)?.dataset?.t;
  e.innerHTML = `<div aria-live="polite"><b>${esc(s.name)}</b><p>${esc(s.say)}</p></div><nav>${b('-1', 'back', 'Back', !i)}${b('pause', on.timer ? 'pause' : 'play', on.timer ? 'Pause' : 'Go on')}<span>${i + 1} of ${t.steps.length}</span>${b('1', 'next', 'Next', i === t.steps.length - 1)}${b('x', 'x', 'End the tour')}</nav>`;
  if (had) e.querySelector<HTMLElement>(`[data-t="${had}"]`)?.focus();
}
function wait(): void {
  if (!on) return;
  clearInterval(on.timer);
  on.still = 0;
  const read = READ(on.t.steps[on.i].say);
  on.timer = window.setInterval(() => {
    if (!on || document.hidden) return;
    on.still = app.cosmos.flying ? 0 : on.still + 250;
    if (on.still < read) return;
    if (on.i < on.t.steps.length - 1) void to(on.i + 1);
    else pause(false);
  }, 250);
}
function pause(toggle = true): void {
  if (!on) return;
  if (on.timer) {
    clearInterval(on.timer);
    on.timer = 0;
  } else if (toggle) wait();
  paint();
}
async function to(i: number): Promise<void> {
  if (!on || !on.t.steps[i]) return;
  const was = on;
  clearInterval(on.timer);
  on.i = i;
  on.timer = 1;
  paint();
  try {
    await on.t.steps[i].go();
  } catch {
    /* it says so itself; the next stop may still work */
  }
  if (on === was && on.i === i && on.timer) wait();
}
export function startTour(id: string): void {
  const t = TOURS.find((x) => x.id === id);
  if (!t) return;
  stopTour();
  on = { t, i: 0, timer: 0, still: 0 };
  document.body.dataset.tour = '';
  if (phone()) sheetTo('shut');
  void to(0);
}
export function stopTour(): void {
  if (on) clearInterval(on.timer);
  on = null;
  delete document.body.dataset.tour;
  document.getElementById('tour')?.remove();
}
/** Someone has taken hold of the view, so it stays where they put it. */
export const handsOn = () => {
  if (on?.timer) pause();
};
