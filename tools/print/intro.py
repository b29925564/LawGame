#!/usr/bin/env python3
"""片頭開頭那張起訴書和百葉窗的亮縫。其他片頭圖用 print.py（court.sh intro）。

紙的三層（空白、行號、全文）在遊戲裡疊著逐行露出，所以光池的明暗一律照空白那張印，
字另外印墨：對焦的字印實，糊開的字印成網點。
"""
import cv2
import numpy as np
import print as P
from PIL import Image

HOME = "src/ui/intro"


def tone(im):
    return cv2.cvtColor(im, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255


def paper(blank, page, cell):
    h, w = blank.shape[:2]
    light = tone(blank)
    pool = cv2.GaussianBlur(light, (0, 0), w / 90)  # 紙的纖維不印
    t = np.clip((pool - 0.08) / (np.percentile(pool, 97) - 0.08), 0, 1)
    text = 1 - np.clip(tone(page) / np.maximum(light, 0.05), 0, 1)
    text = np.where(pool > 0.1, np.clip((text - 0.03) / 0.36, 0, 1), 0).astype(np.float32)

    def ink(a, b):
        return (1 - np.clip((t - a) / (b - a), 0, 1)).astype(np.float32)

    k = P.halftone(ink(0.02, 0.4), P.ANGLE["ink"], cell)
    m = P.halftone(ink(0.2, 0.62), P.ANGLE["deep"], cell)
    b = P.halftone(ink(0.5, 1.02), P.ANGLE["blue"], cell)
    k = np.maximum(k, np.maximum(P.halftone(text * 0.92, P.ANGLE["ink"], cell), np.clip((text - 0.5) * 6, 0, 1)))
    out = np.full((h, w, 3), P.PAPER)
    out = out * (1 - b[..., None] * (1 - P.BLUE / 255))
    out = out * (1 - m[..., None]) + P.DEEP * m[..., None]
    out = out * (1 - k[..., None]) + P.INK * k[..., None]
    return np.clip(out, 0, 255).astype(np.uint8)


# 0:29 背影的外框（桌機原圖座標）。右半邊的暗牆和身體幾乎同色，那一側照這條線切。
BACK = """2080,705 2135,765 2160,850 2145,960 2125,1005 2110,1010 2105,1080 2125,1125 2145,1153 2200,1153
2280,1190 2350,1225 2395,1280 2410,1340 2410,1500 2425,1660 2435,1760 2435,2100 1766,2100 1766,1880 1690,1880 1595,1790
1590,1768 1510,1768 1462,1700 1465,1590 1510,1550 1600,1550 1620,1500 1620,1240 1840,1140 1840,700 1990,695"""

# 盧卡斯的頭從背後看：兩隻耳朵、往外尖的臉頰毛，收到頸根。比原圖那顆頭大一圈，蓋得住。
FOX = """1770,566 1868,606 1956,688 2042,688 2130,606 2228,566 2196,700 2166,800 2204,934 2150,980 2126,1036 2068,1050
1999,1094 1930,1050 1872,1036 1848,980 1794,934 1832,800 1802,700"""


def back(im, printed, cell, scale, at):
    """0:29 盧卡斯的背影：原圖裡是一塊平色，照立牌的印法補體積、紙色細邊。at：桌機原圖座標 → 這張圖。"""
    h, w = printed.shape[:2]
    big = im.shape[1] / w
    x, y = at(2200, 1700)  # 背上的一點
    flat = np.abs(im.astype(np.int16) - im[y, x].astype(np.int16)).max(2) < 5
    k = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(n * scale) | 1,) * 2)  # noqa: E731
    frame = np.zeros(im.shape[:2], np.uint8)
    cv2.fillPoly(frame, [np.array([at(*map(int, p.split(","))) for p in BACK.split()])], 1)
    right = np.arange(im.shape[1]) > at(2020, 0)[0]
    solid = cv2.morphologyEx(((flat | right) & (frame > 0)).astype(np.uint8), cv2.MORPH_OPEN, k(9))
    solid = cv2.connectedComponents(solid)[1]
    solid = (solid == solid[y, x]).astype(np.uint8)
    pad = int(40 * scale)  # 原圖的輪廓光畫在身體上，一起收進來
    solid = cv2.copyMakeBorder(solid, pad, pad, pad, pad, cv2.BORDER_REPLICATE)
    solid = cv2.morphologyEx(cv2.dilate(solid, k(9)), cv2.MORPH_CLOSE, k(17))[pad:-pad, pad:-pad]
    fur = np.zeros_like(solid)
    cv2.fillPoly(fur, [np.array([at(*map(int, p.split(","))) for p in FOX.split()])], 1)
    solid |= fur
    size = (w, h)
    a = cv2.GaussianBlur(cv2.resize(solid * 255, size, interpolation=cv2.INTER_AREA), (0, 0), 1)
    fur = cv2.GaussianBlur(cv2.resize(fur * 255, size, interpolation=cv2.INTER_AREA), (0, 0), 1).astype(np.float32) / 255
    one = scale / big  # 桌機原圖的 1 px 在輸出圖上多大
    a = a.astype(np.float32) / 255

    def spot(points, soft=0, line=None):
        """桌機原圖座標的一塊（或一條）形狀，邊糊 soft。"""
        m = np.zeros((h, w), np.float32)
        z = np.array([[v / big for v in at(*q)] for q in points]) * 16
        if line is None:
            cv2.fillPoly(m, [z.round().astype(np.int32)], 1, cv2.LINE_AA, 4)
        else:
            cv2.polylines(m, [z.round().astype(np.int32)], False, 1, max(2, round(line * one)), cv2.LINE_AA, 4)
        return cv2.GaussianBlur(m, (0, 0), soft * one) if soft else m

    def lit(reach, gain):
        """受光側（左）的濃淡：離邊越遠越小，順著變到沒有。"""
        far = cv2.GaussianBlur(a, (0, 0), reach * one)
        far = cv2.warpAffine(far, np.float32([[1, 0, reach * one], [0, 1, reach * one * 0.3]]), (w, h), borderMode=cv2.BORDER_REPLICATE)
        return np.clip((1 - far) * gain - 0.12, 0, 1) * a

    def curve(*q):
        """三點的二次曲線。"""
        t = np.linspace(0, 1, 24)[:, None]
        q = np.float32(q)
        return ((1 - t) ** 2 * q[0] + 2 * t * (1 - t) * q[1] + t**2 * q[2]).round().astype(int).tolist()

    nape, seam = curve((1926, 1112), (2015, 1172), (2116, 1096)), curve((1880, 1166), (2015, 1262), (2166, 1166))
    neck = spot([(1840, 960), (1840, 1100), *nape, (2200, 1090), (2200, 960)], 1) * (1 - fur)
    hand = spot([(1455, 1530), (1455, 1775), (1590, 1775), (1650, 1690), (1640, 1540)], 10)
    t = lit(26, 1.15) * (1 - neck) * (1 - hand) + lit(34, 1.6) * neck + lit(30, 1.7) * hand
    t = np.maximum(t, (0.3 + 0.6 * lit(60, 1.6)) * fur)  # 毛色比衣服淺，背光面也留網點
    tone = P.halftone(t.astype(np.float32), P.ANGLE["ink"], cell)[..., None]
    cut = P.INK * (1 - tone) + P.DEEP * tone
    folds = spot(seam, line=5)
    for q in (((1470, 1626), (1512, 1602), (1560, 1612)), ((1462, 1662), (1506, 1640), (1556, 1652)), ((1464, 1700), (1504, 1682), (1548, 1692))):
        folds = np.maximum(folds, spot(curve(*q), line=6))
    cut = cut * (1 - folds[..., None]) + P.INK * folds[..., None]
    # 外套領的翻摺線受光，襯衫領露出一道紙色
    edge = spot([(x, y - 6) for x, y in seam[: len(seam) * 2 // 3]], line=4)[..., None]
    cut = cut * (1 - edge) + P.DEEP * edge
    shirt = spot([*nape, *[(x, y + 15) for x, y in reversed(nape)]])[..., None]
    cut = cut * (1 - shirt) + P.PAPER * shirt
    rim = np.clip(a - cv2.warpAffine(a, np.float32([[1, 0, 4.8 * one], [0, 1, 1.7 * one]]), (w, h), borderMode=cv2.BORDER_REPLICATE), 0, 1)
    yy, xx = np.mgrid[0:h, 0:w]  # 右肩：背光，不留邊
    far, low = [v / big for v in at(2060, 1080)]
    rim[(xx > far) & (yy > low)] = 0
    cut = cut * (1 - rim[..., None]) + P.PAPER * rim[..., None]
    a = a[..., None]
    return (printed * (1 - a) + cut * a).astype(np.uint8)


def wall():
    """手機法官席上方那段天花板的網點（court.css 的 .cam-wall）：底圖第 -0.3 到 0.3 張高，越往上越密。

    底圖只有燈管以下能用，上面由樣式把牆面拉高糊成底色，這張透明圖疊上去，網點的角度、大小、起點都和底圖一樣。
    """
    w, h = 280, round(P.WIDTH["land"] * 9 / 16 * 0.6)  # 280 px 剛好 33 個 45 度網點，左右接得起來
    up = np.linspace(1, 0, h, dtype=np.float32)[:, None] * np.ones((1, w), np.float32)
    k = P.halftone(0.14 + 0.5 * up, P.ANGLE["ink"], P.CELL["land"], top=-h // 2)
    rgb = np.full((h, w, 3), P.INK)
    print(P.write(np.dstack([rgb, k * 255]).astype(np.uint8), "src/ui/court/wall-dots.avif"))


def main():
    wall()
    files = set(P.git("ls-tree", "-r", "--name-only", P.SOURCE, HOME).decode().split())

    def load(name):
        im = P.source(f"{HOME}/{name}.avif", files)  # 照原圖的寬印，網點同比例放大
        return P.resized(im, "RGB", im.width)

    for cam, name, scale, at in (
        ("desktop", "court-0029D", 1, lambda x, y: (x, y)),
        ("phone", "court-0029P", 1.424, lambda x, y: (round(223.7 + 1.424 * (x - 1305.1)), round(2044.5 + 1.424 * (y - 1437.5)))),
    ):
        im = np.array(P.source(f"{HOME}/{name}.avif", files).convert("RGB"))
        kind, zoom = ("port", 1.5) if cam == "phone" else ("land", 1.406)
        cell = P.CELL[kind] * zoom
        out = P.plate(im, zoom * (0.75 if cam == "phone" else 0.8), cell)
        print(P.write(back(im, out, cell, scale, at), f"{HOME}/{name}.avif"))
    for cam in ("desktop", "phone"):
        vignette = Image.open(P.ROOT / HOME / f"court-0017w-vignette-{cam}.png").convert("RGBA")
        ink = Image.new("RGB", vignette.size, tuple(int(v) for v in P.INK))
        ink.putalpha(vignette.getchannel("A"))
        ink.save(P.ROOT / HOME / f"court-0017w-vignette-{cam}.png", optimize=True)
        blank, kind = load(f"paper-blank-{cam}")
        for page in ("blank", "numbers", "full", "full-en"):
            name = f"paper-{page}-{cam}"
            print(P.write(paper(blank, load(name)[0], P.CELL[kind] * 1.333), f"{HOME}/{name}.avif"))
        for ep in ("ep1", "ep2"):  # 黑底疊加的亮縫：只換成紙色
            name = f"blind-{ep}-slit-screen-{cam}"
            light = tone(load(name)[0])
            glow = np.clip(light / np.percentile(light, 99.9), 0, 1)[..., None]
            print(P.write((P.PAPER * glow).astype(np.uint8), f"{HOME}/{name}.avif"))


if __name__ == "__main__":
    main()
