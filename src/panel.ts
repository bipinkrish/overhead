/** The side panel on a desk, the bottom sheet on a phone. One view at a time. */
import { Body } from 'astronomy-engine';
import { addToCalendar, EARLY } from './calendar.ts';
import { $, apple, fill, clock, coord, esc, glyph, icon, km, light, num, span } from './dom.ts';
import { flybyEntry } from './flybys.ts';
import {
  aboveMe,
  app,
  current,
  emit,
  footprint,
  goLive,
  groups,
  live,
  locate,
  lookUp,
  openFigure,
  openGalaxy,
  openOrbiter,
  openStar,
  openSight,
  toSights,
  toEverything,
  starOf,
  toGalaxies,
  toHole,
  toMilkyWay,
  toPair,
  toStation,
  toStars,
  nearestCity,
  nextPass,
  on,
  over,
  applyFilters,
  arriving,
  fetchOrbits,
  select,
  setSatellites,
  setFollow,
  setPlace,
  setRange,
  setTime,
  setCountry,
  setWhole,
  scopeName,
  toDeep,
  toEarth,
  toast,
  viewNow,
  upFrom,
  wholeSystem,
  type Row,
  watch,
  watching,
  watchTrip,
  away,
  toLander,
  toTouchdown,
  toPath,
  watchDrive,
  onPath,
} from './app.ts';
import { choices, keep } from './options.ts';
import { SITE, showWords } from './pages.ts';
import { isPast, lastDay } from './space.ts';
import { kindOfPlanet, mild } from './exo.ts';
import { tempOf } from './stars.ts';
import { KINDS } from './galaxies.ts';
import { EDGE, KIND, OLDEST, type Site, type SiteKind } from './wonders.ts';
import { RS_AU, RS_KM, SSTARS, sNow, yearOf } from './hole.ts';
import type { Pass, Planet, System } from './data.ts';
import { AU, J2000, days, moonAu } from './ephem.ts';
import { LANDERS } from './landers.ts';
import { ROUTES, dates, whereAt } from './routes.ts';
import { CRAFT_AT, HOSTS, MISSIONS, missionOf, type Mission, type MissionKind } from './missions.ts';
import { across, loose, moonWise, motion, near, title, width } from './paths.ts';
import { compass, sunElevation } from './astro.ts';
import { ALSO, CONSTELLATIONS, NASA_MODELS, OBJECT_TYPE, ORBITS, ORBIT_NAME, OWNERS, PURPOSES, STATUS } from './catalog.ts';
import { KIND_NAME, kindOf } from './models.ts';
import { activeCount, altOf, noFilters, passesBut, state, YEAR, type Facet } from './state.ts';
import { aboutClick, aboutOpen, aboutPage, openAbout } from './about.ts';
import { openSearch } from './overlays.ts';
import { BODIES, MAP_NOTE } from './bodies.ts';
import { CRAFT_MODEL } from './deep-meta.ts';
import { layoutSheet, sheetTo } from './sheet.ts';
import { DAYS, WATCH, ahead, cityCalendars, passEntries, sightings, type Sighting } from './sightings.ts';
import { cloudWords, clouds, coverAt, type Clouds } from './clouds.ts';
import { choose, comparePage, gap, pairNow, setPair } from './compare.ts';
import { happening } from './happenings.ts';
import {
  PAGES,
  S,
  ofAsteroid,
  ofCraft,
  ofGalaxy,
  ofMission,
  ofMissions,
  ofVoyage,
  ofOrbit,
  ofSatellite,
  ofSite,
  ofStar,
  ofWorld,
  sourceLine,
  type Source,
} from './sources.ts';
import { startTour } from './tours.ts';
import { BRIGHT, brightness, tonight, where, type Tonight } from './tonight.ts';
import { TRAIN_DAYS, trains, watched, type Train } from './trains.ts';

let page: 'main' | 'filters' = 'main',
  shown = 40,
  showNext = 6,
  ownerQ = '',
  ownersOpen = false,
  passText = '';
const view = () => $('view');
export const swap = (html: string, key: string) => {
  const v = view(),
    same = v.dataset.k === key,
    sc = same ? (v.querySelector('.scroll')?.scrollTop ?? 0) : 0,
    f = same && v.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.f : undefined,
    kept = fill(v, html);
  if (!same) {
    v.dataset.k = key;
    v.classList.remove('in');
    void v.offsetWidth;
    v.classList.add('in');
  }
  if (!aboutOpen()) {
    const foot = v.querySelector('.scroll .foot'),
      at = foot ?? v.querySelector('.scroll') ?? v;
    if (!v.querySelector('.from')) at.insertAdjacentHTML(foot ? 'beforebegin' : 'beforeend', fromLine(key));
    showWords(v, viewNow());
  }
  const s = v.querySelector('.scroll');
  if (s) s.scrollTop = sc;
  if (f && !kept) (v.querySelector(`[data-f="${CSS.escape(f)}"]`) as HTMLElement | null)?.focus();
  layoutSheet();
};
const P = (s: { purpose: number }) => PURPOSES[s.purpose];
const fromLine = (key: string) => {
  const line = sourceLine(sourcesOf(key));
  return line && `<p class="quiet from">${line}</p>`;
};
/** Where the things on a page come from. `key` is the page's own, as given to `swap`. */
function sourcesOf(key: string): Source[] {
  const n = +/\d*$/.exec(key)![0];
  if (key.startsWith('pair')) return pairNow().flatMap((t) => ('view' in t ? sourcesOfThing(t.body) : []));
  if (key.startsWith('sat')) return ofSatellite(app.sats[n], !!NASA_MODELS[app.sats[n].id]);
  if (key.startsWith('orb')) return ofOrbit(SSTARS[n].n);
  if (key === 'error' || key.endsWith('load') || key === 'loading') return [];
  const own = PAGES[key] ?? sourcesOfThing(state.body);
  return choices().clouds && ['mainplace', 'trains', 'planets', 'meteors', 'dark'].includes(key) ? [...own, S.meteo] : own;
}
/** The sources of one world, craft, mission, star, galaxy or nebula, by its id. */
function sourcesOfThing(id: string): Source[] {
  if (id === 'hole' || id === 'mw') return PAGES[id];
  const m = missionOf(id),
    near = app.visits.passOf(id),
    b = BODIES.find((x) => x.id === id),
    c = app.space.craft.find((x) => x.id === id),
    star = starOf(id),
    n = +id.slice(1);
  if (m) return ofMission(m, LANDERS.get(id)?.craft);
  if (near) return ofAsteroid(near.id);
  if (id.startsWith('sites:')) return ofMissions(id.slice(6));
  const flew = app.visits.voyageOf(id);
  if (flew) return ofVoyage(flew);
  if (b) return ofWorld(b);
  if (c) return ofCraft(c, !!CRAFT_MODEL[id]);
  if (star) return ofStar(app.stars.sysOf.get(star.i)?.n);
  if (id[0] === 'c' && app.stars.figures[n]) return [S.figures, S.hyg];
  if (id[0] === 'g' && app.gal.list[n]) return ofGalaxy(app.gal.list[n], !!app.gal.photos[app.gal.list[n].n]);
  if (id[0] === 'w' && app.won.list[n]) return ofSite(app.won.list[n]);
  return [];
}

// ---------- when ----------
function when(): string {
  if (state.live) return 'right now';
  const d = state.time - Date.now();
  return Math.abs(d) < 45000 ? 'right now' : d > 0 ? `in ${span(d)}` : `${span(-d)} ago`;
}

// ---------- rows ----------
const left = (r: Row, t: number) =>
  app.partial && r.t1 >= app.passTo ? '…' : r.t1 === Infinity ? '30:00+' : clock((r.t1 - t) / 1000);
function prog(r: Row, t: number): number | null {
  return Number.isFinite(r.t0) && Number.isFinite(r.t1) ? (t - r.t0) / (r.t1 - r.t0) : null;
}
function track(p: number | null, arc: boolean): string {
  if (p === null) return `<span class="tr${arc ? ' arc' : ''}"></span>`;
  const x = Math.max(0, Math.min(1, p ?? 0.5));
  if (!arc) return `<span class="tr"><i style="width:${x * 100}%"></i><b style="left:${x * 100}%"></b></span>`;
  const y = 10 - 9 * Math.sqrt(Math.max(0, 1 - (2 * x - 1) ** 2));
  return `<span class="tr arc"><b style="left:${x * 100}%;top:${y - 2}px"></b></span>`;
}
function row(r: Row, t: number): string {
  const c = P(r.s),
    place = state.scope === 'place',
    sub = place
      ? `<small>${Math.round(r.el ?? 0)}° up, ${compass(r.az ?? 0)}</small>`
      : r.next === 'in'
        ? '<small>about to enter</small>'
        : '';
  return `<button class="row${sub ? ' two' : ''}" type="button" data-sat="${r.s.i}" data-f="s${r.s.i}">${glyph(r.s.purpose, c.color)}<span class="nm">${esc(r.s.name)}${sub}</span><span style="color:${c.color}">${track(prog(r, t), place)}</span><span class="cd">${left(r, t)}</span></button>`;
}
const rowNext = (r: Row, t: number) =>
  `<button class="row" type="button" data-sat="${r.s.i}" data-f="n${r.s.i}">${glyph(r.s.purpose, P(r.s).color)}<span class="nm">${esc(r.s.name)}</span><span style="color:${P(r.s).color};opacity:.55">${track(0, state.scope === 'place')}</span><span class="cd">${clock((r.t0 - t) / 1000)}</span></button>`;

// ---------- main ----------
const age = () => {
  const a = Date.now() - app.fetchedAt;
  return a < 90000 ? 'just now' : `${span(a)} ago`;
};
function foot(): string {
  const old = Date.now() - app.fetchedAt > 3 * 86400000;
  return `<div class="foot"><span${old || app.problem ? ' class="warn"' : ''}>${app.problem === 'offline' ? 'Offline. ' : ''}Orbits from ${age()}</span><button type="button" data-do="about">About the data</button></div>`;
}
const chips = () => {
  const f = state.filters,
    c: string[] = [],
    add = (k: string, t: string) =>
      c.push(`<button type="button" data-chip="${esc(k)}" aria-label="Remove filter: ${esc(t)}">${esc(t)}${icon('x')}</button>`);
  if (f.hideStarlink) add('x', 'No Starlink');
  for (const p of f.purpose) add('p' + p, PURPOSES[p].name);
  for (const o of f.orbit) add('o' + o, o);
  for (const k of f.constel) add('k' + k, k);
  for (const w of f.owner) add('w' + w, w ? (OWNERS[w] ?? w) : 'Owner not listed');
  for (const s of f.status) add('s' + s, STATUS[s] ?? 'Status not listed');
  if (f.alt[0] !== 0 || f.alt[1] !== 1000) add('a', altText());
  if (f.year[0] !== YEAR[0] || f.year[1] !== YEAR[1])
    add('y', f.year[0] === f.year[1] ? `Launched ${f.year[0]}` : `${f.year[0]} to ${f.year[1]}`);
  return c.length
    ? `<div class="chips">${c.join('')}${c.length > 1 ? '<button type="button" class="clear" data-do="clear">Clear all</button>' : ''}</div>`
    : '';
};
const altText = () => {
  const [a, b] = state.filters.alt.map(altOf);
  return b === Infinity ? (a ? `Above ${num(a)} km` : 'Any height') : a ? `${num(a)} to ${num(b)} km` : `Below ${num(b)} km`;
};
const tabs = () =>
  `<div class="tabs"><button type="button" data-do="whole" data-f="t0" aria-pressed="${state.scope === 'earth'}">Whole Earth</button><button type="button" data-do="country" data-f="t1" aria-pressed="${state.scope === 'country'}">A country</button><button type="button" data-do="place" data-f="t2" aria-pressed="${state.scope === 'place'}">My location</button></div>`;
const tools = () =>
  `<div class="tools"><button class="sw" type="button" role="switch" data-do="star" data-f="star" aria-checked="${state.filters.hideStarlink}"><i></i>Hide Starlink</button><button class="link" type="button" data-do="filters" data-f="filt">${icon('filter')}Filters${activeCount(state.filters) ? ` (${activeCount(state.filters)})` : ''}</button></div>`;
const head = () =>
  state.scope === 'earth'
    ? `${tabs()}<h1>Around the Earth <span id="when">${when()}</span></h1>`
    : `${tabs()}<h1>Above <button class="pick" type="button" data-do="pick" data-f="pick" aria-label="${esc(scopeName())}. Change">${esc(scopeName())}${icon('down')}</button> <span id="when">${when()}</span></h1>`;

