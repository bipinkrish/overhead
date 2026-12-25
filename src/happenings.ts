/** Pages about what there is to see from the ground: showers of meteors, eclipses, aurora, launches, and what that light may have been. */
import { MoonPhase } from 'astronomy-engine';
import { aboveMe, app, lookUp, on, over, replay, scopeName, select, setAurora, setTime, toast, saveSoon } from './app.ts';
import { compass, sunElevation } from './astro.ts';
import { loadStorms, near, needs, towards, type Storm } from './aurora.ts';
import { addToCalendar, type Entry } from './calendar.ts';
import { loadLaunches, type Launch } from './data.ts';
import { $, esc, icon, num, span } from './dom.ts';
import { eclipseEntry, eclipses, seenFrom, share, strip, title, track, type Eclipse, type Seen } from './eclipses.ts';
import { coming, launchEntry, whenOf } from './launches.ts';
import { about, bestNight, radiant, showerEntry, showers, type Best, type Coming } from './meteors.ts';
import { EMBED } from './embed.ts';
import { SITE } from './pages.ts';
import {
  askPlace,
  clockOf,
  cover,
  fromPlace,
  cloudAsk,
  cloudAt,
  doRow,
  draw,
  farAway,
  foldRow,
  hourOf,
  swap,
  tellMore,
  tonightHead,
  outings,
} from './panel.ts';
import { savePicture } from './picture.ts';
import { bright, falling, maybes, type How, type Maybe } from './seen.ts';
import { phone, sheetTo } from './sheet.ts';
import { state, type Page } from './state.ts';
import { SKIES, REACH, around, darker, skyMap, skyOf, valueAt, type Spot } from './dark.ts';
import { BRIGHT, brightness, night, tonight, where } from './tonight.ts';
import { verdict } from './verdict.ts';
import { TOURS } from './tours.ts';

const DAY = 864e5,
  dayOf = (t: number) =>
    new Date(t).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      ...(Math.abs(t - Date.now()) > 300 * DAY ? { year: 'numeric' } : {}),
    }),
  list = (n: string[]) => (n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : (n[0] ?? '')),
  /** Your own place is "you"; any other goes by its name. */
  from = () => (state.place!.name === 'you' ? 'you' : scopeName()),
  zone = () => (state.place && farAway() ? '<p class="quiet">Times are in your own time zone.</p>' : ''),
  /** The forecast as a sentence, if there is one. */
  said = (t: number) => cloudAt(t) && ` Forecast: ${cloudAt(t).toLowerCase()}.`,
  spinner = '<div class="load"><i style="width:60%"></i></div><p class="quiet">Loading</p>';
const fold = (page: string, id: string, name: string, lines: string[], when: string, more: () => string) =>
  foldRow(
    `data-open="${esc(id)}" data-f="${page}${esc(id)}"`,
    'two planet',
    `${esc(name)}${lines.map((l) => `<small>${esc(l)}</small>`).join('')}`,
    esc(when),
    open === id,
    more,
  );
const act = (go: string, ic: string, name: string, main = false) =>
  `<button class="btn${main ? ' main' : ''}" type="button" data-go="${go}" data-f="go${go}">${icon(ic)}${name}</button>`;
/** The row that is open on the page on show. A page starts with its first one open; NONE means someone closed it. */
const NONE = '-',
  /** Pages whose events are the same for everyone, so that a link can name one. */
  LINKED = new Set<string>(['meteors', 'eclipses', 'launches']);
let open = '';
/** How links write an event: a shower by its name, an eclipse by its day, a launch by the start of its number. */
const codeOf = (id: string) =>
  state.tonight === 'eclipses' ? new Date(+id).toISOString().slice(0, 10).replace(/-/g, '') : id.replace(/-/g, '').slice(0, 14);
/** Open the event that a link was about, or else the first one that fits. */
function settle(ids: string[], first: () => string): void {
  if (state.item && !open) {
    const id = ids.find((x) => codeOf(x) === state.item);
    if (id) {
      open = id;
      // on another website there is no panel to press a button in, so the event shows itself
      if (EMBED)
        setTimeout(
          () =>
            state.tonight === 'eclipses' ? eclipseNow().of === 'sun' && GO.shadow() : state.tonight === 'launches' && GO.pad(),
          1500,
        );
      setTimeout(() =>
        $('view')
          .querySelector(`[data-open="${CSS.escape(id)}"]`)
          ?.scrollIntoView({ block: 'nearest' }),
      );
      return;
    }
    state.item = '';
    toast('That one is over, so here is what comes next.');
  }
  if (open !== NONE && !ids.includes(open)) open = first();
}
/** What is worked out for a place, until the place or the hour changes. */
const memo = new Map<string, unknown>();
function once<T>(what: string, make: () => T): T {
  const p = state.place,
    k = [what, p?.lat, p?.lon, Math.floor(Date.now() / 36e5)].join();
  if (memo.size > 60) memo.clear();
  if (!memo.has(k)) memo.set(k, make());
  return memo.get(k) as T;
}
const remind = (name: string, e: Entry, file: string) => tellMore(addToCalendar(name, [e], SITE, `overhead-${file}.ics`));

