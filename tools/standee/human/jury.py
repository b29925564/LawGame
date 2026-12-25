"""陪審席鏡頭（B 機位）的十二張椅子：陪審員用 bust.py 的髮型、體型、配件，照真的椅子坐著，從真的機位投影。
機位和椅子抄自場景的 court.py（公尺、z 向上）。遴選可以讓任何人坐任何一張，所以每人只存兩個坐著的角度：
near（靠鏡頭那三欄）、far（遠的三欄），加一個站起來宣讀裁決的 stand（誰都可能當陪審長），畫面照每張椅子的頭框縮放擺放（CourtCamera.tsx cardFromHead）。
  python3 tools/standee/human/jury.py 預覽.png [時段]     十二人疊在底圖上
  python3 tools/standee/human/jury.py obj OUT            每張椅子一個 OBJ，給場景算前景遮罩"""
import sys, zlib
import bust, cards
from scenes import *

CAMB = Cam((.6, -2.6, 1.75), (4.3, 1, 1.15), 50, (1920, 1080))
SEAT = [(x, -.37 + .6 * i, z) for x, z in ((3.9, 0.), (4.73, .3)) for i in range(6)]   # juror0–5 front row, 6–11 back row
FAR = {3, 4, 5, 10, 11}; REP = {'near': 1, 'far': 4, 'stand': 8}   # the seat each view is projected from; stand = the foreperson on their feet, from the middle of the back row
CUSHION = .509
SINK = .08     # how far they settle into the chair: sitting on top of the cushion the whole trunk showed above the chair back and the back row looked as if it stood
SIZE = .88      # a little under life size: at full size the two rows merge into one black mass (heads of the front row on the bodies behind)
CAMDIR = os.path.join(REPO, 'src', 'ui', 'court', 'cam')


def hands(b, kind):
    "elbows bent, forearms on the armrests or over the lap: with the arms straight down they read as standing (designer 12-25)"
    if kind == 'folded':
        arm(b, '.L', [-.06, -.225, .86], [.6, .2, -.7], [-1, .15, .10], [-.1, -1, .2], (18, 30, 20), .8); arm(b, '.R', [.07, -.255, .845], [-.6, .2, -.7], [1, .15, .05], [.1, -1, .2], (18, 30, 20), .8)
    elif kind == 'clasped':
        arm(b, '.L', [.05, -.33, .79], [.9, .35, -.45], [-.75, -.6, -.1], [.1, -.4, .9], (24, 40, 24), .6); arm(b, '.R', [-.05, -.345, .805], [-.9, .35, -.45], [.75, -.6, -.1], [-.1, -.4, .9], (24, 40, 24), .6)
    elif kind == 'rests':
        for sd, s in (('.L', 1), ('.R', -1)): arm(b, sd, [s * .24, -.32, .76], [s * .5, .8, -.4], [-s * .1, -1, -.12], [0, -.2, 1], (14, 26, 18), .3)
    else: arm(b, '.L', [.12, -.34, .74], [.8, .45, -.5], [-.5, -.8, -.2], [.1, -.3, 1]); arm(b, '.R', [-.02, -.30, .80], [-.8, .45, -.5], [.85, -.45, -.1], [-.1, -.3, 1])


def juror(p, seat):
    "one juror on one chair, in court coordinates; the pose is the person's own, whatever the chair"
    b, _, _ = bust.person(p); rng = np.random.default_rng(zlib.crc32(('jury' + p['id'] + p['hair']).encode())); x, y, z = SEAT[seat]
    kind = ('lap', 'clasped', 'rests', 'folded')[rng.integers(4)]
    sit(b, x + .06, y, -90, seat=CUSHION, lean=rng.uniform(-7, -2), knee=rng.uniform(.07, .12), foot=rng.uniform(.34, .42), neck=rng.uniform(2, 7)); droop(b, -7); hands(b, kind)   # shoulders up a little: seen from the rail the necks looked long
    look = rng.uniform(-14, 14); b.rot('neck02', Rz(look * .4)); b.rot('head', Rz(look * .6)); b.rot('head', rotv([0, 1, 0], np.radians(rng.uniform(-3, 3))))
    v, f = place(b).posed(); o = np.array([x + .10, y, CUSHION]); return (v - o) * SIZE + o + [0, 0, z - SINK], f, b


