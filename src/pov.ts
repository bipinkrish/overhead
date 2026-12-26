/**
 * POV: hold the phone up and look through it. Its sensors turn the sky, its camera shows what is really there, the thing in the middle is
 * named, and whatever was chosen is pointed to. Without sensors the sky is turned by hand.
 */
import { Quaternion, Vector3 } from 'three';
import { app, goLive, locate, lookUp, over, setPlace, toast } from './app.ts';
import { compass } from './astro.ts';
import { attitude, fill, North, through } from './attitude.ts';
import { $, esc, icon, num } from './dom.ts';
import { goalOf, onShow, openThing, type Goal, type Thing } from './goal.ts';
import { guide, inMiddle, letGo, point } from './guide.ts';
import { declination } from './magnet.ts';
import { openSearch } from './overlays.ts';
import { savePicture } from './picture.ts';
import { layoutSheet } from './sheet.ts';
import { state, type Place } from './state.ts';
import { closeOptions, options } from './switches.ts';

/** What the sensors last said. iPhones and iPads add the compass as a heading of its own. */
type Turned = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
/** Android's steady kind counts from north; elsewhere it doesn't exist. */
const EVENT = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';

/** Everything that is running while it is on, so that all of it can be stopped. */
interface Running {
  video: HTMLVideoElement | null;
  awake: WakeLockSentinel | null;
  tick: number;
  /** The view has reached the ground, so if it leaves again something else has moved it. */
  down: boolean;
  /** No sensors, so it is turned by hand. */
  hand: boolean;
  /** What was open before, to go back to. */
  from: Thing | null;
  stop: AbortController;
}
let live: Running | null = null;
const north = new North();
let heard = 0,
  blur = 0; // how far off the compass thinks it may be

function turned(e: Event): void {
  const t = e as Turned,
    held = app.globe.held;
  if (t.beta === null || t.gamma === null || !held) return;
  const now = performance.now(),
    alpha = t.alpha ?? 0,
    head = t.webkitCompassHeading,
    known = (t.webkitCompassAccuracy ?? 0) >= 0,
    angle = screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
  if (head !== undefined && known) north.see(alpha, t.beta, head, Math.min(0.2, (now - heard) / 1000));
  blur = head === undefined ? 0 : known ? t.webkitCompassAccuracy! : 99;
  const place = state.place,
    off = place && (t.absolute || head !== undefined) ? declination(place.lat, place.lon, Date.now()) : 0;
  attitude(alpha + (head === undefined ? 0 : (north.turn ?? 0)) - off, t.beta, t.gamma, angle, held.to);
  if (!heard) held.now.copy(held.to);
  heard = now;
}
/** iPhones ask first, and only straight after a tap. */
async function mayMove(): Promise<boolean> {
  const ask = (window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined)
    ?.requestPermission;
  if (!ask) return 'DeviceOrientationEvent' in window;
  try {
    return (await ask.call(DeviceOrientationEvent)) === 'granted';
  } catch {
    return false;
  }
}
/** Computers have the event but nothing to say with it. Phones say nothing while they ask for the location, so the wait starts at the answer. */
async function moves(answer: Promise<unknown>): Promise<boolean> {
  let asking = true;
  void answer.then(() => (asking = false));
  for (let i = 0; i < 15 && !heard; i += +!asking) await new Promise((r) => setTimeout(r, 100));
  return !!heard;
}
async function here(): Promise<Place | null> {
  try {
    return { ...(await locate()), name: 'you' };
  } catch {
    return null;
  }
}

// ---------- the camera ----------
async function film(v: boolean): Promise<void> {
  if (!live) return;
  const was = live.video,
    b = $('p-film');
  if (was) {
    app.cosmos.screen(null);
    for (const t of (was.srcObject as MediaStream).getTracks()) t.stop();
    was.remove();
    live.video = null;
  }
  if (v)
    try {
      const mine = live,
        s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
      if (live !== mine) return s.getTracks().forEach((t) => t.stop());
      const e = document.createElement('video');
      e.muted = e.playsInline = true;
      e.srcObject = s;
      e.className = 'film'; // iPhones only play what is on the page
      document.body.append(e);
      live.video = e;
      await e.play();
      app.cosmos.screen(e);
    } catch {
      if (live) toast('The camera is off, so you see the sky on its own.');
    }
  if (!live) return;
  b.setAttribute('aria-pressed', String(!!live.video));
  b.innerHTML = icon(live.video ? 'film' : 'filmoff');
  fit();
}
/** The sky at its true size: as large as what the camera sees, or as it would see it. */
function fit(): void {
  const g = app.globe,
    v = live?.video,
    size = { w: innerWidth, h: innerHeight },
    tall = size.h > size.w;
  g.widest = fill(v?.videoWidth ? { w: v.videoWidth, h: v.videoHeight } : tall ? { w: 9, h: 16 } : { w: 16, h: 9 }, size);
  g.look.fov = g.widest;
}

