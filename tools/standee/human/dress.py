"""場景裡的人：皮膚、襯衫領、外套領各是哪一塊（設計師 #4 12-25：臉、脖子、肩膀同一片藍，看起來像沒穿衣服）。
衣服種類和小卡（cards.json 的 wear）一樣。分界寫在站直的身體座標上，跟著姿勢走，從哪個角度看都對。
hair.py（場景立牌）和 bust.py（法庭裡的人）都用這裡。"""
import cards
from cards import *
from scenes import CAM, SC

CLOTH_, SKIN, HAIR, WHITE, DEEP = 1, 2, 3, 4, 5
# 場景立牌的人穿什麼：和 cards.json 同一個人一樣；伊森在看守所是囚服，警察是制服的尖襯衫領，都沒有 V 領
WEAR = {'lucas': 'tie', 'hale': 'tie', 'logan': 'tie', 'devin': 'tie', 'bailiff': 'tie', 'ethan': 'tie', 'morrow': 'blouse', 'whitlock': 'turtleneck', 'rosa': 'blouse', 'jade': 'blouse', 'sister': 'blouse', 'rachel': 'blouse', 'judge': 'robe'}
NECK = .15    # only this close to the neck is cut fine


def wear(sid, who, b):
    if hasattr(b, 'who'): return json.load(open(os.path.join(JURY, 'cards.json')))['who'][b.who['id']]['wear']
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


def paint(b, p, wear, q, f, size, fine=3):
    "label map (0 = nothing) of posed, projected points q (x, y in px, depth)"
    lab = cards.labels(b, p, len(q)); worn = DEEP if {'scarf', 'headphones'} & set(p.get('acc', [])) else CLOTH_; hand = b.wsum('finger', 'metacarpal') > .5; lab[:len(b.v)][hand] = 1; R = rest(b, len(q)); n = b.rh('neck01'); base = np.sort(lab[f], 1)[:, 1]
    T = np.concatenate([q, R], 1)[f]; c = R[f].mean(1) - n; near = (np.abs(c[:, 0]) < .19) & (np.abs(c[:, 1]) < .24) & (c[:, 2] > -.26) & (c[:, 2] < .12) & np.isin(base, (0, 1, 2)); A, B, K, L = T[~near], T[near], base[~near], base[near]
    for _ in range(fine): B = split(B); L = np.tile(L, 4)
    T = np.concatenate([A, B]); k = np.concatenate([np.where(np.isin(K, (3, 5)), HAIR, np.where(K == 4, worn, np.where(K == 0, CLOTH_, SKIN))), kinds(B[:, :, 3:].mean(1), wear, n, L, worn)]); P = np.round(T[:, :, :2] * 16).astype(np.int32); im = np.zeros(size, np.uint8)
    for i in np.argsort(-T[:, :, 2].mean(1)): cv2.fillConvexPoly(im, P[i], int(k[i]), 8, 4)
    return im


def clean(im):
    "the four masks, 0–255, loose scraps left out"
    out = {}
    for name, k in (('skin', SKIN), ('hair', HAIR), ('white', WHITE), ('deep', DEEP)):
        m = (im == k).astype(np.uint8); n, c, s, _ = cv2.connectedComponentsWithStats(m)
        if n > 1: a = s[1:, 4]; m = np.isin(c, 1 + np.flatnonzero(a > max(30, .06 * a.max()))).astype(np.uint8)
        out[name] = m * 255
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
