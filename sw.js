const VERSION = 'kuji-v8';
const SHELL = `${VERSION}-shell`;

const PRECACHE = [
  './',
  './index.html',
  // Page styles and code. Served cache-first by full URL, so index.html
  // bumps the ?v= on both whenever either file changes.
  './site.css?v=2026-12-01i',
  './site.js?v=2026-12-01i',
  './manifest.webmanifest',
  './img/opt/logo-320.webp',
  './data/raw-sets.js?v=2026-12-01i',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(SHELL)
      // cache: 'reload' skips the browser's own HTTP cache, so a new version
      // never stores a stale copy of a file it just replaced.
      .then((c) => c.addAll(PRECACHE.map((u) => new Request(u, {cache: 'reload'}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

function networkFirst(req) {
  return fetch(req).then((resp) => {
    if (resp && resp.ok) {
      const copy = resp.clone();
      caches.open(SHELL).then((c) => c.put(req, copy));
    }
    return resp;
  }).catch(() => caches.match(req));
}

function cacheFirst(req) {
  return caches.match(req).then((cached) =>
    cached || fetch(req).then((resp) => {
      if (resp && resp.ok) {
        const copy = resp.clone();
        caches.open(SHELL).then((c) => c.put(req, copy));
      }
      return resp;
    })
  );
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Anything that changes when the catalogue is updated must be network-first.
  // data/raw-sets.js is the figure catalogue itself: served cache-first it
  // would pin returning visitors to a stale set list until VERSION changed,
  // pairing new page code with an old catalogue. Art and fonts stay
  // cache-first because they are effectively immutable.
  const isFreshAsset =
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/manifest.webmanifest') ||
    url.pathname.endsWith('/data/raw-sets.js') ||
    url.pathname.endsWith('/data/ebay-prices.json') ||
    url.pathname.endsWith('/data/mercari-prices.json') ||
    // shop prices can be refreshed more than once a day
    url.pathname.endsWith('/data/retail-prices.json') ||
    url.pathname.endsWith('/data/figure-sizes.json');

  e.respondWith(isFreshAsset ? networkFirst(req) : cacheFirst(req));
});
