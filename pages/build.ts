/**
 * Turns each entry in list.ts into a page. A page is the same app opened from its own folder, with its own title, text and share tags,
 * so there is nothing to keep in step by hand. The dev server serves them at the same addresses.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { esc } from '../src/dom.ts';
import { CALENDARS, KINDS } from './calendars.ts';
import { NoData, readFacts, type Facts } from './facts.ts';
import { PAGES, type Page } from './list.ts';

type Say = (note: string) => void;
const HOME = 'Overhead';

function put(html: string, what: RegExp, by: string): string {
  if (!what.test(html)) throw new Error(`index.html has nothing that matches ${what}, so its pages can't be made`);
  return html.replace(what, () => by);
}
const head = (html: string) => ({
  title: html.match(/<title>([^<]+)</)![1],
  description: html.match(/name="description"\s+content="([^"]+)"/)![1],
});
/** What a link looks like in chats and search results. These need full addresses, so they are only added when the site's is known. */
function tags(at: string, title: string, description: string, site: string): string {
  if (!site) return '';
  const url = site + (at && at + '/'),
    own = at && fs.existsSync(`public/cards/${at}.jpg`),
    meta = (key: string, id: string, content: string) => `<meta ${key}="${id}" content="${content}" />`;
  return [
    `<link rel="canonical" href="${url}" />`,
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', HOME),
    meta('property', 'og:url', url),
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    meta('property', 'og:image', site + (own ? `cards/${at}.jpg` : 'share.jpg')),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    meta(
      'property',
      'og:image:alt',
      own
        ? title
        : 'The Earth from space, with the words: Overhead. Explore from the edge of the universe to the satellites overhead.',
    ),
    meta('name', 'twitter:card', 'summary_large_image'),
  ].join('\n    ');
}
/** Links to every page. The app reads them too: they tell it which views have an address and a title of their own. */
function links(html: string, at: string): string {
  const one = (to: string, view: string, name: string, title: string) =>
    `<a href="${to ? to + '/' : './'}" data-view="${view}" data-title="${esc(title)}"${to === at ? ' aria-current="page"' : ''}>${esc(name)}</a>`;
  return `<nav aria-label="Popular views"><h2>Popular views</h2>${[
    one('', '', 'The whole map', head(html).title),
    ...PAGES.map((p) => one(p.at, p.view, p.name, titleOf(p))),
  ].join('')}</nav>`;
}
export const titleOf = (p: Page) => `${p.title} | ${HOME}`;

