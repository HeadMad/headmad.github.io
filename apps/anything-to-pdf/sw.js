/* Service worker приложения Anything To PDF (scope: /apps/anything-to-pdf/)
   Сгенерировано scripts/make_pwa_files.py — не править руками, поднимайте version в app.json. */
const VERSION = 'v1.0.1';
const CACHE_PREFIX = 'app-anything-to-pdf-';
const CACHE = `${CACHE_PREFIX}${VERSION}`;

const ASSETS = [
  "./",
  "./app.css",
  "./app.js",
  "./app.json",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./index.html",
  "./manifest.webmanifest",
  "./vendor/DejaVuSansMono.ttf",
  "./vendor/fontkit.umd.min.js",
  "./vendor/jspdf.umd.min.js",
  "./vendor/pdf-lib.min.js",
  "../../shared/backlink.css",
  "../../shared/fonts/dm-sans-latin-ext.woff2",
  "../../shared/fonts/dm-sans-latin.woff2",
  "../../shared/fonts/fonts.css",
  "../../shared/fonts/inter-cyrillic-ext.woff2",
  "../../shared/fonts/inter-cyrillic.woff2",
  "../../shared/fonts/inter-latin-ext.woff2",
  "../../shared/fonts/inter-latin.woff2",
  "../../shared/fonts/jetbrains-mono-cyrillic-ext.woff2",
  "../../shared/fonts/jetbrains-mono-cyrillic.woff2",
  "../../shared/fonts/jetbrains-mono-latin-ext.woff2",
  "../../shared/fonts/jetbrains-mono-latin.woff2",
  "../../shared/fonts/space-grotesk-latin-ext.woff2",
  "../../shared/fonts/space-grotesk-latin.woff2",
  "../../shared/pwa.js",
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => null))
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          return (await caches.match(request)) || (await caches.match('./index.html')) || Response.error();
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok && response.type === 'basic') {
          const cache = await caches.open(CACHE);
          cache.put(request, response.clone());
        }
        return response;
      } catch {
        return Response.error();
      }
    })()
  );
});
