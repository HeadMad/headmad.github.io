# headmad.github.io

Каталог одностраничных веб-приложений (PWA) на GitHub Pages.
Корень репозитория — это и есть каталог: `https://headmad.github.io/`.
Каждое приложение живёт в собственной папке `apps/<slug>/` и само по себе является PWA.

## Структура

```
.
├── index.html               # каталог (тоже PWA)
├── apps.json                # генерируемый список приложений
├── manifest.webmanifest     # PWA-манифест каталога
├── sw.js                    # service worker каталога (scope: /)
├── offline.html             # офлайн-заглушка каталога
├── 404.html                 # страница 404
├── assets/                  # css/js каталога
├── icons/                   # иконки каталога
├── shared/                  # общие стили и утилиты для всех приложений
│   ├── app.css              # токены, кнопки, каркас приложения
│   └── pwa.js               # регистрация SW, установка, тосты, storage
├── apps/
│   ├── index.html           # редирект на каталог
│   ├── anything-to-pdf/     # любые файлы → PDF (vendor/: jspdf, pdf-lib, fontkit)
│   ├── calculator/         # калькулятор с магией
│   ├── focus-timer/         # помодоро-таймер
│   ├── fonts/              # просмотрщик своих шрифтов (fonts/ + fonts.json)
│   ├── px-converter/       # px ↔ rem ↔ em ↔ pt (vendor/fontawesome/)
│   ├── stickerpack-json/   # конструктор стикерпаков (fonts/ — самохостинг Google Fonts)
│   ├── pattern-studio/      # редактор паттернов (vendor/jszip.min.js)
│   └── rsvp-reader/         # скорочтение (vendor/pdf.min.js, pdf.worker, jszip)
├── _template/               # шаблон нового приложения (не попадает в каталог)
└── scripts/
    ├── build-catalog.mjs    # пересборка apps.json из apps/*/app.json
    ├── make_icons.py        # иконки каталога и focus-timer (Pillow)
    ├── make_app_icons.py    # иконки pattern-studio и rsvp-reader
    ├── make_repo_app_icons.py # иконки calculator, anything-to-pdf, fonts, px-converter, stickerpack-json
    ├── import_html.py       # импорт одностраничного HTML в структуру apps/<slug>
    ├── pwa_wrap.py          # PWA-обвязка (manifest, иконки, регистрация SW) в index.html
    ├── make_pwa_files.py    # manifest.webmanifest + sw.js из app.json и файлов папки
    └── vendor_google_fonts.py # самохостинг Google Fonts для приложения
```

## Как добавить приложение

```bash
cp -r _template apps/my-app          # 1. копия шаблона
# 2. правим index.html / app.css / app.js
# 3. в apps/my-app/app.json: slug = "my-app", имя, описание, категория
# 4. иконки в apps/my-app/icons/ (192, 512, maskable, apple-touch)
node scripts/build-catalog.mjs       # 5. обновляем apps.json
```

Подробные правила — в `_template/README.md`. Коротко:

| Требование | Зачем |
|---|---|
| `slug` в `app.json` = имя папки | ссылки в каталоге строятся как `apps/<slug>/` |
| только относительные пути внутри своей папки | приложение не сломается при переносе |
| никаких внешних CDN | иначе офлайн-режим не работает |
| `start_url` и `scope` = `"./"` | PWA устанавливается с корректной областью |
| поднимать `VERSION` в `sw.js` после правок | иначе браузер отдаст старый кэш |

## Полезные команды

```bash
node scripts/build-catalog.mjs          # пересобрать apps.json
node scripts/build-catalog.mjs --check  # проверить, что apps.json актуален (CI)
python3 scripts/make_icons.py           # перегенерировать иконки каталога и focus-timer
python3 scripts/make_app_icons.py       # перегенерировать иконки pattern-studio и rsvp-reader
python3 scripts/import_html.py in.html --slug my-app --name "My App"   # импорт одностраничного HTML
python3 scripts/make_pwa_files.py my-app   # manifest + sw.js (после правки app.json/иконок)
python3 -m http.server 8080             # локальный просмотр: http://localhost:8080
```

Локально открывать нужно через HTTP, а не `file://`: service worker и установка PWA
работают только на `http://localhost` или `https://`.

## Как это работает

- **Каталог** читает `apps.json`, рисует карточки, ищет по названию/описанию/тегам,
  фильтрует по категориям. Список кэшируется по стратегии stale-while-revalidate —
  каталог открывается офлайн и обновляется в фоне.
- **Приложения** регистрируют свой service worker со scope `/apps/<slug>/` — он
  перекрывает корневой для своей области, поэтому каждое приложение кэшируется
  и обновляется независимо.
- **Установка**: на каталоге и внутри каждого приложения есть кнопка установки
  (`beforeinstallprompt`), манифест с `display: standalone` и полный набор иконок,
  включая `maskable`.
- **Общие стили** (`shared/app.css`) задают токены темы, светлую/тёмную схему,
  каркас `appbar` и кнопки — новое приложение сразу выглядит частью каталога.

## Деплой

GitHub Pages, ветка `main`, корень репозитория. Файл `.nojekyll` отключает Jekyll,
чтобы отдавались папки с подчёркиванием (`_template`) и ничего не переписывалось.
Пуш в `main` — сайт обновляется автоматически.

## Лицензия

Код приложений — MIT, если в папке приложения не указано иное.
