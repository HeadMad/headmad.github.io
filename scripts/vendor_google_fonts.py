#!/usr/bin/env python3
"""Самохостинг Google Fonts для одного приложения (офлайн-готовность).

    python3 scripts/vendor_google_fonts.py apps/<slug>/fonts \\
        "Montserrat:wght@100..900" "Pacifico" [--subsets latin,cyrillic]

Для каждого семейства скачивает woff2-сабсеты из CSS2 API Google (с браузерным
User-Agent, иначе Google отдаёт ttf) и пишет рядом fonts.css с относительными
путями. Приложение подключает ./fonts/fonts.css вместо fonts.googleapis.com.
"""
from __future__ import annotations

import argparse
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)


def get(url: str, binary: bool = False) -> bytes | str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = resp.read()
    return data if binary else data.decode("utf-8")


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def spec_to_family(spec: str) -> str:
    """'Montserrat:wght@100..900' -> 'Montserrat'"""
    return spec.split(":", 1)[0]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("out", help="папка назначения (например apps/x/fonts)")
    ap.add_argument("families", nargs="+", help='спецификации CSS2, например "Inter:wght@400..900"')
    ap.add_argument("--subsets", default="latin,latin-ext,cyrillic,cyrillic-ext")
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    wanted = {s.strip() for s in args.subsets.split(",") if s.strip()}
    chunks = [
        "/* Самохостинг Google Fonts (scripts/vendor_google_fonts.py). Внешних запросов нет. */\n"
    ]
    total = 0

    for spec in args.families:
        family = spec_to_family(spec)
        query = "family=" + urllib.parse.quote_plus(spec, safe=":@.;,")
        css = get(f"https://fonts.googleapis.com/css2?{query}&display=swap")
        blocks = re.findall(r"/\*\s*([\w-]+)\s*\*/\s*(@font-face\s*\{[^}]*\})", css)
        if not blocks:
            print(f"  ! {family}: не удалось разобрать CSS", file=sys.stderr)
            continue
        for subset, block in blocks:
            if subset not in wanted:
                continue
            m = re.search(r"url\((https://[^)]+)\)", block)
            if not m:
                continue
            weight = re.search(r"font-weight:\s*([^;]+);", block)
            fname = f"{slugify(family)}-{subset}.woff2"
            data = get(m.group(1), binary=True)
            (out / fname).write_bytes(data)
            total += len(data)
            local = block.replace(m.group(1), f"./{fname}")
            chunks.append(f"/* {family} · {subset} */\n{local}\n")
            print(f"  ✔ {fname} ({len(data) // 1024} КБ, weight {weight.group(1) if weight else '?'})")

    (out / "fonts.css").write_text("\n".join(chunks), encoding="utf-8")
    print(f"Итого: {len(list(out.glob('*.woff2')))} файлов, {total // 1024} КБ → {out / 'fonts.css'}")


if __name__ == "__main__":
    main()
