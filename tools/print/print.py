#!/usr/bin/env python3
"""把 3D 場景圖和人物立牌印成絹印風（和盧卡斯的頭像同一套顏色）。

    pip install numpy pillow pillow-avif-plugin opencv-contrib-python-headless
    python3 tools/print/print.py 'src/ui/plates/lobby-0800-*.jpg'
    python3 tools/print/print.py 'src/ui/plates/standee/lobby-*.png'
    python3 tools/print/print.py --like src/ui/court/vlight/vl-e1-1640.webp 'src/ui/court/vlight/vl-e1-*.webp'

原圖一律從 SOURCE 那一版 git 讀（寫實光影的最後一版），所以重跑多少次都不會把印過的圖再印一次。
用法、同一鏡頭的規則和檔案大小見 README.md。
"""
import argparse
import fnmatch
import io
import json
import re
import subprocess
from multiprocessing import Pool
from pathlib import Path

import cv2
import numpy as np
import pillow_avif  # noqa: F401  （讓 Pillow 會讀寫 AVIF）
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SOURCE = "3ac10ff366d1b595b042bcd2d9706325f26f856a"

PAPER = np.float32([236, 226, 207])  # #ece2cf
BLUE = np.float32([111, 156, 196])  # #6f9cc4
DEEP = np.float32([50, 75, 105])  # #324b69，藍上疊墨
INK = np.float32([20, 26, 42])  # #141a2a

WIDTH = {"land": 2304, "port": 1080}  # 輸出寬：橫圖、直圖（手機）
CELL = {"land": 6.0, "port": 7.5}  # 網點間距（輸出像素）
CONTRAST = 1.45  # 使用者 2026-12-25 定的明暗對比
ANGLE = {"ink": 45, "deep": 75, "blue": 15}
QUALITY = 40
SEED = 3  # 每張同一個亂數：同一鏡頭的紙紋、刮痕才不會逐張跳

_u, _v = np.meshgrid(np.linspace(0, 1, 300), np.linspace(0, 1, 300))
_LEVELS = np.sort(((np.cos(2 * np.pi * _u) + np.cos(2 * np.pi * _v)) / 4 + 0.5).ravel())


def halftone(t, angle, cell, top=0):
    """濃度 0..1 → 網點。原點在圖的左上角，所以同一尺寸的底圖和前景對得上。top：這一塊從底圖的第幾列開始。"""
    h, w = t.shape
    y, x = np.mgrid[top : top + h, 0:w].astype(np.float32)
    a = np.radians(angle)
    u, v = x * np.cos(a) + y * np.sin(a), y * np.cos(a) - x * np.sin(a)
    s = (np.cos(2 * np.pi * u / cell) + np.cos(2 * np.pi * v / cell)) / 4 + 0.5
    edge = np.interp(1 - t, np.linspace(0, 1, len(_LEVELS)), _LEVELS)
    dots = np.clip((s - edge) * cell * 1.1 + 0.5, 0, 1)
    return np.where(t <= 0.01, 0, np.where(t >= 0.99, 1, dots)).astype(np.float32)


def noise(rng, h, w, scale):
    n = rng.standard_normal((int(h / scale) + 2, int(w / scale) + 2)).astype(np.float32)
    n = cv2.resize(n, (w, h), interpolation=cv2.INTER_CUBIC)
    return n / n.std()


