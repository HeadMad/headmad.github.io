window.DEFAULT_TEMPLATE = {
  "pack_name": "Новый стикерпак",
  "task": "generate_sticker_pack",
  "version": "2.1",
  "sources": [
    { "id": "main", "role": "primary_face", "description": "Основное фото лица крупным планом" }
  ],
  "export": { "format": "png", "aspect_ratio": "1:1" },
  "background": { "type": "solid", "color": "#00FF00" },
  "sticker_style": {
    "art_style": "cute cartoon sticker / chibi",
    "shading": "плоские мягкие тени, яркие чистые цвета",
    "proportions": "увеличенная голова, упрощенное тело",
    "outline": { "enabled": true, "color": "#FFFFFF", "thickness": 8 }
  },
  "text_style": { "font_family": "Montserrat", "color": "#FFFFFF" },
  "character": {
    "preserve": [
      "узнаваемые черты лица",
      "цвет волос и прическу",
      "цвет кожи",
      "характерные особенности (очки, борода, родинки)"
    ],
    "appearance": { "outfit": "casual: футболка и джинсы", "role": "default", "accessories": [] }
  },
  "stickers": [
    { "id": 1, "source": "main", "emotion": "радость", "pose": "большой палец вверх", "text": "Класс!" }
  ],
  "rules": [
    "Количество генерируемых стикеров равно количеству элементов в массиве stickers",
    "По умолчанию применять character.appearance ко всем стикерам",
    "Если у стикера есть appearance_override — использовать его поверх общего вида",
    "По умолчанию применять text_style ко всем надписям",
    "Если у стикера есть text_override — использовать его поверх общего стиля надписей",
    "Сохранять единый стиль рисовки во всех стикерах",
    "Лицо должно оставаться узнаваемым на всех вариантах (см. character.preserve)",
    "Каждый стикер — отдельная композиция",
    "Если text пустое или null — стикер без надписи",
    "Фон строго однородный, без градиентов и текстур",
    "Соблюдать соотношение сторон export.aspect_ratio"
  ]
};