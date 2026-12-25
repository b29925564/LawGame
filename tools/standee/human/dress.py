"""場景裡的人：皮膚、襯衫領、外套領各是哪一塊（設計師 #4 12-25：臉、脖子、肩膀同一片藍，看起來像沒穿衣服）。
衣服種類和小卡（cards.json 的 wear）一樣。分界寫在站直的身體座標上，跟著姿勢走，從哪個角度看都對。
hair.py（場景立牌）和 bust.py（法庭裡的人）都用這裡。"""
import cards
from cards import *
from scenes import CAM, SC

CLOTH_, SKIN, HAIR, WHITE, DEEP, DARK, PAW, BLUE, PHONE = 1, 2, 3, 4, 5, 6, 7, 8, 13
# 場景立牌的人穿什麼：和 cards.json 同一個人一樣；伊森在看守所是囚服，警察是制服的尖襯衫領，都沒有 V 領
WEAR = {'lucas': 'tie', 'hale': 'tie', 'logan': 'tie', 'devin': 'tie', 'bailiff': 'tie', 'ethan': 'tie', 'morrow': 'blouse', 'whitlock': 'turtleneck', 'rosa': 'blouse', 'jade': 'blouse', 'sister': 'blouse', 'rachel': 'blouse', 'judge': 'robe'}
FACING = 1
NECK = .15    # only this close to the neck is cut fine


def wear(sid, who, b):
    if hasattr(b, 'who'): return json.load(open(os.path.join(JURY, 'cards.json')))['who'].get(b.who['id'], {'wear': WEAR.get(b.who['id'])})['wear']
    return 'suit' if who.startswith('ethan') and sid.startswith('jail') else 'shirt' if who.startswith('cop') else WEAR[who.split('-')[0]]


def split(T):
    "every triangle into four; T: (n, 3, k) corner values"
    a, b, c = T[:, 0], T[:, 1], T[:, 2]; ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2
    return np.concatenate([np.stack(t, 1) for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])


def rest(b, n):
    "where every vertex is on the body standing straight"
    R = np.zeros((n, 3)); nb = len(b.v); R[:nb] = b.v0 if hasattr(b, 'v0') else b.v; o = nb
    for ev, _, w in b.extra: H = b.r[IX[w]] if isinstance(w, str) else np.eye(4); R[o:o + len(ev)] = ev @ H[:3, :3].T + H[:3, 3]; o += len(ev)
    return R


def kinds(p, wear, n, base, worn=CLOTH_):
    "p: rest points relative to the pit of the neck bone n, base: label of cards.labels"
    x, y, z = (p - n).T; k = np.where(np.isin(base, (3, 5)), HAIR, np.where(base == 4, worn, np.where(base == 0, CLOTH_, SKIN))); cut = np.isin(base, (0, 1, 2)) & (np.hypot(x, y) < NECK)
    top = .012 + .42 * y + (.040 if wear == 'turtleneck' else -.006 if wear in ('tee', 'suit') else 0); front = y < .01
    k[cut & (base > 0) & (z < top)] = CLOTH_
    if wear == 'shirt':   # an open uniform shirt: a pointed collar, no tie
        ax = np.abs(x); k[cut & (z < top + .004) & (z > top - .014)] = DEEP; k[front & np.isin(base, (0, 1, 2)) & (ax < .052) & (z < top) & (z > top - .014 - 1.1 * np.minimum(ax, (.052 - ax) * 3.3))] = DEEP; return k
    if wear in ('tee', 'suit', 'turtleneck'): k[cut & (z < top) & (z > top - .007)] = DEEP; return k
    r = np.hypot(x, y * .9); k[cut & (r < .080) & (z > top - .013) & ((z < top + .004) | (base == 0))] = WHITE   # the shirt collar, and whatever stands up inside the jacket's
    k[cut & (y > 0) & (z < top - .026) & (z > top - .031)] = DEEP   # the edge of the jacket collar behind
    zb = -.21 if wear != 'robe' else -.12; u = np.clip((z - zb) / (top - zb), 0, 1); v = front & (np.isin(base, (0, 1, 2))) & (np.abs(x) < .16) & (z > zb) & (z < top - .012)
    k[v & (np.abs(x) < .050 * u + .034 * np.sin(np.pi * np.clip(u * 1.15, 0, 1)))] = DEEP
    k[v & (np.abs(x) < .050 * u)] = WHITE
    if wear == 'tie': k[v & (np.abs(x) < .011 + .006 * (1 - u)) & (np.abs(x) < .050 * u)] = DEEP
    return k


