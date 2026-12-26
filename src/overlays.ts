/** Search and sharing. */
import { KIND } from './wonders.ts';
import { HOSTS, MISSIONS, findMissions } from './missions.ts';
import { title } from './paths.ts';
import { $, esc, glyph, icon, num } from './dom.ts';
import { linkWords, app, openWords, toast } from './app.ts';
import { BODIES } from './bodies.ts';
import { ALSO, PURPOSES, type Sat } from './catalog.ts';
import { giveBack } from './fold.ts';
import { goalOf, openThing, type Thing } from './goal.ts';
import { SITE } from './pages.ts';
import { forget, recents, remember, type Recent, type Where } from './recent.ts';
import { starLink, state } from './state.ts';
import { pack } from './viewpoint.ts';
import { lyLong } from './panel.ts';
import { changed } from './switches.ts';

let back: HTMLElement | null = null;
export const hold = () => {
  back = document.activeElement as HTMLElement;
};
export const release = () => {
  back?.isConnected ? back.focus() : $('gl').focus({ preventScroll: true });
  back = null;
};

// ---------- search ----------
/** `go` opens one that has no number yet, because its list may still be on the way. */
type Hit = { h: string; to: Thing; go?: () => void };
let hits: Hit[] = [],
  cur = 0,
  mode: 'all' | 'country' | 'city' = 'all',
  pick: ((t: Thing) => void) | null = null,
  fits: (t: Thing) => unknown = goalOf;