// ---------- the way in to all of them ----------
/** Tonight in one look, with the few things most worth going out for. Each leads to its own page. */
function atAGlance(): string {
  const p = state.place;
  if (!p) return askPlace(why('to see if tonight is worth going out for'));
  const now = Date.now(),
    // what is left of a night that is almost over is no use to anyone
    dark = once('dark hours', () => {
      const n = night(p.lat, p.lon, now);
      return n && n[1] - now < 36e5 ? night(p.lat, p.lon, n[1] + 6e5) : n;
    }),
    v = verdict(dark, cover),
    hours = ([a, b]: [number, number]) => (a <= now ? `until ${clockOf(b)}` : `from ${clockOf(a)} to ${clockOf(b)}`),
    line = (to: string, name: string, sub: string, t: number) =>
      `<button class="row two see" type="button" ${to} data-f="v${name}"><span class="nm">${esc(name)}<small>${esc(sub)}</small></span><span class="cd">${clockOf(t)}</span>${icon('next')}</button>`,
    head = {
      good: 'A good night to go out',
      mixed: 'Some gaps in the cloud tonight',
      poor: 'Too cloudy tonight',
      unknown: 'Tonight',
      none: 'It doesn’t get dark tonight',
    }[v.is];
  let rows = '',
    moon = '';
  if (dark) {
    const inside = (t: number) => t >= dark[0] && t <= dark[1],
      fine = (t: number) => !v.clear || (t >= v.clear[0] && t <= v.clear[1]),
      out = outings().filter((s) => inside(s.from)),
      pass = out.find((s) => fine(s.from)) ?? out[0],
      up = once('tonight', () => tonight(p.lat, p.lon, dark[0])).up,
      planets = up.filter((s) => s.lit === undefined),
      // most people go out in the evening
      planet = planets.find((s) => s.from < dark[0] + 5 * 36e5) ?? planets[0],
      lit = up.find((s) => s.lit !== undefined),
      rain = once('showers', () => showers(now))
        .filter((c) => c.peak - now < 3 * DAY)
        .map((c) => ({ c, b: bestOf(c) }))
        .find(({ b }) => b && inside(b.best) && b.rate >= 8);
    if (rain)
      rows += line(
        'data-page="meteors"',
        rain.c.s.name,
        `${about(rain.b!.rate)} meteors an hour`.replace(/^a/, 'A'),
        rain.b!.best,
      );
    if (pass) rows += line('data-do="tosee"', pass.name, `${pass.high}° high, from the ${pass.rise}`, pass.from);
    if (planet)
      rows += line(
        'data-do="planets"',
        planet.name,
        `Up until ${clockOf(planet.to)}, highest in the ${planet.side}`,
        planet.from,
      );
    if (lit && lit.lit! > 0.6 && lit.to - lit.from > (dark[1] - dark[0]) / 2) moon = ' A bright Moon hides the faint stars.';
  }
  return `<div class="verdict"><b>${head}</b><p class="note">${
    v.is === 'none'
      ? 'Summer nights are too light here.'
      : `It is dark ${v.clear && v.clear[0] === dark![0] && v.clear[1] === dark![1] ? `and clear ${hours(dark!)}` : `${hours(dark!)}${v.clear ? `, and clear ${hours(v.clear)}` : ''}`}.${moon}`
  }</p>${rows}${v.is === 'none' ? '' : cloudAsk()}</div>`;
}
/** In each part, what people ask for most comes first. */
function guide(): void {
  const now = Date.now(),
    m = once('showers', () => showers(now)).find((c) => c.peak > now)!,
    e = once('eclipses', () => eclipses(now, 8))[0],
    l = launches && coming(launches.rows, now)[0],
    out = outings()[0];
  wantLaunches();
  swap(
    `<button class="back" type="button" data-do="whole" data-f="back">${icon('back')}Whole Earth</button><h1 class="name">What to see</h1>${state.place ? fromPlace() : ''}<div class="scroll">${atAGlance()}<h2>In the sky</h2>${
      doRow('tosee', 'Space stations passing over', out ? hourOf(out.from) : '') + doRow('planets', 'Planets', '')
    }${page('seen', 'What did I just see?', '')}${page('dark', 'Find a dark sky', '')}${doRow('trains', 'Starlink trains', '')}${page('aurora', 'Aurora', '')}<h2>Coming up</h2>${page('meteors', 'Meteor showers', `${m.s.name}, ${dayOf(m.peak)}`)}${page('eclipses', 'Eclipses', dayOf(e.peak))}${page('launches', 'Rocket launches', l ? (l.sure === 'minute' || l.sure === 'hour' ? `next in ${span(l.t - now)}` : dayOf(l.t)) : '')}<h2>Explore</h2>${doRow('station', 'Follow the Space Station', '')}${TOURS.map((t) => `<button class="row" type="button" data-tour="${t.id}" data-f="tour${t.id}" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${esc(t.name)}</span><span class="cd">${t.steps.length} stops</span></button>`).join('')}${doRow('compare', 'Compare two things', '')}${page('birthday', 'The sky on your birthday', '')}<div style="height:24px"></div></div>`,
    'guide',
  );
}
const page = (p: Page, name: string, r: string) =>
  `<button class="row" type="button" data-page="${p}" data-f="pg${p}" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${name}</span><span class="cd">${esc(r)}</span></button>`;

