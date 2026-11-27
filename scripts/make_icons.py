"""Генерация иконок PWA: каталог + демо-приложение.

Запуск: python3 scripts/make_icons.py
"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "icons"
APP_ICONS = ROOT / "apps" / "focus-timer" / "icons"

S = 1024  # базовый размер отрисовки
SS = 2  # суперсэмплинг


def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


def gradient(size: int, c1, c2, angle_deg: float = 135.0) -> Image.Image:
    """Линейный градиент на канве size×size."""
    img = Image.new("RGB", (size, size))
    draw = ImageDraw.Draw(img)
    angle = math.radians(angle_deg)
    dx, dy = math.cos(angle), math.sin(angle)
    for i in range(size):
        t = i / max(size - 1, 1)
        draw.line([(0, i), (size, i)], fill=lerp(c1, c2, t))
    return img.rotate(0) if dx == 0 else img


def diagonal_gradient(size: int, c1, c2) -> Image.Image:
    """Плавный диагональный градиент через numpy-подобную схему на PIL."""
    grad = Image.new("RGB", (size, size))
    px = grad.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * size - 2)
            px[x, y] = lerp(c1, c2, t)
    return grad


def catalog_mark(size: int = S, padding: float = 0.0, transparent_outside: bool = False) -> Image.Image:
    """Иконка каталога: тёмный градиент + сетка из 4 плиток."""
    w = size * SS
    bg = diagonal_gradient(w, (26, 18, 66), (8, 14, 44)).convert("RGBA")

    mask = Image.new("L", (w, w), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, w - 1, w - 1], radius=int(w * 0.235), fill=255
    )

    # плитки
    pad = int(w * padding)
    inner = w - pad * 2
    gap = int(inner * 0.085)
    tile = (inner - gap) // 2
    ox = pad
    oy = pad
    tiles = [(0, 0), (1, 0), (0, 1), (1, 1)]
    colors = [(238, 241, 248), (238, 241, 248), (34, 211, 238), (238, 241, 248)]
    draw = ImageDraw.Draw(bg)
    for (cx, cy), color in zip(tiles, colors):
        x0 = ox + cx * (tile + gap)
        y0 = oy + cy * (tile + gap)
        draw.rounded_rectangle(
            [x0, y0, x0 + tile, y0 + tile], radius=int(tile * 0.3), fill=color
        )

    out = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    out.paste(bg, (0, 0), mask if transparent_outside else Image.new("L", (w, w), 255))
    return out.resize((size, size), Image.LANCZOS)


def timer_mark(size: int = S, padding: float = 0.0, transparent_outside: bool = False) -> Image.Image:
    """Иконка таймера: градиент + циферблат."""
    w = size * SS
    bg = diagonal_gradient(w, (124, 92, 255), (34, 211, 238)).convert("RGBA")
    mask = Image.new("L", (w, w), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, w - 1], radius=int(w * 0.235), fill=255)

    draw = ImageDraw.Draw(bg)
    c = w / 2
    r = w * (0.30 - padding * 0.5)
    ring = max(int(w * 0.035), 2)
    # тёмная подложка циферблата
    draw.ellipse([c - r, c - r, c + r, c + r], fill=(12, 14, 30, 235))
    # внешнее кольцо
    draw.ellipse(
        [c - r, c - r, c + r, c + r], outline=(255, 255, 255, 245), width=ring
    )
    # стрелки
    draw.line([c, c, c, c - r * 0.62], fill=(255, 255, 255, 255), width=int(ring * 1.15))
    draw.line([c, c, c + r * 0.45, c + r * 0.2], fill=(241, 200, 92, 255), width=int(ring * 1.15))
    draw.ellipse([c - ring * 0.9, c - ring * 0.9, c + ring * 0.9, c + ring * 0.9], fill=(255, 255, 255, 255))
    # «ушко» сверху
    draw.rounded_rectangle(
        [c - r * 0.22, c - r - ring * 1.9, c + r * 0.22, c - r - ring * 0.2],
        radius=int(ring),
        fill=(255, 255, 255, 235),
    )

    out = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    out.paste(bg, (0, 0), mask if transparent_outside else Image.new("L", (w, w), 255))
    return out.resize((size, size), Image.LANCZOS)


def og_image() -> Image.Image:
    w, h = 1200, 630
    canvas = diagonal_gradient(max(w, h), (16, 12, 44), (7, 9, 15)).resize((w, h), Image.LANCZOS).convert("RGBA")
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    d.ellipse([-260, -340, 620, 320], fill=(124, 92, 255, 70))
    d.ellipse([820, 300, 1500, 900], fill=(34, 211, 238, 50))
    canvas = Image.alpha_composite(canvas, overlay)

    icon = catalog_mark(360)
    canvas.alpha_composite(icon, (90, (h - 360) // 2))
    canvas.save(ROOT / "icons" / "og-image.png", optimize=True)
    return canvas


FAVICON_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="HeadMad Apps">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a1242"/>
      <stop offset="1" stop-color="#080e2c"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="15" fill="url(#g)"/>
  <rect x="12" y="12" width="18" height="18" rx="5.5" fill="#eef1f8"/>
  <rect x="34" y="12" width="18" height="18" rx="5.5" fill="#eef1f8"/>
  <rect x="12" y="34" width="18" height="18" rx="5.5" fill="#22d3ee"/>
  <rect x="34" y="34" width="18" height="18" rx="5.5" fill="#eef1f8"/>
</svg>
"""


def main() -> None:
    ICONS.mkdir(parents=True, exist_ok=True)
    APP_ICONS.mkdir(parents=True, exist_ok=True)

    # каталог
    catalog_mark(192, transparent_outside=True).save(ICONS / "icon-192.png", optimize=True)
    catalog_mark(512, transparent_outside=True).save(ICONS / "icon-512.png", optimize=True)
    catalog_mark(192, padding=0.18).save(ICONS / "icon-maskable-192.png", optimize=True)
    catalog_mark(512, padding=0.18).save(ICONS / "icon-maskable-512.png", optimize=True)
    catalog_mark(180, padding=0.02).convert("RGB").save(ICONS / "apple-touch-icon.png", optimize=True)
    (ICONS / "favicon.svg").write_text(FAVICON_SVG, encoding="utf-8")
    catalog_mark(32, transparent_outside=True).save(ROOT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    og_image()

    # демо-приложение
    timer_mark(192, transparent_outside=True).save(APP_ICONS / "icon-192.png", optimize=True)
    timer_mark(512, transparent_outside=True).save(APP_ICONS / "icon-512.png", optimize=True)
    timer_mark(192, padding=0.18).save(APP_ICONS / "icon-maskable-192.png", optimize=True)
    timer_mark(512, padding=0.18).save(APP_ICONS / "icon-maskable-512.png", optimize=True)
    timer_mark(180, padding=0.02).convert("RGB").save(APP_ICONS / "apple-touch-icon.png", optimize=True)

    print("иконки готовы")


if __name__ == "__main__":
    main()
