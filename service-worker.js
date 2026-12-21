const CACHE_NAME = 'risky-weather-v3';
// Relative to the service worker's own location, so this works under
// https://<user>.github.io/<repo>/ as well as at a domain root.
const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './favicon.ico',
  './site.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(CORE_ASSETS);
    } catch (e) {
      // Do not block installation if an optional asset is unavailable.
      console.warn('SW install: cache.addAll failed', e);
    }
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
    ))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (e) { return; }
  // Leave third-party weather, alert and news APIs alone.
  if (url.origin !== self.location.origin) return;

  // Network-first: users get refreshed static files when online, with a
  // cached fallback when offline. This avoids serving stale scoring code
  // after a deployment just because a cache entry exists.
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        } catch (e) { /* caching is best effort */ }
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