// ---------- meteor showers ----------
const bestOf = (c: Coming) => once(`best${c.s.id}`, () => bestNight(c, state.place!.lat, state.place!.lon, Date.now()));
const moonOver = (b: Best) =>
  b.moon === null
    ? 'The Moon is down, so the sky is at its darkest.'
    : b.moon > 0.6
      ? `The Moon is up and ${Math.round(b.moon * 100)}% lit, which hides the faint ones.`
      : `The Moon is up, but only ${Math.round(b.moon * 100)}% lit.`;
function meteorPage(): void {
  const all = once('showers', () => showers(Date.now()));
  settle(
    all.map((c) => c.s.id),
    () => all[0].s.id,
  );
  swap(
    `${tonightHead('Meteor showers')}${state.place ? '' : askPlace(why('to see how many you could count, and when to go out'))}<div class="scroll">${all
      .map((c) => {
        const b = state.place && bestOf(c);
        return fold(
          'm',
          c.s.id,
          c.s.name,
          [
            state.place
              ? b
                ? `${about(b.rate)} an hour, best at ${clockOf(b.best)}`
                : 'Hardly any from here'
              : `Up to ${c.s.most} an hour in a perfect sky`,
          ],
          dayOf(b ? b.best : c.peak),
          () => shower(c, b || null),
        );
      })
      .join(
        '',
      )}<p class="quiet">Counts are for a dark place in the country, and a guess: showers surprise people. In a city, expect a quarter of that.</p>${state.place ? `<button class="link" type="button" data-page="dark" data-f="dark">${icon('tonight')}Find a dark sky near you</button>` : ''}${zone()}${state.place ? cloudAsk() : ''}</div>`,
    'meteors',
  );
}
const shower = (c: Coming, b: Best | null) =>
  `<p class="note">${
    b
      ? `Best from ${hourOf(b.from)} to ${clockOf(b.to)}. ${moonOver(b)} They can appear anywhere, and seem to come from the ${b.side}.`
      : state.place
        ? 'The point they come from stays too low, or your nights are too light then.'
        : `They peak on ${hourOf(c.peak)}.`
  }${b ? said(b.best) : ''} Each is a grain of dust from ${c.s.from}, burning up at ${c.s.speed} km/s.</p>${
    b ? `<div class="acts">${act('radiant', 'eye', 'Show me where', true)}${act('shower', 'calendar', 'Remind me')}</div>` : ''
  }`;

