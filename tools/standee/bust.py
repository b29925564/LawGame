# 法庭鏡頭（證人席、法官席、辯方席、檢方席、陪審席）的半身立牌輪廓（視覺設計師 #4，v102）。
# 和場景立牌同一套手畫零件（figs2.py），照 cast.json／jurors.json 的髮型、體型、配件組成每個人，
# 換算成 400×500 的卡面座標（兩眼 y≈190，下巴 y=290），給 src/ui/jury/silhouette.ts 的 standee 畫法用。
#   python3 tools/standee/bust.py  → src/ui/jury/drawn.json
import json, math, os
from figs2 import (EAR_L, FACE_W, FACE_M, JAW_L, JAW_L_F, h_bailiff, h_ethan, h_hale, h_logan, h_lucas, h_morrow, h_rachel,
                   h_whitlock, h_judge, TAIL_FRONT, head_of, mir, ring, sc, mv, sym, warp, seated_torso, m_part)

HERE = os.path.dirname(os.path.abspath(__file__))
JURY = os.path.join(HERE, '..', '..', 'src', 'ui', 'jury')
U, CX, CHIN = 8.1, 207, 290   # 每公分幾個卡面單位、頭的中線、下巴
FEM = {'bob', 'crop', 'pixie', 'tightcurl', 'ponytail', 'long', 'bouffant', 'wavy', 'topbun', 'braid', 'afro', 'curly', 'headscarf-knot'}
F_EAR = [(-7.9, 9.4), (-8.4, 11.4), (-8.4, 13.4), (-7.6, 14.2, 1)]
FL, ML = JAW_L_F + F_EAR, JAW_L + EAR_L


def capped(low, top): return [head_of(low, top, low)]


def long_hair(wave=0.0, length=-13.0):
    """披在肩上的長髮：兩側長短不一；wave 大就是大波浪。"""
    def side(L, s):
        n, out = 7, []
        for i in range(n):
            t = i / (n - 1)
            out.append((-(9.6 + 1.6 * t + wave * math.sin(i * 2.1 + s)), 15 + (L - 15) * t))
        return out + [(-9.0, L - 2.2), (-6.4, L - 2.6, 1), (-4.4, L + 5)]
    l, r = side(length, 0.4)[::-1], side(length + 2.4, 1.9)[::-1]
    return [head_of(l, [(-9.0, 19.0), (-6.8, 23.2), (-2.8, 25.6), (0.6, 25.0, 1), (4.0, 25.6), (7.6, 22.8), (9.2, 18.8)], r)]


def PUFF(rx, low):
    return [(-rx * 0.86, low + 3), (-rx, low + 7), (-rx * 0.9, 19), (rx * 0.9, 19), (rx, low + 7), (rx * 0.86, low + 3), (rx * 0.6, low), (-rx * 0.6, low)]


