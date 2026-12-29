"""結辯四個機位（closing-c1、c2、c3、rebut）的人：3D 姿勢、法庭座標，機位抄自場景的 closing.py（公尺、z 向上）。
  python3 tools/standee/human/closing.py obj OUT              OUT/closing-<機位>/<人>.obj，給場景算影子、反射、遮擋
  python3 tools/standee/human/closing.py layer 資料夾 [機位 …]   讀 <資料夾>/occ/closing-<機位>-<人>.png（白＝被前景擋住），出 web/（1920）、hires/（2880）的 closing-<機位>-people.webp
  python3 tools/standee/human/closing.py print 資料夾 OUT [機位 …｜gallery]   同上，直接印成版畫（AVIF）；沒有 occ 就照 <資料夾>/old/ 舊人物層看得見的範圍。gallery＝撤案那場旁聽席的三個人
  python3 tools/standee/human/closing.py preview OUT 底圖資料夾   疊在 t1-{C1,C2,C3,P}.jpg 上（不算前景遮擋）"""
import sys
from PIL import ImageFilter
import dress, jury
from scenes import *

FULL = (1920, 1080); BACK = [(h, .11) for h in ('clasped', 'lap', 'clasped', 'clasped', .55, .63)]   # how the back row holds its hands (jury.juror)
CAMC = {'c1': Cam((-.6, -1.2, 1.5), (3.9, 2, 1.25), 28, FULL), 'c2': Cam((5.1, 1.13, 1.78), (2.85, 2.35, 1.40), 35, FULL),
        'c3': Cam((1.7, .2, 1.55), (4.6, 1.35, 1.05), 40, FULL), 'rebut': Cam((4, -1.5, 1.5), (2.3, .5, 1.4), 40, FULL),
        'bench': Cam((-.75, 1.5, 1.75), (-1.0, 5.6, 2.13), 36, FULL)}
LUCAS = (2.85, 2.35); TWELVE = (0, 2, 5, 4, 17, 3, 7, 13, 20, 1, 11, 12)   # twelve different people: the shots are close enough to see a repeat


def lucas_speaks():
    "side on to the camera behind the jury, talking to the far end of the box: right hand open at the waist, the other at his side"
    b = lucas(); stand(b); r = b.h('root'); arm(b, '.R', r + [-.27, -.33, .24], [-.45, .5, -.75], [-.30, -1, .30], [-.25, -.30, -.9], (6, 10, 8), .5)
    tilt(b, 2, 0); ground(b, *LUCAS, 0, 28); return Fig(b)


def lucas_waits():
    "the wide shot, before he starts: hands together low in front (a raised hand would touch the head of juror5)"
    b = lucas(); stand(b); clasp_front(b, .04); tilt(b, 2, 0); ground(b, *LUCAS, 0, 48); return Fig(b)


def morrow_speaks():
    "in front of the prosecution table, facing the box; one hand lifted, the other at her side"
    b = morrow(); z = b.v[:, 2] - b.rh('neck01')[2]; w = smooth(((z > -.34) & (z < -.09) & (np.abs(b.v[:, 0]) < .15) & (b.v[:, 1] < -.06)).astype(float), 4)[:, None]
    q = b.v.copy(); q[:, 1] = np.maximum(q[:, 1], -.130); b.v = b.v * (1 - w) + smooth(q, 12) * w   # a jacket front in profile, not a point
    stand(b); r = b.h('root'); arm(b, '.R', r + [-.17, -.33, .22], [-.5, .5, -.75], [.05, -1, .28], [-.2, -.25, -.95], (6, 10, 8), .5)
    tilt(b, 0, 0); ground(b, 2.25, .45, 0, 108); return Fig(b)


def at_table(mk, x, **k):
    "on one of the counsel chairs (court.py: y .45, facing the bench)"
    b = mk(1); sit(b, x, .45, 180, **k); on_table(b, .76, -.42, clasp=1); return Fig(place(b))


def on_bench():
    "leaning in to listen: upright, the desk lamp would cover his head in c2"
    b = judge(); sit(b, -1.10, 5.62, 2, seat=.517, lean=14, neck=-2); on_table(b, .84, -.46, .16); place(b); b.move([0, 0, .9]); return Fig(b)