/** Nothing chosen yet: the complete Earth, everything in orbit, and the three ways in. */
function whole(): void {
  const f = state.filters,
    S = app.sats,
    cp = count('purpose', (i) => S[i].purpose);
  let tot = 0,
    star = 0,
    high = 0;
  for (let i = 0; i < S.length; i++)
    if (app.mask[i] === 255 && !app.dead[i]) {
      tot++;
      if (S[i].constel === 'Starlink') star++;
      if (S[i].orbit === 'GEO') high++;
    }
  swap(
    `${tabs()}<h1>Around the Earth <span id="when">${when()}</span></h1>
  <div class="three"><div><b>${num(tot)}</b>satellites</div><div><b>${num(star)}</b>are Starlink</div><div><b>${num(high)}</b>geostationary</div></div>
  <p class="note" style="margin:12px 0 4px">Tap a country to see what is above it. Zoom in or search to pick one satellite.</p><div class="acts" style="margin:10px 0 2px"><button class="btn main" type="button" data-page="guide" data-f="guide">${icon('tonight')}What to see</button><button class="btn" type="button" data-do="pick" data-f="pick">${icon('search')}Choose a country</button></div>
  ${tools()}${chips()}<div class="scroll"><h2>What they are for</h2>${PURPOSES.map((p, i) => opt('p', String(i), `${glyph(i, p.color)}${esc(p.name)}`, cp.get(i) ?? 0, f.purpose.has(i))).join('')}<p class="quiet" style="margin:14px 0 24px">Satellites are drawn far larger than life. Their paths are to scale with the Earth and the Moon. Keep zooming out for the Solar System.</p>${innerWidth < 761 ? foot() : ''}</div>${innerWidth < 761 ? '' : foot()}`,
    'whole',
  );
}
function main(): void {
  if (happening()) return;
  if (state.scope === 'place' && state.tonight === 'planets') return planetPage();
  if (app.phase !== 'ready') {
    if (app.phase === 'error')
      return swap(
        `${head()}<p class="note"><b style="font-weight:500;color:var(--ink)">${esc(app.error!.title)}.</b> ${esc(app.error!.text)}</p><div class="acts"><button class="btn main" type="button" data-do="retry">Try again</button></div>`,
        'error',
      );
    return swap(
      `${head()}<div class="load"><i style="width:${Math.min(96, (app.bytes / 2.6e6) * 100)}%"></i></div><p class="quiet" id="loadt">${loadText()}</p>${[62, 44, 70, 52, 38].map((l) => `<div class="sk" style="--l:${l}%"></div>`).join('')}`,
      'loading',
    );
  }
  if (state.scope === 'place' && state.tonight === 'trains' && !state.place) return trainPage();
  if (state.scope === 'place' && !state.place)
    return swap(
      `${tabs()}<h1>What’s above you?</h1><p class="note">${app.geoAllowed ? 'Share your location to see every satellite in range of you, and which ones you could spot tonight. It stays on this device.' : 'Search for your city, or tap your spot on the globe, to see every satellite in range of you and which ones you could spot tonight.'}</p><div class="acts">${app.geoAllowed ? `<button class="btn main" type="button" data-do="geo">${icon('pin')}Use my location</button>` : ''}<button class="btn${app.geoAllowed ? '' : ' main'}" type="button" data-do="city">${icon('search')}Search a city</button></div><p class="quiet" id="geoerr"></p>`,
      'noplace',
    );
  if (state.scope === 'earth') return whole();
  if (state.tonight === 'trains') return trainPage();
  const place = state.scope === 'place',
    g = current;
  swap(
    `${head()}${place ? `<p class="sub">${coord(state.place!.lat, state.place!.lon)}</p>` : ''}
  <div class="counts"><button type="button" data-tab="0" data-f="c0" aria-pressed="${state.tab === 0}"><b id="ca">${num(g.a.length)}</b>${place ? 'in range' : 'directly above'}</button><button type="button" data-tab="1" data-f="c1" aria-pressed="${state.tab === 1}"><b id="cb">${num(g.b.length)}</b>${place ? 'you could spot' : 'nearby'}</button></div>
  ${!place && state.tab === 1 ? `<div class="reach"><label for="rng"><span>Distance from the border</span><output id="rngo">${num(state.range)} km</output></label><input id="rng" data-f="rng" type="range" min="50" max="2000" step="50" value="${state.range}"></div>` : ''}
  ${place ? `<div class="acts" style="margin:14px 0 2px"><button class="btn main" type="button" data-do="look" data-f="look">${icon('eye')}${app.globe.mode === 'sky' ? 'Back to the globe' : 'Look up at your sky'}</button></div>${state.tab === 0 ? nextToSee() : ''}` : ''}${tools()}${chips()}
  <div class="scroll" id="rows">${rows()}</div>${innerWidth < 761 ? '' : foot()}`,
    'main' + state.scope,
  );
}
/** A row that opens to say more. `attrs` tells what a click on it means. */
export const foldRow = (attrs: string, look: string, name: string, side: string, on: boolean, more: () => string) =>
  `<button class="row see fold ${look}" type="button" ${attrs} aria-expanded="${on}"><span class="nm">${name}</span><span class="cd">${side}</span>${icon('down')}</button>${on ? `<div class="unfold">${more()}</div>` : ''}`;
/** The passes worth going out for, once your place is known. */
export const outings = () => (state.place && app.phase === 'ready' && toSee()) || [];
/** Leads from the long list of everything overhead to the few that are worth a look. */
function nextToSee(): string {
  const s = outings()[0];
  return s
    ? `<button class="link" type="button" data-do="tosee" data-f="tosee">${icon('calendar')}Next to see: ${s.name}, ${hourOf(s.from)}</button>`
    : '';
}
const loadText = () => (app.bytes ? `Loading orbits, ${num(app.bytes / 1e6, 1)} MB so far` : 'Loading orbits');
function rows(): string {
  const t = state.time,
    place = state.scope === 'place',
    L = state.tab === 0 ? current.a : current.b,
    n = L.length;
  let h =
    place && state.tab === 0
      ? `<div class="reach" style="padding-top:4px"><label for="rng"><span>At least this high in the sky</span><output id="rngo">${state.minEl}°</output></label><input id="rng" data-f="rng" type="range" min="0" max="60" step="5" value="${state.minEl}"></div>`
      : '';
  if (!n) {
    if (app.partial && !app.passes.size) h = '<p class="note">Working out who is above.</p>';
    else if (activeCount(state.filters) && !groups().a.length)
      h = `<p class="note">Nothing that matches your filters is ${place ? 'in range' : state.tab ? 'nearby' : `above ${esc(scopeName())}`} at this moment.</p><button class="link" type="button" data-do="clear">Clear filters</button>`;
    else if (place && state.tab === 1) {
      const e = sunElevation(state.place!.lat, state.place!.lon, t);
      h = `<p class="note">${e > -6 ? 'Your sky is too bright. Satellites show best in the two hours after dusk and before dawn.' : 'None of the bright ones is in sunlight above you at this moment. In the middle of the night most satellites pass through Earth’s shadow.'}</p>`;
    } else {
      const nx = current.next[0];
      h = `<p class="note">Nothing is ${state.tab ? 'nearby' : `directly above ${esc(scopeName())}`} at this moment.${nx ? ` ${esc(nx.s.name)} arrives in ${clock((nx.t0 - t) / 1000)}.` : ''}</p>`;
    }
  }
  if (place && state.tab === 1) h = `${worth()}<h2>Right now</h2>${h}`;
  if (place && state.tab === 1 && n)
    h +=
      '<p class="quiet" style="margin:4px 0 6px">From CelesTrak’s list of the brightest objects, in sunlight while your sky is dark.</p>';
  h += L.slice(0, shown)
    .map((r) => row(r, t))
    .join('');
  if (n > shown)
    h += `<button class="more" type="button" data-do="more">Show ${num(Math.min(60, n - shown))} more of ${num(n)}</button>`;
  if (state.tab === 0) {
    h += `<h2>Next to arrive <small>in 30 minutes: ${app.partial ? '…' : num(current.next.length)}</small></h2>`;
    h +=
      current.next
        .slice(0, showNext)
        .map((r) => rowNext(r, t))
        .join('') || `<p class="quiet">${app.partial ? 'Working ahead.' : 'No arrivals in the next 30 minutes.'}</p>`;
    if (current.next.length > showNext) h += '<button class="more" type="button" data-do="morenext">Show more arrivals</button>';
  }
  if (!place && state.tab === 0)
    h += `<p class="quiet" style="margin:14px 0 24px">Above means the point on the ground directly under the satellite is inside the border.${state.country === 'IND' ? ' Geostationary satellites sit over the equator, so none is ever directly above India.' : ''}</p>`;
  else if (place)
    h += `<p class="quiet" style="margin:14px 0 24px">The ring on the globe shows how far away a satellite 550 km up can be and still be in range: ${num(footprint(550, state.minEl))} km.</p>`;
  h += fromLine('main' + state.scope); // here, because these rows are drawn again every second
  if (innerWidth < 761) h += foot();
  return h;
}

// ---------- passes to see ----------
/** For one place at a time, and again each hour. Null when the orbits needed are missing. */
let seeing = { key: '', list: null as Sighting[] | null };
function toSee(): Sighting[] | null {
  const p = state.place!,
    now = Date.now(),
    key = [p.lat, p.lon, app.fetchedAt, Math.floor(now / 36e5)].join();
  if (seeing.key !== key) {
    const a = ahead(app.sats, now - 6e5, DAYS, [...WATCH, ...trainsNow().map(watched)]);
    seeing = { key, list: a.courses.length ? sightings(a, p.lat, p.lon) : null };
  }
  return seeing.list && seeing.list.filter((s) => s.to > now && (state.tonight !== 'trains' || s.what.page));
}
/** The trains that are up now, worked out again each hour. */
let rolling = { key: '', list: [] as Train[] };
function trainsNow(): Train[] {
  const key = [app.fetchedAt, app.sats.length, Math.floor(Date.now() / 36e5)].join();
  if (rolling.key !== key) rolling = { key, list: trains(app.sats, Date.now()) };
  return rolling.list;
}
export const hourOf = (t: number) =>
  new Date(t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
/** A calendar that keeps itself up to date. Each build makes these files. */
function subscribe(file: string, before: string, gap = 0): string {
  const url = `${SITE.replace(/^https?:/, 'webcal:')}passes/${file}.ics`,
    to = (href: string, t: string) => `<a href="${esc(href)}" target="_blank" rel="noopener">${t}</a>`;
  return `<p class="quiet"${gap ? ` style="margin-top:${gap}px"` : ''}>${before} in ${to(url, 'Apple Calendar or Outlook')}, or in ${to(`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(url)}`, 'Google Calendar')}.</p>`;
}
/** That of the nearest big city. */
function cityCalendar(): string {
  const p = state.place!,
    far = (c: { 3: number; 4: number }) => Math.hypot(c[3] - p.lat, (c[4] - p.lon) * Math.cos(p.lat * (Math.PI / 180))) * 111,
    [file, c] = [...cityCalendars(app.cities)].reduce((a, b) => (far(b[1]) < far(a[1]) ? b : a), ['', [, , , 1e9, 0]] as any);
  if (!file || far(c) > 60) return '';
  return subscribe(file, `To have new passes appear by themselves, subscribe to the ${esc(c[0])} calendar`);
}
function worth(): string {
  const l = toSee();
  if (!l) return '';
  return `<h2>Worth going out for <small>next ${DAYS} days</small></h2>${passRows(l) || '<p class="note">The Space Station, Tiangong and Hubble don’t pass high in a dark sky here in that time.</p>'}${cityCalendar()}${cloudAsk()}<div class="acts" style="margin:14px 0 4px"><button class="btn" type="button" data-do="planets">Planets tonight</button><button class="btn" type="button" data-page="guide">More to see</button></div>`;
}

// ---------- cloud ----------
/** The forecast for your place, once someone has asked for it. */
let sky = { key: '', got: null as Clouds | null, lost: false };
/** Percent of the sky under cloud at a moment, or null when there is no forecast for it. */
export function cover(ms: number): number | null {
  const p = state.place;
  if (!p || !choices().clouds) return null;
  const key = [p.lat, p.lon, Math.floor(Date.now() / 36e5)].join();
  if (sky.key !== key) {
    const mine = (sky = { key, got: null, lost: false } as typeof sky);
    clouds(p.lat, p.lon)
      .then((c) => (mine.got = c))
      .catch(() => (mine.lost = true))
      .finally(() => sky === mine && draw());
  }
  return sky.got && coverAt(sky.got, ms);
}
/** Such as "Broken cloud, 60%", or ''. */
export function cloudAt(ms: number): string {
  const c = cover(ms);
  return c === null ? '' : `${cloudWords(c)}, ${c}%`;
}
/** Nothing is sent before this is pressed, and it says what will be. */
export const cloudAsk = () =>
  choices().clouds
    ? `<p class="quiet">${sky.lost ? 'The cloud forecast couldn’t load.' : 'Cloud forecast by Open-Meteo.'} <button class="turnoff" type="button" data-do="clouds" data-f="clouds">Turn it off</button></p>`
    : `<button class="link" type="button" data-do="clouds" data-f="clouds">${icon('cloud')}Add the cloud forecast</button><p class="quiet">It asks Open-Meteo, which gets your location to the nearest 10 km or so.</p>`;
export const farAway = () => Math.abs(state.place!.lon / 15 + new Date().getTimezoneOffset() / 60) > 3;
/** Passes to add to a calendar, one by one or all together. */
function passRows(l: Sighting[]): string {
  return l.length
    ? l
        .map(
          (s, i) =>
            `<button class="row two see" type="button" data-cal="${i}" data-f="see${i}" title="Add to your calendar"><span class="nm">${s.name}<small>${s.high}° high, from the ${s.rise}</small>${cloudAt((s.from + s.to) / 2) && `<small>${cloudAt((s.from + s.to) / 2)}</small>`}${s.gap ? `<small>${s.what.line!.of} lights, ${Math.round(s.gap)} seconds apart</small>` : ''}</span><span class="cd">${hourOf(s.from)}</span>${icon('calendar')}</button>`,
        )
        .join('') +
        `<p class="quiet">Tap one to add it to your calendar${apple() ? `, with a reminder ${EARLY} minutes before` : ''}.${farAway() ? ' Times are in your own time zone.' : ''}</p>${l.length > 1 ? `<button class="link" type="button" data-do="calall" data-f="calall">${icon('calendar')}${apple() ? `Add all ${l.length}` : `Save all ${l.length} as a file`}</button>` : ''}`
    : '';
}

// ---------- planets tonight, and Starlink trains ----------
/** Both open from your place, and ask for it first. */
export const askPlace = (why: string) =>
  `<p class="note">${why}</p><div class="acts">${app.geoAllowed ? `<button class="btn main" type="button" data-do="geo">${icon('pin')}Use my location</button>` : ''}<button class="btn${app.geoAllowed ? '' : ' main'}" type="button" data-do="city">${icon('search')}Search a city</button></div><p class="quiet" id="geoerr"></p>`;
/** Which place a page is about, and a way to change it. */
export const fromPlace = () =>
  `<p class="sub">From <button class="pick" type="button" data-do="pick" data-f="pick" aria-label="${esc(scopeName())}. Change">${state.place!.name === 'you' ? 'your location' : esc(scopeName())}${icon('down')}</button></p>`;
export const tonightHead = (h: string, local = true) =>
  `<button class="back" type="button" data-page="guide" data-f="back">${icon('back')}What to see</button><h1 class="name">${h}</h1>${local && state.place ? fromPlace() : ''}`;
export const clockOf = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const backToGlobe = () =>
  app.globe.mode === 'sky'
    ? `<div class="acts" style="margin:14px 0 2px"><button class="btn main" type="button" data-do="look" data-f="look">${icon('eye')}Back to the globe</button></div>`
    : '';