// ---------- eclipses ----------
const paths = new Map<number, string[]>();
/** The countries under the strip where it is total, or a ring, in order. */
function crossed(e: Eclipse): string[] {
  let l = paths.get(e.peak);
  if (!l) {
    l = [
      ...new Set(
        strip(e)
          .map(([a, o]) => over(a, o))
          .filter((n): n is string => !!n),
      ),
    ];
    if (app.countries.length) paths.set(e.peak, l);
  }
  return l;
}
const mine = (e: Eclipse) => once(`ecl${e.peak}`, () => seenFrom(e, state.place!.lat, state.place!.lon));
const PART = { total: 'Total', annular: 'A ring of Sun', partial: 'Partial' };
function eclipsePage(): void {
  const all = once('eclipses', () => eclipses(Date.now(), 8));
  settle(
    all.map((e) => String(e.peak)),
    () => String(((state.place && all.find((e) => (mine(e)?.part ?? 0) > 0.1)) || all[0]).peak),
  );
  const now = all.find((e) => String(e.peak) === open);
  app.globe.setShadowLine(now ? track(now) : []);
  swap(
    `${tonightHead('Eclipses')}${state.place ? '' : askPlace(why('to see how each one looks from there'))}<div class="scroll">${all
      .map((e) => {
        const s = state.place && mine(e);
        return fold(
          'e',
          String(e.peak),
          title(e),
          [
            state.place
              ? s
                ? `${s.part >= 0.9995 ? 'All' : share(s.part).replace(' of it', '')} covered at ${clockOf(s.best)}`
                : 'Can’t be seen from here'
              : e.of === 'sun'
                ? 'Along a narrow path'
                : 'Wherever the Moon is up',
          ],
          dayOf(e.peak),
          () => eclipse(e, s || null),
        );
      })
      .join('')}${zone()}</div>`,
    'eclipses',
  );
}
function eclipse(e: Eclipse, s: Seen | null): string {
  const land = crossed(e),
    min = (ms: number) => (ms < 120000 ? `${Math.round(ms / 1000)} seconds` : `${num(ms / 60000, 0)} minutes`),
    where =
      e.of === 'moon'
        ? 'It can be seen from everywhere the Moon is up.'
        : land.length
          ? `${PART[e.kind]} over ${list(land.length > 7 ? [...land.slice(0, 6), `${land.length - 6} more countries`] : land)}.`
          : 'The middle of the shadow misses the land, or the Earth.';
  return `<p class="note">${where}${
    s
      ? ` From ${esc(from())} it lasts from ${clockOf(s.from)} to ${clockOf(s.to)}${s.full ? `, with ${e.kind === 'annular' ? 'the ring' : e.of === 'sun' ? 'full darkness' : 'the whole Moon in shadow'} for about ${min(s.full[1] - s.full[0])}` : ''}. The ${e.of === 'sun' ? 'Sun' : 'Moon'} is ${Math.round(s.el)}° high in the ${compass(s.az)}.${said(s.best)}`
      : ''
  }</p>${e.of === 'sun' ? '<p class="note">Never look at the Sun without eclipse glasses, even when most of it is covered.</p>' : ''}<div class="acts">${
    e.of === 'sun' ? act('shadow', 'play', 'Watch the shadow', true) : s ? act('eclipsed', 'eye', 'Show me where', true) : ''
  }${s || !state.place ? act('eclipse', 'calendar', 'Remind me') : ''}</div>`;
}

// ---------- aurora ----------
let storms: { t: number; list: Storm[] | null } = { t: 0, list: null };
async function wantStorms(): Promise<void> {
  if (Date.now() - storms.t < 30 * 60000) return;
  storms.t = Date.now();
  storms.list = await loadStorms().catch(() => null);
  if (state.tonight === 'aurora') draw();
}
/** The strongest storm forecast in the dark hours of the next three nights. */
function nights(): { from: number; to: number; kp: number }[] {
  const { lat, lon } = state.place!,
    out: { from: number; to: number; kp: number }[] = [];
  for (let k = 0, t = Date.now(); k < 4 && out.length < 3; k++) {
    const n = night(lat, lon, t);
    if (!n) return out;
    const kp = (storms.list ?? []).filter((s) => s.t + 3 * 36e5 > n[0] && s.t < n[1]).map((s) => s.kp);
    if (kp.length && n[1] - Date.now() > 2 * 36e5) out.push({ from: n[0], to: n[1], kp: Math.max(...kp) });
    t = Math.max(n[1], t) + 6e5;
  }
  return out;
}
function auroraPage(): void {
  const a = app.aurora,
    p = state.place;
  void wantStorms();
  let body = '';
  if (p && a && storms.list) {
    const n = near(a, p.lat, p.lon),
      need = needs(p.lat, p.lon),
      dark = sunElevation(p.lat, p.lon, Date.now()) < -8,
      nx = nights(),
      side = `in the ${towards(p.lat)}`;
    body = `<p class="note">${
      need > 9
        ? 'You are too near the equator. Only the very greatest storms, a few times in a century, reach that far.'
        : `${dark ? (n.here >= 30 ? 'Go out now: it is likely overhead.' : n.sight >= 20 ? `It may show low ${side} right now.` : 'Nothing is likely right now.') : 'Your sky is too light right now.'} ${need ? `From here it takes a storm of strength ${need} or more on the scale of 0 to 9.` : 'From here even a quiet night can show it.'}`
    }</p>${
      need <= 9
        ? `<h2>The nights ahead <small>storm strength</small></h2>${
            nx
              .map(
                (q) =>
                  `<div class="row two" style="grid-template-columns:minmax(0,1fr) auto"><span class="nm">${q.from <= Date.now() ? `Until ${clockOf(q.to)}` : `${hourOf(q.from).split(' ')[0].replace(',', '')} night`}<small>${q.kp >= need + 1 ? 'Good chance' : q.kp >= need ? `Possible, low ${side}` : 'Unlikely'}${cloudAt((q.from + q.to) / 2).replace(/^./, (x) => `, ${x.toLowerCase()}`)}</small></span><span class="cd">${num(q.kp, 1)}</span></div>`,
              )
              .join('') || '<p class="note">Your nights don’t get dark at this time of year.</p>'
          }`
        : ''
    }`;
  } else if (p)
    body =
      app.auroraLost || (storms.t && !storms.list && a)
        ? '<p class="note">NOAA’s forecast couldn’t load. Try again in a few minutes.</p>'
        : spinner;
  swap(
    `${tonightHead('Aurora')}${p ? '' : askPlace(why('to see if it could show over you'))}<div class="scroll">${body}<p class="quiet">The green light on the globe is where NOAA expects it${a ? ` at ${clockOf(a.at)}` : ''}. It is brightest for the eye far from town, around midnight.</p></div>`,
    'aurora',
  );
}