def lightness(im, u):
    """抹掉噪點的亮度，再把大塊、中塊的明暗差各拉開一點，立體感才讀得出來。"""
    # 用浮點算：夜景一格亮度就是一圈，先取整數會印出同心圓。
    s = cv2.bilateralFilter(im.astype(np.float32), int(9 * u) | 1, 16, 5 * u)
    lum = cv2.cvtColor(s / 255, cv2.COLOR_RGB2LAB)[..., 0] / 100
    # 原圖的底片顆粒（亮度起伏約 0.01）會印成雜點，這裡抹平；門板縫、皮面摺痕的起伏大得多，留得住。
    lum = cv2.ximgproc.guidedFilter(lum, lum, int(14 * u), 0.014**2)
    small = cv2.resize(lum, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    size = lum.shape[::-1]
    far, near = (
        cv2.resize(cv2.GaussianBlur(small, (0, 0), r * u / 4), size) for r in (300, 60)
    )
    # 變暗的那一邊有上限，亮燈旁邊的暗處才不會多一圈更暗的環。
    push = 0.35 * (lum - far) + 0.55 * (lum - near)
    return lum, lum + np.maximum(push, -0.3 * lum)


def exposure(lum, wide):
    """整張的黑點、白點、中間調。夜戲的中間調壓低，不會印成白天。"""
    lo, hi = np.percentile(wide[::4, ::4], [1, 99.8])
    hi = max(hi, 0.46)
    mid = float(np.median(np.clip((wide - lo) / (hi - lo), 0, 1)))
    key = np.interp(lum.mean(), [0.06, 0.16, 0.35, 0.6], [0.18, 0.27, 0.44, 0.54])
    gamma = float(np.clip(np.log(key) / np.log(np.clip(mid, 0.02, 0.98)), 0.45, 1.5))
    t = curve(wide, lo, hi, gamma)
    return lo, hi, gamma, float(np.clip(np.median(t), 0.3, 0.5))


def curve(wide, lo, hi, gamma):
    t = np.clip((wide - lo) / (hi - lo), 0, 1) ** gamma
    return np.where(t > 0.55, 0.55 + 0.45 * (np.clip(t - 0.55, 0, 1) / 0.45) ** 1.5, t)


def pixels(box, w, h):
    return [round(v * s) for v, s in zip(box, (w, h, w, h))]


def letters(like, u, box):
    """參考圖（最亮那張）牆字的筆畫。同一鏡位燈熄了，字還是同一塊銅字：照它印實墨，不會糊成一團。"""
    lum = lightness(like, u)[0]
    h, w = lum.shape
    x0, y0, x1, y1 = pixels(box, w, h)
    out = np.zeros_like(lum)
    part = lum[y0:y1, x0:x1]
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(25 * u) | 1,) * 2)
    deep = cv2.morphologyEx(part, cv2.MORPH_CLOSE, k) - part
    out[y0:y1, x0:x1] = np.clip((deep / np.percentile(deep, 99) - 0.35) * 5, 0, 1)
    return out


def tidy(im, u, box):
    """玻璃燈罩上的碎反光抹掉，罩頂只留一條完整的亮邊。"""
    h, w = im.shape[:2]
    x0, y0, x1, y1 = pixels(box, w, h)
    part = im[y0:y1, x0:x1]
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(19 * u) | 1,) * 2)
    clean = cv2.morphologyEx(part, cv2.MORPH_OPEN, k)
    top = int(14 * u)
    edge = cv2.morphologyEx(part[:top], cv2.MORPH_CLOSE, np.ones((1, 2 * (x1 - x0)), np.uint8))
    clean[:top] = np.maximum(clean[:top], edge)
    out = im.copy()
    out[y0:y1, x0:x1] = clean
    return out


