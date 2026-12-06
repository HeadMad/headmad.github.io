#!/usr/bin/env python3
"""Иконки PWA для приложений каталога (кроме focus-timer).

    python3 scripts/make_app_icons.py

Рисует по одному мотиву на приложение и раскладывает стандартный набор:
icon-192, icon-512, icon-maskable-192, icon-maskable-512, apple-touch-icon.
Только примитивы — внешние шрифты и картинки не нужны.
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))

from make_icons import SS, lerp  # noqa: E402  (переиспользуем суперсэмплинг и lerp)

S = 1024


def diagonal(size: int, c1, c2) -> Image.Image:
    grad = Image.new("RGB", (size, size))
    px = grad.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * size - 2)
            px[x, y] = lerp(c1, c2, t)
    return grad


def rounded_mask(size: int, radius_ratio: float = 0.235) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, size - 1, size - 1], radius=int(size * radius_ratio), fill=255
    )
    return mask


def finish(canvas: Image.Image, size: int, padding: float, transparent_outside: bool) -> Image.Image:
    out = Image.new("RGBA", (canvas.width, canvas.height), (0, 0, 0, 0))
    keep = Image.new("L", (canvas.width, canvas.height), 255)
    out.paste(canvas, (0, 0), rounded_mask(canvas.width) if transparent_outside else keep)
    return out.resize((size, size), Image.LANCZOS)


def pattern_studio(size: int = S, padding: float = 0.0, transparent_outside: bool = False) -> Image.Image:
    """Бесшовный паттерн: сетка окружностей, повторяющаяся без швов."""
    w = size * SS
    bg = diagonal(w, (34, 34, 38), (14, 15, 20)).convert("RGBA")
    d = ImageDraw.Draw(bg)

    # «артборд» — внутренняя рамка
    inset = int(w * (0.10 + padding))
    d.rounded_rectangle(
        [inset, inset, w - inset, w - inset], radius=int(w * 0.06),
        outline=(60, 64, 74, 255), width=max(int(w * 0.012), 2),
    )

    # плитка: 3×3 узлов, мотив заворачивается по краям — читается как бесшовный
    pad = int(w * (0.16 + padding))
    span = w - pad * 2
    accent = (13, 153, 255, 255)
    accent_soft = (13, 153, 255, 90)
    for row in range(3):
        for col in range(3):
            cx = pad + span * col / 2
            cy = pad + span * row / 2
            big = (row + col) % 2 == 0
            r = span * (0.115 if big else 0.055)
            if big:
                d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=accent)
                d.ellipse([cx - r * 0.45, cy - r * 0.45, cx + r * 0.45, cy + r * 0.45],
                          fill=(20, 22, 30, 255))
            else:
                d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=accent_soft)

    # акцентная перемычка центра
    d.rounded_rectangle(
        [w * 0.5 - span * 0.045, w * 0.5 - span * 0.045, w * 0.5 + span * 0.045, w * 0.5 + span * 0.045],
        radius=int(span * 0.03), fill=(238, 241, 248, 255),
    )
    return finish(bg, size, padding, transparent_outside)


def rsvp_reader(size: int = S, padding: float = 0.0, transparent_outside: bool = False) -> Image.Image:
    """Одно слово в фокусе: строка по центру и вертикальная метка ORP."""
    w = size * SS
    bg = diagonal(w, (28, 28, 32), (10, 10, 12)).convert("RGBA")
    d = ImageDraw.Draw(bg)

    pad = int(w * (0.13 + padding))
    accent = (230, 57, 70, 255)
    muted = (120, 124, 134, 255)

    # верхние и нижние строки контекста
    def line(y_ratio: float, width_ratio: float, color) -> None:
        h = w * 0.048
        half = w * width_ratio / 2
        cy = w * y_ratio
        d.rounded_rectangle([w / 2 - half, cy - h / 2, w / 2 + half, cy + h / 2],
                            radius=int(h / 2), fill=color)

    line(0.30, 0.46, muted)
    line(0.685, 0.34, muted)

    # центральное «слово»
    h = w * 0.115
    half = w * 0.30
    cy = w * 0.5
    d.rounded_rectangle([w / 2 - half, cy - h / 2, w / 2 + half, cy + h / 2],
                        radius=int(h * 0.34), fill=(238, 241, 248, 255))

    # метка фокуса (ORP) — вертикальная риска акцентного цвета
    tick_w = w * 0.026
    d.rounded_rectangle(
        [w / 2 - tick_w / 2, cy - h * 1.05, w / 2 + tick_w / 2, cy + h * 1.05],
        radius=int(tick_w / 2), fill=accent,
    )
    d.ellipse([w / 2 - tick_w * 0.85, cy - h * 1.28, w / 2 + tick_w * 0.85, cy - h * 1.28 + tick_w * 1.7],
              fill=accent)
    return finish(bg, size, padding, transparent_outside)


def voronoi_studio(size: int = S, padding: float = 0.0, transparent_outside: bool = False) -> Image.Image:
    """Ячейки Вороного: несколько неровных многоугольников с зазорами."""
    w = size * SS
    bg = diagonal(w, (32, 34, 40), (13, 14, 18)).convert("RGBA")
    d = ImageDraw.Draw(bg)

    pad = w * (0.13 + padding)
    span = w - pad * 2

    def P(pts):
        return [(pad + x * span, pad + y * span) for x, y in pts]

    # центральная ячейка и обрамляющие её соседи
    center = [(0.46, 0.28), (0.66, 0.34), (0.70, 0.56), (0.52, 0.72), (0.32, 0.60), (0.34, 0.36)]
    cells = [
        ([(0, 0), (0.48, 0), (0.46, 0.28), (0.34, 0.36), (0, 0.46)], (76, 141, 255, 150)),
        ([(0.48, 0), (1, 0), (1, 0.52), (0.70, 0.56), (0.66, 0.34), (0.46, 0.28)], (76, 141, 255, 96)),
        ([(1, 0.52), (1, 1), (0.54, 1), (0.52, 0.72), (0.70, 0.56)], (76, 141, 255, 120)),
        ([(0.54, 1), (0, 1), (0, 0.46), (0.34, 0.36), (0.32, 0.60), (0.52, 0.72)], (76, 141, 255, 78)),
    ]

    gap = max(int(w * 0.014), 2)
    for pts, color in cells:
        d.polygon(P(pts), fill=color, outline=(24, 26, 32, 255), width=gap)

    # центр — самая яркая ячейка
    d.polygon(P(center), fill=(76, 141, 255, 255), outline=(24, 26, 32, 255), width=gap)

    # точка-затравка в центре: читается как сеед-точка диаграммы
    r = span * 0.085
    cx, cy = pad + 0.51 * span, pad + 0.49 * span
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(245, 248, 255, 255))
    return finish(bg, size, padding, transparent_outside)


def baby_tracker(size: int = S, padding: float = 0.0, transparent_outside: bool = False) -> Image.Image:
    """Мотив самого приложения: зелёный месяц на тёмном квадрате."""
    w = size * SS
    bg = Image.new("RGBA", (w, w), (30, 30, 30, 255))
    d = ImageDraw.Draw(bg)

    pad = w * (0.10 + padding)
    span = w - pad * 2
    cx, cy = pad + span / 2, pad + span / 2

    # месяц = круг минус смещённый круг (нарез сверху-справа)
    R = span * 0.42
    mask = Image.new("L", (w, w), 0)
    md = ImageDraw.Draw(mask)
    md.ellipse([cx - R, cy - R, cx + R, cy + R], fill=255)
    cut = R * 0.80
    ox, oy = cx + R * 0.42, cy - R * 0.40
    md.ellipse([ox - cut, oy - cut, ox + cut, oy + cut], fill=0)

    accent = Image.new("RGBA", (w, w), (63, 185, 80, 255))
    bg.paste(accent, (0, 0), mask)
    return finish(bg, size, padding, transparent_outside)


def write_set(slug: str, maker) -> None:
    icons = ROOT / "apps" / slug / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    maker(192, transparent_outside=True).save(icons / "icon-192.png", optimize=True)
    maker(512, transparent_outside=True).save(icons / "icon-512.png", optimize=True)
    maker(192, padding=0.18).save(icons / "icon-maskable-192.png", optimize=True)
    maker(512, padding=0.18).save(icons / "icon-maskable-512.png", optimize=True)
    maker(180, padding=0.02).convert("RGB").save(icons / "apple-touch-icon.png", optimize=True)
    print(f"✔ иконки apps/{slug}/icons")


def main() -> None:
    write_set("pattern-studio", pattern_studio)
    write_set("rsvp-reader", rsvp_reader)
    write_set("voronoi-studio", voronoi_studio)
    write_set("baby-tracker", baby_tracker)


if __name__ == "__main__":
    main()