let evening = { key: '', got: null as Tonight | null };
function planetsNow(): Tonight {
  const p = state.place!,
    now = Date.now(),
    key = [p.lat, p.lon, Math.floor(now / 6e5)].join();
  if (evening.key !== key) evening = { key, got: tonight(p.lat, p.lon, now) };
  return evening.got!;
}
function planetPage(): void {
  if (!state.place)
    return swap(
      `${tonightHead('Planets you can see tonight')}${askPlace(app.geoAllowed ? 'Share your location to see which planets are up tonight, when, and where to look. It stays on this device.' : 'Search for your city, or tap your spot on the globe, to see which planets are up tonight, when, and where to look.')}<div class="scroll"></div>`,
      'planets0',
    );
  const { night, up, not } = planetsNow(),
    list = (n: string[]) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0]),
    away = [true, false].flatMap((near) => {
      const n = not.filter((x) => x.near === near).map((x) => x.name);
      return n.length
        ? [`${list(n)} ${n.length > 1 ? 'are' : 'is'} ${near ? 'too close to the Sun' : 'not high enough while it is dark'}.`]
        : [];
    }),
    planets = up.filter((s) => s.lit === undefined).length;
  swap(
    `${tonightHead('Planets you can see tonight')}${backToGlobe()}<div class="scroll">${
      !night
        ? '<p class="note">The sky doesn’t get dark here in the next 24 hours.</p>'
        : `<p class="note">${night[0] <= Date.now() ? `It is dark until ${clockOf(night[1])}.` : `It is dark from ${clockOf(night[0])} to ${clockOf(night[1])}.`}${planets ? '' : ' No bright planet is up in that time.'}</p>${up
            .map(
              (s) =>
                `<button class="row two see planet" type="button" data-planet="${s.id}" data-f="p${s.id}" title="See where it stands in the sky"><span class="nm">${s.name}<small>${s.lit === undefined ? brightness(s.mag) : `${Math.round(s.lit * 100)}% lit`}</small><small>${s.high}° high in the ${s.side} at ${clockOf(s.best)}</small>${cloudAt(s.best) && `<small>${cloudAt(s.best)}</small>`}</span><span class="cd">${clockOf(s.from)} to ${clockOf(s.to)}</span>${icon('eye')}</button>`,
            )
            .join(
              '',
            )}<p class="quiet">Tap one to see where it stands among the stars. The times are when it is more than 10° up in a dark sky.${farAway() ? ' They are in your own time zone.' : ''}</p>${away.map((t) => `<p class="quiet">${t}</p>`).join('')}${cloudAsk()}`
    }</div>`,
    'planets',
  );
}
/** To the sky of tonight, turned to that planet: now if it is up already, else when it stands highest. */
function lookAt(id: string): void {
  const s = planetsNow().up.find((x) => x.id === id);
  if (!s) return;
  const now = Date.now(),
    up = s.from <= now && now <= s.to;
  if (up) goLive();
  else setTime(s.best);
  const body = [...BRIGHT, Body.Moon].find((b) => b.toLowerCase() === id)!,
    w = where(body, state.place!.lat, state.place!.lon, up ? now : s.best);
  lookUp(true, w);
  if (innerWidth < 761) sheetTo('peek');
  draw();
}
function trainPage(): void {
  const all = trainsNow(),
    t = all[0],
    h = tonightHead('Starlink trains tonight'),
    about = t
      ? `<p class="note">${all.length > 1 ? `${all.length} trains are up. The closest has` : 'One train is up:'} ${t.sats.length} satellites in a line, about ${Math.round(t.gap)} seconds apart and ${num(Math.round(t.height / 10) * 10)} km high.</p>`
      : '<p class="note">No train is up right now. After a launch the satellites fly in a line for a few days, then spread out. The next one appears here by itself.</p>',
    follow = t
      ? `<div class="acts" style="margin:10px 0 2px"><button class="btn${state.place ? ' main' : ''}" type="button" data-do="train" data-f="train">${icon('eye')}Follow it on the map</button></div>`
      : '';
  if (!state.place)
    return swap(
      `${h}${about}${follow}${askPlace(app.geoAllowed ? 'Share your location to see when one passes over you in a dark sky. It stays on this device.' : 'Search for your city, or tap your spot on the globe, to see when one passes over you in a dark sky.')}<div class="scroll"></div>`,
      'trains0',
    );
  const l = toSee() ?? [];
  swap(
    `${h}${about}${follow}<div class="scroll">${
      t
        ? `<h2>Over you <small>next ${TRAIN_DAYS} days</small></h2>${passRows(l) || `<p class="note">It doesn’t pass high in a dark sky here in that time.${Math.abs(state.place.lat) > t.mid.inc + 8 ? ` It stays within ${Math.round(t.mid.inc)}° of the equator.` : ''}</p>`}<p class="quiet">These satellites steer as they climb, so a time can be a minute or so out. Go out a few minutes early.</p>`
        : ''
    }</div>${innerWidth < 761 ? '' : foot()}`,
    'trains',
  );
}
function toCalendar(l: Sighting[]): void {
  const n = /^(you|this spot)$/.test(state.place!.name) ? '' : state.place!.name;
  tellMore(addToCalendar('Passes to see', passEntries(l, n, SITE), SITE, 'overhead-passes.ics'));
}
export const tellMore = ({ say, more }: ReturnType<typeof addToCalendar>) => say && toast(say, more);

// ---------- satellite ----------
const val = (v: string) => (v ? `<dd>${esc(v)}</dd>` : '<dd class="none">Not listed</dd>');
export const dateText = (d: string) =>
  d
    ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : '';
/** What the best known ones do. */
const DOES: Record<string, string> = {
  25544: 'A laboratory in orbit, about as long as a football pitch, with people on board since November 2000.',
  48274: 'China’s space station, with a crew on board since 2022.',
  20580: 'A telescope above the air, taking pictures of the universe since 1990.',
  Starlink: 'One of thousands that bring the internet to places without cables.',
  OneWeb: 'One of several hundred that bring the internet to ships, aircraft and remote places.',
  GPS: 'Sends out exact time signals. A phone that hears four of these works out where it is.',
  Galileo: 'Europe’s version of GPS.',
  GLONASS: 'Russia’s version of GPS.',
  BeiDou: 'China’s version of GPS.',
  Planet: 'Photographs the Earth’s land every day, for farmers, scientists and rescuers.',
};
const tell = (s: { id: number; constel: string }) => DOES[s.id] ?? DOES[s.constel] ?? '';
function detail(): void {
  const s = app.sats[state.selected],
    c = P(s),
    ex = NASA_MODELS[s.id],
    sky = app.globe.mode === 'sky';
  swap(
    `<button class="back" type="button" data-do="close" data-f="close">${icon('back')}${state.scope === 'earth' ? 'Whole Earth' : `Above ${esc(scopeName())}`}</button><h1 class="name">${esc(s.name)}</h1><p class="sub" style="display:flex;align-items:center;gap:8px">${glyph(s.purpose, c.color)}${ALSO[s.id] ?? (c.id === 'none' ? 'Purpose not listed' : esc(c.name))}</p>${tell(s) && `<p class="note">${tell(s)}</p>`}
  <div class="now"><div><b id="dalt"></b>altitude</div><div><b id="dspd"></b>speed</div><div style="grid-column:1/-1"><b id="dpos"></b><span id="dover"></span></div></div>
  <div class="acts"><button class="btn${state.follow ? ' on' : ''}" type="button" data-do="follow" data-f="follow" aria-pressed="${state.follow}"${sky ? ' disabled' : ''}>${state.follow ? 'Following' : 'Follow'}</button><button class="btn" type="button" data-do="pass" data-f="pass">Next pass over me</button></div><div id="passo">${passText}</div>
  <div class="scroll"><dl><dt>Owner</dt>${val(s.owner ? (OWNERS[s.owner] ?? s.owner) : '')}<dt>Launched</dt>${val(dateText(s.launch))}<dt>Status</dt>${val(STATUS[s.status] ?? '')}<dt>Period</dt><dd>${s.period < 180 ? `${num(s.period, 1)} min` : `${num(s.period / 60, 2)} h`}</dd><dt>Inclination</dt><dd>${num(s.inc, 2)}°</dd><dt>Orbit</dt><dd>${ORBIT_NAME[s.orbit]} (${s.orbit})</dd><dt>Lowest, highest</dt><dd>${num(s.perigee)}, ${num(s.apogee)} km</dd>${s.constel ? `<dt>Constellation</dt><dd>${esc(s.constel)}</dd>` : ''}<dt>Type</dt>${val(OBJECT_TYPE[s.type] ?? '')}${s.docked.length ? `<dt>Docked with it</dt><dd>${esc(s.docked.join(', '))}</dd>` : ''}<dt>NORAD ID</dt>${s.id < 1e8 ? `<dd>${s.id}</dd>` : '<dd class="none">Too new to have one</dd>'}<dt>Designator</dt>${val(s.cospar)}<dt>Orbit measured</dt><dd>${Math.abs(state.time - s.epoch) < 3600000 ? 'within the hour' : span(Math.abs(state.time - s.epoch)) + (state.time > s.epoch ? ' earlier' : ' later')}</dd><dt>Data updated</dt><dd>${age()}</dd></dl>
  <p class="quiet" style="margin:14px 0 26px">${ex ? 'Model by NASA' : `Representative model: a typical ${KIND_NAME[kindOf(s)]}, not this exact one`}. Drawn far larger than life. Positions are estimates and not for collision avoidance or safety use.</p></div>`,
    'sat' + s.i,
  );
  tickDetail();
}
function tickDetail(): void {
  const a = $('dalt');
  if (!a) return;
  a.innerHTML = `${num(live.alt)} <small>km</small>`;
  $('dspd').innerHTML = `${num(live.speed, 2)} <small>km/s</small>`;
  $('dpos').textContent = coord(live.lat, live.lon);
  const o = over(live.lat, live.lon);
  $('dover').textContent = o ? `over ${o}` : 'over open water';
}
async function pass(): Promise<void> {
  const out = $('passo');
  if (!state.place) {
    if (!app.geoAllowed) {
      openSearch('city', (t) => {
        if ('spot' in t) state.place = app.globe.place = t.spot;
        emit('selection');
        void pass();
      });
      return;
    }
    out.innerHTML = '<p class="quiet">Asking your device where you are. It stays on this device.</p>';
    try {
      const p = await locate();
      p.name = 'you';
      state.place = p;
    } catch (x) {
      if ((x as Error).message === 'blocked') app.geoAllowed = false;
      out.innerHTML =
        '<p class="quiet">Your location isn’t available right now.</p><button class="link" type="button" data-do="pass">Search for your city</button>';
      return;
    }
  }
  const p = state.place!,
    r = nextPass(p.lat, p.lon),
    nm = p.name === 'you' ? 'you' : p.name;
  passText = !r
    ? `<p class="note">It doesn’t climb more than 10° above the horizon at ${esc(nm === 'you' ? 'your location' : nm)} in the next two days.</p>`
    : r.always
      ? `<p class="note">It is above ${esc(nm)} now, ${compassless(r.azRise)}, and stays in range.</p>`
      : `<p class="note"><b style="font-weight:500;color:var(--ink)">${r.rise <= state.time + 1000 ? 'Passing now' : hourOf(r.rise)}</b>, for ${clock((r.set - Math.max(r.rise, state.time)) / 1000)} min. Rises in the ${r.azRise}, peaks at ${Math.round(r.max)}°, sets in the ${r.azSet}. ${r.seen ? 'In sunlight while the sky is dark, so it may be visible.' : 'Not lit against a dark sky, so you won’t see it.'}</p>`;
  if (WATCH.some((w) => w.id === app.sats[state.selected]?.id))
    passText += `<button class="link" type="button" data-do="tosee">${icon('calendar')}Passes you can see</button>`;
  if ($('passo')) $('passo').innerHTML = passText;
  layoutSheet();
}
const compassless = (d: string) => `in the ${d}`;

