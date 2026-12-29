"""法庭鏡頭（證人、陪審員、檢辯雙方）的半身輪廓：同一套 CC0 人體，照 cast.json／jurors.json 的髮型、體型、配件打扮，坐著，手放腿上。
換成 400×500 的卡面座標（兩眼 y≈190，下巴 y=290）→ src/ui/jury/drawn.json。
  python3 tools/standee/human/bust.py [預覽.png]"""
import multiprocessing, sys, zlib
from scenes import *

JURY = os.path.join(REPO, 'src', 'ui', 'jury')
U, CX, CHIN = 810., 207., 290.   # units per metre, head centre, chin
FEM = {'wavy-side', 'bob', 'crop', 'pixie', 'tightcurl', 'ponytail', 'long', 'bouffant', 'wavy', 'topbun', 'braid', 'afro', 'curly', 'headscarf-knot'}
MEN = {'devon', 'arthur', 'c-busdriver', 'c-clerk', 'c-guard', 'c-night'}      # hair that both wear


def falls(b, side, reach, wide, wave=0, back=0):
    """shoulder-length hair in separate locks. side +1/-1 is where it falls: widest at the jaw and past the shoulder line; the other side is tucked behind the ear.
    seated() turns the head to the tucked side, so brow, nose, chin and neck stay in the outline (from straight on, long hair is a hood).
    back: how far (m) the locks behind hang out past the skull, for a figure seen in profile: flush with the neck, the scalp alone reads as a knitted cap"""
    scalp(b, lambda u, y, x: .008 + .020 * st(0, .6, u) * (1 + .35 * st(-.01, .03, x * side)) * (1 - .75 * st(-.045, -.085, y)) + .006 * st(.0, .06, y), side=.02, nape=.03, front=-.006, edge=.02, wob=.07, ears=0)
    rng = np.random.default_rng(11); zs = np.array([.150, .110, .060, .005, -.050, -.105, reach])
    for i, a in enumerate(np.radians(np.linspace(72, 215, 17))):   # 90 = the side it falls on, 180 = the back, past that = the tucked side
        q, c = np.sin(a) * side, -np.cos(a); k = 1 - .30 * st(np.radians(165), np.radians(215), a); o = rng.uniform(-.004, .004); e = zs + np.linspace(0, 1, 7) ** 2 * rng.uniform(-.020, .014)
        r = np.array([.046, .078, .090, .094 + o, .096 + o, wide - .006 + o, wide + o]) * k + wave * np.sin(np.arange(7) * 2.4 + i * .25)
        p = back * max(0, c) ** 2 * np.array([.3, .8, 1, 1.15, 1.25, 1.1, .8])
        tube(b, [(q * v, .016 + c * v * 1.04 + j, z) for v, z, j in zip(r, e, p)], [.010, .014, .016, .017, .016, .013, .004])


def halfup(b, side):
    """long hair with the top half caught in a claw clip behind the crown: the clip breaks the round of the skull, the nape narrows under it,
    and the loose ends part and turn out on the shoulder (hair of one width from crown to shoulder reads as a hood, Issue 818)"""
    scalp(b, lambda u, y, x: .006 + .016 * st(0, .6, u) * st(-.10, -.04, y) + .005 * st(.0, .06, y), side=.02, nape=.02, front=-.006, edge=.02, wob=.10, ears=0)
    for x, y, z, r in ((0, .098, .098, .030), (side * .018, .112, .078, .026), (-side * .016, .108, .066, .024)): blob(b, (x, y, z), (r, r * .9, r))   # the gathered hair
    for z, o, e in ((.118, .030, -.022), (.098, .036, -.050)): tube(b, [(side * .010, .098, z), (side * .012, .108 + o * .7, z + .012), (side * .014, .114 + o, z - .008), (side * .014, .110 + o, z + e)], [.014, .013, .009, .002])   # ends falling over the clip
    rng = np.random.default_rng(5); zs = np.array([.075, .030, -.015, -.065, -.125, -.180])
    for i, a in enumerate(np.radians(np.linspace(100, 200, 13))):
        q, c = np.sin(a) * side, -np.cos(a); o = rng.uniform(-.005, .005); L = rng.uniform(.82, 1.12); turn = rng.uniform(.002, .034)
        r = np.array([.066, .068, .062 + o, .066 + o, .092 + o, .104 + o + turn]); tube(b, [(q * v, .020 + c * v * 1.06, .075 + (z - .075) * L) for v, z in zip(r, zs)], [.012, .015, .016, .015, .012, .002])
    tube(b, [(side * .070, -.058, .070), (side * .088, -.056, .025), (side * .082, -.050, -.020), (side * .090, -.052, -.050)], [.006, .007, .005, .002])   # one lock left out in front of the ear