def announces():
    "sending the jury out, seen straight on: sitting up, forearms on the bench, turned to the jury"
    b = judge(); sit(b, -1.05, 5.70, 26, seat=.517, lean=3, neck=0); on_table(b, .84, -.44, .15)
    [b.rot(j, Rz(a)) for j, a in (('neck01', 8), ('neck02', 10), ('head', 32))]; place(b); b.move([0, 0, .9]); return Fig(b)


class Juror:
    "same interface as Body.posed() for a juror that jury.py has already scaled onto the chair"
    def __init__(s, i, low=True):
        J = json.load(open(os.path.join(jury.bust.JURY, 'jurors.json')))['ep1']; s.p = J[TWELVE[i]]; v, f, s.b = jury.juror(s.p, i, *(BACK[i - 6] if i > 5 else (None, .05 * low))); s.m = v, f
    def posed(s): return s.m


def box_(rows, low=True): return {f'juror{i}': (lambda i=i: Fig(Juror(i, low))) for i in rows}


CL = {'c1': {'lucas': lucas_waits, 'morrow': lambda: at_table(morrow, 2.55, lean=2, neck=1), **box_(range(12))},
      'c2': {'lucas': lucas_speaks, 'judge': on_bench, **box_(range(6), False)},   # the camera stands where the back row sits
      'c3': box_(range(12)),
      'rebut': {'morrow': morrow_speaks, 'judge': on_bench},   # the defence table is outside this frame
      'bench': {'judge': announces}}


def draw(cam, bg, out):
    im = np.asarray(Image.open(bg).convert('RGB').resize(FULL, Image.LANCZOS)).astype(float); c = CAMC[cam]; L = []
    for who, mk in CL[cam].items():
        v, f = mk().b.posed(); p = c(v); f = f[(p[f][:, :, 2] > .15).all(1)]
        if len(f): L.append((np.median(p[:, 2]), who, v, f, p))
    for d, who, v, f, p in sorted(L, key=lambda t: -t[0]):
        a = cv2.resize(soften(mask(p, f, FULL, SS), 1.2), FULL, interpolation=cv2.INTER_AREA) / 255.; e = np.clip(a - cv2.warpAffine(a, np.float32([[1, 0, 2], [0, 1, 1]]), FULL), 0, 1) * .8
        im = im * (1 - a[..., None]) + np.array([7, 9, 12]) * a[..., None]; im = im * (1 - e[..., None]) + np.array([200, 170, 130]) * e[..., None]
        print(cam, who, 'head px', p[np.argmax(v[:, 2])][:2].round())
    Image.fromarray(im.astype(np.uint8)).save(out)


def obj(out):
    for cam, P in CL.items():
        d = os.path.join(out, 'closing-' + cam); os.makedirs(d, exist_ok=True)
        for who, mk in P.items():
            v, f = mk().b.posed()
            with open(os.path.join(d, who + '.obj'), 'w') as o:
                o.write('# CC0 body (MakeHuman / MPFB2), posed by tools/standee/human/closing.py\no body\n'); o.writelines('v %.4f %.4f %.4f\n' % tuple(q) for q in v); o.writelines('f %d %d %d\n' % tuple(t + 1) for t in f)
            print(cam, who, v.mean(0).round(2), 'z', v[:, 2].min().round(3), v[:, 2].max().round(3))


# ---- the people as one transparent layer -------------------------------------------------------
HI = (2880, 1620); BODY = np.array([7, 9, 12.]); RIM = np.array([222, 178, 134.])   # rim = the late sun on the wall panels
SUN = nrm([np.sin(np.radians(248.5)) * np.cos(np.radians(16)), np.cos(np.radians(248.5)) * np.cos(np.radians(16)), np.sin(np.radians(16))])   # az 248.5, el 16 (scene closing.py); y is north
WIN_X, WIN_Y, WIN_W, WIN_Z = -5.53, (6.2, 3.85, 1.5, -.85, -3.2), 1.3, (2.6, 5.9)   # west windows (court.py)


def sunlit(v):
    "0…1 per vertex: does the ray to the sun leave through a window (soft edge 12 cm)"
    t = (WIN_X - v[:, 0]) / SUN[0]; y = v[:, 1] + t * SUN[1]; z = v[:, 2] + t * SUN[2]; e = .12
    iy = np.max([np.clip((WIN_W / 2 - np.abs(y - w)) / e + .5, 0, 1) for w in WIN_Y], 0); return iy * np.clip((z - WIN_Z[0]) / e + .5, 0, 1) * np.clip((WIN_Z[1] - z) / e + .5, 0, 1)