// ---------- filters ----------
function count(f: Facet, key: (i: number) => unknown): Map<unknown, number> {
  const m = new Map<unknown, number>();
  for (let i = 0; i < app.sats.length; i++)
    if (!app.dead[i] && passesBut(app.mask[i], f)) {
      const k = key(i);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
  return m;
}
const opt = (kind: string, id: string, label: string, n: number, on2: boolean) =>
  `<button class="opt" type="button" role="checkbox" aria-checked="${on2}" data-opt="${esc(kind + id)}" data-f="${esc(kind + id)}" data-zero="${!n}"><span class="bx"></span><span class="lab">${label}</span><em>${num(n)}</em></button>`;
function filters(): void {
  const f = state.filters,
    S = app.sats,
    cp = count('purpose', (i) => S[i].purpose),
    co = count('orbit', (i) => S[i].orbit),
    cw = count('owner', (i) => S[i].owner),
    ck = count('constel', (i) => S[i].constel),
    cs = count('status', (i) => S[i].status);
  let tot = 0;
  for (let i = 0; i < S.length; i++) if (app.mask[i] === 255 && !app.dead[i]) tot++;
  const own = [...cw]
      .sort((a, b) => b[1] - a[1])
      .filter(
        ([k]) =>
          !ownerQ || (OWNERS[k as string] ?? (k || 'Not listed')).toString().toLowerCase().includes(ownerQ.trim().toLowerCase()),
      ),
    nOwn = ownersOpen || ownerQ ? 200 : 7;
  for (const w of f.owner) if (!cw.has(w)) own.push([w, 0]);
  swap(
    `<button class="back" type="button" data-do="unfilter" data-f="close">${icon('back')}${state.scope === 'earth' ? 'Whole Earth' : `Above ${esc(scopeName())}`}</button><h1 class="name">Filters</h1><p class="sub">${num(tot)} of ${num(S.length)} satellites match</p>${tools().replace(/<button class="link"[\s\S]*?<\/button>/, activeCount(f) ? '<button class="link" type="button" data-do="clear" data-f="clr">Clear all</button>' : '')}
  <div class="scroll"><h2>Purpose</h2>${PURPOSES.map((p, i) => opt('p', String(i), `${glyph(i, p.color)}${esc(p.name)}`, cp.get(i) ?? 0, f.purpose.has(i))).join('')}
  <h2>Orbit</h2>${ORBITS.map((o) => opt('o', o, `${o} <span style="color:var(--ink3)">${ORBIT_NAME[o]}</span>`, co.get(o) ?? 0, f.orbit.has(o))).join('')}
  <h2>Altitude <small id="alto">${altText()}</small></h2><canvas class="hist" id="hist" aria-hidden="true"></canvas><div class="dual"><input type="range" min="0" max="1000" step="10" value="${f.alt[0]}" data-r="a0" data-f="a0" aria-label="Lowest altitude"><input type="range" min="0" max="1000" step="10" value="${f.alt[1]}" data-r="a1" data-f="a1" aria-label="Highest altitude"></div>
  <h2>Launch year <small id="yro">${f.year[0]} to ${f.year[1]}</small></h2><div class="dual"><input type="range" min="${YEAR[0]}" max="${YEAR[1]}" value="${f.year[0]}" data-r="y0" data-f="y0" aria-label="From year"><input type="range" min="${YEAR[0]}" max="${YEAR[1]}" value="${f.year[1]}" data-r="y1" data-f="y1" aria-label="To year"></div>
  <h2>Owner</h2><input class="field" id="ownq" data-f="ownq" type="search" placeholder="Find an owner" value="${esc(ownerQ)}" aria-label="Find an owner" autocomplete="off">${
    own
      .slice(0, nOwn)
      .map(([k, n]) => opt('w', k as string, esc(k ? (OWNERS[k as string] ?? k) : 'Not listed'), n, f.owner.has(k as string)))
      .join('') || `<p class="quiet" style="margin:10px 0">No owner matches “${esc(ownerQ.trim())}”.</p>`
  }${own.length > nOwn ? `<button class="more" type="button" data-do="owners">Show all ${own.length} owners</button>` : ''}
  <h2>Constellation</h2>${CONSTELLATIONS.filter((c) => S.some((s) => s.constel === c[0]))
    .map((c) => opt('k', c[0], esc(c[0]), ck.get(c[0]) ?? 0, f.constel.has(c[0])))
    .join('')}
  <h2>Status</h2>${[...cs]
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => opt('s', k as string, esc(STATUS[k as string] ?? 'Not listed'), n, f.status.has(k as string)))
    .join('')}<div style="height:26px"></div></div>`,
    'filters',
  );
  hist();
}
function hist(): void {
  const c = $('hist') as unknown as HTMLCanvasElement;
  if (!c) return;
  const w = c.clientWidth,
    h = 34,
    d = devicePixelRatio || 1;
  c.width = w * d;
  c.height = h * d;
  const x = c.getContext('2d')!,
    n = 84,
    b = new Array(n).fill(0);
  x.scale(d, d);
  for (let i = 0; i < app.sats.length; i++) {
    if (!passesBut(app.mask[i], 'alt')) continue;
    const a = (app.sats[i].perigee + app.sats[i].apogee) / 2,
      s = (Math.log(Math.max(a, 150) / 150) / Math.log(400)) * n;
    b[Math.min(n - 1, Math.floor(s))]++;
  }
  const m = Math.max(...b, 1);
  b.forEach((v, i) => {
    const y = v ? Math.max(1.5, Math.sqrt(v / m) * (h - 14)) : 0,
      on2 = (i / n) * 1000 >= state.filters.alt[0] - 6 && (i / n) * 1000 <= state.filters.alt[1];
    x.fillStyle = on2 ? 'rgba(143,188,255,.75)' : 'rgba(143,188,255,.2)';
    x.fillRect((i * w) / n, h - 13 - y, w / n - 1, y);
  });
}
function toggle(o: string): void {
  const f = state.filters,
    v = o.slice(1),
    t = <T>(s: Set<T>, k: T) => void (s.has(k) ? s.delete(k) : s.add(k));
  if (o[0] === 'p') t(f.purpose, +v);
  else if (o[0] === 'o') t(f.orbit, v);
  else if (o[0] === 'w') t(f.owner, v);
  else if (o[0] === 'k') t(f.constel, v);
  else if (o[0] === 's') t(f.status, v);
}

// ---------- Solar System ----------
function space(): void {
  const d = app.space,
    id = state.body;
  if (app.visits.host(id)) return visit(id);
  if (id && !d.bodies.has(id) && !d.ready)
    return swap(
      `<button class="back" type="button" data-do="near">${icon('back')}Satellites</button><h1>Solar System</h1><div class="load"><i style="width:60%"></i></div><p class="quiet">Loading</p>`,
      'spaceload',
    );
  if (id.startsWith('pair')) return comparePage();
  const b = BODIES.find((x) => x.id === id),
    c = d.craft.find((x) => x.id === id);
  if (b || c) {
    const f = d.facts(id, state.time);
    if (!f) return;
    const up = b?.parent ? BODIES.find((x) => x.id === b.parent) : null,
      kids = b ? BODIES.filter((x) => x.parent === b.id) : [],
      day3 = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
      pl = id === 'earth',
      listed = app.visits.listed;
    return swap(
      `<button class="back" type="button" data-do="${listed || (up && up.id !== 'earth') ? 'body' : 'all'}" data-id="${listed ? 'missions' : (up?.id ?? '')}" data-f="close">${icon('back')}${listed ? 'Space missions' : up && up.id !== 'earth' ? esc(up.name) : 'Solar System'}</button><h1 class="name">${esc((b ?? c)!.name)}</h1><p class="sub">${b ? esc(b.line) : `${esc(c!.note)}.`}</p>${f.ended ? `<p class="note"><b style="font-weight:500;color:var(--ink)">${c && isPast(c) ? 'Last known position' : 'No saved path for this date'}</b>${c && isPast(c) ? `, ${day3(f.ended)}` : `. Shown where it was on ${day3(f.ended)}`}.</p>` : ''}
    <div class="now" id="dnow">${deepNow(id)}</div><div class="acts" style="margin-top:4px">${pl ? `<button class="btn main" type="button" data-do="sats" data-f="near">${icon('globe')}See the satellites</button>` : ''}${compareWith(`deep:${id}`)}</div><div class="scroll"><dl>${c ? `<dt>Agency</dt><dd>${esc(c.agency)}</dd><dt>Launched</dt><dd>${dateText(c.launch)}</dd><dt>From the Sun</dt><dd id="dsun">${km(f.sun)}</dd><dt>Path data</dt><dd>NASA/JPL Horizons, ${dateText(c.generated)}</dd>` : `<dt>Diameter</dt><dd>${num(b!.km * 2)} km</dd>${b!.day ? `<dt>Day</dt><dd>${esc(b!.day)}</dd>` : ''}${b!.year ? `<dt>Year</dt><dd>${esc(b!.year)}</dd>` : ''}${b!.period ? `<dt>Orbits ${esc(up!.name)} in</dt><dd>${num(Math.abs(b!.period), Math.abs(b!.period) < 10 ? 2 : 1)} days${b!.period < 0 ? ', backwards' : ''}</dd>` : ''}${b!.tilt ? `<dt>Tilt</dt><dd>${esc(b!.tilt)}</dd>` : ''}${id !== 'sun' && !pl ? `<dt>From the Sun</dt><dd id="dsun">${km(f.sun)}</dd>` : ''}`}</dl>
    ${HOSTS.has(id) ? `<h2>What people have sent</h2>${bodyRow(`sites:${id}`, sitesName(id), num(sent(id)))}` : ''}${kids.length ? `<h2>${kids.length > 1 ? 'Moons' : 'Moon'}</h2>${kids.map((k) => bodyRow(k.id, k.name, `${num(k.km * 2)} km wide`)).join('')}` : ''}<p class="quiet" style="margin:14px 0 26px">${c ? (CRAFT_MODEL[id] ? 'Model by NASA, drawn far larger than life. ' : 'Representative model: a typical deep-space probe, not this exact one. Drawn far larger than life. ') : ''}${b && MAP_NOTE[id] ? `About ${MAP_NOTE[id]}% of ${esc(b.name)} has never been photographed; that part is plain. ` : ''}${b && !b.tex && b.kind === 'moon' ? 'No good map exists, so the surface is plain. ' : ''}</p></div>`,
      'body' + id,
    );
  }
  void app.visits.loadVoyages().catch(() => {});
  const t = state.time,
    now = (t - J2000) / 86400000,
    mk = (list: typeof d.craft, past: boolean) =>
      list
        .map((k) => ({ k, f: d.facts(k.id, t)! }))
        .sort((x, y) => y.f.earth - x.f.earth)
        .map(({ k, f }) =>
          bodyRow(k.id, k.name, past ? `ended ${new Date(f.ended ?? J2000 + k.end * 86400000).getFullYear()}` : km(f.earth)),
        )
        .join(''),
    off = d.craft.filter(isPast),
    on3 = d.craft.filter((k) => !isPast(k) && lastDay(k) >= now && k.t[0] <= now);
  swap(
    `<button class="back" type="button" data-do="near" data-f="earth">${icon('back')}Back to Earth</button><h1>Solar System <span id="when">${when()}</span></h1>
  <div class="scroll"><h2>Near the Earth</h2>${bodyRow('passes', 'Asteroids passing close', nextPassing())}<h2>What people have sent</h2>${bodyRow('missions', 'All space missions', 'since 1957')}${(['moon', 'mars', 'venus', 'mercury', 'jupiter', 'saturn', 'titan', 'ceres', 'sun'] as const).map((k) => bodyRow(`sites:${k}`, k === 'sun' ? 'Watching the Sun' : BODIES.find((x) => x.id === k)!.name, `${num(sent(k))} mission${sent(k) > 1 ? 's' : ''}`)).join('')}<h2>Worlds</h2>${BODIES.filter(
    (x) => x.kind !== 'moon',
  )
    .map((x) => bodyRow(x.id, x.name, x.id === 'earth' ? 'you are here' : km(d.facts(x.id, t)?.earth ?? 0)))
    .join(
      '',
    )}${on3.length ? `<h2>Spacecraft <small>distance from Earth</small></h2>${mk(on3, false)}` : ''}${off.length ? `<h2>Missions that have ended</h2>${mk(off, true)}` : ''}<div style="height:24px"></div></div>`,
    'space',
  );
}
/** Puts this beside something else. */
const compareWith = (what: string) =>
  `<button class="btn" type="button" data-do="compare" data-id="${what}" data-f="cmp">${icon('scales')}Compare</button>`;
const bodyRow = (id: string, name: string, r: string) =>
  `<button class="row" type="button" data-body="${id}" data-f="b${id}" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${esc(name)}</span><span class="cd">${esc(r)}</span></button>`;
function deepNow(id: string): string {
  if (app.visits.host(id)) return visitNow(id);
  const f = app.space.facts(id, state.time);
  if (!f) return '';
  if (id === 'earth')
    return `<div><b>${num(f.speed, 1)} <small>km/s</small></b>around the Sun</div><div><b>${num(f.sun / 1e6, 1)} <small>million km</small></b>from the Sun</div>`;
  const [v, ...u] = km(f.earth).split(' ');
  return `<div style="grid-column:1/-1"><b>${v} <small>${u.join(' ')}</small></b>${f.ended ? 'from Earth at the time' : 'from Earth'}</div>${id === 'sun' ? '' : `<div><b>${num(f.speed, 1)} <small>km/s</small></b>${BODIES.find((x) => x.id === id)?.parent ? 'around the Sun with its planet' : 'relative to the Sun'}</div>`}<div${id === 'sun' ? ' style="grid-column:1/-1"' : ''}><b style="white-space:normal">${light(f.earth / 299792.458)}</b>${app.space.craft.some((c) => c.id === id) ? 'for its signal to reach us' : 'for its light to reach us'}</div>`;
}

// ---------- asteroids going past, missions to the Moon and Mars ----------
const DAY = 86400000,
  dayShort = (t: number) =>
    new Date(t).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      ...(Math.abs(t - Date.now()) > 300 * DAY ? { year: 'numeric' } : {}),
    }),
  dayTime = (t: number) =>
    new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const nextPassing = () => {
  const v = app.visits,
    p = v.list.find((x) => !x.far && v.when(x) > Date.now());
  return p ? `next on ${dayShort(v.when(p))}` : '';
};
const passRow = (p: Pass) => bodyRow(`near:${p.id}`, title(p).name, `${dayShort(app.visits.when(p))}, ${near(p.km)}`);
const sent = (id: string) =>
    MISSIONS.filter((m) => m.at === id).length + app.visits.voyages.filter((m) => m.at === id).length + app.space.craft.filter((c) => CRAFT_AT[c.id] === id).length,
  sitesName = (id: string) =>
    id === 'sun'
      ? 'Craft watching the Sun'
      : MISSIONS.some((m) => m.at === id && m.site)
        ? 'Missions and landing sites'
        : 'Missions';
const shortBy = (by: string) =>
  by.split(',')[0].replace('United States', 'US').replace('United Arab Emirates', 'UAE').replace('United Kingdom', 'UK').replace('Soviet Union', 'USSR');
