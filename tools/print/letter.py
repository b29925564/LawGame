#!/usr/bin/env python3
"""印好的底圖上，把圖裡的字用原字型重新排過（網點會把小字吃掉）。

    python3 tools/print/letter.py            # print.py 印完跑一次，可以一直重跑
    python3 tools/print/letter.py lobby-0800

座標都以電腦版（2304 寬）的像素記；手機版是同一張原圖裁出來放大 4/3 倍，只差一個 x 位移。
每塊牌子先整塊塗平再排字，所以重跑不會疊字。字型：思源宋體（fonts/，只留用到的字）、
文泉驛正黑（apt install fonts-wqy-zenhei）、Liberation（apt install fonts-liberation）。
"""
import sys
from pathlib import Path

import cv2
import numpy as np
import pillow_avif  # noqa: F401
from PIL import Image, ImageDraw, ImageFont

from print import BLUE, INK, PAPER, QUALITY, measure_manifest, update_manifest

HERE = Path(__file__).resolve().parent
PLATES = HERE.parents[1] / "src/ui/plates"
SERIF = HERE / "fonts/NotoSerifTC-600-signs.ttf"
HEI = "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"
SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
ROMAN = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"
FINE = 8  # 先放大這麼多倍畫，再縮回去

# face：整塊塗平的範圍（四角）與顏色，None 是牆面的平均色再提亮一點，字才跳得出來。patch：再疊一塊紙色。rule：一條墨線。
# halo：不塗整塊，只在字外圍這麼寬的地方拿掉網點，用旁邊牆面的平均色。
# text：字、字型、字高、第一個字左緣和最後一個字右緣的中心點（字距自動撐滿）。
BRASS = [(1095, 772), (1208.5, 776), (1208.5, 818), (1095, 816)]
NOTICE = [(1018, 542), (1087, 542), (1087, 589), (1018, 589)]
LINTEL = [(1065, 412), (1239, 412), (1239, 477), (1065, 477)]
SIGNS = {
    "lobby-0800": dict(
        dx=656,
        face=(BRASS, BLUE),
        patch=[(1171.5, 778), (1204, 779), (1204, 798), (1171.5, 797)],
        text=[
            ("惠特洛克・海爾", SERIF, 15.5, (1099, 786.6), (1203, 789)),
            ("律師事務所", SERIF, 10.5, (1120, 806.5), (1184, 808.5)),
        ],
    ),
    "lobby-0800-en": dict(
        dx=656,
        face=(BRASS, BLUE),
        patch=[(1173, 778), (1206, 779), (1206, 798), (1173, 797)],
        text=[
            ("WHITLOCK &", SERIF, 11, (1099, 786.6), (1170, 788)),
            ("HALE", SERIF, 11, (1176, 788), (1203, 789)),
            ("ATTORNEYS AT LAW", SERIF, 8, (1105, 806.5), (1199, 809)),
        ],
    ),
    "holding-door": dict(
        dx=843.7,
        face=(NOTICE, PAPER),
        rule=[(1022, 562), (1083, 562)],
        text=[
            ("SECURE AREA", SANS, 9, (1022, 553), (1083, 553)),
            ("AUTHORIZED", SANS, 7.4, (1029, 570), (1076, 570)),
            ("PERSONNEL ONLY", SANS, 7.4, (1021, 580.5), (1084, 580.5)),
        ],
    ),
    "holding-door-zh": dict(
        dx=843.7,
        face=(NOTICE, PAPER),
        rule=[(1022, 563), (1083, 563)],
        text=[
            ("戒護區", HEI, 15, (1026, 553), (1079, 553)),
            ("非執勤人員", HEI, 9, (1028, 571), (1077, 571)),
            ("禁止進入", HEI, 9, (1033, 581.5), (1072, 581.5)),
        ],
    ),
    "s6-steps": dict(
        dx=1148.1,
        face=(LINTEL, None),
        text=[("卡爾德郡高等法院", HEI, 18, (1076, 444.5), (1228, 444.5))],
    ),
    "s6-steps-en": dict(
        dx=1148.1,
        face=(LINTEL, None),
        text=[
            ("CALDER COUNTY", ROMAN, 17, (1080, 431), (1224, 431)),
            ("SUPERIOR COURT", ROMAN, 17, (1080, 460), (1224, 460)),
        ],
    ),
    "sentencing-1000": dict(
        dx=1549.2,
        halo=7,
        text=[("法律之下　人人平等", SERIF, 32, (1208, 59.5), (1581, 65))],
    ),
    "sentencing-1000-en": dict(
        dx=1549.2,
        halo=7,
        text=[("EQUAL JUSTICE UNDER LAW", SERIF, 26, (1189, 58.5), (1601, 65))],
    ),
    # 法庭門牌：只在電腦版的畫面裡。
    **{
        name: dict(dx=1279.7, halo=5, text=[("3", ROMAN, 58, (943, 134), (963, 134))])
        for name in ("court3-corridor-0920", "court3-corridor-0920-hale")
    },
}