// ---------- rocket launches ----------
let launches: { generated: string; rows: Launch[] } | null = null,
  noLaunches = false;
function wantLaunches(): void {
  if (launches || noLaunches) return;
  void loadLaunches()
    .then((l) => (launches = l))
    .catch(() => (noLaunches = true))
    .then(() => state.scope === 'place' && /^(launches|guide)$/.test(state.tonight) && draw());
}
/** Places that the page on show has names for, to write on the globe. */
export const pins = (): { name: string; lat: number; lon: number }[] => {
  if (state.scope !== 'place') return [];
  if (state.tonight === 'dark') return spots.list.map((s) => ({ name: SKIES[s.sky].name, lat: s.lat, lon: s.lon }));
  if (state.tonight !== 'launches' || !launches) return [];
  const by = new Map<string, Launch>();
  for (const l of coming(launches.rows, Date.now())) if (!by.has(l.place)) by.set(l.place, l);
  return [...by.values()].map((l) => ({ name: `${l.rocket}, ${dayOf(l.t)}`, lat: l.lat, lon: l.lon }));
};
function launchPage(): void {
  wantLaunches();
  const now = Date.now(),
    rows = launches ? coming(launches.rows, now) : [];
  if (rows.length)
    settle(
      rows.map((l) => l.id),
      () => rows[0].id,
    );
  swap(
    `${tonightHead('Rocket launches', false)}<div class="scroll">${
      rows.length
        ? rows
            .map((l) =>
              fold(
                'l',
                l.id,
                l.name,
                [`${l.rocket}, ${l.place.split(',')[0]}`],
                l.t < now
                  ? 'Now'
                  : l.sure === 'minute' && l.t - now < DAY
                    ? `in ${span(l.t - now)}`
                    : l.sure === 'later'
                      ? whenOf(l)
                      : dayOf(l.t),
                () =>
                  `<p class="note">${whenOf(l)}${l.sure === 'later' ? '' : l.go ? ', confirmed' : ', not confirmed yet'}. ${esc(l.by)}${l.orbit ? `, to ${esc(l.orbit.replace(/ Orbit$/, ' orbit').replace(/^([A-Z])(?=[a-z])/, (x) => x.toLowerCase()))}` : ''}, from ${esc(l.pad)}, ${esc(l.place)}.</p><div class="acts">${act('pad', 'pin', 'Show the pad', true)}${l.sure === 'minute' || l.sure === 'hour' ? act('launch', 'calendar', 'Remind me') : ''}</div>`,
              ),
            )
            .join('') +
          `<p class="quiet">Launches are often put off. This list was made ${span(now - Date.parse(launches!.generated))} ago from Launch Library by The Space Devs. Times are in your own time zone.</p>`
        : noLaunches
          ? '<p class="note">The list of launches couldn’t load. Check your connection and try again.</p>'
          : spinner
    }</div>`,
    'launches',
  );
}

// ---------- what did I just see? ----------
const saw = { ms: 0, how: 'moving' as How, az: null as number | null, asked: false };
const HOW: [How, string][] = [
    ['moving', 'Moved steadily'],
    ['line', 'A line of lights'],
    ['still', 'Stayed still'],
    ['flash', 'Quick streak'],
  ],
  WAYS: [string, number | null][] = [
    ['Not sure', null],
    ['North', 0],
    ['North-east', 45],
    ['East', 90],
    ['South-east', 135],
    ['South', 180],
    ['South-west', 225],
    ['West', 270],
    ['North-west', 315],
  ];
