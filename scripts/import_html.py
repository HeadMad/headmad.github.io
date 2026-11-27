#!/usr/bin/env python3
"""Импорт одностраничного HTML-приложения в каталог (apps/<slug>/).

Скрипт разбирает self-contained HTML-файл (стили и скрипт инлайн), раскладывает
его по формату каталога и добавляет PWA-обвязку.

    python3 scripts/import_html.py source.html --slug my-app \
        --name "My App" --category "Инструменты" [--lang ru] [--arcade]

Что делает:
  * выносит <style> в app.css;
  * выносит последний инлайновый <script> в app.js (классический, не модуль —
    чтобы глобальные функции из инлайн-обработчиков остались доступны);
  * оставляет в <head> только ранние скрипты (тема до первой отрисовки);
  * добавляет manifest, иконки, theme-color, apple-мета и подключение SW;
  * переписывает CDN-ссылки на локальные из ./vendor/, если файл там есть.

Не делает: иконки (см. scripts/make_icons.py) и app.json — их надо заполнить
руками, потому что название и категория не выводятся из кода.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def split_first_style(html: str) -> tuple[str, str, str]:
    """Возвращает (до_стиля, css, после_стиля)."""
    m = re.search(r"<style\b[^>]*>", html)
    if not m:
        return html, "", ""
    end = html.find("</style>", m.end())
    if end < 0:
        raise SystemExit("не закрыт <style>")
    return html[: m.start()], html[m.end() : end], html[end + len("</style>") :]


def split_main_script(html: str) -> tuple[str, str, str]:
    """Возвращает (до_скрипта, js, после_скрипта) для последнего инлайнового script."""
    candidates = [
        m
        for m in re.finditer(r"<script\b[^>]*>", html)
        if "src=" not in m.group(0) and "type=" not in m.group(0)
    ]
    if not candidates:
        raise SystemExit("не найден инлайновый <script> с логикой приложения")
    m = candidates[-1]
    end = html.find("</script>", m.end())
    if end < 0:
        raise SystemExit("не закрыт <script>")
    return html[: m.start()], html[m.end() : end], html[end + len("</script>") :]


def localize_cdn(html: str, vendor: Path, slug: str) -> str:
    """Заменяет ссылки на CDN локальными копиями из vendor/, если они скачаны."""

    def repl(match: re.Match[str]) -> str:
        url = match.group(2)
        name = url.rsplit("/", 1)[-1]
        if (vendor / name).exists():
            return f'{match.group(1)}"./vendor/{name}"{match.group(3)}'
        print(f"  ! {name} нет в vendor/ — остаётся CDN: {url}", file=sys.stderr)
        return match.group(0)

    return re.sub(r'(<script[^>]*src=)"([^"]+)"([^>]*>)', repl, html)


def build(source: Path, slug: str, name: str, short: str, lang: str, theme: str, bg: str) -> None:
    html = source.read_text(encoding="utf-8")
    out = ROOT / "apps" / slug
    vendor = out / "vendor"

    # 1. Стили
    before, css, rest = split_first_style(html)

    # 2. Основной скрипт
    markup, js, tail = split_main_script(rest)
    if "</body>" not in tail:
        tail += "\n</body>\n</html>\n"

    # 3. Локализация CDN
    before = localize_cdn(before, vendor, slug)

    pwa_head = f"""  <meta name="theme-color" content="{theme}" />
  <meta name="color-scheme" content="dark light" />
  <link rel="manifest" href="manifest.webmanifest" />
  <link rel="icon" href="icons/icon-192.png" type="image/png" sizes="192x192" />
  <link rel="apple-touch-icon" href="icons/apple-touch-icon.png" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-title" content="{short}" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <link rel="stylesheet" href="app.css" />
"""

    if "</head>" in before:
        head, after_head = before.rsplit("</head>", 1)
        head = head + "\n" + pwa_head + "  </head>" + after_head
    else:
        head = before + "\n" + pwa_head

    if lang and 'lang="' not in head:
        head = head.replace("<html", f'<html lang="{lang}"', 1)

    boot = (
        "  <script type=\"module\">\n"
        "    // Регистрация service worker'а и установка PWA — общий модуль каталога.\n"
        "    import { registerServiceWorker, createInstallController, showToast } from '../../shared/pwa.js';\n"
        "    registerServiceWorker({ onUpdate: () => showToast('Обновление готово — перезагрузите страницу') });\n"
        "    createInstallController(document.getElementById('install-btn'));\n"
        "  </script>\n"
    )

    index = head + markup + "  <script src=\"app.js\"></script>\n" + boot + tail
    index = re.sub(r"\n{3,}", "\n\n", index)

    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(index, encoding="utf-8")
    (out / "app.css").write_text(css.strip() + "\n", encoding="utf-8")
    (out / "app.js").write_text(js.strip() + "\n", encoding="utf-8")
    print(f"✔ apps/{slug}: index.html, app.css ({len(css) // 1024} КБ), app.js ({len(js) // 1024} КБ)")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("source")
    ap.add_argument("--slug", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--short")
    ap.add_argument("--lang", default="ru")
    ap.add_argument("--theme", default="#0a0c18")
    ap.add_argument("--bg", default="#0a0c18")
    args = ap.parse_args()

    build(
        Path(args.source),
        args.slug,
        args.name,
        args.short or args.name[:12],
        args.lang,
        args.theme,
        args.bg,
    )


if __name__ == "__main__":
    main()
