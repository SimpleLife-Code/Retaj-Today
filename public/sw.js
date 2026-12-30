const CACHE_NAME = 'retaj-medical-v5';
const STATIC_ICONS_TO_CACHE = [
  './manifest.json',
  './logo.png',
  './favicon.ico',
  './favicon.png',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(STATIC_ICONS_TO_CACHE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames.map((name) => {
            if (name !== CACHE_NAME) {
              return caches.delete(name);
            }
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  // Never intercept cross-origin requests (Firebase, Google Auth, fonts, CDNs)
  if (url.origin !== self.location.origin) return;

  // Never cache HTML navigations, JS/CSS bundles, or API/auth paths
  // so every published update appears immediately on live & mobile apps.
  const isNavigation =
    event.request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html');
  const isAppBundle =
    url.pathname.includes('/assets/') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('/sw.js');
  const isBackendOrAuth =
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/__/') ||
    url.pathname.includes('firestore') ||
    url.pathname.includes('identitytoolkit');

  if (isNavigation || isAppBundle || isBackendOrAuth) {
    return;
  }

  // Network-First with cache fallback only for static icons and manifest
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const copy = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return networkResponse;
      })
      .catch(() => caches.match(event.request))
  );
});