def hairdo(b, h, side):
    """side: +1 / -1, where a ponytail or braid falls"""
    S = lambda f, **k: scalp(b, f, **k)
    if h == 'fringe': return lucas_hair(b)
    if h == 'messy': return curlcap(b)
    if h == 'tightcurl': return curlcap(b, amt=.022, r0=.010, r1=.015, gap=.014, nape=.04)
    if h == 'curly': return curlcap(b, amt=.030, r0=.014, r1=.022, gap=.019, nape=.04)
    if h == 'afro': return curlcap(b, amt=.052, r0=.014, r1=.020, gap=.016, nape=.05)
    if h == 'slick': return S(lambda u, y, x: .006 + .017 * st(0, .5, u) + .006 * st(0, .06, y), front=-.012, nape=.026, wob=.03)
    if h == 'sidepart': return S(lambda u, y, x: .005 + .015 * st(.1, .6, u) * (1 + .5 * st(-.03, .0, x * side)), nape=.02, edge=.020, wob=.08)
    if h == 'quiff': return S(lambda u, y, x: .004 + .016 * st(.2, .7, u) + .026 * st(.25, .7, u) * st(.02, -.07, y), nape=.01, wob=.05)
    if h == 'crew': return S(lambda u, y, x: .004 + .009 * st(.45, .8, u), nape=.0)
    if h == 'buzz': return S(lambda u, y, x: 0 * u + .004, nape=.0)
    if h == 'bald': return
    if h == 'receding': return S(lambda u, y, x: .004 + .008 * st(.0, .05, y) * (1 - st(.6, 1, u)), nape=.02, front=-.05)
    if h == 'bob': S(lambda u, y, x: .010 + .012 * st(0, .5, u), side=.02, nape=.03, ears=0); return curtain(b, .048, off=.017, flare=.006, open_=60, start=.02, under=.010, asym=.012)
    if h in ('crop', 'pixie'): return S(lambda u, y, x: .008 + .024 * st(0, 1, u) * (1 + .3 * st(-.02, .02, x * side)) + .006 * st(.0, .06, y), nape=.012, front=.004, side=.05, edge=.022, wob=.08, ears=0)
    if h == 'long': return falls(b, side, reach=-.215, wide=.100)
    if h == 'halfup': return halfup(b, side)
    if h == 'wavy': return falls(b, side, reach=-.150, wide=.114, wave=.011)
    if h == 'wavy-side': return falls(b, side, reach=-.170, wide=.114, wave=.011, back=.034)   # standing, seen in profile
    if h == 'shaggy': S(lambda u, y, x: .012 + .016 * u, side=.03, nape=.04, wob=.22, seed=5, ears=0); return curtain(b, .035, off=.012, flare=.012, open_=64, start=.04, under=.008, wave=.006)
    if h == 'bouffant':   # set hair, parted on one side: lift at the roots, ends turned out at the jaw (one round mass reads as a helmet)
        S(lambda u, y, x: .008 + .022 * st(0, .55, u) * (1 + .45 * st(-.03, .03, x * side)) - .012 * np.exp(-((x * side + .022) / .010) ** 2) * st(.05, -.04, y) + .010 * st(.0, .06, y), side=.05, nape=.02, edge=.03, wob=.10, ears=0)
        rng = np.random.default_rng(7)
        for a in np.linspace(-1.75, 1.75, 13):
            x, y = np.sin(a), np.cos(a); w = 1 + .10 * (x * side > 0); o = rng.uniform(-.006, .010); z = -.022 + rng.uniform(-.012, .012)
            tube(b, [(x * .070 * w, .012 + y * .078, .098), (x * .086 * w, .012 + y * .092, .050), (x * .080 * w, .012 + y * .088, .008), (x * (.090 + o) * w, .012 + y * (.094 + o), z)], [.014, .019, .015, .003])
        return
    if h in ('ponytail', 'lowtail', 'braid', 'topbun'):
        S(lambda u, y, x: .004 + .010 * st(0, .9, u) * st(-.10, -.03, y) + .004 * st(.0, .06, y), nape=.0, front=-.004, side=.055, edge=.03, ears=0)
        if h == 'topbun': blob(b, (.004, .030, .172), (.036, .036, .030)); return
        # the tail ends above the shoulder and hangs clear of the neck, or the two close into one block; seated() turns the head away from it
        P = [(0, .100, .040), (0, .128, .034), (side * .004, .142, -.005), (side * .008, .146, -.050), (side * .012, .144, -.092)] if h == 'lowtail' else [(0, .100, .084), (0, .138, .082), (side * .004, .164, .045), (side * .008, .170, -.012), (side * .012, .160, -.076)]
        if h != 'braid': blob(b, P[0], (.016,) * 3); return tube(b, P, [.011, .017, .020, .017, .003] if h == 'lowtail' else [.011, .019, .024, .022, .003])
        tube(b, P[:2], [.012, .017])
        for t in np.linspace(0, 1, 7): i = min(int(t * 3), 2); f = t * 3 - i; q = np.array(P[1 + i]) * (1 - f) + np.array(P[2 + i]) * f; blob(b, q + [0, (-1) ** round(t * 6) * .003, 0], (.025 - .008 * t, .025 - .008 * t, .021 - .003 * t))
        return
    if h == 'topknot': S(lambda u, y, x: .005 + .010 * u, nape=.0); return blob(b, (0, .035, .168), (.026, .028, .024))
    if h == 'scrubcap': return S(lambda u, y, x: .012 + .018 * u, front=.002, side=.03, nape=.02, edge=.004, ears=0)
    if h == 'headscarf-knot': S(lambda u, y, x: .014 + .012 * u, front=.004, side=.05, nape=.03, edge=.004, ears=0); blob(b, (side * .080, .060, .055), (.026, .022, .020)); return tube(b, [(side * .080, .065, .05), (side * .100, .075, .01), (side * .092, .07, -.05)], [.012, .018, .008])
    if h == 'cap':
        S(lambda u, y, x: .010 + .020 * st(0, .35, u), front=-.004, side=-.02, nape=-.01, edge=.004); return blob(b, (0, -.105, .100), (.088, .085, .009), R=rotv([1, 0, 0], .16))
    raise SystemExit(f'還沒做的髮型：{h}')


