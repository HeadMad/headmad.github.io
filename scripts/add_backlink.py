#!/usr/bin/env python3
"""Добавляет в страницы приложений кнопку «← Каталог» (возврат на главную).

    python3 scripts/add_backlink.py [<slug> ...]      # по умолчанию — все приложения
    python3 scripts/add_backlink.py --check           # только проверить, ничего не менять

Скрипт идемпотентен: повторный запуск ничего не дублирует (ориентируется на
маркеры <!-- backlink:catalog --> и shared/backlink.css). Каждое приложение
описано отдельным правилом в APPS: куда вставлять разметку и нужен ли
дополнительный CSS-обёртке (у части приложений шапка построена на
justify-content: space-between, и третий элемент её разъезжает).

После правки HTML поднимите version в apps/<slug>/app.json и перегенерируйте
service worker: python3 scripts/make_pwa_files.py <slug> — иначе
shared/backlink.css не попадёт в precache и кнопка останется без стилей офлайн.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APPS_DIR = ROOT / "apps"

MARK_OPEN = "<!-- backlink:catalog -->"
MARK_CLOSE = "<!-- /backlink:catalog -->"
LINK_TAG = '<link rel="stylesheet" href="../../shared/backlink.css" />'
STYLE_OPEN = "<!-- backlink:catalog:style -->"
STYLE_CLOSE = "<!-- /backlink:catalog:style -->"


def markup(indent: str, extra_class: str = "") -> str:
    cls = "backhome" + (f" {extra_class}" if extra_class else "")
    return (
        f'{MARK_OPEN}\n'
        f'{indent}<a class="{cls}" href="../../" aria-label="Вернуться в каталог приложений"\n'
        f'{indent}  title="Каталог приложений">\n'
        f'{indent}  <svg class="backhome__icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">\n'
        f'{indent}    <path d="M19 12H5m0 0 5-5m-5 5 5 5" stroke="currentColor" stroke-width="2"\n'
        f'{indent}      stroke-linecap="round" stroke-linejoin="round" />\n'
        f'{indent}  </svg>\n'
        f'{indent}  <span class="backhome__label">Каталог</span>\n'
        f'{indent}</a>\n'
        f'{indent}{MARK_CLOSE}'
    )


# Правила вставки: (старый фрагмент, новый фрагмент). В новом фрагменте
# {m} заменяется на разметку кнопки с нужным отступом.
APPS: dict[str, dict] = {
    # Focus Timer уже собран на _template со «← Каталог» в .appbar — не трогаем.
    "focus-timer": {"skip": "ссылка уже в .appbar"},
    # Калькулятор — карточка .calc (position: relative), шапки нет.
    "calculator": {
        "edit": [
            (
                '    <div class="calc">\n',
                '    <div class="calc">\n        {m:backhome--abs}\n',
            )
        ],
    },
    # Anything To PDF — в шапке был один левый элемент, оборачиваем в группу.
    "anything-to-pdf": {
        "edit": [
            (
                '<header class="header"><div class="logo">Anything To PDF</div>',
                '<header class="header"><div class="header-left">\n      {m}\n      '
                '<div class="logo">Anything To PDF</div></div>',
            )
        ],
        "css": ".header-left{display:flex;align-items:center;gap:1rem;min-width:0}",
    },
    # Fonts — первая кнопка в левой .header-group (там уже flex + gap).
    "fonts": {
        "edit": [
            (
                '    <header class="app-header">\n      <div class="header-group">\n',
                '    <header class="app-header">\n      <div class="header-group">\n        {m}\n',
            )
        ],
    },
    # PX Converter — .top-bar на space-between, оборачиваем логотип в группу.
    "px-converter": {
        "edit": [
            (
                '    <div class="top-bar">\n        <div class="logo">',
                '    <div class="top-bar">\n        <div class="top-bar-left">\n          {m}\n          <div class="logo">',
            )
        ],
        "css": ".top-bar-left{display:flex;align-items:center;gap:10px;min-width:0}",
    },
    # Stickerpack JSON — начало flex-контейнера в .header-bar.
    "stickerpack-json": {
        "edit": [
            (
                '  <div class="header-bar">\n    <div class="ds-container ds-flex ds-items-center ds-gap-sm">\n',
                '  <div class="header-bar">\n    <div class="ds-container ds-flex ds-items-center ds-gap-sm">\n      {m}\n',
            )
        ],
    },
    # Pattern Studio — первый элемент #toolbar, перед названием.
    "pattern-studio": {
        "edit": [
            (
                '  <div id="toolbar">\n    <div class="app-title">',
                '  <div id="toolbar">\n    {m}\n    <div class="app-title">',
            )
        ],
    },
    # RSVP Reader — первый элемент шапки, перед «Открыть файл».
    "rsvp-reader": {
        "edit": [
            (
                '<header id="toolbar" class="ui">\n  <button class="btn" id="btn-open" type="button">',
                '<header id="toolbar" class="ui">\n  {m}\n  <button class="btn" id="btn-open" type="button">',
            )
        ],
    },
}


def add_head(html: str, extra_css: str | None) -> str:
    """Ссылка на shared/backlink.css (+ необязательный CSS-оверрайд) перед </head>."""
    if LINK_TAG in html:
        return html
    block = f'  {LINK_TAG}\n'
    if extra_css:
        block += (
            f'  {STYLE_OPEN}\n'
            f'  <style>\n'
            f'    /* кнопка «Каталог»: обёртка, чтобы шапка не разъезжалась */\n'
            f'    {extra_css}\n'
            f'  </style>\n'
            f'  {STYLE_CLOSE}\n'
        )
    if "</head>" not in html:
        raise SystemExit("в файле нет </head>")
    return html.replace("</head>", block + "</head>", 1)


def add_markup(html: str, rules: list[tuple[str, str]]) -> str:
    for old, new in rules:
        # отступ берём из последней строки перед плейсхолдером; если вставка
        # идёт внутри строки разметки (…class="header-left">{m}), отступа нет
        tail = new.split("{m", 1)[0].rsplit("\n", 1)[-1]
        indent = tail if "<" not in tail and ">" not in tail else ""
        extra = ""
        if "{m:" in new:
            extra = new.split("{m:", 1)[1].split("}", 1)[0]
            tmpl = new.replace(f"{{m:{extra}}}", "{m}")
        else:
            tmpl = new
        injection = tmpl.replace("{m}", markup(indent, extra))
        if old not in html:
            raise SystemExit(f"не найден якорь: {old!r}")
        if html.count(old) != 1:
            raise SystemExit(f"якорь встречается больше одного раза: {old!r}")
        html = html.replace(old, injection, 1)
    return html


def process(slug: str, cfg: dict, check: bool) -> str:
    if cfg.get("skip"):
        return f"{slug}: пропущено — {cfg['skip']}"
    path = APPS_DIR / slug / "index.html"
    html = path.read_text(encoding="utf-8")
    if MARK_OPEN in html and LINK_TAG in html:
        return f"{slug}: уже есть"
    new_html = add_markup(add_head(html, cfg.get("css")), cfg["edit"])
    if not check:
        path.write_text(new_html, encoding="utf-8")
    return f"{slug}: ссылка добавлена" if not check else f"{slug}: нужна ссылка"


def main() -> int:
    ap = argparse.ArgumentParser(description="Кнопка «← Каталог» в приложениях")
    ap.add_argument("slugs", nargs="*", help="slug приложений (по умолчанию — все)")
    ap.add_argument("--check", action="store_true", help="только проверить")
    args = ap.parse_args()

    slugs = args.slugs or [p.name for p in sorted(APPS_DIR.iterdir()) if p.is_dir()]
    missing = [s for s in slugs if s not in APPS]
    if missing:
        print("нет правил для: " + ", ".join(missing), file=sys.stderr)
        print("доступные: " + ", ".join(APPS), file=sys.stderr)
        return 2

    bad = 0
    for slug in slugs:
        try:
            print(process(slug, APPS[slug], args.check))
        except SystemExit as exc:
            print(f"{slug}: ошибка — {exc}", file=sys.stderr)
            bad += 1
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
