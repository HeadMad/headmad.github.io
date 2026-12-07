#!/usr/bin/env python3
"""Вырезает из однофайловой сборки встроенную «самодельную PWA».

Такие сборки часто тащат за собой:
  * свой <link rel="manifest" id="app-manifest" href="data:..."> с SVG-иконками;
  * свои theme-color / apple-mobile-web-app-* / data:-иконку;
  * регистрацию ВТОРОГО service worker'а из Blob и свой кэш Cache API.

В каталоге всё это уже даёт scripts/make_pwa_files.py (настоящий манифест с
PNG-иконками и sw.js со версионированным кешем). Два service worker'а на одном
scope конфликтуют, а чужой кеш ломает обновления: старый app.js смешивается с
новым index.html, и приложение перестаёт работать.

    python3 scripts/strip_selfpwa.py source.html [--out clean.html]

Скрипт ничего не придумывает: он только удаляет перечисленные блоки и печатает,
что именно удалил. Если блок не найден — это не ошибка, просто пропуск.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

HEAD_PATTERNS = [
    ("manifest data:", r'[ \t]*<link\s+rel="manifest"[^>]*href="data:[^"]*"[^>]*>\n?'),
    ("иконка data:", r'[ \t]*<link\s+rel="icon"[^>]*href="data:[^"]*"[^>]*>\n?'),
    ("theme-color", r'[ \t]*<meta\s+name="theme-color"[^>]*>\n?'),
    ("color-scheme", r'[ \t]*<meta\s+name="color-scheme"[^>]*>\n?'),
    ("mobile-web-app-capable", r'[ \t]*<meta\s+name="mobile-web-app-capable"[^>]*>\n?'),
    ("apple-mobile-web-app-capable", r'[ \t]*<meta\s+name="apple-mobile-web-app-capable"[^>]*>\n?'),
    ("apple-mobile-web-app-status-bar-style", r'[ \t]*<meta\s+name="apple-mobile-web-app-status-bar-style"[^>]*>\n?'),
    ("apple-mobile-web-app-title", r'[ \t]*<meta\s+name="apple-mobile-web-app-title"[^>]*>\n?'),
    ("apple-touch-icon", r'[ \t]*<link\s+rel="apple-touch-icon"[^>]*>\n?'),
]


def strip_head(html: str) -> tuple[str, list[str]]:
    removed = []
    for label, pat in HEAD_PATTERNS:
        new, n = re.subn(pat, "", html, count=0)
        if n:
            removed.append(f"{label} ×{n}")
            html = new
    return html, removed


def find_function_block(html: str, name: str) -> tuple[int, int] | None:
    """Возвращает (начало, конец) блока function <name>() { ... } с учётом скобок."""
    m = re.search(r"function\s+" + re.escape(name) + r"\s*\(\s*\)\s*\{", html)
    if not m:
        return None
    i = html.index("{", m.end() - 1)
    depth = 0
    while i < len(html):
        c = html[i]
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return m.start(), i + 1
        i += 1
    return None


# Что считаем «своей PWA» внутри скрипта
JS_MARKERS = [
    "initPWA",                       # функция, которую удаляем целиком
    "caches.open('"" + ""'",         # не используется, оставлено для наглядности
]


def strip_js(html: str) -> tuple[str, list[str]]:
    removed = []

    # 1) функция initPWA целиком (внутри — манифест + блоб-SW + свой кеш)
    block = find_function_block(html, "initPWA")
    if block:
        start, end = block
        # прихватываем комментарий-заголовок блока над функцией
        head = html.rfind("// ---- PWA:", 0, start)
        if head != -1 and start - head < 400:
            start = head
        chunk = html[start:end]
        html = html[:start] + html[end:]
        removed.append(f"function initPWA() — {len(chunk)} символов"
                       f" (манифест data:, блоб-SW, кеш Cache API)")

    # 2) вызов initPWA();
    html, n = re.subn(r"[ \t]*initPWA\(\);[ \t]*\n", "", html)
    if n:
        removed.append(f"вызов initPWA() ×{n}")

    # 3) страховка: остатки блоб-регистрации и легаси-кеша
    html, n = re.subn(r"[ \t]*caches\.open\('[\w-]+-v1'\)[^\n]*\n", "", html)
    if n:
        removed.append(f"открытие легаси-кеша ×{n}")

    html, n = re.subn(
        r"[ \t]*navigator\.serviceWorker\.register\(URL\.createObjectURL\([^\n]*\n", "", html)
    if n:
        removed.append(f"регистрация блоб-SW ×{n}")

    return html, removed


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("source")
    ap.add_argument("--out")
    args = ap.parse_args()

    src = Path(args.source)
    html = src.read_text(encoding="utf-8")
    before = len(html)

    html, h = strip_head(html)
    html, j = strip_js(html)

    # пустые строки, оставшиеся после вырезания, схлопываем
    html = re.sub(r"\n{3,}", "\n\n", html)

    out = Path(args.out) if args.out else src.with_suffix(".clean.html")
    out.write_text(html, encoding="utf-8")

    print(f"было {before} → стало {len(html)} символов")
    for item in h + j:
        print(f"  − {item}")
    if not (h or j):
        print("  ничего не найдено — сборка уже чистая")


if __name__ == "__main__":
    main()