/** A moment as a date field wants it, in the reader's own time. */
const local = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
let found: Maybe[] = [];
function seenPage(): void {
  if (!saw.ms || saw.ms < Date.now() - 3 * DAY) saw.ms = Date.now();
  const p = state.place;
  let out = '';
  if (p && saw.asked && app.phase === 'ready') {
    const r = { ...saw, lat: p.lat, lon: p.lon };
    found = maybes(app.sats, r).slice(0, 6);
    const light = bright(r) && saw.how !== 'still';
    out = `<h2>It may have been</h2>${found.map((m, i) => maybe(m, i)).join('')}${
      saw.how === 'flash'
        ? `<p class="note">${falling(r).length ? `A meteor, perhaps one of the ${list(falling(r).map((s) => s.name))}, which are falling now.` : 'A meteor. A few fall every hour on any night, without a shower.'} A flash that lasts a second or two and fades in place is often sunlight glinting off a satellite.</p>`
        : found.length
          ? ''
          : `<p class="note">${light ? 'The sky was too light then for satellites to show. An aircraft or a balloon is more likely.' : saw.how === 'line' ? 'No Starlink train passed over then. Lanterns and aircraft in a queue can look like one.' : saw.how === 'still' ? 'No bright planet or star stood there. A hovering drone, a far-off aircraft or a tower is more likely.' : 'No bright satellite passed over then. An aircraft is more likely.'}</p>`
    }<p class="quiet">${saw.how === 'moving' ? 'Red, green or blinking lights mean an aircraft. This looks at the brightest satellites within five minutes of that time, so a faint one, or one that isn’t listed, can be missing.' : saw.how === 'line' ? 'This looks at trains that are still flying together today.' : ''}</p>`;
  }
  swap(
    `${tonightHead('What did I just see?')}${p ? '' : askPlace(why('to work out what was over you'))}${
      p
        ? `<div class="scroll"><label class="ask"><span>When</span><input class="field" type="datetime-local" data-in="when" data-f="when" value="${local(saw.ms)}" min="${local(Date.now() - 3 * DAY)}" max="${local(Date.now())}"></label><label class="ask"><span>Looking</span><select class="field" data-in="way" data-f="way">${WAYS.map(([n, a]) => `<option value="${a ?? ''}"${a === saw.az ? ' selected' : ''}>${n}</option>`).join('')}</select></label><div class="chips how" role="group" aria-label="What it did">${HOW.map(([h, n]) => `<button type="button" data-how="${h}" data-f="how${h}" aria-pressed="${h === saw.how}">${n}</button>`).join('')}</div><div class="acts">${act('ask', 'search', 'Find out', true)}</div>${out}</div>`
        : '<div class="scroll"></div>'
    }`,
    'seen',
  );
}
const maybe = (m: Maybe, i: number) =>
  `<button class="row two see planet" type="button" data-saw="${i}" data-f="saw${i}" title="Show it"><span class="nm">${esc(m.name)}<small>${
    m.from ? `${m.of ? `${m.of} lights, ` : ''}from the ${m.from} to the ${m.to}` : brightness(m.mag!)
  }</small><small>${m.el}° high in the ${compass(m.az)}</small></span><span class="cd">${m.from ? clockOf(m.best) : ''}</span>${icon('eye')}</button>`;

// ---------- the sky on your birthday ----------
const born = { day: '', time: '21:00', ms: 0 };
const PHASES = [
  'New Moon',
  'Waxing crescent',
  'First quarter',
  'Waxing gibbous',
  'Full Moon',
  'Waning gibbous',
  'Last quarter',
  'Waning crescent',
];
function birthdayPage(): void {
  const p = state.place;
  let out = '';
  if (p && born.ms) {
    const up = BRIGHT.filter((b) => where(b, p.lat, p.lon, born.ms).el > 5),
      day = sunElevation(p.lat, p.lon, born.ms) > -6,
      years = (Date.now() - born.ms) / DAY / 365.25,
      S = app.stars,
      star = S.ready
        ? [...S.names.keys()]
            .filter((i) => i && S.names.get(i)!.proper)
            .reduce((a, b) => (Math.abs(S.ly(b) - years) < Math.abs(S.ly(a) - years) ? b : a))
        : -1;
    if (!S.ready)
      void S.load()
        .then(draw)
        .catch(() => {});
    out = `<h2>${new Date(born.ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</h2><p class="note">${
      up.length
        ? `${list(up)} ${up.length > 1 ? 'were' : 'was'} in the sky over ${esc(from())}.`
        : `None of the five bright planets was up over ${esc(from())}.`
    }${day ? ' The Sun was up too, so nobody could see them. Pick a later hour for the stars.' : ''} Moon: ${PHASES[Math.round(MoonPhase(new Date(born.ms)) / 45) % 8].toLowerCase()}.</p>${
      star > 0 && Math.abs(S.ly(star) - years) < Math.max(1.5, years * 0.06)
        ? `<p class="note">The light you see from ${esc(S.name(star))} tonight set out about when you were born. It is ${num(S.ly(star), 1)} light-years away.</p><button class="link" type="button" data-star="${star}">${icon('stars')}Go to ${esc(S.name(star))}</button>`
        : ''
    }<div class="acts">${act('birth', 'eye', 'Look around', true)}${act('picture', 'camera', 'Save a picture')}</div>`;
  }
  swap(
    `${tonightHead('The sky on your birthday')}${p ? '' : askPlace('Choose where you were born, or any place you like.')}<div class="scroll">${
      p
        ? `<label class="ask"><span>Date</span><input class="field" type="date" data-in="day" data-f="day" value="${born.day}" min="${local(Date.now() - 119 * 365.25 * DAY).slice(0, 10)}" max="${local(Date.now()).slice(0, 10)}"></label><label class="ask"><span>Time</span><input class="field" type="time" data-in="time" data-f="time" value="${born.time}"></label>${born.ms ? '' : `<div class="acts">${act('birth', 'eye', 'Show me that sky', true)}</div>`}${out}<p class="quiet">The time is in the time zone this device is set to. The date stays on this device, and links to this page leave it out.</p>`
        : ''
    }</div>`,
    'birthday',
  );
}

