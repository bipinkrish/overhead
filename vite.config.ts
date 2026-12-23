import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** live/ holds the fetched data (npm run data). It is served and built at the same addresses as public/. */
export function live(): Plugin {
  const root = path.resolve('live');
  let out = 'dist';
  return {
    name: 'live-data',
    configResolved(c) {
      out = path.resolve(c.root, c.build.outDir);
      if (!fs.existsSync(root))
        c.logger.warn('No data in live/ yet, so satellites, spacecraft and stars will be missing. Get it with: npm run data');
    },
    configureServer(s) {
      s.middlewares.use((q, r, next) => {
        const f = path.join(root, path.normalize(decodeURIComponent(new URL(q.url ?? '/', 'http://x').pathname)));
        if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return next();
        r.setHeader('content-type', f.endsWith('.json') ? 'application/json' : f.endsWith('.webp') ? 'image/webp' : 'text/csv');
        fs.createReadStream(f).pipe(r);
      });
    },
    closeBundle() {
      if (fs.existsSync(root)) fs.cpSync(root, out, { recursive: true });
    },
  };
}

/** What a link to the site looks like in chats and search results. These need full addresses, so they are only added when SITE_URL is set. */
export function share(site = process.env.SITE_URL ?? ''): Plugin {
  return {
    name: 'share-tags',
    transformIndexHtml(html) {
      if (!site) return;
      const url = site.replace(/\/+$/, '') + '/',
        title = html.match(/<title>([^<]+)</)![1],
        description = html.match(/name="description"\s+content="([^"]+)"/)![1],
        meta = (key: 'name' | 'property', id: string, content: string) => ({ tag: 'meta', attrs: { [key]: id, content }, injectTo: 'head' as const });
      return [
        { tag: 'link', attrs: { rel: 'canonical', href: url }, injectTo: 'head' },
        meta('property', 'og:type', 'website'),
        meta('property', 'og:site_name', 'Overhead'),
        meta('property', 'og:url', url),
        meta('property', 'og:title', title),
        meta('property', 'og:description', description),
        meta('property', 'og:image', `${url}share.jpg`),
        meta('property', 'og:image:width', '1200'),
        meta('property', 'og:image:height', '630'),
        meta('property', 'og:image:alt', 'The Earth from space, with the words: Overhead. Zoom from the Earth to the edge of the universe.'),
        meta('name', 'twitter:card', 'summary_large_image'),
      ];
    },
  };
}

export default defineConfig({
  base: './', // relative, so the build works from any folder
  plugins: [live(), share()],
  build: { target: 'es2022', assetsInlineLimit: 200_000, chunkSizeWarningLimit: 1500, modulePreload: { polyfill: false } },
  worker: { format: 'es' },
});
