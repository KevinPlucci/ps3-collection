# -*- coding: utf-8 -*-
"""
Genera los íconos de la PWA (public/icons/icon-*.png) y el favicon
(src/assets/icon/favicon.png): disco verde sobre fondo oscuro con "PS3".
Diseño full-bleed (apto "maskable": el contenido queda en el 80% central).
Uso: python scripts/make_icons.py   (requiere Pillow)
"""
import os

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")

BG = (15, 17, 21)        # --bg de la app
DISC = (52, 199, 123)    # verde de marca
DISC_DARK = (22, 105, 66)
TEXT = (232, 234, 240)

SIZES = [72, 96, 128, 144, 152, 192, 384, 512]


def make_base(size: int = 1024) -> Image.Image:
    img = Image.new("RGB", (size, size), BG)
    d = ImageDraw.Draw(img)
    s = size / 1024  # factor de escala

    # disco: anillo exterior verde con borde interno más oscuro y agujero central
    cx, cy = size / 2, size * 0.42
    r_out, r_in, r_hole = 300 * s, 285 * s, 90 * s
    d.ellipse([cx - r_out, cy - r_out, cx + r_out, cy + r_out], fill=DISC_DARK)
    d.ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in], fill=DISC)
    d.ellipse([cx - r_hole, cy - r_hole, cx + r_hole, cy + r_hole], fill=BG)
    # brillo simple: arco claro arriba a la izquierda
    d.arc([cx - r_in * 0.75, cy - r_in * 0.75, cx + r_in * 0.75, cy + r_in * 0.75],
          start=150, end=250, fill=(120, 230, 170), width=max(2, int(14 * s)))

    # texto PS3
    try:
        font = ImageFont.truetype(r"C:\Windows\Fonts\segoeuib.ttf", int(200 * s))
    except OSError:
        font = ImageFont.load_default()
    bbox = d.textbbox((0, 0), "PS3", font=font)
    tw = bbox[2] - bbox[0]
    d.text((cx - tw / 2 - bbox[0], size * 0.72), "PS3", font=font, fill=TEXT)
    return img


def main() -> None:
    base = make_base()
    icons_dir = os.path.join(ROOT, "public", "icons")
    os.makedirs(icons_dir, exist_ok=True)
    for s in SIZES:
        base.resize((s, s), Image.LANCZOS).save(os.path.join(icons_dir, f"icon-{s}x{s}.png"))
    fav_dir = os.path.join(ROOT, "src", "assets", "icon")
    os.makedirs(fav_dir, exist_ok=True)
    base.resize((64, 64), Image.LANCZOS).save(os.path.join(fav_dir, "favicon.png"))
    print(f"[OK] {len(SIZES)} íconos + favicon generados")


if __name__ == "__main__":
    main()