BODY = {'man': {'narrow': ('ethan', 1.70), 'medium': ('man', 1.76), 'wide': ('bigman', 1.77)}, 'woman': {'narrow': ('woman', 1.62), 'medium': ('rachel', 1.66), 'wide': ('oldw', 1.65)}}
OWN = {'lucas': ('lucas', 1.775), 'marcus': ('bigman', 1.80), 'logan': ('man', 1.80), 'ethan': ('ethan', 1.72), 'catherine': ('morrow', 1.70), 'victoria': ('woman', 1.67), 'sophie': ('woman', 1.66), 'augustus': ('bigman', 1.74), 'ray': ('bigman', 1.80)}


def person(p, coat=0, dress=None):
    "dress: a real outfit from the wardrobe (standing figures). coat: how far the jacket hangs below the hip, None = shirt only"
    fem = p['hair'] in FEM and p['id'] not in MEN and not p.get('beard'); acc = p.get('acc', []); rng = np.random.default_rng(zlib.crc32((p['id'] + p['hair']).encode())); side = 1 if rng.random() < .5 else -1
    b = body(*OWN.get(p['id'], BODY['woman' if fem else 'man'][p.get('build', 'medium')]))
    if p.get('neck'): n = normals(smooth(b.v, 6)); b.v = b.v + n * (.012 * smooth((b.wsum('neck') > .5).astype(float), 6))[:, None]
    b.v0 = b.v.copy(); b.who = p; fox(b) if p['id'] == 'lucas' else hairdo(b, {'catherine': 'lowtail', 'sophie': 'halfup'}.get(p['id'], p['hair']), side)
    if p.get('beard'):
        for c, r in {'full': [((0, -.075, -.045), (.052, .040, .038)), ((0, -.052, -.030), (.066, .045, .045))], 'pointed': [((0, -.085, -.058), (.028, .024, .036))], 'goatee': [((0, -.088, -.050), (.024, .020, .024))]}[p['beard']]: blob(b, c, r)
    formal = p['id'] in OWN or p['id'] in ('arthur', 'okafor') or 'pads' in acc or p['hair'] in ('sidepart', 'quiff')
    collar = ('collar' in acc or 'turtleneck' in acc or 'highcollar' in acc or 'popped' in acc or not fem) and not ('scarf' in acc)
    if dress: return wear(b, *dress), rng, side
    suit(b, torso=.045 if p.get('robe') else .014 if fem else .020, sleeve=.040 if p.get('robe') else .010 if fem else .015, pad=(.020 if 'pads' in acc else .012 if formal else .0) * (.5 if fem else 1), collar=collar)
    if coat is not None: jacket(b, length=coat, waist=0 if p.get('robe') else .7 if fem else .3, ease=.05 if p.get('robe') else .012)
    if 'scarf' in acc:
        for a in np.linspace(0, 2 * np.pi, 48, endpoint=False): blob(b, (.060 * np.cos(a), .016 + .056 * np.sin(a), -.112 + .012 * np.sin(a)), (.021, .021, .026), n=9)
    if 'hood' in acc: tube(b, [(-.10, .02, -.115), (-.07, .10, -.095), (0, .125, -.085), (.07, .10, -.095), (.10, .02, -.115)], [.026, .040, .044, .040, .026])
    if 'headphones' in acc:
        for s in (1, -1): blob(b, (s * .088, .012, .045), (.018, .036, .040))
        tube(b, [(-.092, .01, .05), (-.080, .01, .13), (0, .01, .178), (.080, .01, .13), (.092, .01, .05)], [.009] * 5)
    return b, rng, side


