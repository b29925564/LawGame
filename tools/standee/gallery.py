"""撤案那場（尾聲 epilogue-dismissal）：旁聽席站起來的三個人，疊在檢方席機位上。
  python3 tools/standee/gallery.py 深度.npy [預覽.png]
深度：同一個鏡頭的場景深度（3840×2160，公尺；cc0 法庭 dr-prelim 的藍圖檔算的）。場景比人近的地方（欄杆、椅背、筆電）擋住人。
輸出 src/ui/court/cam/prosecution-prelim-gallery.webp（1920×1080，去背）。"""
import sys, os
import numpy as np, cv2
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..'); Z = np.load(os.path.abspath(sys.argv[1])); PV = sys.argv[2:] and os.path.abspath(sys.argv[2])
os.chdir(HERE + '/human'); sys.path.insert(0, '.')
from scenes import SC, CAM, render, soften  # noqa: E402

lin = lambda h: ((np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255) ** 2.2)
S, c = SC['court-gallery'], CAM['court-gallery']; A = np.zeros((1080, 1920)); C = np.zeros((1080, 1920, 3))
for who in ('cop1', 'cop2', 'rachel'):   # 遠到近
    fg = S[who](); d = c(fg.b.h('spine03')[None])[0][2]; m = soften(render(fg, c)['body']).astype(np.float32) / 255
    top = np.clip(m - np.roll(cv2.GaussianBlur(m, (0, 0), 1.2), 3, 0), 0, 1)                       # 天光從上面來：肩線、頭頂一條細邊
    a = m * ~(Z < d - .30); rim = np.clip(cv2.GaussianBlur(top, (0, 0), 1.0) * .5, 0, 1)[..., None]
    col = lin('#0b0d11') * (1 - rim) + lin('#c9d3e2') * .22 * rim
    sh = lambda q: cv2.resize(cv2.GaussianBlur(q, (0, 0), 2.0), (1920, 1080), interpolation=cv2.INTER_AREA)   # 和背後的護牆板一樣，稍微在景深外
    a1 = sh(a); c1 = sh((col * a[..., None]).astype(np.float32)); C = c1 + C * (1 - a1[..., None]); A = a1 + A * (1 - a1); xs = np.nonzero(a1.max(0) > .5)[0]; print(who, round(float(d), 2), 'x', xs.min(), xs.max(), 'y', np.nonzero(a1.max(1) > .5)[0].min())
rgb = (np.where(A[..., None] > 1e-4, C / np.maximum(A[..., None], 1e-4), 0).clip(0, 1) ** (1 / 2.2) * 255).round().astype(np.uint8)
im = Image.fromarray(np.dstack([rgb, (A.clip(0, 1) * 255).round().astype(np.uint8)]), 'RGBA'); im.save(ROOT + '/src/ui/court/cam/prosecution-prelim-gallery.webp', quality=90, method=6) if PV != 'x' else None
if PV:
    b = Image.open(ROOT + '/src/ui/court/cam/prosecution-prelim-default.webp').convert('RGBA'); b.alpha_composite(im); b.convert('RGB').save(PV)
