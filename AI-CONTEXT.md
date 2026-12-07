# AI-CONTEXT — точка входа для ИИ-агента

Этот файл написан для того, чтобы любой следующий ИИ (или человек), которому поручат вести этот
репозиторий, мог начать работу без перечитывания всей истории. Читай его первым, затем `README.md`,
затем `_template/README.md`.

Репозиторий: `https://github.com/HeadMad/headmad.github.io` · ветка `main` · владелец: HeadMad (Pavel Kovalenko).
Живой сайт: `https://headmad.github.io/`.

---

## 1. Что это

GitHub Pages пользователя, превращённый в **каталог одностраничных веб-приложений**.

- Корень репозитория — сам каталог, и он **тоже PWA** (устанавливается на домашний экран).
- Каждое приложение лежит в своей папке `apps/<slug>/` и **само является отдельной PWA**:
  свой `manifest.webmanifest`, свой `sw.js`, свои иконки, свой scope.
- Приложения статические: без бэкенда, без сборки, без зависимостей в `node_modules`.
  Все пользовательские данные — в `localStorage`/IndexedDB браузера.
- Всё должно **работать офлайн** после первого открытия. Это главное требование, а не пожелание.

## 2. Жёсткие правила (нарушение ломает офлайн или установку)

| Правило | Почему |
|---|---|
| `slug` в `apps/<slug>/app.json` **точно равен** имени папки | ссылки в каталоге строятся как `apps/<slug>/` |
| Только **относительные** пути внутри папки приложения (`./app.js`, `icons/…`) | приложение можно перенести, домен не зашит |
| Общие файлы — через `../../shared/…` | не дублируем CSS/логику по приложениям |
| **Никаких внешних CDN**, шрифтов и скриптов | офлайн и приватность; всё нужное — в `vendor/` рядом |
| `start_url` и `scope` в манифесте = `"./"` | PWA ставится с корректной областью |
| После любой правки файлов приложения — поднять `VERSION` в его `sw.js` | иначе браузер отдаст старый кэш |
| Никаких абсолютных путей вида `/apps/...` | сайт должен работать и из подпапки |
| `apps.json` не править руками | он генерируется; правки затрутся CI |

## 3. Карта репозитория

```
index.html                 каталог (PWA, scope: /)
apps.json                  ГЕНЕРИРУЕМЫЙ реестр приложений — источник правды для каталога
manifest.webmanifest       манифест каталога
sw.js                      service worker каталога (shell precache + apps.json через network-first)
offline.html                офлайн-заглушка каталога
404.html                   страница 404
assets/css/catalog.css     стили каталога
assets/js/catalog.js       загрузка apps.json, поиск, фильтры, установка PWA
icons/                     иконки каталога, favicon.svg, og-image.png
shared/app.css             общие токены и элементы для приложений
shared/pwa.js              ES-модуль: registerServiceWorker, createInstallController,
                           showToast, buzz, storage (безопасный localStorage)
apps/index.html            редирект с /apps/ на каталог
apps/<slug>/               приложение со своим PWA-комплектом
worker/                    отправитель web push для baby-tracker (Cloudflare Worker, cron + KV).
                           Не часть сайта: деплоится отдельно через wrangler, на Pages не нужен.
_template/                 шаблон нового приложения (в каталог не попадает: имя с "_")
scripts/build-catalog.mjs   apps/*/app.json → apps.json (+ флаг --check для CI)
scripts/make_icons.py      иконки каталога и focus-timer (Pillow)
scripts/make_app_icons.py  иконки pattern-studio, rsvp-reader и voronoi-studio
scripts/import_html.py     импорт одностраничного HTML в формат каталога (index + app.css + app.js)
scripts/strip_selfpwa.py   вырезает из сборки её встроенную «самодельную PWA»
                           (data:-манифест, свой блоб-SW и кеш Cache API) — иначе она
                           конфликтует с sw.js каталога и ломает обновления
scripts/pwa_wrap.py        добавляет PWA-обвязку (manifest, иконки, boot SW) в index.html — идемпотентно
scripts/make_pwa_files.py  генерирует manifest.webmanifest и sw.js из app.json + файлов папки; проверяет внешние URL
scripts/vendor_google_fonts.py  самохостинг Google Fonts для приложения (woff2 + fonts.css)
scripts/make_repo_app_icons.py  иконки для calculator, anything-to-pdf, fonts, px-converter, stickerpack-json
.github/workflows/catalog.yml  на push в main пересобирает apps.json и коммитит, если изменился
```