def plate(im, u, cell, like=None, words=None, flash=None):
    """RGB uint8 → 絹印 RGB uint8。like：同一鏡頭共用的參考圖，曝光照它的，逐張換時不閃。

    flash=(黑點, 白點, 中間調)：閃光燈照片，亮度只跟著原圖走，不另外拉開局部明暗（深色東西外圍才不會多一圈光）。"""
    h, w = im.shape[:2]
    lum, wide = lightness(im, u)
    if flash:
        wide, (lo, hi, gamma), pivot = lum, flash, 0.45
    else:
        lo, hi, gamma, pivot = exposure(*(lightness(like, u) if like is not None else (lum, wide)))
    t = curve(wide, lo, hi, gamma)
    t = np.clip(pivot + (t - pivot) * CONTRAST, 0, 1)
    # 原圖看得見的暗部留一點深藍網點，白天的暗椅子、桌子才不會整塊變純墨。
    if not flash:
        t = np.maximum(t, 0.32 * np.clip(lum / 0.35, 0, 1) ** 0.8)
    line = cv2.GaussianBlur(lum, (0, 0), 1.3 * u) - cv2.GaussianBlur(lum, (0, 0), 5 * u)
    line /= 0.03 + 0.25 * lum
    # 真的暗縫兩邊都比它亮；亮塊旁邊的暗處只有一邊亮，不能描成一圈黑框。
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(17 * u) | 1,) * 2)
    seam = cv2.morphologyEx(lum, cv2.MORPH_CLOSE, k) - lum
    seam = np.clip((seam / (0.03 + 0.25 * lum) - 0.04) * 8, 0, 1)
    # 很暗又很平的牆：亮度只差一點點就會印出一塊塊的邊，抹成均勻的漸層。
    # 保邊的平滑：旁邊亮牆的光不會滲進人影裡。
    soft = t.astype(np.float32)
    for _ in range(2):
        soft = cv2.ximgproc.guidedFilter(soft, soft, int(60 * u), 0.015**2)
    flat = np.clip(1.6 - np.abs(t - soft) / 0.02, 0, 1) * np.clip((0.34 - soft) / 0.08, 0, 1)
    flat = cv2.GaussianBlur(flat.astype(np.float32), (0, 0), 6 * u)
    t = t + (soft - t) * flat
    if words is not None:  # 先把牆字從明暗裡抹掉，再照參考圖印一次筆畫
        x0, y0, x1, y1 = pixels(words, w, h)
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(25 * u) | 1,) * 2)
        t[y0:y1, x0:x1] = cv2.morphologyEx(t[y0:y1, x0:x1], cv2.MORPH_CLOSE, k)

    def amount(a, b):
        v = 1 - np.clip((t - a) / (b - a), 0, 1)
        return np.where(v > 0.985, 1, np.where(v < 0.015, 0, v)).astype(np.float32)

    k = halftone(amount(0.07, 0.32), ANGLE["ink"], cell)
    m = halftone(amount(0.25, 0.55), ANGLE["deep"], cell)
    b = halftone(amount(0.52, 0.95), ANGLE["blue"], cell)
    k = np.maximum(k, np.clip((-line - 0.16) * 9, 0, 1) * seam)  # 暗縫另印細線，不過網
    if words is not None:
        k = np.maximum(k, letters(like if like is not None else im, u, words))
    ridge = np.clip((line - 0.34) * 7, 0, 1) * np.clip((t - 0.3) / 0.25, 0, 1)  # 稜線上的亮邊留紙色
    ridge = ridge * (not flash)
    k, m, b = k * (1 - ridge), m * (1 - ridge), (b * (1 - 0.8 * ridge)).astype(np.float32)
    shift = np.float32([[1, 0, -cell * 0.18], [0, 1, cell * 0.14]])  # 藍版印偏一點點
    b = cv2.warpAffine(b, shift, (w, h), borderMode=cv2.BORDER_REPLICATE)

    rng = np.random.default_rng(SEED)
    grain, cloud = noise(rng, h, w, 1.6 * max(u, 0.7)), noise(rng, h, w, w / 14)
    wet = 0.965 + 0.02 * cloud + 0.015 * grain
    k, m, b = (np.clip(p * wet, 0, 1)[..., None] for p in (k, m, b))
    out = (PAPER + grain[..., None] * 1.8) * (1 - b * (1 - BLUE / 255))
    out = out * (1 - m) + DEEP * m
    return np.clip(out * (1 - k) + INK * k, 0, 255).astype(np.uint8)


FAR = 40  # 頭高不到這麼多（1440 寬的畫面）就是站得遠的人


def light_side(im):
    """人物立牌的光從哪邊來（讀亮邊）：左邊是 1，右邊是 -1。"""
    lit = (im[..., :3].max(2) > 60) & (im[..., 3] > 120)
    slope = cv2.Sobel(im[..., 3].astype(np.float32), cv2.CV_32F, 1, 0, ksize=5)
    return 1 if slope[lit].sum() >= 0 else -1