def seated(p, head=None):
    b, rng, side = person(p); lawyer = p['id'] in ('lucas', 'catherine')
    yaw = side * rng.uniform(8, 24); look = -yaw * rng.uniform(.2, .9)
    sit(b, 0, 0, yaw, lean=rng.uniform(1, 6) + (6 if p.get('hunch') else 0), neck=rng.uniform(-2, 4)); droop(b, rng.uniform(-1, 3) - (4 if p.get('hunch') else 0))
    if 'arms' in p.get('acc', []):   # Morrow: arms folded
        arm(b, '.L', [.005, -.215, .935], [.45, .3, -.85], [-1, .15, .12], [-.1, -1, .2], (18, 30, 20), .8); arm(b, '.R', [.0, -.245, .915], [-.45, .3, -.85], [1, .15, .06], [.1, -1, .2], (18, 30, 20), .8)
    else: lap(b)
    if p['hair'] in ('long', 'wavy', 'ponytail', 'braid'): head = -side * 58
    if head is not None: look = head - yaw
    b.rot('neck02', Rz(look * .4)); b.rot('head', Rz(look * .6)); b.rot('head', rotv([0, 1, 0], np.radians(rng.uniform(-3, 3))))
    return place(b)


def outline(b, folded=False):
    v, f = b.posed(); ch = np.flatnonzero((b.W[:, IX['head']] > .5) & (b.v0[:, 1] < b.rh('head')[1] - .05)); chin = ch[np.argmin(b.v0[ch, 2])]
    hd = b.wsum('head') > .8; cx = (v[:len(WI)][hd, 0].min() + v[:len(WI)][hd, 0].max()) / 2; zc = v[chin, 2]; leg = np.zeros(len(v), bool); leg[:len(WI)] = b.wsum('upperleg', 'lowerleg', 'foot', 'toe', *(() if folded else ('wrist', 'finger', 'metacarpal'))) > .5; f = f[~leg[f].any(1)]; f = f[v[f].max(1)[:, 2] > .40]; v, f = tess(v, f, 1); k = U * 2; W, H = 700, 1000   # 2 px per card unit
    q = np.c_[(v[:, 0] - cx) * k + (CX + 150) * 2, (zc - v[:, 2]) * k + CHIN * 2]; m = mask(q, f, (W * 2, H * 2), 1)
    # 手放在腿上、腿不畫：肩膀以下手臂和身體之間補滿，手肘以下是前臂和大腿，只稍微收窄，一路延伸到前板後面
    L = R = None
    for y in range(int((CHIN + 110) * 2), H * 2):
        xs = np.flatnonzero(m[y])
        l, r = (xs[0], xs[-1]) if len(xs) else (L, R)
        if L is not None: t = .07 if y > (CHIN + 270) * 2 else .6; l, r = min(l, L + t), max(r, R - t)
        L, R = l, r; m[y, int(l):int(r) + 1] = 255
    m[int(930 * 2):] = 0
    fur = bool(getattr(b, 'fur', 0)); m = cv2.GaussianBlur(m, (0, 0), 1.5 if fur else 3.0); m = ((m > 127) * 255).astype(np.uint8); cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); out = []
    for c in cs:
        if cv2.contourArea(c) < 400: continue
        P = cv2.approxPolyDP(c, 1.7, True)[:, 0] / 2. - [150, 0]; n = len(P); r = []
        for i in range(n):
            a, b_ = P[i] - P[i - 1], P[(i + 1) % n] - P[i]; t = abs(np.degrees(np.arctan2(a[0] * b_[1] - a[1] * b_[0], a @ b_))); r.append([round(float(P[i][0]), 1), round(float(P[i][1]), 1)] + ([1] if t > (18 if fur else 42) else []))
        out.append(r)
    return out


