#!/usr/bin/env python3
"""Генерирует PWA-файлы приложения каталога: manifest.webmanifest и sw.js.

    python3 scripts/make_pwa_files.py <slug> [<slug> ...]

Берёт метаданные из apps/<slug>/app.json (name, short_name, description,
theme_color, background_color, version) и делает:

  * manifest.webmanifest — с иконками, которые реально лежат в icons/;
  * sw.js — service worker с ASSETS = все файлы папки приложения + нужные
    общие файлы из shared/ (включая шрифты, на которые ссылаются shared-CSS);
  * проверяет, что в коде приложения нет внешних URL (CDN, Google Fonts),
    которые сломают офлайн-работу.

Версию кэша поднимайте в app.json (version): при смене версии sw.js меняется
и старые кэши удаляются в activate.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APPS = ROOT / "apps"
SHARED = ROOT / "shared"

TEXT_EXT = {".html", ".css", ".js", ".mjs", ".json", ".webmanifest", ".md"}
SKIP_NAMES = {"sw.js"}
ICON_CANDIDATES = [
    ("icons/icon-192.png", "192x192", "any"),
    ("icons/icon-512.png", "512x512", "any"),
    ("icons/icon-maskable-192.png", "192x192", "maskable"),
    ("icons/icon-maskable-512.png", "512x512", "maskable"),
]
EXTERNAL_RE = re.compile(r"https?://[^\s\"'`)>]+")
ALLOWED_EXTERNAL = ("http://www.w3.org/2000/svg", "http://www.w3.org/1999/xhtml")


def app_files(app_dir: Path) -> list[str]:
    """Все файлы приложения (относительно app_dir), кроме служебного sw.js."""
    out = []
    for p in sorted(app_dir.rglob("*")):
        if not p.is_file() or p.name in SKIP_NAMES:
            continue
        if p.name.startswith(".") or "__pycache__" in p.parts:
            continue
        out.append(p.relative_to(app_dir).as_posix())
    return out


def shared_refs(app_dir: Path) -> list[str]:
    """Ищет ссылки на ../../shared/... в файлах приложения и рекурсивно
    добавляет url(...) из shared-CSS (например, шрифтов)."""
    found: set[str] = set()
    pending: list[Path] = []
    for rel in app_files(app_dir):
        p = app_dir / rel
        if p.suffix in TEXT_EXT:
            text = p.read_text(encoding="utf-8", errors="ignore")
            for m in re.finditer(r"\.\./\.\./shared/([\w./-]+)", text):
                target = SHARED / m.group(1)
                if target.exists():
                    pending.append(target)
    while pending:
        target = pending.pop()
        if target.is_dir():
            for child in sorted(target.rglob("*")):
                if child.is_file():
                    pending.append(child)
            continue
        rel = target.relative_to(ROOT).as_posix()
        if rel in found:
            continue
        found.add(rel)
        if target.suffix == ".css":
            for m in re.finditer(r"url\(([^)]+)\)", target.read_text(encoding="utf-8")):
                ref = m.group(1).strip("'\"")
                if ref.startswith(("http", "data:")):
                    continue
                child = (target.parent / ref).resolve()
                if child.exists():
                    pending.append(child)
    # Пути относительно папки приложения: ../../shared/...
    return sorted(f"../../{r}" for r in found)


def check_external(app_dir: Path) -> list[str]:
    problems = []
    for rel in app_files(app_dir):
        p = app_dir / rel
        if p.suffix not in TEXT_EXT or rel.startswith("vendor/"):
            # vendor/ — сторонние минифицированные библиотеки: в комментариях
            # у них есть ссылки на репозитории, сеть они не используют.
            continue
        for m in EXTERNAL_RE.finditer(p.read_text(encoding="utf-8", errors="ignore")):
            url = m.group(0)
            if url.startswith(ALLOWED_EXTERNAL):
                continue
            problems.append(f"{rel}: {url[:90]}")
    return problems


def build_manifest(meta: dict, app_dir: Path) -> dict:
    icons = []
    for rel, size, purpose in ICON_CANDIDATES:
        if (app_dir / rel).exists():
            icons.append({"src": rel, "sizes": size, "type": "image/png", "purpose": purpose})
    return {
        "id": "./",
        "name": meta["name"],
        "short_name": meta.get("short_name", meta["name"][:12]),
        "description": meta.get("description", ""),
        "lang": "ru",
        "start_url": "./",
        "scope": "./",
        "display": "standalone",
        "orientation": "any",
        "background_color": meta.get("background_color", "#000000"),
        "theme_color": meta.get("theme_color", "#000000"),
        "categories": ["utilities"],
        "icons": icons,
    }


def build_sw(meta: dict, slug: str, app_dir: Path) -> str:
    version = "v" + str(meta.get("version", "1.0.0")).lstrip("v")
    assets = ["./"] + [f"./{f}" for f in app_files(app_dir)] + shared_refs(app_dir)
    # index.html уже входит в app_files; убираем дубли с сохранением порядка
    seen, uniq = set(), []
    for a in assets:
        if a not in seen:
            seen.add(a)
            uniq.append(a)
    assets_js = ",\n".join(f"  {json.dumps(a, ensure_ascii=False)}" for a in uniq)
    prefix = f"app-{slug}-"
    push_sw = ""
    if (app_dir / "push-sw.js").exists():
        push_sw = "\nimportScripts('./push-sw.js');   // push + notificationclick\n"
    return f"""/* Service worker приложения {meta['name']} (scope: /apps/{slug}/)
   Сгенерировано scripts/make_pwa_files.py — не править руками, поднимайте version в app.json. */
