import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PAGES } from '../pages/list.ts';
import { framed, render, sitemap, titleOf } from '../pages/build.ts';
import { readFacts } from '../pages/facts.ts';
import { BODIES } from '../src/bodies.ts';
import { CRAFT_MODEL } from '../src/deep-meta.ts';
import { DAY, J2000 } from '../src/ephem.ts';
import { HOSTS, MISSIONS } from '../src/missions.ts';
import { decode, encode, state } from '../src/state.ts';

const html = fs.readFileSync('index.html', 'utf8'),
  site = 'https://example.org/map/',
  now = Date.UTC(2026, 11, 23, 12),
  none = readFacts(now, 'no-such-folder'),
  count = (t: string, what: RegExp) => [...t.matchAll(what)].length;

test('every page has an address of its own, and words that fit a search result', () => {
  assert.equal(new Set(PAGES.map((p) => p.at)).size, PAGES.length, 'two pages share an address');
  assert.equal(new Set(PAGES.map((p) => p.view)).size, PAGES.length, 'two pages share a view');
  for (const p of PAGES) {
    assert.match(p.at, /^[a-z0-9]+(-[a-z0-9]+)*$/, p.at);
    assert.ok(titleOf(p).length <= 60, `${p.at}: the title has ${titleOf(p).length} letters, more than 60`);
    assert.ok(
      p.description.length >= 70 && p.description.length <= 160,
      `${p.at}: the description has ${p.description.length} letters`,
    );
    assert.ok(p.more.length > 0, `${p.at} has no text`);
  }
});
test('every page opens a view that exists, written just as the address bar writes it', () => {
  const plain = (s: string) => s.replace(/[^a-z0-9]/gi, ''),
    space = new Set(
      ['', 'passes', 'missions', ...BODIES.map((b) => b.id), ...HOSTS]
        .concat(
          [...HOSTS].map((h) => `sites:${h}`),
          MISSIONS.map((m) => m.id),
          Object.keys(CRAFT_MODEL),
        )
        .map(plain),
    ),
    sights = new Set(
      (JSON.parse(fs.readFileSync('public/wonders/wonders.json', 'utf8')).rows as { id: string }[]).map((w) => w.id),
    );
  for (const p of PAGES) {
    const [, kind, body] = p.view.match(/^(space|stars|galaxies)?X?(.*)$/)!;
    if (kind === 'space') assert.ok(space.has(body), `${p.at}: nothing is called ${body}`);
    else if (kind === 'galaxies' && body[0] === 'w') assert.ok(sights.has(body.slice(1)), `${p.at}: nothing is called ${body}`);
    else if (!kind) {
      const { norad } = decode(p.view);
      assert.equal(encode(norad, false), p.view, p.at);
      state.follow = false;
      state.scope = 'earth';
      state.tonight = '';
    }
  }
});
test('every page has its share picture, and no picture is left from a page that is gone', () => {
  const have = fs
      .readdirSync('public/cards')
      .filter((f) => f.endsWith('.jpg'))
      .sort(),
    want = PAGES.map((p) => `${p.at}.jpg`).sort();
  assert.deepEqual(have, want, 'run npm run cards for a new page, and delete the picture of one you removed');
  assert.ok(render(html, PAGES[0], none, site).includes(`og:image" content="${site}cards/${PAGES[0].at}.jpg"`));
});
test('a page is the app with its own title, text and links', () => {
  for (const p of PAGES) {
    const t = render(html, p, none, site);
    assert.equal(count(t, /<title>/g), 1);
    assert.equal(count(t, /<h1[ >]/g), 1, p.at);
    assert.ok(t.includes(`<link rel="canonical" href="${site}${p.at}/" />`));
    assert.match(t, /<base href="\.\.\/" \/>/);
    assert.match(t, new RegExp(`href="${p.at}/" data-view="${p.view}"[^>]* aria-current="page"`));
    assert.equal(count(t, /aria-current/g), 1);
    assert.equal(count(t, /<!--(share|words)-->/g), 0);
  }
});
test('the opening page links to all of them, and so does the sitemap', () => {
  const t = render(html, null, none, site),
    map = sitemap(none, site);
  assert.ok(t.includes(`<link rel="canonical" href="${site}" />`));
  for (const p of PAGES) {
    assert.ok(t.includes(`<a href="${p.at}/" `), p.at);
    assert.ok(map.includes(`<loc>${site}${p.at}/</loc>`), p.at);
  }
  assert.equal(count(map, /<url>/g), PAGES.length + 1);
});
test('the embedded map waits for a tap, stays out of search results and knows every page', () => {
  const t = framed(html, none);
  assert.match(t, /<body [^>]*data-hud="off" data-embed>/);
  assert.match(t, /<meta name="robots" content="noindex" \/>/);
  assert.match(t, /<base href="\.\.\/" \/>/);
  assert.doesNotMatch(t, /<script[^>]* src=/, 'nothing of the map loads by itself');
  assert.match(t, /import\(new URL\('\/src\/main\.ts'/);
  for (const p of PAGES) assert.ok(t.includes(`data-view="${p.view}"`));
  const dev = framed(html.replace('<head>', '<head><script type="module" src="/@vite/client"></script>'), none);
  assert.match(dev, /import\(new URL\('\/src\/main\.ts'/, 'the dev server’s own script is not the map');
});
test('without an address for the site there are no share tags to point nowhere', () => {
  assert.doesNotMatch(render(html, PAGES[0], none), /og:|canonical/);
});
test('missing data leaves out the numbers and says so, and the page is still made', () => {
  const p = PAGES.find((x) => x.from)!,
    said: string[] = [];
  assert.ok(render(html, p, none, site, (s) => said.push(s)).includes(p.more[0][1].slice(0, 30)));
  assert.match(said.join(), new RegExp(`/${p.at}/ goes without its numbers`));
});
test('the week’s asteroids are those still to come within seven days, soonest first', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oh-')),
    row = (n: string, inDays: number, km: number, lo = km) => ({
      id: n,
      n,
      t: (now - J2000) / DAY + inDays,
      km,
      lo,
      v: 9,
      H: 25,
      D: null,
      far: 0,
    }),
    save = (rows: unknown[]) =>
      fs.writeFileSync(path.join(dir, 'deep/close.json'), JSON.stringify({ generated: '2026-12-23T08:00:00Z', rows }));
  fs.mkdirSync(path.join(dir, 'deep'));
  save([row('2026 AA', 6.9, 5e5), row('2026 BB', -0.1, 1e5), row('2026 CC', 1, 3e6), row('2026 DD', 7.1, 2e5)]);
  assert.deepEqual(
    readFacts(now, dir)
      .passes(7)
      .map((p) => p.name),
    ['2026 CC', '2026 AA'],
  );
  const say = () => PAGES.find((p) => p.at === 'asteroids')!.first(readFacts(now, dir));
  assert.match(
    say(),
    /^<p>2 known asteroids pass .* The nearest is 2026 AA on 30 December, at 500,000 km\. None of them can hit/,
  );
  save([row('2026 AA', 1, 5e5, 3000)]);
  assert.match(say(), /^<p>One known asteroid passes /);
  assert.doesNotMatch(say(), /can hit/, 'never says so when the measurements allow a hit');
  save([]);
  assert.match(say(), /^<p>No known asteroid passes /);
});
test('a link can name one event on a page, and any two things to compare', () => {
  for (const link of [
    'me20270802',
    'mmquadrantids',
    'ml517a5db126e749',
    `me20270802-t${(Date.UTC(2027, 7, 2, 9) / 60000).toString(36)}`,
  ]) {
    decode(link);
    assert.equal(encode(null, link.includes('-t')), link);
  }
  assert.equal(state.item, '20270802');
  state.live = true;
  state.time = Date.now();
  for (const pair of ['earthVjupiter', 'Sh27989-vGnNGC224', 'Dsun-vSpTRAPPIST1']) {
    const { body } = decode(`spaceXpair${pair}`);
    assert.equal(body, `pair${pair}`);
    state.body = `pair:${pair}`;
    assert.equal(encode(null, false), `spaceXpair${pair}`);
  }
  state.view = 'earth';
  state.scope = 'earth';
  state.tonight = state.item = state.body = '';
});
