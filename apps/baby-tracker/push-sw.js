/* Обработчики push для service worker «Малыша».
   Подключается из sw.js строкой importScripts('./push-sw.js'). */

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (err) {
    data = { body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Малыш';
  const options = {
    body: data.body || 'Пора выпить стакан воды',
    tag: data.tag || 'baby-water',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    lang: 'ru',
    data: { url: data.url || './' },
    renotify: true,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const scope = self.registration.scope;
  const target = new URL((event.notification.data && event.notification.data.url) || './', scope).href;

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        if (client.url.startsWith(scope)) {
          await client.focus();
          return;
        }
      }
      await self.clients.openWindow(target);
    })()
  );
});