def line(text, font, size, a, b, to, shape):
    """一行字的遮罩：字距撐滿 a 到 b，順著 a→b 的斜度。"""
    k = to(1, 0)[0] - to(0, 0)[0]
    f = ImageFont.truetype(str(font), round(size * k))
    boxes = [f.getbbox(c) for c in text]
    ink = sum(r - x for x, _, r, _ in boxes)
    ax, ay = to(*a)
    bx, by = to(*b)
    gap = (bx - ax - ink) / max(1, len(text) - 1)
    solid = [i for i, (x, _, r, _) in enumerate(boxes) if r > x]
    mid = (min(boxes[i][1] for i in solid) + max(boxes[i][3] for i in solid)) / 2
    mask = Image.new("L", shape)
    d = ImageDraw.Draw(mask)
    x = ax
    for c, (l, _, r, _) in zip(text, boxes):
        y = ay + (by - ay) * (x - ax) / (bx - ax)
        d.text((x - l, y - mid), c, font=f, fill=255)
        x += r - l + gap
    return np.array(mask)


def letter(im, sign, phone):
    s = 4 / 3 if phone else 1
    dx = sign["dx"] if phone else 0
    points = [p for *_, a, b in sign["text"] for p in (a, b)] + list(sign.get("face", [[]])[0])
    xs, ys = zip(*((x * s - dx, y * s) for x, y in points))
    x0, y0 = max(0, int(min(xs)) - 40), max(0, int(min(ys)) - 40)
    x1, y1 = min(im.shape[1], int(max(xs)) + 40), int(max(ys)) + 40
    if max(xs) < 0:
        return im  # 在手機裁切外
    small = im[y0:y1, x0:x1]
    size = (small.shape[1] * FINE, small.shape[0] * FINE)

    def to(x, y):
        return ((x * s - dx - x0) * FINE, (y * s - y0) * FINE)

    out = small.astype(np.float32)

    def lay(mask, colour):
        nonlocal out
        m = cv2.resize(mask, small.shape[1::-1], interpolation=cv2.INTER_AREA)[..., None] / 255
        out = out * (1 - m) + np.float32(colour) * m

    def shape(draw):
        m = Image.new("L", size)
        draw(ImageDraw.Draw(m))
        return np.array(m)

    words = np.max([line(*t, to, size) for t in sign["text"]], 0)

    def grown(r):
        d = int(r * s * FINE) * 2 + 1
        return cv2.dilate(words, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (d, d)))

    def around(area, hole):
        """area 裡扣掉 hole 的平均色。"""
        m = cv2.resize(cv2.subtract(area, hole), small.shape[1::-1], interpolation=cv2.INTER_AREA)
        return small[m > 128].mean(0)

    if "face" in sign:
        quad, colour = sign["face"]
        area = shape(lambda d: d.polygon([to(*p) for p in quad], fill=255))
        lay(area, (around(area, grown(3)) + BLUE) / 2 if colour is None else colour)
    if "patch" in sign:
        lay(shape(lambda d: d.polygon([to(*p) for p in sign["patch"]], fill=255)), PAPER)
    if "rule" in sign:
        ends = [to(*p) for p in sign["rule"]]
        lay(shape(lambda d: d.line(ends, fill=255, width=int(1.5 * s * FINE))), INK)
    if "halo" in sign:
        r = sign["halo"]
        lay(grown(r), around(grown(r + 8), grown(r)))
    lay(words, INK)
    im[y0:y1, x0:x1] = np.clip(out, 0, 255).astype(np.uint8)
    return im


def main():
    for name in sys.argv[1:] or SIGNS:
        for kind in ("desktop", "phone"):
            path = PLATES / f"{name}-{kind}.avif"
            im = np.array(Image.open(path).convert("RGB"))
            Image.fromarray(letter(im, SIGNS[name], kind == "phone")).save(path, quality=QUALITY)
            print(path.name)
    update_manifest()
    measure_manifest()


if __name__ == "__main__":
    main()