def standee(im, cell, parts=None, far=0, side=None):
    """far：站得遠的人的頭高（輸出像素）。臉放不下幾顆網點，改印平的深藍，受光側一條藍。
    parts：{skin, hair, white, deep} 的遮罩（0–1）。頭髮印成整塊墨色，衣服的網點只留在受光的窄邊，領口是紙色和深藍。

    人物立牌 RGBA → 絹印。受光邊讀原圖的亮邊；離受光邊越遠越暗，邊上一條紙色。"""
    parts = parts or {}
    hair = parts.get("hair")
    alpha = im[..., 3]
    if hair is not None and (hair > 0.5).any():
        # 頭髮和輪廓中間剩的一條細縫也是頭髮。
        ys, xs = np.nonzero(hair > 0.5)
        r = round(0.09 * max(np.ptp(ys), np.ptp(xs)))
        both = cv2.copyMakeBorder(((hair > 0.5) | (alpha < 128)).astype(np.uint8), r, r, r, r, cv2.BORDER_CONSTANT, value=1)
        both = cv2.morphologyEx(both, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1,) * 2))[r:-r, r:-r]
        # 只收貼著頭髮的那幾塊；別處的細縫（手臂和身體之間）不動。
        _, blobs = cv2.connectedComponents(((both > 0) & (alpha >= 128)).astype(np.uint8))
        keep = np.unique(blobs[hair > 0.5])
        band = np.isin(blobs, keep[keep > 0]) & (cv2.dilate((hair > 0.5).astype(np.uint8), np.ones((2 * r + 1,) * 2)) > 0)
        hair = np.maximum(hair, cv2.GaussianBlur(band.astype(np.float32), (0, 0), 2))
        if "skin" in parts:
            parts["skin"] = np.minimum(parts["skin"], 1 - hair)
    side = side or light_side(im)
    pad = 80
    a = cv2.copyMakeBorder(alpha, pad, pad, pad, pad, cv2.BORDER_CONSTANT)
    a = a.astype(np.float32) / 255

    def moved(x, y):
        return cv2.warpAffine(a, np.float32([[1, 0, side * x], [0, 1, y]]), a.shape[::-1])

    def lit_from(reach):
        # 輪廓一格一格往裡挪再平均。大張的人格子要多，再抹勻，臉上才不會留下一條條輪廓的影子。
        n = int(np.clip(reach / 3, 14, 60))
        t = np.mean([1 - moved(reach * i / n, reach * i / n * 0.35) for i in range(1, n + 1)], 0) * a
        t = cv2.GaussianBlur(t, (0, 0), reach / 9) / np.maximum(cv2.GaussianBlur(a, (0, 0), reach / 9), 0.05) * a
        return np.clip((t * 1.25 - 0.12) * 1.3 - 0.22, 0, 1).astype(np.float32)

    def big(m):
        return cv2.copyMakeBorder(m, pad, pad, pad, pad, cv2.BORDER_CONSTANT)

    reach = max(6, alpha.shape[1] * 0.3)
    t = lit_from(reach)
    if "skin" in parts:
        skin = big(parts["skin"])
        if "ink" in parts:  # 盧卡斯的狐狸毛是淺的：背光面也留一半網點，不會整顆頭變黑
            t = 0.5 + 0.5 * t
        t = t * skin + lit_from(max(5, reach * 0.3)) * 0.62 * (1 - skin)
    if far:
        skin = big(parts["skin"]) if "skin" in parts else np.zeros_like(a)
        strip = cv2.warpAffine(skin, np.float32([[1, 0, side * far * 0.2], [0, 1, 0]]), a.shape[::-1])
        deep = np.where(skin > 0.5, np.clip(t * 12, 0, 1), np.clip((t - 0.3) * 12, 0, 1))[..., None]
        blue = (np.clip(skin - strip, 0, 1) * np.clip((t - 0.6) * 12, 0, 1))[..., None]
    else:
        deep = np.where(t > 0.9, 1, np.clip(t * 1.25, 0, 1)).astype(np.float32)
        deep = halftone(deep, ANGLE["ink"], cell)[..., None]
        blue = np.clip((t - 0.62) * 1.5, 0, 0.6).astype(np.float32)
        blue = halftone(blue, ANGLE["blue"], cell)[..., None]
    r = float(np.clip(alpha.shape[1] / 110, 2.4, 4.5))
    rim = np.clip(a - moved(r, r * 0.4), 0, 1)[..., None]
    out = INK * (1 - deep) + DEEP * deep
    out = out * (1 - blue) + BLUE * blue
    for m, colour in ((hair, INK), (parts.get("deep"), DEEP), (parts.get("blue"), BLUE), (parts.get("white"), PAPER)):
        if m is not None:
            out = out * (1 - big(m)[..., None]) + colour * big(m)[..., None]
    out = out * (1 - rim) + PAPER * rim
    if "ink" in parts:  # 狐狸的鼻子、眼睛在亮邊上面，鼻尖才看得到
        ink = big(parts["ink"])[..., None]
        out = out * (1 - ink) + INK * ink
    return np.dstack([out[pad:-pad, pad:-pad], alpha]).astype(np.uint8)