/** index.html as the page `p`, or as the opening view without one. */
export function render(html: string, p: Page | null, f: Facts, site = '', say: Say = () => {}): string {
  const home = head(html),
    at = p?.at ?? '',
    title = p ? esc(titleOf(p)) : home.title,
    about = p ? esc(p.description) : home.description,
    nav = links(html, at);
  html = put(html, /<!--share-->/, tags(at, title, about, site));
  if (!p) return put(html, /<!--words-->/, nav);
  let first = '';
  try {
    first = p.first(f);
  } catch (e) {
    if (!(e instanceof NoData)) throw e;
    say(`/${at}/ goes without its numbers: ${e.message}`);
  }
  html = put(html, /<base href="\.\/" \/>/, '<base href="../" />');
  html = put(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
  html = put(html, /(name="description"\s+content=)"[^"]*"/, `name="description" content="${about}"`);
  html = put(html, /<noscript>[\s\S]*<\/noscript>/, '<noscript><p>The live map needs JavaScript and WebGL.</p></noscript>');
  html = put(html, /<div id="words" hidden><!--words--><\/div>/, '');
  return put(
    html,
    /<div id="view"><\/div>/,
    `<div id="view" data-page="${at}"><h1>${esc(p.title)}</h1><div class="scroll">${first}<div id="words"><article>${p.more
      .map(([q, a]) => `<h2>${esc(q)}</h2><p>${esc(a)}</p>`)
      .join('')}</article>${nav}</div></div></div>`,
  );
}
/** The folder of the map that other websites can put in a frame. */
const EMBED = 'embed';
/** A picture until someone taps it, because the map downloads far more than an article should without being asked. */
export function framed(html: string, f: Facts): string {
  const app = /<script type="module"[^>]* src="((?!\/@vite)[^"]+)"><\/script>/, // the dev server adds a script of its own
    src = html.match(app)?.[1];
  html = render(put(html, app, ''), null, f);
  html = put(html, /<base href="\.\/" \/>/, '<base href="../" />\n    <meta name="robots" content="noindex" />');
  return put(
    html,
    /<body data-view="earth">/,
    `<body data-view="earth" data-hud="off" data-embed>
    <style>
      #play { position: fixed; inset: 0; z-index: 99; width: 100%; padding: 0; border: 0; cursor: pointer; background: #04070f; }
      #play img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
      #play span { position: absolute; left: 50%; bottom: 7%; transform: translateX(-50%); padding: 11px 20px; border: 1px solid #e8eefa; border-radius: 7px; white-space: nowrap;
        background: rgba(4, 7, 15, 0.7); color: #e8eefa; font: 400 16px/1.2 Anek, system-ui, sans-serif; transition: border-color 260ms, color 260ms; }
      #play:hover span { border-color: #8fbcff; color: #8fbcff; }
    </style>
    <button id="play" type="button"><img alt="" /><span>Explore in 3D</span></button>
    <script type="module">
      const play = document.getElementById('play'),
        picture = play.querySelector('img'),
        view = location.hash.slice(1).replace(/(^|-)[zq][a-z0-9]+/g, '').replace(/(^|-)t[0-9a-z]+$/, '').replace(/^(m[a-z])[a-z0-9]+$/, '$1'),
        page = [...document.querySelectorAll('#words nav a')].find((a) => a.dataset.view === view && view);
      picture.onerror = () => (picture.onerror = null, picture.src = 'share.jpg');
      picture.src = page ? 'cards/' + page.getAttribute('href').slice(0, -1) + '.jpg' : 'share.jpg';
      play.onclick = async () => {
        play.disabled = true;
        play.lastElementChild.textContent = 'Loading';
        try {
          await import(new URL('${src}', document.baseURI).href);
          play.remove();
        } catch {
          play.disabled = false;
          play.lastElementChild.textContent = 'It didn’t load. Try again';
        }
      };
    </script>`,
  );
}
export function sitemap(f: Facts, site: string): string {
  const when = (p: Page) => {
    try {
      return p.from ? `<lastmod>${f.updated(p.from)}</lastmod>` : '';
    } catch (e) {
      if (e instanceof NoData) return '';
      throw e;
    }
  };
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
    `<url><loc>${site}</loc></url>`,
    ...PAGES.map((p) => `<url><loc>${site}${p.at}/</loc>${when(p)}</url>`),
  ].join('\n')}\n</urlset>\n`;
}
/** Where a link to a page that has been removed ends up. */
const gone = (site: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Page not found | ${HOME}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      @font-face { font-family: Anek; src: url(${site}api/anek-latin.woff2) format('woff2'); font-weight: 100 800; font-display: swap; }
      body { margin: 0; min-height: 100vh; display: grid; place-content: center; justify-items: start; background: #04070f; color: #e8eefa; font: 400 16px/1.5 Anek, system-ui, sans-serif; }
      div { display: flex; align-items: center; gap: 10px; font-size: 18px; }
      svg { width: 26px; height: 26px; fill: none; stroke: #8fbcff; stroke-width: 2.4; stroke-linecap: round; }
      circle { fill: #fff; stroke: none; }
      h1 { margin: 26px 0 22px; font-size: 37px; font-weight: 250; line-height: 1.05; }
      a { padding: 9px 16px; border: 1px solid #e8eefa; border-radius: 7px; color: inherit; text-decoration: none; }
      a:hover { border-color: #8fbcff; color: #8fbcff; }
    </style>
  </head>
  <body>
    <div><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 23a12 12 0 0 1 24 0"/><circle cx="21.5" cy="7.5" r="2.4"/></svg>Overhead</div>
    <h1>This page isn’t here</h1>
    <a href="${site}">Open the live map of space</a>
  </body>
</html>
`;

export function pages(address = process.env.SITE_URL ?? ''): Plugin {
  const site = address && address.replace(/\/+$/, '') + '/';
  let out = 'dist',
    say: Say = console.warn;
  return {
    name: 'pages',
    configResolved(c) {
      out = path.resolve(c.root, c.build.outDir);
      say = (t) => c.logger.warn(t);
    },
    transformIndexHtml(html, { server, originalUrl }) {
      if (!server) return;
      const at = new URL(originalUrl ?? '/', 'http://x').pathname.replace(/^\/|\/$/g, '');
      if (at === EMBED) return framed(html, readFacts());
      return render(html, PAGES.find((p) => p.at === at) ?? null, readFacts(), site, say);
    },
    writeBundle(_, bundle) {
      const mine = Object.keys(bundle).filter((f) => f.startsWith('assets/'));
      fs.writeFileSync(
        path.join(out, 'sw.js'),
        put(fs.readFileSync(new URL('./offline.js', import.meta.url), 'utf8'), /BUILD = \[\]/, `BUILD = ${JSON.stringify(mine)}`),
      );
      const file = path.join(out, 'index.html'),
        html = fs.readFileSync(file, 'utf8'),
        f = readFacts();
      for (const p of PAGES) {
        const dir = path.join(out, p.at);
        if (['api', CALENDARS, EMBED].includes(p.at) || [dir, path.join('live', p.at)].some((d) => fs.existsSync(d)))
          throw new Error(`A page can't use the address /${p.at}/: the site has files there already`);
        fs.mkdirSync(dir);
        fs.writeFileSync(path.join(dir, 'index.html'), render(html, p, f, site, say));
      }
      fs.mkdirSync(path.join(out, EMBED));
      fs.writeFileSync(path.join(out, EMBED, 'index.html'), framed(html, f));
      fs.writeFileSync(file, render(html, null, f, site, say));
      if (!site) return;
      fs.writeFileSync(path.join(out, 'sitemap.xml'), sitemap(f, site));
      fs.writeFileSync(path.join(out, '404.html'), gone(site));
      fs.mkdirSync(path.join(out, CALENDARS));
      for (const [what, make] of KINDS)
        try {
          for (const [name, text] of make(f, site)) fs.writeFileSync(path.join(out, CALENDARS, name), text);
        } catch (e) {
          if (!(e instanceof NoData)) throw e;
          say(`The ${what} can't be made: ${e.message}`);
        }
    },
  };
}
