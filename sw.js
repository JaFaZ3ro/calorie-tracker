// Keeps a copy of the app on the phone so it opens offline.
// RELEASE RULE: raise VERSION by 1 with every change to the app, or phones will not pick it up.
const VERSION = 36;
const PREFIX = 'calorie-tracker-v'; // other sites on the same github.io address share the cache list
const CACHE = PREFIX + VERSION;
const FILES = [
  './',
  'css/styles.css',
  'js/app.js',
  'js/db.js',
  'js/foods.js', 'js/amounts.js', 'js/suggest.js', 'js/plan.js', 'js/targets.js',
  'js/barcode.js',
  'lib/zxing/share.js',
  'lib/zxing/reader/index.js',
  'lib/zxing/zxing_reader.wasm',
  'data/foods.json',
  'data/restaurants.json',
  'data/menus.json', 'data/meals.json',
  'manifest.webmanifest',
  'fonts/schibsted-grotesk.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // All files or none: if one download fails, the old version stays in use.
    await Promise.all(FILES.map(async (file) => {
      const res = await fetch(`${file}?v=${VERSION}`, { cache: 'reload' });
      if (!res.ok) throw new Error(`${file}: ${res.status}`);
      await cache.put(file, res);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Only old copies of the app's files are removed. Saved food is in IndexedDB and is never touched here.
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  const home = new URL(self.registration.scope).pathname;
  const key = url.pathname === `${home}index.html` ? './' : event.request;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(key, { ignoreSearch: true })) ?? fetch(event.request);
  })());
});
