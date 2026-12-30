const CACHE_NAME = 'retaj-medical-v6';
const STATIC_ICONS_TO_CACHE = [
  './logo.png',
  './favicon.ico',
  './favicon.png',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => Promise.allSettled(STATIC_ICONS_TO_CACHE.map((url) => cache.add(url))))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      const staleCaches = cacheNames.filter((name) => name !== CACHE_NAME);
      const hadOldRetajCache = staleCaches.some((name) => name.startsWith('retaj-medical'));

      await Promise.all(staleCaches.map((name) => caches.delete(name)));
      await self.clients.claim();

      // If upgrading from an older Retaj SW cache, force open tabs to reload from the network
      // so even tabs running an older JS bundle immediately receive the latest live version.
      if (hadOldRetajCache) {
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: false
        });
        await Promise.all(
          windowClients.map(async (client) => {
            try {
              if ('navigate' in client && client.url) {
                await client.navigate(client.url);
              }
            } catch {
              // Ignore navigation errors on restricted/closed clients
            }
          })
        );
      }
    })()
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

  // Always bypass cache for HTML navigations, JS/CSS bundles, manifest, sw.js, and API/auth paths
  // so every live deployment appears immediately on desktop, mobile, and installed PWAs.
  const isIconAsset =
    url.pathname.endsWith('/logo.png') ||
    url.pathname.endsWith('/favicon.ico') ||
    url.pathname.endsWith('/favicon.png') ||
    url.pathname.endsWith('/pwa-192x192.png') ||
    url.pathname.endsWith('/pwa-512x512.png') ||
    url.pathname.endsWith('/apple-touch-icon.png');

  if (!isIconAsset) {
    return;
  }

  // Network-First with cache fallback only for static app icons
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
