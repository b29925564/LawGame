"""商店圖、海報和程式圖示：狐狸（tools/lucas/plain.svg）加上片名，和遊戲裡同一套墨。

  python3 tools/print/store.py <輸出資料夾>      # 約 30 秒；圖示另外寫進 desktop/icon.ico、icon.icns

尺寸照 Steam 的規格。hero 不能有字，logo 是透明底。"""

import importlib.util
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).parents[2]
spec = importlib.util.spec_from_file_location("lucas", ROOT / "tools/lucas/print.py")
lucas = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lucas)

PAPER, BLUE, DEEP, INK = (236, 226, 207), (111, 156, 196), (50, 75, 105), (20, 26, 42)
FONT = str(Path(__file__).parent / "fonts/NotoSerifTC-900-title.ttf")
MID = 808  # 狐狸臉的中線
# 名稱: (寬, 高, 圖佔多少, 圖在上面或左邊, 畫面最上面和最下面是狐狸圖的哪裡)；狐狸圖到 2000 為止
SHOTS = {
    "poster": (1200, 1800, 0.775, "top", 60, 2000),
    "header-capsule": (920, 430, 0.47, "left", 180, 1960),
    "small-capsule": (462, 174, 0.38, "left", 210, 1640),
    "main-capsule": (1232, 706, 0.52, "left", 110, 2000),
    "vertical-capsule": (748, 896, 0.76, "top", 190, 1960),
    "library-capsule": (600, 900, 0.76, "top", 100, 1980),
    "library-hero": (3840, 1240, 1, "left", 130, 2000),
}


def fox(w, h, top, bottom):
    """w×h 的狐狸圖；網點縮完大約 6px（很小的圖 4px），太細會糊成灰。"""
    s = h / (bottom - top)
    size = round(w / s), bottom - top
    dot = (4 if h < 200 else 6 if h < 1000 else 9) / s
    out = lucas.fox((ROOT / "tools/lucas/plain.svg").read_text(), size, (size[0] / 2 - MID, -top), dot)
    return Image.fromarray(np.ascontiguousarray(out[..., ::-1])).resize((w, h), Image.LANCZOS)


def title(draw, box, zh=INK, en=DEEP):
    """中文片名撐滿框，框偏方就排成兩行；英文放底下、字距拉開。"""
    x0, y0, x1, y1 = box
    rows = ["合理", "懷疑"] if (x1 - x0) < 1.5 * (y1 - y0) else ["合理懷疑"]
    cols, tall = len(rows[0]), len(rows) * 1.04 + (0.38 if len(rows) == 1 else 0.3)
    size = round(min((x1 - x0) / cols, (y1 - y0) / tall))
    big = ImageFont.truetype(FONT, size)
    x, y = (x0 + x1 - size * cols) / 2, (y0 + y1 - size * tall) / 2
    for i, row in enumerate(rows):
        draw.text((x, y + size * (i * 1.04 - 0.2)), row, font=big, fill=zh)
    words = "REASONABLE DOUBT"
    small = ImageFont.truetype(FONT, round(size * 0.06 * cols))
    gap = (size * cols * (0.8 if cols == 4 else 0.94) - sum(small.getlength(c) for c in words)) / (len(words) - 1)
    x += size * cols * (0.1 if cols == 4 else 0.03)
    for c in words:
        draw.text((x, y + size * (len(rows) * 1.04 + 0.06)), c, font=small, fill=en)
        x += small.getlength(c) + gap


def shot(w, h, part, side, top, bottom):
    pw, ph = (w, round(h * part)) if side == "top" else (round(w * part), h)
    im = Image.new("RGB", (w, h), PAPER)
    im.paste(fox(pw, ph, top, bottom), (0, 0))
    if part == 1:
        return im
    d, line, pad = ImageDraw.Draw(im), max(3, round(min(w, h) / 130)), round(min(w, h) * 0.07)
    if side == "top":
        d.rectangle((0, ph, w, ph + line), fill=BLUE)
        title(d, (pad, ph + line + pad // 2, w - pad, h - pad // 2))
    else:
        d.rectangle((pw, 0, pw + line, h), fill=BLUE)
        title(d, (pw + line + pad, pad, w - pad, h - pad))
    return im


def icon(size=1024):
    """圖示：只有狐狸的頭，圓角。背景不放網點，縮到 16px 才乾淨。"""
    top, bottom = 225, 1605
    n = bottom - top
    out = lucas.fox((ROOT / "tools/lucas/plain.svg").read_text(), (n, n), (n / 2 - MID, -top), 0)
    im = Image.fromarray(np.ascontiguousarray(out[..., ::-1])).resize((size, size), Image.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), size * 0.18, fill=255)
    im.putalpha(mask)
    return im


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    for name, args in SHOTS.items():
        shot(*args).save(out / f"{name}.png")
        print(name, flush=True)
    logo = Image.new("RGBA", (1280, 470))
    title(ImageDraw.Draw(logo), (0, 0, 1280, 470), PAPER, PAPER)
    logo.save(out / "library-logo.png")
    im = icon()
    im.save(out / "icon.png")
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    im.save(ROOT / "desktop/icon.ico", sizes=[(s, s) for s in sizes])
    im.save(ROOT / "desktop/icon.icns")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
