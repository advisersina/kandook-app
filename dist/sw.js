/* Kandook minimal, non-blocking service worker. Never intercepts HTML navigations. */
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      } catch (e) {
        // ignore cache cleanup errors
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  // Never block or intercept HTML navigation requests.
  if (req.mode === 'navigate' || req.destination === 'document') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Pass-through to network (no caching, no blocking).
});
