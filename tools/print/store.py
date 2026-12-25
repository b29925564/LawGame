"""商店圖、海報和程式圖示：狐狸（tools/lucas/plain.svg）加上片名，和遊戲裡同一套墨。

  python3 tools/print/store.py <輸出資料夾>      # 約 30 秒；圖示另外寫進 desktop/icon.ico、icon.icns

尺寸照 Steam 的規格。hero 不能有字，logo 是透明底。"""

import importlib.util
import sys
from pathlib import Path

import cv2
import numpy as np
from print import plate, source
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
}


BENCH = "src/ui/court/cam/bench-d1-am-p5.webp"
JUDGE = (0.3004, 0.4515, 0.4325, 0.7615)  # judge.png（遊戲裡法官的立牌）在法官席圖上的位置，比例


def hero(w=3840, h=1240):
    """書庫橫幅：狐狸在前，後面是壓暗的法官席。不能有字，牆上那行先抹掉；左下角留給片名 logo。"""
    wide = 3500  # 法官席畫多寬：五根燈管都在框裡，圓牌和狐狸都在中間
    im = source(BENCH, set()).convert("RGB").resize((wide, wide * 9 // 16), Image.LANCZOS)
    im = np.array(im)
    H, W = im.shape[:2]
    x0, y0, x1, y1 = (round(v * s) for v, s in zip((0.35, 0.385, 0.66, 0.458), (W, H, W, H), strict=True))
    t = np.linspace(0, 1, y1 - y0)[:, None, None]
    top, low = (cv2.GaussianBlur(im[y : y + 1, x0:x1].astype(np.float32), (0, 0), 40) for y in (y0, y1))
    im[y0:y1, x0:x1] = top * (1 - t) + low * t
    left, up = -160, -round(0.125 * H)
    # 右邊不夠寬：牆和桌子都是橫的，拿燈光最勻的那一排往外拉到邊（燈管那幾列照原圖）；越往右越暗
    y, x = round(0.235 * H), round(0.88 * W)
    im[y:, x:] = im[y:, x - W // 50 : x].mean(1, keepdims=True)
    im = np.pad(im, ((0, 0), (0, w - left - W), (0, 0)), "edge").astype(np.float32)
    fade = 1 - 0.6 * np.clip((np.arange(im.shape[1]) - 0.7 * W) / (0.45 * W), 0, 1)
    wood = 1 + 0.9 * (1 - fade[None, :]) * (np.arange(H)[:, None] > 0.476 * H)  # 木作本來就暗，右邊補一點，接得到邊
    im = (im / 255) ** 0.72 * 138 * (fade[None, :] * wood**1.6)[..., None]  # 亮的壓下來，暗的留形體
    room = Image.fromarray(plate(im.astype(np.uint8), W / 2880, 9, flash=(0.05, 0.95, 0.8)))
    j = Image.open(Path(__file__).parent / "judge.png")
    a, b, c, d = JUDGE
    j = j.resize((round((c - a) * W), round((d - b) * H)), Image.LANCZOS)
    bench = room.crop((0, round(0.662 * H), room.width, H))
    room.paste(j, (round(a * W), round(b * H)), j)
    room.paste(bench, (0, round(0.662 * H)))
    out = Image.new("RGB", (w, h), INK)
    out.paste(room, (left, up))
    # 狐狸連同圓盤疊上去，背景不要
    s, x = h / 1870, 2440
    size = 1500, 1870
    pic, cut = lucas.fox((ROOT / "tools/lucas/plain.svg").read_text(), size, (750 - MID, -130), 9 / s, cut=True)
    n = round(1500 * s), h
    pic = Image.fromarray(np.ascontiguousarray(pic[..., ::-1])).resize(n, Image.LANCZOS)
    out.paste(pic, (x - n[0] // 2, 0), Image.fromarray((cut * 255).astype(np.uint8)).resize(n, Image.LANCZOS))
    return out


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
    cols, tall = len(rows[0]), len(rows) * 1.04 + (0.38 if len(rows) == 1 else 0.3) * bool(en)
    size = round(min((x1 - x0) / cols, (y1 - y0) / tall))
    big = ImageFont.truetype(FONT, size)
    x, y = (x0 + x1 - size * cols) / 2, (y0 + y1 - size * tall) / 2
    for i, row in enumerate(rows):
        draw.text((x, y + size * (i * 1.04 - 0.2)), row, font=big, fill=zh)
    if not en:
        return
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
    d, line, pad = ImageDraw.Draw(im), max(3, round(min(w, h) / 130)), round(min(w, h) * 0.07)
    if side == "top":
        d.rectangle((0, ph, w, ph + line), fill=BLUE)
        title(d, (pad, ph + line + pad // 2, w - pad, h - pad // 2))
    else:
        d.rectangle((pw, 0, pw + line, h), fill=BLUE)
        if h < 200:  # 這麼小，英文讀不清楚，拿掉
            title(d, (pw + line + 20, h // 4, w - 20, h * 3 // 4), en=None)
        else:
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


def tiny(size):
    """32px 以下的圖示另外畫：一半紙、一半墨，只留耳朵和眼睛。座標是 plain.svg 的 800×1000。"""
    k, x0, y0 = 1024 / 640, 84, 158
    im = Image.new("RGBA", (1024, 1024))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, 1023, 1023), 180, fill=BLUE)

    def poly(points, fill, flip=False):
        d.polygon([(((808 - x if flip else x) - x0) * k, (y - y0) * k) for x, y in points], fill=fill)

    half = [(404, 300), (352, 300), (150, 172), (176, 400), (122, 560), (250, 660), (330, 775), (404, 798)]
    poly(half, PAPER)
    poly(half, INK, True)
    poly([(196, 240), (300, 312), (214, 380)], INK)
    poly([(196, 240), (300, 312), (214, 380)], BLUE, True)
    eye = [(196, 452), (366, 530), (342, 608), (248, 600)]
    poly(eye, INK)
    poly(eye, PAPER, True)
    poly([(356, 716), (404, 716), (404, 790), (384, 776)], INK)  # 鼻尖
    return im.resize((size, size), Image.LANCZOS)


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    for name, args in SHOTS.items():
        shot(*args).save(out / f"{name}.png")
        print(name, flush=True)
    hero().save(out / "library-hero.png")
    logo = Image.new("RGBA", (1280, 470))
    title(ImageDraw.Draw(logo), (0, 0, 1280, 470), PAPER, PAPER)
    logo.save(out / "library-logo.png")
    im = icon()
    im.save(out / "icon.png")
    sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
    small = [tiny(s) for s in sizes if s <= 32]
    for t in small:
        t.save(out / f"icon-{t.width}.png")
    im.save(ROOT / "desktop/icon.ico", sizes=[(s, s) for s in sizes], append_images=small)
    im.save(ROOT / "desktop/icon.icns", append_images=[t for t in small if t.width in (16, 32)])


if __name__ == "__main__":
    main(Path(sys.argv[1]))
