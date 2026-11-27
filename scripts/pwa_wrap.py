#!/usr/bin/env python3
"""Добавляет PWA-обвязку в index.html приложения (идемпотентно).

    python3 scripts/pwa_wrap.py apps/<slug>/index.html --short "Имя" --theme "#0a0c18"

  * вставляет в <head> manifest, иконки, theme-color, apple-мета (если их ещё нет);
  * вставляет в конец <body> модуль регистрации service worker из shared/pwa.js
    (если его ещё нет);
  * не трогает остальную разметку.
"""
from __future__ import annotations

import argparse
import re
from pathlib import Path


def head_block(short: str, theme: str) -> str:
    return f"""  <meta name="theme-color" content="{theme}" />
  <meta name="color-scheme" content="dark light" />
  <link rel="manifest" href="manifest.webmanifest" />
  <link rel="icon" href="icons/icon-192.png" type="image/png" sizes="192x192" />
  <link rel="apple-touch-icon" href="icons/apple-touch-icon.png" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="{short}" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
"""


def boot_block(short_msg: str) -> str:
    return f"""  <script type="module">
    // Регистрация service worker и установка PWA — общий модуль каталога.
    import {{ registerServiceWorker, createInstallController, showToast }} from '../../shared/pwa.js';
    registerServiceWorker({{ onUpdate: () => showToast('{short_msg}') }});
    createInstallController(document.getElementById('install-btn'));
  </script>
"""


def wrap(path: Path, short: str, theme: str, update_msg: str) -> None:
    html = path.read_text(encoding="utf-8")

    if 'rel="manifest"' not in html:
        head = head_block(short, theme)
        if "</head>" not in html:
            raise SystemExit("нет </head>")
        html = html.replace("</head>", head + "</head>", 1)
    else:
        print("  · manifest уже есть — head не меняю")

    if "shared/pwa.js" not in html:
        boot = boot_block(update_msg)
        if "</body>" in html:
            html = html.replace("</body>", boot + "</body>", 1)
        else:
            html += boot
    html = re.sub(r"\n{3,}", "\n\n", html)
    path.write_text(html, encoding="utf-8")
    print(f"✔ {path}: PWA-обвязка добавлена")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("index")
    ap.add_argument("--short", required=True)
    ap.add_argument("--theme", default="#0a0c18")
    ap.add_argument("--update-msg", default="Обновление готово — перезагрузите страницу")
    args = ap.parse_args()
    wrap(Path(args.index), args.short, args.theme, args.update_msg)


if __name__ == "__main__":
    main()