const GROUPS: [MissionKind, string][] = [
  ['orbit', 'Circling it now'],
  ['crew', 'People landed'],
  ['land', 'Landers and rovers'],
  ['fly', 'Flew round it'],
  ['crash', 'Crashed or brought down'],
  ['over', 'Mission over'],
];
const VERB: Record<MissionKind, string> = {
  crew: 'Landed',
  land: 'Landed',
  crash: 'Hit the ground',
  orbit: 'Arrived',
  over: 'Arrived',
  fly: 'Reached the Moon',
};
let history: typeof import('./history.ts') | undefined;
/** The list of every mission is big, so it only comes when it is opened. */
function missions(id: string): void {
  const up = upFrom(id),
    back = (t: string) => `<button class="back" type="button" data-do="${up ? 'body' : 'all'}" data-id="${up}" data-f="close">${icon('back')}${t}</button>`;
  if (!history) {
    swap(`${back('Back')}<h1>Space missions</h1><div class="load"><i style="width:60%"></i></div><p class="quiet">Loading</p>`, 'missionsload');
    return void import('./history.ts').then((h) => {
      if (!history) h.initMissions();
      history = h;
      draw();
    });
  }
  const v = app.visits.voyageOf(id);
  if (v) history.voyagePage(v, back(up === 'missions' ? 'Space missions' : `${BODIES.find((x) => x.id === v.at)!.name} missions`));
  else history.missionsPage();
}
function visit(id: string): void {
  const v = app.visits,
    back = (to: string, t: string) =>
      `<button class="back" type="button" data-do="${to ? 'body' : 'all'}" data-id="${to}" data-f="close">${icon('back')}${t}</button>`,
    end = (t: string) => `<p class="quiet" style="margin:14px 0 26px">${t}</p></div>`;
  if (id === 'missions' || id.startsWith('flew:')) return missions(id);
  if (id === 'passes') {
    const now = Date.now(),
      soon = v.list.filter((p) => !p.far && v.when(p) >= now),
      gone = v.list.filter((p) => !p.far && v.when(p) < now).reverse(),
      far = v.list.filter((p) => p.far),
      safe = v.list.length > 0 && v.list.every((p) => (p.lo ?? 0) > 6500);
    return swap(
      `${back('', 'Solar System')}<h1>Passing close to the Earth</h1><p class="sub">Known asteroids coming within 7.5 million km, about 20 times as far as the Moon.${safe ? ' None of them can hit the Earth on these passes.' : ''}</p>${v.ready ? `<div class="scroll">${subscribe('asteroids', 'To have them appear in your calendar by themselves, subscribe', 12)}${soon.length ? `<h2>Coming up</h2>${soon.map(passRow).join('')}` : ''}${far.length ? `<h2>Years ahead, nearer than the Moon</h2>${far.map(passRow).join('')}` : ''}${gone.length ? `<h2>Just gone</h2>${gone.map(passRow).join('')}` : ''}${end(`NASA/JPL’s list as it stood on ${new Date(v.generated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, up to ${dateText(v.to)}. More are found every night, some only after they have gone past.`)}` : '<div class="load"><i style="width:60%"></i></div><p class="quiet">Loading</p>'}`,
      'passes',
    );
  }
  const p = v.passOf(id);
  if (p) {
    const t = title(p),
      at = v.when(p),
      s = across(p),
      run2 = watching();
    return swap(
      `${back('passes', 'Close asteroids')}<h1 class="name">${esc(t.name)}</h1><p class="sub">Asteroid${t.other ? `, ${esc(t.other)}` : ''}</p><div class="now" id="dnow">${visitNow(id)}</div>
    ${p.pt || at > Date.now() ? `<div class="acts" style="margin-top:4px">${p.pt ? `<button class="btn main" type="button" data-do="watch" data-f="watch">${icon('play')}${run2 ? 'Start again' : 'Watch it pass'}</button>` : ''}${at > Date.now() ? `<button class="btn" type="button" data-do="flyby" data-id="${esc(id)}" data-f="flyby" title="Add to your calendar">${icon('calendar')}Remind me</button>` : ''}</div>` : ''}<div class="scroll"><dl><dt>Nearest</dt><dd>${dayTime(at)}</dd><dt>That is</dt><dd>${moonWise(p.km)}</dd>${p.km < 1e5 ? `<dt>Above the ground</dt><dd>${num(Math.round((p.km - 6371) / 10) * 10)} km</dd>` : ''}${loose(p) ? `<dt>Could be as near as</dt><dd>${near(p.lo!)}</dd>` : ''}<dt>Going past at</dt><dd>${num(p.v, 1)} km/s</dd><dt>Size</dt>${s ? `<dd>${width(s)}</dd>` : '<dd class="none">Not listed</dd>'}</dl>${end(`${s && !s.sure ? 'Nobody has measured its size: this is judged from how bright it is. ' : ''}${p.pt ? 'The line is its real path, from four days before to four days after. The dot is far bigger than the asteroid. ' : 'NASA has no path for it yet. '}Distances are from the Earth’s centre. NASA/JPL, ${dateText(v.generated.slice(0, 10))}.`)}`,
      `${id}${run2}`,
    );
  }
  if (id.startsWith('sites:')) {
    void v.loadVoyages().catch(() => {});
    const at = id.slice(6),
      others = v.voyages.filter((x) => x.at === at).reverse(),
      all = MISSIONS.filter((m) => m.at === at),
      n = BODIES.find((x) => x.id === at)!.name,
      ground = all.some((m) => m.site),
      own = app.space.craft.filter((c) => CRAFT_AT[c.id] === at),
      now = own.filter((c) => !isPast(c)),
      done = own.filter(isPast),
      craftRow = (c: (typeof own)[0]) => bodyRow(c.id, c.name, `${c.agency.split(',')[0]}, ${c.launch.slice(0, 4)}`);
    return swap(
      `${back(at, n)}<h1>${at === 'sun' ? 'Watching the Sun' : `${n} missions`}</h1><p class="sub">${at === 'sun' ? 'Several of them circle L1, a point 1.5 million km from the Earth towards the Sun where nothing ever gets in the way.' : `${ground ? 'Filled marks are landings, open ones are crashes. ' : ''}Tap one to see what it did.`}</p><div class="scroll">${now.length ? `<h2>${at === 'sun' ? 'At work now' : 'There now, or on the way'} <small>launched</small></h2>${now.map(craftRow).join('')}` : ''}${done.length ? `<h2>Mission over <small>launched</small></h2>${done.map(craftRow).join('')}` : ''}${GROUPS.map(
        ([k, t]) => {
          const l = all.filter((m) => m.k === k);
          if (k === 'crash') l.sort((a, b) => (a.when < b.when ? 1 : -1));
          return l.length
            ? `<h2>${t}</h2>${l.map((m) => bodyRow(m.id, m.n, `${shortBy(m.by)}, ${m.when.slice(0, 4)}`)).join('')}`
            : '';
        },
      ).join(
        '',
      )}${(
        [
          ['Also sent', others.filter((x) => x.how !== 'lost')],
          ['Never made it', others.filter((x) => x.how === 'lost')],
        ] as const
      )
        .map(([t, l]) =>
          l.length ? `<h2>${t} <small>launched</small></h2>${l.map((x) => bodyRow(x.id, x.n, `${shortBy(x.by)}, ${x.launch.slice(0, 4)}`)).join('')}` : '',
        )
        .join('')}${end(at === 'sun' ? 'Paths are NASA/JPL’s.' : `${ground ? 'Places are the published ones. ' : ''}${at === 'venus' ? 'Venus’s ground is hidden, so the marks lie on the clouds above each place. ' : ''}Only craft whose path or place is published can be drawn.${at === 'moon' ? ' Spent rocket stages are left out.' : ''}`)}`,
      `${id}${own.length}${others.length}`,
    );
  }
  const m = missionOf(id)!,
    up = `${BODIES.find((x) => x.id === m.at)!.name} missions`,
    where = m.site ? coord(m.site[0], m.site[1]).replace(/(\d+\.\d)° /g, '$1° ') : '',
    trip = v.trip,
    down = LANDERS.has(app.cosmos.focus),
    route = app.cosmos.trail.routes.get(id),
    along = onPath(),
    button = (what: string, sign: string, text: string) =>
      `<button class="btn" type="button" data-do="${what}" data-f="${what}">${sign && icon(sign)}${text}</button>`,
    acts = [
      along && route && dates(route) ? button('drive', 'play', watching() ? 'Start again' : 'Watch it drive') : '',
      LANDERS.has(m.id) && !along ? (down ? button('orbit', 'back', 'Back up') : button('lander', 'down', 'Fly down to it')) : '',
      down ? button('touchdown', '', away() ? 'Back to now' : 'When it landed') : '',
      ROUTES.has(m.id) && !along ? button('path', 'path', 'See its path') : '',
      along ? button('orbit', 'back', 'Back up') : '',
    ]
      .join('')
      .replace('class="btn"', 'class="btn main"');
  swap(
    `${back(upFrom(id), v.listed ? 'Space missions' : up)}<h1 class="name">${esc(m.n)}</h1><p class="sub">${esc(m.by)}. ${esc(m.line)}</p><div class="now" id="dnow">${visitNow(id)}</div>${m.trip || acts ? `<div class="acts" style="margin-top:4px">${trip ? '' : acts}${m.trip && !down && !along ? `<button class="btn${acts && !trip ? '' : ' main'}" type="button" data-do="fly" data-f="fly">${icon('play')}${trip ? 'Start again' : m.k === 'fly' ? 'Watch the flight' : v.stage(m.id) === m.at ? 'Watch it arrive' : 'Watch it fly there'}</button>${trip && v.stage(m.id) !== m.at ? `<button class="btn" type="button" data-do="body" data-id="${m.id}" data-f="there">See it at the Moon</button>` : ''}` : ''}</div>` : ''}
  <div class="scroll"><p class="note" style="margin-top:12px">${esc(m.t)}</p><dl>${m.launch ? `<dt>Launched</dt><dd>${dateText(m.launch)}</dd>` : ''}<dt>${VERB[m.k]}</dt><dd>${dateText(m.when)}</dd>${where ? `<dt>Place</dt><dd>${m.about ? 'about ' : ''}${where}</dd>` : ''}</dl>${end(note2(m))}`,
    `${id}${trip}${v.trips.size > 0}${v.orbiters.size > 0}${down}${along}${!!route}${watching()}${away()}`,
  );
}
/** The size of a dot in the closest photographs, where it isn’t the usual one. */
const DOT: Record<string, string> = { 'apollo-17': '1.2 metres', 'chandrayaan-3': 'a metre', zhurong: 'half a metre' };
const UNDATED = 'The map has no dates, so the drive can’t be played back.',
  WALKS = 'The lines are where the two astronauts walked, mapped by the Moon camera team at Arizona State University.',
  BUGGY = 'The line is where they drove the Moon buggy, from Washington University’s Apollo notebook. Walks are not shown.',
  MER = 'The path is NASA’s record of its stops, corrected against pictures from orbit. The last stops are where it still stands.';
const OURS = 'a simple model of ours, built from published sizes and photographs.',
  ROVER = 'The rover is NASA’s model, on the spot where it landed. It has since driven away, and which way it faced is not shown.',
  /** What to know about each craft that stands on the ground. */
  STANDS: Record<string, string> = {
    'apollo-lander':
      'The lander is NASA’s model, whole as on the day it landed. Its top half later carried the crew off. What is left of the real one was taken out of the photograph to make room.',
    viking: 'The lander is NASA’s model, in colours of our choosing. The real one is still there, up to about 100 metres from this spot.',
    insight: 'The lander is NASA’s model, with its arm out. It is still there, under dust, and was taken out of the photograph. The dark patch is where its engines swept the ground.',
    mer: ROVER,
    curiosity: ROVER,
    perseverance: ROVER,
    vikram: `The lander, with its rover Pragyan, is ${OURS} The photograph was taken before they landed. The ramp points south, the way Pragyan drove off.`,
    pathfinder: `The lander, with its rover Sojourner, is ${OURS} Which way it faced is not shown. The spot is worked out from its distance to two hills, the Twin Peaks, and is good to about 100 metres.`,
    phoenix: `The lander is ${OURS} It is still there, and was taken out of the photograph.`,
    zhurong: `The landing platform and the rover are ${OURS.replace('a simple model', 'simple models')} They stand side by side, as in the portrait they sent home. The platform is still there, and was taken out of the photograph. The dark patch is where its engines swept the ground.`,
  };
/** Whose path it is, and what it leaves out. */
const PATHS: Record<string, string> = {
  'apollo-11': WALKS,
  'apollo-12': WALKS,
  'apollo-14': WALKS,
  'apollo-15': BUGGY,
  'apollo-16': BUGGY,
  'apollo-17': BUGGY,
  'luna-17': `The line is where Lunokhod 1 drove, traced from a map by Moscow State University of Geodesy and Cartography. ${UNDATED}`,
  'luna-21': `The line is where Lunokhod 2 drove, traced from a map by Moscow State University of Geodesy and Cartography, to within about 30 metres. ${UNDATED}`,
  'chandrayaan-3':
    'The path is where Pragyan drove, from maps by Philip Stooke and by ISRO, which differ by a few metres. The days are known but not the hours. Its last stop is where it still stands.',
  spirit: MER,
  opportunity: MER,
  zhurong: 'The path is from the positions noted with the rover’s own photographs, moved so that it starts at the published landing place.',
};
function pathNote(m: Mission): string {
  const r = app.cosmos.trail.routes.get(m.id);
  if (!r) return '';
  if (!r.made) return ` ${PATHS[m.id]}`;
  return ` The path is NASA’s, up to ${dateText(new Date(dates(r)![1]).toISOString().slice(0, 10))}. New drives are added a few days after they happen.${r.km?.fly ? ' The blue line is where Ingenuity flew, at the height it reached.' : ''}`;
}
function note2(m: Mission): string {
  if (m.k === 'orbit') {
    const o = app.visits.orbiters.get(m.id);
    return o
      ? `Drawn where NASA/JPL’s path puts it, far larger than life. The line is its last lap. This copy has its path up to ${dateText(new Date(J2000 + o.pt[o.pt.length - 1] * DAY).toISOString().slice(0, 10))}.`
      : 'Its path isn’t in this copy, so it can’t be placed.';
  }
  if (m.k === 'over')
    return m.id === 'capstone'
      ? 'Its published path has ended, so only its flight is shown.'
      : m.id === 'mangalyaan'
        ? 'NASA/JPL has its path only up to November 2022, so where it is now isn’t shown. You can watch it arrive and make its first laps.'
      : m.id === 'galileo-probe'
        ? 'Nothing is left to mark: Jupiter has no ground.'
        : 'Nobody publishes where it is now, so it isn’t drawn.';
  if (m.k === 'fly') return 'The path is NASA/JPL’s.';
  const stands = LANDERS.get(app.cosmos.focus);
  if (stands) return `The ground is NASA’s: heights measured from orbit, and photographs in which a dot is ${DOT[m.id] ?? (m.at === 'moon' ? 'half a metre' : '60 cm')}. Only the grain of the soil up close is filled in. ${STANDS[stands.craft.file]}${m.at === 'mars' ? ' The colours of the sky and the soil are matched by eye to photographs from the ground.' : ''}`;
  return `${m.about ? 'The exact spot isn’t known. The mark is the best estimate. ' : ''}The mark is far bigger than the craft.${m.trip ? ' The path of its flight is NASA/JPL’s.' : ''}${pathNote(m)}`;
}
function visitNow(id: string): string {
  const v = app.visits,
    d = days(state.time),
    cell = (b: string, u: string, t: string, wide = false) =>
      `<div${wide ? ' style="grid-column:1/-1"' : ''}><b>${b}${u ? ` <small>${u}</small>` : ''}</b>${t}</div>`,
    big = (k: number, t: string, wide = false) => {
      const [a, ...u] = near(k).split(' ');
      return cell(a, u.join(' '), t, wide);
    },
    p = v.passOf(id);
  if (p) {
    const m = motion(p, d);
    return (
      big(p.km, `${v.when(p) < state.time ? 'at its nearest' : 'when it is nearest'}`, true) +
      (m ? big(m.r, state.live ? 'from the Earth now' : 'from the Earth') + cell(num(m.v, 1), 'km/s', 'speed') : '')
    );
  }
  const s = missionOf(id);
  if (!s) return '';
  const route = app.cosmos.trail.routes.get(id);
  if (route?.km && !v.trip)
    return (['drive', 'fly'] as const)
      .map((how) => {
        const at = route.km![how] && whereAt(route, how, state.time);
        if (!at) return '';
        const all = route.km![how]!,
          short = all < 1,
          t = how === 'fly' ? 'flown by Ingenuity' : 'driven';
        return short ? cell(num(at.part * all * 1000), 'metres', t) : cell(num(at.part * all, 1), 'km', t);
      })
      .join('');
  if (v.trip) {
    const m = motion(v.trips.get(id), d);
    if (!m) return '';
    if (v.stage(id) === s.at)
      return cell(num(m.r - BODIES.find((x) => x.id === s.at)!.km), 'km', 'above the ground') + cell(num(m.v, 1), 'km/s', 'speed');
    const l = moonAu(state.time),
      r = Math.hypot(m.p[0] - l[0] * AU, m.p[1] - l[1] * AU, m.p[2] - l[2] * AU);
    return big(m.r, 'from the Earth') + big(r, 'from the Moon') + cell(num(m.v, 1), 'km/s', 'speed');
  }
  const at = s.at,
    o = s.k === 'orbit' ? motion(v.orbiters.get(id), d) : null;
  if (!o) return '';
  const u = v.under(at, o.p);
  return (
    cell(num(o.r - BODIES.find((x) => x.id === at)!.km), 'km', 'above the ground') +
    cell(num(o.v, 2), 'km/s', 'speed') +
    (at === 'ceres' ? '' : cell(coord(u.lat, u.lon), '', 'the place under it', true))
  );
}

// ---------- stars ----------
let allFigs = false;
const NOTABLE: [string, string][] = [
  ['Proxima Cen', 'the nearest'],
  ['TRAPPIST-1', 'seven Earth-sized worlds'],
  ['51 Peg', '51 Pegasi: the first found around a Sun-like star'],
  ['Kepler-90', 'eight planets, like ours'],
  ['HR 8799', 'photographed directly'],
  ['55 Cnc', '55 Cancri: one has an 18-hour year'],
  ['TOI-700', 'Earth-sized, in mild light'],
  ['K2-18', 'studied by Webb for its air'],
];
const FAMED = ['Orion', 'Ursa Major', 'Scorpius', 'Cassiopeia', 'Taurus', 'Leo', 'Crux', 'Cygnus'];
const lyText = (v: number) => (v < 0.1 ? 'here' : `${num(v, v < 20 ? 1 : 0)} ly`),
  lyOf = (i: number) => app.stars.ly(i),
  lyNum = (v: number) => num(v, v < 100 ? 2 : v < 1000 ? 1 : 0);
const starRow = (i: number, name: string, r: string, sub = '') =>
  `<button class="row${sub ? ' two' : ''}" type="button" data-star="${i}" data-f="st${i}" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="cd">${esc(r)}</span></button>`;
