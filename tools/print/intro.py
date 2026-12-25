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
    text = np.where(pool > 0.1, np.clip((text - 0.04) / 0.5, 0, 1), 0).astype(np.float32)

    def ink(a, b):
        return (1 - np.clip((t - a) / (b - a), 0, 1)).astype(np.float32)

    k = P.halftone(ink(0.02, 0.4), P.ANGLE["ink"], cell)
    m = P.halftone(ink(0.2, 0.62), P.ANGLE["deep"], cell)
    b = P.halftone(ink(0.5, 1.02), P.ANGLE["blue"], cell)
    k = np.maximum(k, np.maximum(P.halftone(text * 0.8, P.ANGLE["ink"], cell), np.clip((text - 0.5) * 6, 0, 1)))
    rng = np.random.default_rng(P.SEED)
    out = P.PAPER + P.noise(rng, h, w, 1.6)[..., None] * 1.8
    out = out * (1 - b[..., None] * (1 - P.BLUE / 255))
    out = out * (1 - m[..., None]) + P.DEEP * m[..., None]
    out = out * (1 - k[..., None]) + P.INK * k[..., None]
    return np.clip(out, 0, 255).astype(np.uint8)


def main():
    files = set(P.git("ls-tree", "-r", "--name-only", P.SOURCE, HOME).decode().split())

    def load(name):
        return P.resized(P.source(f"{HOME}/{name}.avif", files), "RGB")

    for cam in ("desktop", "phone"):
        vignette = Image.open(P.ROOT / HOME / f"court-0017w-vignette-{cam}.png").convert("RGBA")
        ink = Image.new("RGB", vignette.size, tuple(int(v) for v in P.INK))
        ink.putalpha(vignette.getchannel("A"))
        ink.save(P.ROOT / HOME / f"court-0017w-vignette-{cam}.png", optimize=True)
        blank, kind = load(f"paper-blank-{cam}")
        for page in ("blank", "numbers", "full", "full-en"):
            name = f"paper-{page}-{cam}"
            print(P.write(paper(blank, load(name)[0], P.CELL[kind]), f"{HOME}/{name}.avif"))
        for ep in ("ep1", "ep2"):  # 黑底疊加的亮縫：只換成紙色
            name = f"blind-{ep}-slit-screen-{cam}"
            light = tone(load(name)[0])
            glow = np.clip(light / np.percentile(light, 99.9), 0, 1)[..., None]
            print(P.write((P.PAPER * glow).astype(np.uint8), f"{HOME}/{name}.avif"))


if __name__ == "__main__":
    main()
