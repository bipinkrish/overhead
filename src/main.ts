import './style.css';
import { $, icon } from './dom.ts';
import {
  app,
  openSight,
  toSights,
  toEverything,
  openFigure,
  openGalaxy,
  openOrbiter,
  openStar,
  toGalaxies,
  toHole,
  toMilkyWay,
  starOf,
  toStars,
  toast,
  emit,
  frame,
  goLive,
  hold,
  homeDist,
  loop,
  aboveMe,
  lookUp,
  toStation,
  on,
  resize,
  select,
  setCountry,
  setFollow,
  setPlace,
  setSatellites,
  setWhole,
  standAsAsked,
  start,
  toDeep,
  toEarth,
  toPair,
  togglePlay,
  upFrom,
  watch,
  watchTrip,
  wholeSystem,
} from './app.ts';
import { aboutOpen, closeAbout, openAbout } from './about.ts';
import { closeSearch, closeShare, openSearch, share } from './overlays.ts';
import { initHappenings } from './happenings.ts';
import { initPanel, tapGround, draw } from './panel.ts';
import { handsOn, startTour, touring } from './tours.ts';
import { initScale, initTime } from './timebar.ts';
import { initSheet, layoutSheet, phone, sheetTo, showMap } from './sheet.ts';
import { fold, initFold } from './fold.ts';
import { onShow } from './goal.ts';
import { labels } from './labels.ts';
import { savePicture } from './picture.ts';
import { pick, pov, stop } from './pov.ts';
import { initInstall, install, installable } from './install.ts';
import { applyChanged, closeOptions, noteFirst, options, paint, recall } from './switches.ts';
import { EMBED } from './embed.ts';
import { initFramed } from './framed.ts';
import { HERE, showWords } from './pages.ts';
import { over } from './app.ts';
import { state } from './state.ts';
import { GAL, HOLE, SPOT } from './galactic.ts';
import { SSTARS, sNow, yearOf, RS_AU } from './hole.ts';
import { lyLong } from './panel.ts';

const tip = $('tip');
let tipAt = 0;

// ---------- top bar ----------
type View = typeof state.view;
const PLACES: Record<View, [icon: string, name: string, go: () => void]> = {
  earth: ['globe', 'Earth', () => void toEarth()],
  deep: ['planet', 'Solar System', () => wholeSystem()],
  stars: ['stars', 'Stars', () => void toStars()],
  galaxies: ['galaxy', 'Galaxies', () => void toMilkyWay()],
};
/** One step further out each time, and home from the furthest. The link at the top of the panel leads back in. */
const NEXT: Record<View, View> = { earth: 'deep', deep: 'stars', stars: 'galaxies', galaxies: 'earth' };
const bar = (id: string, ic: string, t: string, tip = t, more = '') =>
  `<button type="button" id="${id}" aria-label="${t}" title="${tip}"${more}>${icon(ic)}</button>`;
