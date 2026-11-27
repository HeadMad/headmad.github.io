#!/usr/bin/env python3
"""Иконки PWA для приложений, перенесённых из личных репозиториев HeadMad.

    python3 scripts/make_repo_app_icons.py

Пять приложений: anything-to-pdf, calculator, fonts, px-converter, stickerpack-json.
Мотив рисуется кодом (никаких внешних шрифтов и картинок), у calculator базовые
иконки берутся из исходного репозитория — для них генерируются только maskable
и apple-touch варианты.
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))

from make_icons import SS, lerp  # noqa: E402

S = 1024
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

WHITE = (245, 246, 250, 255)


def diagonal(size: int, c1, c2) -> Image.Image:
    grad = Image.new("RGB", (size, size))
    px = grad.load()
    for y in range(size):
        for x in range(size):
            px[x, y] = lerp(c1, c2, (x + y) / (2 * size - 2))
    return grad


def compose(size: int, padding: float, transparent_outside: bool, bg_fn, content_fn) -> Image.Image:
    """Фон на всю плитку, содержимое — в безопасной зоне (для maskable)."""
    w = size * SS
    canvas = bg_fn(w).convert("RGBA")

    cw = max(int(w * (1 - 2 * padding)), 8)
    layer = Image.new("RGBA", (cw, cw), (0, 0, 0, 0))
    content_fn(layer, cw)
    off = (w - cw) // 2
    canvas.alpha_composite(layer, (off, off))

    if transparent_outside:
        mask = Image.new("L", (w, w), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, w - 1], radius=int(w * 0.235), fill=255)
        out = Image.new("RGBA", (w, w), (0, 0, 0, 0))
        out.paste(canvas, (0, 0), mask)
        canvas = out

    return canvas.resize((size, size), Image.LANCZOS)


def font(size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONT_BOLD, size)


# ---------------------------------------------------------------- anything-to-pdf
def atp_bg(w):
    return diagonal(w, (148, 98, 74), (86, 54, 40))


def atp_content(img, cw):
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = cw * 0.24, cw * 0.14, cw * 0.76, cw * 0.86
    r = int(cw * 0.035)
    d.rounded_rectangle([x0, y0, x1, y1], radius=r, fill=(250, 248, 245, 255))
    # загнутый уголок
    fold = cw * 0.20
    d.polygon(
        [(x1 - fold, y0), (x1, y0 + fold), (x1 - fold, y0 + fold)],
        fill=(214, 204, 194, 255),
    )
    # строки «текста»
    lines = [(0.42, 0.56), (0.52, 0.62), (0.62, 0.50), (0.72, 0.34)]
    for ratio, width in lines:
        yy = y0 + (y1 - y0) * ratio
        d.rounded_rectangle(
            [x0 + cw * 0.06, yy, x0 + cw * 0.06 + (x1 - x0 - cw * 0.12) * width * 1.6, yy + cw * 0.045],
            radius=int(cw * 0.022),
            fill=(176, 150, 132, 255),
        )
    # акцентная плашка внизу — знак конвертации
    yy = y0 + (y1 - y0) * 0.82
    d.rounded_rectangle(
        [x0 + cw * 0.06, yy, x0 + cw * 0.06 + (x1 - x0) * 0.45, yy + cw * 0.055],
        radius=int(cw * 0.027),
        fill=(138, 90, 68, 255),
    )


# ---------------------------------------------------------------- fonts
def fonts_bg(w):
    return diagonal(w, (32, 32, 52), (9, 9, 15))


def fonts_content(img, cw):
    d = ImageDraw.Draw(img)
    f = font(int(cw * 0.56))
    a_bb = d.textbbox((0, 0), "A", font=f)
    b_bb = d.textbbox((0, 0), "a", font=f)
    wa = a_bb[2] - a_bb[0]
    wb = b_bb[2] - b_bb[0]
    gap = cw * 0.01
    total = wa + gap + wb
    x = (cw - total) / 2
    cy = cw * 0.52
    d.text((x, cy), "A", font=f, fill=WHITE, anchor="lm")
    d.text((x + wa + gap, cy), "a", font=f, fill=(207, 142, 42, 255), anchor="lm")
    # базовая линия
    by = cy + cw * 0.17
    d.rounded_rectangle(
        [x, by, x + total, by + cw * 0.022], radius=int(cw * 0.011), fill=(207, 142, 42, 255)
    )


# ---------------------------------------------------------------- px-converter
def px_bg(w):
    return diagonal(w, (28, 30, 42), (14, 15, 19))


def px_content(img, cw):
    d = ImageDraw.Draw(img)
    cell = cw * 0.105
    gap = cw * 0.022
    teal = (58, 187, 229, 255)
    ox, oy = cw * 0.15, cw * 0.36
    for row in range(2):
        for col in range(2):
            x = ox + col * (cell + gap)
            y = oy + row * (cell + gap)
            d.rounded_rectangle([x, y, x + cell, y + cell], radius=int(cell * 0.22), fill=teal)
    # стрелка
    ax = cw * 0.45
    ay = cw * 0.5
    d.polygon(
        [(ax, ay - cw * 0.055), (ax + cw * 0.06, ay), (ax, ay + cw * 0.055)],
        fill=(232, 230, 225, 235),
    )
    # «rem»-блок
    bx0, by0 = cw * 0.60, cw * 0.30
    bx1, by1 = cw * 0.86, cw * 0.70
    d.rounded_rectangle(
        [bx0, by0, bx1, by1], radius=int(cw * 0.05),
        outline=(229, 169, 58, 255), width=max(int(cw * 0.018), 2),
    )
    for i, ratio in enumerate((0.42, 0.58)):
        yy = by0 + (by1 - by0) * ratio
        d.rounded_rectangle(
            [bx0 + cw * 0.05, yy, bx0 + cw * 0.05 + (bx1 - bx0 - cw * 0.10) * (0.75 - i * 0.3), yy + cw * 0.03],
            radius=int(cw * 0.015), fill=(229, 169, 58, 255),
        )


# ---------------------------------------------------------------- stickerpack-json
def sticker_bg(w):
    return diagonal(w, (36, 30, 42), (15, 13, 19))


def sticker_content(img, cw):
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = cw * 0.19, cw * 0.19, cw * 0.81, cw * 0.81
    r = int(cw * 0.18)
    # «тень-наклейка» — смещённый светлый контур
    d.rounded_rectangle(
        [x0 + cw * 0.026, y0 + cw * 0.026, x1 + cw * 0.026, y1 + cw * 0.026],
        radius=r, fill=(255, 255, 255, 28),
    )
    d.rounded_rectangle([x0, y0, x1, y1], radius=r, fill=(229, 90, 122, 255))
    f = font(int(cw * 0.30))
    d.text((cw * 0.5, cw * 0.505), "{ }", font=f, fill=WHITE, anchor="mm")
    # отгибающийся уголок
    d.polygon(
        [(x1 - cw * 0.16, y1), (x1, y1), (x1, y1 - cw * 0.16)],
        fill=(232, 208, 214, 255),
    )


# ---------------------------------------------------------------- calculator
def calc_source() -> Image.Image:
    src = ROOT / "apps" / "calculator" / "icons" / "icon-512.png"
    return Image.open(src).convert("RGBA")


def calc_bg(w):
    return diagonal(w, (10, 10, 12), (0, 0, 0))


def calc_content_factory(source: Image.Image):
    def draw(img, cw):
        art = source.resize((cw, cw), Image.LANCZOS)
        img.alpha_composite(art, (0, 0))
    return draw


SETS = {
    "anything-to-pdf": (atp_bg, atp_content),
    "fonts": (fonts_bg, fonts_content),
    "px-converter": (px_bg, px_content),
    "stickerpack-json": (sticker_bg, sticker_content),
}


def write_set(slug: str, bg_fn, content_fn) -> None:
    icons = ROOT / "apps" / slug / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    compose(192, 0.0, True, bg_fn, content_fn).save(icons / "icon-192.png", optimize=True)
    compose(512, 0.0, True, bg_fn, content_fn).save(icons / "icon-512.png", optimize=True)
    compose(192, 0.11, False, bg_fn, content_fn).save(icons / "icon-maskable-192.png", optimize=True)
    compose(512, 0.11, False, bg_fn, content_fn).save(icons / "icon-maskable-512.png", optimize=True)
    compose(180, 0.02, False, bg_fn, content_fn).convert("RGB").save(
        icons / "apple-touch-icon.png", optimize=True
    )
    print(f"✔ иконки apps/{slug}/icons")


def write_calculator() -> None:
    icons = ROOT / "apps" / "calculator" / "icons"
    src = calc_source()
    if not (icons / "icon-512.png").exists():
        raise SystemExit("нет apps/calculator/icons/icon-512.png")
    content = calc_content_factory(src)
    # базовые иконки репозитория оставляем как есть
    compose(192, 0.12, False, calc_bg, content).save(icons / "icon-maskable-192.png", optimize=True)
    compose(512, 0.12, False, calc_bg, content).save(icons / "icon-maskable-512.png", optimize=True)
    compose(180, 0.04, False, calc_bg, content).convert("RGB").save(
        icons / "apple-touch-icon.png", optimize=True
    )
    print("✔ иконки apps/calculator/icons (maskable + apple-touch)")


def main() -> None:
    for slug, (bg_fn, content_fn) in SETS.items():
        write_set(slug, bg_fn, content_fn)
    write_calculator()


if __name__ == "__main__":
    main()