### Как связаны данные

```
apps/<slug>/app.json  ──build-catalog.mjs──▶  apps.json  ──fetch──▶  assets/js/catalog.js  ──▶  карточки
        ▲                                          ▲
   метаданные                                кэшируется SW каталога
   (имя, категория, теги, иконка, версия)
```

Каталог читает `apps.json` по сети (network-first в `sw.js`, `cache: 'no-store'` в `catalog.js`),
кэширует список в `localStorage` (`catalog:last-apps`) и в runtime-кэше SW — поэтому открывается
офлайн, но новый список подхватывает сразу, без «залипания» старых карточек.

### Как связаны service worker'ы

- Каталог: `sw.js` со scope `/` — навигация «сеть → кэш → offline.html», статика cache-first.
- Приложение: `apps/<slug>/sw.js` со scope `/apps/<slug>/` — перекрывает корневой SW в своей области.
- Каждый SW удаляет **только свои** кэши (по префиксу `catalog-` / `app-<slug>-`). Кэши соседей не трогать:
  это единственная защита от того, что одно приложение выбьет кэш другому.

## 4. Текущий состав каталога

| slug | что это | особенности |
|---|---|---|
| `focus-timer` | помодоро-таймер, статы за день | эталон структуры; иконки рисует `make_icons.py` |
| `pattern-studio` | редактор бесшовных паттернов: артборды, слои, направляющие, экспорт PNG-плитки и `.pattern` | интерфейс десктопный (мышь + хоткеи), UI на английском; JSZip завендорен в `vendor/`, плюс встроенный резервный `MiniZip` |
| `rsvp-reader` | скорочтение: слово в фокусе, TXT/PDF/EPUB | в `vendor/` лежат `pdf.min.js`, `pdf.worker.min.js` (1.1 МБ), `jszip.min.js`; worker грузится с `./vendor/pdf.worker.min.js` через blob-URL; UI на русском |
| `voronoi-studio` | генератор органических диаграмм Вороного: частицы, seed, скругление/отступ ячеек, линии или фигуры, своя SVG-фигура внутри ячеек, экспорт SVG и PNG | в `vendor/` лежит `d3-delaunay.min.js` (UMD, ~20 КБ); панель управления фиксированные 260 px, поэтому на экранах ≤760 px раскладка переключается на вертикальную (медиазапрос в конце `app.css`) |
| `baby-tracker` | трекер новорождённого: сон/бодрствование, кормление грудью и бутылочкой, подгузники со стулом, симптомы и реакции на еду мамы, купание, лекарства ребёнка и мамы со справочником и логом приёма, вода для мамы, белый/розовый/коричневый шум, заметки, отчёт для педиатра за 3 дня, бэкап JSON | единственное приложение с интерфейсом на русском и двумя темами (тёмная/светлая); `localStorage` под ключом `baby_tracker_db_v1` (v1.1.0: схемы `medsChild`, `medsMom`, `medLogs`, `baths`, `notes`, `reminders`, модули `bath`/`medschild`/`medsmom`/`notes`; `migrate()` дотягивает старые базы без потерь); напоминания локальные (`Notification`) плюс опциональный web push через `worker/`; пуш-блок в настройках появляется только если в `push-config.js` задан `apiBase` |
| `calculator` | калькулятор с «магией» (история, необычные функции) | импорт из одностраничного HTML через `import_html.py`; ничего внешнего |
| `anything-to-pdf` | любые файлы (картинки, текст, код, HTML, JSON) → PDF | вендор: `jspdf`, `pdf-lib`, `fontkit`, `DejaVuSansMono.ttf` в `vendor/`; шрифты из `shared/fonts` |
| `fonts` | просмотр своих шрифтов из `fonts/` + `fonts.json` | Google Fonts заменены на `shared/fonts`; сами шрифты лежат в `apps/fonts/fonts/` |
| `px-converter` | конвертер px ↔ rem ↔ em ↔ pt для вёрстки | Font Awesome вендорен в `vendor/fontawesome/` (css + webfonts); шрифты из `shared/fonts` |
| `stickerpack-json` | конструктор стикерпаков (Nano Banana) → JSON | 10 Google-шрифтов самохостятся в `fonts/` (`fonts.css`, ~1.3 МБ); данные в `data-*.js` |