function nav(): void {
  $('nav').innerHTML =
    bar('n-search', 'search', 'Search') +
    bar('t-image', 'camera', 'Save image', 'Save a picture of this view (P)') +
    bar('n-hud', 'eyeoff', 'Hide', 'Hide the controls (H)') +
    `<button type="button" id="n-more" aria-label="More" title="More" aria-expanded="false" aria-controls="tools">${icon('more')}${icon('x')}</button>`;
  $('n-search').onclick = () => openSearch();
  $('t-image').onclick = () => void savePicture();
  $('n-hud').onclick = () => hud(document.body.dataset.hud === 'off');
}
function ways(): void {
  const v = NEXT[state.view],
    e = $('n-1'),
    [ic, t, go] = PLACES[v];
  if (e.dataset.to === v) return;
  e.dataset.to = v;
  e.innerHTML = icon(ic);
  e.setAttribute('aria-label', t);
  e.title = t;
  e.onclick = () => {
    go();
    showMap();
  };
}
/** This view, then places to go. fold.ts says which row each button is in. */
function tools(): void {
  $('tools').innerHTML =
    bar('t-opts', 'sliders', 'Options', undefined, ' aria-haspopup="dialog" aria-expanded="false"') +
    bar('t-share', 'share', 'Share', undefined, ' aria-haspopup="dialog" aria-expanded="false"') +
    bar('t-about', 'info', 'About', undefined, ' aria-expanded="false"') +
    '<hr id="n-line">' +
    bar('n-see', 'tonight', 'What to see', 'What to see tonight and soon') +
    bar('n-me', 'pin', 'Above me', 'What’s above me') +
    bar('n-1', 'planet', 'Solar System') +
    `<button type="button" id="n-pov" aria-label="POV" title="Point your phone at the sky to see what is there">${icon('pov')}<span>POV</span></button>` +
    bar(
      'n-install',
      'install',
      'Install',
      'Install Overhead as an app',
      ` aria-haspopup="dialog" aria-expanded="false"${installable() ? '' : ' hidden'}`,
    ) +
    bar('n-iss', 'station', 'Space Station', 'Follow the Space Station'); // only in the place Install leaves
  ways();
  initInstall(() => ($('n-install').hidden = !installable()));
  $('n-pov').onclick = () => {
    closeOptions();
    closeShare();
    void pov();
  };
  $('n-install').onclick = () => {
    closeOptions();
    install();
  };
  for (const [id, go] of [
    ['n-me', () => aboveMe()],
    ['n-see', () => aboveMe('guide')],
    ['n-iss', toStation],
  ] as const)
    $(id).onclick = () => {
      closeOptions();
      closeShare();
      go();
      if (phone()) sheetTo('half');
    };
  $('t-opts').onclick = () => options();
  $('t-share').onclick = () => {
    closeOptions();
    share();
  };
  $('t-about').onclick = () => {
    closeOptions();
    closeShare();
    openAbout();
  };
}
/** With the controls away, the buttons wait past the right-hand edge. `ready` once the pointer has left that side, or they would never get out. */
const EDGE = 130;
let ready = false,
  told = false;
const near = (on: boolean) => {
  // a box opened from one of the buttons keeps them there
  document.body.toggleAttribute('data-near', on || !!($('opts') || $('share')));
};
addEventListener('pointermove', (e: PointerEvent) => {
  if (document.body.dataset.hud !== 'off' || e.pointerType === 'touch' || e.buttons) return;
  // once they are out, all of them can be reached
  const shown = () => document.body.hasAttribute('data-near'),
    were = shown(),
    reach = were ? Math.max($('nav').offsetWidth, $('tools').offsetWidth) + 70 : EDGE,
    side = e.clientX > innerWidth - reach;
  if (!side) ready = true;
  near(side && ready);
  // a button the keyboard had reached would hold them there
  if (were && !shown()) document.querySelector<HTMLElement>(':is(#nav, #tools) :focus')?.blur();
});
document.documentElement.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'touch') return;
  ready = true;
  near(false);
});
/** Clear away the controls. The name stays, and so do the labels on the scene, which have a switch of their own in Options. */
function hud(show: boolean): void {
  const b = $('n-hud'),
    t = show ? 'Hide' : 'Show';
  closeOptions();
  closeShare();
  ready = false;
  near(false);
  document.body.dataset.hud = show ? 'on' : 'off';
  b.innerHTML = icon(show ? 'eyeoff' : 'eye');
  b.setAttribute('aria-label', `${t} the controls`);
  b.title = `${t} the controls (H)`;
  tip.classList.remove('on');
  layoutSheet();
  if (show) return;
  (document.activeElement as HTMLElement | null)?.blur?.();
  if (told) return;
  told = true;
  toast(
    matchMedia('(hover: none)').matches
      ? 'Tap the picture to get the controls back.'
      : 'Move to the right-hand side to get the controls back.',
  );
}