const why = (t: string) =>
  app.geoAllowed
    ? `Share your location ${t}. It stays on this device.`
    : `Search for your city, or tap your spot on the globe, ${t}.`;
// ---------- a dark sky ----------
interface Nearby {
  key: string;
  /** Number in SKIES, or -1 until it is known. */
  here: number;
  list: Spot[];
  lost: boolean;
}
let spots: Nearby = { key: '', here: -1, list: [], lost: false };
const placeKey = () => (state.place ? `${state.place.lat},${state.place.lon},${app.countries.length > 0}` : '');
async function wantSpots(): Promise<void> {
  const p = state.place!,
    mine: Nearby = { key: placeKey(), here: -1, list: [], lost: false };
  spots = mine;
  try {
    const near = await around(p.lat, p.lon);
    mine.here = skyOf(valueAt(near, p.lat, p.lon));
    mine.list = darker(near, p.lat, p.lon, (a, o) => !!over(a, o));
  } catch {
    mine.lost = true;
  }
  if (spots === mine && state.tonight === 'dark') draw();
}
/** Where a spot is, told from the nearest town that people may know. */
function whereabouts(s: Spot): string {
  let best = '',
    least = 60;
  for (const c of app.cities) {
    if (Math.abs(c[3] - s.lat) > 0.6) continue;
    const n = (s.lat - c[3]) * 111.2,
      e = (s.lon - c[4]) * 111.2 * Math.cos((s.lat * Math.PI) / 180),
      km = Math.hypot(n, e);
    if (km < least) {
      least = km;
      best = km < 5 ? `By ${c[0]}` : `${num(Math.round(km))} km ${compass((Math.atan2(e, n) * 180) / Math.PI + 360)} of ${c[0]}`;
    }
  }
  return best || (over(s.lat, s.lon) ?? '');
}
function darkPage(): void {
  const p = state.place;
  if (p && spots.key !== placeKey()) void wantSpots();
  if (open !== NONE && !spots.list.some((_, i) => String(i) === open)) open = '0';
  const { here, list: l, lost } = spots;
  swap(
    `${tonightHead('Find a dark sky')}${p ? '' : askPlace(why('to see how dark your sky is, and where the nearest darker one lies'))}<div class="scroll">${
      !p
        ? ''
        : lost
          ? '<p class="note">The map of the night sky couldn’t load. Check your connection and try again.</p>'
          : here < 0
            ? spinner
            : `<h2>Where you are</h2><p class="note">${SKIES[here].name}. ${SKIES[here].see}</p>${
                l.length
                  ? `<h2>Darker places near you</h2>${l
                      .map((s, i) =>
                        fold(
                          'd',
                          String(i),
                          SKIES[s.sky].name,
                          [whereabouts(s)],
                          `${num(Math.round(s.km))} km`,
                          () =>
                            `<p class="note">${SKIES[s.sky].see} It is ${num(Math.round(s.km))} km to the ${compass(s.az)} as the crow flies.</p><div class="acts">${act('spot', 'pin', 'Show it', true)}<a class="btn" href="https://www.google.com/maps/search/?api=1&query=${s.lat.toFixed(3)}%2C${s.lon.toFixed(3)}" target="_blank" rel="noopener">${icon('globe')}Open in Maps</a></div>`,
                        ),
                      )
                      .join('')}`
                  : `<p class="note">${here > 3 ? 'It doesn’t get much darker than this.' : `Nowhere within ${REACH} km is much darker.`}</p>`
              }`
    }<p class="quiet">The glow on the globe is where town lights hide the stars. It is worked out from NASA’s picture of city lights and checked against people’s own measurements, so a single street lamp or a hill in the way isn’t in it. Look for a spot you are allowed to be on, and go on a night without a bright Moon.</p></div>`,
    'dark',
  );
}

const VIEWS: Partial<Record<Page, () => void>> = {
  dark: darkPage,
  guide,
  meteors: meteorPage,
  eclipses: eclipsePage,
  aurora: auroraPage,
  launches: launchPage,
  seen: seenPage,
  birthday: birthdayPage,
};
/** Draw the page that is open, if it is one of these. */
export function happening(): boolean {
  const f = state.scope === 'place' && state.tonight && VIEWS[state.tonight];
  if (f) f();
  return !!f;
}