`pattern-studio` и `rsvp-reader` импортированы из self-contained HTML через `scripts/import_html.py`
и вручную доведены: локализованы библиотеки, добавлены манифест, SW, иконки, `app.json`.

## 5. Рецепты

### Добавить новое приложение из шаблона

```bash
cp -r _template apps/my-app
# правим index.html / app.css / app.js / app.json / manifest.webmanifest / sw.js
# иконки кладём в apps/my-app/icons/
node scripts/build-catalog.mjs
```

### Импортировать одностраничный HTML (тот, что «всё в одном файле»)

```bash
mkdir -p apps/my-app/vendor      # заранее положить сюда библиотеки, на которые ссылается файл
# если сборка тащит свою PWA (data:-манифест, блоб-SW) — сначала вычистить её:
python3 scripts/strip_selfpwa.py source.html --out clean.html
python3 scripts/import_html.py clean.html --slug my-app --name "My App" --lang ru --theme "#121212"
python3 scripts/pwa_wrap.py apps/my-app/index.html --short "My App" --theme "#121212"   # если в HTML нет PWA-обвязки
python3 scripts/make_pwa_files.py my-app          # manifest.webmanifest + sw.js (после app.json и иконок)
node scripts/build-catalog.mjs
```

Скрипт вынесет `<style>` в `app.css`, инлайновый `<script>` — в `app.js` (классический скрипт, чтобы
глобальные функции из `onclick` остались доступны), оставит в `<head>` только ранние скрипты темы,
перепишет CDN-ссылки на `./vendor/…` и добавит PWA-обвязку.

Чего скрипт **не** делает и что нужно доделать руками:

1. `app.json` (slug, имя, категория, теги, версия);
2. `manifest.webmanifest` и `sw.js` (взять из соседнего приложения, поменять slug и список `ASSETS`);
3. иконки в `icons/`;
4. проверить, что внутри кода нет остатков внешних URL (`grep -rn "https://" apps/my-app`).

### Поменять метаданные приложения

Правим `apps/<slug>/app.json` → `node scripts/build-catalog.mjs`. CI сделает то же самое на push,
но лучше коммитить уже пересобранный файл, чтобы не было лишнего коммита от бота.

### Обновить приложение без «залипшего» кэша

Поднять `VERSION` в `apps/<slug>/sw.js` (например `v1.0.0` → `v1.0.1`) и `version` в `app.json`.
Старые кэши удалит `activate` по префиксу.

## 6. Проверка перед пушем

```bash
node scripts/build-catalog.mjs --check     # apps.json актуален
python3 -m http.server 8080                # только HTTP: на file:// SW не работает
```

Открыть в браузере и проверить:

- `http://localhost:8080/` — карточки всех приложений, поиск, фильтры, нет битых иконок;
- `http://localhost:8080/apps/<slug>/` — приложение работает, в консоли нет ошибок;
- DevTools → Application → Service Workers: SW `activated`, scope = `/apps/<slug>/`;
- DevTools → Network → Offline → перезагрузить: приложение открывается и работает;
- Application → Manifest: без ошибок, иконки 192/512 и maskable на месте.

Быстрый автоматический прогон (если доступен Playwright):

```bash
python3 - <<'PY'
# минимальный смоук: консоль, SW, офлайн-перезагрузка
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(); pg = ctx.new_page()
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:8080/apps/rsvp-reader/", wait_until="networkidle")
    pg.evaluate("()=>navigator.serviceWorker.ready")
    print("ошибки:", errs, "| sw:", pg.evaluate("()=>navigator.serviceWorker.getRegistrations().then(r=>r.length)"))
    ctx.set_offline(True); pg.reload(); print("офлайн заголовок:", pg.title())
    b.close()
PY
```

## 7. Публикация

- Pages: источник — ветка `main`, папка `/` (`.nojekyll` в корне обязателен, иначе Jekyll съест часть путей).
- Workflow `.github/workflows/catalog.yml` на push в `main` пересобирает `apps.json`; если файл изменился —
  коммитит от `github-actions[bot]`. Ручной запуск: `workflow_dispatch`.
- Деплой занимает до пары минут. Проверка: `curl -s -o /dev/null -w "%{http_code}" https://headmad.github.io/apps.json`.
- Кэш Pages/CDN может отдавать старую версию `sw.js` — при проверке обновлений помогают «жёсткая»
  перезагрузка и `VERSION` в SW.