// ---------- what is in the middle ----------
interface Seen {
  name: string;
  about: string;
  go?: () => void;
}
function seenAs(t: Goal | null): Seen | null {
  const d = t?.at();
  return t && d ? { name: t.name, about: t.about(d), go: () => openThing(t.thing) } : null;
}
function middle(): Seen | null {
  const c = app.cosmos,
    g = app.globe,
    cx = innerWidth / 2,
    cy = innerHeight / 2,
    { az, el } = g.look,
    place = state.place!;
  const met = inMiddle();
  if (met) return seenAs(met);
  const p = new Vector3(),
    spin = c.sky?.group.rotation,
    /** The nearest of them to the middle, if it is within `near` pixels. */
    nearest = <T>(list: Iterable<T>, at: (t: T) => { x: number; y: number } | null, near: number): T | undefined => {
      let best: T | undefined;
      for (const t of list) {
        const s = at(t),
          d = s ? Math.hypot(s.x - cx, s.y - cy) : Infinity;
        if (d > near) continue;
        near = d;
        best = t;
      }
      return best;
    },
    body = nearest(c.labels(), (l) => c.project(l.pos), 52);
  if (body) return seenAs(goalOf({ view: 'deep', body: body.id }));
  const star = nearest(c.sky?.stars ?? [], (s) => c.toward(p.copy(s.dir).applyEuler(spin!)), 30);
  if (star) return { name: star.name, about: 'Star' };
  const wonder = nearest(app.won.inSky(), (w) => c.toward(w.dir), 30);
  if (wonder) return seenAs(goalOf({ view: 'galaxies', body: `w${wonder.i}` }));
  const i = g.showSats ? g.pick(cx, cy, 26, state.time) : -1;
  if (i >= 0) return seenAs(goalOf({ sat: i }));
  if (el < -4) {
    const o = through(place.lat, place.lon, az, el),
      land = over(o.lat, o.lon);
    return { name: land ?? 'Open sea', about: `Through the Earth, ${num(o.km)} km away` };
  }
  if (!c.constellations) return null;
  let best: Seen | null = null,
    near = 0.93; // within about 20°
  const ahead = new Vector3(0, 0, -1).applyQuaternion(c.camera.quaternion);
  for (const l of c.sky?.labels ?? []) {
    const d = p.copy(l.dir).applyEuler(spin!).dot(ahead);
    if (d <= near) continue;
    near = d;
    best = { name: l.name, about: 'Constellation' };
  }
  return best;
}
let seen: Seen | null = null,
  told = false;
/** An iPhone whose compass hasn't been any use yet. */
const lost = () => blur > 0 && north.turn === null;
function say(): void {
  if (!live) return;
  if (app.globe.mode !== 'sky') return live.down ? stop(false) : undefined;
  live.down = true;
  if (!told && !live.hand && !lost()) {
    told = true;
    setTimeout(() => live && toast('If the sky is a little off, drag sideways to line it up.'), 2500);
  }
  if (!state.place) return;
  const { az, el } = app.globe.look,
    e = $('p-what'),
    way = compass(az),
    seeking = lost();
  seen = seeking ? { name: 'Finding north', about: 'Tilt your phone down for a moment, as if to read it' } : middle();
  const html = seen ? `<b>${esc(seen.name)}</b><small>${esc(seen.about)}</small>` : '<b></b><small></small>';
  if (e.innerHTML !== html) e.innerHTML = html;
  e.toggleAttribute('data-go', !!seen?.go);
  $('p-way').textContent = seeking
    ? ''
    : Math.abs(el) > 80
      ? el > 0
        ? 'Straight up'
        : 'Straight down'
      : `${way[0].toUpperCase()}${way.slice(1)}, ${Math.round(Math.abs(el))}° ${el < 0 ? 'below the horizon' : 'up'}`;
}

// ---------- on and off ----------
/** Point to it, or by hand turn to it. */
const show = (t: Thing | null) => guide(t, live?.hand);
/** A click on a planet or a satellite, where the sky is turned by hand. */
export function pick(x: number, y: number, r: number): void {
  if (!live?.hand) return;
  const id = app.cosmos.pick(x, y, r),
    i = id ? -1 : app.globe.pick(x, y, r, state.time);
  if (id && id !== 'earth') show({ view: 'deep', body: id });
  else if (i >= 0) show({ sat: i });
}
const key = (id: string, ic: string, t: string) =>
  `<button type="button" id="${id}" aria-label="${t}" title="${t}">${icon(ic)}</button>`;