def foreman(p, seat):
    "the foreperson on their feet in front of the chair, reading the verdict: turned to the bench like the others, the form held in front in both hands (high enough to clear the heads of the front row), elbows clear of the body"
    b, _, _ = bust.person(p); x, y, z = SEAT[seat]; stand(b, look=-6); r = b.h('root'); c = r + [0, -.46, .27]; t = np.radians(58); up = np.array([0, -np.cos(t), np.sin(t)])
    for sd, s in (('.L', 1), ('.R', -1)): arm(b, sd, c + [s * .135, .045, -.045], [s * .8, .55, -.35], [-s * .30, -.80, .30], [s * .75, -.25, -.55], (16, 30, 20), .3)
    q = [c + np.array([i * .108, 0, 0]) + up * j * .14 for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; b.sheet = np.array(q)
    b.rot('neck01', rotv([1, 0, 0], np.radians(3))); b.rot('head', rotv([1, 0, 0], np.radians(4)))
    H = np.linalg.inv(b.T[IX['spine01']]); g = np.array([[0, 1, 2], [0, 2, 3]]); b.extra.append((b.sheet @ H[:3, :3].T + H[:3, 3], g, 'spine01'))
    ground(b, x - .24, y, 0, -90); v, f = b.posed(); o = np.array([x - .24, y, 0]); return (v - o) * SIZE + o + [0, 0, z], f, b


def card(seat):
    "the 400×500 card of a chair on the 1920×1080 frame: pixel → card units (same as cardFromHead in CourtCamera.tsx)"
    hx, hy, hw, _ = json.load(open(f'{CAMDIR}/jury.json'))['standees'][f'juror{seat}']['head']; k = hw * 1920 / 196
    return np.array([hx * 1920 - 110 * k, hy * 1080 - 70 * k]), k


def figure(p, seat, up=False, hair=False):
    "2× mask of one juror on one chair (hair: only what shows of the hair); the image is wide enough for knees that leave the frame"
    v, f, b = (foreman if up else juror)(p, seat); x, _, z = SEAT[seat]
    if not up: f = f[(v[f][:, :, 2].max(1) > z + .47 - SINK) & (v[f][:, :, 0].max(1) > x - .62)]   # legs below the seat and knees are always behind the rail or the chairs in front
    c = Cam((.6, -2.6, 1.75), (4.3, 1, 1.15), 50, (1920, 1080)); q = c(v)
    m = soften(mask(q, f, (1920, 1500), SS), 1.2); shut = m if up else cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (35, 35)))   # no slit of light between arm and trunk
    if not hair: return shut
    h = cards.tidy(cards.paint(np.round(q[:, :2] * SS * 16).astype(np.int32), q[:, 2], f, cards.labels(b, p, len(v)), (1500 * SS, 1920 * SS))).astype(np.uint8)
    n, c = cv2.connectedComponents(((shut > 127) & (m < 128)).astype(np.uint8)); by = np.unique(c[cv2.dilate(h, np.ones((7, 7))) > 0]); h |= (np.isin(c, by[by > 0])).astype(np.uint8)   # what was closed next to the hair is hair too
    return cv2.GaussianBlur(h * 255, (0, 0), 2.5)


