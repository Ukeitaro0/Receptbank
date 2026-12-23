/* Enkel offline-cache: nätet först, cache som reserv. */
const CACHE = 'receptbank-v5';
const FILES = ['./', 'index.html', 'css/style.css', 'js/data.js', 'js/recipes.js', 'js/plates.js', 'js/app.js', 'fonts/familjen-grotesk.woff2', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== location.origin) return;
  /* no-cache: fråga alltid servern om filen är ändrad, annars kan en uppdatering dröja. */
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request.url, c)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