// ---------- keys ----------
const inPov = () => 'pov' in document.body.dataset;
addEventListener('keydown', (e: KeyboardEvent) => {
  const t = e.target as HTMLElement,
    typing = /INPUT|SELECT|TEXTAREA/.test(t.tagName) && (t as HTMLInputElement).type !== 'range';
  // an embedded map leaves the other keys to the page around it
  if (EMBED && !/^(Arrow\w+|[-+=_ ])$/.test(e.key)) return;
  if (e.key === 'Escape') {
    if (inPov() && $('search').hidden && !$('opts')) return stop();
    if (fold()) return;
    if ($('share')) return closeShare();
    if ($('opts') && $('search').hidden) return closeOptions();
    if (document.body.dataset.hud === 'off' && $('search').hidden) return hud(true);
    if (!$('search').hidden) return closeSearch();
    if (typing) return t.blur();
    if (aboutOpen()) return closeAbout();
    if (state.view === 'galaxies') {
      if (state.body.startsWith('hole:')) void toHole(true);
      else if (state.body === 'hole') void toMilkyWay();
      else if (/^w\d+$/.test(state.body) && app.won.list[+state.body.slice(1)].ly < 2.5e5) void toSights();
      else if (state.body === 'sights') void toStars();
      else if (state.body) void toGalaxies();
      else void toStars();
      return;
    }
    if (state.view === 'stars') {
      const o = starOf(state.body);
      if (o && o.j >= 0) void openStar(o.i);
      else if (state.body) void toStars();
      else wholeSystem();
      return;
    }
    if (state.view === 'deep') {
      const u = upFrom(state.body);
      if (u) void toDeep(u);
      else if (state.body) wholeSystem();
      else void toEarth();
      return;
    }
    if (app.globe.mode === 'sky') {
      lookUp(false);
      return draw();
    }
    if (state.follow) return setFollow(false);
    if (state.selected >= 0) return select(-1);
    if (state.scope !== 'earth') setWhole();
    return;
  }
  if (typing || e.metaKey || e.ctrlKey || e.altKey || !$('search').hidden) return;
  const press = t.closest('button,[role=slider],a,input');
  const turn: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] },
    v = turn[e.key],
    cam = app.cosmos;
  if (v && !press) {
    e.preventDefault();
    return e.shiftKey ? cam.push(v[0], v[1]) : cam.nudge(v[0], v[1]);
  }
  if (e.key === ' ' && !press) {
    e.preventDefault();
    return togglePlay();
  }
  switch (e.key) {
    case '/':
      e.preventDefault();
      return inPov() ? $('p-search').click() : openSearch();
    case '+':
    case '=':
      return cam.zoom(0.8);
    case '-':
    case '_':
      return cam.zoom(1.25);
    case 'n':
    case 'N':
      return goLive();
    case 'f':
    case 'F':
      if (state.selected >= 0) setFollow(!state.follow);
      return;
    case 't':
    case 'T':
      return void toStars();
    case 'g':
    case 'G':
      return void toMilkyWay();
    case 'b':
    case 'B':
      return void toSights();
    case 'v':
    case 'V':
      if (inPov()) return $('p-opts').click();
      if (document.body.dataset.hud === 'off') hud(true);
      return options();
    case 'p':
    case 'P':
      return void savePicture();
    case 'h':
    case 'H':
      return hud(document.body.dataset.hud === 'off');
    case 's':
    case 'S':
      return state.view === 'deep' ? void toEarth() : wholeSystem();
  }
});

