/** Every space mission, in one list to search: those beyond the Earth, those with people, and every launch to orbit since Sputnik. */
import { loadHistory, type Flight } from './data.ts';
import { $, esc, icon, num } from './dom.ts';
import { plain } from './overlays.ts';
import { dateText, draw, swap } from './panel.ts';
import { COMPANIES, FATE, GOAL, VOYAGES, type Voyage } from './voyages.ts';

type Kind = 'far' | 'crew' | 'all';
const KINDS: [Kind, string][] = [
    ['far', 'Beyond the Earth'],
    ['crew', 'With people'],
    ['all', 'Every launch'],
  ],
  STEP = 60;
/** What a row shows, whichever list it is from. */
interface Line {
  day: string;
  name: string;
  by: string[];
  more: string;
  failed: boolean;
  /** What each country had on it: a name and how many more. */
  own?: Map<string, string>;
  /** The page that it opens, if there is one. */
  id?: string;
  words: string;
}
let kind: Kind = 'far',
  who = '',
  q = '',
  shown = STEP,
  flights: Flight[] | null = null,
  lost = false,
  /** How far down the list was when a mission was opened from it. */
  top = 0;
const made = new Map<Kind, Line[]>(),
  byTag = new Map<string, Voyage[]>();
for (const v of VOYAGES) byTag.set(v.tag, [...(byTag.get(v.tag) ?? []), v]);

const andMore = (name: string, n: number) => name + (n > 0 ? ` and ${num(n)} more` : ''),
  line = (l: Omit<Line, 'words'>): Line => ({
    ...l,
    words: plain([l.name, ...l.by, l.more, ...(l.own?.values() ?? [])].join(' ')),
  }),
  ofVoyage = (v: Voyage): Line =>
    line({
      day: v.launch,
      name: v.n,
      by: v.by.split(', ').filter((b) => !COMPANIES.has(b)),
      more: GOAL[v.at] + (v.how === 'ok' ? '' : `, ${FATE[v.how]}`),
      failed: v.how === 'lost',
      id: v.id,
    }),
  ofFlight = ([tag, day, rocket, from, , end, carried]: Flight): Line => {
    const known = byTag.get(tag) ?? [],
      name = known[0]?.n ?? carried[0][1],
      others = carried.reduce((n, c) => n + 1 + c[2], 0) - 1;
    return line({
      day,
      name: andMore(name, others),
      own: new Map(carried.map(([by, n, more]) => [by, andMore(n, more)])),
      by: [...new Set(carried.map((c) => c[0]).filter(Boolean))],
      more: [end === 0 ? 'failed' : end === 1 ? 'partly worked' : '', rocket, from].filter(Boolean).join(', '),
      failed: end === 0,
      id: known[0]?.id,
    });
  };