def main(prev=None):
    import jury   # it uses person() from here
    cast = json.load(open(os.path.join(JURY, 'cast.json'))); jur = json.load(open(os.path.join(JURY, 'jurors.json'))); polys, who = [], {}; seats, sit = [], {}

    def ref(qs, to=polys): n = len(to); to.extend(qs); return list(range(n, len(to)))
    for p in cast['main'] + cast['secondary'] + jur['ep1'] + jur['ep2']:
        k = p['id'] if p['id'] not in who else f"{p['id']}/{p['hair']}"   # the same id with another look in episode 2
        who[k] = {'front': ref(outline(seated(p), 'arms' in p.get('acc', [])))}
        if p['id'] == 'rachel': who[k]['turn'] = ref(outline(seated(p, head=62)))   # the Fifth: she looks away
    # 陪審席鏡頭：真的坐在椅子上的側面，兩個角度，和皮膚、頭髮、領口（jury.py、dress.py），另存 seated.json
    J = [(p, n) for ep in ('ep1', 'ep2') for p in jur[ep] for n in jury.REP]; C = cast['main'] + cast['secondary']
    with multiprocessing.Pool() as pool: V = pool.starmap(jury.view, J, 4); F = pool.map(jury.front, C, 2)
    for (p, _), q in zip(J, V):
        k = p['id'] if p['id'] not in who or f"{p['id']}/{p['hair']}" not in who else f"{p['id']}/{p['hair']}"
        sit.setdefault(k, {}).update({n: ref(o, seats) for n, o in q.items() if o})
    for p, q in zip(C, F): sit[p['id']] = {n: ref(o, seats) for n, o in q.items() if o}   # what the people on the stand wear (their outline is in drawn.json)
    for name, P, W in (('drawn', polys, who), ('seated', seats, sit)):
        json.dump({'_note': 'tools/standee/human/bust.py 產生，不要手改', 'polys': P, 'who': W}, open(os.path.join(JURY, name + '.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    if prev:
        T = []
        for k, w in who.items():
            for t, r in w.items():
                im = np.full((500, 330, 3), 205, np.uint8)
                for i in r: cv2.fillPoly(im, [np.round((np.array([q[:2] for q in polys[i]]) + [80, 0]) * .568).astype(np.int32)], (12, 9, 7), cv2.LINE_AA)
                cv2.putText(im, k, (6, 16), 0, .45, (40, 40, 200), 1, cv2.LINE_AA); T.append(im)
        while len(T) % 11: T.append(T[-1] * 0 + 205)
        cv2.imwrite(prev, np.vstack([np.hstack(T[i:i + 11]) for i in range(0, len(T), 11)]))
    print(len(who), '人', sum(map(len, polys)), '點', os.path.getsize(os.path.join(JURY, 'drawn.json')), 'bytes')


if __name__ == '__main__': main(*sys.argv[1:2])