def layer(cam, folder):
    from scipy.spatial import cKDTree
    c0 = CAMC[cam]; c = Cam((0, 0, 0), (0, 1, 0), 1, HI); c.p, c.R, c.k = c0.p, c0.R, c0.k * HI[0] / FULL[0]; W, H = HI; rgb = np.zeros((H, W, 3)); al = np.zeros((H, W)); L = []
    for who, mk in CL[cam].items():
        v, f = tess(*mk().b.posed(), 2); p = c(v); f = f[(p[f][:, :, 2] > .15).all(1)]
        if len(f): L.append((np.median(p[:, 2]), who, v, f, p))
    s2 = SUN @ c.R.T; s2 = nrm([s2[0], -s2[1]])   # toward the sun, on screen
    for _, who, v, f, p in sorted(L, key=lambda t: -t[0]):
        big = soften(mask(p, f, HI, SS), 1.6); oc = os.path.join(folder, 'occ', f'closing-{cam}-{who}.png')
        a = cv2.resize(big, HI, interpolation=cv2.INTER_AREA) / 255.
        if a.max() == 0: continue
        w = 2.6; d = cv2.distanceTransform((big > 127).astype(np.uint8), cv2.DIST_L2, 5) / SS; d = cv2.resize(d, HI, interpolation=cv2.INTER_AREA); g = cv2.GaussianBlur(a, (0, 0), 3.); gx, gy = -cv2.Sobel(g, cv2.CV_64F, 1, 0), -cv2.Sobel(g, cv2.CV_64F, 0, 1); n = np.hypot(gx, gy) + 1e-6
        face = np.clip(((gx * s2[0] + gy * s2[1]) / n + .15) / .85, 0, 1); band = np.clip((w - d) / 1.2 + .5, 0, 1) * (a > 0); ys, xs = np.nonzero(band * face > .01); lit = np.zeros_like(a)
        if len(xs): used = np.unique(f); dd, ii = cKDTree(p[used][:, :2]).query(np.c_[xs, ys], k=6); lit[ys, xs] = sunlit(v[used])[ii].mean(1)
        r = band * face * (.22 + .78 * cv2.GaussianBlur(lit, (0, 0), 2.))   # out of the sun a faint edge stays, so two people never merge
        col = BODY * (1 - r[..., None]) + RIM * r[..., None]
        # the mask is pulled in 1 px: the plate's own edge pixels are mixed with the lit wall behind and would show as a bright line
        if os.path.exists(oc): o = np.asarray(Image.fromarray(cv2.erode(np.asarray(Image.open(oc).convert('L')), np.ones((3, 3), np.uint8), iterations=2)).filter(ImageFilter.GaussianBlur(1.2)).resize(HI, Image.BOX)) / 255.; a = a * (1 - o)
        else: print('no mask', cam, who)
        rgb = col * a[..., None] + rgb * (1 - a[..., None]); al = a + al * (1 - a); print(cam, who, 'lit', round(float(lit[ys, xs].mean()) if len(xs) else 0, 2))
    st_ = np.where(al[..., None] > 1e-4, rgb / np.maximum(al, 1e-4)[..., None], BODY); im = Image.fromarray(np.dstack([st_, (1 - (1 - al.clip(0, 1)) ** .55) * 255]).round().clip(0, 255).astype(np.uint8), 'RGBA')   # .55: render.py EDGE
    for sub, size in (('hires', HI), ('web', FULL)):
        os.makedirs(os.path.join(folder, sub), exist_ok=True); q = os.path.join(folder, sub, f'closing-{cam}-people.webp'); (im if size == HI else im.resize(size, Image.LANCZOS)).save(q, quality=88, alpha_quality=95, method=6); print(q, os.path.getsize(q))


# ---- the same people as a screenprint -----------------------------------------------------------
LAP = {'juror9'}
NEAR = {('closing-c3', 'juror9'): 'juror8', ('closing-c3', 'juror10'): 'juror8'}   # they sit deeper than the cushion, so their own seat cut off the lap and the forearm: only what is in front of the neighbour too may cover them