// ---------- pointer over the scene ----------
/** Thousands of satellites cover the land. Where they crowd together a tap means the country; over water, in space or up close it means the satellite. */
function satAt(x: number, y: number, r: number): number {
  const g = app.globe,
    i = g.pick(x, y, r, state.time);
  if (i < 0 || g.crowd < 3 || g.mode !== 'orbit' || i === state.selected || (state.scope !== 'earth' && g.emphTo[i] >= 2))
    return i;
  const q = g.ground2(x, y);
  return q && over(q.lat, q.lon) ? -1 : i;
}
function hover(x: number, y: number): void {
  const n = performance.now();
  if (n - tipAt < 45 || matchMedia('(hover: none)').matches) return;
  tipAt = n;
  const c = app.cosmos,
    g = app.globe;
  let t = '',
    key = '',
    hit = false;
  if (state.view === 'galaxies') {
    if (x > 0) {
      const id = c.pick(x, y, 16),
        G = app.gal;
      if (id[0] === 'b') {
        const s = SSTARS[+id.slice(1)],
          f = sNow(s, yearOf(state.time));
        t = `${s.n}, ${Math.round(f.r * RS_AU).toLocaleString('en-GB')} AU from the hole, ${Math.round(f.v).toLocaleString('en-GB')} km/s`;
      } else {
        const i = c.pickPlace(x, y, 14);
        hit = !!id;
        if (i >= SPOT) t = `${app.won.list[i - SPOT].n}, ${lyLong(app.won.list[i - SPOT].ly)}`;
        else if (i >= HOLE) t = 'Sagittarius A*, the black hole';
        else if (i >= GAL) t = `${G.name(i - GAL)}, ${lyLong(G.ly(i - GAL))}`;
        else if (id === 's0') t = 'Our Sun';
      }
    }
  } else if (state.view === 'stars') {
    if (x > 0) {
      const id = c.pick(x, y, 14),
        i = /^s\d+$/.test(id) ? +id.slice(1) : id && id[0] !== 'w' ? -1 : c.pickPlace(x, y, 12);
      hit = !!id;
      if (i >= SPOT) t = `${app.won.list[i - SPOT].n}, ${lyLong(app.won.list[i - SPOT].ly)}`;
      else if (i >= 0) {
        const s = app.stars.sysOf.get(i);
        t = i
          ? `${app.stars.name(i)}, ${app.stars.ly(i).toFixed(app.stars.ly(i) < 100 ? 1 : 0)} light-years${s ? `, ${s.p.length} planet${s.p.length > 1 ? 's' : ''}` : ''}`
          : 'Our Sun';
      }
    }
  } else if (state.view === 'deep') hit = x > 0 && !!c.pick(x, y, 16);
  else if (x > 0) {
    const i = satAt(x, y, 11);
    if (i >= 0) t = app.sats[i].name;
    else {
      const b = c.pick(x, y, 14);
      if (b && b !== 'earth') hit = true;
      else if (state.scope !== 'place' && state.selected < 0 && g.mode === 'orbit' && c.distR < 9) {
        const p = g.ground2(x, y),
          k = p && over(p.lat, p.lon);
        if (k && !(state.scope === 'country' && k === app.region?.name)) {
          t = k;
          key = k;
        }
      }
    }
  }
  g.setHover(key, key ? app.countries.find((k) => k.name === key)!.rings : null);
  $('gl').classList.toggle('target', !!t || hit);
  tip.classList.toggle('on', !!t);
  if (t) {
    tip.textContent = t;
    tip.style.transform = `translate(${Math.min(x + 14, innerWidth - 190)}px,${y + 16}px)`;
  }
}
function tap(x: number, y: number, touch: boolean): void {
  if (inPov()) return pick(x, y, touch ? 24 : 14);
  // fingers cannot hover at the edge, so with the controls away a tap only brings them back
  if (touch && document.body.dataset.hud === 'off') return hud(true);
  tip.classList.remove('on');
  const c = app.cosmos,
    g = app.globe,
    r = touch ? 24 : 12;
  if (state.view === 'galaxies') {
    const id = c.pick(x, y, touch ? 24 : 14);
    if (id[0] === 'b') return void openOrbiter(+id.slice(1));
    if (id === 'mw') return void toMilkyWay();
    if (id === 's0') return void toStars();
    const i = c.pickPlace(x, y, touch ? 24 : 13);
    if (i >= SPOT) return void openSight(i - SPOT);
    if (i >= HOLE) return void toHole();
    if (i >= GAL) return void openGalaxy(i - GAL);
    return;
  }
  if (state.view === 'stars') {
    const id = c.pick(x, y, touch ? 22 : 13);
    if (id[0] === 'x') return void openStar(c.sysI, +id.slice(1));
    const i = /^s\d+$/.test(id) ? +id.slice(1) : c.pickPlace(x, y, touch ? 24 : 13);
    if (i >= SPOT) return void openSight(i - SPOT);
    if (i >= 0) void openStar(i);
    return;
  }
  if (state.view === 'deep') {
    const id = c.pick(x, y, touch ? 28 : 16);
    if (id) void toDeep(id);
    return;
  }
  const i = satAt(x, y, r);
  if (i >= 0) return select(i);
  const b = c.pick(x, y, r);
  if (b && b !== 'earth') return void toDeep(b);
  if (g.mode === 'sky') return;
  if (state.selected >= 0) {
    if (g.mode === 'orbit') select(-1);
    return;
  }
  const q = g.ground2(x, y);
  if (!q) return;
  if (c.distR > 9) return c.toEarth(homeDist());
  tapGround(q.lat, q.lon);
}