export const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
/** `then` takes what was picked, which is otherwise opened. It only offers what `ok` accepts: unless told, anything that lies in one direction. */
export function openSearch(m: typeof mode = 'all', then?: (t: Thing) => void, ok: (t: Thing) => unknown = goalOf): void {
  if (m === 'all') {
    void app.visits.load().catch(() => {});
    void app.visits.loadVoyages().catch(() => {});
  }
  mode = m;
  pick = then ?? null;
  fits = ok;
  hold();
  const s = $('search'),
    ph =
      m === 'country' ? 'Choose a country' : m === 'city' ? 'Search for your city' : 'Satellite, country, planet, star or galaxy',
    hint = m === 'all' ? 'Planet, star, city, satellite' : ph;
  s.innerHTML = `<div class="box"><button class="back" type="button" id="qx">${icon('back')}Back</button><label class="ask-for">${icon('search')}<input id="q" type="text" role="combobox" aria-expanded="true" aria-controls="hits" aria-autocomplete="list" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="${hint}" aria-label="${ph}"></label><div id="hits" class="scroll" role="listbox" aria-label="Results"></div></div>`;
  s.hidden = false;
  const q = $<HTMLInputElement>('q');
  q.focus();
  q.addEventListener('input', find);
  $('qx').onclick = closeSearch;
  if (m === 'all' && !app.gal.ready)
    void app.gal
      .load()
      .then(() => {
        if (!s.hidden && mode === 'all') find();
      })
      .catch(() => {});
  if (m === 'all' && !app.won.ready)
    void app.won
      .load()
      .then(() => {
        if (!s.hidden && mode === 'all') find();
      })
      .catch(() => {});
  if (m === 'all' && !app.stars.ready)
    void app.stars
      .load()
      .then(() => {
        if (!s.hidden && mode === 'all') find();
      })
      .catch(() => {});
  s.onclick = (e) => {
    if (e.target === s) closeSearch();
  };
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      mark((cur + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % Math.max(1, hits.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (hits[cur]) run(cur);
    }
  });
  // Tab goes between the field and its Close button; arrows move through the results
  s.onkeydown = (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const stops = [q, $('forget'), $('qx')].filter(Boolean),
      n = stops.length;
    stops[(stops.indexOf(document.activeElement as HTMLElement) + (e.shiftKey ? n - 1 : 1)) % n].focus();
  };
  $('hits').addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('#forget')) {
      forget();
      find();
      return q.focus();
    }
    const b = (e.target as HTMLElement).closest('[data-i]') as HTMLElement | null;
    if (b) run(+b.dataset.i!);
  });
  $('hits').addEventListener('pointermove', (e) => {
    const b = (e.target as HTMLElement).closest('[data-i]') as HTMLElement | null;
    if (b && +b.dataset.i! !== cur) mark(+b.dataset.i!, false);
  });
  find();
}
export function closeSearch(): void {
  $('search').hidden = true;
  $('search').innerHTML = '';
  release();
}
const run = (i: number) => {
  const { to, go } = hits[i],
    f = pick ?? openThing,
    b = $(`h${i}`),
    words = (q: string) => b.querySelector(q)?.textContent?.trim() ?? '';
  // its own name, without the other names that may follow it in the same line
  remember({ name: b.querySelector('span')?.firstChild?.textContent?.trim() ?? '', note: words(':scope > em'), at: whereIs(to) });
  closeSearch();
  if (go) go();
  else f(to);
};
function whereIs(t: Thing): Where {
  if ('sat' in t) return { sat: app.sats[t.sat].id };
  if ('land' in t || 'spot' in t) return t;
  if (t.view === 'deep') return { deep: t.body };
  // one that was opened from this list before still has its words for a number
  if (t.view === 'stars') return { stars: t.body.startsWith('=') ? t.body.slice(1) : starLink.write(t.body) };
  return { galaxies: t.body.startsWith('=') ? t.body.slice(1) : starLink.far(t.body) };
}
/** The last few, as far as they can be opened from here. */
function lately(): Hit[] {
  const hit = ({ name, note }: Recent, to: Thing, go?: () => void): Hit => ({
    h: `<span>${esc(name)}</span><em>${esc(note)}</em>`,
    to,
    go,
  });
  return recents().flatMap((r) => {
    const { at } = r;
    if ('spot' in at) return hit(r, at);
    if (mode === 'city') return [];
    if ('land' in at) return hit(r, at);
    if ('deep' in at) return hit(r, { view: 'deep', body: at.deep });
    if ('sat' in at) {
      const s = app.byId.get(at.sat);
      return s && !app.dead[s.i] ? satHit(s) : [];
    }
    if (pick) return []; // whoever asked needs its number
    const [view, words] = 'stars' in at ? (['stars', at.stars] as const) : (['galaxies', at.galaxies] as const);
    return words ? hit(r, { view, body: `=${words}` }, () => void openWords(view, words)) : [];
  });
}
/** A satellite, by the name people know if it has one. `by` is what was typed, in case that is its launch number. */
const satHit = (s: Sat, by = ''): Hit => {
  const known = ALSO[s.id]?.split(',')[0];
  return {
    h: `${glyph(s.purpose, PURPOSES[s.purpose].color)}<span>${esc(known ?? s.name)}</span><em>${known ? esc(s.name) : by && s.cospar.toLowerCase().includes(by) ? esc(s.cospar) : s.id}</em>`,
    to: { sat: s.i },
  };
};
function mark(i: number, scroll = true): void {
  cur = i;
  document.querySelectorAll('#hits [data-i]').forEach((b) => {
    const on = +(b as HTMLElement).dataset.i! === i;
    b.setAttribute('aria-selected', String(on));
    if (on) {
      if (scroll) b.scrollIntoView({ block: 'nearest' });
      $('q').setAttribute('aria-activedescendant', b.id);
    }
  });
}
function find(): void {
  const q = plain($<HTMLInputElement>('q').value.trim());
  hits = [];
  let html = '';
  // a list of only cities or countries needs no heading, unless something else stands above it
  const sec = (t: string, all: Hit[], titled = mode === 'all' || !!html) => {
    // whoever asked may want one place, not a page about several
    const list = pick ? all.filter((h) => fits(h.to)) : all;
    if (!list.length) return;
    html += titled ? `<h3>${t}</h3>` : '';
    for (const h of list) {
      html += `<button class="hit" type="button" role="option" tabindex="-1" id="h${hits.length}" data-i="${hits.length}" aria-selected="false">${h.h}</button>`;
      hits.push(h);
    }
  };
  // the ones people look for by name come before everything else
  const famous =
    mode === 'all' && q.length > 2
      ? Object.keys(ALSO)
          .map((id) => app.byId.get(+id))
          .filter((s): s is Sat => !!s && !app.dead[s.i] && ` ${s.key}`.includes(` ${q}`))
      : [];
  const last = q || mode === 'country' ? [] : lately();
  sec('Recent<button id="forget" type="button">Clear</button>', last, true);
  sec(
    'Well known',
    famous.map((s) => satHit(s)),
  );
  const rank = (n: string) => (n.startsWith(q) ? 0 : n.includes(' ' + q) ? 1 : 2);
  if (mode !== 'city') {
    const c = app.countries
      .filter((k) => plain(k.name).includes(q))
      .sort((a, b) => rank(plain(a.name)) - rank(plain(b.name)) || a.name.localeCompare(b.name))
      .slice(0, mode === 'country' ? 300 : q ? 4 : 0);
    sec(
      'Countries',
      c.map((k) => ({ h: `<span>${esc(k.name)}</span><em></em>`, to: { land: k.a3 } })),
    );
  }
  if (mode === 'all' && q) {
    const b = [
      ...BODIES.map((k) => ({ id: k.id, name: k.name, t: k.kind === 'moon' ? 'moon' : k.kind === 'star' ? 'star' : 'world' })),
      ...(app.space?.ready
        ? app.space.craft
        : [
            { id: 'voyager-1', name: 'Voyager 1' },
            { id: 'voyager-2', name: 'Voyager 2' },
            { id: 'new-horizons', name: 'New Horizons' },
            { id: 'webb', name: 'James Webb' },
            { id: 'juno', name: 'Juno' },
            { id: 'juice', name: 'JUICE' },
            { id: 'parker-solar-probe', name: 'Parker Solar Probe' },
            { id: 'europa-clipper', name: 'Europa Clipper' },
            { id: 'pioneer-10', name: 'Pioneer 10' },
            { id: 'pioneer-11', name: 'Pioneer 11' },
          ]
      ).map((k) => ({ id: k.id, name: k.name, t: 'spacecraft', a: (k as { agency?: string }).agency })),
    ]
      .filter((k) => plain(k.name).includes(q) || (q.length > 2 && plain(String((k as { a?: string }).a ?? '')).includes(q)))
      .slice(0, 5);
    sec(
      'Solar System',
      b.map((k) => ({ h: `<span>${esc(k.name)}</span><em>${k.t}</em>`, to: { view: 'deep', body: k.id } })),
    );
  }
  if (mode === 'all' && q.length > 1) {
    const v = app.visits,
      any = ['asteroids passing close to the earth', 'close asteroids', 'near earth asteroids', 'neo'].some(
        (k) => k.startsWith(q) || (q.length > 3 && k.includes(q)),
      ),
      lists = BODIES.filter((b) => HOSTS.has(b.id)).map(
        (b) =>
          [
            `sites:${b.id}`,
            b.id === 'sun' ? 'Craft watching the Sun' : `${b.name} missions`,
            [
              `${b.name.toLowerCase()} missions`,
              `${b.name.toLowerCase()} landings`,
              `missions to ${b.name.toLowerCase()}`,
              'landing sites',
              ...(b.id === 'moon' ? ['lunar missions'] : []),
            ],
          ] as const,
      );
    const name = (at: string) => BODIES.find((b) => b.id === at)?.name,
      found = findMissions(MISSIONS, q, plain, 9);
    sec('Missions', [
      ...found.map((m) => ({
        h: `<span>${esc(m.n)}</span><em>${name(m.at)}, ${m.when.slice(0, 4)}</em>`,
        to: { view: 'deep', body: m.id } as const,
      })),
      ...findMissions(v.voyages, q, plain, 9 - found.length).map((m) => ({
        h: `<span>${esc(m.n)}</span><em>${name(m.at) ?? 'Deep space'}, ${m.launch.slice(0, 4)}</em>`,
        to: { view: 'deep', body: m.id } as const,
      })),
      ...(['every space mission', 'all space missions', 'missions', 'launch history', 'rocket launches'].some(
        (k) => k.startsWith(q) || (q.length > 3 && k.includes(q)),
      )
        ? [{ h: '<span>All space missions</span><em>list</em>', to: { view: 'deep', body: 'missions' } as const }]
        : []),
      ...(pick ? [] : lists)
        .filter((l) => l[2].some((k) => k.startsWith(q) || (q.length > 3 && k.includes(q))))
        .map((l) => ({ h: `<span>${l[1]}</span><em>list</em>`, to: { view: 'deep', body: l[0] } as const })),
    ]);
    sec('Asteroids', [
      ...(any
        ? [{ h: '<span>Asteroids passing close to the Earth</span><em>list</em>', to: { view: 'deep', body: 'passes' } as const }]
        : []),
      ...v.list
        .filter((p) => plain(p.n).includes(q))
        .slice(0, 5)
        .map((p) => ({
          h: `<span>${esc(title(p).name)}</span><em>${new Date(v.when(p)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</em>`,
          to: { view: 'deep', body: `near:${p.id}` } as const,
        })),
    ]);
  }
  const starSec = () => {
    if (!(mode === 'all' && q.length > 1 && app.stars.ready)) return;
    const S = app.stars,
      f = S.figures
        .map((x, j) => ({ x, j }))
        .filter(({ x }) => plain(x.name).startsWith(q))
        .slice(0, 2);
    sec('Stars', [
      ...S.find(q, plain, 5).map((k) => ({
        h: `<span>${esc(k.name)}${k.s && plain(k.name).indexOf(q) < 0 ? ` <em>${esc(k.sub)}</em>` : ''}</span><em>${k.s ? `${k.s.p.length} planet${k.s.p.length > 1 ? 's' : ''}, ` : ''}${num(S.ly(k.i), S.ly(k.i) < 100 ? 1 : 0)} ly</em>`,
        to: { view: 'stars', body: `s${k.i}` } as const,
      })),
      ...f.map(({ x, j }) => ({
        h: `<span>${esc(x.name)}</span><em>constellation</em>`,
        to: { view: 'stars', body: `c${j}` } as const,
      })),
    ]);
  };
  const galSec = () => {
    if (!(mode === 'all' && q.length > 1)) return;
    const own = [
      { t: ['milky way', 'galaxy', 'our galaxy'], n: 'Milky Way', e: 'our galaxy', body: 'mw' },
      {
        t: [
          'sagittarius a*',
          'sagittarius a',
          'sgr a',
          'black hole',
          'galactic centre',
          'galactic center',
          'centre of the milky way',
        ],
        n: 'Sagittarius A*',
        e: 'black hole',
        body: 'hole',
      },
    ].filter((x) => x.t.some((k) => k.startsWith(q) || (q.length > 3 && k.includes(q))));
    sec('Galaxies', [
      ...own.map((x) => ({ h: `<span>${x.n}</span><em>${x.e}</em>`, to: { view: 'galaxies', body: x.body } as const })),
      ...(app.gal.ready
        ? app.gal
            .find(q, plain, 5)
            .map((g) => ({
              h: `<span>${esc(app.gal.name(g.i))}${app.gal.name(g.i) !== g.n ? ` <em>${esc(g.n)}</em>` : ''}</span><em>${lyLong(app.gal.ly(g.i), 'ly')}</em>`,
              to: { view: 'galaxies', body: `g${g.i}` } as const,
            }))
        : []),
    ]);
  };
  if (mode === 'all' && q.length > 1 && app.won.ready)
    sec(
      'Nebulae, clusters and more',
      app.won
        .find(q, plain, 6)
        .map((s) => ({
          h: `<span>${esc(s.n)}${s.a ? ` <em>${esc(s.a)}</em>` : ''}</span><em>${esc(KIND[s.k].toLowerCase())}</em>`,
          to: { view: 'galaxies', body: `w${app.won.list.indexOf(s)}` },
        })),
    );
  // Whichever has something actually called that comes first: "andromeda" means the galaxy, "sirius" the star.
  const named = (n?: string) => !!n && plain(n).startsWith(q),
    g0 = q.length > 1 && app.gal.ready ? app.gal.find(q, plain, 1)[0] : undefined,
    s0 = q.length > 1 && app.stars.ready ? app.stars.find(q, plain, 1)[0] : undefined;
  if (named(g0 && app.gal.name(g0.i)) && !named(s0?.name)) {
    galSec();
    starSec();
  } else {
    starSec();
    galSec();
  }
  if (mode === 'city' || (mode === 'all' && q.length > 1)) {
    const c = app.cities.filter((k) => plain(k[0]).startsWith(q)).slice(0, mode === 'city' ? 40 : 4);
    sec(
      'Cities',
      c.map((k) => ({
        h: `<span>${esc(k[0])}</span><em>${esc([k[1] !== k[0] ? k[1] : '', k[2]].filter(Boolean).join(', '))}</em>`,
        to: { spot: { lat: k[3], lon: k[4], name: k[0] } },
      })),
    );
  }
  if (mode === 'all' && pick && !q)
    sec(
      'Easy to find',
      ['moon', 'venus', 'mars', 'jupiter', 'saturn'].map((id) => ({
        h: `<span>${BODIES.find((k) => k.id === id)!.name}</span><em></em>`,
        to: { view: 'deep', body: id },
      })),
    );
  if (mode === 'all') {
    const out: [number, Sat][] = [];
    if (q)
      for (const s of app.sats) {
        if (app.dead[s.i]) continue;
        const k = s.key.indexOf(q);
        if (k < 0 || famous.includes(s)) continue;
        const id = String(s.id),
          n = s.name.toLowerCase();
        out.push([
          id === q || n === q ? 0 : n.startsWith(q) ? 1 : id.startsWith(q) || s.cospar.toLowerCase().startsWith(q) ? 2 : 3,
          s,
        ]);
      }
    out.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length || a[1].id - b[1].id);
    const list = q
      ? out.slice(0, 30).map((o) => o[1])
      : [25544, 20580, 48274, 39634, 40697]
          .map((i) => app.byId.get(i))
          .filter((s): s is Sat => !!s && !last.some((h) => 'sat' in h.to && h.to.sat === s.i));
    sec(
      q ? `Satellites${out.length > 30 ? `, first 30 of ${num(out.length)}` : ''}` : 'Well known',
      list.map((s) => satHit(s, q)),
    );
  }
  $('hits').innerHTML =
    html ||
    `<p class="note">${q ? `Nothing matches “${esc($<HTMLInputElement>('q').value.trim())}”. Try a name, a NORAD ID such as 25544, a star such as Sirius, or a galaxy such as Andromeda.` : 'Start typing.'}</p>`;
  mark(0);
}

