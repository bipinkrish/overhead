import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { pages } from './pages/build.ts';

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

export default defineConfig({
  base: './', // relative, so the build works from any folder
  plugins: [live(), pages()],
  build: { target: 'es2022', assetsInlineLimit: 200_000, chunkSizeWarningLimit: 1500, modulePreload: { polyfill: false } },
  worker: { format: 'es' },
});