def printed(name, people, c0, light, folder, out, out_name=None):
    "one person at a time (print.py standee, collar from dress.py), so everyone has their own paper edge; where somebody stands in front of somebody else the edge goes all the way round. light: toward the light, in court coordinates"
    import importlib.util
    q = importlib.util.spec_from_file_location('screenprint', os.path.join(REPO, 'tools/print/print.py')); pr = importlib.util.module_from_spec(q); q.loader.exec_module(pr)
    W, H = SIZE = (pr.WIDTH['land'], pr.WIDTH['land'] * 9 // 16); c = Cam((0, 0, 0), (0, 1, 0), 1, SIZE); c.p, c.R, c.k = c0.p, c0.R, c0.k * W / c0.res[0]; rgb = np.zeros((H, W, 3)); al = np.zeros((H, W)); L = []
    for who, mk in people.items():
        g = mk().b; v, f = g.posed(); p = c(v); f = f[(p[f][:, :, 2] > .15).all(1)]
        if len(f): L.append((np.median(p[:, 2]), who, g, v, f, p))
    s2 = np.array(light) @ c.R.T; side = 1 if s2[0] > 0 else -1
    for _, who, g, v, f, p in sorted(L, key=lambda t: -t[0]):
        tv, tf = tess(v, f, 2); tp = c(tv); a = cv2.resize(soften(mask(tp, tf[(tp[tf][:, :, 2] > .15).all(1)], SIZE, SS), 1.6), SIZE, interpolation=cv2.INTER_AREA)
        ys, xs = np.nonzero(a > 8)
        if not len(ys): continue
        x0, x1, y0, y1 = max(xs.min() - 12, 0), min(xs.max() + 12, W), max(ys.min() - 12, 0), min(ys.max() + 12, H); b = getattr(g, 'b', g); who_ = getattr(g, 'p', getattr(b, 'who', {}))
        M = dress.clean(dress.paint(b, who_, dress.wear(name, who, b), np.c_[p[:, :2] * SS, p[:, 2]], f, (H * SS, W * SS), 3)); cut = np.s_[y0:y1, x0:x1]
        head = np.ptp(p[:len(b.v)][b.wsum('head') > .5][:, 0]) * SS
        k_ = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (int(head * .2) | 1,) * 2); full = cv2.resize(a, (W * SS, H * SS), interpolation=cv2.INTER_LINEAR); gap = (cv2.morphologyEx(full, cv2.MORPH_CLOSE, k_) > 127) & (full < 128); n_, lb = cv2.connectedComponents(gap.astype(np.uint8)); by = np.unique(lb[cv2.dilate(M['hair'], np.ones((7, 7))) > 0]); gap = np.isin(lb, by[by > 0]) & who.startswith('juror')   # slits between the locks, or between a braid and the neck: solid hair
        if who.startswith('juror'):   # frayed ends of the hair: round
            round_ = np.clip((cv2.GaussianBlur(full, (0, 0), head * .06).astype(np.float32) - 105) * 6 + 128, 0, 255).astype(np.uint8); near_ = cv2.dilate((M['hair'] > 0).astype(np.uint8), np.ones((int(head * .10) | 1,) * 2)) > 0; near_ &= cv2.dilate(((M['skin'] > 0) & (M['hair'] == 0)).astype(np.uint8), np.ones((int(head * .25) | 1,) * 2)) > 0
            grown = near_ & (round_ > 127) & (full < 128); full[near_] = round_[near_]; M['hair'][grown] = 255; a = cv2.resize(full, SIZE, interpolation=cv2.INTER_AREA)
        M['hair'][gap] = 255; full[gap] = 255; a = np.maximum(a, cv2.resize(full, SIZE, interpolation=cv2.INTER_AREA))
        parts = {}
        for k, m in M.items():
            if k in ('white', 'deep'):   # cut from paper: straight edges, not torn along the triangles
                m = (cv2.GaussianBlur(m, (0, 0), max(1., head * .010)) > 127).astype(np.uint8); C = [cv2.approxPolyDP(q_, max(1., head * .016), True) for q_ in cv2.findContours(m, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)[0]]; m = np.zeros_like(m); cv2.drawContours(m, [q_ for q_ in C if len(q_) > 2], -1, 255, -1)
            parts[k] = cv2.resize(cv2.GaussianBlur(m, (0, 0), 1.4 if k in ('white', 'deep', 'blue', 'ink') else max(2., head * .014)), SIZE, interpolation=cv2.INTER_AREA)[cut] / np.float32(255)
        if name == 'closing-c3' and who in LAP:   # nothing but ink from the neck to the rail reads as standing: the edge of the thighs
            up = b.wsum('upperleg') > .5; thigh = mask(p, f[(f < len(up)).all(1) & up[np.minimum(f, len(up) - 1)].all(1)], SIZE, SS); thigh = cv2.GaussianBlur(thigh, (0, 0), 6); edge = cv2.morphologyEx((thigh > 127).astype(np.uint8) * 255, cv2.MORPH_GRADIENT, np.ones((9, 9))); inside = cv2.erode((full > 127).astype(np.uint8), np.ones((15, 15)))
            parts['deep'] = np.maximum(parts['deep'], cv2.resize(cv2.GaussianBlur(edge * inside, (0, 0), 1.2), SIZE, interpolation=cv2.INTER_AREA)[cut] / np.float32(255))
        A = a[cut]; lum = np.zeros_like(A); e = np.clip(A.astype(int) - cv2.warpAffine(A, np.float32([[1, 0, -4 * side], [0, 1, 1]]), A.shape[::-1]), 0, 255); lum[e > 128] = 255   # which side the sun is on
        P = pr.standee(np.dstack([lum, lum, lum, A]), pr.CELL['land'], parts)[..., :3].astype(float); a1 = A / 255.
        ring = np.clip(a1 - cv2.erode(a1, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))), 0, 1) * cv2.dilate(al[cut], np.ones((5, 5))); P = P * (1 - ring[..., None]) + pr.PAPER * ring[..., None]
        oc = os.path.join(folder, 'occ', f'{name}-{who}.png'); old = os.path.join(folder, 'old', f'{name}-people.webp')
        if os.path.exists(oc):
            o_ = cv2.imread(oc, 0); near = NEAR.get((name, who))
            if near: o_ = np.minimum(o_, cv2.imread(os.path.join(folder, 'occ', f'{name}-{near}.png'), 0))
            a1 = a1 * (1 - cv2.resize(cv2.GaussianBlur(cv2.erode(o_, np.ones((3, 3), np.uint8)), (0, 0), .8), SIZE, interpolation=cv2.INTER_AREA)[cut] / 255.)
        elif os.path.exists(old): a1 = np.minimum(a1, cv2.resize(cv2.imread(old, -1)[..., 3], SIZE, interpolation=cv2.INTER_AREA)[cut] / 255.)   # same pose as before: what showed then shows now
        else: print('no mask', name, who)
        rgb[cut] = P * a1[..., None] + rgb[cut] * (1 - a1[..., None]); al[cut] = a1 + al[cut] * (1 - a1); print(name, who, flush=True)
    im = np.dstack([np.where(al[..., None] > 1e-4, rgb / np.maximum(al, 1e-4)[..., None], pr.INK), al * 255]).round().clip(0, 255).astype(np.uint8)
    os.makedirs(out, exist_ok=True); q = os.path.join(out, out_name or f'{name}-people.avif'); Image.fromarray(im, 'RGBA').save(q, quality=pr.QUALITY); print(q, os.path.getsize(q))



def prints(cam, folder, out): printed('closing-' + cam, CL[cam], CAMC[cam], SUN, folder, out)
def gallery(folder, out): printed('court-gallery', SC['court-gallery'], CAM['court-gallery'], (-1, 0, 0), folder, out, 'prosecution-prelim-gallery.avif')   # the windows are in the west wall

if __name__ == '__main__':
    if sys.argv[1] == 'print': [gallery(*sys.argv[2:4]) if k == 'gallery' else prints(k, *sys.argv[2:4]) for k in sys.argv[4:] or [*CL, 'gallery']]; sys.exit()
    if sys.argv[1] == 'layer': [layer(k, sys.argv[2]) for k in sys.argv[3:] or CL]; sys.exit()
    if sys.argv[1] == 'obj': obj(sys.argv[2])
    else:
        for cam, bg in (('c1', 'C1'), ('c2', 'C2'), ('c3', 'C3'), ('rebut', 'P')): draw(cam, os.path.join(sys.argv[3], f't1-{bg}.jpg'), os.path.join(sys.argv[2], f'closing-{cam}.png'))