def sheet(p, seat):
    "2× mask of the back of the verdict form in the foreperson's hands, minus the fingers and sleeve in front of it"
    v, f, _ = foreman(p, seat); q = v[f[-2:]].reshape(-1, 3); n = np.cross(q[1] - q[0], q[2] - q[0]); eye = np.array([.6, -2.6, 1.75]); c = Cam(eye, (4.3, 1, 1.15), 50, (1920, 1080))
    near = ((v[f[:-2]].mean(1) - q[0]) @ n) * np.sign((eye - q[0]) @ n) > 0; return soften(mask(c(v), f[-2:], (1920, 1500), SS) & ~soften(mask(c(v), f[:-2][near], (1920, 1500), SS), 1.2), .6)


def view(p, name):
    "outline in card units, projected from the chair that stands for this view"
    hair = name.endswith('-hair'); name = name.removesuffix('-hair'); seat = REP['stand' if name == 'sheet' else name]; at, k = card(seat); out = []
    for q in polys(sheet(p, seat) if name == 'sheet' else figure(p, seat, name == 'stand', hair), .5 if name == 'sheet' else 1.):
        q = (q - at) / k; q = q[~((np.abs(np.roll(q, 1, 0) - q).sum(1)) < .6)]; r = []
        for i in range(len(q)):
            a, b_ = q[i] - q[i - 1], q[(i + 1) % len(q)] - q[i]; t = abs(np.degrees(np.arctan2(a[0] * b_[1] - a[1] * b_[0], a @ b_))); r.append([round(float(q[i][0])), round(float(q[i][1]))] + ([1] if t > 42 else []))
        out.append(r)
    return out


def preview(out, slot='d1-am', people=None):
    jur = json.load(open(os.path.join(bust.JURY, 'jurors.json')))['ep1']; people = people or [jur[i] for i in (0, 2, 5, 4, 17, 3, 7, 13, 20, 1, 11, 14)]
    im = np.asarray(Image.open(f'{CAMDIR}/jury-{slot}-default.webp').convert('RGB').resize((1920, 1080))).astype(float)
    def layer(name):
        a = np.asarray(Image.open(f'{CAMDIR}/jury-{slot}-default-{name}.webp').convert('RGBA').resize((1920, 1080))).astype(float); return a[..., :3], a[..., 3:] / 255
    for row, name in ((range(11, 5, -1), 'front-back'), (range(5, -1, -1), 'front')):
        for i in row:
            at, k = card(i); m = np.zeros((1080 * SS, 1920 * SS), np.uint8); [cv2.fillPoly(m, [np.round((np.array([t[:2] for t in q]) * k + at) * SS).astype(np.int32)], 255) for q in view(people[i], 'far' if i in FAR else 'near')]; a = cv2.resize(m, CAMB.res, interpolation=cv2.INTER_AREA)[..., None] / 255.; sh = cv2.warpAffine(a[..., 0], np.float32([[1, 0, 2.4], [0, 1, .8]]), CAMB.res)[..., None]; r = np.clip(a - sh, 0, 1) * .85; im = im * (1 - a) + np.array([7, 9, 12.]) * a; im = im * (1 - r) + np.array([228, 239, 226.]) * r
        c, a = layer(name); im = im * (1 - a) + c * a
    Image.fromarray(im.astype(np.uint8)).save(out)


def obj(out):
    "a typical juror on every chair"
    jur = {p['id']: p for p in json.load(open(os.path.join(bust.JURY, 'jurors.json')))['ep1']}; os.makedirs(out, exist_ok=True)
    for i in range(12):
        v, f, _ = juror(jur[('c-cpa', 'c-clerk', 'c-it')[i % 3]], i)
        with open(os.path.join(out, f'juror{i}.obj'), 'w') as o: o.write('# CC0 body (MakeHuman / MPFB2), posed by tools/standee/human/jury.py\no body\n'); o.writelines('v %.4f %.4f %.4f\n' % tuple(q) for q in v); o.writelines('f %d %d %d\n' % tuple(t + 1) for t in f)


if __name__ == '__main__': obj(sys.argv[2]) if sys.argv[1] == 'obj' else preview(*sys.argv[1:3])