def hair(p):
    h, f = p['hair'], p['hair'] in FEM
    low = FL if f else ML
    if h == 'fringe': return [h_lucas()]
    if h == 'messy': return [h_ethan()]
    if h == 'slick': return [h_hale()]
    if h == 'sidepart': return [h_logan()]
    if h == 'bob': return [h_rachel()]
    if h in ('crop', 'pixie'): return [h_whitlock()]
    if h == 'crew': return [h_bailiff()]
    if h == 'ponytail': return [TAIL_FRONT, h_morrow()]
    if h == 'long': return long_hair()
    if h == 'wavy': return long_hair(1.0, -9.0)
    if h == 'braid': return [[(3.6, 6), (8.2, 4.4), (9.6, 0.4), (8.8, -2.6, 1), (10.4, -5.0), (9.4, -8.2, 1), (10.6, -10.8), (9.2, -14.0, 1), (9.8, -16.6), (8.0, -20.4), (6.2, -20.0), (5.6, -14), (4.4, -6)], h_morrow()]
    if h == 'topbun': return [ring(0.6, 27.0, 4.4, 3.6, 0, 360, 5, 0.5, 1.0), h_morrow()]
    if h == 'tightcurl': return [PUFF(8.6, 6.5), head_of(low, ring(0, 15.4, 8.9, 9.9, 205, -25, 13, 1.15, 2.7), low)]
    if h == 'curly': return [PUFF(9.6, 6.0), head_of(low, ring(0, 14.6, 10.0, 11.0, 215, -35, 9, 1.8, 1.1), low)]
    if h == 'afro': return [PUFF(11.8, 5.4), head_of(low, ring(0, 16.0, 12.2, 12.6, 218, -38, 22, 0.55, 0.6), low)]
    if h == 'bouffant': return capped(low, [(-8.6, 14.0), (-9.4, 16.6), (-9.8, 20.0), (-8.6, 23.8), (-5.0, 26.6), (-1.0, 27.4), (2.6, 26.8, 1), (6.0, 26.4), (9.0, 23.4), (9.9, 19.4), (9.4, 16.2), (8.6, 13.8)])
    if h == 'quiff': return capped(low, [(-7.9, 17.5), (-7.9, 20.5), (-7.2, 23.6), (-4.4, 26.6), (0.4, 27.8), (4.6, 26.6), (7.0, 24.0), (8.0, 20.6), (7.9, 17.5)])
    if h == 'buzz': return capped(low, [(-7.8, 17.5), (-7.8, 20.2), (-6.2, 23.2), (-3.0, 24.7), (0, 25.0), (3.0, 24.7), (6.2, 23.2), (7.8, 20.2), (7.8, 17.5)])
    if h == 'bald': return capped(low, [(-7.8, 17), (-7.6, 20), (-5.8, 22.8), (-2.8, 24.2), (0, 24.5), (2.8, 24.2), (5.8, 22.8), (7.6, 20), (7.8, 17)])
    if h == 'receding': return capped(low, [(-8.7, 16.4), (-9.0, 19.0), (-7.9, 21.4, 1), (-6.0, 23.2), (-2.8, 24.5), (0, 24.7), (2.8, 24.5), (6.0, 23.2), (7.9, 21.4, 1), (9.0, 19.0), (8.7, 16.4)])
    if h == 'scrubcap': return capped(low, [(-8.6, 15.4, 1), (-9.4, 18.4), (-8.8, 23.0), (-5.0, 26.0), (0, 26.8), (5.0, 26.2), (8.8, 23.2), (9.4, 18.4), (8.6, 15.4, 1)])
    if h == 'headscarf-knot': return [[(7.4, 20.6), (10.6, 23.4), (13.2, 22.6), (12.0, 19.8, 1), (13.4, 17.2), (10.8, 16.4), (8.0, 18.2)]] + capped(low, [(-8.8, 14.8, 1), (-9.6, 18.4), (-8.4, 23.0), (-4.6, 26.0), (0.4, 26.6), (5.0, 25.8), (8.4, 22.8), (9.4, 18.4), (8.6, 14.8, 1)])
    if h == 'cap': return capped(low, [(-8.0, 16.2), (-9.8, 16.6, 1), (-9.6, 18.0), (-8.5, 18.8, 1), (-8.4, 22.4), (-5.6, 25.8), (0, 26.9), (5.6, 25.8), (8.4, 22.4), (8.5, 18.8, 1), (9.6, 18.0), (9.8, 16.6, 1), (8.0, 16.2)])
    if h == 'topknot': return [ring(0.4, 26.4, 3.0, 2.8, 0, 360, 4, 0.4, 0.5), h_bailiff()]
    if h == 'shaggy': return [head_of([(-5.8, -10), (-5.6, -4), (-7.6, -1.6, 1), (-8.8, 1.6), (-8.4, 3.4, 1), (-9.6, 6.4), (-9.4, 9.0, 1)], [(-10.2, 13), (-9.8, 18.4), (-8.4, 22.6), (-5.6, 25.4), (-2.8, 25.8, 1), (0.6, 27.0), (4.8, 26.2), (8.4, 23.0), (10.0, 18.2), (10.0, 13)], [(-5.8, -10), (-5.6, -4), (-7.0, -0.8, 1), (-8.4, 2.4), (-8.0, 4.0, 1), (-9.4, 6.6), (-9.2, 9.0, 1)])]
    raise SystemExit(f'還沒畫的髮型：{h}')


BEARD = {
    'full': [(-7.6, 9.0), (-7.9, 5.0), (-7.2, 1.2), (-5.2, -1.8), (-2.4, -3.2), (0, -3.5), (2.4, -3.2), (5.2, -1.8), (7.2, 1.2), (7.9, 5.0), (7.6, 9.0)],
    'pointed': [(-6.6, 5), (-5.8, 1.0), (-3.4, -2.6), (0, -5.0), (3.4, -2.6), (5.8, 1.0), (6.6, 5)],
    'goatee': [(-3.6, 2), (-3.2, -1.4), (0, -2.8), (3.2, -1.4), (3.6, 2)],
}


def three_quarter(p):
    """援引緘默權時轉開臉：近側照正面的髮型，遠側換成壓扁的側臉（眉骨、鼻、唇、下巴）。"""
    f = p['hair'] in FEM
    out = []
    for i, q in enumerate(hair(p)):
        main = i == len(hair(p)) - 1
        if not main: continue
        left = [a for a in q if a[0] <= 0.5]
        face = [((x * 0.86 + 0.3), y, *k) for x, y, *k in (FACE_W if f else FACE_M)][:-3]
        # 頭頂接到額頭
        lo = [a for a in left]
        k = max(range(len(lo)), key=lambda n: lo[n][1])
        crown = [(3.4, lo[k][1] - 0.5), (6.6, lo[k][1] - 3.2), (8.0, 20.6)]
        out.append(lo[:k + 1] + crown + face + [(4.8, 0.2), (3.9, -1.2, 1), (4.2, -5), (4.8, -10)])
    return out


