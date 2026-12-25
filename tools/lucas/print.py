#!/usr/bin/env python3
"""把盧卡斯的狐狸（同資料夾六個 .svg）印成絹印風的頭像，寫到 src/ui/cast/lucas/。

    python3 tools/lucas/print.py        # 需要 numpy、opencv-python；六張約 20 秒

svg 只放色塊（直線多邊形），顏色是「哪一塊版」的代號，不是最後的顏色；真正的墨色在 PLATES。
改表情就改 svg 裡的眉、眼、嘴、耳朵座標，再重跑。
"""
import re
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).parent
OUT = HERE.parents[1] / "src/ui/cast/lucas"
W, H = 1600, 2000  # svg 是 800×1000，放大兩倍
CROP = (slice(224, 2000), slice(98, 1519))  # 耳尖到領帶、肩膀都在框裡
DOT = 46  # 背景網點間距；縮到小卡每點仍有 2px

PAPER, BLUE, INK = (236, 226, 207), (111, 156, 196), (20, 26, 42)
GREY = (107, 127, 151)  # 小卡背景的藍降飽和，和剪影卡的灰底同一家

# svg 顏色 → （藍版濃度, 墨版濃度）；沒列到的是全墨
PLATES = {
    "#59616f": (0.3, 0), "#7d8694": (0.3, 0), "#a3abb6": (0, 0), "#ecdfcb": (0, 0),
    "#efe7d9": (0, 0), "#9fb8d0": (0, 0), "#7a828d": (0.3, 0), "#8a94a3": (0.75, 0),
    "#5d6a7c": (1, 0.28), "#2b3f72": (1, 0.3), "#2b313d": (1, 0.5), "#4a515e": (1, 0.6),
    "#232833": (1, 0.66), "#3b4350": (1, 0.66),
}  # fmt: skip
EYES = "#0c0e14"  # 眉、眼：暗面那一側外圍要留一圈藍
DARK_SIDE = ("#2b313d", "#5d6a7c", "#3b4350")