function open(): void {
  const s = document.createElement('section');
  s.id = 'pov';
  s.setAttribute('aria-label', 'Point of view');
  s.innerHTML = `<nav>${key('p-search', 'search', 'Search')}${key('p-opts', 'sliders', 'Options')}${key('p-film', 'filmoff', 'Camera')}${key('p-image', 'camera', 'Save image')}${key('p-shut', 'x', 'Close')}</nav>
    <div id="p-goal" hidden><p><b></b><small></small></p>${key('p-lose', 'x', 'Stop pointing to it')}</div>
    <i class="ring" aria-hidden="true"></i>
    <i id="p-mark" aria-hidden="true" hidden></i>
    <svg id="p-arrow" viewBox="-60 -60 120 120" aria-hidden="true" data-off><path d="m-11-36 11-12 11 12"/></svg>
    <div class="seen"><button type="button" id="p-what"><b>Finding where you are</b><small>It stays on this device</small></button><p id="p-way"></p></div>`;
  document.body.append(s);
  document.body.dataset.pov = '';
  $('p-search').onclick = () => {
    closeOptions();
    openSearch('all', show);
  };
  $('p-opts').onclick = () => options('p-opts', true);
  $('p-lose').onclick = () => guide(null);
  $('p-film').onclick = () => void film(!live?.video);
  $('p-image').onclick = () => void savePicture();
  $('p-shut').onclick = () => stop();
  $('p-what').onclick = () => {
    const go = seen?.go;
    if (!go) return;
    stop(false);
    go();
  };
}
async function awake(): Promise<void> {
  try {
    if (live) live.awake = await navigator.wakeLock.request('screen');
  } catch {
    /* the screen may go dark, no more */
  }
}
/** Close it. `home` returns to what was open before; without it something else is about to move the view. */
export function stop(home = true): void {
  if (!live) return;
  guide(null);
  closeOptions();
  const was = live,
    g = app.globe;
  was.stop.abort();
  clearInterval(was.tick);
  void film(false);
  void was.awake?.release();
  live = null;
  g.held = null;
  g.clear = false;
  g.widest = 100;
  delete document.body.dataset.pov;
  $('pov')?.remove();
  if (g.mode === 'sky') lookUp(false);
  else if (home) app.cosmos.screen(null);
  if (home && was.from) openThing(was.from);
  layoutSheet();
}
export async function pov(): Promise<void> {
  if (live) return stop();
  const may = mayMove(), // before anything else, or an iPhone won't ask
    run: Running = (live = {
      video: null,
      awake: null,
      tick: 0,
      down: false,
      hand: false,
      from: onShow(),
      stop: new AbortController(),
    }),
    { signal } = run.stop;
  heard = blur = 0;
  north.turn = null;
  app.globe.held = { to: new Quaternion(), now: new Quaternion(), trim: 0 };
  app.globe.clear = true;
  open();
  const allowed = await may;
  if (live !== run) return;
  if (allowed) addEventListener(EVENT, turned, { signal });
  const where = here(),
    able = await moves(where);
  if (able && live === run) void film(true);
  const place = await where;
  if (live !== run) return;
  const at = place ?? state.place;
  if (!at) {
    stop(false);
    toast('Your location isn’t available here, so choose your city.');
    return openSearch('city', (t) => {
      if ('spot' in t) state.place = t.spot;
      void pov();
    });
  }
  goLive();
  setPlace(at);
  void app.won.load().catch(() => {}); // the names of nebulae and clusters
  lookUp(true);
  if (able) {
    fit();
    void awake();
    addEventListener('resize', fit, { signal });
    if (!place) toast(`Your location is off, so this is the sky above ${at.name === 'you' ? 'your last place' : at.name}.`);
  } else {
    run.hand = true;
    app.globe.held = null;
    $('p-film').hidden = true;
    $('gl').addEventListener('pointerdown', letGo, { signal });
    toast(
      allowed && !matchMedia('(pointer: coarse)').matches
        ? 'Drag to look around. On a phone, the sky follows where you point it.'
        : 'Motion sensors are off, so drag to look around.',
    );
  }
  // the country you stand in lies in every direction
  const { from } = run;
  show(from && 'land' in from && goalOf(from)?.name === over(at.lat, at.lon) ? null : from);
  run.tick = window.setInterval(say, 150);
  requestAnimationFrame(function f() {
    if (live !== run) return;
    point(lost());
    requestAnimationFrame(f);
  });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) return;
      void awake();
      // a phone takes the camera back while another app is in front
      const v = live?.video;
      if ((v?.srcObject as MediaStream | undefined)?.getTracks().some((t) => t.readyState === 'ended')) void film(true);
      else void v?.play().catch(() => {});
    },
    { signal },
  );
}