/** To the sky at that moment, turned to a point in it. */
function face(ms: number, at: { az: number; el: number }): void {
  setTime(ms);
  lookUp(true, { az: at.az, el: Math.max(18, Math.min(70, at.el)) });
  if (phone()) sheetTo('peek');
  draw();
}
const GO: Record<string, () => void> = {
  radiant() {
    const c = once('showers', () => showers(Date.now())).find((x) => x.s.id === open)!,
      b = bestOf(c)!,
      { lat, lon } = state.place!;
    app.mark = { name: `${c.s.name} seem to come from here`, at: () => radiant(c.s, lat, lon, state.time) };
    face(b.best, b);
  },
  shower() {
    const c = once('showers', () => showers(Date.now())).find((x) => x.s.id === open)!;
    remind(c.s.name, showerEntry(c, bestOf(c)!, SITE), 'meteors');
  },
  shadow() {
    const e = eclipseNow(),
      [a, b] = e.spot ?? [e.peak % 2 ? 60 : -60, 0];
    if (app.globe.mode === 'sky') lookUp(false);
    app.cosmos.toGround(Math.max(-60, Math.min(60, a)), b, phone() ? 4.6 : 3.6, 1600);
    replay(e.from, e.to, 45000);
    if (phone()) sheetTo('peek');
  },
  eclipsed: () => {
    const s = mine(eclipseNow())!;
    face(s.best, s);
  },
  eclipse() {
    const e = eclipseNow();
    remind(title(e), eclipseEntry(e, state.place ? mine(e) : null, SITE), 'eclipse');
  },
  pad() {
    const l = launchNow();
    app.cosmos.toGround(l.lat, l.lon, 1.6, 1600);
    if (phone()) sheetTo('peek');
  },
  spot() {
    const s = spots.list[+open];
    app.cosmos.toGround(s.lat, s.lon, 1.25, 1600);
    if (phone()) sheetTo('peek');
  },
  launch: () => remind('Rocket launch', launchEntry(launchNow(), SITE), 'launch'),
  ask() {
    saw.asked = true;
    draw();
    if (phone()) sheetTo('full');
  },
  birth() {
    const ms = Date.parse(`${born.day}T${born.time || '21:00'}`);
    if (!Number.isFinite(ms) || ms > Date.now()) return toast('Pick a date in the past first.');
    born.ms = ms;
    face(ms, { az: 180, el: 40 });
  },
  picture: () => void savePicture(),
};
const eclipseNow = () => once('eclipses', () => eclipses(Date.now(), 8)).find((e) => String(e.peak) === open)!,
  launchNow = () => launches!.rows.find((l) => l.id === open)!;
function show(m: Maybe): void {
  const s = m.sat === undefined ? null : app.byId.get(m.sat);
  if (!s) return face(m.best, m);
  select(s.i);
  setTime(m.best);
}

export function initHappenings(): void {
  const v = $('view');
  v.addEventListener('click', (e) => {
    const d = ((e.target as HTMLElement).closest('button') as HTMLElement | null)?.dataset;
    if (!d) return;
    if (d.page) {
      open = '';
      return aboveMe(d.page as Page);
    }
    if (d.open) {
      open = open === d.open ? NONE : d.open;
      state.item = open !== NONE && LINKED.has(state.tonight) ? codeOf(open) : '';
      saveSoon();
      return draw();
    }
    if (d.how) {
      saw.how = d.how as How;
      return draw();
    }
    if (d.saw) return show(found[+d.saw]);
    if (d.go) GO[d.go]();
  });
  v.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.in === 'when') saw.ms = Math.min(Date.now(), Date.parse(t.value) || Date.now());
    else if (t.dataset.in === 'way') saw.az = t.value === '' ? null : +t.value;
    else if (t.dataset.in === 'day') born.day = t.value;
    else if (t.dataset.in === 'time') born.time = t.value;
  });
  // what a page put on the globe or did to the clock goes with it
  let was = '';
  on(['scope', 'view', 'selection'], () => {
    const now = state.view === 'earth' && state.scope === 'place' && state.selected < 0 ? state.tonight : '';
    if (now === was) return;
    if (was === 'eclipses') app.globe.setShadowLine([]);
    if (was === 'aurora') void setAurora('page', false);
    if (was === 'birthday') born.ms = 0;
    if (now === 'aurora') void setAurora('page', true);
    app.globe.showGlow = now === 'dark';
    if (now === 'dark' && !app.globe.hasGlow)
      void skyMap(app.globe.fine ? 4096 : 2048)
        .then((m) => app.globe.setGlow(m))
        .catch(() => {});
    app.mark = null;
    was = now;
  });
  // countdowns
  let minute = 0;
  on('time', () => {
    const m = Math.floor(Date.now() / 60000);
    if (m === minute || !/^(launches|guide|aurora)$/.test(state.tonight) || state.scope !== 'place' || state.view !== 'earth')
      return;
    minute = m;
    if (!v.contains(document.activeElement) || document.activeElement!.tagName === 'BUTTON') draw();
  });
}
