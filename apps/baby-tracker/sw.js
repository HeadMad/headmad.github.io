/* Service worker приложения Малыш — трекер новорожденного (scope: /apps/baby-tracker/)
   Сгенерировано scripts/make_pwa_files.py — не править руками, поднимайте version в app.json. */
const VERSION = 'v1.1.1';
const CACHE_PREFIX = 'app-baby-tracker-';
const SLUG = 'baby-tracker';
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
  "./push-config.js",
  "./push-sw.js",
  "./push.js",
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
          // удаляем все кеши этого приложения, включая легаси-кеши самодельных
          // service worker'ов (например `baby-tracker-v1`): иначе старый app.js
          // переживёт обновление и приложение сломается
          .filter((key) => key !== CACHE && key.includes(SLUG))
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
          // cacheName обязателен: голый caches.match() ищет по ВСЕМ кешам origin
          // и может вернуть файл из чужого кеша — это ломает обновление
          return (await caches.match(request, { cacheName: CACHE })) ||
            (await caches.match('./index.html', { cacheName: CACHE })) || Response.error();
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(request, { cacheName: CACHE });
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

importScripts('./push-sw.js');   // push + notificationclick