# ── 讀寫檔 ──


def git(*args):
    return subprocess.run(["git", "-C", ROOT, *args], check=True, capture_output=True).stdout


def hires_name(path):
    """桌面版的高解析原圖，有就用它印。"""
    for low, high in (
        ("src/ui/plates/", "desktop/hires/"),
        ("src/ui/court/cam/", "desktop/hires/court-cam/"),
        ("src/ui/court/closing/", "desktop/hires/closing/"),
    ):
        if path.startswith(low):
            return high + path[len(low) :]
    return path


def source(path, files):
    """原圖：先看 fixed/ 有沒有修過的同名檔，沒有才從 SOURCE 那一版讀。"""
    fixed = sorted((ROOT / "tools/print/fixed").glob(f"{Path(path).stem}.*"))
    if fixed:
        return Image.open(fixed[0])
    name = hires_name(path)
    return Image.open(io.BytesIO(git("show", f"{SOURCE}:{name if name in files else path}")))


def resized(im, mode, width=None):
    kind = "port" if im.height > im.width else "land"
    w = width or WIDTH[kind]
    im = im.convert(mode).resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    return np.array(im), kind


def write(pixels, path):
    out = (ROOT / path).with_suffix(".avif")
    Image.fromarray(pixels).save(out, quality=QUALITY)
    if out.name != Path(path).name:
        (ROOT / path).unlink(missing_ok=True)
    return f"{out.relative_to(ROOT)}  {out.stat().st_size // 1024} KB"


def person_of(path):
    """standees.json 裡這張立牌：（場景名, 兩版的畫面大小, desktop 或 phone, 人的 id, 框）。"""
    stem, tag = Path(path).stem.rsplit("-", 1)
    sets = json.loads((ROOT / "src/ui/plates/standees.json").read_text())["sets"]
    for sid, group in sets.items():
        for who in group["people"]:
            if tag in who and Path(who[tag]["file"]).stem == Path(path).stem:
                return sid, group["size"], tag, who["id"], who[tag]["box"]
    raise SystemExit(f"standees.json 沒有 {path}")


