const CACHE_PREFIX = 'risky-weather-';
const CACHE_NAME = CACHE_PREFIX + 'v5';

// Relative to this worker's own URL so the same list works at /repo/ and at
// the domain root. This is the current entrypoint, styles, data files and
// every module the app imports (including optional blocks shown on demand).
const CORE_ASSETS = [
  './',
  './index.html',
  './projections.html',
  './style.css',
  './favicon.ico',
  './site.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './education-lessons.yml',
  './daily-events.yml',
  './modules/i18n.js',
  './modules/units.js',
  './modules/model_registry.js',
  './modules/climate_projections.js',
  './modules/verification.js',
  './modules/location.js',
  './modules/storage.js',
  './modules/calculations.js',
  './modules/api.js',
  './modules/battles.js',
  './modules/ui.js',
  './modules/geo.js',
  './modules/history.js',
  './modules/climate_data.js',
  './modules/scenario.js',
  './modules/alerts.js',
  './modules/actions.js',
  './modules/connection.js',
  './modules/app.js',
  './modules/education.js',
  './modules/stripes.js',
  './modules/stripes.css',
  './modules/carbon.js',
  './modules/carbon_live.js',
  './modules/warming.js',
  './modules/emissions.js',
  './modules/rss.js',
  './modules/cat.js',
  './modules/climate_api.js',
  './modules/climate_page.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const failed = [];
    await Promise.all(CORE_ASSETS.map(async (url) => {
      try { await cache.add(url); }
      catch (error) { failed.push(url); console.warn('SW install: could not cache', url, error); }
    }));
    if (failed.length) {
      // Do not claim this build is ready when its required shell is incomplete.
      // Remove only this new, inactive version cache; the old worker stays active.
      await caches.delete(CACHE_NAME);
      throw new Error(`Service worker install incomplete: ${failed.join(', ')}`);
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    // Cache storage is shared by every project on github.io. Only delete
    // caches owned by this app.
    keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key))
  )));
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (error) { return; }
  // Weather, alert, RSS and proxy APIs are third-party; never intercept them.
  if (url.origin !== self.location.origin) return;

  // Network-first: fresh static files when online, cached copies when offline.
  // Navigation may fall back to the cached index. Scripts, JSON and YAML may
  // not: returning HTML for a failed script or data request would be wrong.
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        } catch (error) { /* caching is best effort */ }
      }
      return response;
    } catch (error) {
      const cached = await caches.match(request);
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const fallback = await caches.match('./index.html');
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
