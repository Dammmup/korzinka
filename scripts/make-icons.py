"""Рисует иконки приложения: корзинка на мятном фоне. Запуск: python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "icons")
MINT = (47, 163, 122)
CREAM = (246, 244, 236)
INK = (31, 58, 50)
APRICOT = (255, 159, 110)
LEAF = (127, 211, 169)
TOMATO = (232, 80, 91)


def draw(size, maskable=False):
    s = size * 4
    img = Image.new("RGBA", (s, s), MINT + (255,))
    d = ImageDraw.Draw(img)
    pad = s * (0.2 if maskable else 0.12)
    w = s - pad * 2
    cx = s / 2
    # фрукты, торчащие из корзинки
    d.ellipse([cx - w * 0.30, pad + w * 0.16, cx - w * 0.02, pad + w * 0.44], fill=TOMATO)
    d.ellipse([cx - w * 0.02, pad + w * 0.10, cx + w * 0.28, pad + w * 0.40], fill=APRICOT)
    d.polygon([(cx + w * 0.10, pad + w * 0.12), (cx + w * 0.20, pad + w * 0.02), (cx + w * 0.22, pad + w * 0.14)], fill=LEAF)
    # ручка
    d.arc([cx - w * 0.36, pad + w * 0.05, cx + w * 0.36, pad + w * 0.75], 180, 360, fill=CREAM, width=int(w * 0.06))
    # корзина
    top = pad + w * 0.40
    d.polygon([(cx - w * 0.46, top), (cx + w * 0.46, top), (cx + w * 0.36, pad + w * 0.92), (cx - w * 0.36, pad + w * 0.92)], fill=CREAM)
    d.rounded_rectangle([cx - w * 0.5, top - w * 0.04, cx + w * 0.5, top + w * 0.08], radius=w * 0.04, fill=CREAM)
    for i in range(-2, 3):
        x = cx + i * w * 0.15
        d.line([(x, top + w * 0.14), (x * 0.94 + cx * 0.06, pad + w * 0.86)], fill=MINT, width=int(w * 0.035))
    img = img.resize((size, size), Image.LANCZOS)
    if not maskable:
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size, size], radius=size * 0.22, fill=255)
        img.putalpha(mask)
    return img


os.makedirs(OUT, exist_ok=True)
draw(192).save(os.path.join(OUT, "icon-192.png"))
draw(512).save(os.path.join(OUT, "icon-512.png"))
draw(512, maskable=True).save(os.path.join(OUT, "maskable-512.png"))
draw(180, maskable=True).convert("RGB").save(os.path.join(OUT, "apple-touch-icon.png"))
print("icons ok")