def fur(b, f):
    "the fox head (people.fox) brings its own kinds: per face, 0 = not the fox. f may be any part of the faces of posed()"
    k = np.zeros(len(f), np.int64); o = len(b.v); kinds_ = dict(getattr(b, 'fur', []))
    for i, (v, g, _) in enumerate(b.extra):
        n = len(v)
        if i in kinds_:
            mine = np.flatnonzero((f >= o).all(1) & (f < o + n).all(1)); key = lambda t: t @ [n * n, n, 1]; at = np.argsort(key(g)); k[mine] = np.asarray(kinds_[i])[at][np.searchsorted(key(g)[at], key(f[mine] - o))]
        o += n
    return k


def fox(k, shown):
    """people.fox: what every face is → its ink. The half of the face turned to us is light, the other one dark, as on the portrait; from behind he is all fur. shown: how much of each face we see"""
    far, on, k = k & 64, (k & 48) // 16, k & 15; eye = [shown[(on == 1) & (far == s)].sum() for s in (0, 64)]; out = k.copy()
    if max(eye) <= 0:
        for a, c in ((9, WHITE), (10, SKIN), (11, SKIN), (12, SKIN)): out[k == a] = c
        return out, on
    dark = far == (0 if eye[1] > eye[0] else 64)
    for a, c, d in ((9, WHITE, DEEP), (10, BLUE, DEEP), (11, WHITE, DEEP), (12, SKIN, DEEP)): out[k == a] = np.where(dark, d, c)[k == a]
    return out, on


def paint(b, p, wear, q, f, size, fine=3):
    "label map (0 = nothing) of posed, projected points q (x, y in px, depth)"
    lab = cards.labels(b, p, len(q)); worn = DEEP if {'scarf', 'headphones'} & set(p.get('acc', [])) else CLOTH_; hand = b.wsum('finger', 'metacarpal') > .5; lab[:len(b.v)][hand] = 1; lab[:len(b.v)][(lab[:len(b.v)] == 0) & (b.wsum('head') > .02) & bool(getattr(b, 'fur', 0))] = 1; R = rest(b, len(q)); n = b.rh('neck01'); base = np.sort(lab[f], 1)[:, 1]
    T = np.concatenate([q, R], 1)[f]; c = R[f].mean(1) - n; near = (np.abs(c[:, 0]) < .19) & (np.abs(c[:, 1]) < .24) & (c[:, 2] > -.26) & (c[:, 2] < .12) & np.isin(base, (0, 1, 2)); fx = fur(b, f); on = fx & 48 > 0
    if on.any():   # eyes and the inside of the ears lie on the head: drawn over it, and only from the side they face
        o, u, w = (q[f][:, i, :2] for i in range(3)); shown = ((u - o)[:, 0] * (w - o)[:, 1] - (u - o)[:, 1] * (w - o)[:, 0]) * FACING; fx, lay = fox(fx, shown); away = (lay > 0) & ((shown < 0) | (np.ptp(q[:len(b.v)][b.wsum('head') > .5][:, 1]) < 130))   # too small for eyes: solid ears
        f = f[~away]; T = np.concatenate([q, R], 1)[f]; T[:, :, 2] -= np.where(lay > 0, .03 * lay, 0)[~away][:, None]; base, near, c, fx = base[~away], near[~away], c[~away], fx[~away]
    near &= fx == 0; A, B, K, L = T[~near], T[near], base[~near], base[near]
    for _ in range(fine): B = split(B); L = np.tile(L, 4)
    T = np.concatenate([A, B]); k = np.concatenate([np.where(fx[~near] > 0, fx[~near], np.where(np.isin(K, (3, 5)), HAIR, np.where(K == 4, worn, np.where(K == 0, CLOTH_, SKIN)))), kinds(B[:, :, 3:].mean(1), wear, n, L, worn)]); P = np.round(T[:, :, :2] * 16).astype(np.int32); im = np.zeros(size, np.uint8)
    if on.any():   # the fox: an ink line around his hands, which would run into the cheek or the muzzle
        paw = np.zeros(len(q), bool); paw[:len(b.v)] = hand; paw = paw[f[~near]].all(1); k[:len(paw)][paw] = PAW
        W = np.stack([b.wsum(f'finger{i}') for i in range(1, 6)], 1); W = np.r_[np.where(W.max(1) > .5, W.argmax(1) + 1, 0), np.zeros(len(q) - len(b.v), int)]; own = np.zeros(len(k), np.uint8); own[:len(paw)] = np.where(paw, W[f[~near]].max(1), 0)
        if (k == PHONE).any():   # the arm that holds the phone: a paper cuff
            low = np.r_[b.wsum('lowerarm01.R', 'lowerarm02.R', 'wrist.R') > .5, np.zeros(len(q) - len(b.v), bool)][f[~near]].any(1) & ~paw; t = np.r_[b.along('lowerarm01.R', 'wrist.R'), np.zeros(len(q) - len(b.v))]; k[:len(paw)][low & (t[f[~near]].mean(1) > .93)] = WHITE
        fing = np.zeros_like(im); deep = np.zeros(size, np.float32)
    for i in np.argsort(-T[:, :, 2].mean(1)):
        cv2.fillConvexPoly(im, P[i], int(k[i]), 8, 4)
        if on.any(): cv2.fillConvexPoly(fing, P[i], int(own[i]), 8, 4); cv2.fillConvexPoly(deep, P[i], float(T[i, :, 2].mean()), 8, 4)
    if on.any():
        m = (im == PAW).astype(np.uint8); r = max(1, round(.007 * np.ptp(q[:len(b.v)][b.wsum('head') > .5][:, 1]) / .23)); ring = cv2.dilate(m, np.ones((2 * r + 1,) * 2, np.uint8)) > m; im[ring & (im > 0)] = DARK; im[m > 0] = SKIN
        if (im == PHONE).any():   # the phone: cut out with a paper edge, the hand that holds it light
            t = (im == PHONE).astype(np.uint8); _, c, st, _ = cv2.connectedComponentsWithStats(t); st[0, 4] = 0; edge = (cv2.dilate((st[c, 4] > .15 * st[:, 4].max()).astype(np.uint8), np.ones((2 * r + 1,) * 2, np.uint8)) > 0) & (t == 0) & (m == 0) & ~ring; im[edge] = WHITE; im[t > 0] = DARK; im[(m > 0)] = BLUE
            g = np.where(fing > 0, fing, 9).astype(np.uint8); gap = (fing > 0) & (g != cv2.erode(np.where(fing > 0, fing, 9).astype(np.uint8), np.ones((r + 1,) * 2, np.uint8))); im[gap & (m > 0)] = DARK   # one line between each finger and the next
            deep = cv2.medianBlur(deep, 5); box = np.ones((2 * r + 1,) * 2, np.uint8); far = cv2.dilate(np.where(im == CLOTH_, deep, 0), box); cut = ((im == CLOTH_) & (far > deep + .05)).astype(np.uint8); _, c, st, _ = cv2.connectedComponentsWithStats(cut); im[(c > 0) & (st[c, 2:4].max(-1) > 20 * r) & (st[c, 4] > .5 * r * st[c, 2:4].max(-1))] = DEEP   # and a line where one sleeve crosses the jacket, or the arm could not be told from the back
    return im


