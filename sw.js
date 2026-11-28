/* Service worker каталога (scope: /) */
const VERSION = 'v1.0.1';
const CACHE_PREFIX = 'catalog-';
const SHELL_CACHE = `${CACHE_PREFIX}shell-${VERSION}`;
const RUNTIME_CACHE = `${CACHE_PREFIX}runtime-${VERSION}`;

const SHELL_ASSETS = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './assets/css/catalog.css',
  './assets/js/catalog.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/favicon.svg',
];
// apps.json намеренно НЕ в shell-кэше: список приложений меняется, а shell-кэш
// переустанавливается только при смене VERSION. Кэшируется в runtime-кэш через
// network-first (см. обработчик fetch) — свежесть важнее скорости.

/* ------------------------------- install ------------------------------- */

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // Поштучно: один отсутствующий файл не должен ломать установку.
      await Promise.all(
        SHELL_ASSETS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
        )
      );
      await self.skipWaiting();
    })()
  );
});

/* ------------------------------- activate ------------------------------ */

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Удаляем только свои кэши: у приложений в apps/* свои области и свои кэши.
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

/* -------------------------------- helpers ------------------------------ */

const isSameOrigin = (url) => new URL(url).origin === self.location.origin;

const isStaticAsset = (pathname) =>
  /\.(?:css|js|mjs|png|jpe?g|svg|webp|avif|gif|ico|woff2?|ttf|json|webmanifest)$/i.test(pathname);

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (fallbackUrl) {
      const fallback = await caches.match(fallbackUrl);
      if (fallback) return fallback;
    }
    throw error;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await caches.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  return cached || (await network) || Response.error();
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const cache = await caches.open(RUNTIME_CACHE);
  const response = await fetch(request);
  if (response && response.ok && response.type === 'basic') {
    cache.put(request, response.clone());
  }
  return response;
}

/* --------------------------------- fetch ------------------------------- */

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;
  if (!isSameOrigin(request.url)) return;

  const url = new URL(request.url);

  // Навигация: сеть → кэш → офлайн-страница.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, './offline.html'));
    return;
  }

  // Список приложений — показываем из кэша, обновляем в фоне.
  if (url.pathname.endsWith('/apps.json')) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  // Статика и манифесты — из кэша.
  if (isStaticAsset(url.pathname)) {
    event.respondWith(cacheFirst(request));
  }
});

/* ------------------------------ сообщения ------------------------------ */

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