def noise(sigma, seed):
    """平滑雜訊，平均 0、標準差 1。"""
    step = max(1, int(sigma / 3))
    n = np.random.default_rng(seed).normal(size=(H // step + 2, W // step + 2)).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), max(sigma / step, 0.6))
    n = cv2.resize(n, (W, H), interpolation=cv2.INTER_CUBIC)
    return (n - n.mean()) / n.std()


def shapes(svg):
    """讀 svg 的 path（只有 M L H V Z）：[(多邊形們, 填色, 線色)]。"""
    out = []
    for attrs in re.findall(r"<path ([^>]*)/>", svg):
        polys, pts, cmd = [], [], ""
        tokens = iter(re.findall(r"[MLHVZ]|-?[\d.]+", re.search(r'\bd="([^"]*)"', attrs)[1]))
        for tok in tokens:
            if tok.isalpha():
                cmd = tok
                if cmd in "MZ" and pts:
                    polys, pts = [*polys, pts], []
                continue
            v = float(tok)
            pts.append({"H": lambda: (v, pts[-1][1]), "V": lambda: (pts[-1][0], v)}.get(cmd, lambda: (v, float(next(tokens))))())
        if pts:
            polys.append(pts)
        fill, stroke = (re.search(rf'{k}="(#\w+)"', attrs) for k in ("fill", "stroke"))
        out.append(([np.array(p) * 2 for p in polys], fill and fill[1], stroke and stroke[1]))
    return out


def regions(items):
    """每塊一個編號；邊緣輕微手抖、尖角微圓，像刀刻的版。"""
    label = np.zeros((H, W), np.uint8)
    fills = [polys_fill for polys_fill in items if not polys_fill[2]]
    for i, (polys, _, _) in enumerate(fills, 1):
        cv2.fillPoly(label, [np.int32(np.round(p)) for p in polys], i)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    label = cv2.remap(label, x + 2 * noise(60, 3), y + 2 * noise(60, 4), cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
    best, out = np.full((H, W), -1, np.float32), np.zeros_like(label)
    for i in range(len(fills) + 1):
        near = cv2.GaussianBlur((label == i).astype(np.float32), (0, 0), 3)
        win = near > best
        best[win], out[win] = near[win], i
    return out, [None, *(f[1] for f in fills)]


def halftone(tone, angle):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    a = np.radians(angle)
    wave = lambda u, v: (np.cos(2 * np.pi * u) + np.cos(2 * np.pi * v)) / 4 + 0.5  # noqa: E731
    screen = wave((x * np.cos(a) + y * np.sin(a)) / DOT, (y * np.cos(a) - x * np.sin(a)) / DOT)
    levels = np.sort(wave(*np.meshgrid(np.linspace(0, 1, 300), np.linspace(0, 1, 300))).ravel())
    cut = np.interp(1 - tone, np.linspace(0, 1, len(levels)), levels)
    dots = np.clip((screen - cut) * DOT * 1.1 + 0.5, 0, 1)
    return np.where(tone <= 0.01, 0, np.where(tone >= 0.99, 1, dots))


def pressed(plate, seed):
    """墨不勻，偶爾漏一點白。"""
    even = 0.95 + 0.03 * noise(120, seed) + 0.03 * noise(1.4, seed + 1)
    miss = noise(2.0, seed + 2) + 0.8 * noise(60, seed + 3) > 3.7
    return np.clip(plate * even * ~miss, 0, 1)


def fox(svg, size=(1600, 2000), at=(0, 0), dot=None, cut=False):
    """size：畫布大小；at：狐狸往右下移多少。dot：整張都過這麼細的網（商店圖用），0 是整片藍、不放網點（圖示用），不給就只有背景過粗網（小卡）。
    cut：另外回傳狐狸加圓盤的範圍（0–1），好疊在別的圖上。"""
    global W, H, DOT
    keep, (W, H) = (W, H, DOT), size
    DOT = dot or DOT
    try:
        return _fox([([p + at for p in polys], *ink) for polys, *ink in shapes(svg)], at, bool(dot), dot == 0, cut)
    finally:
        W, H, DOT = keep


def _fox(items, at, fine, plain, cut):
    label, colors = regions(items)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    has = lambda *c: np.isin(label, [i for i, k in enumerate(colors) if k in c])  # noqa: E731

    blue, ink = np.ones((H, W), np.float32), np.ones((H, W), np.float32)
    for color, (b, k) in PLATES.items():
        area = has(color)
        blue[area], ink[area] = b, k
    iris = has("#8db4d6")
    blue[iris], ink[iris] = 0.35, 0

    back = label == 0
    far = np.hypot(x - 808 - at[0], y - 930 - at[1])
    disc = back & ((far < 690) | plain)
    ground = back & ~disc
    ink[back] = np.where(disc, 0, 0.2 + 0.12 * y / H)[back]  # 背景網點要淡，西裝的輪廓才讀得到
    if fine:  # 大圖的背景越遠越暗，圓盤才跳得出來
        ink[ground] = np.clip(0.34 + 0.3 * (far - 690) / 900, 0, 0.8)[ground]

    eyes = has(EYES).astype(np.uint8)
    halo = cv2.dilate(eyes, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19))) > eyes
    halo &= (x > 812 + at[0]) & has(*DARK_SIDE)
    blue[halo], ink[halo] = 1, 0

    dots = ground | fine
    blue = np.where(dots, halftone(blue, 15), blue).astype(np.float32)
    ink = np.where(dots, halftone(ink, 45), ink).astype(np.float32)
    for polys, _, stroke in items:
        if stroke:
            line = np.zeros((H, W), np.float32)
            cv2.polylines(line, [np.int32(p) for p in polys], False, 1.0, 14, cv2.LINE_AA)
            ink = np.maximum(ink, line)

    # 兩塊版故意沒對準一點點
    blue = cv2.warpAffine(blue, np.float32([[1, 0, -7], [0, 1, 6]]), (W, H), borderMode=cv2.BORDER_REPLICATE)
    blue, ink = pressed(blue, 30)[..., None], pressed(ink, 40)[..., None]
    paper = np.float32(PAPER) + noise(1.5, 50)[..., None] * 2.5
    tint = np.where(back[..., None] & (not fine and not plain), np.float32(GREY), np.float32(BLUE))
    out = paper * (1 - blue * (1 - tint / 255))
    out = out * (1 - ink) + np.float32(INK) * ink
    out = np.clip(out, 0, 255).astype(np.uint8)[..., ::-1]
    return (out, cv2.GaussianBlur((~ground).astype(np.float32), (0, 0), 1)) if cut else out


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for src in sorted(HERE.glob("*.svg")):
        card = fox(src.read_text())[CROP]
        for w in (144, 512):
            small = cv2.resize(card, (w, w * 5 // 4), interpolation=cv2.INTER_AREA)
            cv2.imwrite(str(OUT / f"{src.stem}-{w}.webp"), small, [cv2.IMWRITE_WEBP_QUALITY, 86])