const figRow = (j: number) => {
  const f = app.stars.figures[j],
    b = app.stars.figureBox(j);
  return `<button class="row" type="button" data-fig="${j}" data-f="fg${j}" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${esc(f.name)}</span><span class="cd">${num(b.near)} to ${num(b.far)} ly</span></button>`;
};
const backStars = (to = 'stars', t = 'Stars') =>
  `<button class="back" type="button" data-do="${to}" data-f="close">${icon('back')}${esc(t)}</button>`;
const year = (ly: number) => {
  const y = Math.round(new Date().getFullYear() - ly),
    r = ly > 400 ? Math.round(y / 10) * 10 : y;
  return r > 0 ? `${ly > 400 ? 'about ' : ''}${r}` : `about ${num(-r)} BC`;
};
const seenAs = (m: number) =>
  m < 1.5
    ? 'one of the brightest'
    : m < 4
      ? 'easy to see'
      : m < 6
        ? 'visible in a dark sky'
        : m < 10
          ? 'needs binoculars'
          : 'needs a telescope';
const full = (s: System, p: Planet) => (p[0].startsWith(' ') ? s.n + p[0] : p[0]);
const per = (d: number | null) =>
  d === null
    ? 'Not listed'
    : d < 1
      ? `${num(d * 24, 1)} hours`
      : d < 400
        ? `${num(d, d < 10 ? 2 : 1)} days`
        : `${num(d / 365.25, d < 36525 ? 1 : 0)} years`;
const FOUND: Record<string, string> = {
  T: 'by its shadow as it crossed the star',
  R: 'by the wobble it gives the star',
  M: 'by the way its gravity bent light',
  I: 'in a direct photograph',
  V: 'by its pull on another planet’s timing',
  E: 'by shifts in the star’s eclipses',
  A: 'by the star’s motion across the sky',
  B: 'by the light it adds',
  P: 'by the timing of the star’s pulses',
  D: 'by its effect on a disc of gas',
};
function stars(): void {
  const st = app.stars;
  if (!st.ready)
    return swap(
      `${backStars('all', 'Solar System')}<h1>Stars</h1><div class="load"><i style="width:55%"></i></div><p class="quiet">Loading 113,000 stars</p>`,
      'starsload',
    );
  const o = starOf(state.body);
  if (o && o.i < st.count) {
    const s = st.sysOf.get(o.i);
    return s && o.j >= 0 && s.p[o.j] ? planet(s, o.j) : star(o.i, s);
  }
  if (state.body[0] === 'c' && st.figures[+state.body.slice(1)]) return figure(+state.body.slice(1));
  const near = [...st.names.keys()]
      .filter((i) => st.names.get(i)!.proper)
      .sort((a, b) => lyOf(a) - lyOf(b))
      .slice(0, 8),
    bright = [...st.names.keys()]
      .filter((i) => st.names.get(i)!.proper)
      .sort((a, b) => a - b)
      .slice(0, 8),
    note = NOTABLE.map(([n, t]) => ({ s: st.systems.find((q) => q.n === n), t })).filter((x) => x.s && x.s.i > 0),
    figs = allFigs
      ? st.figures
          .map((f, j) => ({ f, j }))
          .sort((a, b) => a.f.name.localeCompare(b.f.name))
          .map((x) => x.j)
      : FAMED.map((n) => st.figures.findIndex((f) => f.name === n)).filter((j) => j >= 0);
  swap(
    `${backStars('all', 'Solar System')}<h1>Stars</h1><div class="three"><div><b>${num(st.count - 1)}</b>stars</div><div><b>${num(st.planets)}</b>known planets</div><div><b id="lynow">${lyText(app.cosmos.lightYears)}</b>from ${app.cosmos.sysI && app.cosmos.sysI < 1e6 ? esc(st.name(app.cosmos.sysI)) : 'the Sun'}</div></div>
  <div class="acts"><button class="btn" type="button" data-do="sights" data-f="sights">Nebulae and more</button></div>
  <p class="quiet" style="margin:10px 0 0">Every star is at its measured distance. Tap one to fly there. The rings are centred on the Sun.</p>
  <div class="scroll"><h2>Worlds around other stars</h2>${note.map(({ s, t }) => starRow(s!.i, st.name(s!.i), `${lyNum(lyOf(s!.i))} ly`, t)).join('')}<h2>Nearest named stars</h2>${near.map((i) => starRow(i, st.name(i), `${lyNum(lyOf(i))} ly`)).join('')}<h2>Brightest from Earth</h2>${bright.map((i) => starRow(i, st.name(i), `${lyNum(lyOf(i))} ly`)).join('')}
  <h2>Constellations in depth</h2><p class="quiet" style="margin:2px 0 4px">Flat from here, but their stars lie at very different distances. See one from the side.</p>${figs.map(figRow).join('')}${allFigs ? '' : '<button class="more" type="button" data-do="allfigs">Show all constellations</button>'}
  <p class="quiet" style="margin:14px 0 26px">The catalogue holds the brighter stars, so it thins out with distance. Space doesn’t. ${num(st.leftOut)} stars whose distance was never measured are left out.</p></div>`,
    'stars',
  );
}
function star(i: number, s?: System): void {
  const st = app.stars,
    ly = lyOf(i),
    m = st.mag(i),
    e = st.names.get(i),
    T = s?.T ?? null,
    sp = (s?.sp || e?.sp || '').replace(/\.+$/, ''),
    R = s?.R ?? null,
    lum = 10 ** (0.4 * (4.85 - st.M[i])),
    con = e?.con ? st.cons[e.con] : '',
    also = st.also(i).slice(0, 3),
    n = s?.p.length ?? 0,
    x = app.cosmos.exo,
    on2 = x.star === i,
    far = s ? Math.max(...s.p.map((p) => p[5] ?? 0)) : 0;
  swap(
    `${backStars()}<h1 class="name">${esc(st.name(i))}</h1>${also.length ? `<p class="sub">Also ${esc(also.join(', '))}</p>` : ''}
  <div class="now"><div><b>${lyNum(ly)} <small>light-years</small></b>from us</div><div><b>${year(ly)}</b>when the light you’d see left it</div></div><div class="acts" style="margin-top:4px">${compareWith(`stars:s${i}`)}</div>
  <div class="scroll">${s ? `<h2>${n === 1 ? 'Its planet' : `Its ${n} planets`} <small>year</small></h2>${s.p.map((p, j) => `<button class="row two" type="button" data-star="${i}" data-pl="${j}" data-f="pl${j}" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${esc(full(s, p))}<small>${esc(kindOfPlanet(p[7]))}</small></span><span class="cd">${per(p[4])}</span></button>`).join('')}${far && far < 0.387 && n > 1 ? `<p class="quiet">All of it would fit inside Mercury’s orbit.</p>` : ''}` : ''}
  <h2>The star</h2><dl><dt>From Earth</dt><dd>${seenAs(m)}</dd><dt>Magnitude</dt><dd>${num(m, 2)}</dd>${con ? `<dt>Constellation</dt><dd>${esc(con)}</dd>` : ''}<dt>Type</dt>${val(sp)}<dt>Temperature</dt><dd>${T ? `${num(T)} K` : `about ${num(Math.round(tempOf(st.ci[i]) / 100) * 100)} K, from its colour`}</dd><dt>Width</dt><dd>${R ? `${num(R, R < 10 ? 2 : 0)} × the Sun` : `about ${num(app.cosmos.radius(i), app.cosmos.radius(i) < 10 ? 1 : 0)} × the Sun`}</dd><dt>Light</dt><dd>${lum < 0.001 ? num(lum, 5) : lum < 1 ? num(lum, 3) : num(lum, lum < 10 ? 1 : 0)} × the Sun</dd>${s && s.ns > 1 ? `<dt>Companions</dt><dd>one of ${s.ns} stars; the others aren’t drawn</dd>` : ''}</dl>
  <p class="quiet" style="margin:14px 0 26px">${s ? `${on2 && x.guessed ? 'Where each planet is on its orbit right now isn’t always known, so some starting points are made up. ' : 'Planets are where their last measured transit puts them now. '}${on2 && x.zone && x.showZone ? 'The green band is the habitable zone: roughly where a world like Earth could keep liquid water. ' : ''}Nobody has seen these surfaces, so how the planets look is imagined. ` : 'No planets are known here yet. '}The star’s face is modelled on the Sun’s, in its own colour.${R ? '' : ' Its width is worked out from brightness and colour.'}</p></div>`,
    'star' + i,
  );
}
function planet(s: System, j: number): void {
  const st = app.stars,
    p = s.p[j],
    z = mild(s),
    a = p[5],
    inZone = z && a && a >= z[0] && a <= z[1] && (p[7] ?? 9) < 2.5,
    r = p[7],
    C = (k: number) => `${num(k)} K, ${num(k - 273)} °C`;
  swap(
    `<button class="back" type="button" data-star="${s.i}" data-f="close">${icon('back')}${esc(st.name(s.i))}</button><h1 class="name">${esc(full(s, p))}</h1><p class="sub">${esc(kindOfPlanet(r))}</p>
  <div class="now"><div><b>${per(p[4])}</b>its year${p[6] === 2 ? ', worked out' : ''}</div><div><b>${a === null ? 'Not listed' : `${num(a, a < 0.1 ? 4 : a < 10 ? 2 : 0)} <small>AU</small>`}</b>${a === null ? 'distance from its star' : `from its star${p[6] === 1 ? ', worked out' : ''}`}</div></div>
  <div class="scroll"><dl><dt>Width</dt><dd>${r === null ? 'Not listed' : p[8] ? `${num(r, 2)} × Earth` : `about ${num(r, r < 10 ? 1 : 0)} × Earth, guessed from its mass`}</dd>${p[9] !== null && p[10] ? `<dt>Mass</dt><dd>${p[10] === 2 ? 'at least ' : ''}${num(p[9], p[9] < 10 ? 2 : 0)} × Earth</dd>` : ''}${p[11] !== null ? `<dt>${p[2] === 'I' ? 'Temperature' : 'Warmth from its star'}</dt><dd>${C(p[11])}</dd>` : ''}<dt>Found</dt><dd>${p[1]}</dd><dt>How</dt><dd>${FOUND[p[2]] ?? 'Not listed'}</dd><dt>By</dt><dd>${esc(st.facilities[p[3]] ?? 'Not listed')}</dd><dt>Distance</dt><dd>${lyNum(lyOf(s.i))} light-years</dd></dl>
  <p class="quiet" style="margin:14px 0 26px">${inZone ? 'It gets roughly the light an Earth-like world would need for liquid water. Whether it has air or water isn’t known. ' : ''}${p[12] !== null ? 'It is drawn where its last measured transit puts it now. ' : 'Where it is on its orbit right now isn’t known, so its starting point is made up. '}${a === null ? 'Its distance isn’t listed, so the size of its orbit is a guess. ' : ''}1 AU is Earth’s distance from the Sun. No picture of its surface exists, so its look is imagined.${p[8] ? '' : ' Its size is a guess too.'}</p></div>`,
    'planet' + s.i + '-' + j,
  );
}
function figure(j: number): void {
  const st = app.stars,
    f = st.figures[j],
    b = st.figureBox(j),
    S = f.stars.filter((i) => st.names.has(i)).sort((x, y) => lyOf(x) - lyOf(y));
  swap(
    `${backStars()}<h1 class="name">${esc(f.name)}</h1><p class="sub">From Earth its stars look side by side. The nearest is ${num(b.near)} light-years away and the farthest ${num(b.far)}.</p><div class="acts"><button class="btn main" type="button" data-do="all">See it from home</button></div>
  <div class="scroll"><h2>Its stars <small>light-years</small></h2>${S.map((i) => starRow(i, st.name(i), lyNum(lyOf(i)))).join('')}<p class="quiet" style="margin:14px 0 26px">Turn the view to watch the figure fall apart and come back together. Distances beyond about a thousand light-years are uncertain.</p></div>`,
    'fig' + j,
  );
}

// ---------- galaxies ----------
/** A distance in words: "2.45 million light-years". */
export const lyLong = (v: number, unit = 'light-years') =>
  (v < 1e6
    ? `${num(v < 1e5 ? Math.round(v / 10) * 10 : Math.round(v / 1000) * 1000)}`
    : v < 1e9
      ? `${num(v / 1e6, v < 1e7 ? 2 : v < 1e8 ? 1 : 0)} million`
      : `${num(v / 1e9, 2)} billion`) + (unit ? ' ' + unit : '');
const NEARBY = ['NGC 224', 'NGC 598', 'ESO 56-115', 'NGC 292'],
  FAMOUS = [
    'NGC 5194',
    'NGC 5457',
    'NGC 4594',
    'NGC 3031',
    'NGC 3034',
    'NGC 5236',
    'NGC 5128',
    'NGC 4486',
    'NGC 1300',
    'NGC 1365',
    'NGC 4321',
    'NGC 1232',
    'NGC 6744',
    'NGC 891',
    'NGC 4565',
  ],
  GROUPS2: [string, string][] = [
    ['Virgo Cluster', 'NGC 4486'],
    ['Fornax Cluster', 'NGC 1399'],
    ['Perseus Cluster', 'NGC 1275'],
    ['Coma Cluster', 'NGC 4889'],
  ];
const galId = (n: string) =>
  n === 'ESO 56-115' ? app.gal.list.findIndex((g) => g.c === 'Large Magellanic Cloud') : app.gal.id(n);
const galRow = (i: number, name = app.gal.name(i), sub = '') =>
  `<button class="row${sub ? ' two' : ''}" type="button" data-gal="${i}" data-f="gx${i}" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="cd">${lyLong(app.gal.ly(i), 'ly')}</span></button>`;
export const doRow = (k: string, name: string, r: string, sub = '') =>
  `<button class="row${sub ? ' two' : ''}" type="button" data-do="${k}" data-f="do${k}" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="cd">${esc(r)}</span></button>`;
