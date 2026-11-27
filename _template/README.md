# Шаблон приложения

Копируйте папку целиком и переименуйте в свой slug (латиница, через дефис):

```bash
cp -r _template apps/my-app
```

Дальше по шагам:

1. `apps/my-app/index.html` — разметка. Замените `<title>`, `<h1>`, описание.
2. `apps/my-app/app.css` — стили. Общие токены и кнопки уже приходят из `../../shared/app.css`.
3. `apps/my-app/app.js` — логика. `registerServiceWorker()` и `createInstallController()`
   из `../../shared/pwa.js` уже подключены.
4. `apps/my-app/app.json` — метаданные для каталога (slug = имя папки!).
5. `apps/my-app/manifest.webmanifest` — манифест PWA: `name`, `short_name`, `theme_color`.
6. `apps/my-app/sw.js` — поменяйте `VERSION` и список `ASSETS` под свои файлы.
7. Иконки: положите `icon-192.png`, `icon-512.png`, `icon-maskable-192.png`,
   `icon-maskable-512.png` и `apple-touch-icon.png` в `apps/my-app/icons/`.
8. Пересоберите каталог:

```bash
node scripts/build-catalog.mjs
```

Правила, чтобы приложение осталось рабочим офлайн:

- только относительные пути внутри своей папки (`./app.css`, `icons/...`),
  общие файлы — через `../../shared/...`;
- никаких внешних CDN-скриптов и шрифтов — иначе офлайн сломается;
- все данные пользователя — в `localStorage` (или IndexedDB), без бэкенда;
- `start_url` и `scope` в манифесте — `"./"`;
- после изменений поднимайте `VERSION` в `sw.js`, иначе браузер отдаст старый кэш.