# 坐著、前臂放在腿上：上臂一路垂到前板後面，手肘不會從欄杆和前板之間露出來
SLEEVE = ('poly', [(12, 102), (19.6, 104.5), (23.0, 101.8), (24.9, 97.4), (25.9, 91), (26.6, 83), (26.9, 74), (26.4, 64), (25.0, 55), (23.6, 47), (22.8, 30, 1), (10, 30, 1), (10, 95)])


def bust(p, turn=False):
    f = p['hair'] in FEM
    acc = p.get('acc', [])
    wide = {'narrow': 0.93, 'medium': 1.0, 'wide': 1.08}[p.get('build', 'medium')] * (0.86 if f else 0.99)
    hw = {'narrow': 0.96, 'medium': 1.0, 'wide': 1.05}[p.get('head', 'medium')]
    dy = -108.9   # 下巴為 0
    up = lambda q: mv(q, 0, dy)
    body = [seated_torso(), SLEEVE, m_part(SLEEVE)]
    body.append(('poly', sym([(17.8, 72), (18.6, 60), (19.6, 46), (19.6, 30, 1)])))
    if p.get('robe'):
        body = [('poly', sym([(6.0, 113), (7.4, 108.6), (13, 106.4), (20, 103.2), (25.4, 98.0), (29.0, 89), (31.8, 78), (33.6, 64), (34.4, 46), (34.4, 30, 1)]))]
    if 'arms' in acc:   # 莫羅：雙臂交抱，兩邊手肘突出、高低不同
        a = [(12, 102), (19.6, 104.5), (23.0, 101.8), (25.2, 96.4), (27.4, 88), (29.2, 80), (28.2, 75.6), (24, 73.6), (10, 74.0), (0, 77), (0, 90), (12, 99)]
        body[1:3] = [('poly', a), m_part(('poly', mv(a, 0, 2.2)))]
    if f and not p.get('robe'): body = warp(body, [(30, 1.0), (62, 0.96), (78, 1.0), (110, 1.0)])
    B = [mv([(x * wide, y, *k) for x, y, *k in q], 0, dy) for _, q in body]
    if p.get('hunch'): B = [[(x * 0.97, y + (1.8 if y > -8 and abs(x) > 9 else 0.8), *k) for x, y, *k in q] for q in B]
    H = three_quarter(p) if turn else hair(p)
    if p.get('beard') and not turn: H = H + [BEARD[p['beard']]]
    H = [[(x * hw, y, *k) for x, y, *k in q] for q in H]
    if p.get('neck'):   # 雷（柯瓦斯基）：粗頸，斜方肌厚
        B.append(sym([(6.6, 5.0), (7.4, 1.0), (8.2, -2.0), (11.0, -4.4), (16, -6.4), (12, -10)]))
    X = []
    if 'scarf' in acc: X.append(sym([(5.0, -0.4), (8.0, -1.4), (9.2, -4.0), (9.6, -7.0), (8.0, -9.4)]))
    if 'turtleneck' in acc or 'highcollar' in acc: X.append(sym([(5.4, 0.6, 1), (5.9, -0.2), (6.2, -4), (6.8, -7)]))
    if 'popped' in acc: X.append(sym([(6.8, 0.4, 1), (8.2, -1.2), (10.2, -4.8, 1), (6, -8)]))
    if 'collar' in acc or not f: X.append(sym([(5.9, -1.6, 1), (6.7, -2.0), (8.2, -4.6, 1), (5, -8)]))
    if 'headphones' in acc:
        for s in (-1, 1): X.append([(s * 9.6 + 1.4 * math.cos(t * math.pi / 5), 12.4 + 3.0 * math.sin(t * math.pi / 5)) for t in range(10)])
    return [[[round(CX + a[0] * U, 1), round(CHIN - a[1] * U, 1)] + ([1] if len(a) > 2 else []) for a in q] for q in B + X + H]


def main():
    """polys：不重複的控制點圈（折角帶 1），who：每個人用哪幾圈；平滑在 silhouette.ts 做，檔案才小。"""
    cast = json.load(open(os.path.join(JURY, 'cast.json')))
    jur = json.load(open(os.path.join(JURY, 'jurors.json')))
    L = {p['id']: p for p in cast['main'] + cast['secondary'] + jur['ep1'] + jur['ep2']}
    polys, who = [], {}

    def ref(qs):
        for q in qs:
            if q not in polys: polys.append(q)
        return [polys.index(q) for q in qs]
    for k, p in L.items(): who[k] = {'front': ref(bust(p))}
    who['rachel']['turn'] = ref(bust(L['rachel'], True))   # 會轉開臉的只有瑞秋（第一集援引緘默權）
    json.dump({'_note': 'tools/standee/bust.py 產生，不要手改', 'polys': polys, 'who': who}, open(os.path.join(JURY, 'drawn.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    return who


if __name__ == '__main__':
    print(len(main()), '人', os.path.getsize(os.path.join(JURY, 'drawn.json')), 'bytes')