def framed(im, path, files):
    """高解析立牌的框切得比 standees.json 緊；照兩邊的框擺回遊戲用的框裡，人才不會被拉長、移位。"""
    sid, sizes, tag, who, (x, y, w, h) = person_of(path)
    if hires_name(path) not in files or sorted((ROOT / "tools/print/fixed").glob(f"{Path(path).stem}.*")):
        k = 2 if im.height < 1200 else 1
        return im.resize((im.width * k, im.height * k), Image.LANCZOS)
    near = json.loads(git("show", f"{SOURCE}:desktop/hires/from.json"))["sets"][sid]
    bx, by, bw, bh = near["people"][who]["box"]
    unit = near["size"][0] / sizes[tag][0]  # 高解析一格是 standees.json 的幾分之一
    k = 2 if bh < 1200 else 1
    out = Image.new("RGBA", (round(w * unit * k), round(h * unit * k)))
    out.paste(im.resize((bw * k, bh * k), Image.LANCZOS), (round((bx - x * unit) * k), round((by - y * unit) * k)))
    # 高解析那張是舊姿勢（和遊戲用的對不上）就改用遊戲用的那張。
    game = Image.open(io.BytesIO(git("show", f"{SOURCE}:{path}"))).convert("RGBA").resize(out.size, Image.LANCZOS)
    a, b = (np.array(q.getchannel("A")) > 128 for q in (out, game))
    return out if (a & b).sum() > 0.94 * (a | b).sum() else game