function galaxies(): void {
  const g = app.gal,
    b = state.body;
  if (!g.ready)
    return swap(
      `${backStars()}<h1>Galaxies</h1><div class="load"><i style="width:55%"></i></div><p class="quiet">Loading 46,000 galaxies</p>`,
      'galload',
    );
  if (b === 'sights') return sights();
  if (b === 'all') return everything();
  if (/^w\d+$/.test(b) && app.won.list[+b.slice(1)]) return sight(+b.slice(1));
  if (b === 'mw') return milky();
  if (b === 'hole') return hole();
  if (b.startsWith('hole:') && SSTARS[+b.slice(5)]) return orbiter(+b.slice(5));
  if (b[0] === 'g' && g.list[+b.slice(1)]) return galaxy(+b.slice(1));
  const has = (l: string[]) => l.map(galId).filter((i) => i >= 0);
  swap(
    `${backStars()}<h1>Galaxies</h1><div class="now"><div><b>${num(g.count)}</b>galaxies</div><div><b id="lynow">${lyLong(app.cosmos.lightYears, '')}</b>light-years from <span id="lyof">${esc(hub())}</span></div></div>
  <p class="quiet" style="margin:10px 0 0">Every dot is a real galaxy, placed at its distance. ${num(g.named)} of them have a page: tap one to fly there.</p><div class="acts"><button class="btn" type="button" data-do="local" data-f="local">Nearby</button><button class="btn" type="button" data-do="galaxies" data-f="allg">Farther</button><button class="btn" type="button" data-do="everything" data-f="all">Everything</button></div>
  <div class="scroll"><h2>Home</h2>${doRow('milky', 'Milky Way', 'you are here')}${doRow('hole', 'Sagittarius A*', '26,996 ly', 'the black hole at its centre')}${doRow('sights', 'Nebulae, clusters and records', '')}<h2>Nearest large galaxies</h2>${has(
    NEARBY,
  )
    .map((i) => galRow(i))
    .join('')}<h2>Well known</h2>${has(FAMOUS)
    .map((i) => galRow(i))
    .join('')}<h2>Clusters of galaxies</h2>${GROUPS2.map(([t, n]) => {
    const i = galId(n);
    return i < 0 ? '' : galRow(i, t, `around ${g.list[i].m ? g.list[i].m.replace('M ', 'Messier ') : g.name(i)}`);
  }).join('')}
  <p class="quiet" style="margin:14px 0 26px">Most distances come from how fast each galaxy moves away, which blurs crowded clusters into streaks that point at us. The two empty wedges are where the Milky Way’s own dust hides what lies behind. ${num(g.leftOut)} catalogued galaxies with no usable distance are left out.</p></div>`,
    'galaxies',
  );
}
const hub = () => (app.cosmos.sysI >= 1e6 && app.cosmos.sysI < 2e6 ? app.gal.name(app.cosmos.sysI - 1e6) : 'home');
function milky(): void {
  const g = app.gal,
    near = g.list
      .filter((x) => x.host === 'mw' || x.host === 'lmc' || x.c === 'Large Magellanic Cloud' || x.c === 'Small Magellanic Cloud')
      .sort((a, b) => (a.mag ?? 99) - (b.mag ?? 99));
  swap(
    `${backStars('galaxies', 'Galaxies')}<h1 class="name">Milky Way</h1><p class="sub">Our own galaxy, from outside</p><div class="acts"><button class="btn main" type="button" data-do="hole" data-f="hole">Visit its black hole</button><button class="btn" type="button" data-do="sights" data-f="sights">Nebulae and clusters</button></div>
  <div class="scroll"><dl><dt>Kind</dt><dd>Barred spiral</dd><dt>Width</dt><dd>about 100,000 light-years</dd><dt>Stars</dt><dd>100 to 400 billion</dd><dt>The Sun’s place</dt><dd>${num(26996)} light-years from the centre</dd></dl>
  <h2>Small galaxies around it <small>${near.length} known here</small></h2>${near
    .slice(0, allNear ? 99 : 8)
    .map((x) => galRow(x.i))
    .join(
      '',
    )}${allNear || near.length <= 8 ? '' : '<button class="more" type="button" data-do="allnear">Show all of them</button>'}
  <p class="quiet" style="margin:14px 0 26px">Nobody has seen it from here. The arms follow distances measured to star-forming clouds on our side of the centre; the far side is carried on from those. The clumps, dust and single stars are made up. The ${num(g.globulars.length)} star clusters around it are real and in their true places.</p></div>`,
    'mw',
  );
}
let allNear = false;
// ---------- nebulae, clusters, neutron stars, quasars and the far universe ----------
const wLy = (s: Site) => (s.ly < 1e4 ? `${num(Math.round(s.ly / 10) * 10)} ly` : lyLong(s.ly, 'ly')),
  W = (id: string) => app.won.list[app.won.id(id)];
const wRow = (s: Site | undefined, name = s?.n ?? '', right = s ? wLy(s) : '', sub = '') =>
  s
    ? `<button class="row${sub ? ' two' : ''}" type="button" data-w="${app.won.list.indexOf(s)}" data-f="wx${s.id}" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="cd">${esc(right)}</span></button>`
    : '';
const RECORDS: [string, string, string][] = [
  ['heaviest', 'Densest thing there is', 'a neutron star'],
  ['fastest', 'Fastest spinning star', '716 turns a second'],
  ['magnetar', 'Most magnetic', 'a magnetar'],
  ['gaiabh1', 'Nearest black hole', '1,560 ly'],
  ['ton618', 'One of the heaviest black holes', '40 billion Suns'],
  ['j0529', 'Most luminous object', 'a quasar'],
  ['3c273', 'Brightest quasar in our sky', '3C 273'],
  ['rcw86', 'Oldest supernova on record', 'year 185'],
  ['sn1987a', 'Nearest supernova in 400 years', '1987'],
  ['earendel', 'Farthest single star', 'Earendel'],
  ['momz14', 'Farthest galaxy', 'MoM-z14'],
  ['hercbor', 'Largest structure, if real', '10 billion ly wide'],
];
function sights(): void {
  const w = app.won,
    by = (k: string) => w.list.filter((s) => k.includes(s.k)).sort((a, b) => a.ly - b.ly),
    sec = (t: string, k: string, small = '') =>
      `<h2>${t}${small ? ` <small>${small}</small>` : ''}</h2>${by(k)
        .map((s) => wRow(s))
        .join('')}`;
  if (!w.ready)
    return swap(`${backStars()}<h1>Nebulae and more</h1><div class="load"><i style="width:55%"></i></div>`, 'sightload');
  swap(
    `${backStars()}<h1>Nebulae and more</h1><p class="quiet" style="margin:10px 0 0">Tap one to fly there. Each sits at its real place and distance. The dots around you are ${num(w.count.open)} star clusters.</p>
  <div class="scroll"><h2>Records</h2>${RECORDS.map(([i, n, r]) => wRow(W(i), n, r)).join('')}${sec('Glowing clouds', 'c', 'most are where stars are born')}${sec('Stars that faded away', 's')}${sec('Stars that exploded', 'x')}${sec('Star clusters', 'og')}${sec('Neutron stars', 'p')}${sec('Black holes', 'h')}${sec('Quasars', 'q')}${sec('From the early universe', 'be')}<p class="quiet" style="margin:14px 0 26px">Distances to nebulae are often uncertain by a fifth or more. Clusters and pulsars have a switch in View options, in the menu at the top right.</p></div>`,
    'sights',
  );
}
/** Width on our sky, against the full Moon's 31 arcminutes. */
const moons = (am: number) => {
  const k = am / 31.1;
  return k >= 1.5
    ? `as wide as ${num(k, k < 3 ? 1 : 0)} full Moons`
    : k >= 0.75
      ? 'about as wide as the full Moon'
      : k >= 0.02
        ? `${num(Math.round(1 / k))} would fit across the full Moon`
        : 'far too small to see without a large telescope';
};
const turns = (P: number) => (P < 1 ? `${num(1 / P, P > 0.1 ? 1 : 0)} times a second` : `once every ${num(P, 1)} seconds`);
const wide2 = (km: number) =>
  km < 1e6
    ? `${num(Math.round(km))} km`
    : km / 1.495978707e8 > 1
      ? `${num(km / 1.495978707e8, 0)} times the distance from the Earth to the Sun`
      : `${num(km / 1e6, 1)} million km`;
function sight(i: number): void {
  const s = app.won.list[i],
    kin = app.won.list.filter((x) => x.part === s.id || x.id === s.part),
    far = s.z !== undefined,
    big = s.k === 'w' || s.k === 'v',
    back = s.ly < 2.5e5 ? backStars('sights', 'Nebulae and more') : backStars('galaxies', 'Galaxies'),
    row = (a: string, b: string) => `<dt>${a}</dt><dd>${b}</dd>`;
  let d = '',
    q = '';
  if ('csx'.includes(s.k)) {
    const span2 = 2 * s.r! * ('sx'.includes(s.k) && s.e ? s.e : 1);
    d =
      row(s.pic ? 'Picture covers' : 'Width', `${num(s.pic ? 2 * s.r! : span2, s.r! < 5 ? 1 : 0)} light-years`) +
      row('In our sky', moons((Math.atan((s.pic ? s.r! : span2 / 2) / s.ly) * 2 * 180 * 60) / Math.PI));
    q = s.pic
      ? `Drawn from a photograph by ${esc(s.who!)} (${s.lic === 'NASA' ? 'NASA image library' : esc(s.lic!)}). From our side it matches the picture${s.lic === 'NASA' ? ', which may not have north at the top' : ''}. Its other sides can’t be seen from the Earth, so it is drawn much the same all round. The depth of each star is made up.`
      : 'No picture with clear rights was found, so it is only a glow of the right size.';
  } else if (s.k === 'o' || s.k === 'g') {
    d = row(
      'Width',
      `${s.k === 'g' ? 'half its light comes from the middle' : 'about'} ${num(s.r! > 100 ? Math.round(s.r! / 5) * 10 : Math.round(2 * s.r!))} light-years`,
    );
    q = 'The place, distance and size are measured. The single stars are made up to match.';
  } else if (s.k === 'p') {
    const k = app.won.slow(i);
    d =
      row('Width', 'about 24 km, typical for its kind') +
      row('Weighs', s.m ? `${num(s.m, 2)} Suns` : 'about 1.4 Suns, typical for its kind') +
      row('Turns', turns(s.P!)) +
      row('One teaspoon', 'would weigh over 5 billion tonnes');
    q = `Nothing we know of is denser and still made of matter; squeeze it further and it becomes a black hole. ${k > 1 ? `It is shown turning ${num(k)} times slower than it does.` : 'It turns here at its true speed.'} The look of the star, its beams and its magnetic lines are a drawing: no telescope can see them.`;
  } else if (s.k === 'h') {
    d = row('Weighs', `${num(s.m!, 1)} Suns`) + row('Width', wide2(2 * 2.95325 * s.m!));
    q = `Its size and the way it bends light follow from its measured weight. ${s.gas ? 'The gas around it is a model, moving far slower than in life.' : 'There is no glowing gas, so all you see is the dark patch and the bent light of stars behind it.'} The stars behind are made up.`;
  } else if (big) {
    d = row('Width', `about ${lyLong(2 * s.r!)}`) + row('Certainty', s.sure ? 'well mapped' : 'disputed');
    q = 'The name marks the middle. A structure like this has no sharp edge.';
  } else {
    d =
      (s.m ? row('Black hole', `${num(s.m / 1e9, 1)} billion Suns`) + row('Its width', wide2(2 * 2.95325 * s.m)) : '') +
      row('Redshift', num(s.z!, s.z! < 1 ? 3 : 2));
    q = s.m
      ? 'The black hole’s size follows from its weight. The glowing gas is a model.'
      : 'From here it is only a point of light, so that is how it is drawn.';
  }
  swap(
    `${back}<h1 class="name">${esc(s.n)}</h1><p class="sub">${esc(s.k === 'e' && s.id === 'earendel' ? 'Star' : s.k === 'e' ? 'Galaxy' : s.id.endsWith('wall') || s.id === 'hercbor' ? 'Wall of galaxies' : s.id === 'hugelqg' ? 'Group of quasars' : s.id === 'giantarc' ? 'Arc of galaxies' : KIND[s.k as SiteKind])}${s.a ? `, also ${esc(s.a)}` : ''}</p>
  <div class="now"><div><b>${lyLong(s.ly, '')}</b>light-years from us${far ? ' today' : ''}</div><div><b>${lyLong(far ? s.back! : s.ly, '')}</b>years ago, ${far ? 'its light set out' : 'the light we see now left it'}</div></div>
  <div class="scroll"><p style="margin:12px 0 4px">${esc(s.t)}</p><dl>${d}</dl>${kin.length ? `<h2>${s.part ? 'Part of' : 'Closer look'}</h2>${kin.map((x) => wRow(x)).join('')}` : ''}<p class="quiet" style="margin:14px 0 26px">${q}${far && !big ? ' It has moved away while its light travelled, so it is farther than the light’s age suggests.' : ''}</p></div>`,
    'sight' + i,
  );
}
function everything(): void {
  const w = app.won,
    by = (k: string) => w.list.filter((s) => k.includes(s.k)).sort((a, b) => a.ly - b.ly);
  swap(
    `${backStars('galaxies', 'Galaxies')}<h1>Everything we can see</h1><div class="now"><div><b>${num(EDGE, 0)} billion</b>light-years to the edge</div><div><b>${w.web ? num(w.web + app.gal.count) : '…'}</b>galaxies and quasars drawn</div></div>
  <p class="quiet" style="margin:10px 0 0">Farther out means further back in time. The glowing shell is the oldest light there is, from 380,000 years after the Big Bang, with the pattern the Planck satellite measured. Its matter is now ${num(OLDEST, 0)} billion light-years away.</p>
  <div class="scroll"><h2>Farthest seen</h2>${by('be')
    .reverse()
    .map((s) => wRow(s))
    .join('')}<h2>Quasars</h2>${by('q')
    .map((s) => wRow(s))
    .join('')}<h2>Largest structures</h2>${by('w')
    .map((s) => wRow(s, s.n, s.sure ? wLy(s) : 'disputed'))
    .join('')}<h2>Voids</h2>${by('v')
    .map((s) => wRow(s))
    .join('')}<h2>Colliding clusters</h2>${by('u')
    .map((s) => wRow(s))
    .join('')}
  <p class="quiet" style="margin:14px 0 26px">The edge isn’t a wall. It is how far light has had time to come, so everyone everywhere has their own, with themselves in the middle. Space goes on beyond it, but nobody can see how far. The galaxies form fans because the DESI survey has mapped only part of the sky, and what is drawn is a sample of its first year. All distances are for today.</p></div>`,
    'all',
  );
}
const au = (units: number) => {
  const a = units * RS_AU;
  return `${num(a, a < 10 ? 1 : 0)} AU`;
};
const dayOf = (yr: number) => new Date((yr - 2000) * 31557600000 + 946728000000);
function hole(): void {
  const L = SSTARS.map((s, i) => ({ s, i })).sort((a, b) => a.s.P - b.s.P);
  swap(
    `${backStars('milky', 'Milky Way')}<h1 class="name">Sagittarius A*</h1><p class="sub">The black hole at the centre of the Milky Way</p><div class="now"><div><b>4.3 <small>million Suns</small></b>its mass</div><div><b>26,996 <small>light-years</small></b>from us</div></div>
  <div class="acts"><button class="btn" type="button" data-do="hole" data-f="hole1">The hole</button><button class="btn" type="button" data-do="holestars" data-f="hole2">Stars around it</button></div>
  <div class="scroll"><dl><dt>Width</dt><dd>${num((2 * RS_KM) / 1e6, 1)} million km, or ${num((2 * RS_KM) / 1391400, 0)} Suns side by side</dd><dt>Its dark patch</dt><dd>${num((RS_KM * 2.598 * 2) / 1e6, 0)} million km across, because it bends light around itself</dd><dt>Gas close in</dt><dd>goes round in about half an hour</dd></dl>
  <h2>Stars that circle it <small>one lap</small></h2>${L.map(({ s, i }) => `<button class="row" type="button" data-orb="${i}" data-f="ob${i}" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${s.n}</span><span class="cd">${num(s.P, s.P < 100 ? 1 : 0)} years</span></button>`).join('')}
  <p class="quiet" style="margin:14px 0 26px">These stars are where they are at the time on the clock, on orbits measured over thirty years. They are how the hole was found and weighed. Light is bent here by Einstein’s equations for a hole that doesn’t spin. The glow is modelled on the Event Horizon Telescope’s 2022 picture, taken in radio waves, so its colour is chosen. The crowd of stars behind is made up.</p></div>`,
    'hole',
  );
}
function orbiter(i: number): void {
  const s = SSTARS[i],
    yr = yearOf(state.time),
    k = Math.round((yr - s.T) / s.P),
    T = s.T + k * s.P,
    rp = s.a * (1 - s.e),
    GM = 0.5 * 299792.458 ** 2,
    vp = Math.sqrt((GM / rp) * (1 + s.e)),
    d = dayOf(T),
    when2 = s.P > 200 ? `about ${Math.round(T)}` : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  swap(
    `${backStars('holestars', 'Sagittarius A*')}<h1 class="name">${s.n}</h1><p class="sub">A star circling the black hole</p><div class="now" id="dnow">${orbNow(i)}</div>
  <div class="scroll"><dl><dt>One lap</dt><dd>${num(s.P, s.P < 100 ? 1 : 0)} years</dd><dt>Closest approach</dt><dd>${au(rp)}, ${T < yr ? 'last' : 'next'} in ${esc(when2)}</dd><dt>Speed then</dt><dd>${num(Math.round(vp / 10) * 10)} km/s, ${num((vp / 299792.458) * 100, 1)}% of the speed of light</dd><dt>Farthest</dt><dd>${au(s.a * (1 + s.e))}</dd></dl>
  <p class="quiet" style="margin:14px 0 26px">Speed the clock up to 30 days a second to watch it swing round. 1 AU is Earth’s distance from the Sun; Neptune is 30 AU out. Orbit from ${s.n === 'S2' ? 'the GRAVITY Collaboration, 2019' : s.n === 'S301' ? 'Abd El Dayem and others, 2026, the likelier of two fits' : 'Gillessen and others, 2017'}.</p></div>`,
    'orb' + i,
  );
}
const orbNow = (i: number) => {
  const f = sNow(SSTARS[i], yearOf(state.time));
  return `<div><b>${num(f.r * RS_AU, 0)} <small>AU</small></b>from the hole</div><div><b>${num(Math.round(f.v))} <small>km/s</small></b>its speed</div>`;
};
function galaxy(i: number): void {
  const G = app.gal,
    g = G.list[i],
    ly = G.ly(i),
    ph = G.photo(i),
    tilt = G.tilt(i),
    con = g.con ? (app.stars.cons[g.con.replace(/^Se\d$/, 'Ser')] ?? '') : '',
    also = [...new Set([g.c, g.m.replace('M ', 'Messier '), g.n, ...g.also.split(', ')])]
      .filter((x) => x && x !== G.name(i))
      .slice(0, 3),
    err = g.err ? `, give or take ${Math.max(1, Math.round(g.err * 100))}%` : '',
    plain3 = g.k === 0 || g.k === 8;
  const how = ph
    ? `Drawn from a photograph by ${esc(ph[1])} (${esc(ph[2])}), turned using its measured tilt, so it looks right from our side. Its thickness and its fine grain of stars are modelled.`
    : g.n === 'NGC 224'
      ? 'Drawn from what is known of it: its size, its tilt, and the ring where most of its young stars lie. The finer detail is made up.'
      : plain3
        ? `${g.k === 8 ? 'Its shape isn’t listed, so it is drawn as a soft cloud.' : 'Drawn as a smooth ball of old stars, with its measured outline.'}`
        : `No photograph is used here. It is drawn from its type${tilt === null ? '; its tilt was never measured, so that is a guess' : ', its size and its tilt'}. The pattern itself is made up.`;
  swap(
    `${backStars('galaxies', 'Galaxies')}<h1 class="name">${esc(G.name(i))}</h1>${also.length ? `<p class="sub">Also ${esc(also.join(', '))}</p>` : ''}<div class="now"><div><b>${lyLong(ly, '')}</b>light-years from us</div><div><b>${lyLong(ly, '')}</b>years ago, the light we see now left it</div></div>
  <div class="scroll"><dl><dt>Kind</dt><dd>${g.dw ? 'Dwarf galaxy' : g.k === 8 ? 'Not listed' : `${KINDS[g.k]}${g.t ? `, type ${esc(g.t)}` : ''}`}</dd><dt>Width</dt><dd>${g.R ? `about ${lyLong(2 * g.R)}` : 'Not listed'}</dd>${tilt !== null ? `<dt>Tilt</dt><dd>${Math.round(tilt)}° from face-on</dd>` : ''}<dt>Magnitude</dt><dd>${g.mag === null ? 'Not listed' : `${num(g.mag, 1)}, ${seenAs(g.mag)}`}</dd>${con ? `<dt>Constellation</dt><dd>${esc(con)}</dd>` : ''}<dt>Distance</dt><dd>${g.how === 'm' ? `measured${err}` : g.how === 'g' ? `measured for the group it is in${err}` : g.how === 'c' ? `taken from the Virgo Cluster, which it belongs to${err}` : `worked out from how fast it moves away${err}`}</dd></dl>
  <p class="quiet" style="margin:14px 0 26px">${how}${tilt !== null && !plain3 && tilt > 15 && g.n !== 'NGC 224' ? ' Which edge is nearer to us isn’t listed, so it may lean the other way.' : ''}</p></div>`,
    'gal' + i,
  );
}