const VERSION = '{version}';
const CACHE_PREFIX = '{prefix}';
const SLUG = '{slug}';
const CACHE = `${{CACHE_PREFIX}}${{VERSION}}`;

const ASSETS = [
{assets_js},
];

self.addEventListener('install', (event) => {{
  event.waitUntil(
    (async () => {{
      const cache = await caches.open(CACHE);
      await Promise.all(
        ASSETS.map((url) => cache.add(new Request(url, {{ cache: 'reload' }})).catch(() => null))
      );
      await self.skipWaiting();
    }})()
  );
}});

self.addEventListener('activate', (event) => {{
  event.waitUntil(
    (async () => {{
      const keys = await caches.keys();
      await Promise.all(
        keys
          // удаляем все кеши этого приложения, включая легаси-кеши самодельных
          // service worker'ов (например `{slug}-v1`): иначе старый app.js
          // переживёт обновление и приложение сломается
          .filter((key) => key !== CACHE && key.includes(SLUG))
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    }})()
  );
}});

self.addEventListener('fetch', (event) => {{
  const {{ request }} = event;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {{
    event.respondWith(
      (async () => {{
        try {{
          return await fetch(request);
        }} catch {{
          // cacheName обязателен: голый caches.match() ищет по ВСЕМ кешам origin
          // и может вернуть файл из чужого кеша — это ломает обновление
          return (await caches.match(request, {{ cacheName: CACHE }})) ||
            (await caches.match('./index.html', {{ cacheName: CACHE }})) || Response.error();
        }}
      }})()
    );
    return;
  }}

  event.respondWith(
    (async () => {{
      const cached = await caches.match(request, {{ cacheName: CACHE }});
      if (cached) return cached;
      try {{
        const response = await fetch(request);
        if (response.ok && response.type === 'basic') {{
          const cache = await caches.open(CACHE);
          cache.put(request, response.clone());
        }}
        return response;
      }} catch {{
        return Response.error();
      }}
    }})()
  );
}});
{push_sw}"""


def process(slug: str, force_manifest: bool = False) -> bool:
    app_dir = APPS / slug
    meta_path = app_dir / "app.json"
    if not meta_path.exists():
        print(f"✖ {slug}: нет app.json", file=sys.stderr)
        return False
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    if meta.get("slug") != slug:
        print(f"✖ {slug}: slug в app.json = {meta.get('slug')!r}, должен совпадать с папкой", file=sys.stderr)
        return False
    if not (app_dir / "index.html").exists():
        print(f"✖ {slug}: нет index.html", file=sys.stderr)
        return False

    manifest = build_manifest(meta, app_dir)
    manifest_path = app_dir / "manifest.webmanifest"
    if manifest_path.exists() and not force_manifest:
        # Манифест мог быть доведён руками (display_override, dir, portrait,
        # ?utm_source=pwa в start_url) — не затираем: обновляем только иконки.
        try:
            current = json.loads(manifest_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            current = {}
        manifest = {**manifest, **current, "icons": manifest["icons"]}
        note = "manifest (сохранены ручные правки)"
    else:
        note = f"manifest ({len(manifest['icons'])} иконок)"
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (app_dir / "sw.js").write_text(build_sw(meta, slug, app_dir), encoding="utf-8")

    problems = check_external(app_dir)
    status = "✔" if not problems else "!"
    print(f"{status} {slug}: {note}, sw.js, файлов {len(app_files(app_dir))}")
    for p in problems:
        print(f"    внешняя ссылка: {p}", file=sys.stderr)
    return not problems


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("slugs", nargs="*")
    ap.add_argument("--force-manifest", action="store_true",
                    help="перезаписать manifest.webmanifest целиком (по умолчанию сохраняются ручные правки)")
    args = ap.parse_args()

    slugs = list(args.slugs)
    if not slugs:
        ap.error("укажите slug приложения")

    ok = all([process(s, args.force_manifest) for s in slugs])
    if not ok:
        print("Есть внешние ссылки или ошибки — см. выше.", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