def parts_of(path, shape):
    """這張立牌的皮膚、頭髮、襯衫領、外套領，和站得遠的人的頭高（不遠是 0）。
    parts3d.json 是算圖像素（2304×1440），照 standees.json 的框換到圖上。"""
    sid, sizes, tag, who, (x, y, w, h) = person_of(path)
    here = ROOT / "tools/standee"
    outline = json.loads((here / "parts3d.json").read_text()).get(f"{sid}-{who}")
    if not outline:
        return None, 0
    cfg = json.loads((here / f"cfg-{sid}.json").read_text())
    crops = {"desktop": (0, 0, cfg["frames_res"][0], 0), "phone": cfg["phone_crop_px"]}
    scales = {tag: sizes[tag][0] / (b[2] - b[0]) for tag, b in crops.items() if tag in sizes}
    x0, scale = crops[tag][0], scales[tag]
    # 電腦和手機只要有一版夠大，兩版都畫領子，同一個人才不會穿得不一樣。
    collar = outline["head"] * max(scales.values()) >= FAR
    out = {}
    for name in outline.keys() & {"skin", "hair", "white", "deep", "blue", "ink"}:
        if name in ("white", "deep") and not collar and "blue" not in outline:  # 站得遠的人不畫領子
            continue
        m = np.zeros(shape, np.uint8)
        for q in outline[name]:
            q = ((np.array(q) - [x0, 0]) * scale - [x, y]) * [shape[1] / w, shape[0] / h]
            cv2.fillPoly(m, [np.round(q * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
        out[name] = m.astype(np.float32) / 255
    head = outline["head"] * scale
    return out, head * shape[1] / w if head < FAR else 0


def job(args):
    path, like, files, words, dim, shade, zoom = args
    cv2.setNumThreads(1)
    if "/standee/" in path:
        im = np.array(framed(source(path, files).convert("RGBA"), path, files))
        parts, far = parts_of(path, im.shape[:2])
        # 光的方向讀最早那張：重畫過的輪廓、手機的裁切都不會讓同一場的光換邊。
        was = path.replace("-phone.", "-desktop.")
        was = np.array(Image.open(io.BytesIO(git("show", f"{SOURCE}:{was if was in files else path}"))).convert("RGBA"))
        return write(standee(im, 7.5, parts, far, light_side(was)), path)
    raw = source(path, files)
    width = raw.width if zoom != 1 else None
    im, kind = resized(raw, "RGB", width)
    # 直圖原本只有 720 寬，濾鏡半徑照 1440 寬的比例；橫圖照 2880 寬。
    u = zoom * (0.75 if kind == "port" else WIDTH["land"] / 2880)
    ref = resized(source(like, files), "RGB", width)[0] if like else im if dim != 1 else None
    if dim != 1:
        ref = np.clip(ref * float(dim), 0, 255).astype(np.uint8)
    if shade:
        im, ref = tidy(im, u, shade), ref if ref is None else tidy(ref, u, shade)
    out = plate(im, u, CELL[kind] * zoom, ref, words)
    done = [write(out, path)]
    # 前景（擋在人前面的桌面、欄杆）不另外印：從印好的底圖照原本的去背剪下來，網點才接得上。
    stem, ext = path.rsplit(".", 1)
    for tail in ("-front", "-front-back"):
        front = f"{stem}{tail}.{ext}"
        if front in files:
            mask = resized(source(front, files), "RGBA")[0][..., 3]
            keep = cv2.dilate(mask, np.ones((9, 9), np.uint8)) > 0  # 看不到的地方塗平，檔案才小
            done.append(write(np.dstack([np.where(keep[..., None], out, 0), mask]), front))
    return "\n".join(done)


def measured(path):
    """印好的圖：最暗 5% 的平均 L*（再少就只剩壓縮雜點）、黃色的像素數（紙色不算）。plates.test.ts 用這兩個數字驗收。"""
    im = np.array(Image.open(path).convert("RGB"))
    lab = cv2.cvtColor(im.astype(np.float32) / 255, cv2.COLOR_RGB2LAB)
    L = np.sort(lab[..., 0].ravel())
    yellow = (lab[..., 2] > 30) & (lab[..., 0] > 30)
    return round(float(L[: len(L) // 20].mean()), 2), int(yellow.sum())


def measure_manifest():
    """plates.json 的 floor_L 和 yellow_final_violations 從印好的圖重量一次（同一格有換圖的取最差的）。"""
    path = ROOT / "src/ui/plates/plates.json"
    data = json.loads(path.read_text())
    for p in data["plates"]:
        sets = [p["files"], *(v["files"] for v in p.get("variants", []))]
        got = {k: [measured(path.parent / s[k]["file"]) for s in sets if k in s] for k in p["files"]}
        p["floor_L"] = {k: min(a for a, _ in v) for k, v in got.items()}
        p["yellow_final_violations"] = {k: sum(b for _, b in v) for k, v in got.items()}
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")


def update_manifest():
    """plates.json 的檔名和檔案大小跟著印好的圖走。"""
    path = ROOT / "src/ui/plates/plates.json"
    text = path.read_text()

    def entry(m):
        name = re.sub(r"\.\w+$", ".avif", m[1])
        at = path.parent / name
        return f'"file": "{name}"{m[2]}{at.stat().st_size}' if at.exists() else m[0]

    text = re.sub(r'"file": "([^"]+)"(,\s*"bytes": )\d+', entry, text)
    json.loads(text)
    path.write_text(text)


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("files", nargs="+", help="原圖路徑（可用萬用字元，從專案根目錄算起，用原本的副檔名）")
    p.add_argument("--like", help="同一鏡頭共用這張的曝光")
    box = lambda v: [float(x) for x in v.split(",")]  # noqa: E731
    p.add_argument("--tidy", type=box, help="玻璃燈罩的範圍 x0,y0,x1,y1（比例）：碎反光抹掉")
    p.add_argument(
        "--words",
        type=box,
        help="牆字的範圍 x0,y0,x1,y1（比例）：筆畫照 --like 那張印，燈熄了也不糊",
    )
    p.add_argument("--dim", type=float, default=1, help="夜戲再壓暗：把參考圖提亮這麼多倍來算曝光")
    p.add_argument("--zoom", type=float, default=1, help="照原圖的寬印，網點放大這麼多倍（會推近、橫移的鏡頭）")
    p.add_argument("--jobs", type=int, default=3)
    a = p.parse_args()
    files = set(git("ls-tree", "-r", "--name-only", SOURCE, "src/ui", "desktop/hires").decode().split())
    skip = ("-front", "-front-back", "-rim", "-climb")
    todo = sorted(
        f
        for f in files
        if any(fnmatch.fnmatch(f, g) for g in a.files)
        and not f.endswith(".json")
        and not f.rsplit(".", 1)[0].endswith(skip)
    )
    if not todo:
        p.error("SOURCE 那一版沒有符合的檔")
    with Pool(a.jobs) as pool:
        for line in pool.imap(job, [(f, a.like, files, a.words, a.dim, a.tidy, a.zoom) for f in todo]):
            print(line, flush=True)
    update_manifest()
    measure_manifest()


if __name__ == "__main__":
    main()