// ---------- share ----------
/** On a phone its own share sheet, elsewhere a copied link. */
const copy = (text: string, done: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast(done),
    () => toast('Copying is blocked here. Copy the address from your browser instead.'),
  );
async function sendLink(): Promise<void> {
  const url = location.href;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: document.title, url });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  await copy(url, 'Link copied.');
}
/** The view as a frame for another website, from the same angle and with the same Options. Links leave those two out. Neither says where you are. */
function frameCode(): string {
  const seen = app.cosmos.viewpoint();
  const what = (state.scope !== 'place' && $('view').querySelector('h1')?.textContent?.trim()) || 'The Earth';
  return `<iframe src="${esc(`${SITE}embed/#${[linkWords(), ...changed(), seen && pack(seen)].filter(Boolean).join('-')}`)}" title="${esc(`${what}, on a live 3D map of space`)}" width="100%" height="450" style="border:0;border-radius:12px" loading="lazy"></iframe>`;
}
/** A small box under the buttons, one at a time. The button that opened it closes it again, and then there is none to fill in. */
export function menu(opener: string, name: string, html: string): HTMLElement | null {
  const was = $('share')?.dataset.of;
  closeShare();
  if (was === opener) return null;
  const s = document.createElement('section');
  s.id = 'share';
  s.dataset.of = opener;
  s.tabIndex = -1;
  s.setAttribute('role', 'dialog');
  s.setAttribute('aria-label', name);
  s.innerHTML = html;
  document.body.append(s);
  $(opener).setAttribute('aria-expanded', 'true');
  (s.querySelector('button') ?? s).focus({ preventScroll: true });
  return s;
}
addEventListener('pointerdown', (e) => {
  const s = $('share');
  if (s && !(e.target as Element).closest(`#share, #${s.dataset.of}`)) closeShare();
});
export function closeShare(): void {
  const s = $('share');
  if (!s) return;
  const had = s.contains(document.activeElement);
  s.remove();
  giveBack(s.dataset.of!, had);
}
export function share(): void {
  const way = (id: string, ic: string, name: string, about: string) =>
    `<button type="button" data-way="${id}">${icon(ic)}<span>${name}<small>${about}</small></span></button>`;
  const s = menu(
    't-share',
    'Share this view',
    way('link', 'link', 'Share a link', 'It opens what you are looking at') +
      way('code', 'code', 'Copy embed code', 'This exact view and your Options, for a website'),
  );
  if (!s) return;
  s.onclick = (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    void (b.dataset.way === 'code' ? copy(frameCode(), 'Embed code copied. Paste it into your page’s HTML.') : sendLink());
    closeShare();
  };
}