// ---------- wiring ----------
export function draw(): void {
  if (arriving() || aboutPage()) return;
  if (state.view === 'galaxies') return galaxies();
  if (state.view === 'stars') return stars();
  if (state.view === 'deep') return space();
  if (state.selected >= 0) return detail();
  if (page === 'filters' && app.phase === 'ready') return filters();
  main();
}
let said = '';
function tick(): void {
  const w = $('when');
  if (w && w.textContent !== when()) w.textContent = when();
  if (state.view === 'galaxies') {
    const n = $('lynow');
    if (n) {
      n.textContent = lyLong(app.cosmos.lightYears, '');
      const o = $('lyof');
      if (o && o.textContent !== hub()) o.textContent = hub();
    }
    const m = $('dnow');
    if (m && state.body.startsWith('hole:')) m.innerHTML = orbNow(+state.body.slice(5));
    return;
  }
  if (state.view === 'stars') {
    const n = $('lynow');
    if (n) n.textContent = lyText(app.cosmos.lightYears);
    return;
  }
  if (state.view === 'deep') {
    const n = $('dnow');
    if (n && state.body) {
      n.innerHTML = deepNow(state.body);
    }
    const g = $('gap');
    if (g) g.innerHTML = gap();
    return;
  }
  if (state.selected >= 0) return tickDetail();
  if (page === 'filters' || app.phase !== 'ready' || !$('rows')) return;
  if (!$('ca')) return;
  $('ca').textContent = num(current.a.length);
  $('cb').textContent = num(current.b.length);
  const r = $('rows');
  if (r.querySelector(':is(button, a):active')) return;
  const f = r.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.f : '',
    h = rows();
  if (r.dataset.h !== h) {
    const kept = fill(r, h);
    r.dataset.h = h;
    if (f && !kept) (r.querySelector(`[data-f="${CSS.escape(f)}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
  }
  const s = `${state.scope}${scopeName()}`;
  if (!app.partial && s !== said) {
    said = s;
    $('live').textContent =
      `${current.a.length} satellites ${state.scope === 'place' ? 'in range of' : 'directly above'} ${scopeName()}`;
  }
}
async function useGeo(): Promise<void> {
  const e = $('geoerr');
  if (e) e.textContent = 'Asking your device where you are.';
  try {
    const p = await locate();
    setPlace({ ...p, name: 'you' });
  } catch (x) {
    const no = (x as Error).message === 'blocked'; // anything else may work the next time
    if (no) app.geoAllowed = false;
    draw();
    const q = $('geoerr');
    if (q)
      q.textContent = `${no ? 'Your location isn’t available here.' : 'Your device didn’t find your location. Try again.'} ${no ? 'Search' : 'You can also search'} for your city, or tap your spot on the globe.`;
  }
}

export function initPanel(): void {
  on('scope', () => {
    shown = 40;
    showNext = 6;
    page = 'main';
  });
  on(['data', 'scope', 'filters', 'selection', 'view'], draw);
  on('time', tick);
  on('members', () => {
    if (page === 'main') tick();
  });
  on('progress', () => {
    const b = view().querySelector('.load i') as HTMLElement | null;
    if (b) b.style.width = `${Math.min(96, (app.bytes / 2.6e6) * 100)}%`;
    if ($('loadt')) $('loadt').textContent = loadText();
  });
  let passOf = state.selected;
  on('selection', () => {
    if (state.selected === passOf) return; // only news about the same one
    passOf = state.selected;
    passText = '';
  });
  const v = view();
  v.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
    if (!t) return;
    const d = t.dataset;
    if (d.about !== undefined) return aboutClick(d.about);
    if (d.sat) return select(+d.sat);
    if (d.body) return void toDeep(d.body);
    if (d.cal) return toCalendar([toSee()![+d.cal]]);
    if (d.planet) return lookAt(d.planet);
    if (d.tab) {
      state.tab = +d.tab as 0 | 1;
      shown = 40;
      return draw();
    }
    if (d.opt) {
      toggle(d.opt);
      return applyFilters();
    }
    if (d.gal) return void openGalaxy(+d.gal);
    if (d.w) return void openSight(+d.w);
    if (d.orb) return void openOrbiter(+d.orb);
    if (d.star) return void openStar(+d.star, d.pl ? +d.pl : -1);
    if (d.fig) return void openFigure(+d.fig);
    if (d.tour) return startTour(d.tour);
    if (d.pair) return choose(+d.pair as 0 | 1);
    if (d.chip) {
      const f = state.filters,
        k = d.chip;
      if (k === 'x') f.hideStarlink = false;
      else if (k === 'a') f.alt = [0, 1000];
      else if (k === 'y') f.year = [...YEAR];
      else toggle(k);
      return applyFilters();
    }
    switch (d.do) {
      case 'whole':
        return setWhole();
      case 'live':
        return goLive();
      case 'near':
        return void toEarth();
      case 'sats':
        setSatellites(true);
        keep('satellites', true);
        return void toEarth();
      case 'stars':
        return void toStars();
      case 'galaxies':
        return void toGalaxies();
      case 'sights':
        return void toSights();
      case 'everything':
        return void toEverything();
      case 'local':
        return void toGalaxies(true);
      case 'milky':
        return void toMilkyWay();
      case 'hole':
        return void toHole();
      case 'holestars':
        return void toHole(true);
      case 'allnear':
        allNear = true;
        return draw();
      case 'allfigs':
        allFigs = true;
        return draw();
      case 'country':
        return state.country ? setCountry(state.country) : openSearch('country');
      case 'place':
        return aboveMe();
      case 'planets':
      case 'trains':
        return aboveMe(d.do);
      case 'clouds':
        keep('clouds', !choices().clouds);
        return draw();
      case 'compare': {
        const [view, body] = (d.id ?? '').split(':');
        setPair([body ? ({ view, body } as Parameters<typeof setPair>[0][0]) : null, null]);
        return void toPair();
      }
      case 'station':
        return toStation();
      case 'train': {
        const t = trainsNow()[0];
        return void (t && select(t.mid.i, true));
      }
      case 'pick':
        return openSearch(state.scope === 'place' ? 'city' : 'country');
      case 'geo':
        return void useGeo();
      case 'city':
        return openSearch('city');
      case 'star':
        state.filters.hideStarlink = !state.filters.hideStarlink;
        return applyFilters();
      case 'filters':
        page = 'filters';
        if (innerWidth < 761) sheetTo('full');
        return draw();
      case 'unfilter':
        page = 'main';
        if (innerWidth < 761) sheetTo('half');
        return draw();
      case 'clear':
        state.filters = noFilters();
        return applyFilters();
      case 'more':
        shown += 60;
        return draw();
      case 'morenext':
        showNext += 30;
        return draw();
      case 'owners':
        ownersOpen = true;
        return draw();
      case 'close':
        return select(-1);
      case 'follow':
        return setFollow(!state.follow);
      case 'pass':
        return void pass();
      case 'tosee':
        if (state.selected >= 0) select(-1);
        state.tonight = '';
        if (state.scope !== 'place') setPlace(state.place);
        state.tab = 1;
        return draw();
      case 'flyby': {
        const p = app.visits.passOf(d.id!);
        return void (p && tellMore(addToCalendar(title(p).name, [flybyEntry(p, SITE)], SITE, 'overhead-asteroid.ics')));
      }
      case 'calall':
        return toCalendar(toSee()!);
      case 'look':
        if (state.tonight && !state.live) goLive();
        lookUp(app.globe.mode !== 'sky');
        if (innerWidth < 761) sheetTo(app.globe.mode === 'sky' ? 'peek' : 'half');
        return draw();
      case 'about':
        return openAbout();
      case 'retry':
        return void fetchOrbits();
      case 'earth':
        return void toEarth();
      case 'all':
        return wholeSystem();
      case 'watch':
        return watch();
      case 'fly':
        return void watchTrip();
      case 'lander':
      case 'orbit':
        toLander();
        return void (innerWidth < 761 && sheetTo('peek'));
      case 'path':
        return void toPath();
      case 'drive':
        watchDrive();
        return void (innerWidth < 761 && sheetTo('peek'));
      case 'touchdown':
        return toTouchdown();
      case 'body':
        return void toDeep(d.id!);
    }
  });
  v.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'rng') {
      const n = +t.value;
      $('rngo').textContent = state.scope === 'place' ? `${n}°` : `${num(n)} km`;
      return setRange(n);
    }
    if (t.id === 'ownq') {
      ownerQ = t.value;
      return filters();
    }
    const f = state.filters,
      n = +t.value;
    switch (t.dataset.r) {
      case 'a0':
        f.alt[0] = Math.min(n, f.alt[1] - 20);
        break;
      case 'a1':
        f.alt[1] = Math.max(n, f.alt[0] + 20);
        break;
      case 'y0':
        f.year[0] = Math.min(n, f.year[1]);
        break;
      case 'y1':
        f.year[1] = Math.max(n, f.year[0]);
        break;
      default:
        return;
    }
    applyFilters();
  });
}
/** A tap on the globe with nothing under it: choose the country, or the spot. */
export function tapGround(lat: number, lon: number): void {
  if (state.scope === 'place' && !state.place) return setPlace({ lat, lon, name: nearestCity(lat, lon) || 'this spot' });
  if (state.scope === 'place') return;
  const c = app.countries.find((k) => k.name === over(lat, lon));
  if (c && (c.a3 !== state.country || state.scope !== 'country')) setCountry(c.a3);
  else if (!c) toast('That’s open water. Tap a country.');
}
