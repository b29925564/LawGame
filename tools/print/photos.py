"""證物照片和手上的道具（src/ui/photos、src/ui/props）→ 絹印。每個寬度各印一次，小圖的網點才不會糊成一片灰。

  python3 tools/print/photos.py        原圖讀 SOURCE 那一版最大的那張，寫成同名 .avif 並刪掉舊的 .webp"""

import re
from multiprocessing import Pool

import cv2
import numpy as np
from PIL import Image
from print import INK, SOURCE, git, plate, source, write


# 閃光燈的黑點、白點、中間調（亮度 0–1）；白點越高，中間越不會燒白
FLASH = {
    "scene-overall": (0.0, 0.86, 0.60),
    "scene-blood": (0.02, 1.06, 0.80),
    "scene-trophy": (0.06, 1.05, 0.85),
    "watch-listed": (0.10, 1.04, 0.95),
    "watch-photo": (0.0, 1.10, 0.78),
    "heart-rate": (0.10, 0.76, 0.8),
    "heart-rate.en": (0.10, 0.76, 0.8),
}
# 要讀得到的細線和小字不過網，照原圖的濃淡直接印墨：範圍（比例 x0,y0,x1,y1）、筆畫最粗多寬（佔圖寬的比例）、加深幾倍
LINES = {
    "watch-listed": [((0.14, 0.80, 0.66, 1.0), 0.010, 3), ((0.24, 0.04, 0.76, 0.26), 0.010, 1.6)],
    "watch-photo": [((0.55, 0.0, 1.0, 0.95), 0.012, 3), ((0.66, 0.11, 0.84, 0.33), 0.012, 8)],
    "heart-rate": [((0.0, 0.0, 1.0, 1.0), 0.05, 1.2), ((0.66, 0.36, 0.96, 0.93), 0.03, 3)],
    "heart-rate.en": [((0.0, 0.0, 1.0, 1.0), 0.05, 1.2), ((0.66, 0.36, 0.96, 0.93), 0.03, 3)],
}
# 不是證物、也不該看到的東西（遺體的替身，遊戲裡本來就用黑條蓋住）：照四周的地毯補平
ERASE = {
    "scene-overall": [
        [(0.705, 0.48), (0.84, 0.47), (0.90, 0.64), (0.86, 0.74), (0.72, 0.74), (0.70, 0.60)],
        [(0.44, 1.0), (0.50, 0.95), (0.755, 0.845), (0.80, 0.79), (1.0, 0.79), (1.0, 1.0)],
    ],
}
# 號碼牌：紙底墨字加墨框（正面四個角、數字在哪一塊；W 寬的像素）
TAG = {
    "watch-listed": (1600, [(1327, 345), (1476, 362), (1472, 550), (1328, 533)], (1345, 370, 1460, 530)),
    "scene-trophy": (1800, [(1324, 465), (1559, 452), (1539, 618), (1312, 631)], (1390, 490, 1480, 600)),
    "scene-blood": (1800, [(723, 970), (956, 741), (1027, 897), (810, 1127)], (845, 890, 930, 981)),
}
# 淺色東西的邊融進白底，補一條墨線（1800 寬的像素，封閉與否）
EDGE = {
    "scene-blood": [
        ([(375, 338), (431, 338), (391, 586), (936, 614), (933, 667), (325, 634)], True),
        ([(956, 741), (872, 760), (661, 970), (723, 970)], False),
    ],
    "scene-trophy": [([(769, 266), (783, 415), (912, 543), (1000, 491)], False)],
}
# 透明的面壓暗一階，才不會跟閃光最亮的地方一樣白（1800 寬的像素、乘多少）
SHADE = {"scene-trophy": ([(769, 266), (922, 411), (912, 543), (783, 415)], 0.72)}
# 深色東西貼著白底：邊緣拉成一刀，網點才不會變成鋸齒（1600 寬的像素）
CRISP = {"watch-photo": [(200, 500), (420, 560), (495, 690), (530, 735), (640, 900), (590, 975), (300, 975)]}