## 8. Чего не делать

- Не добавлять сборщики, фреймворки и `npm install` в рантайм: сайт должен оставаться статикой.
- Не вставлять внешние скрипты, шрифты, аналитику и iframe с чужих доменов.
- Не менять `scope` приложения на `/` — приложения не должны перехватывать каталог.
- Не хранить данные во всемирно известных ключах `localStorage`: все приложения живут на **одном
  origin** `headmad.github.io`, поэтому ключи обязаны быть с префиксом (`rsvp-…`, `pattern-studio-…`).
- Не удалять `shared/` и не переименовывать его: на него ссылаются SW всех приложений.
- Не править `apps.json` руками и не коммитить секреты/токены (токен доступа — только в переменных
  окружения или в URL remote на время пуша, затем убирать).

## 9. Известные тонкости

- `pattern-studio` — десктопный редактор: на телефоне работать можно, но интерфейс рассчитан на мышь
  и хоткеи. Это осознанно, не баг.
- `rsvp-reader` грузит PDF-worker как blob из `./vendor/pdf.worker.min.js`: прямой кросс-доменный
  Worker браузеры не запускают, поэтому и нужен blob. При замене pdf.js менять только файлы в `vendor/`
  и строку `PDF_WORKER_URL` в `apps/rsvp-reader/app.js`.
- Крупные бинарники в `vendor/` (pdf.js ~1.4 МБ в сумме) умышленно в репозитории: без них нет офлайна.
- Кнопка установки появляется только при наличии `#install-btn` в разметке (как в `_template`);
  `createInstallController(null)` безопасен — внутри стоит ранний `return` для пустой кнопки.
- `_template/` начинается с `_`, поэтому `build-catalog.mjs` его пропускает.

### Правила интерфейса (не откатывать)

- **Никаких ссылок назад в каталог внутри приложений.** `shared/backlink.css` и `scripts/add_backlink.py` удалены
  вместе с кнопками «← Каталог». Навигация обратная: каталог открывает приложение в новой вкладке
  (`target="_blank"` + `rel="noopener"` в `assets/js/catalog.js`), а вкладка каталога остаётся открытой.
- **Масштабирование отключено во всех приложениях.** Обязательный viewport:
  `width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover`.
  iOS Safari игнорирует `user-scalable=no`, поэтому `shared/pwa.js` дополнительно гасит `gesturestart/gesturechange/gestureend`
  и ставит `touch-action: manipulation` на `html`. Собственные жесты приложений (пан, pinch на канве) не затрагиваются.
- **`px-converter` адаптирован под телефоны.** До 560px конвертер перестраивается в колонку, страница
  прокручивается (`html, body { overflow: visible }` вместо `hidden`), внутренние поля и тач-цели ≥ 40px,
  иконка «копировать» видна без ховера. Проверять на 320 / 360 / 390 / 414px — горизонтального скролла быть не должно.
- **`rsvp-reader`**: до 380px ползунок скорости уезжает на отдельную строку, иначе футер вылезает за экран.
- В `px-converter` шапка была свёрстана с незакрытым `.top-bar` — карточка конвертера попадала внутрь флекс-строки
  шапки и уезжала за экран. Держите `.top-bar > .top-bar-left` + `.card` соседями внутри `.app-container`. Так же пропускаются
  папки с точкой в начале.

## 10. Если что-то сломалось

| Симптом | Причина и что делать |
|---|---|
| приложения нет в каталоге | нет `apps/<slug>/app.json` или в нём не хватает обязательного поля — `node scripts/build-catalog.mjs` покажет |
| карточка ведёт в 404 | `slug` в `app.json` не совпадает с именем папки |
| старая версия после деплоя | не поднят `VERSION` в `sw.js` |
| приложение не ставится как PWA | нет `manifest.webmanifest`, битые иконки или `start_url`/`scope` не `"./"` |
| офлайн-белый экран | в `ASSETS` в `sw.js` не хватает файла, либо в коде остался внешний URL |
| каталог пуст офлайн | SW каталога не успел закэшировать `apps.json` — открыть онлайн один раз |
t_url`/`scope` не `"./"` |
| офлайн-белый экран | в `ASSETS` в `sw.js` не хватает файла, либо в коде остался внешний URL |
| каталог пуст офлайн | SW каталога не успел закэшировать `apps.json` — открыть онлайн один раз |