/** The chosen list, newest first. */
function lines(): Line[] {
  if (!made.has(kind) && (kind === 'far' || flights))
    made.set(
      kind,
      (kind === 'far' ? VOYAGES.map(ofVoyage) : flights!.filter((f) => kind === 'all' || f[4]).map(ofFlight)).reverse(),
    );
  return made.get(kind) ?? [];
}
/** One launch can carry satellites of many countries. In that list the chosen country’s own satellite gives the row its name. */
function named(l: Line, i: number): string {
  const by = who || l.by.slice(0, 2).join(', ') + (l.by.length > 2 ? ` and ${l.by.length - 2} more` : ''),
    inside = `<span class="nm">${esc((kind === 'all' && l.own?.get(who)) || l.name)}<small>${esc([by, l.more].filter(Boolean).join(', '))}</small></span><span class="cd">${new Date(l.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>`,
    cols = 'style="grid-template-columns:minmax(0,1fr) auto"';
  return l.id
    ? `<button class="row two" type="button" data-body="${l.id}" data-f="m${i}${l.id}" ${cols}>${inside}</button>`
    : `<div class="row two" ${cols}>${inside}</div>`;
}
const pick = (id: string, name: string, opts: [string, string][], now: string) =>
  `<select class="field" data-pick="${id}" data-f="${id}" aria-label="${name}">${opts.map(([v, t]) => `<option value="${esc(v)}"${v === now ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const NOTE: Record<Kind, string> = {
  far: 'Every known try to get beyond the Earth’s own orbit, with the secret ones that failed. Small craft that shared a rocket have their own row.',
  crew: 'Launches to orbit with people aboard. Short hops to the edge of space, such as Alan Shepard’s in 1961, are not counted.',
  all: 'Every launch meant to reach orbit. Each goes by the name of its main satellite, or of the chosen country’s. The newest take a few days to appear.',
};
export function missionsPage(): void {
  if (kind !== 'far' && !flights)
    void loadHistory()
      .then((h) => (flights = h.rows))
      .catch(() => (lost = true))
      .finally(draw);
  const all = lines(),
    want = plain(q).split(' ').filter(Boolean),
    list = all.filter((l) => (!who || l.by.includes(who)) && want.every((w) => l.words.includes(w))),
    countries = [...new Set(all.flatMap((l) => l.by))].sort((a, b) => a.localeCompare(b)),
    failed = list.filter((l) => l.failed).length,
    waiting = kind !== 'far' && !flights;
  let year = '',
    rows = '';
  list.slice(0, shown).forEach((l, i) => {
    if (l.day.slice(0, 4) !== year) rows += `<h2>${(year = l.day.slice(0, 4))}</h2>`;
    rows += named(l, i);
  });
  swap(
    `<button class="back" type="button" data-do="all" data-f="close">${icon('back')}Solar System</button><h1>Space missions</h1>
  <input class="field missionq" id="missionq" data-f="missionq" type="search" placeholder="Find a mission" value="${esc(q)}" aria-label="Find a mission" autocomplete="off">
  <div class="picks">${pick('kind', 'Which missions', KINDS, kind)}${pick('who', 'Country', [['', 'All countries'], ...(who && !countries.includes(who) ? [who, ...countries] : countries).map((c): [string, string] => [c, c])], who)}</div>
  ${
    waiting
      ? lost
        ? '<p class="note">The list couldn’t load. Check your connection and try again.</p>'
        : '<div class="load"><i style="width:60%"></i></div><p class="quiet">Loading</p>'
      : `<p class="sub">${list.length ? `${num(list.length)} ${kind === 'far' ? 'mission' : 'launch'}${list.length === 1 ? '' : kind === 'far' ? 's' : 'es'}${failed ? `, ${num(failed)} failed` : ''}` : 'Nothing by that name here'}</p><div class="scroll">${rows}${list.length > shown ? `<button class="more" type="button" data-pick="more" data-f="more">Show ${num(Math.min(STEP, list.length - shown))} more</button>` : ''}<p class="quiet" style="margin:14px 0 26px">${NOTE[kind]}</p></div>`
  }`,
    'missions',
  );
  if (top) {
    $('view').querySelector('.scroll')!.scrollTop = top;
    top = 0;
  }
}
/** The page of a mission that has no place on the map. */
export function voyagePage(v: Voyage, back: string): void {
  const beside = VOYAGES.filter((x) => x.tag === v.tag && x !== v);
  swap(
    `${back}<h1 class="name">${esc(v.n)}</h1><p class="sub">${esc(v.by)}. ${{ ok: 'It worked', part: 'It partly worked', lost: 'It failed', going: 'Still under way' }[v.how]}</p>
  <div class="scroll"><p class="note" style="margin-top:12px">${esc(v.t!)}</p><dl><dt>Launched</dt><dd>${dateText(v.launch)}</dd><dt>Sent to</dt><dd>${esc(GOAL[v.at][0].toUpperCase() + GOAL[v.at].slice(1))}</dd></dl>${beside.length ? `<h2>On the same rocket</h2>${beside.map((b, i) => named(ofVoyage(b), i)).join('')}` : ''}<p class="quiet" style="margin:14px 0 26px">The map has no path or place for it, so it isn’t drawn.</p></div>`,
    v.id,
  );
}
/** Called once, when the list is first opened. */
export function initMissions(): void {
  const v = $('view');
  v.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== 'missionq') return;
    q = t.value;
    shown = STEP;
    draw();
  });
  v.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.dataset.pick === 'kind') kind = t.value as Kind;
    else if (t.dataset.pick === 'who') who = t.value;
    else return;
    lost = false;
    shown = STEP;
    draw();
  });
  // before the panel's own listener opens the mission
  v.addEventListener(
    'click',
    (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.pick === 'more') {
        shown += STEP;
        draw();
      } else if (b?.dataset.body && v.dataset.k === 'missions') top = v.querySelector('.scroll')?.scrollTop ?? 0;
    },
    true,
  );
}