def repaired(name, im):
    """先在原圖上修：該拿掉的補平，號碼牌重描。回傳灰階 RGB 和另外印的墨線（0–1）。"""
    g = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY).astype(np.float32)
    h, w = g.shape
    for poly in ERASE.get(name, []):
        m = np.zeros((h, w), np.uint8)
        cv2.fillPoly(m, [np.round(np.array(poly) * [w, h]).astype(np.int32)], 255)
        keep = (m == 0).astype(np.float32)
        s = 0.05 * w
        fill = cv2.GaussianBlur(g * keep, (0, 0), s) / np.maximum(cv2.GaussianBlur(keep, (0, 0), s), 1e-4)
        soft = cv2.GaussianBlur(m, (0, 0), 6).astype(np.float32) / 255
        g = g * (1 - soft) + fill * soft
    lines = np.zeros_like(g)
    clean = g.copy()
    for (x0, y0, x1, y1), thick, gain in LINES.get(name, []):
        box = slice(round(y0 * h), round(y1 * h)), slice(round(x0 * w), round(x1 * w))
        part = cv2.GaussianBlur(g[box], (0, 0), w / 2000)
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (round(thick * w) | 1,) * 2)
        whole = cv2.morphologyEx(part, cv2.MORPH_CLOSE, k)
        ink = np.clip((whole - part) / np.maximum(whole, 60) - 0.06, 0, 1) * gain * 1.3
        lines[box] = np.maximum(lines[box], np.clip(ink, 0, 1))
        if name.startswith("heart"):  # 紙上只有字和線，底下是整片的紙
            clean[box] = np.maximum(clean[box], whole)
    g = clean
    if name in SHADE:
        poly, dim = SHADE[name]
        m = np.zeros((h, w), np.uint8)
        cv2.fillPoly(m, [np.round(np.array(poly) * w / 1800).astype(np.int32)], 1, cv2.LINE_AA)
        g = g * (1 - m * (1 - dim))
    for poly, closed in EDGE.get(name, []):
        q = np.round(np.array(poly) * w / 1800).astype(np.int32)
        cv2.polylines(lines, [q], closed, 1, max(2, round(w / 600)), cv2.LINE_AA)
    if name in CRISP:
        m = np.zeros((h, w), np.uint8)
        cv2.fillPoly(m, [np.round(np.array(CRISP[name]) * w / 1600).astype(np.int32)], 1)
        part = cv2.GaussianBlur(g, (0, 0), w / 1000)
        dark = np.clip((105 - part) / 12, 0, 1) * m
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (round(w / 110) | 1,) * 2)
        near = (cv2.dilate((dark > 0.5).astype(np.uint8), k) * m) > 0
        g = np.where(near & (dark < 0.5), cv2.dilate(part, k), g)
        lines = np.maximum(lines, dark)
    if name in TAG:
        wide, corners, (x0, y0, x1, y1) = TAG[name]
        f = w / wide
        q = np.round(np.array(corners) * f).astype(np.int32)
        box = slice(round(y0 * f), round(y1 * f)), slice(round(x0 * f), round(x1 * f))
        part = cv2.GaussianBlur(g[box], (0, 0), 1.2)
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (round(w / 30) | 1,) * 2)
        whole = cv2.morphologyEx(part, cv2.MORPH_CLOSE, k)
        m = np.zeros((h, w), np.uint8)
        cv2.fillPoly(m, [q], 1)
        g[m > 0], lines[m > 0] = 255, 0
        lines[box] = np.clip((0.75 - part / np.maximum(whole, 1)) / 0.15, 0, 1)
        cv2.polylines(lines, [q], True, 1, max(2, round(w / 600)), cv2.LINE_AA)
    g = np.clip(g, 0, 255).astype(np.uint8)
    g = cv2.fastNlMeansDenoising(g, None, 9, 7, 21)  # 底片顆粒抹平，毛、反光、血跡的邊留著
    return np.dstack([g] * 3), lines


def job(args):
    path, widths, files = args
    name = path.rsplit("/", 1)[1]
    im = np.array(source(f"{path}-{max(widths)}.webp", files).convert("RGB"))
    flash = FLASH.get(name)
    if flash:
        im, lines = repaired(name, im)
    im = Image.fromarray(im)
    done = []
    for w in widths:
        # 先印兩倍再縮一半：細線和刻度比較乾淨。
        size = (w * 2, round(im.height * w * 2 / im.width))
        cell = 12 if w >= 1600 else 10 if w >= 800 else 8
        out = plate(np.array(im.resize(size, Image.LANCZOS)), w * 2 / 2880, cell, flash=flash)
        if flash:
            a = cv2.resize(lines, size, interpolation=cv2.INTER_AREA)[..., None]
            out = (out * (1 - a) + INK * a).astype(np.uint8)
        out = Image.fromarray(out).resize((w, size[1] // 2), Image.LANCZOS)
        done.append(write(np.array(out), f"{path}-{w}.webp"))
    return "\n".join(done)


def main():
    files = set(git("ls-tree", "-r", "--name-only", SOURCE, "src/ui/photos", "src/ui/props").decode().split())
    sets = {}
    for f in files:
        if m := re.fullmatch(r"(.+)-(\d+)\.webp", f):
            sets.setdefault(m[1], []).append(int(m[2]))
    with Pool(3) as pool:
        for line in pool.imap(job, [(n, sorted(w), files) for n, w in sorted(sets.items())]):
            print(line, flush=True)


if __name__ == "__main__":
    main()