def clean(im):
    "the four masks, 0–255, loose scraps left out"
    out = {}
    for name, k in (('skin', SKIN), ('hair', HAIR), ('white', WHITE), ('deep', DEEP), ('blue', BLUE), ('ink', DARK)):
        m = (im == k).astype(np.uint8); n, c, s, _ = cv2.connectedComponentsWithStats(m)
        if n > 1: a = s[1:, 4]; m = np.isin(c, 1 + np.flatnonzero(a > max(30, .06 * a.max() if name not in ('ink', 'blue') and not (name == 'white' and (im == DARK).any()) else 0))).astype(np.uint8)
        out[name] = m * 255
    out['blue'] = cv2.dilate(out['blue'], np.ones((5, 5)))   # paper and ink go over it: no slit between them
    # 外套領墊在襯衫底下一起剪：兩塊的邊各自拉直以後，中間才不會露出衣服的墨色
    w = out['white'] > 0; n, c = cv2.connectedComponents(((out['deep'] > 0) | w).astype(np.uint8)); both = np.unique(c[(cv2.dilate(out['deep'], np.ones((5, 5))) > 0) & w])
    out['deep'] = np.maximum(out['deep'], (np.isin(c, both[both > 0]) & w) * np.uint8(255))
    return out


if __name__ == '__main__':   # python3 dress.py OUT.png：幾個人的分色預覽
    pal = np.array([[196, 156, 111], [70, 50, 35], [150, 110, 75], [15, 10, 10], [207, 226, 236], [0, 120, 255]], np.uint8); J = [('lobby-0800', w) for w in SC['lobby-0800']] + [('corr-1900', 'rosa'), ('meeting-b-1000', 'morrow'), ('lucas-office-0940', 'lucas'), ('lucas-office-envelope-jade', 'jade'), ('jail-visit-1630', 'ethan'), ('court3-corridor-def-omar', 'omar'), ('court-gallery', 'cop1')] if 'SC' in globals() else []
    T = []
    for s, w in J:
        g = SC[s][w](); v, f = g.b.posed(); q = CAM[s](v); m = q[:, :2]; hd = m[:len(g.b.v)][g.b.wsum('head') > .5]; lo, hi = hd.min(0), hd.max(0); k = 200 / (hi[1] - lo[1]); q[:, :2] = (m - [(lo[0] + hi[0]) / 2, lo[1]]) * k + [230, 20]
        T.append(pal[paint(g.b, getattr(g.b, 'who', {}), wear(s, w, g.b), q, f, (460, 460))])
    cv2.imwrite(sys.argv[1], np.vstack([np.hstack(T[:5]), np.hstack(T[-5:])]))
