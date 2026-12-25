"""人像小卡：同一個 3D 半身（bust.py seated），分出頭、髮、配件的輪廓和臉的中線、領口位置，換成 400×500 卡面座標
→ src/ui/jury/cards.json。上色和衣服在 src/ui/jury/card.ts（和盧卡斯頭像同一種畫法：明暗兩個面、不畫五官）。
髮型、體型改了 cast.json／jurors.json，跑完 bust.py 再跑這支：
  python3 tools/standee/human/cards.py"""
import bust
from bust import *

K, PAD = 4, 60   # pixels per card unit, margin left of the card
GREY = {'augustus', 'ellen', 'marcus', 'c-farmer', 'c-postal', 'c-cop', 'c-widow', 'c-banker'}   # grey-haired
BEARD = {'full': 2, 'pointed': 1, 'goatee': 1}   # person() adds these blobs right after the hair
CLOTH = ('spine', 'clavicle', 'shoulder', 'upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal', 'pelvis', 'root', 'upperleg', 'lowerleg', 'foot', 'toe', 'breast')

_hairdo = bust.hairdo
def hairdo(b, h, side):
    "remember which skin the hair covers and which extra pieces are hair"
    v, n = b.v.copy(), len(b.extra); _hairdo(b, h, side); b.hairy = np.linalg.norm(b.v - v, axis=1) > .0035; b.locks = (n, len(b.extra))
bust.hairdo = hairdo


def contours(m, blur, eps=.7):
    m = cv2.GaussianBlur(m.astype(np.uint8) * 255, (0, 0), blur * K); cs, _ = cv2.findContours((m > 127).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    return [np.round(cv2.approxPolyDP(c, eps * K, True)[:, 0] / K - [PAD, 0]).astype(int).ravel().tolist() for c in cs if cv2.contourArea(c) >= 60 * K * K]


def card(p):
    b = seated(p); v, f = b.posed(); nb = len(b.v); r = b.v0; acc = p.get('acc', [])
    ch = np.flatnonzero((b.W[:, IX['head']] > .5) & (r[:, 1] < b.rh('head')[1] - .05)); chin = ch[np.argmin(r[ch, 2])]
    hd = b.wsum('head') > .8; cx = (v[:nb][hd, 0].min() + v[:nb][hd, 0].max()) / 2; zc = v[chin, 2]   # same frame as bust.outline
    proj = lambda q: np.c_[(q[:, 0] - cx) * U + CX, (zc - q[:, 2]) * U + CHIN]
    lab = np.zeros(len(v), int); skin = b.wsum(*CLOTH) < .5; lab[:nb][skin] = 1; lab[:nb][smooth((b.hairy & skin).astype(float), 1) > .5] = 2; o = nb   # 0 cloth, 1 skin, 2 hair, 3 what is worn on the head and neck
    hair0, hair1 = b.locks[0], b.locks[1] + BEARD.get(p.get('beard'), 0)
    for i, (ev, _, w) in enumerate(b.extra): lab[o:o + len(ev)] = 2 if hair0 <= i < hair1 else 3 if isinstance(w, str) and w.startswith('head') else 0; o += len(ev)
    low = np.zeros(len(v), bool); low[:nb] = b.wsum('upperleg', 'lowerleg', 'foot', 'toe', 'wrist', 'finger', 'metacarpal', 'lowerarm') > .3; f = f[~low[f].any(1)]
    im = np.zeros((520 * K, 520 * K), np.uint8); q = np.round((proj(v) + [PAD, 0]) * K * 16).astype(np.int32)[f]; kind = np.sort(lab[f], 1)[:, 1]
    for i in np.argsort(-v[:, 1][f].mean(1)): cv2.fillConvexPoly(im, q[i], int(1 + kind[i]), 8, 4)
    row = np.flatnonzero((im[180 * K:196 * K] == 2).mean(0) > .5) / K - PAD   # the bare face at eye height
    # the middle of the face, brow to chin: the edge between the lit and the shaded plane
    mid = []; face = np.flatnonzero(skin & (np.abs(r[:, 0]) < .004) & (r[:, 1] < b.rh('head')[1]))
    for z in np.arange(r[:, 2].max() - .01, b.rh('neck01')[2] - .02, -.024):
        s = face[np.abs(r[face, 2] - z) < .008]
        if len(s): mid += np.round(proj(v[:nb][[s[np.argmin(r[s, 1])]]])[0]).astype(int).tolist()
    n = b.rh('neck01')
    def at(x, dz): d = ((r - [x, 0, n[2] + dz])[:, [0, 2]] ** 2).sum(1) + 100 * (r[:, 1] > n[1]); return np.round(proj(v[:nb][[np.argmin(d)]])[0]).astype(int).tolist()
    fem = p['hair'] in FEM and p['id'] not in MEN and not p.get('beard'); formal = not p['id'].startswith('c-') or 'collar' in acc or 'pads' in acc or p['hair'] in ('sidepart', 'quiff')
    wear = 'robe' if p.get('robe') else 'turtleneck' if 'turtleneck' in acc else 'tee' if not formal else 'blouse' if fem else 'tie'
    h = zlib.crc32((p['id'] + p['hair']).encode())
    return {'head': contours((im == 2) | (im == 3), 2.5), 'hair': contours(im == 3, 3.2), 'acc': contours(im == 4, 1.), 'mid': mid, 'eye': [int(row.min()), int(row.max())],
            'cut': [*at(-.058, .012), *at(.058, .012), *at(0, -.035), *at(0, -.21), *at(-.085, -.10), *at(.085, -.10)],   # collar left, right, pit of the neck, jacket button, lapels
            'wear': wear, 'hue': 2 if p['id'] in GREY else h % 2, 'top': h // 7 % 4}


def main():
    cast, jur = (json.load(open(os.path.join(JURY, n + '.json'))) for n in ('cast', 'jurors')); who = {}
    for p in cast['main'] + cast['secondary'] + jur['ep1'] + jur['ep2']: who[p['id'] if p['id'] not in who else f"{p['id']}/{p['hair']}"] = card(p)
    json.dump({'_note': 'tools/standee/human/cards.py 產生，不要手改', 'who': who}, open(os.path.join(JURY, 'cards.json'), 'w'), ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__': main()
