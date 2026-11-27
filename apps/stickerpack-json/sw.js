/* Service worker приложения Nano Banana Constructor (scope: /apps/stickerpack-json/)
   Сгенерировано scripts/make_pwa_files.py — не править руками, поднимайте version в app.json. */
const VERSION = 'v1.0.1';
const CACHE_PREFIX = 'app-stickerpack-json-';
const CACHE = `${CACHE_PREFIX}${VERSION}`;

const ASSETS = [
  "./",
  "./app.json",
  "./data-appearances.js",
  "./data-sticker-options.js",
  "./data-styles.js",
  "./data-template.js",
  "./fonts/bad-script-cyrillic-ext.woff2",
  "./fonts/bad-script-cyrillic.woff2",
  "./fonts/bad-script-latin-ext.woff2",
  "./fonts/bad-script-latin.woff2",
  "./fonts/caveat-cyrillic-ext.woff2",
  "./fonts/caveat-cyrillic.woff2",
  "./fonts/caveat-latin-ext.woff2",
  "./fonts/caveat-latin.woff2",
  "./fonts/comfortaa-cyrillic-ext.woff2",
  "./fonts/comfortaa-cyrillic.woff2",
  "./fonts/comfortaa-latin-ext.woff2",
  "./fonts/comfortaa-latin.woff2",
  "./fonts/fonts.css",
  "./fonts/inter-cyrillic-ext.woff2",
  "./fonts/inter-cyrillic.woff2",
  "./fonts/inter-latin-ext.woff2",
  "./fonts/inter-latin.woff2",
  "./fonts/marck-script-cyrillic.woff2",
  "./fonts/marck-script-latin-ext.woff2",
  "./fonts/marck-script-latin.woff2",
  "./fonts/montserrat-cyrillic-ext.woff2",
  "./fonts/montserrat-cyrillic.woff2",
  "./fonts/montserrat-latin-ext.woff2",
  "./fonts/montserrat-latin.woff2",
  "./fonts/nunito-cyrillic-ext.woff2",
  "./fonts/nunito-cyrillic.woff2",
  "./fonts/nunito-latin-ext.woff2",
  "./fonts/nunito-latin.woff2",
  "./fonts/open-sans-cyrillic-ext.woff2",
  "./fonts/open-sans-cyrillic.woff2",
  "./fonts/open-sans-latin-ext.woff2",
  "./fonts/open-sans-latin.woff2",
  "./fonts/pacifico-cyrillic-ext.woff2",
  "./fonts/pacifico-cyrillic.woff2",
  "./fonts/pacifico-latin-ext.woff2",
  "./fonts/pacifico-latin.woff2",
  "./fonts/roboto-cyrillic-ext.woff2",
  "./fonts/roboto-cyrillic.woff2",
  "./fonts/roboto-latin-ext.woff2",
  "./fonts/roboto-latin.woff2",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./index.html",
  "./manifest.webmanifest",
  "../../shared/backlink.css",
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
