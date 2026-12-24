/**
 * Keeps the installed app working without a connection. The site registers it only once it has been installed (src/install.ts),
 * so people who just look around never have files kept for them. pages/build.ts puts it at /sw.js and fills in BUILD.
 */
const BUILD = [], // this build's own files, whose names change whenever they do
  KEEP = 'overhead',
  HOME = self.registration.scope,
  ok = (r) => r.ok && r.type === 'basic';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      const box = await caches.open(KEEP);
      for (const q of await box.keys())
        if (q.url.startsWith(HOME + 'assets/') && !BUILD.includes(q.url.slice(HOME.length))) await box.delete(q);
      await self.clients.claim();
    })(),
  ),
);
/** The newest copy, or the kept one without a connection. */
async function newest(q) {
  const box = await caches.open(KEEP);
  try {
    const r = await fetch(q);
    if (ok(r)) await box.put(q, r.clone());
    return r;
  } catch (e) {
    const had = await box.match(q, { ignoreVary: true });
    if (had) return had;
    // a page that was never opened: the whole map instead
    if (q.mode === 'navigate' && (await box.match(HOME))) return Response.redirect(HOME);
    throw e;
  }
}
/** The kept copy at once. One that can change under the same name is fetched again behind it, for next time. */
async function kept(q, fixed, wait) {
  const box = await caches.open(KEEP),
    had = await box.match(q, { ignoreVary: true }),
    get = async () => {
      const r = await fetch(q);
      if (ok(r)) await box.put(q, r.clone());
      return r;
    };
  if (!had) return get();
  if (!fixed) wait(get().catch(() => {}));
  return had;
}
self.addEventListener('fetch', (e) => {
  const q = e.request;
  if (q.method !== 'GET' || !q.url.startsWith(HOME) || q.headers.has('range')) return;
  const at = q.url.slice(HOME.length);
  if (q.mode === 'navigate' || at.startsWith('data/')) e.respondWith(newest(q));
  else e.respondWith(kept(q, at.startsWith('assets/'), (p) => e.waitUntil(p)));
});
/** What the page had loaded before this was here to see it. The browser still has the files, so this rarely downloads them again. */
self.addEventListener('message', (e) =>
  e.waitUntil(
    (async () => {
      const box = await caches.open(KEEP);
      for (const url of e.data)
        if (url.startsWith(HOME) && !(await box.match(url))) {
          const r = await fetch(url).catch(() => null);
          if (r && ok(r)) await box.put(url, r);
        }
    })(),
  ),
);
