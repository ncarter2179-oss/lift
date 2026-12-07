// Works offline: always tries the newest files first, and uses the saved copy when there is no signal.
const CACHE = 'lift-15';
const FILES = ['./', 'index.html', 'plan.js', 'rules.js', 'scan.js', 'app.js', 'manifest.json', 'widget.js', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
// Only this app's own old copies: other sites can share this web address.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lift-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await fetch(e.request, {cache: 'no-cache', signal: AbortSignal.timeout(4000)});
      if (r.ok) await c.put(e.request, r.clone());
      return r;
    } catch {
      return (await c.match(e.request, {ignoreSearch: true})) || (e.request.mode === 'navigate' && await c.match('index.html')) || Response.error();
    }
  })());
});