/** No 3D graphics, no globe: say so plainly, and say what to do. */
const able = (() => {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
})();
if (!able) {
  const why =
    '<p class="note">This browser has 3D graphics (WebGL 2) turned off or doesn’t support it. Turn on hardware acceleration in the browser’s settings, or open this page in a current version of Chrome, Safari, Firefox or Edge.</p>';
  // a page of its own still has its text and numbers to read
  if (HERE) $('view').firstElementChild!.insertAdjacentHTML('afterend', why);
  else {
    $('view').innerHTML = '<h1>The globe can’t be drawn here</h1>' + why;
    showWords($('view'), HERE);
  }
  for (const id of ['time', 'scale', 'nav']) $(id).hidden = true;
  throw new Error('WebGL 2 is not available');
}
initTime();
initScale();
initSheet();
nav();
tools();
initFold();
on('view', () => {
  ways();
  paint();
  tip.classList.remove('on');
});
/** On a phone the sheet comes up for whatever was just chosen. The same events tell of new data, which must not open it again. */
let chosen = '';
on(['scope', 'selection', 'view'], () => {
  if (inPov()) return; // what was open before comes back afterwards
  const what =
      onShow() ?? (state.scope === 'place' && state.view === 'earth' ? { spot: state.place, page: state.tonight } : null),
    k = what ? JSON.stringify(what) : '';
  if (k === chosen) return;
  chosen = k;
  if (k && phone() && !touring()) sheetTo('half');
});
initPanel();
initHappenings();
if (EMBED) initFramed();
$('brand').onclick = () => {
  if (app.globe.mode === 'sky') lookUp(false);
  if (state.selected >= 0) select(-1);
  goLive();
  if (state.view !== 'earth') void toEarth();
  setWhole(state.view === 'earth');
};
const boot = start();
noteFirst();
if (EMBED) {
  applyChanged(location.hash.slice(1));
  standAsAsked(location.hash.slice(1));
} else recall();
app.cosmos.onTap = tap;
app.cosmos.onHand = handsOn;
app.cosmos.onHover = hover;
layoutSheet();
resize();
addEventListener('resize', () => {
  resize();
  layoutSheet();
});
$('gl').addEventListener('pointerleave', () => {
  tip.classList.remove('on');
  app.globe.setHover('', null);
});
draw();
requestAnimationFrame(function f(t) {
  labels(t);
  requestAnimationFrame(f);
});
requestAnimationFrame(loop);
void boot;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) emit('time');
});
if (import.meta.env.DEV || location.search.includes('debug')) {
  (window as any).app = {
    app,
    state,
    hold,
    toDeep,
    toEarth,
    toStars,
    openStar,
    openFigure,
    toGalaxies,
    toMilkyWay,
    toHole,
    openGalaxy,
    openOrbiter,
    openSight,
    toSights,
    toEverything,
    select,
    setPlace,
    setCountry,
    setWhole,
    setFollow,
    setSatellites,
    wholeSystem,
    lookUp,
    aboveMe,
    toPair,
    startTour,
    goLive,
    frame,
    watch,
    watchTrip,
  };
  hold.every = +(location.search.match(/every=(\d+)/)?.[1] ?? 0);
}
